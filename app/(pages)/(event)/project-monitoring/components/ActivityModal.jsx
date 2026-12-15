"use client";

import { useEffect, useRef, useState } from "react";
import {
  FaExclamationTriangle,
  FaPaperclip,
  FaSpinner,
  FaTimes,
} from "react-icons/fa";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { calcDurationDays } from "@/data/lib/gantt";
import { MILESTONE_STATUS_OPTIONS } from "./GanttEncodeTab";

const INPUT =
  "w-full rounded-lg border border-line px-3 py-2 text-sm text-fg-2 focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-400";
const LABEL = "mb-1 block text-xs font-semibold text-fg-3";

/**
 * Form for one Gantt activity, which is also its milestone: a new one, or an
 * existing row passed as `initial`. Nothing reaches the plan until the form is
 * submitted. Cancel leaves the row as it was and deletes only the proofs
 * uploaded in this form; proofs removed here are released on submit, so a
 * cancelled edit never loses a file the row still points to.
 *
 * Proofs go through the parent's file lifecycle: `uploadProofs(fileList)`
 * resolves to the uploaded files (or null when the form moved on),
 * `releaseProof(file)` deletes one dropped here, and `discardProofs(files)`
 * deletes uploads that finished after this form closed.
 */
export default function ActivityModal({
  /* The row being edited; omitted when adding. */
  initial = null,
  onCancel,
  /* Called with the finished row and the proofs removed from it. */
  onSubmit,
  uploadProofs,
  releaseProof,
  discardProofs,
}) {
  const isEdit = Boolean(initial);
  const [draft, setDraft] = useState(() => ({
    activity: initial?.activity || "",
    start_date: initial?.start_date || "",
    end_date: initial?.end_date || "",
    person_responsible: initial?.person_responsible || "",
    actual_date: initial?.actual_date || "",
    status: initial?.status || "pending",
    proofs: Array.isArray(initial?.proofs) ? initial.proofs : [],
  }));
  /* Proofs the row had when the form opened. */
  const [initialProofs] = useState(() =>
    Array.isArray(initial?.proofs) ? initial.proofs : [],
  );
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const update = (patch) => setDraft((prev) => ({ ...prev, ...patch }));

  const days = calcDurationDays(draft.start_date, draft.end_date);
  const invalidRange = draft.start_date && draft.end_date && days === 0;

  const handleUpload = async (e) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = "";
    if (fileList.length === 0) return;
    setError("");
    setUploading(true);
    try {
      const uploaded = await uploadProofs(fileList);
      if (!uploaded) return;
      /* Closed while the upload ran: the files have no row to land on. */
      if (!mountedRef.current) {
        await discardProofs(uploaded);
        return;
      }
      setDraft((prev) => ({ ...prev, proofs: [...prev.proofs, ...uploaded] }));
    } catch (err) {
      if (mountedRef.current) {
        setError(err.message || "Failed to upload proof files");
      }
    } finally {
      if (mountedRef.current) setUploading(false);
    }
  };

  /* A proof uploaded in this form is deleted now; one the row already had
     waits for submit, since Cancel must leave the row whole. */
  const removeProof = (file) => {
    update({ proofs: draft.proofs.filter((proof) => proof !== file) });
    if (!initialProofs.includes(file)) releaseProof(file);
  };

  const cancel = () => {
    draft.proofs
      .filter((file) => !initialProofs.includes(file))
      .forEach((file) => releaseProof(file));
    onCancel();
  };

  const submit = (e) => {
    e.preventDefault();
    if (!draft.activity.trim()) {
      setError("Enter the activity name.");
      return;
    }
    if (invalidRange) {
      setError("The end date cannot be before the start date.");
      return;
    }
    if (draft.status === "completed" && draft.proofs.length === 0) {
      setError(
        "A completed activity needs at least one proof file (PDF, JPG, or PNG).",
      );
      return;
    }
    onSubmit(
      {
        ...draft,
        activity: draft.activity.trim(),
        person_responsible: draft.person_responsible.trim(),
      },
      initialProofs.filter((file) => !draft.proofs.includes(file)),
    );
  };

  return (
    <Modal
      open
      onClose={cancel}
      busy={uploading}
      size="lg"
      title={isEdit ? "Edit Activity" : "Add Activity"}
      description="Each activity is a milestone; its end date is the target date."
      footer={
        <>
          <Button
            variant="secondary"
            onClick={cancel}
            disabled={uploading}
            className="rounded-lg"
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="activity-form"
            disabled={uploading}
            className="rounded-lg"
          >
            {isEdit ? "Save Changes" : "Add Activity"}
          </Button>
        </>
      }
    >
      <form id="activity-form" onSubmit={submit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-subtle px-3 py-2.5 text-sm text-danger">
            <FaExclamationTriangle size={14} className="mt-0.5 shrink-0" />
            {error}
          </div>
        )}

        <div>
          <label htmlFor="activity-name" className={LABEL}>
            Activity / Deliverable <span className="text-danger">*</span>
          </label>
          <input
            id="activity-name"
            type="text"
            autoFocus
            value={draft.activity}
            placeholder="e.g. Develop Training Materials"
            onChange={(e) => update({ activity: e.target.value })}
            className={INPUT}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="activity-start" className={LABEL}>
              Start Date
            </label>
            <input
              id="activity-start"
              type="date"
              value={draft.start_date}
              onChange={(e) => update({ start_date: e.target.value })}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="activity-end" className={LABEL}>
              End / Target Date
            </label>
            <input
              id="activity-end"
              type="date"
              value={draft.end_date}
              min={draft.start_date || undefined}
              onChange={(e) => update({ end_date: e.target.value })}
              className={INPUT}
            />
            <p
              className={`mt-1 text-xs ${
                invalidRange ? "text-danger" : "text-fg-muted"
              }`}
            >
              {invalidRange
                ? "Ends before it starts."
                : days
                  ? `${days} day${days === 1 ? "" : "s"}`
                  : " "}
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="activity-person" className={LABEL}>
            Person Responsible
          </label>
          <input
            id="activity-person"
            type="text"
            value={draft.person_responsible}
            placeholder="Office / person"
            onChange={(e) => update({ person_responsible: e.target.value })}
            className={INPUT}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="activity-status" className={LABEL}>
              Status
            </label>
            <select
              id="activity-status"
              value={draft.status}
              onChange={(e) => update({ status: e.target.value })}
              className={INPUT}
            >
              {MILESTONE_STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="activity-actual" className={LABEL}>
              Actual Date
            </label>
            <input
              id="activity-actual"
              type="date"
              value={draft.actual_date}
              onChange={(e) => update({ actual_date: e.target.value })}
              className={INPUT}
            />
          </div>
        </div>

        {(draft.status === "completed" || draft.proofs.length > 0) && (
          <div>
            <p className={LABEL}>
              Proof of Completion
              {draft.status === "completed" && (
                <span className="text-danger"> *</span>
              )}
            </p>
            {draft.proofs.length > 0 && (
              <ul className="mb-2 space-y-1">
                {draft.proofs.map((file, index) => (
                  <li
                    key={file.key || file.url || index}
                    className="flex items-center gap-1.5 text-xs text-fg-4"
                  >
                    <FaPaperclip size={9} className="shrink-0 text-fg-muted" />
                    <span
                      className="max-w-xs truncate"
                      title={file.name || file.key || ""}
                    >
                      {file.name || "Proof file"}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeProof(file)}
                      className="touch-target text-fg-muted hover:text-danger transition-colors"
                      aria-label={`Remove ${file.name || "proof file"}`}
                    >
                      <FaTimes size={9} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-line-strong px-3 py-1.5 text-xs font-medium text-fg-4 hover:bg-subtle hover:border-gray-400 cursor-pointer transition-colors">
              {uploading ? (
                <FaSpinner size={10} className="animate-spin" />
              ) : (
                <FaPaperclip size={10} />
              )}
              {uploading ? "Uploading…" : "Upload proof"}
              <input
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png"
                className="hidden"
                disabled={uploading}
                onChange={handleUpload}
              />
            </label>
          </div>
        )}
      </form>
    </Modal>
  );
}
