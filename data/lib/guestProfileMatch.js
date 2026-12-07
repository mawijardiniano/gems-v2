import GemsProfile from "@/models/profile";
import UserAuth from "@/models/user";
import EventGuest from "@/models/eventGuest";
import { blindIndex } from "@/data/lib/identityVault";
import { loadDecryptedPiiBatch } from "@/data/lib/profileBroker";
import {
  STUDENT,
  EMPLOYEE,
  departmentOf,
  positionOf,
  programYearSectionOf,
} from "@/data/lib/attendeeLookup";

/* Cross-checks typed QR check-ins against GEMS profiles while the organizer
   validates them. A student or employee who fills in the form by hand (rather
   than giving an ID or email) leaves a row with no link to any record; this
   finds the profiles that row most likely belongs to, so the organizer can
   link it and approve with the record in front of them.

   Runs only for organizers (GET /api/events/guests is organizer-only) and is
   never stored: profiles change, and a row checked in before its profile was
   created is still matched later. Nothing is sent back to the public form.

   Two checks: the optional ID number typed on the form (exact, strongest)
   and the typed name (encrypted name index). The levels are described at
   matchOne below. */

/* Bounds the work per list load; bigger queues are matched in this order
   (newest first, as the list is sorted) and the rest show no badge. */
export const MAX_MATCHED_ROWS = 200;
const MAX_CANDIDATES = 5;

const words = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

/* "College of Information and Computing Sciences" vs "CICS" will not agree;
   that only lowers the level to weak, never hides a candidate. */
const norm = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const sameOffice = (typed, profileValue) => {
  const a = norm(typed);
  const b = norm(profileValue);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
};

/** Whether a guest row is one this matcher looks at. */
export function needsProfileMatch(guest) {
  return (
    guest &&
    !guest.user_id &&
    (guest.validation_status || "approved") === "pending" &&
    (guest.participant_type === STUDENT || guest.participant_type === EMPLOYEE)
  );
}

/**
 * Adds `profile_match` to every pending, unlinked Student/Employee row.
 * Rows it does not look at are returned unchanged.
 *
 * @param {object[]} guests lean EventGuest rows of one event
 * @param {{ attended_users?: Array<{ user_id: unknown }> }} event
 * @returns {Promise<object[]>}
 */
export async function attachProfileMatches(guests, event) {
  const list = Array.isArray(guests) ? guests : [];
  const targets = list.filter(needsProfileMatch).slice(0, MAX_MATCHED_ROWS);
  if (!targets.length) return list;

  /* Accounts already on this event's sheet: a candidate among them means the
     typed row is most likely a duplicate, not a new attendee. A rejected row
     is not on the sheet. */
  /* Read from the sheet itself: the list may be filtered to one status. */
  const linked = event?._id
    ? await EventGuest.distinct("user_id", {
        event_id: event._id,
        user_id: { $ne: null },
        validation_status: { $ne: "rejected" },
      })
    : list
        .filter((g) => g.user_id && g.validation_status !== "rejected")
        .map((g) => g.user_id);
  const onSheet = new Set([
    ...linked.filter(Boolean).map(String),
    ...(event?.attended_users || [])
      .map((entry) => entry?.user_id?._id ?? entry?.user_id)
      .filter(Boolean)
      .map(String),
  ]);

  /* A few rows at a time: each is a name-index search plus one decrypt. */
  const matches = new Map();
  const CONCURRENCY = 8;
  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    const batch = targets.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map((guest) => matchOne(guest, onSheet)),
    );
    batch.forEach((guest, j) => matches.set(String(guest._id), results[j]));
  }
  return list.map((g) =>
    matches.has(String(g._id))
      ? { ...g, profile_match: matches.get(String(g._id)) }
      : g,
  );
}


/* An ID number with case, spaces and dashes ignored: "emp-0456", "EMP 0456"
   and "EMP0456" are one ID. */
export const canonicalId = (value) =>
  String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

const MAX_ID_LENGTH = 40;

/**
 * The ways a typed ID may be stored: as typed, upper and lower case, without
 * separators, and with one dash at each position ("202100123" ->
 * "2021-00123"). Exact strings, so the lookup stays on the ID index. An ID
 * stored with two or more dashes is only found when typed with them.
 */
export function idSpellings(typed) {
  const raw = String(typed ?? "").trim().slice(0, MAX_ID_LENGTH);
  if (!raw) return [];
  const bare = raw.replace(/[\s\-]+/g, "");
  const forms = new Set([raw, bare]);
  for (let i = 1; i < bare.length; i += 1) {
    forms.add(`${bare.slice(0, i)}-${bare.slice(i)}`);
  }
  const out = new Set();
  for (const f of forms) {
    out.add(f);
    out.add(f.toUpperCase());
    out.add(f.toLowerCase());
  }
  return [...out];
}

/* The ID field a participant type is matched on. */
const idPath = (type) =>
  type === STUDENT
    ? "affiliation.academic_information.student_id"
    : "affiliation.employment_information.employee_id";

/* Whether the typed name is plausibly the record's: every word of the
   record's last name, and the first word of its first name, appear in what was
   typed. "Juan D. Dela Cruz" agrees with Juan / Dela Cruz; "Maria Santos"
   does not. Used only for the ID check, where the record is already pinned. */
function nameAgrees(typedName, first, last) {
  const typed = new Set(words(norm(typedName)));
  /* Spacing differs ("Delacruz" vs "Dela Cruz"), so the words are also
     compared run together. */
  const typedJoined = norm(typedName).replace(/ /g, "");
  const lastWords = words(norm(last));
  const firstWord = words(norm(first))[0];
  if (!lastWords.length || !firstWord) return false;
  const lastOk =
    lastWords.every((w) => typed.has(w)) ||
    typedJoined.includes(lastWords.join(""));
  return typed.has(firstWord) && lastOk;
}

/* Turns profiles into display candidates (decrypting only what is shown). */
async function toCandidates(profiles, guest, onSheet) {
  if (!profiles.length) return [];
  const [pii, accounts] = await Promise.all([
    loadDecryptedPiiBatch(
      profiles.map((p) => p.vaultRef),
      { fields: ["first_name", "last_name", "sexAtBirth"] },
    ),
    UserAuth.find({ personal_info_id: { $in: profiles.map((p) => p._id) } })
      .select("_id personal_info_id")
      .lean(),
  ]);
  const accountOf = new Map(
    accounts.map((a) => [String(a.personal_info_id), String(a._id)]),
  );

  const type = guest.participant_type;
  return profiles.map((profile) => {
    const bag = pii.get(String(profile.vaultRef)) || {};
    const first = String(bag.first_name || "").trim();
    const last = String(bag.last_name || "").trim();
    const academic = profile.affiliation?.academic_information || {};
    const employment = profile.affiliation?.employment_information || {};
    const department = departmentOf(profile, type);
    const userId = accountOf.get(String(profile._id)) || null;
    return {
      /* Null when the profile has no account: shown, but cannot be linked. */
      user_id: userId,
      name: [first, last].filter(Boolean).join(" ") || "Name not recorded",
      first,
      last,
      sex: String(bag.sexAtBirth || "").trim(),
      department,
      program:
        type === STUDENT
          ? programYearSectionOf(profile)
          : positionOf(profile, type),
      id_number: String(
        (type === STUDENT ? academic.student_id : employment.employee_id) || "",
      ).trim(),
      office_agrees: sameOffice(guest.department_office_org, department),
      already_on_sheet: Boolean(userId && onSheet.has(userId)),
    };
  });
}

/* The record the typed ID number belongs to, compared with the typed name and
   sex. id_status: "agrees", "mismatch" (the ID is somebody else's) or
   "not_found"; null when no ID was typed. */
async function matchById(guest, onSheet) {
  const id = String(guest.id_number || "").trim();
  if (!id) return { id_status: null, candidate: null };
  const path = idPath(guest.participant_type);
  /* Exact values only, so the ID index is used; the spellings are then
     narrowed to the ones that are really the same ID. */
  const found = await GemsProfile.find({
    [path]: { $in: idSpellings(id) },
    "affiliation.person_type": guest.participant_type,
  })
    .select("vaultRef affiliation")
    .limit(5)
    .lean();
  const want = canonicalId(id);
  const profiles = found.filter((p) => {
    const stored =
      guest.participant_type === STUDENT
        ? p.affiliation?.academic_information?.student_id
        : p.affiliation?.employment_information?.employee_id;
    return canonicalId(stored) === want;
  });
  /* Two records with one ID is a data problem; no single owner to point at. */
  if (profiles.length !== 1) return { id_status: "not_found", candidate: null };

  const [candidate] = await toCandidates(profiles, guest, onSheet);
  const sexOk = !guest.sex || !candidate.sex || candidate.sex === guest.sex;
  const agrees =
    sexOk && nameAgrees(guest.full_name, candidate.first, candidate.last);
  return {
    id_status: agrees ? "agrees" : "mismatch",
    candidate: { ...candidate, id_agrees: agrees, id_owner: true },
  };
}

/* Name suffixes people add on the form but profiles rarely carry. */
const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);

/**
 * The typed name as the words worth searching for: lower case, commas and
 * periods gone ("Dela Cruz, Juan"), initials ("D.") and suffixes ("Jr.")
 * dropped. Letters such as "ñ", hyphens and apostrophes stay, because the
 * profile index (identityVault.buildSearchIndex) keeps them.
 */
export function nameSearchWords(fullName) {
  return String(fullName ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\-\s]+/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^['-]+|['-]+$/g, ""))
    .filter((w) => w.length > 1 && !SUFFIXES.has(w));
}

/* "delacruz" -> ["del acruz", "dela cruz", "delac ruz"]: the profile index
   holds a two-word last name whole ("dela cruz"), so a run-together typed
   word can still be found. Parts are at least 3 letters. */
const splitsOf = (word) => {
  const out = [];
  for (let i = 3; i <= word.length - 3; i += 1) {
    out.push(`${word.slice(0, i)} ${word.slice(i)}`);
  }
  return out;
};

/**
 * The name searches to try, in order; the first that finds anybody wins.
 *   1. every typed word
 *   2. the first and last word only (a middle name the profile lacks)
 *   3. a run-together first or last word split in two ("Delacruz")
 * Searches after the first are `loose`: they never make a match strong.
 */
export function nameSearchPlans(fullName) {
  const ws = nameSearchWords(fullName);
  /* One word ("Juan") is too weak to point at anybody. */
  if (ws.length < 2) return [];
  const first = ws[0];
  const last = ws[ws.length - 1];
  const plans = [{ all: ws, any: [], loose: false }];
  if (ws.length > 2) plans.push({ all: [first, last], any: [], loose: true });
  if (last.length >= 6) plans.push({ all: [first], any: splitsOf(last), loose: true });
  if (first.length >= 6) plans.push({ all: [last], any: splitsOf(first), loose: true });
  return plans;
}

/* Records carrying the typed name (encrypted name index), same sex only.
   Returns { candidates, loose }, or null when this server has no vault key. */
async function matchByName(guest, onSheet) {
  const plans = nameSearchPlans(guest.full_name);
  if (!plans.length) return { candidates: [], loose: false };

  for (const plan of plans) {
    const all = plan.all.map((w) => blindIndex(w));
    const any = plan.any.map((w) => blindIndex(w));
    /* No vault key on this server: name matching is unavailable. */
    if ([...all, ...any].some((d) => !d)) return null;

    const index = { $all: all };
    if (any.length) index.$in = any;
    const profiles = await GemsProfile.find({
      profileSearchIndex: index,
      "affiliation.person_type": guest.participant_type,
    })
      .select("vaultRef affiliation")
      .limit(MAX_CANDIDATES * 2)
      .lean();
    if (!profiles.length) continue;

    const candidates = (await toCandidates(profiles, guest, onSheet))
      .filter((c) => c.user_id)
      .filter((c) => !(guest.sex && c.sex && c.sex !== guest.sex))
      .slice(0, MAX_CANDIDATES);
    if (candidates.length) return { candidates, loose: plan.loose };
  }
  return { candidates: [], loose: false };
}

const strip = ({ first, last, ...rest }) => rest;

/* Levels, strongest evidence first:
     strong   — the typed ID's record agrees with the typed name and sex, or
                (no ID) exactly one name match whose office also agrees
     conflict — the typed ID belongs to somebody with another name/sex
     weak     — name and sex agree only, or several fit
     none     — nothing found */
async function matchOne(guest, onSheet) {
  const [byId, byName] = await Promise.all([
    matchById(guest, onSheet),
    matchByName(guest, onSheet),
  ]);
  /* No vault key and no usable ID: matching is unavailable. */
  if (byName === null && !byId.candidate) return null;

  const loose = Boolean(byName?.loose);
  const nameList = (byName?.candidates || []).filter(
    (c) => !byId.candidate || c.user_id !== byId.candidate.user_id,
  );
  nameList.sort((a, b) => Number(b.office_agrees) - Number(a.office_agrees));
  const candidates = [
    ...(byId.candidate ? [byId.candidate] : []),
    ...nameList,
  ]
    .slice(0, MAX_CANDIDATES)
    .map(strip);

  let level;
  if (byId.id_status === "agrees") level = "strong";
  else if (byId.id_status === "mismatch") level = "conflict";
  else if (!candidates.length) level = "none";
  /* A loose name search (part of the name only) never counts as strong. */
  else if (loose) level = "weak";
  else level = nameList.filter((c) => c.office_agrees).length === 1 ? "strong" : "weak";

  return {
    level,
    id_status: byId.id_status,
    /* True when the names were found with part of the typed name only. */
    name_loose: loose && nameList.length > 0,
    candidates,
  };
}
