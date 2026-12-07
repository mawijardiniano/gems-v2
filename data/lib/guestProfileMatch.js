import GemsProfile from "@/models/profile";
import UserAuth from "@/models/user";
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
     typed row is most likely a duplicate, not a new attendee. */
  const onSheet = new Set([
    ...list.map((g) => g.user_id).filter(Boolean).map(String),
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
  const profiles = await GemsProfile.find({
    [idPath(guest.participant_type)]: id,
    "affiliation.person_type": guest.participant_type,
  })
    .select("vaultRef affiliation")
    .limit(2)
    .lean();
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

/* Records carrying the typed name (encrypted name index), same sex only. */
async function matchByName(guest, onSheet) {
  const nameWords = words(guest.full_name);
  /* One word ("Juan") is too weak to point at anybody. */
  if (nameWords.length < 2) return [];
  const digests = nameWords.map((word) => blindIndex(word));
  /* No vault key on this server: name matching is unavailable. */
  if (digests.some((d) => !d)) return null;

  const profiles = await GemsProfile.find({
    profileSearchIndex: { $all: digests },
    "affiliation.person_type": guest.participant_type,
  })
    .select("vaultRef affiliation")
    .limit(MAX_CANDIDATES * 2)
    .lean();
  const candidates = await toCandidates(profiles, guest, onSheet);
  return candidates
    .filter((c) => c.user_id)
    .filter((c) => !(guest.sex && c.sex && c.sex !== guest.sex))
    .slice(0, MAX_CANDIDATES);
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

  const nameList = (byName || []).filter(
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
  else level = nameList.filter((c) => c.office_agrees).length === 1 ? "strong" : "weak";

  return { level, id_status: byId.id_status, candidates };
}
