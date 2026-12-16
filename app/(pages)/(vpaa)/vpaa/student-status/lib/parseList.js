"use client";

/* Reads an uploaded CSV or .xlsx list in the browser into
   `{ headers, rows }`, rows being arrays of cell text. The VPAA import only
   needs one column (the student ID), so the server gets IDs, never the file. */

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c !== ""));
}

function cellText(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.trim();
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("result" in value) return cellText(value.result);
    if (Array.isArray(value.richText))
      return value.richText.map((r) => r.text || "").join("").trim();
    if ("text" in value) return cellText(value.text);
  }
  return String(value).trim();
}

async function parseXlsx(buffer) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet =
    workbook.worksheets.find((ws) => ws.state !== "hidden") ||
    workbook.worksheets[0];
  if (!sheet) return [];
  const rows = [];
  sheet.eachRow({ includeEmpty: false }, (r) => {
    const values = Array.isArray(r.values) ? r.values.slice(1) : [];
    const cells = values.map(cellText);
    if (cells.some((c) => c !== "")) rows.push(cells);
  });
  return rows;
}

/* `{ headers, rows }` or throws with a readable message. */
export async function readListFile(file) {
  const name = String(file?.name || "").toLowerCase();
  let table;
  if (name.endsWith(".xlsx")) {
    try {
      table = await parseXlsx(await file.arrayBuffer());
    } catch {
      throw new Error(
        "The workbook could not be read. Save it again as .xlsx or .csv and retry.",
      );
    }
  } else if (name.endsWith(".csv")) {
    table = parseCsv((await file.text()).replace(/^﻿/, ""));
  } else {
    throw new Error("Choose a .csv or .xlsx file.");
  }
  if (table.length < 2) throw new Error("The file has no data rows.");
  const width = Math.max(...table.map((r) => r.length));
  const headers = Array.from(
    { length: width },
    (_, i) => table[0][i] || `Column ${i + 1}`,
  );
  return { headers, rows: table.slice(1) };
}

/* Index of the column that looks like the student ID, or -1. */
export function guessIdColumn(headers) {
  const norm = headers.map((h) => String(h).toLowerCase().replace(/[^a-z]/g, ""));
  const exact = ["studentid", "studentno", "studentnumber", "idno", "idnumber"];
  let i = norm.findIndex((h) => exact.includes(h));
  if (i === -1) i = norm.findIndex((h) => h.includes("student") && h.includes("id"));
  if (i === -1) i = norm.findIndex((h) => h.includes("student") && h.includes("no"));
  return i;
}
