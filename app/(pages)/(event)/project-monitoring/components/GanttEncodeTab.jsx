"use client";

import { FaPaperclip, FaPen, FaTrash } from "react-icons/fa";
import { calcDurationDays } from "@/data/lib/gantt";

export const MILESTONE_STATUS_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "ongoing", label: "Ongoing" },
  { value: "completed", label: "Completed" },
];

/* Rows read as plain text; Edit opens the activity form. */
const READ_CELL = "px-2.5 py-2 text-sm text-fg-3";

const STATUS_BADGE = {
  pending: "bg-subtle text-fg-4 border-line",
  ongoing: "bg-secondary-50 text-secondary-700 border-secondary-200",
  completed: "bg-success-subtle text-success border-success-border",
};

function StatusBadge({ status }) {
  const option =
    MILESTONE_STATUS_OPTIONS.find((s) => s.value === status) ||
    MILESTONE_STATUS_OPTIONS[0];
  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${
        STATUS_BADGE[option.value]
      }`}
    >
      {option.label}
    </span>
  );
}

const Empty = ({ text = "—" }) => (
  <span className="text-xs text-fg-muted">{text}</span>
);

/* "YYYY-MM-DD" as "Mar 5, 2026", read from its parts so the browser's time
   zone cannot shift the day. */
function readDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
  if (!match) return <Empty />;
  const [, y, m, d] = match.map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * One table for the Gantt chart and its milestones: each activity is a
 * milestone whose target date is the activity's end date. Rows read as plain
 * text; Edit calls onEdit(index), which opens the activity form.
 */
export default function GanttEncodeTab({ rows, onEdit, onRemove }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      {/* Wide enough for the fixed columns plus a readable activity name;
          narrower screens scroll sideways inside the card. */}
      <table className="w-full min-w-[1400px] text-left">
        <thead className="bg-subtle text-2xs uppercase tracking-wider text-fg-muted">
          <tr>
            <th className="px-2.5 py-1.5 w-8">#</th>
            <th className="px-2.5 py-1.5 min-w-60">Activity / Deliverable</th>
            <th className="px-2.5 py-1.5 w-36">Start Date</th>
            <th className="px-2.5 py-1.5 w-36">End / Target Date</th>
            <th className="px-2.5 py-1.5 w-14">Days</th>
            <th className="px-2.5 py-1.5 w-40 min-w-40">Person Responsible</th>
            <th className="px-2.5 py-1.5 w-36">Actual Date</th>
            <th className="px-2.5 py-1.5 w-36 min-w-36">Status</th>
            <th className="px-2.5 py-1.5 w-44">Proof</th>
            <th className="px-2.5 py-1.5 w-24 text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td
                colSpan={10}
                className="px-2.5 py-5 text-center text-xs italic text-fg-muted"
              >
                No activities yet — click “Add Activity”.
              </td>
            </tr>
          )}
          {rows.map((row, i) => {
            const days = calcDurationDays(row.start_date, row.end_date);
            const invalid = row.start_date && row.end_date && days === 0;
            const proofs = row.proofs || [];
            return (
              <tr
                key={row._rid || i}
                className="border-t border-line-subtle align-top"
              >
                <td className="px-2.5 py-2 text-xs text-fg-muted">{i + 1}</td>
                <td className={READ_CELL}>
                  <span className="font-medium text-fg-2">
                    {row.activity || <Empty text="Untitled activity" />}
                  </span>
                </td>
                <td className={READ_CELL}>{readDate(row.start_date)}</td>
                <td className={READ_CELL}>{readDate(row.end_date)}</td>
                <td className={READ_CELL}>
                  {invalid ? (
                    <span className="text-xs text-danger">Invalid</span>
                  ) : (
                    days || "—"
                  )}
                </td>
                <td className={READ_CELL}>
                  {row.person_responsible || <Empty />}
                </td>
                <td className={READ_CELL}>{readDate(row.actual_date)}</td>
                <td className={READ_CELL}>
                  <StatusBadge status={row.status} />
                </td>
                <td className={READ_CELL}>
                  <div className="space-y-1.5">
                    {proofs.length > 0 && (
                      <ul className="space-y-1">
                        {proofs.map((file, fileIndex) => (
                          <li
                            key={file.key || file.url || fileIndex}
                            className="flex items-center gap-1.5 text-xs text-fg-4"
                          >
                            <FaPaperclip
                              size={9}
                              className="shrink-0 text-fg-muted"
                            />
                            <span
                              className="max-w-[120px] truncate"
                              title={file.name || file.key || ""}
                            >
                              {file.name || "Proof file"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {row.status === "completed" && proofs.length === 0 && (
                      <p className="text-xs font-medium text-secondary-600">
                        Proof required
                      </p>
                    )}
                    {row.status !== "completed" && proofs.length === 0 && (
                      <Empty />
                    )}
                  </div>
                </td>
                <td className="px-2.5 py-1.5">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onEdit(i)}
                      className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-1 text-xs font-medium text-fg-4 hover:bg-subtle"
                      aria-label={`Edit activity ${i + 1}`}
                    >
                      <FaPen size={9} />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemove(i)}
                      className="touch-target text-fg-muted hover:text-danger transition-colors"
                      title="Remove activity"
                      aria-label={`Remove activity ${i + 1}`}
                    >
                      <FaTrash size={12} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
