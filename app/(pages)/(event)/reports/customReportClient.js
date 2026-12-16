/* Browser side of the Custom Report Builder: rows from the sample dataset
   (the "Sample" switch for Student Enrollment and Employees) and the PDF.
   Live rows come from /api/reports/custom in the same shape: objects keyed
   by the field keys in data/lib/customReports.js. */
import { ageFromBirthday } from "../gender-statistics/components/ageGroups.js";
import {
  loadLogo,
  resolveAutoTable,
} from "../gender-statistics/components/quickReports.js";
import { sampleReportRecords } from "./sampleGenderProfiles.js";
import {
  countFieldValues,
  matchesValueFilters,
} from "@/data/lib/customReports";

const yesNo = (value) => (value ? "Yes" : "No");
const isoDay = (value) => {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};

/* Sample records hold every field already; only the names differ. */
const SAMPLE_GETTERS = {
  name: (r) => r.fullName,
  studentId: (r) => r.studentId,
  employeeId: (r) => r.employeeId,
  sex: (r) => r.sex,
  age: (r) => ageFromBirthday(r.birthday),
  campus: (r) => r.campus,
  college: (r) => r.college,
  office: (r) => r.office,
  program: (r) => r.course,
  yearLevel: (r) => r.yearLevel,
  personnelType: (r) => r.personnelType,
  appointmentStatus: (r) => r.appointmentStatus,
  scholar: (r) => yesNo(r.scholar),
  pwd: (r) => yesNo(r.pwd),
  indigenous: (r) => yesNo(r.indigenous),
  civilStatus: (r) => r.civilStatus,
  religion: (r) => r.religion,
  genderIdentity: (r) => r.genderIdentity,
  income: (r) => r.income,
  birthday: (r) => isoDay(r.birthday),
  email: (r) => r.email,
};

/**
 * Sample rows for Student Enrollment or Employees, the same shape as the
 * live API's rows. A scoped (Dean) page passes its college as `college`.
 * `valueFilters` ({ civilStatus: ["Single"] }) keeps matching records only,
 * as the API does.
 */
export function sampleCustomRows(dataset, fields, filters = {}, valueFilters = {}) {
  const source = dataset === "employees" ? "employees" : "students";
  const college =
    filters.college || (source === "employees" ? filters.office : "") || "";
  let records = sampleReportRecords(source, {
    schoolYear: filters.schoolYear || "",
    semester: source === "students" ? filters.semester || "" : "",
    college,
  });
  if (filters.sex) {
    records = records.filter(
      (r) => String(r.sex || "").toLowerCase() === filters.sex.toLowerCase(),
    );
  }
  if (source === "employees" && filters.employmentStatus) {
    const faculty = filters.employmentStatus === "Faculty";
    records = records.filter((r) => (r.personnelType === "Faculty") === faculty);
  }
  const keys = [...new Set([...fields, ...Object.keys(valueFilters)])];
  return records
    .map((r) =>
      Object.fromEntries(
        keys.map((key) => {
          const value = SAMPLE_GETTERS[key]?.(r);
          return [key, value ?? ""];
        }),
      ),
    )
    .filter((row) => matchesValueFilters(dataset, row, valueFilters))
    .map((row) => Object.fromEntries(fields.map((key) => [key, row[key]])));
}

/** The choices for one field's value filter in the sample dataset. */
export function sampleFieldValues(dataset, field, filters = {}, valueFilters = {}) {
  const others = { ...valueFilters };
  delete others[field];
  return countFieldValues(dataset, field, sampleCustomRows(dataset, [field], filters, others));
}

/**
 * Downloads the built table as a PDF with the university header.
 * @param {{ title: string, scope: string[], table: object, sample: boolean,
 *   filename: string }} opts
 */
export async function downloadCustomReportPdf({ title, scope, table, sample, filename }) {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const autoTable = resolveAutoTable(autoTableModule);
  if (!autoTable) throw new Error("Could not load the PDF table renderer.");

  const doc = new jsPDF({
    orientation: table.head.length > 5 ? "landscape" : "portrait",
  });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;

  let titleX = margin;
  const logo = await loadLogo();
  if (logo) {
    try {
      doc.addImage(logo, "PNG", margin, 7, 16, 16);
      titleX = margin + 20;
    } catch {
      /* The logo is decorative. */
    }
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("MARINDUQUE STATE UNIVERSITY", titleX, 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Gender and Development Unit", titleX, 19);

  let y = 30;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(title, margin, y);
  y += 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const generated = new Intl.DateTimeFormat("en-PH", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Asia/Manila",
  }).format(new Date());
  const lines = [
    `Generated: ${generated}`,
    sample
      ? "Data source: Sample dataset (synthetic records - demonstration data)"
      : "Data source: GEMS live records",
    ...scope,
  ];
  lines.forEach((line) => {
    const wrapped = doc.splitTextToSize(line, pageW - margin * 2);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4.2;
  });
  if (sample) {
    doc.setTextColor(180, 83, 9);
    doc.text("Demonstration output - not official GAD statistics.", margin, y);
    doc.setTextColor(0);
    y += 4.2;
  }
  y += 2;

  if (!table.body.length) {
    doc.text("No records match the selected filters.", margin, y);
  } else {
    const columnStyles = {};
    table.rightAligned.forEach((i) => {
      columnStyles[i] = { halign: "right" };
    });
    const lastRow = table.body.length - 1;
    autoTable(doc, {
      startY: y,
      head: [table.head],
      body: table.body,
      showHead: "everyPage",
      margin: { left: margin, right: margin, top: 16, bottom: 16 },
      styles: { fontSize: 8, cellPadding: 1.5, overflow: "linebreak" },
      headStyles: { fillColor: [109, 40, 217], textColor: 255, fontStyle: "bold" },
      columnStyles,
      didParseCell: (hook) => {
        if (hook.section === "body" && table.totalRow && hook.row.index === lastRow) {
          hook.cell.styles.fontStyle = "bold";
          hook.cell.styles.fillColor = [243, 244, 246];
        }
      },
    });
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Page ${page} of ${pages}`, pageW - margin, pageH - 8, {
      align: "right",
    });
  }
  doc.setTextColor(0);
  doc.save(filename);
}
