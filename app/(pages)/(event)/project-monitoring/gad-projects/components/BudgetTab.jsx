"use client";

import React from "react";
import { FaPaperclip, FaWallet } from "react-icons/fa";
import Button from "@/components/ui/Button";
import { formatPeso } from "@/data/lib/money";
import { projectHealth } from "../lib/gadProjects";
import { FileChip } from "./DetailFields";

/* Planned GAD budget against what was spent. Spending past the plan is an
   audit risk, so it reads in the danger colour with the amount over. */
function Utilization({ budget }) {
  const { planned, spent, percent, over, overBy } = budget;
  return (
    <section className="rounded-xl bg-white border border-line-subtle p-4 space-y-3">
      <h4 className="text-sm font-semibold text-fg">Budget Utilization</h4>
      {planned === 0 ? (
        <p className="text-sm text-fg-muted">
          No GAD budget set for this project.
          {spent > 0 ? ` ${formatPeso(spent)} spent so far.` : ""}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-sm text-fg-muted">
              <span className="text-lg font-semibold text-fg">{formatPeso(spent)}</span>{" "}
              spent of {formatPeso(planned)}
            </p>
            <p className={`text-sm font-bold ${over ? "text-danger" : "text-fg-3"}`}>
              {percent}%
            </p>
          </div>
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full rounded-full ${over ? "bg-danger" : "bg-secondary-500"}`}
              style={{ width: `${Math.min(Math.max(percent, 0), 100)}%` }}
            />
          </div>
          {over ? (
            <p className="text-sm font-medium text-danger">
              {formatPeso(overBy)} over budget
            </p>
          ) : (
            <p className="text-xs text-fg-muted">
              {formatPeso(planned - spent)} remaining
            </p>
          )}
        </>
      )}
    </section>
  );
}

function Evidence({ project, missing }) {
  const files = Array.isArray(project.expenditure_evidence)
    ? project.expenditure_evidence.filter(Boolean)
    : [];
  return (
    <section className="rounded-xl bg-white border border-line-subtle p-4 space-y-3">
      <h4 className="text-sm font-semibold text-fg flex items-center gap-2">
        <FaPaperclip className="h-3.5 w-3.5 text-fg-muted" aria-hidden="true" />
        Expenditure Evidence
      </h4>
      {files.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {files.map((file, i) => (
            <li key={file?.key || i}>
              <FileChip file={file} fallbackName="Evidence file" />
            </li>
          ))}
        </ul>
      ) : (
        <p className={`text-sm ${missing ? "text-danger" : "text-fg-muted"}`}>
          {missing
            ? "Spending is recorded but no receipt, voucher or report is attached."
            : "No expenditure evidence uploaded."}
        </p>
      )}
    </section>
  );
}

/* "Budget" tab, shown only to viewers whose budget scope covers this
   project. One button opens the expenditure part of the actuals window. */
export default function BudgetTab({ project, canManage, onEditExpenditure }) {
  const { budget } = projectHealth(project, { canSeeBudget: true });
  const missingEvidence = budget.spent > 0 && !budget.hasEvidence;
  return (
    <div className="space-y-4 animate-fade-in">
      {canManage && (
        <div className="flex justify-end">
          <Button
            variant="secondary"
            onClick={onEditExpenditure}
            className="gap-1.5 rounded-lg px-3 py-1.5 text-xs"
          >
            <FaWallet className="h-3 w-3" aria-hidden="true" />
            Update Expenditure
          </Button>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <Utilization budget={budget} />
        <Evidence project={project} missing={missingEvidence} />
      </div>
    </div>
  );
}
