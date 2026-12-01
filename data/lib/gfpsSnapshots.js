import GFPS from "@/models/gfps";
import OrgIssuance from "@/models/orgIssuance";
import { memoTime, sortOrgIssuances } from "@/data/lib/orgIssuanceServer";

/**
 * A year's GFPS committees, one per memo.
 *
 * Each GFPS memo (OrgIssuance, scope "gfps") owns one GFPS document holding the
 * whole committee as that memo constituted it (`GFPS.issuance_ref`). A year
 * with no memo yet can hold one committee with `issuance_ref: null`.
 *
 * The committee IN FORCE is the one whose memo is newest by effectivity (the
 * same order OrgMemosCard marks "In force"). It is what the page opens on and
 * what the reports read unless a memo is asked for.
 */

const idOf = (value) => (value ? String(value) : "");

/** The memo fields a page or report prints, shaped like the old embedded issuance. */
export function memoAsIssuance(memo) {
  if (!memo) return null;
  return {
    _id: memo._id,
    number: memo.number || "",
    subject: memo.subject || "",
    date: memo.date || null,
    effectivity: memo.effectivity || null,
    file: memo.file?.key ? memo.file : { key: null, name: "" },
  };
}

/**
 * Picks the committee in force from memos sorted newest first.
 * Pure, so tests can call it without a database.
 *
 * @returns the committee of the newest memo that has one; else the year's
 *   committee with no memo; else null.
 */
export function resolveInForce(sortedMemos, committees) {
  const byMemo = new Map(
    committees.filter((c) => c.issuance_ref).map((c) => [idOf(c.issuance_ref), c]),
  );
  for (const memo of sortedMemos) {
    const committee = byMemo.get(idOf(memo._id));
    if (committee) return committee;
  }
  return committees.find((c) => !c.issuance_ref) || null;
}

/**
 * Which committee a newly added memo starts from.
 * Pure, so tests can call it without a database.
 *
 * The memo immediately before the new one (by effectivity) is the committee it
 * amends. A memo backdated before every existing one has no predecessor, so it
 * starts from the earliest committee on record: the closest thing to what it
 * stated.
 */
export function pickCopySource(sortedMemos, committees, newMemo) {
  const byMemo = new Map(
    committees.filter((c) => c.issuance_ref).map((c) => [idOf(c.issuance_ref), c]),
  );
  const candidates = sortedMemos.filter(
    (m) => idOf(m._id) !== idOf(newMemo._id) && byMemo.has(idOf(m._id)),
  );
  if (!candidates.length) return null;
  const at = memoTime(newMemo);
  const before = candidates.find((m) => memoTime(m) <= at);
  return byMemo.get(idOf((before || candidates[candidates.length - 1])._id));
}

/**
 * Everything about one year's GFPS: its memos (newest first, each flagged with
 * whether it has a committee and whether it is in force), its committees, and
 * the one in force.
 */
export async function loadGfpsYear(academicYear) {
  const [memoRows, committees] = await Promise.all([
    OrgIssuance.find({ scope: "gfps", academic_year: academicYear }).lean(),
    GFPS.find({ academic_year: academicYear }).lean(),
  ]);
  const memos = sortOrgIssuances(memoRows);
  const inForce = resolveInForce(memos, committees);
  const withCommittee = new Set(committees.map((c) => idOf(c.issuance_ref)));

  return {
    memos: memos.map((m) => ({
      ...m,
      has_committee: withCommittee.has(idOf(m._id)),
      in_force: Boolean(inForce && idOf(inForce.issuance_ref) === idOf(m._id)),
    })),
    committees,
    inForce,
  };
}

/**
 * The committee to show or report for a year: the one for `issuanceId` when
 * given, else the one in force. Its `issuance` is replaced by the memo's
 * fields, so pages and reports that print `gfps.issuance` keep working.
 *
 * @returns {{ committee: object|null, memo: object|null, year: object }}
 *   `committee` is null when the year has none (or the memo has none).
 */
export async function findGfpsCommittee(academicYear, issuanceId = "") {
  const year = await loadGfpsYear(academicYear);
  const wanted = idOf(issuanceId);
  const committee = wanted
    ? year.committees.find((c) => idOf(c.issuance_ref) === wanted) || null
    : year.inForce;
  const memo = committee?.issuance_ref
    ? year.memos.find((m) => idOf(m._id) === idOf(committee.issuance_ref)) || null
    : null;

  return {
    committee: committee ? { ...committee, issuance: memoAsIssuance(memo) } : null,
    memo,
    year,
  };
}
