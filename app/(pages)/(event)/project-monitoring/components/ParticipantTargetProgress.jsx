"use client";

import { FaBullseye } from "react-icons/fa";
import { getTargetProgress } from "@/data/lib/accomplishmentSummary";

export default function ParticipantTargetProgress({
  actual,
  target,
  label = "Target vs Actual",
  emptyMessage = "No participant targets set for this project's events.",
  className = "",
}) {
  const progress = getTargetProgress(actual, target);

  return (
    <div className={className}>
      <p className="text-xs font-semibold uppercase tracking-wider text-fg-muted flex items-center gap-1.5 mb-2">
        <FaBullseye className="h-3 w-3" />
        {label}
      </p>

      {progress.target === 0 ? (
        <p className="text-xs text-fg-muted italic">{emptyMessage}</p>
      ) : (
        <>
          {/* Reaching more participants than planned is a GAD win, so it
              reads as success — never in the danger colour. */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
            <span className="font-semibold text-fg">
              {progress.actual}{" "}
              <span className="font-normal text-fg-muted">
                of {progress.target} target
              </span>
            </span>
            <span className="inline-flex items-center gap-2">
              {progress.isOver && (
                <span className="rounded-full border border-success-border bg-success-subtle px-2 py-0.5 text-xs font-medium text-success">
                  Exceeded target
                </span>
              )}
              <span
                className={`font-bold ${
                  progress.actual >= progress.target ? "text-success" : "text-fg-3"
                }`}
              >
                {progress.percent}%
              </span>
            </span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full rounded-full ${
                progress.actual >= progress.target ? "bg-success" : "bg-secondary-500"
              }`}
              style={{ width: `${progress.cappedPercent}%` }}
            />
          </div>
        </>
      )}
    </div>
  );
}
