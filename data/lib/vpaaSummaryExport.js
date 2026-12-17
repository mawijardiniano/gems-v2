"use client";

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { CATEGORY_KEYS, CATEGORY_LABELS } from "@/data/lib/specialCategories";

/* Client-side counts-only export helpers (CSV & PDF) for the VPAA Special
   Categories Summary Report. Never includes individual student identities. */

const SHORT_LABELS = {
  pwd: "PWD",
  soloParent: "Solo Parent",
  indigent: "Indigent",
  childOfSoloParent: "Child of Solo Parent",
  workingStudent: "Working Student",
};

function csvCell(value) {
  let text = String(value ?? "");
  /* Guard spreadsheet formula injection (=, +, -, @). */
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function safeSlug(text) {
  return String(text || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function sharePct(part, whole) {
  if (!whole) return "0%";
  return `${Math.round((part / whole) * 100)}%`;
}

/**
 * Downloads a multi-section counts-only CSV summary of approved Special
 * Categories (Totals, By College, By Sex, and PWD by Disability Type).
 */
export function downloadSpecialCategoriesCsv(data) {
  if (!data) return;
  const year = data.school_year || "All-Years";
  const scope = data.college || "All Colleges";
  const approved = data.approved || {};
  const byCollege = data.byCollege || [];
  const bySex = data.bySex || [];
  const byPwdType = data.byPwdType || [];
  const generated = new Date().toISOString().slice(0, 10);

  const lines = [];
  const pushRow = (row) => lines.push(row.map(csvCell).join(","));

  pushRow(["VPAA Special Categories Summary Report (Counts Only)"]);
  pushRow(["Academic Year", year]);
  pushRow(["College Scope", scope]);
  pushRow(["Generated On", generated]);
  pushRow(["Approved Declarations", data.approvedDeclarations ?? 0]);
  pushRow(["Pending Validation", data.pending ?? 0]);
  pushRow(["Rejected Declarations", data.rejected ?? 0]);
  pushRow(["PWD Forms Encoded", `${data.pwdFormsEncoded ?? 0} of ${approved.pwd ?? 0}`]);
  pushRow([]);

  pushRow(["SUMMARY BY CATEGORY (APPROVED ONLY)"]);
  pushRow(["Category", "Approved Count"]);
  for (const key of CATEGORY_KEYS) {
    pushRow([CATEGORY_LABELS[key] || key, approved[key] || 0]);
  }
  pushRow([]);

  pushRow(["BREAKDOWN BY SEX (SEX-DISAGGREGATED)"]);
  pushRow(["Category", "Female", "Male", "Not Specified", "Total", "Female %", "Male %"]);
  for (const row of bySex) {
    const known = (row.female || 0) + (row.male || 0);
    pushRow([
      row.label || CATEGORY_LABELS[row.key] || row.key,
      row.female || 0,
      row.male || 0,
      row.unknown || 0,
      row.total || 0,
      sharePct(row.female || 0, known),
      sharePct(row.male || 0, known),
    ]);
  }
  pushRow([]);

  pushRow(["BREAKDOWN BY COLLEGE"]);
  pushRow([
    "College",
    "Approved Declarations",
    ...CATEGORY_KEYS.map((k) => SHORT_LABELS[k] || k),
  ]);
  for (const r of byCollege) {
    pushRow([
      r.college || "Not specified",
      r.total || 0,
      ...CATEGORY_KEYS.map((k) => r[k] || 0),
    ]);
  }
  pushRow([]);

  pushRow(["PWD BREAKDOWN BY TYPE OF DISABILITY"]);
  pushRow(["Type of Disability", "Female", "Male", "Not Specified", "Total"]);
  if (byPwdType.length === 0) {
    pushRow(["No approved PWD declarations recorded", 0, 0, 0, 0]);
  } else {
    for (const r of byPwdType) {
      pushRow([r.type, r.female || 0, r.male || 0, r.unknown || 0, r.total || 0]);
    }
  }

  const csv = "\uFEFF" + lines.join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const colSuffix = data.college ? `_${safeSlug(data.college)}` : "";
  a.href = url;
  a.download = `VPAA_Special_Categories_AY_${safeSlug(year)}${colSuffix}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Downloads a formatted A4 PDF report of VPAA Special Categories
 * (Totals, Sex-Disaggregated Breakdown, By College, and PWD by Disability Type).
 */
export function downloadSpecialCategoriesPdf(data) {
  if (!data) return;
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 36;
  const year = data.school_year || "All Academic Years";
  const scope = data.college || "All Colleges";
  const approved = data.approved || {};
  const byCollege = data.byCollege || [];
  const bySex = data.bySex || [];
  const byPwdType = data.byPwdType || [];
  const generated = new Date().toLocaleDateString("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  // Header
  doc.setTextColor(30, 41, 59);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("VPAA Special Categories Summary Report", M, 44);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Academic Year: ${year}   |   Scope: ${scope}   |   Generated: ${generated}`,
    M,
    60,
  );
  doc.setDrawColor(142, 59, 158);
  doc.setLineWidth(1.5);
  doc.line(M, 70, W - M, 70);

  // KPI strip (approved counts)
  let y = 84;
  const gap = 8;
  const cardW = (W - M * 2 - gap * 4) / 5;
  const cardH = 48;
  CATEGORY_KEYS.forEach((key, idx) => {
    const cx = M + idx * (cardW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.7);
    doc.roundedRect(cx, y, cardW, cardH, 6, 6, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(SHORT_LABELS[key] || key, cx + 8, y + 16);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(15, 23, 42);
    doc.text(String(approved[key] || 0), cx + 8, y + 36);
  });
  y += cardH + 14;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Approved declarations: ${data.approvedDeclarations || 0}   •   Pending validation: ${data.pending || 0}   •   Rejected: ${data.rejected || 0}   •   PWD Forms encoded: ${data.pwdFormsEncoded || 0} / ${approved.pwd || 0}`,
    M,
    y,
  );
  y += 16;

  // Section 1: Sex-Disaggregated Breakdown
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text("1. Sex-Disaggregated Breakdown (Approved Declarations)", M, y);

  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    head: [["Category", "Female", "Male", "Not Specified", "Total", "Female %", "Male %"]],
    body: bySex.map((r) => {
      const known = (r.female || 0) + (r.male || 0);
      return [
        r.label || CATEGORY_LABELS[r.key] || r.key,
        String(r.female || 0),
        String(r.male || 0),
        String(r.unknown || 0),
        String(r.total || 0),
        sharePct(r.female || 0, known),
        sharePct(r.male || 0, known),
      ];
    }),
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255, fontStyle: "bold" },
    columnStyles: {
      1: { halign: "right" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right", fontStyle: "bold" },
      5: { halign: "right" },
      6: { halign: "right" },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Section 2: By College
  y = doc.lastAutoTable.finalY + 18;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text("2. Breakdown by College (Approved Declarations)", M, y);

  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    head: [[
      "College",
      "Declarations",
      ...CATEGORY_KEYS.map((k) => SHORT_LABELS[k] || k),
    ]],
    body:
      byCollege.length > 0
        ? byCollege.map((r) => [
            r.college || "Not specified",
            String(r.total || 0),
            ...CATEGORY_KEYS.map((k) => String(r[k] || 0)),
          ])
        : [["No approved declarations for this scope.", "0", "0", "0", "0", "0", "0"]],
    styles: { fontSize: 8.2, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255, fontStyle: "bold" },
    columnStyles: {
      1: { halign: "right", fontStyle: "bold" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right" },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Section 3: PWD Breakdown by Disability Type
  y = doc.lastAutoTable.finalY + 18;
  if (y > 720) {
    doc.addPage();
    y = 44;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text("3. PWD Breakdown by Type of Disability", M, y);

  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    head: [["Type of Disability", "Female", "Male", "Not Specified", "Total"]],
    body:
      byPwdType.length > 0
        ? byPwdType.map((r) => [
            r.type,
            String(r.female || 0),
            String(r.male || 0),
            String(r.unknown || 0),
            String(r.total || 0),
          ])
        : [["No approved PWD declarations recorded for this scope.", "0", "0", "0", "0"]],
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255, fontStyle: "bold" },
    columnStyles: {
      1: { halign: "right" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right", fontStyle: "bold" },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Footer privacy notice on every page
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const H = doc.internal.pageSize.getHeight();
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "Privacy notice: Counts only — no individual student identities are disclosed. Reflects VPAA-approved declarations.",
      M,
      H - 22,
    );
    doc.text(`Page ${i} of ${pageCount}`, W - M, H - 22, { align: "right" });
  }

  const colSuffix = data.college ? `_${safeSlug(data.college)}` : "";
  doc.save(`VPAA_Special_Categories_AY_${safeSlug(year)}${colSuffix}.pdf`);
}

function triggerCsvDownload(lines, filename) {
  const csv = "\uFEFF" + lines.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function addPdfHeader(doc, title, subtitle) {
  const W = doc.internal.pageSize.getWidth();
  const M = 36;
  doc.setTextColor(30, 41, 59);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(title, M, 44);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.2);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, M, 60);
  doc.setDrawColor(142, 59, 158);
  doc.setLineWidth(1.5);
  doc.line(M, 70, W - M, 70);
}

function addPdfFooters(doc, notice) {
  const W = doc.internal.pageSize.getWidth();
  const M = 36;
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const H = doc.internal.pageSize.getHeight();
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(notice, M, H - 22);
    doc.text(`Page ${i} of ${pageCount}`, W - M, H - 22, { align: "right" });
  }
}

function formatTermMeta(term) {
  if (!term) return "All Terms";
  const sem = term.semester === "Summer" ? "Summer" : `${term.semester} Semester`;
  return `AY ${term.school_year} — ${sem}`;
}

/* ── 1. Consolidated Term Equity Report (CSV & PDF) ───────────────────── */

export function downloadConsolidatedEquityCsv(data) {
  if (!data) return;
  const termText = formatTermMeta(data.term);
  const scope = data.college || "All Colleges";
  const generated = new Date().toISOString().slice(0, 10);
  const ss = data.studentStatus || {};
  const sc = data.specialCategories || {};
  const totals = ss.totals || {};
  const approved = sc.approved || {};

  const rows = [
    ["VPAA Consolidated Term Equity Report (Counts Only)"],
    ["Term", termText],
    ["College Scope", scope],
    ["Generated On", generated],
    [],
    ["PART 1: STUDENT STATUS OVERVIEW"],
    ["Metric", "Count"],
    ["Students Enrolled", totals.students || 0],
    ["Scholars", totals.scholars || 0],
    ["Working Students", totals.working || 0],
    ["Solo Parents (Count Only)", totals.soloParents || 0],
    ["First-Generation", totals.firstGen || 0],
    ["No Status Recorded", totals.none || 0],
    [],
    ["STUDENT STATUS BY COLLEGE"],
    ["College", "Students", "Scholars", "Working", "Solo Parent", "First-Gen", "Not Recorded"],
    ...(ss.byCollege || []).map((r) => [
      r.college || "Not specified",
      r.students || 0,
      r.scholars || 0,
      r.working || 0,
      r.soloParents || 0,
      r.firstGen || 0,
      r.none || 0,
    ]),
    [],
    ["STUDENT STATUS BY SEX"],
    ["Status", "Female", "Male", "Not Specified", "Female %", "Male %"],
    ...(ss.bySex || []).map((s) => {
      const known = (s.female || 0) + (s.male || 0);
      return [
        s.label,
        s.female || 0,
        s.male || 0,
        s.unknown || 0,
        sharePct(s.female || 0, known),
        sharePct(s.male || 0, known),
      ];
    }),
    [],
    ["PART 2: APPROVED SPECIAL CATEGORIES (AY " + (sc.school_year || "") + ")"],
    ["Approved Declarations", sc.approvedDeclarations || 0],
    ["Pending Validation", sc.pending || 0],
    ["Rejected", sc.rejected || 0],
    ["PWD Forms Encoded", `${sc.pwdFormsEncoded || 0} of ${approved.pwd || 0}`],
    [],
    ["SPECIAL CATEGORIES BY SEX"],
    ["Category", "Female", "Male", "Not Specified", "Total", "Female %", "Male %"],
    ...(sc.bySex || []).map((r) => {
      const known = (r.female || 0) + (r.male || 0);
      return [
        r.label || CATEGORY_LABELS[r.key] || r.key,
        r.female || 0,
        r.male || 0,
        r.unknown || 0,
        r.total || 0,
        sharePct(r.female || 0, known),
        sharePct(r.male || 0, known),
      ];
    }),
    [],
    ["SPECIAL CATEGORIES BY COLLEGE"],
    ["College", "Approved Declarations", ...CATEGORY_KEYS.map((k) => SHORT_LABELS[k] || k)],
    ...(sc.byCollege || []).map((r) => [
      r.college || "Not specified",
      r.total || 0,
      ...CATEGORY_KEYS.map((k) => r[k] || 0),
    ]),
  ];

  const colSuffix = data.college ? `_${safeSlug(data.college)}` : "";
  const termSlug = data.term ? `${safeSlug(data.term.school_year)}_${safeSlug(data.term.semester)}` : "All";
  triggerCsvDownload(rows, `VPAA_Consolidated_Equity_${termSlug}${colSuffix}.csv`);
}

export function downloadConsolidatedEquityPdf(data) {
  if (!data) return;
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const M = 36;
  const termText = formatTermMeta(data.term);
  const scope = data.college || "All Colleges";
  const generated = new Date().toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" });
  const ss = data.studentStatus || {};
  const sc = data.specialCategories || {};
  const totals = ss.totals || {};

  addPdfHeader(
    doc,
    "VPAA Consolidated Term Equity Report",
    `${termText}   |   Scope: ${scope}   |   Generated: ${generated}`,
  );

  // Part 1: Student Status Totals
  let y = 86;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text("1. Student Status Overview (Selected Term)", M, y);

  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    head: [["Students", "Scholars", "Working", "Solo Parents", "First-Gen", "Not Recorded"]],
    body: [[
      String(totals.students || 0),
      String(totals.scholars || 0),
      String(totals.working || 0),
      String(totals.soloParents || 0),
      String(totals.firstGen || 0),
      String(totals.none || 0),
    ]],
    styles: { fontSize: 9.5, cellPadding: 6, halign: "center", fontStyle: "bold", textColor: [15, 23, 42] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255, fontSize: 8.2 },
  });

  // Student Status By Sex
  y = doc.lastAutoTable.finalY + 14;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("1a. Student Status — Sex-Disaggregated", M, y);
  autoTable(doc, {
    startY: y + 5,
    margin: { left: M, right: M },
    head: [["Status", "Female", "Male", "Not Specified", "Female %", "Male %"]],
    body: (ss.bySex || []).map((s) => {
      const known = (s.female || 0) + (s.male || 0);
      return [
        s.label,
        String(s.female || 0),
        String(s.male || 0),
        String(s.unknown || 0),
        sharePct(s.female || 0, known),
        sharePct(s.male || 0, known),
      ];
    }),
    styles: { fontSize: 8.3, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255 },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Student Status By College
  y = doc.lastAutoTable.finalY + 14;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("1b. Student Status — By College", M, y);
  autoTable(doc, {
    startY: y + 5,
    margin: { left: M, right: M },
    head: [["College", "Students", "Scholars", "Working", "Solo Parent", "First-Gen", "Not Recorded"]],
    body: (ss.byCollege || []).length
      ? ss.byCollege.map((r) => [
          r.college || "Not specified",
          String(r.students || 0),
          String(r.scholars || 0),
          String(r.working || 0),
          String(r.soloParents || 0),
          String(r.firstGen || 0),
          String(r.none || 0),
        ])
      : [["No enrolled students in this scope.", "0", "0", "0", "0", "0", "0"]],
    styles: { fontSize: 8, cellPadding: 4, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255 },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Part 2: Special Categories
  y = doc.lastAutoTable.finalY + 18;
  if (y > 680) {
    doc.addPage();
    y = 44;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text(`2. Approved Special Categories (AY ${sc.school_year || ""}) — Sex-Disaggregated`, M, y);
  autoTable(doc, {
    startY: y + 5,
    margin: { left: M, right: M },
    head: [["Category", "Female", "Male", "Not Specified", "Total", "Female %", "Male %"]],
    body: (sc.bySex || []).map((r) => {
      const known = (r.female || 0) + (r.male || 0);
      return [
        r.label || CATEGORY_LABELS[r.key] || r.key,
        String(r.female || 0),
        String(r.male || 0),
        String(r.unknown || 0),
        String(r.total || 0),
        sharePct(r.female || 0, known),
        sharePct(r.male || 0, known),
      ];
    }),
    styles: { fontSize: 8.3, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255 },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right", fontStyle: "bold" }, 5: { halign: "right" }, 6: { halign: "right" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  y = doc.lastAutoTable.finalY + 14;
  if (y > 700) {
    doc.addPage();
    y = 44;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("2a. Approved Special Categories — By College", M, y);
  autoTable(doc, {
    startY: y + 5,
    margin: { left: M, right: M },
    head: [["College", "Approved", ...CATEGORY_KEYS.map((k) => SHORT_LABELS[k] || k)]],
    body: (sc.byCollege || []).length
      ? sc.byCollege.map((r) => [
          r.college || "Not specified",
          String(r.total || 0),
          ...CATEGORY_KEYS.map((k) => String(r[k] || 0)),
        ])
      : [["No approved special category declarations in this scope.", "0", "0", "0", "0", "0", "0"]],
    styles: { fontSize: 8, cellPadding: 4, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255 },
    columnStyles: { 1: { halign: "right", fontStyle: "bold" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  addPdfFooters(
    doc,
    "Privacy notice: Strictly counts-only aggregate report for GAD / CHED / Office of the President. No individual identities disclosed.",
  );
  const colSuffix = data.college ? `_${safeSlug(data.college)}` : "";
  const termSlug = data.term ? `${safeSlug(data.term.school_year)}_${safeSlug(data.term.semester)}` : "All";
  doc.save(`VPAA_Consolidated_Equity_${termSlug}${colSuffix}.pdf`);
}

/* ── 2. Scholarship Program Breakdown Report (CSV & PDF) ──────────────── */

export function downloadScholarshipReportCsv(data) {
  if (!data) return;
  const termText = formatTermMeta(data.term);
  const scope = data.college || "All Colleges";
  const generated = new Date().toISOString().slice(0, 10);
  const t = data.totals || {};

  const rows = [
    ["VPAA Scholarship Program Breakdown Report (Counts Only)"],
    ["Term", termText],
    ["College Scope", scope],
    ["Generated On", generated],
    ["Enrolled Students", t.enrolled || 0],
    ["Total Scholars", t.scholars || 0],
    ["Scholar Share (%)", `${t.scholarRate || 0}%`],
    ["Active Programs", t.programsCount || 0],
    [],
    ["BY SCHOLARSHIP PROGRAM"],
    ["Scholarship Program", "Female", "Male", "Not Specified", "Total Scholars", "Share of Scholars (%)"],
    ...(data.byProgram || []).map((r) => [
      r.program,
      r.female || 0,
      r.male || 0,
      r.unknown || 0,
      r.total || 0,
      `${r.sharePct || 0}%`,
    ]),
    [],
    ["BY COLLEGE"],
    ["College", "Enrolled", "Scholars", "Scholar Rate (%)", "Female", "Male", "Not Specified", "Top Program"],
    ...(data.byCollege || []).map((r) => [
      r.college,
      r.enrolled || 0,
      r.scholars || 0,
      `${r.scholarRate || 0}%`,
      r.female || 0,
      r.male || 0,
      r.unknown || 0,
      r.topProgram || "—",
    ]),
    [],
    ["BY YEAR LEVEL"],
    ["Year Level", "Enrolled", "Scholars", "Scholar Rate (%)", "Female", "Male", "Not Specified"],
    ...(data.byYearLevel || []).map((r) => [
      r.year_level,
      r.enrolled || 0,
      r.scholars || 0,
      `${r.scholarRate || 0}%`,
      r.female || 0,
      r.male || 0,
      r.unknown || 0,
    ]),
  ];

  const colSuffix = data.college ? `_${safeSlug(data.college)}` : "";
  const termSlug = data.term ? `${safeSlug(data.term.school_year)}_${safeSlug(data.term.semester)}` : "All";
  triggerCsvDownload(rows, `VPAA_Scholarship_Breakdown_${termSlug}${colSuffix}.csv`);
}

export function downloadScholarshipReportPdf(data) {
  if (!data) return;
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const M = 36;
  const termText = formatTermMeta(data.term);
  const scope = data.college || "All Colleges";
  const generated = new Date().toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" });
  const t = data.totals || {};

  addPdfHeader(
    doc,
    "VPAA Scholarship Program Breakdown Report",
    `${termText}   |   Scope: ${scope}   |   Generated: ${generated}`,
  );

  let y = 86;
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [["Enrolled", "Total Scholars", "Scholar Rate", "Female Scholars", "Male Scholars", "Programs"]],
    body: [[
      String(t.enrolled || 0),
      String(t.scholars || 0),
      `${t.scholarRate || 0}%`,
      String(t.femaleScholars || 0),
      String(t.maleScholars || 0),
      String(t.programsCount || 0),
    ]],
    styles: { fontSize: 9.5, cellPadding: 6, halign: "center", fontStyle: "bold", textColor: [15, 23, 42] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255, fontSize: 8.2 },
  });

  y = doc.lastAutoTable.finalY + 16;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text("1. Scholars by Scholarship Program (Sex-Disaggregated)", M, y);
  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    head: [["Scholarship Program", "Female", "Male", "N/S", "Total", "Share"]],
    body: (data.byProgram || []).length
      ? data.byProgram.map((r) => [
          r.program,
          String(r.female || 0),
          String(r.male || 0),
          String(r.unknown || 0),
          String(r.total || 0),
          `${r.sharePct || 0}%`,
        ])
      : [["No scholars recorded for this selection.", "0", "0", "0", "0", "0%"]],
    styles: { fontSize: 8.5, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255 },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right", fontStyle: "bold" }, 5: { halign: "right" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  y = doc.lastAutoTable.finalY + 16;
  if (y > 680) {
    doc.addPage();
    y = 44;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text("2. Scholars by College", M, y);
  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    head: [["College", "Enrolled", "Scholars", "Rate", "F", "M", "Top Program"]],
    body: (data.byCollege || []).length
      ? data.byCollege.map((r) => [
          r.college,
          String(r.enrolled || 0),
          String(r.scholars || 0),
          `${r.scholarRate || 0}%`,
          String(r.female || 0),
          String(r.male || 0),
          r.topProgram || "—",
        ])
      : [["No college data for this selection.", "0", "0", "0%", "0", "0", "—"]],
    styles: { fontSize: 8.2, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255 },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right", fontStyle: "bold" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  y = doc.lastAutoTable.finalY + 16;
  if (y > 700) {
    doc.addPage();
    y = 44;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text("3. Scholars by Year Level", M, y);
  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    head: [["Year Level", "Enrolled", "Scholars", "Rate", "Female", "Male", "N/S"]],
    body: (data.byYearLevel || []).length
      ? data.byYearLevel.map((r) => [
          r.year_level,
          String(r.enrolled || 0),
          String(r.scholars || 0),
          `${r.scholarRate || 0}%`,
          String(r.female || 0),
          String(r.male || 0),
          String(r.unknown || 0),
        ])
      : [["No year-level data for this selection.", "0", "0", "0%", "0", "0", "0"]],
    styles: { fontSize: 8.3, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255 },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right", fontStyle: "bold" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  addPdfFooters(
    doc,
    "CHED / UniFAST / VPAA aggregate report — counts only, no individual student identities disclosed.",
  );
  const colSuffix = data.college ? `_${safeSlug(data.college)}` : "";
  const termSlug = data.term ? `${safeSlug(data.term.school_year)}_${safeSlug(data.term.semester)}` : "All";
  doc.save(`VPAA_Scholarship_Breakdown_${termSlug}${colSuffix}.pdf`);
}

/* ── 3. PWD Profile, Compliance & Needs Summary Report (CSV & PDF) ────── */

export function downloadPwdNeedsReportCsv(data) {
  if (!data) return;
  const year = data.school_year || "All-Years";
  const scope = data.college || "All Colleges";
  const generated = new Date().toISOString().slice(0, 10);
  const c = data.compliance || {};

  const rows = [
    ["VPAA PWD Profile, Compliance & Needs Summary Report (Anonymized / Counts Only)"],
    ["Academic Year", year],
    ["College Scope", scope],
    ["Generated On", generated],
    [],
    ["DOCUMENTATION COMPLIANCE"],
    ["Metric", "Value"],
    ["Approved PWD Students", c.approvedPwd || 0],
    ["PWD Forms Encoded", `${c.formsEncoded || 0} (${c.formEncodingRate || 0}%)`],
    ["PWD Forms Still Pending", c.formsPending || 0],
    ["With Supporting PWD Documents", `${c.withDocuments || 0} (${c.documentRate || 0}%)`],
    ["Walk-in Recorded", c.walkIns || 0],
    ["Student-Submitted", c.studentSubmitted || 0],
    [],
    ["BY TYPE OF DISABILITY"],
    ["Type of Disability", "Female", "Male", "Not Specified", "Total"],
    ...(data.byDisabilityType || []).map((r) => [r.type, r.female || 0, r.male || 0, r.unknown || 0, r.total || 0]),
    [],
    ["BY CAUSE OF DISABILITY (FROM ENCODED FORMS)"],
    ["Cause of Disability", "Female", "Male", "Not Specified", "Total"],
    ...(data.byCause || []).map((r) => [r.cause, r.female || 0, r.male || 0, r.unknown || 0, r.total || 0]),
    [],
    ["BY COLLEGE & COMPLIANCE"],
    ["College", "Approved PWD", "Female", "Male", "N/S", "Forms Encoded", "With Docs"],
    ...(data.byCollege || []).map((r) => [
      r.college,
      r.total || 0,
      r.female || 0,
      r.male || 0,
      r.unknown || 0,
      r.formsEncoded || 0,
      r.withDocuments || 0,
    ]),
    [],
    ["SERVICES / PROGRAMS NEEDED (ANONYMIZED TALLY)"],
    ["Service / Program Needed", "Mentions"],
    ...(data.servicesNeeded || []).map((r) => [r.label, r.count]),
    [],
    ["SERVICES / PROGRAMS ALREADY RECEIVED (ANONYMIZED TALLY)"],
    ["Service / Program Received", "Mentions"],
    ...(data.servicesReceived || []).map((r) => [r.label, r.count]),
    [],
    ["CHALLENGES ENCOUNTERED (ANONYMIZED)"],
    ["Reported Challenge", "Count"],
    ...(data.challenges || []).map((r) => [r.text, r.count]),
    [],
    ["COPING STRATEGIES (ANONYMIZED)"],
    ["Reported Strategy", "Count"],
    ...(data.copingStrategies || []).map((r) => [r.text, r.count]),
  ];

  const colSuffix = data.college ? `_${safeSlug(data.college)}` : "";
  triggerCsvDownload(rows, `VPAA_PWD_Needs_Summary_AY_${safeSlug(year)}${colSuffix}.csv`);
}

export function downloadPwdNeedsReportPdf(data) {
  if (!data) return;
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const M = 36;
  const year = data.school_year || "All Academic Years";
  const scope = data.college || "All Colleges";
  const generated = new Date().toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" });
  const c = data.compliance || {};

  addPdfHeader(
    doc,
    "VPAA PWD Profile, Compliance & Needs Summary",
    `AY ${year}   |   Scope: ${scope}   |   Generated: ${generated}`,
  );

  let y = 86;
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [["Approved PWD", "Forms Encoded", "Forms Pending", "With PWD Docs", "Walk-ins", "Student Submitted"]],
    body: [[
      String(c.approvedPwd || 0),
      `${c.formsEncoded || 0} (${c.formEncodingRate || 0}%)`,
      String(c.formsPending || 0),
      `${c.withDocuments || 0} (${c.documentRate || 0}%)`,
      String(c.walkIns || 0),
      String(c.studentSubmitted || 0),
    ]],
    styles: { fontSize: 9, cellPadding: 5.5, halign: "center", fontStyle: "bold", textColor: [15, 23, 42] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255, fontSize: 8 },
  });

  y = doc.lastAutoTable.finalY + 16;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text("1. PWD Students by Type of Disability (Sex-Disaggregated)", M, y);
  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    head: [["Type of Disability", "Female", "Male", "Not Specified", "Total"]],
    body: (data.byDisabilityType || []).length
      ? data.byDisabilityType.map((r) => [r.type, String(r.female || 0), String(r.male || 0), String(r.unknown || 0), String(r.total || 0)])
      : [["No approved PWD declarations recorded.", "0", "0", "0", "0"]],
    styles: { fontSize: 8.4, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255 },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right", fontStyle: "bold" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  y = doc.lastAutoTable.finalY + 16;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text("2. Cause of Disability & College Compliance", M, y);
  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    head: [["Cause of Disability", "Female", "Male", "N/S", "Total"]],
    body: (data.byCause || []).length
      ? data.byCause.map((r) => [r.cause, String(r.female || 0), String(r.male || 0), String(r.unknown || 0), String(r.total || 0)])
      : [["No encoded cause data yet.", "0", "0", "0", "0"]],
    styles: { fontSize: 8.3, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255 },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right", fontStyle: "bold" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  y = doc.lastAutoTable.finalY + 14;
  if (y > 680) {
    doc.addPage();
    y = 44;
  }
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [["College", "PWD Total", "F", "M", "Forms Encoded", "With Docs"]],
    body: (data.byCollege || []).length
      ? data.byCollege.map((r) => [
          r.college,
          String(r.total || 0),
          String(r.female || 0),
          String(r.male || 0),
          String(r.formsEncoded || 0),
          String(r.withDocuments || 0),
        ])
      : [["No college PWD data.", "0", "0", "0", "0", "0"]],
    styles: { fontSize: 8.2, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255 },
    columnStyles: { 1: { halign: "right", fontStyle: "bold" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Services Needed & Received
  y = doc.lastAutoTable.finalY + 16;
  if (y > 680) {
    doc.addPage();
    y = 44;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text("3. Services Needed vs. Services Received (GPB & SAS Planning)", M, y);
  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    head: [["Services / Programs Needed", "Mentions"]],
    body: (data.servicesNeeded || []).length
      ? data.servicesNeeded.map((r) => [r.label, String(r.count)])
      : [["No services needed encoded in PWD forms yet.", "0"]],
    styles: { fontSize: 8.3, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [142, 59, 158], textColor: 255 },
    columnStyles: { 1: { halign: "right", cellWidth: 70, fontStyle: "bold" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  y = doc.lastAutoTable.finalY + 10;
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [["Services / Programs Already Received", "Mentions"]],
    body: (data.servicesReceived || []).length
      ? data.servicesReceived.map((r) => [r.label, String(r.count)])
      : [["No services received encoded in PWD forms yet.", "0"]],
    styles: { fontSize: 8.3, cellPadding: 4.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [100, 116, 139], textColor: 255 },
    columnStyles: { 1: { halign: "right", cellWidth: 70, fontStyle: "bold" } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Anonymized Challenges & Coping
  if ((data.challenges || []).length > 0 || (data.copingStrategies || []).length > 0) {
    y = doc.lastAutoTable.finalY + 16;
    if (y > 680) {
      doc.addPage();
      y = 44;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text("4. Reported Challenges & Coping Strategies (Anonymized)", M, y);
    autoTable(doc, {
      startY: y + 6,
      margin: { left: M, right: M },
      head: [["Category", "Anonymized Response", "Count"]],
      body: [
        ...(data.challenges || []).map((r) => ["Challenge", r.text, String(r.count)]),
        ...(data.copingStrategies || []).map((r) => ["Coping Strategy", r.text, String(r.count)]),
      ],
      styles: { fontSize: 8.2, cellPadding: 4.5, textColor: [30, 41, 59] },
      headStyles: { fillColor: [142, 59, 158], textColor: 255 },
      columnStyles: { 0: { cellWidth: 95, fontStyle: "bold" }, 2: { halign: "right", cellWidth: 45 } },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
  }

  addPdfFooters(
    doc,
    "Privacy notice: Anonymized aggregate PWD summary for GPB & SAS accommodation planning. No names or student IDs included.",
  );
  const colSuffix = data.college ? `_${safeSlug(data.college)}` : "";
  doc.save(`VPAA_PWD_Needs_Summary_AY_${safeSlug(year)}${colSuffix}.pdf`);
}
