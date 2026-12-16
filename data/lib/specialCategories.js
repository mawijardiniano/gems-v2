/* Special Categories: a student declares them per academic year, with
   supporting documents, and the VPAA office approves or rejects the
   declaration. Only approved answers reach the profile (and so the reports).
   Pure, so the routes, the pages and node --test share it. */

export const CATEGORY_KEYS = [
  "pwd",
  "soloParent",
  "indigent",
  "childOfSoloParent",
  "workingStudent",
];

export const CATEGORY_LABELS = {
  pwd: "Person with Disability (PWD)",
  soloParent: "Solo Parent",
  indigent: "Indigent",
  childOfSoloParent: "Child of a Solo Parent",
  workingStudent: "Working Student",
};

/* What a supporting document usually is, shown as a hint. */
export const CATEGORY_HINTS = {
  pwd: "PWD ID or medical certificate",
  soloParent: "Solo Parent ID",
  indigent: "Certificate of indigency",
  childOfSoloParent: "Your parent's Solo Parent ID",
  workingStudent: "Certificate of employment or company ID",
};

export const ANSWERS = ["yes", "no", "prefer_not"];
export const ANSWER_LABELS = { yes: "Yes", no: "No", prefer_not: "Prefer not to say" };

export const PWD_TYPES = [
  "Psychosocial Disability",
  "Chronic Illness",
  "Learning Disability",
  "Visual Disability",
  "Hearing Disability",
  "Physical Disability",
  "Mental Disability",
  "Speech and Language Impairment",
  "Multiple Disabilities",
];

export const STATUSES = ["draft", "submitted", "approved", "rejected"];
export const STATUS_LABELS = {
  draft: "Not submitted",
  submitted: "For validation",
  approved: "Approved",
  rejected: "Rejected",
};

export const DOC_FOLDER = "special-category-docs";
export const MAX_DOCS_PER_CATEGORY = 3;
export const REMARKS_MAX = 500;
export const DOC_NAME_MAX = 200;

export class SpecialCategoryInputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "SpecialCategoryInputError";
    this.status = status;
  }
}

const str = (value) => (value == null ? "" : String(value).trim());

/** "2026-2027" for { school_year: "2026-2027", semester: "1st" }. */
export function academicYearOf(term) {
  return str(term?.school_year);
}

/** The answers, normalized; throws on anything unexpected. */
export function validateAnswers(answers = {}) {
  const src = answers && typeof answers === "object" ? answers : {};
  const out = {};
  for (const key of CATEGORY_KEYS) {
    const value = str(src[key]);
    if (value && !ANSWERS.includes(value))
      throw new SpecialCategoryInputError(`${CATEGORY_LABELS[key]}: choose Yes, No or Prefer not to say.`);
    out[key] = value;
  }

  out.pwd_type = "";
  if (out.pwd === "yes") {
    const type = str(src.pwd_type);
    if (!type) throw new SpecialCategoryInputError("Choose the type of disability.");
    if (!PWD_TYPES.includes(type))
      throw new SpecialCategoryInputError("That type of disability is not on the list.");
    out.pwd_type = type;
  }

  out.num_dependents = "";
  if (out.soloParent === "yes") {
    const deps = str(src.num_dependents);
    if (deps && !/^\d{1,2}$/.test(deps))
      throw new SpecialCategoryInputError("Number of dependents must be a whole number from 0 to 99.");
    out.num_dependents = deps ? String(Number(deps)) : "";
  }
  return out;
}

/** The documents, normalized. `userId` (when given) must own every key. */
export function validateDocuments(docs, userId = null) {
  if (docs == null) return [];
  if (!Array.isArray(docs)) throw new SpecialCategoryInputError("Documents must be a list.");
  const perCategory = {};
  const out = [];
  for (const doc of docs) {
    const category = str(doc?.category);
    const key = str(doc?.key);
    const name = str(doc?.name) || key.split("/").pop() || "document";
    if (!CATEGORY_KEYS.includes(category))
      throw new SpecialCategoryInputError("A document has an unknown category.");
    const prefix = userId ? `${DOC_FOLDER}/${userId}/` : `${DOC_FOLDER}/`;
    if (!key.startsWith(prefix) || key.split("/").includes(".."))
      throw new SpecialCategoryInputError("A document was not uploaded through this page.");
    if (name.length > DOC_NAME_MAX)
      throw new SpecialCategoryInputError("A document name is too long.");
    perCategory[category] = (perCategory[category] || 0) + 1;
    if (perCategory[category] > MAX_DOCS_PER_CATEGORY)
      throw new SpecialCategoryInputError(
        `${CATEGORY_LABELS[category]}: attach at most ${MAX_DOCS_PER_CATEGORY} documents.`,
      );
    const uploaded = doc?.uploaded_at ? new Date(doc.uploaded_at) : new Date();
    out.push({
      category,
      key,
      name,
      uploaded_at: Number.isNaN(uploaded.getTime()) ? new Date() : uploaded,
    });
  }
  return out;
}

/** The student's note, trimmed and capped. */
export function validateRemarks(value) {
  const text = str(value);
  if (text.length > REMARKS_MAX)
    throw new SpecialCategoryInputError(`Remarks must be at most ${REMARKS_MAX} characters.`);
  return text;
}

/** The categories answered "yes". */
export function declaredCategories(answers = {}) {
  return CATEGORY_KEYS.filter((key) => answers?.[key] === "yes");
}

/** Whether every category has an answer. */
export function isComplete(answers = {}) {
  return CATEGORY_KEYS.every((key) => ANSWERS.includes(answers?.[key]));
}
