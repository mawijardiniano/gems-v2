/* PDF builders for the organizational-structure reports: leadership by sex
   (University Officials) and GFPS composition. Pure — they take plain rows
   and return a PDF buffer — so tests can build them without a server. */

import { jsPDF } from "jspdf";
import autoTableImport from "jspdf-autotable";

/* The bundler hands back the function; plain Node (tests) hands back the
   CommonJS module object with it under `default`. */
const autoTable =
  typeof autoTableImport === "function" ? autoTableImport : autoTableImport.default;
import { M, drawFooter } from "./reportQuarters.js";
import {
  OFFICIAL_SEX_LABELS,
  countOfficialsBySex,
  normalizeOfficialSex,
} from "./universityOfficialsMerge.js";

/** "AY 2026-2027" for 2026. */
export const ayFromYear = (year) => `${Number(year)}-${Number(year) + 1}`;

const STATUS_LABELS = {
  substantive: "Substantive",
  acting: "Acting",
  concurrent: "Concurrent",
  interim: "Interim",
};

/* GFPS sections in memorandum order. */
export const GFPS_REPORT_SECTIONS = [
  { key: "chairOrHeadOfAgency", label: "Chair / Head of Agency", single: true },
  { key: "executiveCommittee", label: "Executive Committee" },
  { key: "technicalWorkingGroup", label: "Technical Working Group" },
  { key: "secretariat", label: "Secretariat" },
];

/** Share of women among holders whose sex is recorded; "—" when none is. */
export function womenShare(counts) {
  const known = counts.female + counts.male;
  return known ? `${Math.round((counts.female / known) * 100)}%` : "—";
}

const sexLabel = (value) => {
  const sex = normalizeOfficialSex(value);
  return sex === "unspecified" ? "Not set" : OFFICIAL_SEX_LABELS[sex];
};

const tableStyles = {
  theme: "grid",
  styles: { font: "times", fontSize: 8.5, cellPadding: 1.6, lineWidth: 0.1, valign: "top" },
  headStyles: { font: "times", fontStyle: "bold", fillColor: [240, 240, 240], textColor: 0 },
  margin: { left: M, right: M },
};

function drawTitle(doc, pageWidth, title, subtitleLines) {
  let y = 14;
  doc.setFont("times", "bold");
  doc.setFontSize(13);
  doc.text(title, pageWidth / 2, y, { align: "center", charSpace: 0.3 });
  doc.setFont("times", "normal");
  doc.setFontSize(9);
  for (const line of subtitleLines.filter(Boolean)) {
    y += 5;
    doc.text(line, pageWidth / 2, y, { align: "center", maxWidth: pageWidth - 2 * M });
  }
  return y + 8;
}

function drawHeading(doc, text, y) {
  doc.setFont("times", "bold");
  doc.setFontSize(10);
  doc.text(text, M, y);
  return y + 2;
}

/* Footnote under a counts table: how "% women" is computed. */
function drawNote(doc, text, y) {
  doc.setFont("times", "italic");
  doc.setFontSize(7.5);
  doc.setTextColor(90);
  doc.text(text, M, y);
  doc.setTextColor(0);
  return y + 6;
}

/**
 * Leadership by sex: who holds the University Officials seats on the day the
 * academic year opened, counted per office, then listed seat by seat.
 *
 * @param {{ year: number, rows: Array<{ header, name, official_text, sex, status }> }} input
 *   `rows` are roster rows (data/lib/officialsTermsQuery.js toRosterRow).
 * @returns {ArrayBuffer}
 */
export function buildLeadershipPdf({
  year,
  rows,
  /* Officials as of a Memo reuses this layout: its own title and lines, and
     a column saying since when (and per which memo) each holder sits. */
  title = "LEADERSHIP BY SEX — UNIVERSITY OFFICIALS",
  subtitleLines = null,
  showSince = false,
}) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const list = Array.isArray(rows) ? rows : [];

  let y = drawTitle(
    doc,
    pageWidth,
    title,
    subtitleLines || [
      `AY ${ayFromYear(year)}`,
      "Seat holders when the academic year opened (1 August)",
    ],
  );

  const headers = [...new Set(list.map((r) => r.header))];
  const total = countOfficialsBySex(list);
  const summary = headers.map((header) => {
    const c = countOfficialsBySex(list.filter((r) => r.header === header));
    return [header, c.female, c.male, c.unspecified, c.total, womenShare(c)];
  });

  y = drawHeading(doc, "Summary by office", y);
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["Office", "Female", "Male", "Not set", "Total", "% women"]],
    body: summary.length ? summary : [[{ content: "No officials recorded for this year.", colSpan: 6, styles: { halign: "center", fontStyle: "italic" } }]],
    foot: summary.length
      ? [["Total", total.female, total.male, total.unspecified, total.total, womenShare(total)]]
      : undefined,
    footStyles: { font: "times", fontStyle: "bold", fillColor: [229, 231, 235], textColor: 0 },
    columnStyles: { 1: { halign: "center" }, 2: { halign: "center" }, 3: { halign: "center" }, 4: { halign: "center" }, 5: { halign: "center" } },
  });
  y = drawNote(doc, "% women is taken over seats whose holder's sex is recorded; \"Not set\" seats are excluded from it.", doc.lastAutoTable.finalY + 4);

  if (list.length) {
    y = drawHeading(doc, "Seats", y + 2);
    autoTable(doc, {
      ...tableStyles,
      startY: y,
      head: [["Office", "Seat", "Name", "Sex", "Status", ...(showSince ? ["Since"] : [])]],
      body: list.map((r) => [
        r.header,
        r.name,
        r.official_text || "—",
        sexLabel(r.sex),
        STATUS_LABELS[r.status] || "Substantive",
        ...(showSince
          ? [
              [reportDate(r.startDate), r.start_memo?.number ? `per ${r.start_memo.number}` : ""]
                .filter(Boolean)
                .join("\n"),
            ]
          : []),
      ]),
      columnStyles: {
        3: { halign: "center", cellWidth: 18 },
        4: { cellWidth: 24 },
        ...(showSince ? { 5: { cellWidth: 34 } } : {}),
      },
    });
  }

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/**
 * GFPS composition: the year's constituting issuance, member counts by sex
 * per section, and the member list. Vacant memo seats are listed but not
 * counted by sex.
 *
 * @param {{ year: number, gfps: object|null }} input  a lean GFPS document
 * @returns {ArrayBuffer}
 */
export function buildGfpsCompositionPdf({ year, gfps }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const g = gfps || {};

  const fmt = (value) => {
    if (!value) return "";
    const d = new Date(value);
    return Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  };
  const iss = g.issuance || {};
  const issuanceParts = [
    iss.number,
    iss.date ? `dated ${fmt(iss.date)}` : "",
    iss.effectivity ? `effective ${fmt(iss.effectivity)}` : "",
  ].filter(Boolean);

  let y = drawTitle(doc, pageWidth, "GFPS COMPOSITION REPORT", [
    `AY ${ayFromYear(year)}`,
    issuanceParts.length ? `Per ${issuanceParts.join(", ")}` : "No GFPS issuance recorded for this year",
  ]);

  const sections = GFPS_REPORT_SECTIONS.map((sec) => {
    const raw = sec.single ? (g[sec.key] ? [g[sec.key]] : []) : sec.key === "secretariat" ? g.secretariat || [] : g[sec.key]?.members || [];
    const members = raw.filter((m) => String(m?.official_text || "").trim() || String(m?.position_title || "").trim());
    const named = members.filter((m) => String(m?.official_text || "").trim());
    return { ...sec, members, named, counts: countOfficialsBySex(named), vacant: members.length - named.length };
  });
  const allNamed = sections.flatMap((s) => s.named);
  const total = countOfficialsBySex(allNamed);
  const vacantTotal = sections.reduce((n, s) => n + s.vacant, 0);

  y = drawHeading(doc, "Summary by section", y);
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["Section", "Female", "Male", "Not set", "Members", "Vacant seats", "% women"]],
    body: sections.map((s) => [s.label, s.counts.female, s.counts.male, s.counts.unspecified, s.counts.total, s.vacant, womenShare(s.counts)]),
    foot: [["Total", total.female, total.male, total.unspecified, total.total, vacantTotal, womenShare(total)]],
    footStyles: { font: "times", fontStyle: "bold", fillColor: [229, 231, 235], textColor: 0 },
    columnStyles: Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [i, { halign: "center" }])),
  });
  y = drawNote(doc, "Counts cover named members; vacant memorandum seats are counted separately. A person in two sections is counted in each.", doc.lastAutoTable.finalY + 4);

  const memberRows = sections.flatMap((s) =>
    s.members.map((m) => [
      s.label,
      String(m.position_title || "").trim() || (m.role === "chair" ? "Chair" : "—"),
      String(m.official_text || "").trim() || "(Vacant)",
      String(m.official_text || "").trim() ? sexLabel(m.sex) : "",
      m.role === "chair" ? "Chair" : m.role === "member" ? "Member" : "",
    ]),
  );
  y = drawHeading(doc, "Members", y + 2);
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["Section", "Position / seat", "Name", "Sex", "Role"]],
    body: memberRows.length ? memberRows : [[{ content: "No members recorded for this year.", colSpan: 5, styles: { halign: "center", fontStyle: "italic" } }]],
    columnStyles: { 3: { halign: "center", cellWidth: 18 }, 4: { cellWidth: 18 } },
  });

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* Shared: dates and spans                                            */
/* ------------------------------------------------------------------ */

const DAY_MS = 24 * 60 * 60 * 1000;

/** A UTC-midnight Date from a Date or ISO string; null when empty or bad. */
function utcDay(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** "Jan 10, 2027"; "" when empty. Term and memo dates are UTC midnight. */
export function reportDate(value) {
  const d = utcDay(value);
  return d
    ? d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })
    : "";
}

/** Whole days from `start` to `end`, both included. */
const daysBetween = (start, end) => Math.round((end - start) / DAY_MS) + 1;

/** "4 days", "3 mos", "2.4 yrs" for a number of days. */
export function spanLabel(days) {
  if (!Number.isFinite(days) || days <= 0) return "—";
  if (days < 60) return `${days} day${days === 1 ? "" : "s"}`;
  if (days < 365) return `${Math.round(days / 30.44)} mos`;
  return `${(days / 365.25).toFixed(1)} yrs`;
}

const TEMPORARY = new Set(["acting", "interim"]);

/* ------------------------------------------------------------------ */
/* Position History                                                   */
/* ------------------------------------------------------------------ */

/**
 * The rows of one seat's history, newest first, with the gaps where nobody
 * held it, plus the summary line.
 *
 * Pure: takes the seat-history entries (data/lib/officialsTermsQuery.js
 * toHistoryEntry, earliest first) and the day the report is "as of".
 *
 * A gap is a day not covered by any term between the first start and `asOf`
 * (terms can overlap: an acting holder beside a concurrent one). A seat whose
 * last term has ended shows as vacant up to `asOf`.
 */
export function positionHistoryRows(entries, asOf = new Date()) {
  const today = utcDay(asOf) || utcDay(new Date());
  const terms = (Array.isArray(entries) ? entries : [])
    .map((e) => ({ ...e, start: utcDay(e.startDate), end: utcDay(e.endDate) }))
    .filter((e) => e.start)
    .sort((a, b) => a.start - b.start);

  const rows = [];
  let coveredTo = null; // last day held by someone so far
  for (const t of terms) {
    if (coveredTo && t.start - coveredTo > DAY_MS) {
      const from = new Date(coveredTo.getTime() + DAY_MS);
      const to = new Date(t.start.getTime() - DAY_MS);
      rows.push({ vacant: true, start: from, end: to, days: daysBetween(from, to) });
    }
    const until = t.end || today;
    rows.push({
      vacant: false,
      name: t.official_text || "",
      sex: t.sex || "unspecified",
      status: t.status || "substantive",
      start: t.start,
      end: t.end,
      open: !t.end,
      days: daysBetween(t.start, until),
      startMemo: t.start_memo?.number || "",
      endMemo: t.end_memo?.number || "",
    });
    if (!coveredTo || until > coveredTo) coveredTo = until;
  }
  if (coveredTo && today - coveredTo >= DAY_MS) {
    const from = new Date(coveredTo.getTime() + DAY_MS);
    rows.push({ vacant: true, start: from, end: null, open: true, days: daysBetween(from, today) });
  }

  const held = rows.filter((r) => !r.vacant);
  const people = new Map();
  held.forEach((r) => {
    const key = r.name.trim().toLowerCase();
    if (key && !people.has(key)) people.set(key, r.sex);
  });
  const sexes = countOfficialsBySex([...people.values()].map((sex) => ({ sex })));
  const summary = {
    people: people.size,
    terms: held.length,
    female: sexes.female,
    male: sexes.male,
    unspecified: sexes.unspecified,
    vacantDays: rows.filter((r) => r.vacant).reduce((n, r) => n + r.days, 0),
    temporaryDays: held.filter((r) => TEMPORARY.has(r.status)).reduce((n, r) => n + r.days, 0),
  };

  return { rows: rows.reverse(), summary };
}

/**
 * Position History: everyone who has held one seat, newest first, with the
 * time it stood vacant and the time it was held by an acting holder.
 *
 * @param {{ seat: { header: string, name: string }, entries: Array, asOf?: Date }} input
 * @returns {ArrayBuffer}
 */
export function buildPositionHistoryPdf({ seat, entries, asOf = new Date() }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { rows, summary } = positionHistoryRows(entries, asOf);

  let y = drawTitle(doc, pageWidth, "POSITION HISTORY", [
    seat?.name || "",
    `${seat?.header || ""} · as of ${reportDate(asOf)}`,
  ]);

  const memoCell = (r) =>
    [r.startMemo && `From: ${r.startMemo}`, r.endMemo && `To: ${r.endMemo}`]
      .filter(Boolean)
      .join("\n");

  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["#", "Holder", "Sex", "Status", "From", "To", "Tenure", "Memo"]],
    body: rows.length
      ? rows.map((r, i) =>
          r.vacant
            ? [
                i + 1,
                { content: "(Vacant)", styles: { fontStyle: "italic" } },
                "—",
                "—",
                reportDate(r.start),
                r.end ? reportDate(r.end) : "present",
                spanLabel(r.days),
                "",
              ]
            : [
                i + 1,
                r.name || "—",
                sexLabel(r.sex),
                STATUS_LABELS[r.status] || "Substantive",
                reportDate(r.start),
                r.open ? "present" : reportDate(r.end),
                spanLabel(r.days),
                memoCell(r),
              ],
        )
      : [[{ content: "No one has held this seat yet.", colSpan: 8, styles: { halign: "center", fontStyle: "italic" } }]],
    columnStyles: {
      0: { halign: "center", cellWidth: 8 },
      2: { halign: "center", cellWidth: 16 },
      6: { halign: "center", cellWidth: 18 },
      7: { cellWidth: 40 },
    },
  });
  y = doc.lastAutoTable.finalY + 6;

  doc.setFont("times", "bold");
  doc.setFontSize(9.5);
  doc.text(
    `Held by ${summary.people} ${summary.people === 1 ? "person" : "people"} · ${summary.terms} term${summary.terms === 1 ? "" : "s"} · Female ${summary.female}, Male ${summary.male}${summary.unspecified ? `, not set ${summary.unspecified}` : ""}`,
    M,
    y,
  );
  doc.setFont("times", "normal");
  doc.text(
    `Time vacant: ${spanLabel(summary.vacantDays)} · Time under an acting holder: ${spanLabel(summary.temporaryDays)}`,
    M,
    y + 5,
  );
  drawNote(
    doc,
    "Terms carried over from the yearly records start on Aug 1 and end on Jul 31, not on the real appointment dates.",
    y + 11,
  );

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* GFPS Compliance Checklist                                          */
/* ------------------------------------------------------------------ */

const sectionRows = (g, sec) => {
  const raw = sec.single
    ? g[sec.key] ? [g[sec.key]] : []
    : sec.key === "secretariat"
      ? g.secretariat || []
      : g[sec.key]?.members || [];
  return raw.filter(
    (m) => String(m?.official_text || "").trim() || String(m?.position_title || "").trim(),
  );
};

/**
 * The checklist for one GFPS committee. Pure, so tests can call it.
 *
 * - "fix": something required is missing.
 * - "review": not necessarily wrong (a seat the memo created may not be filled
 *   yet; an earlier memo may predate scanning) but worth a look.
 *
 * @param {{ gfps: object|null, memo: object|null, memos?: Array }} input
 *   `memo` is the memo this committee belongs to; `memos` all of the year's
 *   GFPS memos (for the earlier-memo check).
 * @returns {{ checks: Array<{group, label, status, detail}>,
 *            vacant: Array<{section, seat}>, sexNotSet: Array<{section, name, seat}> }}
 */
export function gfpsComplianceChecks({ gfps, memo, memos = [] }) {
  const g = gfps || {};
  const checks = [];
  const add = (group, label, ok, detail, failStatus = "fix") =>
    checks.push({ group, label, status: ok ? "pass" : failStatus, detail });

  /* Memo */
  add("Memo", "Memo recorded for this committee", Boolean(memo), memo ? memo.number || "Recorded, no number" : "No memo. Add the memorandum or special order on the GFPS page.");
  const memoField = (label, value, shown) =>
    add("Memo", label, Boolean(memo && value), memo ? (value ? shown : "Not set") : "No memo");
  memoField("Memo number recorded", memo?.number, memo?.number);
  memoField("Date issued recorded", memo?.date, reportDate(memo?.date));
  memoField("Effectivity recorded", memo?.effectivity, reportDate(memo?.effectivity));
  memoField("Scanned copy uploaded", memo?.file?.key, memo?.file?.name || "Uploaded");
  const earlier = (memos || []).filter((m) => memo && String(m._id) !== String(memo._id));
  const earlierNoFile = earlier.filter((m) => !m.file?.key);
  add(
    "Memo",
    "Every earlier memo has its scanned copy",
    earlierNoFile.length === 0,
    earlier.length === 0
      ? "No earlier memo this year"
      : earlierNoFile.length
        ? `Missing: ${earlierNoFile.map((m) => m.number || "memo with no number").join(", ")}`
        : `${earlier.length} earlier memo(s), all with files`,
    "review",
  );

  /* Structure */
  const chair = g.chairOrHeadOfAgency;
  const chairName = String(chair?.official_text || "").trim();
  add("Structure", "Chair / Head of Agency named", Boolean(chairName), chairName || (String(chair?.position_title || "").trim() ? "Seat recorded, nobody named" : "Not recorded"));
  const ec = sectionRows(g, { key: "executiveCommittee" });
  const ecChairs = ec.filter((m) => m.role === "chair" && String(m.official_text || "").trim());
  add(
    "Structure",
    "Executive Committee has one chair",
    ecChairs.length === 1,
    ecChairs.length === 0
      ? "No chair marked"
      : `${ecChairs.length} chair${ecChairs.length === 1 ? "" : "s"}, ${ec.length - ecChairs.length} other member(s)`,
    ecChairs.length > 1 ? "review" : "fix",
  );
  const sections = GFPS_REPORT_SECTIONS.map((sec) => ({ ...sec, rows: sectionRows(g, sec) }));
  const emptySections = sections.filter((s) => s.rows.length === 0);
  add(
    "Structure",
    "Every section has members",
    emptySections.length === 0,
    emptySections.length
      ? `Empty: ${emptySections.map((s) => s.label).join(", ")}`
      : `${sections.length} of ${sections.length} sections`,
  );

  /* Membership */
  const vacant = [];
  const sexNotSet = [];
  let named = 0;
  sections.forEach((s) =>
    s.rows.forEach((m) => {
      const name = String(m.official_text || "").trim();
      const seat = String(m.position_title || "").trim();
      if (!name) {
        vacant.push({ section: s.label, seat: seat || "—" });
        return;
      }
      named += 1;
      if (normalizeOfficialSex(m.sex) === "unspecified") {
        sexNotSet.push({ section: s.label, name, seat: seat || "—" });
      }
    }),
  );
  add(
    "Membership",
    "No vacant memorandum seats",
    vacant.length === 0,
    vacant.length ? `${vacant.length} vacant (see A)` : "Every seat is filled",
    "review",
  );
  add(
    "Membership",
    "Sex recorded for every member",
    sexNotSet.length === 0,
    sexNotSet.length ? `${sexNotSet.length} of ${named} not set (see B)` : `${named} of ${named} set`,
  );

  return { checks, vacant, sexNotSet };
}

const CHECK_STATUS = {
  pass: { label: "PASS", color: [31, 122, 74] },
  fix: { label: "FIX", color: [179, 38, 30] },
  review: { label: "REVIEW", color: [154, 98, 0] },
};

/**
 * GFPS Compliance Checklist: whether the committee's record is complete
 * enough to stand behind (memo, structure, membership), with the vacant seats
 * and the members whose sex is not recorded listed after.
 *
 * @param {{ year: number, gfps: object|null, memo: object|null, memos?: Array }} input
 * @returns {ArrayBuffer}
 */
export function buildGfpsCompliancePdf({ year, gfps, memo, memos = [] }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { checks, vacant, sexNotSet } = gfpsComplianceChecks({ gfps, memo, memos });

  const memoLine = memo
    ? [memo.number || "Memo with no number", memo.date ? `dated ${reportDate(memo.date)}` : ""]
        .filter(Boolean)
        .join(", ")
    : "No memo recorded for this committee";
  let y = drawTitle(doc, pageWidth, "GFPS COMPLIANCE CHECKLIST", [
    `AY ${ayFromYear(year)}`,
    `Per ${memoLine}`,
  ]);

  const count = (status) => checks.filter((c) => c.status === status).length;
  doc.setFont("times", "bold");
  doc.setFontSize(10);
  doc.text(
    `Result: ${count("pass")} of ${checks.length} checks pass · ${count("fix")} to fix · ${count("review")} to review`,
    M,
    y,
  );
  y += 3;

  const body = [];
  let group = "";
  checks.forEach((c, i) => {
    if (c.group !== group) {
      group = c.group;
      body.push([{ content: group, colSpan: 4, styles: { fontStyle: "bold", fillColor: [245, 245, 245] } }]);
    }
    body.push([i + 1, c.label, CHECK_STATUS[c.status].label, c.detail || ""]);
  });
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["#", "Check", "Status", "Detail"]],
    body,
    columnStyles: { 0: { halign: "center", cellWidth: 8 }, 2: { halign: "center", cellWidth: 20, fontStyle: "bold" } },
    didParseCell: (data) => {
      if (data.section !== "body" || data.column.index !== 2) return;
      const status = Object.values(CHECK_STATUS).find((s) => s.label === data.cell.raw);
      if (status) data.cell.styles.textColor = status.color;
    },
  });
  y = doc.lastAutoTable.finalY + 8;

  y = drawHeading(doc, "A. Vacant seats", y);
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["Section", "Seat"]],
    body: vacant.length
      ? vacant.map((v) => [v.section, v.seat])
      : [[{ content: "None", colSpan: 2, styles: { fontStyle: "italic" } }]],
  });
  y = doc.lastAutoTable.finalY + 8;

  y = drawHeading(doc, 'B. Members with sex "Not set"', y);
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["Section", "Name", "Seat"]],
    body: sexNotSet.length
      ? sexNotSet.map((m) => [m.section, m.name, m.seat])
      : [[{ content: "None", colSpan: 3, styles: { fontStyle: "italic" } }]],
  });

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* GFPS Memo History                                                  */
/* ------------------------------------------------------------------ */

const normKey = (value) => String(value || "").trim().replace(/\s+/g, " ").toLowerCase();

/* One committee's rows per section, keyed by seat (else by name), so two
   committees can be compared seat by seat. */
function committeeSeats(g) {
  const out = new Map();
  GFPS_REPORT_SECTIONS.forEach((sec) => {
    sectionRows(g || {}, sec).forEach((m) => {
      const seat = String(m.position_title || "").trim();
      const name = String(m.official_text || "").trim();
      const key = `${sec.key}::${seat ? `seat:${normKey(seat)}` : `name:${normKey(name)}`}`;
      if (!out.has(key)) {
        out.set(key, { section: sec.label, order: GFPS_REPORT_SECTIONS.indexOf(sec), seat, name, role: m.role || "" });
      }
    });
  });
  return out;
}

/**
 * What a memo changed in the committee, compared with the one before it.
 * Pure, so tests can call it.
 *
 * A seat is matched by its title within its section (a member with no seat
 * by name), so a new name in the same seat reads as a replacement, not as one
 * member removed and another added.
 *
 * @returns {Array<{ section, seat, change, from, to }>} change is one of
 *   "added", "removed", "replaced", "filled", "vacated", "role"
 */
export function gfpsMemoChanges(previous, next) {
  const before = committeeSeats(previous);
  const after = committeeSeats(next);
  const changes = [];
  const label = (r) => r.name || "(Vacant)";

  after.forEach((r, key) => {
    const old = before.get(key);
    if (!old) {
      changes.push({ ...pick(r), change: "added", from: "", to: label(r) });
      return;
    }
    if (normKey(old.name) !== normKey(r.name)) {
      const change = !old.name ? "filled" : !r.name ? "vacated" : "replaced";
      changes.push({ ...pick(r), change, from: label(old), to: label(r) });
    } else if (old.role !== r.role && (old.role || r.role)) {
      changes.push({ ...pick(r), change: "role", from: old.role || "member", to: r.role || "member" });
    }
  });
  before.forEach((r, key) => {
    if (!after.has(key)) changes.push({ ...pick(r), change: "removed", from: label(r), to: "" });
  });

  return changes.sort((a, b) => a.order - b.order || a.seat.localeCompare(b.seat)).map(({ order, ...c }) => c);
}
const pick = (r) => ({ section: r.section, order: r.order, seat: r.seat });

const CHANGE_LABELS = {
  added: "Added",
  removed: "Removed",
  replaced: "Replaced",
  filled: "Filled",
  vacated: "Vacated",
  role: "Role changed",
};

const memoLabel = (memo) => memo?.number || "Memo with no number";
const memoDates = (memo) =>
  [
    memo?.date ? `dated ${reportDate(memo.date)}` : "",
    memo?.effectivity ? `effective ${reportDate(memo.effectivity)}` : "",
  ]
    .filter(Boolean)
    .join(", ");

const countMembers = (g) => {
  const seats = [...committeeSeats(g).values()];
  return { members: seats.filter((s) => s.name).length, vacant: seats.filter((s) => !s.name).length };
};

/**
 * GFPS Memo History: every GFPS memo of the year, oldest first, with what
 * each one changed in the committee compared with the memo before it.
 *
 * @param {{ year: number, entries: Array<{ memo: object, committee: object|null, inForce?: boolean }> }} input
 *   `entries` oldest first (by effectivity, then date issued).
 * @returns {ArrayBuffer}
 */
export function buildGfpsMemoHistoryPdf({ year, entries }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const list = Array.isArray(entries) ? entries : [];

  let y = drawTitle(doc, pageWidth, "GFPS MEMO HISTORY", [
    `AY ${ayFromYear(year)}`,
    `${list.length} memo${list.length === 1 ? "" : "s"}, oldest first. Each is compared with the committee of the memo before it.`,
  ]);

  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["#", "Memo", "Dates", "Subject", "Members", "Vacant"]],
    body: list.length
      ? list.map((e, i) => {
          const c = e.committee ? countMembers(e.committee) : null;
          return [
            i + 1,
            `${memoLabel(e.memo)}${e.inForce ? "\n(in force)" : ""}`,
            memoDates(e.memo) || "—",
            e.memo?.subject || "",
            c ? c.members : "—",
            c ? c.vacant : "—",
          ];
        })
      : [[{ content: "No GFPS memo recorded for this year.", colSpan: 6, styles: { halign: "center", fontStyle: "italic" } }]],
    columnStyles: { 0: { halign: "center", cellWidth: 8 }, 4: { halign: "center", cellWidth: 18 }, 5: { halign: "center", cellWidth: 16 } },
  });
  y = doc.lastAutoTable.finalY + 8;

  let previous = null;
  list.forEach((e, i) => {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 16;
    }
    y = drawHeading(doc, `${i + 1}. ${memoLabel(e.memo)}${e.inForce ? " (in force)" : ""}`, y);
    let body;
    if (!e.committee) {
      body = [[{ content: "No committee recorded under this memo.", colSpan: 5, styles: { fontStyle: "italic" } }]];
    } else if (!previous) {
      const c = countMembers(e.committee);
      body = [[{ content: `First memo of the year: constitutes the committee (${c.members} member(s), ${c.vacant} vacant seat(s)). See the GFPS Composition report for the full list.`, colSpan: 5, styles: { fontStyle: "italic" } }]];
    } else {
      const changes = gfpsMemoChanges(previous, e.committee);
      body = changes.length
        ? changes.map((c) => [c.section, c.seat || "—", CHANGE_LABELS[c.change], c.from || "—", c.to || "—"])
        : [[{ content: "No change to the committee.", colSpan: 5, styles: { fontStyle: "italic" } }]];
    }
    autoTable(doc, {
      ...tableStyles,
      startY: y,
      head: [["Section", "Seat", "Change", "Before", "After"]],
      body,
      columnStyles: { 2: { cellWidth: 24 } },
    });
    y = doc.lastAutoTable.finalY + 8;
    if (e.committee) previous = e.committee;
  });

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* University Officials Memo History                                  */
/* ------------------------------------------------------------------ */

/**
 * University Officials Memo History: every memo of the year, oldest first,
 * with the terms it started (designations) and ended, then the changes made
 * in the year with no memo recorded.
 *
 * @param {{ year: number,
 *           memos: Array<{ memo: object, started: Array, ended: Array, inForce?: boolean }>,
 *           unlinked?: { started: Array, ended: Array } }} input
 *   Term rows: { header, name, official_text, sex, status, startDate, endDate }.
 * @returns {ArrayBuffer}
 */
export function buildOfficialsMemoHistoryPdf({ year, memos, unlinked = { started: [], ended: [] } }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const list = Array.isArray(memos) ? memos : [];

  let y = drawTitle(doc, pageWidth, "UNIVERSITY OFFICIALS MEMO HISTORY", [
    `AY ${ayFromYear(year)}`,
    `${list.length} memo${list.length === 1 ? "" : "s"}, oldest first, with the designations each started and ended.`,
  ]);

  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["#", "Memo", "Dates", "Subject", "Started", "Ended"]],
    body: list.length
      ? list.map((m, i) => [
          i + 1,
          `${memoLabel(m.memo)}${m.inForce ? "\n(latest)" : ""}`,
          memoDates(m.memo) || "—",
          m.memo?.subject || "",
          m.started.length,
          m.ended.length,
        ])
      : [[{ content: "No University Officials memo recorded for this year.", colSpan: 6, styles: { halign: "center", fontStyle: "italic" } }]],
    columnStyles: { 0: { halign: "center", cellWidth: 8 }, 4: { halign: "center", cellWidth: 16 }, 5: { halign: "center", cellWidth: 16 } },
  });
  y = doc.lastAutoTable.finalY + 8;

  const termTable = (heading, started, ended, emptyText) => {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 16;
    }
    y = drawHeading(doc, heading, y);
    const rows = [
      ...started.map((t) => ["Designated", t.header, t.name, t.official_text || "—", STATUS_LABELS[t.status] || "Substantive", `from ${reportDate(t.startDate)}`]),
      ...ended.map((t) => ["Ended", t.header, t.name, t.official_text || "—", STATUS_LABELS[t.status] || "Substantive", `last day ${reportDate(t.endDate)}`]),
    ];
    autoTable(doc, {
      ...tableStyles,
      startY: y,
      head: [["Change", "Office", "Seat", "Name", "Status", "Date"]],
      body: rows.length ? rows : [[{ content: emptyText, colSpan: 6, styles: { fontStyle: "italic" } }]],
      columnStyles: { 0: { cellWidth: 20 }, 4: { cellWidth: 22 }, 5: { cellWidth: 30 } },
    });
    y = doc.lastAutoTable.finalY + 8;
  };

  list.forEach((m, i) =>
    termTable(
      `${i + 1}. ${memoLabel(m.memo)}${m.inForce ? " (latest)" : ""}`,
      m.started,
      m.ended,
      "No term is linked to this memo yet.",
    ),
  );
  termTable(
    "Changes in the year with no memo recorded",
    unlinked.started || [],
    unlinked.ended || [],
    "None",
  );

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* Seat History (all seats)                                           */
/* ------------------------------------------------------------------ */

const byOffice = (rank) => (a, b) =>
  (rank?.get(a) ?? 1e6) - (rank?.get(b) ?? 1e6) || String(a).localeCompare(String(b));

const periodLine = (from, to) => `${reportDate(from)} – ${reportDate(to)}`;

/**
 * The history rows of many seats, kept to the ones that overlap the period.
 * Pure. Each seat's full history goes in, so a vacant gap that straddles the
 * period start is still found.
 *
 * @param {Array<{ header, name, seat_order?, entries }>} seats
 * @returns {Array<{ header, name, rows, summary }>} seats with at least one row in the period
 */
export function seatHistoryInPeriod(seats, from, to, today = new Date()) {
  const start = utcDay(from);
  const end = utcDay(to);
  const asOf = utcDay(today) < end ? utcDay(today) : end;
  return (seats || [])
    .map((s) => {
      const { rows } = positionHistoryRows(s.entries, asOf);
      const inPeriod = rows.filter((r) => r.start <= end && (r.end || asOf) >= start);
      const held = inPeriod.filter((r) => !r.vacant);
      return {
        header: s.header,
        name: s.name,
        seat_order: s.seat_order || 0,
        rows: inPeriod,
        summary: {
          holders: new Set(held.map((r) => r.name.trim().toLowerCase())).size,
          vacantSpans: inPeriod.filter((r) => r.vacant).length,
        },
      };
    })
    .filter((s) => s.rows.length);
}

/**
 * Seat History: every seat's holders in a period, grouped by office, with the
 * gaps where a seat stood vacant.
 *
 * @param {{ from: Date, to: Date, seats: Array, officeRank?: Map }} input
 *   `seats` as for seatHistoryInPeriod.
 * @returns {ArrayBuffer}
 */
export function buildSeatHistoryPdf({ from, to, seats, officeRank, today = new Date() }) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const list = seatHistoryInPeriod(seats, from, to, today);

  let y = drawTitle(doc, pageWidth, "SEAT HISTORY — UNIVERSITY OFFICIALS", [
    `Terms in ${periodLine(from, to)}`,
    `${list.length} seat${list.length === 1 ? "" : "s"} · ${list.reduce((n, s) => n + s.summary.vacantSpans, 0)} vacant span(s)`,
  ]);

  const headers = [...new Set(list.map((s) => s.header))].sort(byOffice(officeRank));
  if (!headers.length) {
    doc.setFont("times", "italic");
    doc.setFontSize(10);
    doc.text("No term overlaps this period.", M, y);
  }
  headers.forEach((header) => {
    if (y > pageHeight - 30) {
      doc.addPage();
      y = 14;
    }
    y = drawHeading(doc, header, y);
    const body = [];
    list
      .filter((s) => s.header === header)
      .sort((a, b) => a.seat_order - b.seat_order || a.name.localeCompare(b.name))
      .forEach((s) =>
        s.rows.forEach((r, i) =>
          body.push([
            i === 0 ? { content: s.name, rowSpan: s.rows.length, styles: { fontStyle: "bold" } } : null,
            r.vacant ? { content: "(Vacant)", styles: { fontStyle: "italic" } } : r.name || "—",
            r.vacant ? "—" : sexLabel(r.sex),
            r.vacant ? "—" : STATUS_LABELS[r.status] || "Substantive",
            reportDate(r.start),
            r.open ? "present" : reportDate(r.end),
            spanLabel(r.days),
            r.vacant ? "" : [r.startMemo, r.endMemo && `to: ${r.endMemo}`].filter(Boolean).join("\n"),
          ].filter((cell) => cell !== null)),
        ),
      );
    autoTable(doc, {
      ...tableStyles,
      startY: y,
      head: [["Seat", "Holder", "Sex", "Status", "From", "To", "Tenure", "Memo"]],
      body,
      columnStyles: {
        0: { cellWidth: 60 },
        2: { halign: "center", cellWidth: 16 },
        6: { halign: "center", cellWidth: 18 },
        7: { cellWidth: 38 },
      },
    });
    y = doc.lastAutoTable.finalY + 7;
  });

  drawNote(
    doc,
    "Tenure counts the whole term, including days outside the period. Terms carried over from the yearly records start on Aug 1 and end on Jul 31.",
    Math.min(y, pageHeight - 12),
  );
  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* Changes in a Period                                                */
/* ------------------------------------------------------------------ */

/**
 * The appointment events in a period. Pure.
 *
 * @param {Array} terms term rows that overlap the period ({ position, header,
 *   name, official_text, status, startDate, endDate, start_memo, end_memo })
 * @returns {{ events: Array<{ date, header, name, change, person, status, memo }>,
 *            summary: { started, left, temporary, vacantAtEnd: Array<{ header, name, since }> } }}
 */
export function officialsChangeEvents(terms, from, to) {
  const start = utcDay(from);
  const end = utcDay(to);
  const inRange = (d) => d && d >= start && d <= end;
  const events = [];
  (terms || []).forEach((t) => {
    const s = utcDay(t.startDate);
    const e = utcDay(t.endDate);
    const base = { header: t.header, name: t.name, person: t.official_text || "", status: t.status || "substantive" };
    if (inRange(s)) events.push({ ...base, date: s, change: "started", memo: t.start_memo?.number || "" });
    if (inRange(e)) events.push({ ...base, date: e, change: "left", memo: t.end_memo?.number || "" });
  });
  /* Same day: departures before arrivals, so a handover reads in order. */
  events.sort((a, b) => a.date - b.date || (a.change === "left" ? -1 : 1) - (b.change === "left" ? -1 : 1) || a.header.localeCompare(b.header));

  const coversEnd = (t) => {
    const s = utcDay(t.startDate);
    const e = utcDay(t.endDate);
    return s && s <= end && (!e || e >= end);
  };
  const leftSeats = new Map();
  events
    .filter((ev) => ev.change === "left")
    .forEach((ev) => leftSeats.set(`${ev.header}::${ev.name}`, ev));
  const vacantAtEnd = [];
  leftSeats.forEach((ev, key) => {
    const held = (terms || []).some((t) => `${t.header}::${t.name}` === key && coversEnd(t));
    if (!held) {
      vacantAtEnd.push({ header: ev.header, name: ev.name, since: new Date(ev.date.getTime() + DAY_MS) });
    }
  });

  return {
    events,
    summary: {
      started: events.filter((e) => e.change === "started").length,
      left: events.filter((e) => e.change === "left").length,
      temporary: events.filter((e) => e.change === "started" && TEMPORARY.has(e.status)).length,
      vacantAtEnd,
    },
  };
}

/**
 * Changes in a Period: who started and who left a University Officials seat
 * between two dates, and which seats were left vacant at the end.
 *
 * @param {{ from: Date, to: Date, terms: Array }} input
 * @returns {ArrayBuffer}
 */
export function buildOfficialsChangesPdf({ from, to, terms }) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { events, summary } = officialsChangeEvents(terms, from, to);

  let y = drawTitle(doc, pageWidth, "CHANGES IN UNIVERSITY OFFICIALS", [periodLine(from, to)]);

  doc.setFont("times", "bold");
  doc.setFontSize(10);
  doc.text(
    `Started ${summary.started} · Left ${summary.left} · Acting or interim designations ${summary.temporary} · Seats vacant on ${reportDate(to)}: ${summary.vacantAtEnd.length}`,
    M,
    y,
  );
  y += 3;

  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["Date", "Office", "Seat", "Change", "Name", "Status", "Memo"]],
    body: events.length
      ? events.map((e) => [
          reportDate(e.date),
          e.header,
          e.name,
          e.change === "started" ? "Started" : "Left (last day)",
          e.person || "—",
          STATUS_LABELS[e.status] || "Substantive",
          e.memo,
        ])
      : [[{ content: "No one started or left a seat in this period.", colSpan: 7, styles: { halign: "center", fontStyle: "italic" } }]],
    columnStyles: { 0: { cellWidth: 24 }, 3: { cellWidth: 26 }, 5: { cellWidth: 24 }, 6: { cellWidth: 36 } },
  });
  y = doc.lastAutoTable.finalY + 8;

  if (y > pageHeight - 30) {
    doc.addPage();
    y = 14;
  }
  y = drawHeading(doc, `Seats vacant on ${reportDate(to)} after a departure in the period`, y);
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["Office", "Seat", "Vacant since"]],
    body: summary.vacantAtEnd.length
      ? summary.vacantAtEnd.map((v) => [v.header, v.name, reportDate(v.since)])
      : [[{ content: "None", colSpan: 3, styles: { fontStyle: "italic" } }]],
  });
  y = doc.lastAutoTable.finalY + 4;
  drawNote(doc, "An undated vacate ends a term on Jul 31 and an undated assignment starts one on Aug 1, so those show on the academic year boundary.", Math.min(y, pageHeight - 12));

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* Officials by Office                                                */
/* ------------------------------------------------------------------ */

/**
 * Every seat of every office with who held it on one day. Pure.
 *
 * @param {Array<{ header, name, sort_order? }>} seats the seats to list
 * @param {Array} holders term rows open on that day ({ header, name, ... })
 * @returns {Array<{ header, seats: Array<{ name, holders }>, tally }>}
 */
export function officialsByOffice(seats, holders, officeRank) {
  const key = (h, n) => `${h}::${n}`;
  const bySeat = new Map();
  (holders || []).forEach((h) => {
    const k = key(h.header, h.name);
    if (!bySeat.has(k)) bySeat.set(k, []);
    bySeat.get(k).push(h);
  });
  /* A seat someone holds is listed even when it is not in `seats` (retired). */
  const all = new Map((seats || []).map((s) => [key(s.header, s.name), s]));
  (holders || []).forEach((h) => {
    if (!all.has(key(h.header, h.name))) all.set(key(h.header, h.name), { header: h.header, name: h.name, sort_order: h.seat_order || 0 });
  });

  const headers = [...new Set([...all.values()].map((s) => s.header))].sort(byOffice(officeRank));
  return headers.map((header) => {
    const list = [...all.values()]
      .filter((s) => s.header === header)
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.name.localeCompare(b.name))
      .map((s) => ({ name: s.name, holders: bySeat.get(key(header, s.name)) || [] }));
    const held = list.flatMap((s) => s.holders);
    const sexes = countOfficialsBySex(held);
    return {
      header,
      seats: list,
      tally: {
        seats: list.length,
        filled: list.filter((s) => s.holders.length).length,
        female: sexes.female,
        male: sexes.male,
        unspecified: sexes.unspecified,
        temporary: held.filter((h) => TEMPORARY.has(h.status)).length,
      },
    };
  });
}

/**
 * Officials by Office: each office's seats, who held them on one day, and a
 * tally of filled seats, sex and acting holders.
 *
 * @param {{ academicYear: string, asOf: Date, seats: Array, holders: Array, officeRank?: Map }} input
 * @returns {ArrayBuffer}
 */
export function buildOfficialsByOfficePdf({ academicYear, asOf, seats, holders, officeRank }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const offices = officialsByOffice(seats, holders, officeRank);

  let y = drawTitle(doc, pageWidth, "UNIVERSITY OFFICIALS BY OFFICE", [
    `AY ${academicYear} · as of ${reportDate(asOf)}`,
  ]);

  const total = offices.reduce(
    (t, o) => ({
      seats: t.seats + o.tally.seats,
      filled: t.filled + o.tally.filled,
      female: t.female + o.tally.female,
      male: t.male + o.tally.male,
      temporary: t.temporary + o.tally.temporary,
    }),
    { seats: 0, filled: 0, female: 0, male: 0, temporary: 0 },
  );
  y = drawHeading(doc, "Summary", y);
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["Office", "Seats", "Filled", "Vacant", "Female", "Male", "Acting"]],
    body: offices.map((o) => [o.header, o.tally.seats, o.tally.filled, o.tally.seats - o.tally.filled, o.tally.female, o.tally.male, o.tally.temporary]),
    foot: [["Total", total.seats, total.filled, total.seats - total.filled, total.female, total.male, total.temporary]],
    footStyles: { font: "times", fontStyle: "bold", fillColor: [229, 231, 235], textColor: 0 },
    columnStyles: Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [i, { halign: "center", cellWidth: 16 }])),
  });
  y = doc.lastAutoTable.finalY + 8;

  offices.forEach((o) => {
    if (y > pageHeight - 30) {
      doc.addPage();
      y = 14;
    }
    y = drawHeading(doc, o.header, y);
    const body = o.seats.flatMap((s) =>
      s.holders.length
        ? s.holders.map((h, i) => [
            i === 0 ? s.name : "",
            h.official_text || "—",
            sexLabel(h.sex),
            STATUS_LABELS[h.status] || "Substantive",
            [reportDate(h.startDate), h.start_memo?.number ? `per ${h.start_memo.number}` : ""].filter(Boolean).join("\n"),
          ])
        : [[s.name, { content: "(Vacant)", styles: { fontStyle: "italic" } }, "—", "—", "—"]],
    );
    autoTable(doc, {
      ...tableStyles,
      startY: y,
      head: [["Position", "Holder", "Sex", "Status", "Since"]],
      body,
      columnStyles: { 2: { halign: "center", cellWidth: 16 }, 3: { cellWidth: 24 }, 4: { cellWidth: 34 } },
    });
    y = doc.lastAutoTable.finalY + 2;
    doc.setFont("times", "bold");
    doc.setFontSize(8.5);
    doc.text(
      `Filled ${o.tally.filled} of ${o.tally.seats} · Female ${o.tally.female} · Male ${o.tally.male}${o.tally.unspecified ? ` · Not set ${o.tally.unspecified}` : ""} · Acting ${o.tally.temporary}`,
      M,
      y + 4,
    );
    y += 11;
  });

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* Person History                                                     */
/* ------------------------------------------------------------------ */

/**
 * Every official's terms in date order, with the terms that overlap another
 * of the same person's (two seats held at once). Pure.
 *
 * @param {Array} terms term rows ({ official, official_text, sex, header,
 *   name, status, startDate, endDate, start_memo, end_memo })
 * @returns {Array<{ name, sex, rows: Array, overlaps: number }>} sorted by name
 */
export function personHistory(terms) {
  const people = new Map();
  (terms || []).forEach((t) => {
    const key = t.official || normKey(t.official_text);
    if (!key) return;
    if (!people.has(key)) people.set(key, { name: t.official_text || "", sex: t.sex || "unspecified", rows: [] });
    people.get(key).rows.push({ ...t, start: utcDay(t.startDate), end: utcDay(t.endDate) });
  });
  return [...people.values()]
    .map((p) => {
      const rows = p.rows.filter((r) => r.start).sort((a, b) => a.start - b.start);
      const far = new Date(8.64e15);
      rows.forEach((r, i) => {
        r.concurrentWith = rows
          .filter((o, j) => j !== i && o.start <= (r.end || far) && r.start <= (o.end || far))
          .map((o) => o.name);
      });
      return { ...p, rows, overlaps: rows.filter((r) => r.concurrentWith.length).length };
    })
    .filter((p) => p.rows.length)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Person History: every official with a term in the period, and every seat
 * each one has held, in date order. Seats held at the same time are marked.
 *
 * @param {{ from: Date, to: Date, terms: Array }} input
 *   `terms`: the whole history of each official who has a term in the period.
 * @returns {ArrayBuffer}
 */
export function buildPersonHistoryPdf({ from, to, terms }) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const people = personHistory(terms);

  let y = drawTitle(doc, pageWidth, "OFFICIALS' APPOINTMENT HISTORY", [
    `Officials with a term in ${periodLine(from, to)}`,
    `${people.length} official${people.length === 1 ? "" : "s"} · each one's whole history`,
  ]);

  const body = [];
  people.forEach((p) =>
    p.rows.forEach((r, i) =>
      body.push(
        [
          i === 0
            ? { content: `${p.name}\n(${sexLabel(p.sex)})`, rowSpan: p.rows.length, styles: { fontStyle: "bold" } }
            : null,
          r.name,
          r.header,
          STATUS_LABELS[r.status] || "Substantive",
          reportDate(r.start),
          r.end ? reportDate(r.end) : "present",
          [r.start_memo?.number, r.end_memo?.number && `to: ${r.end_memo.number}`].filter(Boolean).join("\n"),
          r.concurrentWith.length ? `Also: ${[...new Set(r.concurrentWith)].join("; ")}` : "",
        ].filter((cell) => cell !== null),
      ),
    ),
  );
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["Official", "Position", "Office", "Status", "From", "To", "Memo", "Held at the same time"]],
    body: body.length
      ? body
      : [[{ content: "No official has a term in this period.", colSpan: 8, styles: { halign: "center", fontStyle: "italic" } }]],
    columnStyles: { 0: { cellWidth: 42 }, 3: { cellWidth: 22 }, 4: { cellWidth: 22 }, 5: { cellWidth: 22 }, 6: { cellWidth: 34 } },
  });
  y = doc.lastAutoTable.finalY + 4;
  drawNote(doc, "Terms carried over from the yearly records start on Aug 1 and end on Jul 31, so a handover on that boundary can read as one day of overlap.", Math.min(y, pageHeight - 12));

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* GFPS by Designation                                                */
/* ------------------------------------------------------------------ */

/**
 * The committee's rows grouped by designation (seat title, case and spaces
 * ignored). Rows with no designation are grouped last. Pure.
 *
 * @returns {Array<{ designation, rows: Array<{ section, name, sex, role }> }>}
 */
export function gfpsByDesignation(gfps) {
  const groups = new Map();
  GFPS_REPORT_SECTIONS.forEach((sec) =>
    sectionRows(gfps || {}, sec).forEach((m) => {
      const title = String(m.position_title || "").trim();
      const key = title ? normKey(title) : "";
      if (!groups.has(key)) groups.set(key, { designation: title, rows: [] });
      groups.get(key).rows.push({
        section: sec.label,
        name: String(m.official_text || "").trim(),
        sex: m.sex,
        role: m.role || "",
      });
    }),
  );
  return [...groups.entries()]
    .sort(([a], [b]) => (a === "") - (b === "") || 0)
    .map(([, g]) => g);
}

/**
 * GFPS by Designation: one block per designation with every section it sits
 * in and who holds it there.
 *
 * @param {{ year: number, gfps: object, memo?: object }} input
 * @returns {ArrayBuffer}
 */
export function buildGfpsDesignationPdf({ year, gfps, memo }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const groups = gfpsByDesignation(gfps);
  const rows = groups.flatMap((g) => g.rows);
  const named = rows.filter((r) => r.name);
  const sexes = countOfficialsBySex(named);

  let y = drawTitle(doc, pageWidth, "GFPS REPORT BY DESIGNATION", [
    `AY ${ayFromYear(year)}`,
    memo ? `Per ${memoLabel(memo)}${memoDates(memo) ? `, ${memoDates(memo)}` : ""}` : "No memo recorded for this committee",
  ]);

  const body = groups.flatMap((g) =>
    g.rows.map((r, i) =>
      [
        i === 0
          ? { content: g.designation || "(No designation)", rowSpan: g.rows.length, styles: { fontStyle: g.designation ? "bold" : "italic" } }
          : null,
        r.section,
        r.name ? r.name : { content: "(Vacant)", styles: { fontStyle: "italic" } },
        r.name ? sexLabel(r.sex) : "—",
        r.role === "chair" ? "Chair" : r.role === "member" ? "Member" : "",
      ].filter((cell) => cell !== null),
    ),
  );
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["Designation", "Section", "Held by", "Sex", "Role"]],
    body: body.length
      ? body
      : [[{ content: "No members recorded.", colSpan: 5, styles: { halign: "center", fontStyle: "italic" } }]],
    foot: [[
      {
        content: `Designations ${groups.filter((g) => g.designation).length} · Seats ${rows.length} · Filled ${named.length} · Vacant ${rows.length - named.length} · Female ${sexes.female} · Male ${sexes.male}${sexes.unspecified ? ` · Not set ${sexes.unspecified}` : ""}`,
        colSpan: 5,
      },
    ]],
    footStyles: { font: "times", fontStyle: "bold", fillColor: [229, 231, 235], textColor: 0 },
    columnStyles: { 0: { cellWidth: 52 }, 3: { halign: "center", cellWidth: 18 }, 4: { cellWidth: 18 } },
  });
  y = doc.lastAutoTable.finalY + 4;
  drawNote(doc, "Designations are matched by their text, ignoring case and spacing. Two spellings of one designation appear as two blocks.", Math.min(y, pageHeight - 12));

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* GFPS Year-to-Year                                                  */
/* ------------------------------------------------------------------ */

/**
 * GFPS across academic years: one column per committee (per memo, oldest
 * first; a year with no memo has one column), with composition counts, then
 * each designation's holder in every column.
 *
 * @param {{ fromYear: number, toYear: number,
 *           columns: Array<{ academicYear: string, memo: object|null, committee: object }> }} input
 * @returns {ArrayBuffer}
 */
export function buildGfpsYearsPdf({ fromYear, toYear, columns }) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const cols = Array.isArray(columns) ? columns : [];

  let y = drawTitle(doc, pageWidth, "GFPS ACROSS ACADEMIC YEARS", [
    `AY ${ayFromYear(fromYear)} to AY ${ayFromYear(toYear)}`,
    `${cols.length} committee${cols.length === 1 ? "" : "s"}, one column per memo, oldest first`,
  ]);
  const heading = (c) => `${c.academicYear}\n${c.memo ? memoLabel(c.memo) : "(no memo)"}`;

  if (!cols.length) {
    doc.setFont("times", "italic");
    doc.setFontSize(10);
    doc.text("No GFPS recorded for these years.", M, y);
    drawFooter(doc, pageWidth, pageHeight);
    return doc.output("arraybuffer");
  }

  const stats = cols.map((c) => {
    const seats = [...committeeSeats(c.committee).values()];
    const named = seats.filter((s) => s.name);
    const all = GFPS_REPORT_SECTIONS.flatMap((sec) => sectionRows(c.committee, sec)).filter((m) => String(m.official_text || "").trim());
    const sexes = countOfficialsBySex(all);
    return { members: named.length, vacant: seats.length - named.length, ...sexes, share: womenShare(sexes) };
  });
  y = drawHeading(doc, "Composition", y);
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["", ...cols.map(heading)]],
    body: [
      ["Members", ...stats.map((s) => s.members)],
      ["Female", ...stats.map((s) => s.female)],
      ["Male", ...stats.map((s) => s.male)],
      ["Sex not set", ...stats.map((s) => s.unspecified)],
      ["Vacant seats", ...stats.map((s) => s.vacant)],
      ["% women", ...stats.map((s) => s.share)],
    ],
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 30 }, ...Object.fromEntries(cols.map((_, i) => [i + 1, { halign: "center" }])) },
  });
  y = doc.lastAutoTable.finalY + 8;

  /* Designation rows: every seat title that appears in any column, in the
     order first seen; a member with no title is keyed by name. */
  const order = [];
  const seen = new Set();
  const perCol = cols.map((c) => committeeSeats(c.committee));
  perCol.forEach((m) =>
    m.forEach((r, key) => {
      if (!seen.has(key)) {
        seen.add(key);
        order.push({ key, section: r.section, label: r.seat || "(No designation)" });
      }
    }),
  );
  if (y > pageHeight - 30) {
    doc.addPage();
    y = 14;
  }
  y = drawHeading(doc, "Holders by designation", y);
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["Designation", "Section", ...cols.map(heading)]],
    body: order.map((o) => [
      o.label || "—",
      o.section,
      ...perCol.map((m) => {
        const r = m.get(o.key);
        if (!r) return "";
        return r.name ? r.name : { content: "(Vacant)", styles: { fontStyle: "italic" } };
      }),
    ]),
    columnStyles: { 0: { cellWidth: 46 }, 1: { cellWidth: 30 } },
  });
  y = doc.lastAutoTable.finalY + 4;
  drawNote(doc, "A blank cell means the designation is not in that committee. Designations are matched by their text within a section.", Math.min(y, pageHeight - 12));

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* GFPS Change Log                                                    */
/* ------------------------------------------------------------------ */

const ACTION_LABELS = {
  GFP_CREATE: "Committee created",
  GFP_UPDATE: "Committee edited",
  GFP_COPY_FORWARD: "Copied from the previous year",
  GFPS_YEAR_DELETE: "Year deleted",
  GFPS_SEED_FROM_MEMO: "Seats seeded from the memo",
  ORG_ISSUANCE_CREATE: "Memo added",
  ORG_ISSUANCE_UPDATE: "Memo edited",
  ORG_ISSUANCE_DELETE: "Memo removed",
};

/**
 * GFPS Change Log: every recorded edit to the year's GFPS committees and
 * memos, grouped by memo, oldest first.
 *
 * @param {{ year: number, groups: Array<{ title: string, entries: Array<{ at, by, action, description }> }> }} input
 * @returns {ArrayBuffer}
 */
export function buildGfpsChangeLogPdf({ year, groups }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const list = (groups || []).filter((g) => g.entries.length);
  const total = list.reduce((n, g) => n + g.entries.length, 0);

  let y = drawTitle(doc, pageWidth, "GFPS CHANGE LOG", [
    `AY ${ayFromYear(year)}`,
    `${total} recorded change${total === 1 ? "" : "s"}, from the activity log`,
  ]);
  if (!list.length) {
    doc.setFont("times", "italic");
    doc.setFontSize(10);
    doc.text("No change recorded for this year.", M, y);
  }
  const when = (d) =>
    d
      ? new Date(d).toLocaleString("en-US", {
          timeZone: "Asia/Manila",
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : "";

  list.forEach((g) => {
    if (y > pageHeight - 30) {
      doc.addPage();
      y = 14;
    }
    y = drawHeading(doc, g.title, y);
    autoTable(doc, {
      ...tableStyles,
      startY: y,
      head: [["When (Manila)", "By", "Change", "Details"]],
      body: g.entries.map((e) => [when(e.at), e.by || "System", ACTION_LABELS[e.action] || e.action, e.description || ""]),
      columnStyles: { 0: { cellWidth: 34 }, 1: { cellWidth: 34 }, 2: { cellWidth: 36 } },
    });
    y = doc.lastAutoTable.finalY + 7;
  });

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* GAD Coordinators                                                   */
/* ------------------------------------------------------------------ */

const isAlternate = (designation) => /alternate/i.test(String(designation || ""));

/** The roster rows as printed: unit, name, designation, sex (order kept). */
export function gadCoordinatorRows(members) {
  return (members || [])
    .map((m) => ({
      unit: String(m?.unit || "").trim(),
      name: String(m?.name || "").trim(),
      designation: String(m?.designation || "").trim(),
      sex: normalizeOfficialSex(m?.sex),
    }))
    .filter((m) => m.unit || m.name);
}

/**
 * Counts by sex: overall, per designation and per unit. Pure.
 * Only named rows are counted; a unit listed with no name counts as vacant.
 */
export function gadCoordinatorsBySex(members) {
  const rows = gadCoordinatorRows(members);
  const named = rows.filter((r) => r.name);
  const group = (keyOf, labelOf) => {
    const map = new Map();
    named.forEach((r) => {
      const key = normKey(keyOf(r)) || "";
      if (!map.has(key)) map.set(key, { label: labelOf(r) || "(Not set)", rows: [] });
      map.get(key).rows.push(r);
    });
    return [...map.values()].map((g) => ({ label: g.label, ...countOfficialsBySex(g.rows) }));
  };
  return {
    total: countOfficialsBySex(named),
    vacant: rows.length - named.length,
    byDesignation: group((r) => r.designation, (r) => r.designation),
    byUnit: group((r) => r.unit, (r) => r.unit),
  };
}

const memoLine = (memo) =>
  memo
    ? `Per ${memoLabel(memo)}${memoDates(memo) ? `, ${memoDates(memo)}` : ""}`
    : "No memo recorded for this year";

/**
 * GAD Coordinators list: the roster as on the page, with its totals.
 * @param {{ year: number, members: Array, memo?: object }} input
 */
export function buildGadCoordinatorsPdf({ year, members, memo }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const rows = gadCoordinatorRows(members);
  const { total, vacant } = gadCoordinatorsBySex(members);

  let y = drawTitle(doc, pageWidth, "GAD COORDINATORS", [`AY ${ayFromYear(year)}`, memoLine(memo)]);
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["#", "College / campus / office", "Name", "Designation", "Sex"]],
    body: rows.length
      ? rows.map((r, i) => [
          i + 1,
          r.unit || "—",
          r.name ? r.name : { content: "(Vacant)", styles: { fontStyle: "italic" } },
          r.designation || "—",
          r.name ? sexLabel(r.sex) : "—",
        ])
      : [[{ content: "No GAD Coordinators recorded for this year.", colSpan: 5, styles: { halign: "center", fontStyle: "italic" } }]],
    foot: rows.length
      ? [[{
          content: `${total.total} coordinator(s) · Female ${total.female} · Male ${total.male}${total.unspecified ? ` · Not set ${total.unspecified}` : ""}${vacant ? ` · Vacant ${vacant}` : ""} · ${womenShare(total)} women`,
          colSpan: 5,
        }]]
      : undefined,
    footStyles: { font: "times", fontStyle: "bold", fillColor: [229, 231, 235], textColor: 0 },
    columnStyles: { 0: { halign: "center", cellWidth: 8 }, 4: { halign: "center", cellWidth: 18 } },
  });

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/** Coordinators by Sex: overall, per designation and per unit. */
export function buildGadCoordinatorsSexPdf({ year, members, memo }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const s = gadCoordinatorsBySex(members);

  let y = drawTitle(doc, pageWidth, "GAD COORDINATORS BY SEX", [`AY ${ayFromYear(year)}`, memoLine(memo)]);
  const table = (heading, label, groups) => {
    y = drawHeading(doc, heading, y);
    autoTable(doc, {
      ...tableStyles,
      startY: y,
      head: [[label, "Female", "Male", "Not set", "Total", "% women"]],
      body: groups.length
        ? groups.map((g) => [g.label, g.female, g.male, g.unspecified, g.total, womenShare(g)])
        : [[{ content: "No coordinators recorded.", colSpan: 6, styles: { fontStyle: "italic" } }]],
      foot: [["Total", s.total.female, s.total.male, s.total.unspecified, s.total.total, womenShare(s.total)]],
      footStyles: { font: "times", fontStyle: "bold", fillColor: [229, 231, 235], textColor: 0 },
      columnStyles: Object.fromEntries([1, 2, 3, 4, 5].map((i) => [i, { halign: "center", cellWidth: 18 }])),
    });
    y = doc.lastAutoTable.finalY + 8;
  };
  table("By designation", "Designation", s.byDesignation);
  table("By college / campus / office", "Unit", s.byUnit);
  drawNote(doc, `% women is taken over coordinators whose sex is recorded.${s.vacant ? ` ${s.vacant} listed unit(s) have no name yet and are not counted.` : ""}`, Math.min(y - 4, pageHeight - 12));

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/**
 * Coverage checks for the year's GAD Coordinators. Pure.
 *
 * `colleges` is the university's college list (data/lib/colleges.js): a
 * college with no row at all is flagged for review — campuses and offices are
 * not on that list, so they are only checked once they appear on the roster.
 * Alternates are a review item, not a requirement.
 */
export function gadCoverageChecks({ members, memo, colleges = [] }) {
  const rows = gadCoordinatorRows(members);
  const checks = [];
  const add = (label, ok, detail, failStatus = "fix") =>
    checks.push({ label, status: ok ? "pass" : failStatus, detail });

  add("Memo recorded for the year", Boolean(memo), memo ? memoLabel(memo) : "No memo. Add it on the GAD Coordinators page.");
  add("Scanned copy of the memo uploaded", Boolean(memo?.file?.key), memo ? (memo.file?.key ? memo.file.name || "Uploaded" : "Not uploaded") : "No memo");

  const units = new Map();
  rows.forEach((r) => {
    const key = normKey(r.unit);
    if (!key) return;
    if (!units.has(key)) units.set(key, { unit: r.unit, main: [], alternates: [] });
    (isAlternate(r.designation) ? units.get(key).alternates : units.get(key).main).push(r);
  });

  const missingColleges = colleges.filter((c) => !units.has(normKey(c)));
  add(
    "Every college has a coordinator",
    missingColleges.length === 0,
    missingColleges.length ? `No entry: ${missingColleges.join("; ")}` : `${colleges.length} of ${colleges.length} colleges`,
    "review",
  );
  const unnamed = rows.filter((r) => !r.name);
  add("Every listed unit has a named coordinator", unnamed.length === 0, unnamed.length ? `No name: ${unnamed.map((r) => r.unit || "—").join("; ")}` : `${rows.length} row(s), all named`);
  const noRows = rows.filter((r) => !r.unit);
  add("Every coordinator has a unit", noRows.length === 0, noRows.length ? `No unit: ${noRows.map((r) => r.name).join("; ")}` : "All set");
  const doubled = [...units.values()].filter((u) => u.main.filter((r) => r.name).length > 1);
  add("One coordinator per unit (besides alternates)", doubled.length === 0, doubled.length ? `More than one: ${doubled.map((u) => u.unit).join("; ")}` : "No unit has two", "review");
  const noAlternate = [...units.values()].filter((u) => !u.alternates.some((r) => r.name));
  add("Every unit has an alternate", noAlternate.length === 0, noAlternate.length ? `No alternate: ${noAlternate.map((u) => u.unit).join("; ")}` : "All units", "review");
  const sexNotSet = rows.filter((r) => r.name && r.sex === "unspecified");
  add("Sex recorded for every coordinator", sexNotSet.length === 0, sexNotSet.length ? `Not set: ${sexNotSet.map((r) => r.name).join("; ")}` : `${rows.filter((r) => r.name).length} of ${rows.filter((r) => r.name).length}`);

  return { checks, missingColleges };
}

/** Coverage Check: whether the year's coordinator roster is complete. */
export function buildGadCoveragePdf({ year, members, memo, colleges = [] }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { checks } = gadCoverageChecks({ members, memo, colleges });

  let y = drawTitle(doc, pageWidth, "GAD COORDINATORS — COVERAGE CHECK", [`AY ${ayFromYear(year)}`, memoLine(memo)]);
  const count = (st) => checks.filter((c) => c.status === st).length;
  doc.setFont("times", "bold");
  doc.setFontSize(10);
  doc.text(`Result: ${count("pass")} of ${checks.length} checks pass · ${count("fix")} to fix · ${count("review")} to review`, M, y);
  y += 3;
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["#", "Check", "Status", "Detail"]],
    body: checks.map((c, i) => [i + 1, c.label, CHECK_STATUS[c.status].label, c.detail]),
    columnStyles: { 0: { halign: "center", cellWidth: 8 }, 1: { cellWidth: 62 }, 2: { halign: "center", cellWidth: 20, fontStyle: "bold" } },
    didParseCell: (data) => {
      if (data.section !== "body" || data.column.index !== 2) return;
      const st = Object.values(CHECK_STATUS).find((s) => s.label === data.cell.raw);
      if (st) data.cell.styles.textColor = st.color;
    },
  });
  y = doc.lastAutoTable.finalY + 4;
  drawNote(doc, "Colleges come from the university's college list; campuses and offices are checked once they are on the roster. Alternates are a review item, not a requirement.", Math.min(y, pageHeight - 12));

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}

/* ------------------------------------------------------------------ */
/* Memo List (any org-structure scope)                                */
/* ------------------------------------------------------------------ */

const SCOPE_TITLES = {
  "gad-coordinators": "GAD COORDINATORS",
  "university-officials": "UNIVERSITY OFFICIALS",
  gfps: "GFPS",
};

/**
 * Memo List: every memo of the year for one page, oldest first, with its
 * dates, subject, whether the scanned copy is on record, and which is in force.
 * @param {{ year: number, scope: string, memos: Array }} input  memos newest first (as sorted by the app)
 */
export function buildOrgMemoListPdf({ year, scope, memos }) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const list = [...(memos || [])].reverse();
  const inForceId = memos?.[0]?._id ? String(memos[0]._id) : "";

  const y = drawTitle(doc, pageWidth, `${SCOPE_TITLES[scope] || "ORGANIZATIONAL STRUCTURE"} — MEMO LIST`, [
    `AY ${ayFromYear(year)}`,
    `${list.length} memo${list.length === 1 ? "" : "s"}, oldest first`,
  ]);
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    head: [["#", "Memo", "Subject", "Date issued", "Effectivity", "Scanned copy", "Status"]],
    body: list.length
      ? list.map((m, i) => [
          i + 1,
          memoLabel(m),
          m.subject || "",
          reportDate(m.date) || "—",
          reportDate(m.effectivity) || "—",
          m.file?.key ? m.file.name || "On record" : "Not uploaded",
          String(m._id) === inForceId ? "In force" : "Earlier",
        ])
      : [[{ content: "No memo recorded for this year.", colSpan: 7, styles: { halign: "center", fontStyle: "italic" } }]],
    columnStyles: { 0: { halign: "center", cellWidth: 8 }, 3: { cellWidth: 26 }, 4: { cellWidth: 26 }, 6: { cellWidth: 20 } },
  });

  drawFooter(doc, pageWidth, pageHeight);
  return doc.output("arraybuffer");
}
