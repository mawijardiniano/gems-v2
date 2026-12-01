import mongoose from "mongoose";
import OfficialTerm from "@/models/officialTerm";
import OrgIssuance from "@/models/orgIssuance";

/**
 * Dates and memos for University Officials terms.
 *
 * A term used to start on 1 August and end on 31 July, always: the page could
 * only say "held the seat this academic year". A memo can take effect on any
 * day, so the write paths now accept a real date, or a memo whose effectivity
 * supplies it. These helpers are the one place that rule lives.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * "YYYY-MM-DD" (or a Date) to UTC midnight; null when blank; undefined when
 * not a date. Term dates are stored as UTC midnight, so a bare date string is
 * read in UTC, never as local time (which would shift it a day back here).
 */
export function parseTermDate(value) {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : utcMidnight(value);
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).trim());
  if (m) {
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return Number.isNaN(d.getTime()) ? undefined : d;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : utcMidnight(d);
}

const utcMidnight = (d) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** The day before `date` (a term that hands over ends the day before). */
export const dayBefore = (date) => new Date(date.getTime() - DAY_MS);

/** The date a memo takes effect: its effectivity, else the date issued. */
export const memoEffectiveDate = (memo) =>
  parseTermDate(memo?.effectivity) || parseTermDate(memo?.date) || null;

/**
 * Loads a University Officials memo by id.
 * @returns {{ memo: object|null } | { error: string }}
 */
export async function loadOfficialsMemo(id) {
  if (id === null || id === undefined || id === "") return { memo: null };
  if (!mongoose.isValidObjectId(id)) return { error: "That memo id is not valid" };
  const memo = await OrgIssuance.findOne({
    _id: id,
    scope: "university-officials",
  }).lean();
  if (!memo) return { error: "That memo is not a University Officials memo" };
  return { memo };
}

/**
 * Resolves the date a term change takes effect, from an explicit date and/or
 * a memo. An explicit date wins; otherwise the memo's effective date; otherwise
 * `fallback` (the pre-existing behavior of each write path).
 *
 * @returns {{ date: Date|null, memo: object|null } | { error: string }}
 */
export async function resolveTermChange({ date, issuanceId, fallback = null }) {
  const parsed = parseTermDate(date);
  if (parsed === undefined) return { error: "Dates must be valid (YYYY-MM-DD)" };
  const loaded = await loadOfficialsMemo(issuanceId);
  if (loaded.error) return { error: loaded.error };
  const fromMemo = memoEffectiveDate(loaded.memo);
  if (loaded.memo && !parsed && !fromMemo) {
    return { error: "That memo has no effectivity or date issued. Enter the date." };
  }
  return { date: parsed || fromMemo || fallback, memo: loaded.memo };
}

/**
 * The latest end date among the seat's closed terms, excluding `exceptId`.
 * A new term may not start on or before it: two holders cannot share a day
 * of the same seat's history.
 */
export async function latestClosedEnd(positionId, exceptId = null) {
  const filter = { position: positionId, isOpen: false };
  if (exceptId) filter._id = { $ne: exceptId };
  const last = await OfficialTerm.findOne(filter).sort({ endDate: -1 }).lean();
  return last?.endDate || null;
}

/** "Jan 10, 2027" for error messages. */
export const formatTermDate = (date) =>
  date
    ? new Date(date).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : "";
