/* Pure helpers for the GAD projects monitoring page: statuses, milestone
   progress, list filtering and totals. Kept free of React so they can be
   tested on their own. */

// Relative paths (not "@/"), so node --test can load this file directly.
import { OFFICE_OPTIONS, normalizeOffice } from "../../../../../../data/lib/colleges.js";
import { appDateInput } from "../../../../../../data/lib/appTime.js";
import { aggregateIndicatorProgress } from "../../../../../../data/lib/performanceTracking.js";
import {
  getArrayValue,
  getEventStart,
  getFieldValue,
} from "../../lib/projectView.js";

export const PROJECT_STATUSES = ["for-review", "ongoing", "completed"];

/* Number of projects listed per page for the selected fiscal year. */
export const PROJECTS_PER_PAGE = 5;

export const getProjectStatus = (project) =>
  PROJECT_STATUSES.includes(project?.project_status)
    ? project.project_status
    : "for-review";

export const PROJECT_STATUS_META = {
  "for-review": {
    label: "For Review",
    classes: "bg-subtle text-fg-3 border-line",
  },
  ongoing: {
    label: "Ongoing",
    classes: "bg-secondary-50 text-secondary-700 border-secondary-200",
  },
  completed: {
    label: "Completed",
    classes: "bg-success-subtle text-success border-success-border",
  },
};

export const MILESTONE_STATUS_META = {
  pending: {
    label: "Pending",
    classes: "bg-subtle text-fg-3 border-line",
  },
  ongoing: {
    label: "Ongoing",
    classes: "bg-secondary-50 text-secondary-700 border-secondary-200",
  },
  completed: {
    label: "Completed",
    classes: "bg-success-subtle text-success border-success-border",
  },
};

export const EVENT_STATUS_META = {
  completed: {
    label: "Completed",
    dot: "bg-emerald-500",
    classes: "bg-success-subtle text-success border-success-border",
  },
  active: {
    label: "Ongoing",
    dot: "bg-secondary-500",
    classes: "bg-secondary-50 text-secondary-700 border-secondary-200",
  },
  /* Not a stored status: an active event whose day is still ahead. */
  upcoming: {
    label: "Upcoming",
    dot: "bg-primary-500",
    classes: "bg-subtle text-fg-3 border-line",
  },
  cancelled: {
    label: "Cancelled",
    dot: "bg-red-400",
    classes: "bg-danger-subtle text-danger border-danger-border",
  },
};

/* Display meta for a linked event. Events are stored as "active" from
   creation, so one whose Manila day is still ahead reads "Upcoming" rather
   than "Ongoing". Days compare as "YYYY-MM-DD" strings. */
export function eventStatusMeta(ev, now = new Date()) {
  const status = ev?.status;
  if (status === "completed" || status === "cancelled") {
    return EVENT_STATUS_META[status];
  }
  const start = getEventStart(ev);
  if (start && appDateInput(start) > appDateInput(now)) {
    return EVENT_STATUS_META.upcoming;
  }
  return EVENT_STATUS_META.active;
}

/* Milestones with a title; blank rows saved by the editor are ignored. */
export const getMilestones = (project) =>
  (Array.isArray(project?.milestones) ? project.milestones : []).filter(
    (m) => m && String(m.title || "").trim(),
  );

export const getMilestoneProgress = (project) => {
  const list = getMilestones(project);
  const total = list.length;
  const done = list.filter((m) => m.status === "completed").length;
  return {
    total,
    done,
    percent: total > 0 ? Math.round((done / total) * 100) : 0,
  };
};

/* Proof files that were actually uploaded (a url or a storage key). */
export const getMilestoneProofs = (milestone) =>
  (Array.isArray(milestone?.proofs) ? milestone.proofs : []).filter(
    (file) => file && (file.url || file.key),
  );

/* One read of a project's state for the panel header and the report
   checklist: milestone progress, attendance against the indicator target,
   budget use (only for viewers who may see budgets) and what is missing.
   Each warning names the tab that fixes it. */
export function projectHealth(project, { canSeeBudget = false } = {}) {
  const milestones = getMilestoneProgress(project);

  const progress = aggregateIndicatorProgress(project);
  const attendance = {
    hasTarget: Boolean(progress.hasTarget),
    actual: progress.actualTotal || 0,
    target: progress.targetTotal || 0,
    exceeded: Boolean(progress.exceeded),
    met: Boolean(progress.hasTarget) && progress.actualTotal >= progress.targetTotal,
  };

  let budget = null;
  if (canSeeBudget) {
    const planned = Number(getFieldValue(project?.gad_budget) || 0);
    const spent = Number(project?.actual_expenditures || 0);
    const evidence = Array.isArray(project?.expenditure_evidence)
      ? project.expenditure_evidence.filter(Boolean)
      : [];
    budget = {
      planned,
      spent,
      percent: planned > 0 ? Math.round((spent / planned) * 100) : 0,
      over: planned > 0 && spent > planned,
      overBy: planned > 0 ? Math.max(spent - planned, 0) : 0,
      hasEvidence: evidence.length > 0,
    };
  }

  const warnings = [];
  const missingProof = getMilestones(project).filter(
    (m) => m.status === "completed" && getMilestoneProofs(m).length === 0,
  ).length;
  if (missingProof > 0) {
    warnings.push({
      key: "missingProof",
      tab: "milestones",
      message: `${missingProof} completed milestone${missingProof === 1 ? "" : "s"} missing proof`,
    });
  }
  if (budget && budget.spent > 0 && !budget.hasEvidence) {
    warnings.push({
      key: "expenditureNoEvidence",
      tab: "budget",
      message: "Expenditure has no evidence",
    });
  }
  const resolution = String(getFieldValue(project?.approved_resolution_no) || "").trim();
  if (getProjectStatus(project) !== "for-review" && !resolution) {
    warnings.push({
      key: "noResolution",
      tab: "overview",
      message: "No approved resolution number",
    });
  }

  return { milestones, attendance, budget, warnings };
}

export const isOwnProject = (project, userId) =>
  Boolean(userId) &&
  String(project?.createdBy?._id || project?.createdBy || "") === String(userId);

/* The year's projects narrowed by office, status and a free-text search. */
export function filterGadProjects(
  projects,
  { year, office = "all", status = "all", search = "" },
) {
  const q = search.trim().toLowerCase();
  return (Array.isArray(projects) ? projects : [])
    .filter((p) => Number(p.year) === Number(year))
    .filter(
      (p) =>
        office === "all" ||
        getArrayValue(p.responsible_office).some(
          (o) => normalizeOffice(o) === normalizeOffice(office),
        ),
    )
    .filter((p) => status === "all" || getProjectStatus(p) === status)
    .filter((p) => {
      if (!q) return true;
      const haystack = [
        ...getArrayValue(p.gad_activity),
        ...getArrayValue(p.gad_activity_description),
        ...getArrayValue(p.responsible_office),
        getFieldValue(p.gender_issue),
        getFieldValue(p.project_type),
        String(p.year || ""),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
}

/* Canonical colleges/offices plus any custom office saved on a record, so
   custom-typed entries stay filterable from the one dropdown. */
export function officeOptionsFor(projects) {
  const seen = new Map();
  OFFICE_OPTIONS.forEach((o) => seen.set(normalizeOffice(o), o));
  (Array.isArray(projects) ? projects : []).forEach((p) =>
    getArrayValue(p.responsible_office).forEach((o) => {
      const key = normalizeOffice(o);
      if (!seen.has(key)) seen.set(key, o);
    }),
  );
  return [...seen.values()];
}

/* Fiscal (GPB) years present, newest first. */
export const yearsOf = (projects) =>
  [...new Set((projects || []).map((p) => p.year).filter(Boolean))].sort(
    (a, b) => b - a,
  );

export function statusTotals(projects) {
  const count = (s) => projects.filter((p) => getProjectStatus(p) === s).length;
  return {
    completed: count("completed"),
    ongoing: count("ongoing"),
    forReview: count("for-review"),
    listed: projects.length,
  };
}

/* Page numbers to show: first, last and the current page's neighbours;
   `null` marks a gap ("…"). */
export function pageWindow(currentPage, totalPages) {
  const pages = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1) {
      if (pages.length && pages[pages.length - 1] !== p - 1) pages.push(null);
      pages.push(p);
    }
  }
  return pages;
}
