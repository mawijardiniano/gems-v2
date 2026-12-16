/* The VPAA office's Student Status Records: scholar, working student,
   enrollment status and first-generation status per student, plus the two
   sensitive answers (solo parent, number of dependents) that live in the
   Identity Vault.

   Where each value lives:
   - Per term (isScholar, scholarship_name, isWorkingStudent,
     enrollment_status): ProfileTerm.affiliation.academic_information for that
     school year and semester. When the term is the active term the same
     values are mirrored onto GemsProfile.affiliation.academic_information,
     which is what the rest of the app reads as "current".
   - Across terms (isFirstGen): GemsProfile plus every ProfileTerm of the
     profile, so a report on any term sees it.
   - Sensitive (isSoloParent, num_dependents): the Identity Vault. Never in
     a list; one student's values are read only in the Edit dialog, and each
     read is logged.

   ProfileTerm carries no person_type: a student term is one with a student
   ID. The pure helpers at the top are exported for tests. */

import mongoose from "mongoose";
import GemsProfile from "@/models/profile";
import ProfileTerm from "@/models/profileTerm";
import SystemSetting from "@/models/systemSetting";
import IdentityVault from "@/models/identityVault";
import { loadDecryptedPiiBatch } from "@/data/lib/profileBroker";
import { maskFullName } from "@/data/lib/identityVault";
import { savePii } from "@/data/lib/vaultWriter";
import { diffFields, logActivity } from "@/data/lib/activityLog";

/* ── Vocabulary ────────────────────────────────────────────────────────── */

export const YES_NO = ["", "Yes", "No"];
export const SCHOLARSHIPS = ["", "CHED", "TES", "LGU", "Private", "Others"];
export const ENROLLMENT_STATUSES = ["", "Regular", "Irregular"];
export const SEMESTERS = ["1st", "2nd", "Summer"];
export const STATUS_FILTERS = ["", "scholar", "working", "firstgen", "irregular", "none"];
export const IMPORT_STATUSES = ["scholar", "working", "firstgen", "irregular"];

export const MAX_PAGE_SIZE = 100;
export const MAX_BULK = 500;
export const MAX_IMPORT = 5000;

const ACAD = "affiliation.academic_information";
const TERM_FIELDS = ["isScholar", "scholarship_name", "isWorkingStudent", "enrollment_status"];

/* ── Pure helpers ──────────────────────────────────────────────────────── */

export class VpaaInputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const str = (value) => (value == null ? "" : String(value).trim());

/** A term from a query or a body; throws when either half is malformed. */
export function parseTerm({ school_year, semester } = {}) {
  const year = str(school_year);
  const sem = str(semester);
  const match = /^(\d{4})-(\d{4})$/.exec(year);
  if (!match || Number(match[2]) !== Number(match[1]) + 1)
    throw new VpaaInputError("Pick a valid school year (e.g. 2026-2027).");
  if (!SEMESTERS.includes(sem))
    throw new VpaaInputError("Pick a valid semester (1st, 2nd or Summer).");
  return { school_year: year, semester: sem };
}

function pickEnum(value, allowed, label) {
  const v = str(value);
  if (!allowed.includes(v)) throw new VpaaInputError(`${label} has an unknown value: "${v}".`);
  return v;
}

/** The four per-term fields, validated. A scholarship only stays with a scholar. */
export function validateTermStatus(term = {}) {
  const out = {
    isScholar: pickEnum(term.isScholar, YES_NO, "Scholar"),
    scholarship_name: pickEnum(term.scholarship_name, SCHOLARSHIPS, "Scholarship"),
    isWorkingStudent: pickEnum(term.isWorkingStudent, YES_NO, "Working student"),
    enrollment_status: pickEnum(term.enrollment_status, ENROLLMENT_STATUSES, "Enrollment status"),
  };
  if (out.isScholar !== "Yes") out.scholarship_name = "";
  return out;
}

export function validateFirstGen(value) {
  return pickEnum(value, YES_NO, "First-generation student");
}

/** Solo parent: true, false or null (not recorded). Dependents: "" or 0–99. */
export function validateSensitive(sensitive = {}) {
  const solo = sensitive.isSoloParent;
  if (solo !== true && solo !== false && solo !== null && solo !== undefined)
    throw new VpaaInputError("Solo parent must be Yes, No or not recorded.");
  const deps = str(sensitive.num_dependents);
  if (deps && !/^\d{1,2}$/.test(deps))
    throw new VpaaInputError("Number of dependents must be a whole number from 0 to 99.");
  return { isSoloParent: solo ?? null, num_dependents: deps ? String(Number(deps)) : "" };
}

/** The fields a bulk tag may set: only the ones present, each validated. */
export function validateBulkSet(set = {}) {
  const out = {};
  if ("isScholar" in set) out.isScholar = pickEnum(set.isScholar, YES_NO, "Scholar");
  if ("scholarship_name" in set)
    out.scholarship_name = pickEnum(set.scholarship_name, SCHOLARSHIPS, "Scholarship");
  if ("isWorkingStudent" in set)
    out.isWorkingStudent = pickEnum(set.isWorkingStudent, YES_NO, "Working student");
  if ("enrollment_status" in set)
    out.enrollment_status = pickEnum(set.enrollment_status, ENROLLMENT_STATUSES, "Enrollment status");
  if ("isFirstGen" in set) out.isFirstGen = validateFirstGen(set.isFirstGen);
  /* A named scholarship makes the student a scholar; a non-scholar has none. */
  if (out.scholarship_name) out.isScholar = "Yes";
  if ("isScholar" in out && out.isScholar !== "Yes") out.scholarship_name = "";
  if (!Object.keys(out).length) throw new VpaaInputError("Choose at least one status to set.");
  return out;
}

/** The term-document match for one status filter ("" matches every student). */
export function statusMatch(status) {
  const s = str(status);
  if (!STATUS_FILTERS.includes(s)) throw new VpaaInputError("Unknown status filter.");
  const empty = { $in: [null, ""] };
  switch (s) {
    case "scholar":
      return { [`${ACAD}.isScholar`]: "Yes" };
    case "working":
      return { [`${ACAD}.isWorkingStudent`]: "Yes" };
    case "firstgen":
      return { [`${ACAD}.isFirstGen`]: "Yes" };
    case "irregular":
      return { [`${ACAD}.enrollment_status`]: "Irregular" };
    case "none":
      return {
        [`${ACAD}.isScholar`]: empty,
        [`${ACAD}.isWorkingStudent`]: empty,
        [`${ACAD}.enrollment_status`]: empty,
      };
    default:
      return {};
  }
}

/** The field values an import of `status` writes. */
export function importSet(status, scholarshipName = "") {
  switch (status) {
    case "scholar":
      return validateBulkSet({ isScholar: "Yes", scholarship_name: scholarshipName || "" });
    case "working":
      return { isWorkingStudent: "Yes" };
    case "firstgen":
      return { isFirstGen: "Yes" };
    case "irregular":
      return { enrollment_status: "Irregular" };
    default:
      throw new VpaaInputError("Pick the status to set.");
  }
}

/** True when an academic block already holds everything `set` would write. */
export function alreadyHas(acad = {}, set = {}) {
  return Object.entries(set).every(([key, value]) => {
    if (key === "scholarship_name" && !value) return true;
    return str(acad[key]) === value;
  });
}

export const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Cleaned, de-duplicated student IDs from an uploaded list. */
export function normalizeStudentIds(list) {
  if (!Array.isArray(list)) throw new VpaaInputError("Send the student IDs as a list.");
  const ids = [...new Set(list.map(str).filter(Boolean))];
  if (ids.length > MAX_IMPORT)
    throw new VpaaInputError(`A list can hold up to ${MAX_IMPORT} student IDs.`);
  return ids;
}

/** Newest term first; within a year Summer follows 2nd follows 1st. */
export function sortTermsDesc(terms) {
  const rank = (s) => SEMESTERS.indexOf(s);
  return [...terms].sort(
    (a, b) => b.school_year.localeCompare(a.school_year) || rank(b.semester) - rank(a.semester),
  );
}

/* ── Database helpers ─────────────────────────────────────────────────── */

const studentTermQuery = (term) => ({
  school_year: term.school_year,
  semester: term.semester,
  [`${ACAD}.student_id`]: { $nin: [null, ""] },
});

export async function activeTerm() {
  const setting = await SystemSetting.findOne({ key: "active_term" }).lean();
  const v = setting?.value;
  if (!v?.school_year || !v?.semester) return null;
  return { school_year: String(v.school_year), semester: String(v.semester) };
}

const isActive = (term, active) =>
  Boolean(active) &&
  active.school_year === term.school_year &&
  active.semester === term.semester;

export async function listTerms() {
  const groups = await ProfileTerm.aggregate([
    { $match: { [`${ACAD}.student_id`]: { $nin: [null, ""] } } },
    { $group: { _id: { school_year: "$school_year", semester: "$semester" } } },
  ]);
  const terms = sortTermsDesc(groups.map((g) => g._id).filter((t) => t.school_year && t.semester));
  return { terms, active: await activeTerm() };
}

/* Masked names for a set of profiles, read from the vault's name fields only. */
async function maskedNames(profiles) {
  const pii = await loadDecryptedPiiBatch(
    profiles.map((p) => p.vaultRef),
    { fields: ["first_name", "last_name"] },
  );
  const out = new Map();
  for (const p of profiles) {
    const person = pii.get(p.vaultRef) || {};
    out.set(String(p._id), maskFullName(person.first_name, person.last_name) || "—");
  }
  return out;
}

function rowFrom(termDoc, profile, name) {
  const acad = termDoc?.affiliation?.academic_information || {};
  const pAcad = profile?.affiliation?.academic_information || {};
  return {
    profileId: String(termDoc.profile_id),
    student_id: acad.student_id || "",
    name: name || "—",
    college: acad.college || "",
    course: acad.course || "",
    year_level: acad.year_level || "",
    isScholar: acad.isScholar || "",
    scholarship_name: acad.isScholar === "Yes" ? acad.scholarship_name || "" : "",
    isWorkingStudent: acad.isWorkingStudent || "",
    enrollment_status: acad.enrollment_status || "",
    isFirstGen: acad.isFirstGen || pAcad.isFirstGen || "",
  };
}

async function profilesFor(ids) {
  const valid = [...new Set(ids.map(String))].filter((id) => mongoose.isValidObjectId(id));
  const rows = await GemsProfile.find({ _id: { $in: valid } })
    .select("vaultRef gemsPublicId affiliation.academic_information")
    .lean();
  return new Map(rows.map((p) => [String(p._id), p]));
}

export async function listStudents({ term, q, college, year_level, status, page, limit }) {
  const base = studentTermQuery(term);
  const query = { ...base, ...statusMatch(status) };
  const prefix = str(q);
  if (prefix) query[`${ACAD}.student_id`] = { $regex: `^${escapeRegex(prefix)}` };
  if (str(college)) query[`${ACAD}.college`] = str(college);
  if (str(year_level)) query[`${ACAD}.year_level`] = str(year_level);

  const size = Math.min(Math.max(Number(limit) || 25, 1), MAX_PAGE_SIZE);
  const pageNo = Math.max(Number(page) || 1, 1);

  const [total, docs, colleges, yearLevels] = await Promise.all([
    ProfileTerm.countDocuments(query),
    ProfileTerm.find(query)
      .select(`profile_id ${ACAD}`)
      .sort({ [`${ACAD}.student_id`]: 1 })
      .skip((pageNo - 1) * size)
      .limit(size)
      .lean(),
    ProfileTerm.distinct(`${ACAD}.college`, base),
    ProfileTerm.distinct(`${ACAD}.year_level`, base),
  ]);

  const profiles = await profilesFor(docs.map((d) => d.profile_id));
  const names = await maskedNames([...profiles.values()]);
  const rows = docs.map((d) =>
    rowFrom(d, profiles.get(String(d.profile_id)), names.get(String(d.profile_id))),
  );

  return {
    rows,
    total,
    page: pageNo,
    limit: size,
    colleges: colleges.filter(Boolean).sort(),
    yearLevels: yearLevels.filter(Boolean).sort(),
  };
}

async function loadOne(profileId, term) {
  if (!mongoose.isValidObjectId(profileId)) throw new VpaaInputError("Student not found.", 404);
  const termDoc = await ProfileTerm.findOne({ profile_id: profileId, ...studentTermQuery(term) })
    .select(`profile_id ${ACAD}`)
    .lean();
  if (!termDoc) throw new VpaaInputError("This student has no enrollment record for that term.", 404);
  const profile = await GemsProfile.findById(profileId)
    .select("vaultRef gemsPublicId affiliation.academic_information")
    .lean();
  if (!profile) throw new VpaaInputError("Student not found.", 404);
  return { termDoc, profile };
}

/* The Edit dialog's read: the row plus the two vaulted answers. Logged. */
export async function getStudent({ profileId, term, req, user }) {
  const { termDoc, profile } = await loadOne(profileId, term);
  const pii = (
    await loadDecryptedPiiBatch([profile.vaultRef], {
      fields: ["first_name", "last_name", "isSoloParent", "num_dependents"],
    })
  ).get(profile.vaultRef) || {};

  /* logPiiAccess only records the full-PII roles, so this read is logged
     directly: who opened which student's sensitive answers. */
  await logActivity({
    req,
    user_id: user?._id,
    action: "PII_ACCESS",
    description: `Viewed solo parent and dependents${
      profile.gemsPublicId ? ` for ${profile.gemsPublicId}` : ""
    } (VPAA student status)`,
    severity: "warning",
    resource_type: "profile",
    resource_id: profile._id,
    metadata: {
      role: user?.role,
      profile_id: String(profile._id),
      gems_public_id: profile.gemsPublicId || null,
      fields: ["isSoloParent", "num_dependents"],
      context: "vpaa-student-status",
    },
    module: "vpaa",
  });

  return {
    ...rowFrom(termDoc, profile, maskFullName(pii.first_name, pii.last_name) || "—"),
    isSoloParent: typeof pii.isSoloParent === "boolean" ? pii.isSoloParent : null,
    num_dependents: pii.num_dependents ? String(pii.num_dependents) : "",
  };
}

/* Writes the per-term fields to one or more terms (and to the profiles when
   the term is active) and isFirstGen everywhere. Returns matched term count. */
async function writeStatuses({ profileIds, term, set }) {
  const active = await activeTerm();
  const termSet = {};
  for (const key of TERM_FIELDS) if (key in set) termSet[`${ACAD}.${key}`] = set[key];

  let matched = 0;
  if (Object.keys(termSet).length) {
    const res = await ProfileTerm.updateMany(
      { profile_id: { $in: profileIds }, ...studentTermQuery(term) },
      { $set: termSet },
    );
    matched = res.matchedCount ?? 0;
    if (isActive(term, active))
      await GemsProfile.updateMany({ _id: { $in: profileIds } }, { $set: termSet });
  }
  if ("isFirstGen" in set) {
    const fg = { [`${ACAD}.isFirstGen`]: set.isFirstGen };
    await GemsProfile.updateMany({ _id: { $in: profileIds } }, { $set: fg });
    await ProfileTerm.updateMany(
      { profile_id: { $in: profileIds }, [`${ACAD}.student_id`]: { $nin: [null, ""] } },
      { $set: fg },
    );
    if (!Object.keys(termSet).length) {
      matched = await ProfileTerm.countDocuments({
        profile_id: { $in: profileIds },
        ...studentTermQuery(term),
      });
    }
  }
  /* The dashboard counts are cached per term; a write makes them stale. */
  clearSummaryCache();
  return matched;
}

const SENSITIVE_KEYS = ["isSoloParent", "num_dependents"];

export async function updateStudent({ profileId, term, body, req, user }) {
  const termValues = validateTermStatus(body?.term || {});
  const isFirstGen = validateFirstGen(body?.isFirstGen);
  const sensitive = body?.sensitive ? validateSensitive(body.sensitive) : null;

  const before = await getStudentQuiet(profileId, term);
  await writeStatuses({
    profileIds: [new mongoose.Types.ObjectId(String(profileId))],
    term,
    set: { ...termValues, isFirstGen },
  });

  let sensitiveChanged = false;
  if (sensitive) {
    const { profile } = before;
    const changed =
      sensitive.isSoloParent !== before.sensitive.isSoloParent ||
      sensitive.num_dependents !== before.sensitive.num_dependents;
    if (changed) {
      sensitiveChanged = true;
      const pii = {};
      if (sensitive.isSoloParent !== null) pii.isSoloParent = sensitive.isSoloParent;
      if (sensitive.num_dependents) pii.num_dependents = sensitive.num_dependents;
      const { vaultRef, patch } = await savePii({
        profileId: profile._id,
        vaultRef: profile.vaultRef || null,
        pii,
      });
      /* savePii skips empty values, so clearing an answer unsets it. */
      const unset = {};
      if (sensitive.isSoloParent === null) unset["fields.isSoloParent"] = 1;
      if (!sensitive.num_dependents) unset["fields.num_dependents"] = 1;
      if (Object.keys(unset).length) await IdentityVault.updateOne({ vaultRef }, { $unset: unset });
      if (!profile.vaultRef) await GemsProfile.updateOne({ _id: profile._id }, { $set: patch });
      clearSummaryCache();
    }
  }

  const after = await getStudentQuiet(profileId, term);
  const changes = diffFields(
    before.row,
    after.row,
    [...TERM_FIELDS, "isFirstGen"],
  );
  if (sensitiveChanged)
    changes.push({ field: "solo parent / dependents", before: "[vaulted]", after: "[vaulted]", redacted: true });

  if (changes.length) {
    await logActivity({
      req,
      user_id: user?._id,
      action: "VPAA_STUDENT_STATUS_UPDATE",
      description: `Updated student status for ${after.row.student_id || "a student"} (${term.school_year} ${term.semester} semester)${
        sensitiveChanged ? "; solo parent changed" : ""
      }`,
      resource_type: "profile",
      resource_id: before.profile._id,
      changes,
      metadata: { school_year: term.school_year, semester: term.semester },
      module: "vpaa",
    });
  }

  return {
    ...after.row,
    isSoloParent: after.sensitive.isSoloParent,
    num_dependents: after.sensitive.num_dependents,
  };
}

/* Row plus vaulted answers without an access log: the write path's own read. */
async function getStudentQuiet(profileId, term) {
  const { termDoc, profile } = await loadOne(profileId, term);
  const pii = (
    await loadDecryptedPiiBatch([profile.vaultRef], {
      fields: ["first_name", "last_name", ...SENSITIVE_KEYS],
    })
  ).get(profile.vaultRef) || {};
  return {
    profile,
    row: rowFrom(termDoc, profile, maskFullName(pii.first_name, pii.last_name) || "—"),
    sensitive: {
      isSoloParent: typeof pii.isSoloParent === "boolean" ? pii.isSoloParent : null,
      num_dependents: pii.num_dependents ? String(pii.num_dependents) : "",
    },
  };
}

export async function bulkUpdate({ term, profileIds, set, req, user }) {
  if (!Array.isArray(profileIds) || !profileIds.length)
    throw new VpaaInputError("Select at least one student.");
  if (profileIds.length > MAX_BULK)
    throw new VpaaInputError(`Tag up to ${MAX_BULK} students at a time.`);
  const ids = [...new Set(profileIds.map(String))]
    .filter((id) => mongoose.isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));
  const values = validateBulkSet(set);
  const updated = await writeStatuses({ profileIds: ids, term, set: values });

  await logActivity({
    req,
    user_id: user?._id,
    action: "VPAA_STUDENT_STATUS_BULK",
    description: `Tagged ${updated} student(s) for ${term.school_year} ${term.semester} semester: ${Object.entries(values)
      .map(([k, v]) => `${k}=${v || "not recorded"}`)
      .join(", ")}`,
    resource_type: "profile",
    metadata: { school_year: term.school_year, semester: term.semester, count: updated, set: values },
    module: "vpaa",
  });
  return { updated };
}

export async function importStatuses({ mode, term, status, scholarship_name, studentIds, req, user }) {
  if (!["preview", "commit"].includes(mode)) throw new VpaaInputError("Unknown import mode.");
  if (!IMPORT_STATUSES.includes(status)) throw new VpaaInputError("Pick the status to set.");
  const set = importSet(status, str(scholarship_name));
  const ids = normalizeStudentIds(studentIds);
  if (!ids.length) throw new VpaaInputError("The list has no student IDs.");

  const docs = await ProfileTerm.find({
    ...studentTermQuery(term),
    [`${ACAD}.student_id`]: { $in: ids },
  })
    .select(`profile_id ${ACAD}`)
    .lean();
  const byId = new Map(docs.map((d) => [d.affiliation.academic_information.student_id, d]));
  const profiles = await profilesFor(docs.map((d) => d.profile_id));

  const results = ids.map((sid, i) => {
    const doc = byId.get(sid);
    if (!doc) return { row: i + 1, student_id: sid, doc: null, result: "notfound" };
    const acad = {
      ...doc.affiliation.academic_information,
      isFirstGen:
        doc.affiliation.academic_information.isFirstGen ||
        profiles.get(String(doc.profile_id))?.affiliation?.academic_information?.isFirstGen ||
        "",
    };
    return { row: i + 1, student_id: sid, doc, result: alreadyHas(acad, set) ? "already" : "matched" };
  });
  const count = (r) => results.filter((x) => x.result === r).length;

  if (mode === "preview") {
    const names = await maskedNames([...profiles.values()]);
    return {
      matched: count("matched"),
      already: count("already"),
      notFound: count("notfound"),
      rows: results.map(({ row, student_id, doc, result }) => ({
        row,
        student_id,
        name: doc ? names.get(String(doc.profile_id)) || "—" : "—",
        college: doc?.affiliation?.academic_information?.college || "",
        result,
      })),
    };
  }

  const toWrite = results
    .filter((r) => r.result === "matched")
    .map((r) => new mongoose.Types.ObjectId(String(r.doc.profile_id)));
  const updated = toWrite.length ? await writeStatuses({ profileIds: toWrite, term, set }) : 0;
  await logActivity({
    req,
    user_id: user?._id,
    action: "VPAA_STUDENT_STATUS_IMPORT",
    description: `Imported ${status} list for ${term.school_year} ${term.semester} semester: ${updated} tagged, ${count(
      "already",
    )} already tagged, ${count("notfound")} not found`,
    resource_type: "profile",
    metadata: {
      school_year: term.school_year,
      semester: term.semester,
      status,
      set,
      updated,
      already: count("already"),
      not_found: count("notfound"),
    },
    module: "vpaa",
  });
  return { updated, already: count("already"), notFound: count("notfound") };
}

/* ── Summary (dashboard) ──────────────────────────────────────────────── */

const SUMMARY_TTL_MS = 5 * 60 * 1000;
const summaryCache = globalThis.__vpaaSummaryCache || new Map();
globalThis.__vpaaSummaryCache = summaryCache;

export function clearSummaryCache() {
  summaryCache.clear();
}

const BATCH = 1000;

export async function summary({ term, college }) {
  const key = `${term.school_year}|${term.semester}|${str(college)}`;
  const hit = summaryCache.get(key);
  if (hit && Date.now() - hit.at < SUMMARY_TTL_MS) return hit.value;

  const query = studentTermQuery(term);
  if (str(college)) query[`${ACAD}.college`] = str(college);
  const docs = await ProfileTerm.find(query).select(`profile_id ${ACAD}`).lean();
  const profiles = await profilesFor(docs.map((d) => d.profile_id));

  const refs = [...profiles.values()].map((p) => p.vaultRef).filter(Boolean);
  const pii = new Map();
  for (let i = 0; i < refs.length; i += BATCH) {
    const part = await loadDecryptedPiiBatch(refs.slice(i, i + BATCH), {
      fields: ["sexAtBirth", "isSoloParent"],
    });
    for (const [k, v] of part) pii.set(k, v);
  }

  const blank = () => ({ students: 0, scholars: 0, working: 0, soloParents: 0, firstGen: 0, none: 0 });
  const totals = blank();
  const colleges = new Map();
  const SEX_KEYS = [
    ["scholars", "Scholars"],
    ["working", "Working students"],
    ["soloParents", "Solo parents"],
    ["firstGen", "First-generation"],
  ];
  const bySex = Object.fromEntries(SEX_KEYS.map(([k]) => [k, { female: 0, male: 0, unknown: 0 }]));

  for (const d of docs) {
    const profile = profiles.get(String(d.profile_id));
    const acad = d.affiliation?.academic_information || {};
    const person = (profile && pii.get(profile.vaultRef)) || {};
    const flags = {
      scholars: acad.isScholar === "Yes",
      working: acad.isWorkingStudent === "Yes",
      soloParents: person.isSoloParent === true,
      firstGen: (acad.isFirstGen || profile?.affiliation?.academic_information?.isFirstGen) === "Yes",
      none: !str(acad.isScholar) && !str(acad.isWorkingStudent) && !str(acad.enrollment_status),
    };
    const name = acad.college || "Not specified";
    if (!colleges.has(name)) colleges.set(name, { college: name, ...blank() });
    for (const bucket of [totals, colleges.get(name)]) {
      bucket.students += 1;
      for (const [k, on] of Object.entries(flags)) if (on) bucket[k] += 1;
    }
    const sex = String(person.sexAtBirth || "").toLowerCase();
    const sexKey = sex === "female" ? "female" : sex === "male" ? "male" : "unknown";
    for (const [k] of SEX_KEYS) if (flags[k]) bySex[k][sexKey] += 1;
  }

  const value = {
    totals,
    byCollege: [...colleges.values()].sort((a, b) => a.college.localeCompare(b.college)),
    bySex: SEX_KEYS.map(([k, label]) => ({ key: k, label, ...bySex[k] })),
  };
  summaryCache.set(key, { at: Date.now(), value });
  return value;
}
