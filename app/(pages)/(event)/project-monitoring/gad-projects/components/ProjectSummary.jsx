"use client";

import React from "react";
import {
  FaExclamationTriangle,
  FaFlag,
  FaTimes,
  FaUsers,
  FaWallet,
} from "react-icons/fa";
import { formatPeso } from "@/data/lib/money";
import { getArrayValue, getFieldValue } from "../../lib/projectView";
import {
  PROJECT_STATUS_META,
  getProjectStatus,
  projectHealth,
} from "../lib/gadProjects";
import { StatusPill } from "./DetailFields";

const TONES = {
  neutral: "border-line bg-subtle text-fg-3 hover:bg-muted",
  success: "border-success-border bg-success-subtle text-success hover:brightness-95",
  danger: "border-danger-border bg-danger-subtle text-danger hover:brightness-95",
};

/* A health figure that opens the tab where it is fixed or explained. */
function Chip({ icon: Icon, tone = "neutral", onClick, title, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary-500 focus-visible:ring-offset-1 ${TONES[tone]}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {children}
    </button>
  );
}

/* Header of an opened GAD project: what it is, where it stands and what is
   still missing. Replaces the old "Project Details" heading, which only
   repeated the first tab's name. */
export default function ProjectSummary({ project, canSeeBudget, onOpenTab, onClose }) {
  const health = projectHealth(project, { canSeeBudget });
  const title = getArrayValue(project.gad_activity)[0] || "Untitled GAD activity";
  const offices = getArrayValue(project.responsible_office).join(", ");
  const statusMeta = PROJECT_STATUS_META[getProjectStatus(project)];
  const projectType = String(getFieldValue(project.project_type) || "").trim();
  const { milestones, attendance, budget, warnings } = health;

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          {(project.reference_number || projectType) && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-secondary-600">
              {project.reference_number && (
                <span className="font-mono">{project.reference_number}</span>
              )}
              {projectType && <span>{projectType}</span>}
            </p>
          )}
          <h3 className="text-base font-semibold leading-snug text-fg line-clamp-2" title={title}>
            {title}
          </h3>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
            {offices && <span>{offices}</span>}
            {project.year && <span className="whitespace-nowrap">FY {project.year}</span>}
            {/* The planned GAD budget; `budget` is null for viewers whose
                budget scope does not cover this project. */}
            {budget && budget.planned > 0 && (
              <span className="whitespace-nowrap">Budget {formatPeso(budget.planned)}</span>
            )}
            <StatusPill meta={statusMeta} />
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs text-fg-muted hover:bg-subtle hover:text-fg-3 transition"
        >
          <FaTimes className="h-3 w-3" aria-hidden="true" />
          Close
        </button>
      </div>

      <div className="flex flex-wrap gap-2" aria-label="Project health">
        <Chip icon={FaFlag} onClick={() => onOpenTab("milestones")}>
          {milestones.total > 0
            ? `Milestones ${milestones.done}/${milestones.total}`
            : "No milestones yet"}
        </Chip>

        {attendance.hasTarget && (
          <Chip
            icon={FaUsers}
            tone={attendance.exceeded ? "success" : "neutral"}
            onClick={() => onOpenTab("events")}
            title="Attended, against the Performance Indicator / Target"
          >
            Attendance {attendance.actual}/{attendance.target}
            {attendance.exceeded ? " · target exceeded" : ""}
          </Chip>
        )}

        {budget && budget.planned > 0 && (
          <Chip
            icon={FaWallet}
            tone={budget.over ? "danger" : "neutral"}
            onClick={() => onOpenTab("budget")}
            title={`${formatPeso(budget.spent)} of ${formatPeso(budget.planned)}`}
          >
            Budget {budget.percent}%
            {budget.over ? ` · ${formatPeso(budget.overBy)} over` : ""}
          </Chip>
        )}

        {warnings.map((warning) => (
          <Chip
            key={warning.key}
            icon={FaExclamationTriangle}
            tone="danger"
            onClick={() => onOpenTab(warning.tab)}
          >
            {warning.message}
          </Chip>
        ))}
      </div>
    </div>
  );
}
