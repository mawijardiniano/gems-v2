"use client";

import {
  ANSWER_LABELS,
  CATEGORY_KEYS,
  CATEGORY_LABELS,
  STATUS_LABELS,
} from "@/data/lib/specialCategories";

/* Shared by the Special Categories queue, its modals and the dashboard card:
   short labels, status tones and date formatting. */

/* Short names for chips and table cells. */
export const CATEGORY_SHORT = {
  pwd: "PWD",
  soloParent: "Solo Parent",
  indigent: "Indigent",
  childOfSoloParent: "Child of Solo Parent",
  workingStudent: "Working Student",
};

/* The queue tabs (`status` query param). */
export const QUEUE_TABS = [
  { value: "submitted", label: "For validation" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

export const CATEGORY_OPTIONS = CATEGORY_KEYS.map((key) => ({
  value: key,
  label: CATEGORY_LABELS[key],
}));

const STATUS_TONES = {
  draft: "bg-muted text-fg-3",
  submitted: "bg-warning-subtle text-warning",
  approved: "bg-success-subtle text-success",
  rejected: "bg-danger-subtle text-danger",
};

export function statusBadge(status) {
  return {
    label: STATUS_LABELS[status] || status || "—",
    className: STATUS_TONES[status] || "bg-muted text-fg-3",
  };
}

export function answerLabel(value) {
  return ANSWER_LABELS[value] || "No answer";
}

export function formatDate(value, withTime = false) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

/* Distinct academic years from the term list, newest first. */
export function schoolYearsOf(terms) {
  return [...new Set((terms || []).map((t) => t.school_year).filter(Boolean))]
    .sort()
    .reverse();
}

export const HISTORY_LABELS = {
  submitted: "Submitted for validation",
  updated: "Updated by the student",
  approved: "Approved",
  rejected: "Rejected",
  recorded: "Recorded by the VPAA office",
};

export const fileUrl = (doc) =>
  doc?.url || (doc?.key ? `/api/files/proxy?key=${encodeURIComponent(doc.key)}` : "");
