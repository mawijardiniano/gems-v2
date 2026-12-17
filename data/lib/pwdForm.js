/* Shared contract for the Person With Disability Form encoded by the VPAA
   office for PWD declarations. Pure (no server/DB imports) so both client
   components and API routes share the exact same field names, options, and
   normalization rules. */

export const PWD_FORM_DISABILITY_TYPES = [
  "Psychosocial Disability",
  "Learning Disability",
  "Mental / Intellectual",
  "Visual Disability",
  "Orthopedic (Musculoskeletal) Disability",
  "Hearing Disability",
  "Speech Impairment",
];

export const PWD_FORM_CAUSES = [
  "Congenital / Inborn",
  "Illness",
  "Injury",
];

export const PWD_FORM_SEXES = ["Male", "Female"];

export const PWD_FORM_CIVIL_STATUSES = [
  "Single",
  "Married",
  "Widow/er",
  "Separated",
  "Co-habitation (Live-in)",
];

export const PWD_FORM_EDUCATION_LEVELS = [
  "Elementary Undergraduate",
  "Elementary Graduate",
  "High School Undergraduate",
  "High School Graduate",
  "College Undergraduate",
  "College Graduate",
  "Post Graduate",
  "Vocational",
  "None",
];

export const EMPTY_FAMILY_MEMBER = {
  last_name: "",
  first_name: "",
  middle_name: "",
  occupation_income: "",
};

export function emptyPwdForm() {
  return {
    pwd_number: "",
    form_date: "",
    last_name: "",
    first_name: "",
    middle_name: "",
    disability_types: [],
    cause_of_disability: "",
    address: {
      house_street: "",
      barangay: "",
      municipality: "",
      province: "",
      region: "",
    },
    telephone_no: "",
    mobile_no: "",
    email: "",
    date_of_birth: "",
    sex: "",
    civil_status: "",
    educational_attainment: "",
    family: {
      father: { ...EMPTY_FAMILY_MEMBER },
      mother: { ...EMPTY_FAMILY_MEMBER },
      guardian: { ...EMPTY_FAMILY_MEMBER },
    },
    services_received: "",
    services_needed: "",
    challenges: "",
    coping_strategies: "",
  };
}

const cleanStr = (v, max = 200) =>
  v == null ? "" : String(v).trim().slice(0, max);

const pickAllowed = (v, allowed) => {
  const s = cleanStr(v, 100);
  return allowed.includes(s) ? s : "";
};

function sanitizeFamilyMember(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    last_name: cleanStr(src.last_name, 80),
    first_name: cleanStr(src.first_name, 80),
    middle_name: cleanStr(src.middle_name, 80),
    occupation_income: cleanStr(src.occupation_income, 120),
  };
}

/**
 * Normalizes any raw PWD form payload into the canonical shape stored in
 * `SpecialCategoryDeclaration.pwd_form_enc`. Unknown enum values are dropped
 * rather than throwing so partial drafts can always be saved safely.
 */
export function sanitizePwdForm(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const addr = src.address && typeof src.address === "object" ? src.address : {};
  const fam = src.family && typeof src.family === "object" ? src.family : {};

  const typesRaw = Array.isArray(src.disability_types) ? src.disability_types : [];
  const disabilityTypes = [...new Set(typesRaw.map((t) => cleanStr(t, 100)))].filter((t) =>
    PWD_FORM_DISABILITY_TYPES.includes(t),
  );

  return {
    pwd_number: cleanStr(src.pwd_number, 60),
    form_date: cleanStr(src.form_date, 40),
    last_name: cleanStr(src.last_name, 80),
    first_name: cleanStr(src.first_name, 80),
    middle_name: cleanStr(src.middle_name, 80),
    disability_types: disabilityTypes,
    cause_of_disability: pickAllowed(src.cause_of_disability, PWD_FORM_CAUSES),
    address: {
      house_street: cleanStr(addr.house_street, 120),
      barangay: cleanStr(addr.barangay, 80),
      municipality: cleanStr(addr.municipality, 80),
      province: cleanStr(addr.province, 80),
      region: cleanStr(addr.region, 80),
    },
    telephone_no: cleanStr(src.telephone_no, 40),
    mobile_no: cleanStr(src.mobile_no, 40),
    email: cleanStr(src.email, 120),
    date_of_birth: cleanStr(src.date_of_birth, 30),
    sex: pickAllowed(src.sex, PWD_FORM_SEXES),
    civil_status: pickAllowed(src.civil_status, PWD_FORM_CIVIL_STATUSES),
    educational_attainment: pickAllowed(src.educational_attainment, PWD_FORM_EDUCATION_LEVELS),
    family: {
      father: sanitizeFamilyMember(fam.father),
      mother: sanitizeFamilyMember(fam.mother),
      guardian: sanitizeFamilyMember(fam.guardian),
    },
    services_received: cleanStr(src.services_received, 1000),
    services_needed: cleanStr(src.services_needed, 1000),
    challenges: cleanStr(src.challenges, 1000),
    coping_strategies: cleanStr(src.coping_strategies, 1000),
  };
}

/** True when at least one field on the PWD form has been filled in. */
export function hasPwdFormData(form) {
  if (!form || typeof form !== "object") return false;
  const f = sanitizePwdForm(form);
  if (f.disability_types.length > 0) return true;
  const scalars = [
    f.pwd_number,
    f.form_date,
    f.last_name,
    f.first_name,
    f.middle_name,
    f.cause_of_disability,
    f.telephone_no,
    f.mobile_no,
    f.email,
    f.date_of_birth,
    f.sex,
    f.civil_status,
    f.educational_attainment,
    f.services_received,
    f.services_needed,
    f.challenges,
    f.coping_strategies,
    ...Object.values(f.address),
    ...Object.values(f.family.father),
    ...Object.values(f.family.mother),
    ...Object.values(f.family.guardian),
  ];
  return scalars.some(Boolean);
}

/** Maps a Special Categories `pwd_type` onto the closest form checkbox option. */
export function mapPwdTypeToFormOption(pwdType) {
  const s = cleanStr(pwdType, 100).toLowerCase();
  if (!s) return "";
  if (s.includes("psychosocial")) return "Psychosocial Disability";
  if (s.includes("learning")) return "Learning Disability";
  if (s.includes("mental") || s.includes("intellectual")) return "Mental / Intellectual";
  if (s.includes("visual")) return "Visual Disability";
  if (s.includes("physical") || s.includes("orthopedic"))
    return "Orthopedic (Musculoskeletal) Disability";
  if (s.includes("hearing")) return "Hearing Disability";
  if (s.includes("speech")) return "Speech Impairment";
  return "";
}
