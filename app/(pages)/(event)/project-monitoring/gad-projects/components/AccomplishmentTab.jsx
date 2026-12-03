"use client";

import React from "react";
import {
  FaCheckCircle,
  FaExclamationCircle,
  FaMinusCircle,
  FaPen,
} from "react-icons/fa";
import Button from "@/components/ui/Button";
import {
  generateAccomplishmentSummary,
  resolveAccomplishmentLines,
  usesAccomplishmentOverride,
} from "@/data/lib/accomplishmentSummary";
import { getFieldValue } from "../../lib/projectView";
import { projectHealth } from "../lib/gadProjects";

/* The accomplishment as the report will print it: custom text when someone
   wrote one, otherwise derived live from the linked events. */
function AccomplishmentText({ project, lines, isOverride }) {
  return (
    <section className="rounded-xl bg-white border border-line-subtle p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-semibold text-fg">Actual Accomplishment</h4>
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
            isOverride
              ? "border-secondary-200 bg-secondary-50 text-secondary-700"
              : "border-success-border bg-success-subtle text-success"
          }`}
        >
          {isOverride ? "Custom (manual)" : "Auto from linked events"}
        </span>
      </div>
      {lines.length > 0 ? (
        <div className="space-y-2 text-sm leading-relaxed text-fg-2 max-w-prose">
          {lines.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      ) : (
        <p className="text-sm text-fg-muted">
          Nothing to report yet. The text writes itself once linked events have
          attendance, or the project owner can type one.
        </p>
      )}
    </section>
  );
}

const STATE = {
  done: { Icon: FaCheckCircle, tone: "text-success" },
  todo: { Icon: FaExclamationCircle, tone: "text-danger" },
  na: { Icon: FaMinusCircle, tone: "text-fg-muted" },
};

/* What the GAD accomplishment report needs from this project, from the same
   health read the panel header uses so the two never disagree. */
function ReportChecklist({ project, health, hasText, canSeeBudget }) {
  const { attendance, budget, warnings } = health;
  const missingProof = warnings.find((w) => w.key === "missingProof");
  const resolution = String(getFieldValue(project.approved_resolution_no) || "").trim();

  const items = [
    attendance.hasTarget
      ? {
          state: attendance.met ? "done" : "todo",
          text: attendance.met
            ? `Participant target met (${attendance.actual} of ${attendance.target})`
            : `Participant target not yet met (${attendance.actual} of ${attendance.target})`,
        }
      : { state: "na", text: "No participant target in the Performance Indicator / Target" },
    missingProof
      ? { state: "todo", text: `${missingProof.message[0].toUpperCase()}${missingProof.message.slice(1)}` }
      : { state: "done", text: "Every completed milestone has proof" },
    canSeeBudget && budget
      ? budget.spent > 0
        ? {
            state: budget.hasEvidence ? "done" : "todo",
            text: budget.hasEvidence
              ? "Expenditure has evidence"
              : "Expenditure has no evidence attached",
          }
        : { state: "na", text: "No expenditure recorded yet" }
      : null,
    {
      state: resolution ? "done" : "todo",
      text: resolution ? `Approved resolution: ${resolution}` : "No approved resolution number",
    },
    {
      state: hasText ? "done" : "todo",
      text: hasText ? "Accomplishment text written" : "No accomplishment text yet",
    },
  ].filter(Boolean);

  const ready = items.every((item) => item.state !== "todo");

  return (
    <section className="rounded-xl bg-white border border-line-subtle p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-fg">
          Ready for the GAD accomplishment report
        </h4>
        <span
          className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
            ready
              ? "border-success-border bg-success-subtle text-success"
              : "border-line bg-subtle text-fg-3"
          }`}
        >
          {ready ? "Ready" : "Not yet"}
        </span>
      </div>
      <ul className="space-y-2">
        {items.map((item, i) => {
          const { Icon, tone } = STATE[item.state];
          return (
            <li key={i} className="flex items-start gap-2 text-sm text-fg-2">
              <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${tone}`} aria-hidden="true" />
              <span>
                <span className="sr-only">
                  {item.state === "done" ? "Done: " : item.state === "todo" ? "Missing: " : "Not applicable: "}
                </span>
                {item.text}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* "Accomplishment" tab: the text the report prints and a checklist of what
   the report still needs. Editing opens the accomplishment part of the
   actuals window, which also holds "Reset to auto-generated". */
export default function AccomplishmentTab({
  project,
  canManage,
  canSeeBudget,
  onEditAccomplishment,
}) {
  const isOverride = usesAccomplishmentOverride(project);
  const generated =
    project.generated_accomplishment || generateAccomplishmentSummary(project);
  const lines = isOverride
    ? resolveAccomplishmentLines(project)
    : [generated].filter(Boolean);
  const health = projectHealth(project, { canSeeBudget });

  return (
    <div className="space-y-4 animate-fade-in">
      {canManage && (
        <div className="flex justify-end">
          <Button
            variant="secondary"
            onClick={onEditAccomplishment}
            className="gap-1.5 rounded-lg px-3 py-1.5 text-xs"
          >
            <FaPen className="h-3 w-3" aria-hidden="true" />
            Edit Accomplishment
          </Button>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4 items-start">
        <AccomplishmentText project={project} lines={lines} isOverride={isOverride} />
        <ReportChecklist
          project={project}
          health={health}
          hasText={lines.length > 0}
          canSeeBudget={canSeeBudget}
        />
      </div>
    </div>
  );
}
