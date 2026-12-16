"use client";

import { useEffect, useState } from "react";

/* Shared by the VPAA Dashboard and Student Status Records pages: the status
   vocabulary (same values the /api/vpaa routes accept), term helpers and a
   small fetch wrapper that surfaces the server's own error text. */

export const YES_NO = ["Yes", "No"];
export const SCHOLARSHIPS = ["CHED", "TES", "LGU", "Private", "Others"];
export const ENROLLMENT_STATUSES = ["Regular", "Irregular"];

/* The list filter (`status` query param). */
export const STATUS_FILTERS = [
  { value: "", label: "Any status" },
  { value: "scholar", label: "Scholar" },
  { value: "working", label: "Working student" },
  { value: "firstgen", label: "First-generation" },
  { value: "irregular", label: "Irregular" },
  { value: "none", label: "No status recorded" },
];

/* What an import file tags (`status` in POST /api/vpaa/import). */
export const IMPORT_STATUSES = [
  { value: "scholar", label: "Scholar" },
  { value: "working", label: "Working student" },
  { value: "firstgen", label: "First-generation" },
  { value: "irregular", label: "Irregular" },
];

/* Fields the bulk tag can set (never the sensitive ones). */
export const BULK_FIELDS = [
  { key: "isScholar", label: "Scholar", options: YES_NO },
  { key: "isWorkingStudent", label: "Working student", options: YES_NO },
  { key: "enrollment_status", label: "Enrollment status", options: ENROLLMENT_STATUSES },
  { key: "isFirstGen", label: "First-generation college student", options: YES_NO },
];

export function termKey(t) {
  return t ? `${t.school_year}|${t.semester}` : "";
}

export function parseTermKey(key) {
  const [school_year = "", semester = ""] = String(key || "").split("|");
  return { school_year, semester };
}

export function termLabel(t) {
  if (!t) return "";
  const sem = t.semester === "Summer" ? "Summer" : `${t.semester} semester`;
  return `AY ${t.school_year} · ${sem}`;
}

export async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: "include",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error(
      data?.message || data?.error || `Request failed (${res.status}).`,
    );
  }
  return data;
}

/* Terms for the pickers; `active` is preselected. */
export function useVpaaTerms() {
  const [state, setState] = useState({
    terms: [],
    active: null,
    loading: true,
    error: "",
  });
  useEffect(() => {
    let cancelled = false;
    fetchJson("/api/vpaa/terms")
      .then((data) => {
        if (cancelled) return;
        setState({
          terms: data?.terms || [],
          active: data?.active || data?.terms?.[0] || null,
          loading: false,
          error: "",
        });
      })
      .catch((err) => {
        if (!cancelled)
          setState((s) => ({ ...s, loading: false, error: err.message }));
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}

/* Status chips for one row: label + tone. */
export function statusChips(row) {
  const chips = [];
  if (row.isScholar === "Yes") {
    chips.push({
      key: "sch",
      label: row.scholarship_name ? `Scholar · ${row.scholarship_name}` : "Scholar",
      className: "bg-secondary-50 text-secondary-700",
    });
  }
  if (row.isWorkingStudent === "Yes") {
    chips.push({ key: "work", label: "Working student", className: "bg-warning-subtle text-warning" });
  }
  if (row.isFirstGen === "Yes") {
    chips.push({ key: "fg", label: "First-gen", className: "bg-success-subtle text-success" });
  }
  if (row.enrollment_status === "Irregular") {
    chips.push({ key: "irr", label: "Irregular", className: "bg-muted text-fg-3" });
  }
  const noTermStatus =
    !row.isScholar && !row.isWorkingStudent && !row.enrollment_status;
  if (noTermStatus) {
    chips.push({ key: "none", label: "No status recorded", className: "bg-danger-subtle text-danger" });
  }
  return chips;
}

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  /* Formula injection: a cell starting with = + - @ runs in Excel. */
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function downloadCsv(filename, header, rows) {
  const lines = [header, ...rows].map((r) => r.map(csvCell).join(","));
  const blob = new Blob([`﻿${lines.join("\r\n")}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
