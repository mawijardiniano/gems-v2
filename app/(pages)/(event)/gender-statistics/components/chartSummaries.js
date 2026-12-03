/* Plain-language summaries shown under the Gender Statistics charts
   ("What does this chart show?"). Pure functions over the same filtered rows
   a chart draws, so the text always matches the bars and follows the filters.
   Shares are of female + male only, so they add up to 100%; records with no
   sex recorded are noted, not counted. */

import {
  MIN_GROUP_FOR_FINDINGS,
  fmtGap,
  interpretGap,
  pctOf,
} from "./quickReports.js";

export const SUMMARY_CAUTION =
  "Counts describe representation; context is needed to identify a gender-related barrier.";

const n = (value) => Number(value || 0).toLocaleString("en-US");

/* Female/male split of one group: shares, the count difference and the gap
   in percentage points. The gap is taken from the raw counts, not from the
   two rounded shares, so 5,582 / 4,580 reads 9.9 pp (not 54.9 − 45.1). */
function split(female, male) {
  const f = Number(female || 0);
  const m = Number(male || 0);
  const base = f + m;
  return {
    female: f,
    male: m,
    base,
    pctFemale: pctOf(f, base),
    pctMale: pctOf(m, base),
    gapPp: pctOf(f - m, base),
  };
}

const oneSexOnly = (s) =>
  s.male === 0 ? "female" : s.female === 0 ? "male" : null;

function differenceSentence(s) {
  if (s.female === s.male) return "Equal numbers of female and male.";
  const more = s.female > s.male ? "female" : "male";
  const gap = Math.abs(s.gapPp);
  return `${n(Math.abs(s.female - s.male))} more ${more}; ${gap} pp representation gap.`;
}

/**
 * Sex Distribution: "10,162 students: 54.9% female and 45.1% male.
 * 1,002 more female; 9.9 pp representation gap." Null when nobody is counted.
 */
export function describeSexSplit(totals, what = "people") {
  const s = split(totals?.Female, totals?.Male);
  if (s.base === 0) return null;
  /* Only one sex counted (usually the Sex filter): a gap would be noise. */
  const only = oneSexOnly(s);
  const parts = only
    ? [`All ${n(s.base)} ${what} shown are ${only}.`]
    : [
        `${n(s.base)} ${what}: ${s.pctFemale}% female and ${s.pctMale}% male.`,
        differenceSentence(s),
      ];
  const notRecorded = Number(totals?.total || 0) - s.base;
  if (notRecorded > 0) {
    parts.push(`${n(notRecorded)} more with sex not recorded are not counted.`);
  }
  return parts.join(" ");
}

/**
 * A breakdown chart or table (by college, level, age group, ...): the group
 * with the widest gap, the one closest to parity and how many groups women
 * lead. Groups under MIN_GROUP_FOR_FINDINGS are left out of the widest/closest
 * picks, as in the PDF reports. Null when the chart is empty.
 *
 * No head count: rows of some breakdowns overlap (a student can be both a
 * scholar and low income) or repeat people (one row per academic year), so
 * adding them up overstates the population.
 */
export function describeBreakdown(rows, nameKey, { what = "people", groups = "groups" } = {}) {
  const entries = (Array.isArray(rows) ? rows : [])
    .map((row) => ({ label: row?.[nameKey] ?? "Unspecified", ...split(row?.Female, row?.Male) }))
    .filter((e) => e.base > 0);
  if (entries.length === 0) return null;

  /* Only one sex in the whole chart (the Sex filter): no gaps to compare. */
  const only = oneSexOnly(
    split(
      entries.reduce((sum, e) => sum + e.female, 0),
      entries.reduce((sum, e) => sum + e.male, 0),
    ),
  );
  if (only) {
    return `Everyone shown is ${only}, across ${entries.length} ${entries.length === 1 ? "group" : groups}.`;
  }

  if (entries.length === 1) {
    const [only] = entries;
    return `All ${n(only.base)} ${what} are in ${only.label}: ${only.pctFemale}% female and ${only.pctMale}% male. ${differenceSentence(only)}`;
  }

  const sizeable = entries.filter((e) => e.base >= MIN_GROUP_FOR_FINDINGS);

  if (sizeable.length === 0) {
    return `Across ${entries.length} ${groups}, every group has fewer than ${MIN_GROUP_FOR_FINDINGS}, too few to compare gaps.`;
  }

  const byGap = [...sizeable].sort((a, b) => Math.abs(b.gapPp) - Math.abs(a.gapPp));
  const widest = byGap[0];
  const closest = byGap[byGap.length - 1];

  const parts = [
    `Across ${entries.length} ${groups}, the widest gap is ${widest.label}: ${widest.pctFemale}% female (${fmtGap(widest.gapPp)}, ${interpretGap(widest.gapPp, widest.base)}).`,
  ];
  if (closest !== widest) {
    parts.push(`Closest to parity: ${closest.label}, ${closest.pctFemale}% female.`);
  }
  const femaleLed = sizeable.filter((e) => e.female > e.male).length;
  parts.push(`Women lead in ${femaleLed} of ${sizeable.length} ${groups}${sizeable.length < entries.length ? ` with ${MIN_GROUP_FOR_FINDINGS} or more` : ""}.`);
  return parts.join(" ");
}
