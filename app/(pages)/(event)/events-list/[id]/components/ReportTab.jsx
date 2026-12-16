"use client";

import { useState } from "react";
import { FiFileText, FiUpload } from "react-icons/fi";
import {
  EMPTY_FILES,
  useAccomplishmentReport,
} from "../hooks/useAccomplishmentReport";
import ReportView from "./report/ReportView";
import ReportForm from "./report/ReportForm";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/useConfirm";

/* Every file key in a report's file set, sorted, to tell whether a draft's
   files differ from where it started. */
const fileKeysOf = (files) =>
  [
    files?.office_memorandum,
    files?.activity_design,
    files?.attendance_sheet,
    ...(files?.photos || []),
    ...(files?.other_attachments || []),
  ]
    .map((f) => f?.key || f?.url)
    .filter(Boolean)
    .sort()
    .join("|");

export default function ReportTab({
  event,
  approvedGuestCount = 0,
  attendedCount = 0,
  /* The event's creator or an Admin may file the report (the API's rule);
     the submitter may also edit it. Everyone else who can open the tab only
     reads it. The tab used to offer Submit to people the API refused, after
     they had uploaded every file. */
  canSubmit = false,
  viewerId = null,
}) {
  const report = useAccomplishmentReport({
    event,
    approvedGuestCount,
    attendedCount,
  });
  const {
    reportLoading,
    loadError,
    fetchReport,
    showReport,
    isEditing,
    setIsEditing,
    form,
    setForm,
    files,
    setFiles,
    setError,
    setSuccess,
    fileLifecycle,
    submitting,
  } = report;
  /* Writing the first report: the form opens in a dialog. Editing uses the
     hook's isEditing. A successful submit sets showReport, which closes it. */
  const [composing, setComposing] = useState(false);
  const { confirm, confirmDialog } = useConfirm();
  const formOpen = isEditing || (composing && showReport === null);

  /* What the old inline Cancel did: uploads from this draft are deleted
     (a file still uploading is deleted when it lands), the form is reset. */
  const discardForm = async () => {
    await fileLifecycle.rollback();
    fileLifecycle.resetSession();
    setIsEditing(false);
    setComposing(false);
    setForm({ narrative: "" });
    setFiles(EMPTY_FILES);
    setError("");
  };

  /* Closing the dialog (X, Escape, backdrop or Cancel) asks first when the
     draft has changed, so a stray click does not throw a narrative away. */
  const requestClose = async () => {
    const startNarrative = isEditing ? showReport?.narrative || "" : "";
    const startFiles = isEditing ? showReport : EMPTY_FILES;
    const changed =
      (form?.narrative || "").trim() !== startNarrative.trim() ||
      fileKeysOf(files) !== fileKeysOf(startFiles);
    if (changed) {
      const ok = await confirm({
        title: isEditing ? "Discard your changes?" : "Discard this report?",
        message:
          "What you typed is lost, and files uploaded in this draft are deleted.",
        confirmLabel: "Discard",
        cancelLabel: "Keep editing",
      });
      if (!ok) return;
    }
    await discardForm();
  };

  const formDialog = (
    <>
      <Modal
        open={formOpen}
        onClose={requestClose}
        busy={submitting}
        size="xl"
        title={isEditing ? "Edit accomplishment report" : "Post-Activity Report"}
        description="Submit the official report for this event"
      >
        <div className="-mx-6 -my-5 max-h-[70vh] overflow-y-auto px-6 py-5">
          <ReportForm report={report} onCancel={requestClose} />
        </div>
      </Modal>
      {confirmDialog}
    </>
  );

  if (reportLoading) {
    return (
      <div className="rounded-2xl border border-line-subtle bg-white p-6 text-sm text-fg-muted" role="status">
        Loading report…
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        className="flex items-center justify-between gap-3 rounded-2xl border border-danger-border bg-danger-subtle px-4 py-3 text-sm text-danger"
        role="alert"
      >
        <span>{loadError}</span>
        <button
          type="button"
          onClick={fetchReport}
          className="shrink-0 rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-danger hover:bg-red-100"
        >
          Retry
        </button>
      </div>
    );
  }

  if (showReport === null && !canSubmit) {
    return (
      <div className="rounded-2xl border border-line-subtle bg-white p-6 text-sm text-fg-muted">
        No accomplishment report has been submitted for this event yet. Only
        the event&apos;s creator or an Admin can submit it.
      </div>
    );
  }

  if (showReport !== null) {
    return (
      <>
        <ReportView report={report} canSubmit={canSubmit} viewerId={viewerId} />
        {formDialog}
      </>
    );
  }

  return (
    <>
      <div className="rounded-xl border border-line-subtle bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary-50 text-secondary-600">
              <FiFileText size={18} />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-fg">
                Post-Activity Report
              </h3>
              <p className="mt-0.5 text-sm text-fg-muted">
                No report has been submitted for this event yet.
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            className="!rounded-lg shrink-0"
            onClick={() => {
              setSuccess("");
              setError("");
              setComposing(true);
            }}
          >
            <FiUpload size={14} />
            Submit Report
          </Button>
        </div>
      </div>
      {formDialog}
    </>
  );
}
