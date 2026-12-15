"use client";

import { useEffect, useId, useRef } from "react";
import { FiPlus, FiTrash2 } from "react-icons/fi";
import { alignActivityDescriptions } from "../lib/projectForm";

/* The GAD Activity block of the Add Project wizard and the Edit Project
   dialog: one numbered card per activity (title, then an optional
   description), and one button under the list to add another. Both print in
   the GPB's single GAD Activity column, title first. */
export default function GadActivityFields({
  activities,
  descriptions,
  onTitleChange,
  onDescriptionChange,
  onAdd,
  onRemove,
}) {
  const uid = useId();
  const rows = activities?.length ? activities : [""];
  const aligned = alignActivityDescriptions(rows, descriptions);

  /* A newly added card gets the cursor in its title. */
  const titleRefs = useRef([]);
  const prevCount = useRef(rows.length);
  useEffect(() => {
    if (rows.length > prevCount.current) {
      titleRefs.current[rows.length - 1]?.focus();
    }
    prevCount.current = rows.length;
  }, [rows.length]);

  const fieldCls =
    "w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary-500";

  return (
    <div>
      <p className="block text-sm font-medium text-fg-3">
        GAD Activity <span className="text-danger">*</span>
      </p>
      <p className="mt-0.5 mb-3 text-xs text-fg-muted">
        Each activity prints in the GAD Activity column: the title first, the
        description under it.
      </p>

      <ol className="space-y-3">
        {rows.map((title, idx) => {
          const titleId = `${uid}-activity-${idx}-title`;
          const descId = `${uid}-activity-${idx}-description`;
          return (
            <li
              key={idx}
              className="rounded-xl border border-line bg-subtle p-3"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-fg-muted">
                  Activity {idx + 1}
                </span>
                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemove(idx)}
                    aria-label={`Remove activity ${idx + 1}`}
                    className="touch-target inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-danger hover:bg-danger-subtle focus:outline-none focus:ring-2 focus:ring-danger-border"
                  >
                    <FiTrash2 size={12} aria-hidden="true" />
                    Remove
                  </button>
                )}
              </div>

              <label
                htmlFor={titleId}
                className="mb-1 block text-xs font-medium text-fg-4"
              >
                Title <span className="text-danger">*</span>
              </label>
              {/* Titles can run to a sentence or two, so two lines. */}
              <textarea
                id={titleId}
                ref={(el) => {
                  titleRefs.current[idx] = el;
                }}
                rows={2}
                className={`${fieldCls} resize-y`}
                placeholder="e.g. Gender sensitivity training for staff"
                value={title}
                onChange={(e) => onTitleChange(idx, e.target.value)}
              />

              <label
                htmlFor={descId}
                className="mt-3 mb-1 block text-xs font-medium text-fg-4"
              >
                Description <span className="font-normal text-fg-muted">(optional)</span>
              </label>
              <textarea
                id={descId}
                rows={2}
                className={`${fieldCls} resize-y`}
                placeholder="Who it is for, where, and how"
                value={aligned[idx] || ""}
                onChange={(e) => onDescriptionChange(idx, e.target.value)}
              />
            </li>
          );
        })}
      </ol>

      <button
        type="button"
        onClick={onAdd}
        className="touch-target mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-line py-2.5 text-sm font-medium text-secondary-700 hover:border-secondary-400 hover:bg-secondary-50 focus:outline-none focus:ring-2 focus:ring-secondary-500"
      >
        <FiPlus size={14} aria-hidden="true" />
        Add another activity
      </button>
    </div>
  );
}
