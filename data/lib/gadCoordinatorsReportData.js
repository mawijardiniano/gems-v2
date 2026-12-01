import GadCoordinators from "@/models/gadCoordinators";
import OrgIssuance from "@/models/orgIssuance";
import { sortOrgIssuances } from "@/data/lib/orgIssuanceServer";

/**
 * One academic year of GAD Coordinators for the reports: the roster in its
 * saved order, and the year's memos newest first (the first is in force).
 */
export async function loadCoordinatorsYear(academicYear) {
  const [doc, memoRows] = await Promise.all([
    GadCoordinators.findOne({ academic_year: academicYear }).lean(),
    OrgIssuance.find({ scope: "gad-coordinators", academic_year: academicYear }).lean(),
  ]);
  const members = [...(doc?.members || [])].sort(
    (a, b) => (a.sort_order ?? 1e9) - (b.sort_order ?? 1e9),
  );
  const memos = sortOrgIssuances(memoRows);
  return { members, memos, memo: memos[0] || null, exists: Boolean(doc) };
}

/** `?year=2026` → 2026, or null when it is not a plausible year. */
export function readYear(params) {
  const year = Number(params.get("year"));
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null;
}
