/* VPAA aggregate reports (strictly counts-only / anonymized — zero PII):
   1. Consolidated Term Equity Report (Student Statuses + Special Categories)
   2. Scholarship Program Breakdown (Program x College x Year Level x Sex)
   3. PWD Profile, Compliance & Needs Summary (from approved PWD + pwd_form_enc) */

import Declaration from "@/models/specialCategoryDeclaration";
import GemsProfile from "@/models/profile";
import ProfileTerm from "@/models/profileTerm";
import { loadDecryptedPiiBatch } from "@/data/lib/profileBroker";
import { decryptValue } from "@/data/lib/identityVault";
import { activeTerm, summary as studentStatusSummary } from "@/data/lib/vpaaStudents";
import { categorySummary } from "@/data/lib/specialCategoryService";
import { CATEGORY_KEYS } from "@/data/lib/specialCategories";
import { hasPwdFormData, sanitizePwdForm } from "@/data/lib/pwdForm";

const ACAD = "affiliation.academic_information";
const BATCH = 1000;

const str = (v) => (v == null ? "" : String(v).trim());
const pctNum = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

function sexBucket(rawSex) {
  const s = str(rawSex).toLowerCase();
  if (s === "female") return "female";
  if (s === "male") return "male";
  return "unknown";
}

function readAnswers(doc) {
  const raw = doc?.answers_enc ? decryptValue(doc.answers_enc) : null;
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const key of CATEGORY_KEYS) out[key] = str(src[key]);
  out.pwd_type = str(src.pwd_type);
  out.num_dependents = str(src.num_dependents);
  return out;
}

function readPwdForm(doc) {
  if (!doc?.pwd_form_enc) return null;
  const raw = decryptValue(doc.pwd_form_enc);
  if (!raw || typeof raw !== "object") return null;
  const clean = sanitizePwdForm(raw);
  return hasPwdFormData(clean) ? clean : null;
}

async function loadSexByProfileId(profileIds) {
  const out = new Map();
  const uniqueIds = [...new Set(profileIds.map(String))];
  if (!uniqueIds.length) return out;

  const profiles = await GemsProfile.find({ _id: { $in: uniqueIds } })
    .select("vaultRef")
    .lean();
  const refs = [...new Set(profiles.map((p) => p.vaultRef).filter(Boolean))];
  const pii = new Map();
  for (let i = 0; i < refs.length; i += BATCH) {
    const part = await loadDecryptedPiiBatch(refs.slice(i, i + BATCH), {
      fields: ["sexAtBirth"],
    });
    for (const [k, v] of part) pii.set(k, v);
  }
  for (const p of profiles) {
    out.set(String(p._id), sexBucket(pii.get(p.vaultRef)?.sexAtBirth));
  }
  return out;
}

/* Splits semicolon/comma/newline-separated service lists into normalized
   frequency counts so SAS/GPB planners see top requested programs without
   individual identities. */
function tallyItems(texts = []) {
  const map = new Map();
  for (const raw of texts) {
    const pieces = String(raw || "")
      .split(/[\r\n,;]+/)
      .map((s) => s.replace(/^[-•*]\s*/, "").trim())
      .filter((s) => s.length >= 2);
    for (const piece of pieces) {
      const key = piece.toLowerCase();
      if (!map.has(key)) map.set(key, { label: piece, count: 0 });
      map.get(key).count += 1;
    }
  }
  return [...map.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label),
  );
}

/* Collects distinct anonymized narrative entries (challenges / coping). */
function collectAnonymizedNotes(texts = []) {
  const seen = new Map();
  for (const raw of texts) {
    const clean = str(raw).replace(/\s+/g, " ");
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) seen.set(key, { text: clean, count: 0 });
    seen.get(key).count += 1;
  }
  return [...seen.values()].sort(
    (a, b) => b.count - a.count || a.text.localeCompare(b.text),
  );
}

/* ── 1. Consolidated Term Equity Report ───────────────────────────────── */

export async function consolidatedEquityReport({ term, college = "" } = {}) {
  const resolvedTerm = term || (await activeTerm());
  if (!resolvedTerm?.school_year || !resolvedTerm?.semester) {
    return {
      term: null,
      college: str(college),
      studentStatus: { totals: {}, byCollege: [], bySex: [] },
      specialCategories: null,
      generatedAt: new Date().toISOString(),
    };
  }

  const col = str(college);
  const [studentStatus, specialCategories] = await Promise.all([
    studentStatusSummary({ term: resolvedTerm, college: col }),
    categorySummary({ school_year: resolvedTerm.school_year, college: col }),
  ]);

  return {
    term: resolvedTerm,
    college: col,
    studentStatus,
    specialCategories,
    generatedAt: new Date().toISOString(),
  };
}

/* ── 2. Scholarship Program Breakdown Report ──────────────────────────── */

export async function scholarshipReport({ term, college = "" } = {}) {
  const resolvedTerm = term || (await activeTerm());
  const colFilter = str(college);
  if (!resolvedTerm?.school_year || !resolvedTerm?.semester) {
    return {
      term: null,
      college: colFilter,
      totals: { enrolled: 0, scholars: 0, scholarRate: 0, femaleScholars: 0, maleScholars: 0, unknownScholars: 0, programsCount: 0 },
      byProgram: [],
      byCollege: [],
      byYearLevel: [],
      generatedAt: new Date().toISOString(),
    };
  }

  const query = {
    school_year: resolvedTerm.school_year,
    semester: resolvedTerm.semester,
    [`${ACAD}.student_id`]: { $nin: [null, ""] },
  };
  if (colFilter) {
    query[`${ACAD}.college`] =
      colFilter === "Not specified" ? { $in: ["", null, "Not specified"] } : colFilter;
  }

  const docs = await ProfileTerm.find(query).select(`profile_id ${ACAD}`).lean();
  const scholarProfileIds = docs
    .filter((d) => d.affiliation?.academic_information?.isScholar === "Yes")
    .map((d) => d.profile_id);
  const sexMap = await loadSexByProfileId(scholarProfileIds);

  const byProgramMap = new Map();
  const byCollegeMap = new Map();
  const byYearMap = new Map();

  let enrolled = 0;
  let scholars = 0;
  let femaleScholars = 0;
  let maleScholars = 0;
  let unknownScholars = 0;

  for (const d of docs) {
    enrolled += 1;
    const acad = d.affiliation?.academic_information || {};
    const colName = str(acad.college) || "Not specified";
    const yearName = str(acad.year_level) || "Not specified";
    const isScholar = acad.isScholar === "Yes";

    if (!byCollegeMap.has(colName)) {
      byCollegeMap.set(colName, {
        college: colName,
        enrolled: 0,
        scholars: 0,
        female: 0,
        male: 0,
        unknown: 0,
        programs: new Map(),
      });
    }
    const cRow = byCollegeMap.get(colName);
    cRow.enrolled += 1;

    if (!byYearMap.has(yearName)) {
      byYearMap.set(yearName, {
        year_level: yearName,
        enrolled: 0,
        scholars: 0,
        female: 0,
        male: 0,
        unknown: 0,
      });
    }
    const yRow = byYearMap.get(yearName);
    yRow.enrolled += 1;

    if (!isScholar) continue;

    scholars += 1;
    const sex = sexMap.get(String(d.profile_id)) || "unknown";
    if (sex === "female") femaleScholars += 1;
    else if (sex === "male") maleScholars += 1;
    else unknownScholars += 1;

    const program = str(acad.scholarship_name) || "Unspecified program";
    if (!byProgramMap.has(program)) {
      byProgramMap.set(program, { program, total: 0, female: 0, male: 0, unknown: 0 });
    }
    const pRow = byProgramMap.get(program);
    pRow.total += 1;
    pRow[sex] += 1;

    cRow.scholars += 1;
    cRow[sex] += 1;
    cRow.programs.set(program, (cRow.programs.get(program) || 0) + 1);

    yRow.scholars += 1;
    yRow[sex] += 1;
  }

  const byProgram = [...byProgramMap.values()]
    .map((r) => ({ ...r, sharePct: pctNum(r.total, scholars) }))
    .sort((a, b) => b.total - a.total || a.program.localeCompare(b.program));

  const byCollege = [...byCollegeMap.values()]
    .map((r) => {
      let topProgram = "—";
      let topCount = 0;
      for (const [prog, cnt] of r.programs.entries()) {
        if (cnt > topCount) {
          topCount = cnt;
          topProgram = prog;
        }
      }
      return {
        college: r.college,
        enrolled: r.enrolled,
        scholars: r.scholars,
        scholarRate: pctNum(r.scholars, r.enrolled),
        female: r.female,
        male: r.male,
        unknown: r.unknown,
        topProgram,
      };
    })
    .sort((a, b) => b.scholars - a.scholars || a.college.localeCompare(b.college));

  const byYearLevel = [...byYearMap.values()]
    .map((r) => ({
      ...r,
      scholarRate: pctNum(r.scholars, r.enrolled),
    }))
    .sort((a, b) => a.year_level.localeCompare(b.year_level));

  return {
    term: resolvedTerm,
    college: colFilter,
    totals: {
      enrolled,
      scholars,
      scholarRate: pctNum(scholars, enrolled),
      femaleScholars,
      maleScholars,
      unknownScholars,
      programsCount: byProgram.length,
    },
    byProgram,
    byCollege,
    byYearLevel,
    generatedAt: new Date().toISOString(),
  };
}

/* ── 3. PWD Profile, Compliance & Needs Summary Report ────────────────── */

export async function pwdNeedsReport({ school_year = "", college = "" } = {}) {
  let year = str(school_year);
  if (!year) year = (await activeTerm())?.school_year || "";
  const colFilter = str(college);

  const query = { status: "approved" };
  if (year) query.school_year = year;
  if (colFilter) {
    query.college =
      colFilter === "Not specified" ? { $in: ["", null, "Not specified"] } : colFilter;
  }

  const docs = await Declaration.find(query)
    .select("profile_id college answers_enc pwd_form_enc documents recorded_directly")
    .lean();

  const pwdEntries = [];
  for (const d of docs) {
    const answers = readAnswers(d);
    if (answers.pwd === "yes") {
      pwdEntries.push({
        doc: d,
        answers,
        pwdForm: readPwdForm(d),
      });
    }
  }

  const sexMap = await loadSexByProfileId(pwdEntries.map((e) => e.doc.profile_id));

  let formsEncoded = 0;
  let withDocuments = 0;
  let walkIns = 0;
  let studentSubmitted = 0;

  const byTypeMap = new Map();
  const byCauseMap = new Map();
  const byCollegeMap = new Map();
  const servicesReceivedRaw = [];
  const servicesNeededRaw = [];
  const challengesRaw = [];
  const copingRaw = [];

  for (const { doc, answers, pwdForm } of pwdEntries) {
    const sex = sexMap.get(String(doc.profile_id)) || "unknown";
    const colName = str(doc.college) || "Not specified";
    const hasForm = Boolean(pwdForm);
    const hasPwdDocs = (doc.documents || []).some((f) => f.category === "pwd");

    if (hasForm) formsEncoded += 1;
    if (hasPwdDocs) withDocuments += 1;
    if (doc.recorded_directly) walkIns += 1;
    else studentSubmitted += 1;

    // College compliance & counts
    if (!byCollegeMap.has(colName)) {
      byCollegeMap.set(colName, {
        college: colName,
        total: 0,
        female: 0,
        male: 0,
        unknown: 0,
        formsEncoded: 0,
        withDocuments: 0,
      });
    }
    const cRow = byCollegeMap.get(colName);
    cRow.total += 1;
    cRow[sex] += 1;
    if (hasForm) cRow.formsEncoded += 1;
    if (hasPwdDocs) cRow.withDocuments += 1;

    // Disability type (prefer declared pwd_type, fall back to encoded form types)
    const typeLabel =
      str(answers.pwd_type) ||
      (pwdForm?.disability_types?.[0] ? str(pwdForm.disability_types[0]) : "Not specified");
    if (!byTypeMap.has(typeLabel)) {
      byTypeMap.set(typeLabel, { type: typeLabel, total: 0, female: 0, male: 0, unknown: 0 });
    }
    const tRow = byTypeMap.get(typeLabel);
    tRow.total += 1;
    tRow[sex] += 1;

    // Cause & qualitative needs (from encoded PWD forms)
    const causeLabel = str(pwdForm?.cause_of_disability) || (hasForm ? "Not specified" : "Form not yet encoded");
    if (!byCauseMap.has(causeLabel)) {
      byCauseMap.set(causeLabel, { cause: causeLabel, total: 0, female: 0, male: 0, unknown: 0 });
    }
    const causeRow = byCauseMap.get(causeLabel);
    causeRow.total += 1;
    causeRow[sex] += 1;

    if (pwdForm) {
      if (pwdForm.services_received) servicesReceivedRaw.push(pwdForm.services_received);
      if (pwdForm.services_needed) servicesNeededRaw.push(pwdForm.services_needed);
      if (pwdForm.challenges) challengesRaw.push(pwdForm.challenges);
      if (pwdForm.coping_strategies) copingRaw.push(pwdForm.coping_strategies);
    }
  }

  const approvedPwd = pwdEntries.length;

  return {
    school_year: year,
    college: colFilter,
    compliance: {
      approvedPwd,
      formsEncoded,
      formsPending: Math.max(0, approvedPwd - formsEncoded),
      formEncodingRate: pctNum(formsEncoded, approvedPwd),
      withDocuments,
      documentRate: pctNum(withDocuments, approvedPwd),
      walkIns,
      studentSubmitted,
    },
    byDisabilityType: [...byTypeMap.values()].sort(
      (a, b) => b.total - a.total || a.type.localeCompare(b.type),
    ),
    byCause: [...byCauseMap.values()].sort(
      (a, b) => b.total - a.total || a.cause.localeCompare(b.cause),
    ),
    byCollege: [...byCollegeMap.values()].sort(
      (a, b) => b.total - a.total || a.college.localeCompare(b.college),
    ),
    servicesReceived: tallyItems(servicesReceivedRaw),
    servicesNeeded: tallyItems(servicesNeededRaw),
    challenges: collectAnonymizedNotes(challengesRaw),
    copingStrategies: collectAnonymizedNotes(copingRaw),
    generatedAt: new Date().toISOString(),
  };
}
