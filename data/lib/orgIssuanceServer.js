import { fileKeyKind, uploaderOfKey } from "@/data/lib/fileKeyKinds";
import { ORG_ISSUANCE_SCOPES } from "@/models/orgIssuance";

const MAX_NUMBER_LENGTH = 120;
const MAX_SUBJECT_LENGTH = 300;

export const isOrgIssuanceScope = (value) =>
  ORG_ISSUANCE_SCOPES.includes(String(value || ""));

/** A Date from "YYYY-MM-DD", null when blank, undefined when unparseable. */
function toDateOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/**
 * Validates a memo body from the page. Returns { fields } or { error }.
 *
 * The file must be one this caller just uploaded to the `org-issuance` folder,
 * or the file already on the record being edited (`previousKey`). Any other
 * key is refused, so a request cannot attach someone else's upload or a file
 * from another module.
 */
export function parseOrgIssuanceBody(body, { user, previousKey = null }) {
  const number = String(body?.number || "").trim();
  if (number.length > MAX_NUMBER_LENGTH) {
    return { error: `Memo number is longer than ${MAX_NUMBER_LENGTH} characters` };
  }
  const subject = String(body?.subject || "").trim();
  if (subject.length > MAX_SUBJECT_LENGTH) {
    return { error: `Subject is longer than ${MAX_SUBJECT_LENGTH} characters` };
  }
  const date = toDateOrNull(body?.date);
  const effectivity = toDateOrNull(body?.effectivity);
  if (date === undefined || effectivity === undefined) {
    return { error: "Dates must be valid (YYYY-MM-DD)" };
  }
  if (date && effectivity && effectivity < date) {
    return { error: "Effectivity cannot be earlier than the date issued" };
  }

  let file = { key: null, name: "" };
  if (body?.file?.key) {
    const key = String(body.file.key);
    const isOnRecord = Boolean(previousKey) && key === previousKey;
    const isOwnUpload =
      fileKeyKind(key) === "org-issuance" &&
      uploaderOfKey(key) === String(user._id);
    if (!isOnRecord && !isOwnUpload) {
      return { error: "Upload the memo file again, then save." };
    }
    file = {
      key,
      name: String(body.file.name || "").trim().slice(0, 200) || "Memo",
    };
  }

  if (!number && !date && !file.key) {
    return { error: "Enter the memo number, the date issued or attach the file" };
  }

  return { fields: { number, subject, date, effectivity, file } };
}

/* Newest first: the memo in force is the one with the latest effectivity
   (falling back to the date issued, then to when it was recorded). */
export const memoTime = (m) =>
  new Date(m.effectivity || m.date || m.createdAt || 0).getTime();

export function sortOrgIssuances(list) {
  return [...list].sort(
    (a, b) =>
      memoTime(b) - memoTime(a) ||
      new Date(b.createdAt || 0) - new Date(a.createdAt || 0),
  );
}
