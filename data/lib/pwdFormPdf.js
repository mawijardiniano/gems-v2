"use client";

import { jsPDF } from "jspdf";
import { sanitizePwdForm } from "@/data/lib/pwdForm";

/* Client-side PDF generators for the PWD-only forms:
   1. PWD Consent Form (Tagalog, MSC letterhead, right-aligned signature lines)
   2. Person With Disability Form (structured A4 form, fills any encoded data)
   3. PWD Functional Assessment Form (DOH-style A4 assessment sheet) */

function drawCheckbox(doc, x, y, label, checked = false, fontSize = 9.2) {
  const size = 6.2;
  doc.setLineWidth(0.65);
  doc.setDrawColor(0, 0, 0);
  doc.rect(x, y - size + 0.8, size, size, "S");
  if (checked) {
    doc.setLineWidth(1.1);
    doc.line(x + 1.2, y - size / 2 + 0.8, x + size * 0.42, y - 0.5);
    doc.line(x + size * 0.42, y - 0.5, x + size - 1, y - size + 2);
    doc.setLineWidth(0.65);
  }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(fontSize);
  doc.setTextColor(0, 0, 0);
  const lines = Array.isArray(label) ? label : [label];
  lines.forEach((line, idx) => {
    doc.text(line, x + size + 8, y + idx * 11.5);
  });
}

function drawOption(doc, x, y, label, checked = false, fontSize = 8.8) {
  const r = 3.2;
  doc.setLineWidth(0.75);
  doc.setDrawColor(0, 0, 0);
  doc.circle(x + r, y - 2.8, r, "S");
  if (checked) {
    doc.setFillColor(0, 0, 0);
    doc.circle(x + r, y - 2.8, 1.8, "F");
  }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(fontSize);
  doc.setTextColor(0, 0, 0);
  doc.text(label, x + r * 2 + 4, y);
}

function fitText(doc, value, maxWidth, fontSize = 8.5) {
  const text = String(value || "").trim();
  if (!text) return "";
  doc.setFontSize(fontSize);
  const lines = doc.splitTextToSize(text, maxWidth);
  return lines[0] || "";
}

function formatDobDisplay(value) {
  const s = String(value || "").trim();
  if (!s) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[2]}/${m[3]}/${m[1]}` : s;
}

/**
 * Generates and downloads the 1-page Tagalog PWD Consent Form PDF.
 * Optional `prefill` ({ date, name, age, address, yearLevel, course }) prints
 * cleanly above the underlines when provided, or leaves crisp blank lines.
 */
export function downloadPwdConsentPdf(prefill = {}, filename = "PWD_Consent_Form.pdf") {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M1 = 54;

  // Letterhead
  doc.setTextColor(0, 0, 0);
  doc.setFont("times", "normal");
  doc.setFontSize(11);
  doc.text("Republic of the Philippines", W / 2, 56, { align: "center" });

  doc.setTextColor(20, 83, 45);
  doc.setFont("times", "bold");
  doc.setFontSize(17);
  doc.text("MARINDUQUE STATE COLLEGE", W / 2, 76, { align: "center" });

  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("Main Campus: Boac / Branches: Santa Cruz • Torrijos • Gasan", W / 2, 91, {
    align: "center",
  });
  doc.text("Panfilo P. Manguera Sr. Rd., Tanza, Boac, Marinduque 4900", W / 2, 103, {
    align: "center",
  });
  doc.text("SED Tel. No.: (042) 754-0218    IASS Email Address: msc.sas.edu@gmail.com", W / 2, 115, {
    align: "center",
  });
  doc.text("Website: www.marinduquestatecollege.edu.ph", W / 2, 127, { align: "center" });

  doc.setDrawColor(20, 83, 45);
  doc.setLineWidth(1.5);
  doc.line(M1, 140, W - M1, 140);
  doc.setLineWidth(0.5);
  doc.line(M1, 143, W - M1, 143);

  // Date (right-aligned)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.75);
  doc.setFont("times", "normal");
  doc.setFontSize(12);
  const petsaLabelX = W - M1 - 155;
  doc.text("Petsa:", petsaLabelX, 198);
  doc.line(petsaLabelX + 36, 200, W - M1, 200);
  if (prefill?.date) {
    doc.setFont("times", "normal");
    doc.setFontSize(11);
    doc.text(fitText(doc, prefill.date, 115, 11), petsaLabelX + 40, 196);
  }

  // Consent paragraph
  const pX = M1;
  const pRight = W - M1;
  let cy = 264;
  const lineGap = 32;
  const indent = 36;

  doc.setFont("times", "normal");
  doc.setFontSize(12.5);

  doc.text("Ako si", pX + indent, cy);
  doc.line(pX + indent + 39, cy + 2, pX + indent + 215, cy + 2);
  if (prefill?.name) {
    doc.setFontSize(11.5);
    doc.text(fitText(doc, prefill.name, 170, 11.5), pX + indent + 43, cy - 1);
    doc.setFontSize(12.5);
  }
  doc.text(",", pX + indent + 217, cy);
  doc.line(pX + indent + 225, cy + 2, pX + indent + 265, cy + 2);
  if (prefill?.age) {
    doc.setFontSize(11.5);
    doc.text(String(prefill.age), pX + indent + 245, cy - 1, { align: "center" });
    doc.setFontSize(12.5);
  }
  doc.text("taong gulang na nakatira sa", pX + indent + 271, cy);

  cy += lineGap;
  doc.line(pX, cy + 2, pRight - 46, cy + 2);
  if (prefill?.address) {
    doc.setFontSize(11);
    doc.text(fitText(doc, prefill.address, pRight - 46 - pX - 6, 11), pX + 4, cy - 1);
    doc.setFontSize(12.5);
  }
  doc.text(". Ako ay", pRight - 44, cy);

  cy += lineGap;
  doc.text(
    "sumasang-ayon na lumahok at makapanayam para sa isinasagawang gawain para sa mga",
    pX,
    cy,
  );

  cy += lineGap;
  doc.text("myembro ng PWD. Ako ay nasa", pX, cy);
  doc.line(pX + 168, cy + 2, pX + 345, cy + 2);
  if (prefill?.yearLevel) {
    doc.setFontSize(11.5);
    doc.text(fitText(doc, prefill.yearLevel, 170, 11.5), pX + 174, cy - 1);
    doc.setFontSize(12.5);
  }
  doc.text("taon sa kolehiyo na nag-", pX + 351, cy);

  cy += lineGap;
  doc.text("aaral ng kursong", pX, cy);
  doc.line(pX + 90, cy + 2, pRight - 6, cy + 2);
  if (prefill?.course) {
    doc.setFontSize(11.5);
    doc.text(fitText(doc, prefill.course, pRight - 6 - (pX + 90) - 6, 11.5), pX + 94, cy - 1);
    doc.setFontSize(12.5);
  }
  doc.text(".", pRight - 4, cy);

  // Signature block (right-aligned)
  const sigY = 530;
  const sigRight = W - M1;
  const sigWidth = 210;
  const sigCenterX = sigRight - sigWidth / 2;

  doc.setLineWidth(0.8);
  doc.line(sigRight - sigWidth, sigY, sigRight, sigY);
  doc.setFont("times", "normal");
  doc.setFontSize(11.5);
  doc.text("Lagda ng kalahok", sigCenterX, sigY + 18, { align: "center" });

  const sigDateY = sigY + 78;
  const dateLineW = 150;
  doc.line(sigCenterX - dateLineW / 2, sigDateY, sigCenterX + dateLineW / 2, sigDateY);
  doc.text("Petsa", sigCenterX, sigDateY + 18, { align: "center" });

  doc.save(filename);
}

/**
 * Generates and downloads the 1-page Person With Disability Form PDF.
 * When `formData` has VPAA-encoded answers, values are rendered inside the
 * corresponding cells and selected circles are filled.
 */
export function downloadPwdRegistrationPdf(formData = {}, filename = "PWD_Registration_Form.pdf") {
  const f = sanitizePwdForm(formData);
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 32;
  const X0 = M;
  const FW = W - M * 2;
  const X1 = X0 + FW;
  let y = 30;

  doc.setDrawColor(0, 0, 0);
  doc.setTextColor(0, 0, 0);

  // Top Banner: Title + 1x1 Picture Box
  const headerH = 82;
  const picW = 86;
  doc.setLineWidth(1.1);
  doc.rect(X0, y, FW, headerH);
  doc.line(X1 - picW, y, X1 - picW, y + headerH);

  doc.setLineWidth(0.6);
  doc.rect(X1 - picW + 5, y + 5, picW - 10, headerH - 10);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(9.5);
  doc.text(["Place", "1x1", "picture", "here"], X1 - picW / 2, y + 26, {
    align: "center",
    lineHeightFactor: 1.35,
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("PERSON WITH DISABILITY FORM", X0 + (FW - picW) / 2, y + 47, {
    align: "center",
  });
  y += headerH;

  // Row 1: 1. PWD Number | 2. Date
  const r1H = 26;
  const r1Split = X0 + FW * 0.56;
  doc.setLineWidth(0.9);
  doc.rect(X0, y, FW, r1H);
  doc.line(r1Split, y, r1Split, y + r1H);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("1. PWD Number:", X0 + 6, y + 16);
  doc.text("2. Date:", r1Split + 6, y + 16);
  doc.setFont("helvetica", "normal");
  if (f.pwd_number) {
    doc.text(fitText(doc, f.pwd_number, r1Split - (X0 + 88), 9.5), X0 + 84, y + 16);
  }
  if (f.form_date) {
    doc.text(fitText(doc, formatDobDisplay(f.form_date), X1 - (r1Split + 48), 9.5), r1Split + 46, y + 16);
  }
  y += r1H;

  // Row 2: 3. LAST NAME | FIRST NAME | MIDDLE NAME
  const r2H = 38;
  const c3a = X0 + FW * 0.35;
  const c3b = X0 + FW * 0.69;
  doc.rect(X0, y, FW, r2H);
  doc.line(c3a, y, c3a, y + r2H);
  doc.line(c3b, y, c3b, y + r2H);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("3. LAST NAME:", X0 + 6, y + 13);
  doc.text("FIRST NAME:", c3a + 6, y + 13);
  doc.text("MIDDLE NAME:", c3b + 6, y + 13);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  if (f.last_name) doc.text(fitText(doc, f.last_name, c3a - X0 - 12, 9.5), X0 + 8, y + 30);
  if (f.first_name) doc.text(fitText(doc, f.first_name, c3b - c3a - 12, 9.5), c3a + 8, y + 30);
  if (f.middle_name) doc.text(fitText(doc, f.middle_name, X1 - c3b - 12, 9.5), c3b + 8, y + 30);
  y += r2H;

  // Row 3: 4. TYPE OF DISABILITY
  const r3H = 62;
  doc.rect(X0, y, FW, r3H);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("4. TYPE OF DISABILITY:", X0 + 6, y + 15);

  const hasType = (t) => f.disability_types.includes(t);
  const colD1 = X0 + 10;
  const colD2 = X0 + 172;
  const colD3 = X0 + 324;
  drawOption(doc, colD2, y + 15, "Psychosocial Disability", hasType("Psychosocial Disability"));
  drawOption(doc, colD3, y + 15, "Learning Disability", hasType("Learning Disability"));
  drawOption(doc, colD1, y + 34, "Mental / Intellectual", hasType("Mental / Intellectual"));
  drawOption(doc, colD2, y + 34, "Visual Disability", hasType("Visual Disability"));
  drawOption(
    doc,
    colD3,
    y + 34,
    "Orthopedic (Musculoskeletal) Disability",
    hasType("Orthopedic (Musculoskeletal) Disability"),
  );
  drawOption(doc, colD1, y + 53, "Hearing Disability", hasType("Hearing Disability"));
  drawOption(doc, colD2, y + 53, "Speech Impairment", hasType("Speech Impairment"));
  y += r3H;

  // Row 4: 5. Cause Of Disability
  const r4H = 26;
  doc.rect(X0, y, FW, r4H);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("5. Cause Of Disability:", X0 + 6, y + 16);
  drawOption(doc, X0 + 132, y + 16, "Congenital / Inborn", f.cause_of_disability === "Congenital / Inborn");
  drawOption(doc, X0 + 278, y + 16, "Illness", f.cause_of_disability === "Illness");
  drawOption(doc, X0 + 382, y + 16, "Injury", f.cause_of_disability === "Injury");
  y += r4H;

  // Row 5: 6. ADDRESS
  const r5HeadH = 20;
  const r5BodyH = 38;
  doc.rect(X0, y, FW, r5HeadH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("6. ADDRESS:", X0 + 6, y + 13);
  y += r5HeadH;

  const addrCols = [
    { label: "House No. and Street", key: "house_street", pct: 0.24 },
    { label: "Barangay", key: "barangay", pct: 0.2 },
    { label: "Municipality", key: "municipality", pct: 0.2 },
    { label: "Province", key: "province", pct: 0.19 },
    { label: "Region", key: "region", pct: 0.17 },
  ];
  doc.rect(X0, y, FW, r5BodyH);
  let ax = X0;
  addrCols.forEach((col, i) => {
    const cw = FW * col.pct;
    if (i > 0) doc.line(ax, y, ax, y + r5BodyH);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.text(col.label, ax + 5, y + 12);
    const val = f.address[col.key];
    if (val) {
      doc.setFontSize(8.8);
      doc.text(fitText(doc, val, cw - 10, 8.8), ax + 5, y + 29);
    }
    ax += cw;
  });
  y += r5BodyH;

  // Row 6: 7. CONTACT DETAILS
  const r6HeadH = 20;
  const r6BodyH = 34;
  doc.rect(X0, y, FW, r6HeadH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("7. CONTACT DETAILS:", X0 + 6, y + 13);
  y += r6HeadH;

  const c7a = X0 + FW * 0.31;
  const c7b = X0 + FW * 0.62;
  doc.rect(X0, y, FW, r6BodyH);
  doc.line(c7a, y, c7a, y + r6BodyH);
  doc.line(c7b, y, c7b, y + r6BodyH);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.text("7a. Telephone No.", X0 + 6, y + 12);
  doc.text("7b. Mobile No.", c7a + 6, y + 12);
  doc.text("7c. Email Address", c7b + 6, y + 12);
  doc.setFontSize(9);
  if (f.telephone_no) doc.text(fitText(doc, f.telephone_no, c7a - X0 - 12, 9), X0 + 6, y + 27);
  if (f.mobile_no) doc.text(fitText(doc, f.mobile_no, c7b - c7a - 12, 9), c7a + 6, y + 27);
  if (f.email) doc.text(fitText(doc, f.email, X1 - c7b - 12, 8.8), c7b + 6, y + 27);
  y += r6BodyH;

  // Row 7: 8. Date of Birth | Sex | CIVIL STATUS
  const r7H = 62;
  const c8a = X0 + FW * 0.31;
  const c8b = X0 + FW * 0.56;
  doc.rect(X0, y, FW, r7H);
  doc.line(c8a, y, c8a, y + r7H);
  doc.line(c8b, y, c8b, y + r7H);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.text("8. Date of Birth:", X0 + 6, y + 14);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(8.3);
  doc.text("(mm/dd/yyyy)", X0 + 79, y + 14);
  if (f.date_of_birth) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text(formatDobDisplay(f.date_of_birth), X0 + 8, y + 38);
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.text("Sex:", c8a + 6, y + 14);
  drawOption(doc, c8a + 8, y + 36, "Male", f.sex === "Male");
  drawOption(doc, c8a + 66, y + 36, "Female", f.sex === "Female");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.text("CIVIL STATUS:", c8b + 6, y + 14);
  drawOption(doc, c8b + 74, y + 14, "Single", f.civil_status === "Single", 8.5);
  drawOption(doc, c8b + 140, y + 14, "Married", f.civil_status === "Married", 8.5);
  drawOption(doc, c8b + 8, y + 33, "Widow/er", f.civil_status === "Widow/er", 8.5);
  drawOption(doc, c8b + 98, y + 33, "Separated", f.civil_status === "Separated", 8.5);
  drawOption(
    doc,
    c8b + 8,
    y + 52,
    "Co-habitation (Live-in)",
    f.civil_status === "Co-habitation (Live-in)",
    8.5,
  );
  y += r7H;

  // Row 8: 9. EDUCATIONAL ATTAINMENT
  const r8H = 54;
  doc.rect(X0, y, FW, r8H);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("9. EDUCATIONAL ATTAINMENT:", X0 + 6, y + 14);

  const edu = f.educational_attainment;
  drawOption(doc, X0 + 8, y + 31, "Elementary Undergraduate", edu === "Elementary Undergraduate", 8.3);
  drawOption(doc, X0 + 138, y + 31, "Elementary Graduate", edu === "Elementary Graduate", 8.3);
  drawOption(doc, X0 + 252, y + 31, "High School Undergraduate", edu === "High School Undergraduate", 8.3);
  drawOption(doc, X0 + 392, y + 31, "High School Graduate", edu === "High School Graduate", 8.3);

  drawOption(doc, X0 + 8, y + 47, "College Undergraduate", edu === "College Undergraduate", 8.3);
  drawOption(doc, X0 + 138, y + 47, "College Graduate", edu === "College Graduate", 8.3);
  drawOption(doc, X0 + 252, y + 47, "Post Graduate", edu === "Post Graduate", 8.3);
  drawOption(doc, X0 + 344, y + 47, "Vocational", edu === "Vocational", 8.3);
  drawOption(doc, X0 + 422, y + 47, "None", edu === "None", 8.3);
  y += r8H;

  // Row 9: 10. FAMILY BACKGROUND
  const famCols = [
    { label: "10. FAMILY BACKGROUND:", pct: 0.24, bold: true },
    { label: "Last Name", key: "last_name", pct: 0.19 },
    { label: "First Name", key: "first_name", pct: 0.19 },
    { label: "Middle Name", key: "middle_name", pct: 0.18 },
    { label: "Occupation / Income", key: "occupation_income", pct: 0.2 },
  ];
  const famHeadH = 26;
  const famRowH = 30;
  const famRows = [
    { label: "Father's Name:", data: f.family.father },
    { label: "Mother's Name:", data: f.family.mother },
    { label: "Guardian's Name:", data: f.family.guardian },
  ];
  const totalFamH = famHeadH + famRowH * famRows.length;

  doc.rect(X0, y, FW, totalFamH);
  doc.line(X0, y + famHeadH, X1, y + famHeadH);
  for (let i = 1; i < famRows.length; i++) {
    doc.line(X0, y + famHeadH + famRowH * i, X1, y + famHeadH + famRowH * i);
  }
  const famColStarts = [];
  let fx = X0;
  famCols.forEach((col, i) => {
    const cw = FW * col.pct;
    famColStarts.push({ x: fx, w: cw, key: col.key });
    if (i > 0) doc.line(fx, y, fx, y + totalFamH);
    doc.setFont("helvetica", col.bold ? "bold" : "normal");
    doc.setFontSize(col.bold ? 8.3 : 8.8);
    if (col.bold) {
      doc.text(col.label, fx + 5, y + 16);
    } else {
      doc.text(col.label, fx + cw / 2, y + 16, { align: "center" });
    }
    fx += cw;
  });
  famRows.forEach((row, idx) => {
    const ry = y + famHeadH + idx * famRowH + 18;
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.text(row.label, X0 + 6, ry);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    famColStarts.slice(1).forEach((col) => {
      const val = row.data[col.key];
      if (val) doc.text(fitText(doc, val, col.w - 10, 8.5), col.x + 5, ry);
    });
  });
  y += totalFamH;

  // Row 10: Services received | Services needed
  const r10H = 72;
  const halfX = X0 + FW * 0.5;
  doc.rect(X0, y, FW, r10H);
  doc.line(halfX, y, halfX, y + r10H);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Services or programs received:", X0 + 6, y + 14);
  doc.text("Services or programs needed:", halfX + 6, y + 14);
  doc.setFontSize(8.5);
  if (f.services_received) {
    const lines = doc.splitTextToSize(f.services_received, FW * 0.5 - 12).slice(0, 4);
    doc.text(lines, X0 + 6, y + 28, { lineHeightFactor: 1.3 });
  }
  if (f.services_needed) {
    const lines = doc.splitTextToSize(f.services_needed, FW * 0.5 - 12).slice(0, 4);
    doc.text(lines, halfX + 6, y + 28, { lineHeightFactor: 1.3 });
  }
  y += r10H;

  // Row 11: Challenges encountered
  const r11H = 66;
  doc.rect(X0, y, FW, r11H);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Challenges encountered as member of this sector:", X0 + 6, y + 14);
  if (f.challenges) {
    doc.setFontSize(8.5);
    const lines = doc.splitTextToSize(f.challenges, FW - 12).slice(0, 4);
    doc.text(lines, X0 + 6, y + 28, { lineHeightFactor: 1.3 });
  }
  y += r11H;

  // Row 12: Coping Strategies
  const r12H = 66;
  doc.rect(X0, y, FW, r12H);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Coping Strategies for the Challenges encountered:", X0 + 6, y + 14);
  if (f.coping_strategies) {
    doc.setFontSize(8.5);
    const lines = doc.splitTextToSize(f.coping_strategies, FW - 12).slice(0, 4);
    doc.text(lines, X0 + 6, y + 28, { lineHeightFactor: 1.3 });
  }

  doc.save(filename);
}

const FUNCTIONAL_ASSESSMENT_LEFT = [
  {
    heading: "Musculoskeletal, Orthopedic, Mobility",
    items: [
      "Weak, paralyzed left leg",
      "Weak, paralyzed right leg",
      "Weak, paralyzed both legs",
      "Underdeveloped left leg",
      "Underdeveloped right leg",
      "Underdeveloped both legs",
      "Missing left leg",
      "Missing right leg",
      "Missing both legs",
      "Missing left foot",
      "Missing right foot",
      "Missing both foot",
      "Weak, paralyzed left arm",
      "Weak, paralyzed right arm",
      "Weak, paralyzed both arms",
      "Underdeveloped left arm",
      "Underdeveloped right arm",
      "Underdeveloped both arms",
      "Missing left arm",
      "Missing right arm",
      "Missing both arms",
      "Missing left hand",
      "Missing right hand",
      "Missing both hands",
      "Polio",
    ],
  },
  {
    heading: "Motor Disability",
    items: [
      "Cerebral palsy",
      "Stroke",
      "Severe debilitating arthritis",
      "Epilepsy",
    ],
  },
  {
    heading: "Etiology",
    items: [
      "Inborn",
      "Acquired by",
      "Illness",
      "Armed conflict",
      "Accident",
      "Environment",
    ],
  },
];

const FUNCTIONAL_ASSESSMENT_RIGHT = [
  {
    heading: "Visual Impairment",
    items: [
      "Total Visual Impairment, left",
      "Total Visual Impairment, right",
      "Total Visual Impairment, both",
      "Partial Visual Impairment, left",
      "Partial Visual Impairment, right",
      "Partial Visual Impairment, both",
    ],
  },
  {
    heading: "Hearing Impairment",
    items: [
      "Total hearing Impairment",
      ["Partial hearing Impairment", "(Unclear speech)"],
      ["Partial hearing Impairment", "(Irrelevant words)"],
    ],
  },
  {
    heading: "Mental Impairment",
    items: [
      "Mentally Ill",
      "Mentally retarded",
      "Autistic",
    ],
  },
  {
    heading: "Deformities",
    items: [
      "Hunchback",
      "Cleft palate",
    ],
  },
];

/**
 * Builds the 1-page A4 PWD Functional Assessment Form jsPDF instance.
 */
export function buildPwdFunctionalAssessmentDoc() {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const leftX = 46;
  const rightX = 322;
  const boxIndent = 20;

  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);

  // Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Functional Assessment", leftX, 44);

  // Left column sections
  let ly = 68;
  const leftRowGap = 13.3;
  FUNCTIONAL_ASSESSMENT_LEFT.forEach((section, sIdx) => {
    if (sIdx > 0) ly += 4;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text(section.heading, leftX, ly);
    ly += 14;
    section.items.forEach((item) => {
      drawCheckbox(doc, leftX + boxIndent, ly, item, false, 9.1);
      ly += Array.isArray(item) ? item.length * 11.5 + 3 : leftRowGap;
    });
  });

  // Right column sections
  let ry = 68;
  const rightRowGap = 14;
  FUNCTIONAL_ASSESSMENT_RIGHT.forEach((section, sIdx) => {
    if (sIdx > 0) ry += 16;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text(section.heading, rightX, ry);
    ry += 15;
    section.items.forEach((item) => {
      drawCheckbox(doc, rightX + boxIndent, ry, item, false, 9.1);
      ry += Array.isArray(item) ? item.length * 12 + 4 : rightRowGap;
    });
  });

  // Bottom section (left side)
  let by = Math.max(ly, 578) + 14;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text("Duration (years) of condition", leftX, by);
  doc.setLineWidth(0.7);
  doc.line(leftX + 128, by + 2, leftX + 204, by + 2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Interviewer's Signature over Printed Name", leftX, by + 28);
  doc.text("Informant's Signature over Printed Name", leftX, by + 56);
  doc.text("Conforme", leftX, by + 84);

  doc.setFont("helvetica", "italic");
  doc.setFontSize(9.5);
  doc.text("Remarks/Comments", leftX, by + 110);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Date", leftX, by + 136);

  // Bottom section (right side)
  const sigRightX = rightX + 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Health Physician's Signature over Printed Name", sigRightX, by + 22);
  doc.text("PRC License No.", sigRightX, by + 48);
  doc.text("P T R No.", sigRightX, by + 98);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text("Final Diagnosis/ Impression", sigRightX, by + 124);

  // Note block at bottom
  const noteY = by + 162;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.2);
  doc.text("Note", leftX + 10, noteY);

  const noteText =
    "       Any information in this form is voluntarily obtained from the filer and that any changes / alteration in the data encoded by this office is with the consent of the filer. And it is understood that once this form is encoded in the data file of DOH said information will be subject to public exposure for purposes not contrary to law. And that I have no objection if my personal data will be published in whatever form of the electronic media for as long as it will promote my well-being. And I hold DOH free from any legal obligations or damages that may arise as a consequence of the electronic publication brought about by a third party who in any way not connected to DOH.";

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  const noteWidth = W - leftX * 2;
  const noteLines = doc.splitTextToSize(noteText, noteWidth);
  doc.text(noteLines, leftX, noteY + 14, { lineHeightFactor: 1.32 });

  return doc;
}

/**
 * Generates and downloads the 1-page PWD Functional Assessment Form PDF.
 */
export function downloadPwdFunctionalAssessmentPdf(
  filename = "PWD_Functional_Assessment_Form.pdf",
) {
  const doc = buildPwdFunctionalAssessmentDoc();
  doc.save(filename);
}
