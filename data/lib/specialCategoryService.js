/* Special Categories: the student's declaration and the VPAA's validation.

   - A student fills in the five categories (data/lib/specialCategories.js)
     for the current academic year, attaches supporting documents, and
     submits. While submitted the declaration is locked.
   - The VPAA approves or rejects it (a rejection needs a reason). Only an
     approval copies the answers onto the profile: PWD, solo parent,
     dependents, indigent and child of a solo parent into the Identity Vault,
     working student onto the year's term records. Reports read those, so
     they count approved answers only.
   - A walk-in student's answers can be recorded by the VPAA directly; that
     counts as approved.

   The answers are sensitive, so the declaration stores them encrypted
   (encryptValue) and the VPAA's read of one declaration is logged. */

import mongoose from "mongoose";
import Declaration from "@/models/specialCategoryDeclaration";
import GemsProfile from "@/models/profile";
import ProfileTerm from "@/models/profileTerm";
import UserAuth from "@/models/user";
import IdentityVault from "@/models/identityVault";
import { loadDecryptedPiiBatch } from "@/data/lib/profileBroker";
import { decryptValue, encryptValue, maskFullName } from "@/data/lib/identityVault";
import { savePii } from "@/data/lib/vaultWriter";
import { logActivity } from "@/data/lib/activityLog";
import { createNotifications, getUserIdsByRole } from "@/data/lib/notifications";
import { activeTerm, clearSummaryCache, escapeRegex } from "@/data/lib/vpaaStudents";
import {
  CATEGORY_KEYS,
  CATEGORY_LABELS,
  REMARKS_MAX,
  SpecialCategoryInputError,
  declaredCategories,
  isComplete,
  validateAnswers,
  validateDocuments,
  validateRemarks,
} from "@/data/lib/specialCategories";
import { hasPwdFormData, sanitizePwdForm } from "@/data/lib/pwdForm";

const ACAD = "affiliation.academic_information";
const REVIEWABLE = ["submitted", "approved", "rejected"];
const MAX_QUEUE_SCAN = 5000;
const MAX_PAGE_SIZE = 100;
const YEAR_RE = /^\d{4}-\d{4}$/;

const str = (value) => (value == null ? "" : String(value).trim());
const fileUrl = (key) => `/api/files/proxy?key=${encodeURIComponent(key)}`;

/* ── Encoding ─────────────────────────────────────────────────────────── */

function readAnswers(doc) {
  const raw = doc?.answers_enc ? decryptValue(doc.answers_enc) : null;
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const key of CATEGORY_KEYS) out[key] = str(src[key]);
  out.pwd_type = str(src.pwd_type);
  out.num_dependents = str(src.num_dependents);
  return out;
}

function readRemarks(doc) {
  const raw = doc?.remarks_enc ? decryptValue(doc.remarks_enc) : null;
  return raw == null ? "" : String(raw);
}

function readPwdForm(doc) {
  if (!doc?.pwd_form_enc) return null;
  const raw = decryptValue(doc.pwd_form_enc);
  if (!raw || typeof raw !== "object") return null;
  const clean = sanitizePwdForm(raw);
  return hasPwdFormData(clean) ? clean : null;
}

const encodeRemarks = (text) => (text ? encryptValue(text) : null);

/* Who did each step, for the timeline. The student sees "VPAA office"
   rather than a staff account name. */
async function historyOut(history = [], { forVpaa }) {
  let names = new Map();
  if (forVpaa) {
    const ids = [...new Set(history.map((h) => h.by).filter(Boolean).map(String))];
    const users = await UserAuth.find({ _id: { $in: ids } }).select("username").lean();
    names = new Map(users.map((u) => [String(u._id), u.username]));
  }
  return history.map((h) => ({
    action: h.action,
    at: h.at,
    remarks: h.remarks || "",
    by_role: h.by_role || "",
    by_name:
      forVpaa && h.by
        ? names.get(String(h.by)) || (h.by_role === "VPAA" ? "VPAA office" : "Student")
        : h.by_role === "VPAA"
          ? "VPAA office"
          : "You",
  }));
}

async function declarationOut(doc, { forVpaa = false, name } = {}) {
  if (!doc) return null;
  const answers = readAnswers(doc);
  const isPwd = answers.pwd === "yes";
  const pwdForm = isPwd ? readPwdForm(doc) : null;
  const out = {
    id: String(doc._id),
    school_year: doc.school_year,
    status: doc.status,
    answers,
    declared: declaredCategories(answers),
    remarks: readRemarks(doc),
    pwd_form: pwdForm,
    has_pwd_form: Boolean(pwdForm),
    documents: (doc.documents || []).map((d) => ({
      category: d.category,
      key: d.key,
      name: d.name || "",
      uploaded_at: d.uploaded_at || null,
      url: fileUrl(d.key),
    })),
    submitted_at: doc.submitted_at || null,
    reviewed_at: doc.reviewed_at || null,
    review_remarks: doc.review_remarks || "",
    recorded_directly: Boolean(doc.recorded_directly),
    history: await historyOut(doc.history || [], { forVpaa }),
    student_id: doc.student_id || "",
    college: doc.college || "",
    updated_at: doc.updatedAt || null,
  };
  if (forVpaa) out.name = name || "—";
  return out;
}

/* ── Student side ─────────────────────────────────────────────────────── */

/* The academic year a student declares for: the active term's year, or the
   student's latest term when no term is active. Returns null when the
   caller is not a student. */
async function studentContext(user) {
  const profileId = user?.personal_info_id;
  if (!profileId || !mongoose.isValidObjectId(String(profileId))) return null;

  const active = await activeTerm();
  const studentTerm = { profile_id: profileId, [`${ACAD}.student_id`]: { $nin: [null, ""] } };
  let termDoc = null;
  if (active) {
    termDoc = await ProfileTerm.findOne({ ...studentTerm, school_year: active.school_year })
      .sort({ semester: 1 })
      .select(`school_year ${ACAD}`)
      .lean();
  } else {
    const terms = await ProfileTerm.find(studentTerm).select(`school_year semester ${ACAD}`).lean();
    termDoc = terms.sort((a, b) => b.school_year.localeCompare(a.school_year))[0] || null;
  }
  if (!termDoc) {
    /* No term record for the year yet (the term records are written by
       imports, not by the profile form): a profile that is a Student with a
       student ID still declares, for the active year. */
    const profile = await GemsProfile.findById(profileId)
      .select(`affiliation.person_type ${ACAD}`)
      .lean();
    const acad = profile?.affiliation?.academic_information || {};
    if (active && profile?.affiliation?.person_type === "Student" && str(acad.student_id)) {
      termDoc = { school_year: active.school_year, affiliation: { academic_information: acad } };
    }
  }
  if (!termDoc) return { eligible: false, school_year: active?.school_year || "" };

  const acad = termDoc.affiliation?.academic_information || {};
  return {
    eligible: true,
    profileId: new mongoose.Types.ObjectId(String(profileId)),
    school_year: termDoc.school_year,
    student_id: acad.student_id || "",
    college: acad.college || "",
  };
}

async function requireStudent(user) {
  const ctx = await studentContext(user);
  if (!ctx?.eligible)
    throw new SpecialCategoryInputError(
      "Special Categories are for students with an enrollment record this academic year.",
      403,
    );
  return ctx;
}

/** GET for the student: this year's declaration (or null) and past years. */
export async function getMine(user) {
  const ctx = await studentContext(user);
  if (!ctx?.eligible)
    return { eligible: false, school_year: ctx?.school_year || "", declaration: null, past: [] };

  const docs = await Declaration.find({ profile_id: ctx.profileId })
    .sort({ school_year: -1 })
    .lean();
  const current = docs.find((d) => d.school_year === ctx.school_year) || null;
  return {
    eligible: true,
    school_year: ctx.school_year,
    declaration: await declarationOut(current),
    past: docs
      .filter((d) => d.school_year !== ctx.school_year)
      .map((d) => ({ school_year: d.school_year, status: d.status, reviewed_at: d.reviewed_at || null })),
  };
}

/** Saves the student's draft. Reopens an approved or rejected one. */
export async function saveMine(user, body = {}) {
  const ctx = await requireStudent(user);
  const answers = validateAnswers(body.answers);
  const documents = validateDocuments(body.documents, String(user._id));
  const remarks = validateRemarks(body.remarks);

  const existing = await Declaration.findOne({ profile_id: ctx.profileId, school_year: ctx.school_year })
    .select("status")
    .lean();
  if (existing?.status === "submitted")
    throw new SpecialCategoryInputError(
      "Your declaration is with the VPAA office for validation. You can change it after it is reviewed.",
      409,
    );

  const set = {
    user_id: user._id,
    student_id: ctx.student_id,
    college: ctx.college,
    status: "draft",
    answers_enc: encryptValue(answers),
    remarks_enc: encodeRemarks(remarks),
    documents,
  };

  let doc;
  if (existing) {
    const update = { $set: set };
    if (existing.status !== "draft")
      update.$push = { history: { action: "updated", by: user._id, by_role: user.role || "", at: new Date() } };
    doc = await Declaration.findOneAndUpdate(
      { _id: existing._id, status: existing.status },
      update,
      { new: true },
    ).lean();
    if (!doc)
      throw new SpecialCategoryInputError("Your declaration changed meanwhile. Reload the page and try again.", 409);
  } else {
    try {
      doc = (
        await Declaration.create({
          profile_id: ctx.profileId,
          school_year: ctx.school_year,
          ...set,
        })
      ).toObject();
    } catch (err) {
      if (err?.code === 11000)
        throw new SpecialCategoryInputError("Your declaration changed meanwhile. Reload the page and try again.", 409);
      throw err;
    }
  }
  return { declaration: await declarationOut(doc) };
}

/** Sends the saved draft to the VPAA. */
export async function submitMine(user, { req } = {}) {
  const ctx = await requireStudent(user);
  const current = await Declaration.findOne({ profile_id: ctx.profileId, school_year: ctx.school_year }).lean();
  if (!current) throw new SpecialCategoryInputError("Save your answers before submitting.", 400);
  if (current.status === "submitted")
    throw new SpecialCategoryInputError("Your declaration is already with the VPAA office.", 409);
  if (current.status !== "draft")
    throw new SpecialCategoryInputError("Update your declaration before submitting it again.", 409);
  if (!isComplete(readAnswers(current)))
    throw new SpecialCategoryInputError("Answer every category before submitting.", 400);

  const now = new Date();
  const doc = await Declaration.findOneAndUpdate(
    { _id: current._id, status: "draft" },
    {
      $set: { status: "submitted", submitted_at: now, reviewed_at: null, reviewed_by: null, review_remarks: "" },
      $push: { history: { action: "submitted", by: user._id, by_role: user.role || "", at: now } },
    },
    { new: true },
  ).lean();
  if (!doc) throw new SpecialCategoryInputError("Your declaration changed meanwhile. Reload the page and try again.", 409);

  await logActivity({
    req,
    user_id: user._id,
    action: "SPECIAL_CATEGORY_SUBMIT",
    description: `Submitted Special Categories for ${doc.school_year} for validation`,
    resource_type: "special_category_declaration",
    resource_id: doc._id,
    metadata: { school_year: doc.school_year },
    module: "vpaa",
  });

  /* A failed notification must not undo a saved submission. */
  try {
    await createNotifications({
      recipientIds: await getUserIdsByRole("VPAA", user._id),
      senderId: user._id,
      type: "special_category_submitted",
      title: "Special Categories for validation",
      message: `Student ${doc.student_id || ""} submitted Special Categories for ${doc.school_year}.`.replace(/\s+/g, " "),
      metadata: { link: "/vpaa/special-categories", declaration_id: String(doc._id) },
    });
  } catch (err) {
    console.error("[special-categories] notify VPAA failed:", err?.message);
  }

  return { declaration: await declarationOut(doc) };
}

/* ── Applying an approved declaration ─────────────────────────────────── */

const toBool = (answer) => (answer === "yes" ? true : answer === "no" ? false : null);

/* Copies approved answers onto the profile. "Prefer not to say" and a blank
   answer clear the stored value, so a report never keeps an old answer the
   student has since withheld. */
export async function applyApproved(profileId, schoolYear, answers) {
  const profile = await GemsProfile.findById(profileId).select("vaultRef").lean();
  if (!profile) throw new SpecialCategoryInputError("Student profile not found.", 404);

  const bools = {
    isPWD: toBool(answers.pwd),
    isSoloParent: toBool(answers.soloParent),
    isIndigent: toBool(answers.indigent),
    isChildOfSoloParent: toBool(answers.childOfSoloParent),
  };
  const pii = {};
  const unset = {};
  for (const [field, value] of Object.entries(bools)) {
    if (value === null) unset[`fields.${field}`] = 1;
    else pii[field] = value;
  }
  if (answers.pwd === "yes" && answers.pwd_type) pii.pwd_type = answers.pwd_type;
  else unset["fields.pwd_type"] = 1;
  if (answers.soloParent === "yes" && answers.num_dependents) pii.num_dependents = answers.num_dependents;
  else unset["fields.num_dependents"] = 1;

  const { vaultRef, patch } = await savePii({
    profileId: profile._id,
    vaultRef: profile.vaultRef || null,
    pii,
  });
  if (Object.keys(unset).length) await IdentityVault.updateOne({ vaultRef }, { $unset: unset });
  if (!profile.vaultRef) await GemsProfile.updateOne({ _id: profile._id }, { $set: patch });

  const working = answers.workingStudent === "yes" ? "Yes" : answers.workingStudent === "no" ? "No" : null;
  if (working) {
    const set = { [`${ACAD}.isWorkingStudent`]: working };
    await ProfileTerm.updateMany(
      { profile_id: profile._id, school_year: schoolYear, [`${ACAD}.student_id`]: { $nin: [null, ""] } },
      { $set: set },
    );
    const active = await activeTerm();
    if (active?.school_year === schoolYear)
      await GemsProfile.updateOne({ _id: profile._id }, { $set: set });
  }

  clearSummaryCache();
}

/* ── VPAA side ────────────────────────────────────────────────────────── */

async function maskedNameMap(profileIds) {
  const profiles = await GemsProfile.find({ _id: { $in: profileIds } }).select("vaultRef").lean();
  const pii = await loadDecryptedPiiBatch(
    profiles.map((p) => p.vaultRef).filter(Boolean),
    { fields: ["first_name", "last_name"] },
  );
  const out = new Map();
  for (const p of profiles) {
    const person = pii.get(p.vaultRef) || {};
    out.set(String(p._id), maskFullName(person.first_name, person.last_name) || "—");
  }
  return out;
}

/** The validation queue. Drafts are never shown to the VPAA. */
export async function listQueue({ status, school_year, category, college, q, page, limit } = {}) {
  const tab = str(status) || "submitted";
  if (tab !== "all" && !REVIEWABLE.includes(tab))
    throw new SpecialCategoryInputError("Unknown status filter.");
  const cat = str(category);
  if (cat && !CATEGORY_KEYS.includes(cat)) throw new SpecialCategoryInputError("Unknown category.");

  const base = { status: { $in: REVIEWABLE } };
  const query = { ...base };
  if (str(school_year)) query.school_year = str(school_year);
  if (str(college)) query.college = str(college);
  if (str(q)) query.student_id = { $regex: `^${escapeRegex(str(q))}` };

  const [docs, colleges, schoolYears] = await Promise.all([
    Declaration.find(query)
      .select("profile_id school_year student_id college status answers_enc pwd_form_enc documents submitted_at reviewed_at recorded_directly")
      .sort({ submitted_at: -1, _id: -1 })
      .limit(MAX_QUEUE_SCAN)
      .lean(),
    Declaration.distinct("college", base),
    Declaration.distinct("school_year", base),
  ]);

  let matched = docs.map((d) => ({ doc: d, answers: readAnswers(d) }));
  if (cat) matched = matched.filter((m) => m.answers[cat] === "yes");

  const counts = { submitted: 0, approved: 0, rejected: 0, all: matched.length };
  for (const m of matched) counts[m.doc.status] += 1;

  let rows = tab === "all" ? matched : matched.filter((m) => m.doc.status === tab);
  /* The oldest submission is reviewed first. */
  if (tab === "submitted") rows = [...rows].reverse();

  const size = Math.min(Math.max(Number(limit) || 25, 1), MAX_PAGE_SIZE);
  const pageNo = Math.max(Number(page) || 1, 1);
  const pageRows = rows.slice((pageNo - 1) * size, pageNo * size);
  const names = await maskedNameMap(pageRows.map((m) => m.doc.profile_id));

  return {
    rows: pageRows.map(({ doc, answers }) => ({
      id: String(doc._id),
      student_id: doc.student_id || "",
      name: names.get(String(doc.profile_id)) || "—",
      college: doc.college || "",
      school_year: doc.school_year,
      status: doc.status,
      declared: declaredCategories(answers),
      has_pwd_form: answers.pwd === "yes" && Boolean(doc.pwd_form_enc),
      doc_count: (doc.documents || []).length,
      submitted_at: doc.submitted_at || null,
      reviewed_at: doc.reviewed_at || null,
      recorded_directly: Boolean(doc.recorded_directly),
    })),
    total: rows.length,
    page: pageNo,
    limit: size,
    counts,
    colleges: colleges.filter(Boolean).sort(),
    school_years: schoolYears.filter(Boolean).sort().reverse(),
    truncated: docs.length >= MAX_QUEUE_SCAN,
  };
}

async function findReviewable(id) {
  if (!mongoose.isValidObjectId(String(id))) throw new SpecialCategoryInputError("Declaration not found.", 404);
  const doc = await Declaration.findById(id).lean();
  if (!doc || !REVIEWABLE.includes(doc.status))
    throw new SpecialCategoryInputError("Declaration not found.", 404);
  return doc;
}

/** One declaration for the review dialog. Each read is logged. */
export async function getOne({ id, req, user }) {
  const doc = await findReviewable(id);
  const names = await maskedNameMap([doc.profile_id]);

  /* logPiiAccess only records the full-PII roles, so this read is logged
     directly: who opened which student's declaration. */
  await logActivity({
    req,
    user_id: user?._id,
    action: "PII_ACCESS",
    description: `Viewed Special Categories of ${doc.student_id || "a student"} for ${doc.school_year} (VPAA validation)`,
    severity: "warning",
    resource_type: "special_category_declaration",
    resource_id: doc._id,
    metadata: {
      role: user?.role,
      profile_id: String(doc.profile_id),
      school_year: doc.school_year,
      fields: [...CATEGORY_KEYS, "pwd_type", "num_dependents", "documents"],
      context: "vpaa-special-categories",
    },
    module: "vpaa",
  });

  return { declaration: await declarationOut(doc, { forVpaa: true, name: names.get(String(doc.profile_id)) }) };
}

async function notifyStudent(doc, user, { title, message }) {
  if (!doc.user_id) return;
  try {
    await createNotifications({
      recipientIds: [doc.user_id],
      senderId: user?._id,
      type: "special_category_reviewed",
      title,
      message,
      metadata: { link: "/dashboard/special-categories", declaration_id: String(doc._id) },
    });
  } catch (err) {
    console.error("[special-categories] notify student failed:", err?.message);
  }
}

/** Approve or reject a submitted declaration. */
export async function review({ id, decision, remarks, req, user }) {
  const choice = str(decision);
  if (!["approve", "reject"].includes(choice))
    throw new SpecialCategoryInputError("Choose Approve or Reject.");
  const note = str(remarks);
  if (note.length > REMARKS_MAX)
    throw new SpecialCategoryInputError(`Remarks must be at most ${REMARKS_MAX} characters.`);
  if (choice === "reject" && !note)
    throw new SpecialCategoryInputError("Give the reason for rejecting, so the student can fix it.");

  const doc = await findReviewable(id);
  if (doc.status !== "submitted")
    throw new SpecialCategoryInputError("This declaration was already reviewed.", 409);

  const answers = readAnswers(doc);
  if (choice === "approve") await applyApproved(doc.profile_id, doc.school_year, answers);

  const now = new Date();
  const status = choice === "approve" ? "approved" : "rejected";
  const updated = await Declaration.findOneAndUpdate(
    { _id: doc._id, status: "submitted" },
    {
      $set: { status, reviewed_by: user?._id || null, reviewed_at: now, review_remarks: note },
      $push: { history: { action: status, by: user?._id || null, by_role: user?.role || "", at: now, remarks: note } },
    },
    { new: true },
  ).lean();
  if (!updated) throw new SpecialCategoryInputError("This declaration was already reviewed.", 409);

  await logActivity({
    req,
    user_id: user?._id,
    action: "VPAA_SPECIAL_CATEGORY_REVIEW",
    description: `${status === "approved" ? "Approved" : "Rejected"} Special Categories of ${
      doc.student_id || "a student"
    } for ${doc.school_year}`,
    resource_type: "special_category_declaration",
    resource_id: doc._id,
    metadata: { school_year: doc.school_year, decision: status },
    module: "vpaa",
  });

  await notifyStudent(updated, user, {
    title: status === "approved" ? "Special Categories approved" : "Special Categories need changes",
    message:
      status === "approved"
        ? `The VPAA office approved your Special Categories for ${doc.school_year}.`
        : `The VPAA office returned your Special Categories for ${doc.school_year}: ${note}`,
  });

  return { declaration: await declarationOut(updated, { forVpaa: true, name: (await maskedNameMap([doc.profile_id])).get(String(doc.profile_id)) }) };
}

/* Shared student resolution for a given Student ID and Academic Year.
   Checks ProfileTerm first, then falls back to GemsProfile (person_type Student). */
async function resolveStudentForYear(sid, year) {
  let terms = await ProfileTerm.find({ school_year: year, [`${ACAD}.student_id`]: sid })
    .select(`profile_id semester ${ACAD}`)
    .lean();
  if (!terms.length) {
    terms = await GemsProfile.find({ "affiliation.person_type": "Student", [`${ACAD}.student_id`]: sid })
      .select(ACAD)
      .lean();
    terms = terms.map((p) => ({ profile_id: p._id, affiliation: p.affiliation }));
  }
  const profileIds = [...new Set(terms.map((t) => String(t.profile_id)))];
  if (!profileIds.length) return { status: "not_found" };
  if (profileIds.length > 1) return { status: "conflict", count: profileIds.length };
  return {
    status: "ok",
    profileId: new mongoose.Types.ObjectId(profileIds[0]),
    acad: terms[0].affiliation?.academic_information || {},
  };
}

/**
 * Live walk-in lookup for VPAA: verifies a Student ID for the chosen academic
 * year, returns masked identity + college/course/year, and warns if a
 * reviewable (non-draft) declaration already exists for that year.
 */
export async function lookupWalkInStudent({ student_id, school_year } = {}) {
  const sid = str(student_id);
  const year = str(school_year);
  if (!sid) throw new SpecialCategoryInputError("Enter a student ID.");
  if (!YEAR_RE.test(year)) throw new SpecialCategoryInputError("Choose the academic year.");

  const resolved = await resolveStudentForYear(sid, year);
  if (resolved.status === "not_found") {
    return {
      found: false,
      conflict: false,
      message: `No student ${sid} is enrolled in AY ${year}.`,
      student: null,
      existing: null,
    };
  }
  if (resolved.status === "conflict") {
    return {
      found: false,
      conflict: true,
      message: `More than one profile has student ID ${sid} in AY ${year}. Fix the records first.`,
      student: null,
      existing: null,
    };
  }

  const { profileId, acad } = resolved;
  const [names, existing] = await Promise.all([
    maskedNameMap([profileId]),
    Declaration.findOne({ profile_id: profileId, school_year: year })
      .select("status answers_enc pwd_form_enc documents recorded_directly reviewed_at submitted_at updatedAt")
      .lean(),
  ]);

  let existingSummary = null;
  /* Student drafts remain private and are never disclosed to the VPAA. */
  if (existing && REVIEWABLE.includes(existing.status)) {
    const existingAnswers = readAnswers(existing);
    existingSummary = {
      id: String(existing._id),
      status: existing.status,
      declared: declaredCategories(existingAnswers),
      doc_count: (existing.documents || []).length,
      has_pwd_form: existingAnswers.pwd === "yes" && Boolean(existing.pwd_form_enc),
      recorded_directly: Boolean(existing.recorded_directly),
      updated_at: existing.reviewed_at || existing.submitted_at || existing.updatedAt || null,
    };
  }

  return {
    found: true,
    conflict: false,
    message: "",
    student: {
      student_id: sid,
      name: names.get(String(profileId)) || "—",
      college: acad.college || "",
      course: acad.course || "",
      year_level: acad.year_level || "",
    },
    existing: existingSummary,
  };
}

/** A walk-in: the VPAA records the answers directly; they count as approved. */
export async function recordDirect({ student_id, school_year, answers, remarks, documents, pwd_form, req, user }) {
  const sid = str(student_id);
  const year = str(school_year);
  if (!sid) throw new SpecialCategoryInputError("Enter the student ID.");
  if (!YEAR_RE.test(year)) throw new SpecialCategoryInputError("Choose the academic year.");
  const clean = validateAnswers(answers);
  if (!isComplete(clean)) throw new SpecialCategoryInputError("Answer every category.");
  const note = str(remarks);
  if (note.length > REMARKS_MAX)
    throw new SpecialCategoryInputError(`Remarks must be at most ${REMARKS_MAX} characters.`);

  const resolved = await resolveStudentForYear(sid, year);
  if (resolved.status === "not_found")
    throw new SpecialCategoryInputError(`No student ${sid} is enrolled in ${year}.`, 404);
  if (resolved.status === "conflict")
    throw new SpecialCategoryInputError(`More than one profile has student ID ${sid} in ${year}. Fix the records first.`, 409);
  const { profileId, acad } = resolved;
  const owner = await UserAuth.findOne({ personal_info_id: profileId }).select("_id").lean();

  /* Scans the VPAA office attaches (uploaded by this VPAA account) join the
     documents already on the declaration, for the categories still Yes. */
  const added = validateDocuments(documents, user?._id ? String(user._id) : null);
  const existing = await Declaration.findOne({ profile_id: profileId, school_year: year })
    .select("documents")
    .lean();
  const yes = new Set(declaredCategories(clean));
  const keptDocs = validateDocuments(
    [...(existing?.documents || []), ...added].filter((d) => yes.has(d.category)),
  );

  await applyApproved(profileId, year, clean);

  const pwdFormClean =
    clean.pwd === "yes" && hasPwdFormData(pwd_form)
      ? sanitizePwdForm(pwd_form)
      : null;

  const now = new Date();
  const doc = await Declaration.findOneAndUpdate(
    { profile_id: profileId, school_year: year },
    {
      $set: {
        user_id: owner?._id || null,
        student_id: sid,
        college: acad.college || "",
        status: "approved",
        answers_enc: encryptValue(clean),
        ...(pwdFormClean ? { pwd_form_enc: encryptValue(pwdFormClean) } : clean.pwd !== "yes" ? { pwd_form_enc: null } : {}),
        documents: keptDocs,
        recorded_directly: true,
        reviewed_by: user?._id || null,
        reviewed_at: now,
        review_remarks: note,
      },
      $push: { history: { action: "recorded", by: user?._id || null, by_role: user?.role || "", at: now, remarks: note } },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();

  await logActivity({
    req,
    user_id: user?._id,
    action: "VPAA_SPECIAL_CATEGORY_RECORD",
    description: `Recorded Special Categories of ${sid} for ${year} (walk-in)`,
    resource_type: "special_category_declaration",
    resource_id: doc._id,
    metadata: { school_year: year },
    module: "vpaa",
  });

  await notifyStudent(doc, user, {
    title: "Special Categories recorded",
    message: `The VPAA office recorded your Special Categories for ${year}.`,
  });

  const names = await maskedNameMap([profileId]);
  return { declaration: await declarationOut(doc, { forVpaa: true, name: names.get(String(profileId)) }) };
}

/**
 * Encodes or updates the Person With Disability Form on an existing PWD
 * declaration (VPAA only). Refused when the declaration is not marked PWD.
 */
export async function savePwdForm({ id, pwdForm, req, user }) {
  const doc = await findReviewable(id);
  const answers = readAnswers(doc);
  if (answers.pwd !== "yes") {
    throw new SpecialCategoryInputError(
      "The Person With Disability Form is only available for PWD declarations.",
      400,
    );
  }

  const clean = sanitizePwdForm(pwdForm);
  const encoded = hasPwdFormData(clean) ? encryptValue(clean) : null;
  const now = new Date();

  const updated = await Declaration.findByIdAndUpdate(
    doc._id,
    {
      $set: { pwd_form_enc: encoded },
      $push: {
        history: {
          action: "updated",
          by: user?._id || null,
          by_role: user?.role || "",
          at: now,
          remarks: encoded
            ? "Encoded Person With Disability Form"
            : "Cleared Person With Disability Form",
        },
      },
    },
    { new: true },
  ).lean();

  await logActivity({
    req,
    user_id: user?._id,
    action: "VPAA_PWD_FORM_SAVE",
    description: `Updated Person With Disability Form for ${doc.student_id || "a student"} (${doc.school_year})`,
    resource_type: "special_category_declaration",
    resource_id: doc._id,
    metadata: { school_year: doc.school_year, has_pwd_form: Boolean(encoded) },
    module: "vpaa",
  });

  const names = await maskedNameMap([doc.profile_id]);
  return {
    declaration: await declarationOut(updated, {
      forVpaa: true,
      name: names.get(String(doc.profile_id)),
    }),
  };
}

const SUMMARY_BATCH = 1000;

/**
 * Dashboard counts and aggregate breakdowns for an academic year (approved
 * answers only, strictly counts-only — never exposes individual identities).
 */
export async function categorySummary({ school_year, college } = {}) {
  let year = str(school_year);
  if (!year) year = (await activeTerm())?.school_year || "";
  const collegeFilter = str(college);

  const query = { status: { $in: REVIEWABLE } };
  if (year) query.school_year = year;
  if (collegeFilter) {
    query.college =
      collegeFilter === "Not specified"
        ? { $in: ["", null, "Not specified"] }
        : collegeFilter;
  }

  const docs = await Declaration.find(query)
    .select("profile_id status college answers_enc pwd_form_enc")
    .lean();

  const approved = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, 0]));
  const bySexMap = Object.fromEntries(
    CATEGORY_KEYS.map((k) => [k, { key: k, label: CATEGORY_LABELS[k], total: 0, female: 0, male: 0, unknown: 0 }]),
  );
  const byCollegeMap = new Map();
  const byPwdTypeMap = new Map();

  let pending = 0;
  let rejected = 0;
  let approvedDeclarations = 0;
  let pwdFormsEncoded = 0;
  const approvedDocs = [];

  for (const d of docs) {
    if (d.status === "submitted") pending += 1;
    else if (d.status === "rejected") rejected += 1;
    else if (d.status === "approved") {
      approvedDeclarations += 1;
      approvedDocs.push({ doc: d, answers: readAnswers(d) });
    }
  }

  /* Load sexAtBirth in batches strictly for aggregate counts. */
  const sexByProfileId = new Map();
  if (approvedDocs.length > 0) {
    const profileIds = [...new Set(approvedDocs.map(({ doc }) => String(doc.profile_id)))];
    const profiles = await GemsProfile.find({ _id: { $in: profileIds } })
      .select("vaultRef")
      .lean();
    const refs = [...new Set(profiles.map((p) => p.vaultRef).filter(Boolean))];
    const pii = new Map();
    for (let i = 0; i < refs.length; i += SUMMARY_BATCH) {
      const part = await loadDecryptedPiiBatch(refs.slice(i, i + SUMMARY_BATCH), {
        fields: ["sexAtBirth"],
      });
      for (const [k, v] of part) pii.set(k, v);
    }
    for (const p of profiles) {
      const rawSex = String(pii.get(p.vaultRef)?.sexAtBirth || "").trim().toLowerCase();
      const sexKey = rawSex === "female" ? "female" : rawSex === "male" ? "male" : "unknown";
      sexByProfileId.set(String(p._id), sexKey);
    }
  }

  for (const { doc, answers } of approvedDocs) {
    const declared = declaredCategories(answers);
    const sexKey = sexByProfileId.get(String(doc.profile_id)) || "unknown";
    const colName = str(doc.college) || "Not specified";

    if (!byCollegeMap.has(colName)) {
      byCollegeMap.set(colName, {
        college: colName,
        total: 0,
        ...Object.fromEntries(CATEGORY_KEYS.map((k) => [k, 0])),
      });
    }
    const colRow = byCollegeMap.get(colName);
    colRow.total += 1;

    for (const key of declared) {
      approved[key] += 1;
      colRow[key] += 1;
      bySexMap[key].total += 1;
      bySexMap[key][sexKey] += 1;
    }

    if (answers.pwd === "yes") {
      if (doc.pwd_form_enc) pwdFormsEncoded += 1;
      const typeLabel = str(answers.pwd_type) || "Not specified";
      if (!byPwdTypeMap.has(typeLabel)) {
        byPwdTypeMap.set(typeLabel, { type: typeLabel, total: 0, female: 0, male: 0, unknown: 0 });
      }
      const typeRow = byPwdTypeMap.get(typeLabel);
      typeRow.total += 1;
      typeRow[sexKey] += 1;
    }
  }

  const byCollege = [...byCollegeMap.values()].sort((a, b) => a.college.localeCompare(b.college));
  const bySex = CATEGORY_KEYS.map((k) => bySexMap[k]);
  const byPwdType = [...byPwdTypeMap.values()].sort(
    (a, b) => b.total - a.total || a.type.localeCompare(b.type),
  );

  return {
    school_year: year,
    college: collegeFilter,
    pending,
    rejected,
    approvedDeclarations,
    pwdFormsEncoded,
    approved,
    byCollege,
    bySex,
    byPwdType,
    labels: CATEGORY_LABELS,
  };
}
