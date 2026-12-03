"use client";

import React from "react";
import GanttReadOnly from "../../components/GanttReadOnly";
import MilestonesModal from "../../components/MilestonesModal";
import { formatDate } from "../../lib/projectView";
import {
  MILESTONE_STATUS_META,
  getMilestoneProgress,
  getMilestoneProofs,
  getMilestones,
} from "../lib/gadProjects";
import { FileChip, StatusPill } from "./DetailFields";

/* Read-only milestone table for viewers who cannot edit the project. */
function MilestoneTable({ project }) {
  const milestones = getMilestones(project);
  const progress = getMilestoneProgress(project);

  if (milestones.length === 0) {
    return (
      <p className="text-xs text-fg-muted italic">
        No milestones recorded yet. Only the project creator or a GAD Focal
        Person can add milestones.
      </p>
    );
  }

  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-line-subtle">
        <table className="w-full text-left">
          <thead className="bg-subtle text-2xs uppercase tracking-wider text-fg-muted">
            <tr>
              <th className="px-2 py-1.5 font-semibold">Milestone / Activity</th>
              <th className="px-2 py-1.5 font-semibold whitespace-nowrap">
                Target Date
              </th>
              <th className="px-2 py-1.5 font-semibold whitespace-nowrap">
                Actual Date
              </th>
              <th className="px-2 py-1.5 font-semibold">Status</th>
              <th className="px-2 py-1.5 font-semibold">Proof</th>
              <th className="px-2 py-1.5 font-semibold">Source Activity</th>
            </tr>
          </thead>
          <tbody>
            {milestones.map((m, i) => {
              const meta =
                MILESTONE_STATUS_META[m.status] || MILESTONE_STATUS_META.pending;
              const proofs = getMilestoneProofs(m);
              return (
                <tr key={m._id || i} className="border-t border-line-subtle">
                  <td className="px-2 py-2 text-xs text-fg-3">{m.title}</td>
                  <td className="px-2 py-2 text-xs text-fg-4 whitespace-nowrap">
                    {formatDate(m.target_date) || "—"}
                  </td>
                  <td className="px-2 py-2 text-xs text-fg-4 whitespace-nowrap">
                    {formatDate(m.actual_date) || "—"}
                  </td>
                  <td className="px-2 py-2">
                    <StatusPill meta={meta} className="text-xs" />
                  </td>
                  <td className="px-2 py-2">
                    {proofs.length > 0 ? (
                      <ul className="flex flex-wrap gap-1">
                        {proofs.map((file, fi) => (
                          <li key={file.key || file.url || fi}>
                            <FileChip file={file} fallbackName="Proof file" size="sm" />
                          </li>
                        ))}
                      </ul>
                    ) : m.status === "completed" ? (
                      <span className="text-xs font-medium text-danger">
                        Missing proof
                      </span>
                    ) : (
                      <span className="text-xs text-fg-muted">—</span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-xs text-fg-4">
                    {m.source_activity || "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-fg-muted">
        Progress:{" "}
        <span className="font-medium text-fg-3">
          {progress.done}/{progress.total} ({progress.percent}%)
        </span>
      </p>
    </>
  );
}

/* "Milestones" tab: the Gantt chart and milestones with their proofs.
   Managers edit both inline; everyone else sees the chart and a table. The
   events timeline and the accomplishment text moved to their own tabs. */
export default function MilestonesTab({
  project,
  canManage,
  userId,
  onMilestonesSaved,
}) {
  const milestoneCount = getMilestones(project).length;
  return (
    <section className="rounded-xl bg-white border border-line-subtle p-4 animate-fade-in">
      <h4 className="mb-3 text-sm font-semibold text-fg">Milestones</h4>

      <div className="space-y-2">
        {canManage ? (
          <MilestonesModal
            inline
            key={`${project._id}-${(project.gantt_activities || []).length}-${milestoneCount}`}
            project={project}
            userId={userId}
            onSaved={onMilestonesSaved}
          />
        ) : (
          <>
            <GanttReadOnly project={project} />
            <div className="space-y-2">
              <MilestoneTable project={project} />
            </div>
          </>
        )}
      </div>
    </section>
  );
}
