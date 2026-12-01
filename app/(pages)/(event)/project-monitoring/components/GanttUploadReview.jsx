"use client";

import { useMemo } from "react";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { calcDurationDays, diffUploadedGantt } from "@/data/lib/gantt";

const formatSize = (bytes) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const CHANGE_META = {
  new: {
    label: "New",
    className: "border-success-border bg-success-subtle text-success",
  },
  updated: {
    label: "Updated",
    className: "border-secondary-200 bg-secondary-50 text-secondary-700",
  },
  same: { label: "Same", className: "border-line bg-subtle text-fg-muted" },
};

/**
 * Review step for an uploaded Gantt chart: shows what the file adds, changes
 * and leaves out before anything touches the table. `pending` is
 * { file, rows } from GanttUploadTab; null keeps the dialog closed.
 */
export default function GanttUploadReview({
  pending,
  currentRows,
  onCancel,
  onApply,
}) {
  const diff = useMemo(
    () => (pending ? diffUploadedGantt(pending.rows, currentRows) : null),
    [pending, currentRows],
  );

  if (!pending || !diff) return null;
  const { file } = pending;

  return (
    <Modal
      open
      onClose={onCancel}
      size="xl"
      title="Review uploaded Gantt chart"
      description={`${file.name} · ${formatSize(file.size)} · ${diff.rows.length} activities`}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onApply(diff)}>
            Apply to table
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-fg-4">
          {diff.counts.new} new, {diff.counts.updated} updated,{" "}
          {diff.counts.same} unchanged. Progress on activities with the same
          name is kept. Nothing is saved until you click Save Milestones.
        </p>

        <div className="max-h-[50vh] overflow-auto rounded-lg border border-line">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-subtle text-2xs uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="px-2.5 py-1.5 w-8">#</th>
                <th className="px-2.5 py-1.5">Activity</th>
                <th className="px-2.5 py-1.5 whitespace-nowrap">Start</th>
                <th className="px-2.5 py-1.5 whitespace-nowrap">End</th>
                <th className="px-2.5 py-1.5">Days</th>
                <th className="px-2.5 py-1.5">Person</th>
                <th className="px-2.5 py-1.5">Change</th>
              </tr>
            </thead>
            <tbody>
              {diff.rows.map((row, i) => {
                const meta = CHANGE_META[row.change];
                return (
                  <tr
                    key={`${row.activity}-${i}`}
                    className="border-t border-line-subtle align-top text-xs text-fg-3"
                  >
                    <td className="px-2.5 py-2 text-fg-muted">{i + 1}</td>
                    <td className="px-2.5 py-2 font-medium">{row.activity}</td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      {row.start_date || "—"}
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      {row.end_date || "—"}
                    </td>
                    <td className="px-2.5 py-2">
                      {calcDurationDays(row.start_date, row.end_date) || "—"}
                    </td>
                    <td className="px-2.5 py-2">
                      {row.person_responsible || "—"}
                    </td>
                    <td className="px-2.5 py-2">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 font-medium ${meta.className}`}
                      >
                        {meta.label}
                      </span>
                      {row.progressKept && (
                        <p className="mt-1 text-fg-muted">progress kept</p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {diff.missing.length > 0 && (
          <div>
            <p className="mb-1.5 text-2xs font-semibold uppercase tracking-wider text-fg-muted">
              Current activities not in the file
            </p>
            <ul className="space-y-1">
              {diff.missing.map((m, i) => (
                <li
                  key={`${m.activity}-${i}`}
                  className="flex items-center justify-between gap-3 text-xs text-fg-3"
                >
                  <span>{m.activity}</span>
                  {m.kept ? (
                    <span className="font-medium text-success">
                      Kept (has progress)
                    </span>
                  ) : (
                    <span className="font-medium text-danger">
                      Will be removed
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
