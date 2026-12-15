"use client";

import { useRef, useState } from "react";
import {
  FiExternalLink,
  FiFileText,
  FiImage,
  FiLoader,
  FiTrash2,
  FiUpload,
} from "react-icons/fi";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/useConfirm";
import {
  deleteUploadedFiles,
  readJson,
  uploadFiles,
  validateFiles,
} from "@/data/lib/uploadClient";
import {
  MAX_UPLOAD_FILE_BYTES,
  UPLOAD_FOLDER_RULES,
  describeExtensions,
  extensionOf,
} from "@/data/lib/uploadRules";
import { ATTENDANCE_HARDCOPY_FOLDER } from "@/data/lib/eventFileKeys";

const ALLOWED = UPLOAD_FOLDER_RULES[ATTENDANCE_HARDCOPY_FOLDER];

/* Files are served through the session-checked proxy, never a storage URL. */
const fileUrl = (key) => `/api/files/proxy?key=${encodeURIComponent(key)}`;

const uploadedOn = (value) => {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
};

/**
 * Scans or photos of the event's handwritten attendance sheet, for when the
 * participants signed on paper instead of using the QR form. Each upload is
 * saved onto the event at once; removing one deletes the file.
 *
 * `files` is event.attendance_hardcopies; `onChange(list)` receives the
 * event's list as saved after every change.
 */
export default function AttendanceHardcopyCard({
  eventId,
  files = [],
  onChange,
  onToast,
}) {
  const [uploading, setUploading] = useState(false);
  const [removingKey, setRemovingKey] = useState(null);
  const [error, setError] = useState("");
  const inputRef = useRef(null);
  const { confirm, confirmDialog } = useConfirm();

  const list = Array.isArray(files) ? files : [];
  const endpoint = `/api/events/${eventId}/attendance-hardcopy`;

  const handlePick = async (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = "";
    if (picked.length === 0) return;
    setError("");

    const problem = validateFiles(picked, {
      folder: ATTENDANCE_HARDCOPY_FOLDER,
      maxBytes: MAX_UPLOAD_FILE_BYTES,
      label: "Attendance sheet",
    });
    if (problem) {
      setError(problem);
      return;
    }

    setUploading(true);
    let uploaded = [];
    try {
      uploaded = await uploadFiles(picked, ATTENDANCE_HARDCOPY_FOLDER);
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: uploaded }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || "Unable to save the file.");
      onChange?.(Array.isArray(data.data) ? data.data : list);
      onToast?.(
        uploaded.length === 1
          ? "Attendance sheet uploaded."
          : `${uploaded.length} attendance sheet files uploaded.`,
      );
    } catch (err) {
      /* Nothing points at uploads the event refused; don't leave them. */
      if (uploaded.length) await deleteUploadedFiles(uploaded);
      setError(err.message || "Unable to upload the attendance sheet.");
    } finally {
      setUploading(false);
    }
  };

  const remove = async (file) => {
    const ok = await confirm({
      title: "Remove this attendance sheet?",
      message: `${file.name || "This file"} will be deleted from the event.`,
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    setError("");
    setRemovingKey(file.key);
    try {
      const res = await fetch(endpoint, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: file.key }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.message || "Unable to remove the file.");
      onChange?.(Array.isArray(data.data) ? data.data : list);
      onToast?.("Attendance sheet removed.");
    } catch (err) {
      setError(err.message || "Unable to remove the attendance sheet.");
    } finally {
      setRemovingKey(null);
    }
  };

  return (
    <div className="rounded-xl border border-line-subtle bg-white p-4 space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary-50 text-secondary-600">
            <FiFileText size={18} />
          </span>
          <div>
            <p className="text-sm font-semibold text-fg">
              Handwritten Attendance Sheet
              {list.length > 0 && (
                <span className="ml-1.5 font-normal text-fg-muted">
                  ({list.length})
                </span>
              )}
            </p>
            <p className="text-xs text-fg-muted">
              Participants signed on paper? Upload a scan or photo of each page
              ({describeExtensions(ALLOWED)}, up to 25 MB each).
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="!py-2 !px-4 !text-sm !rounded-lg shrink-0 inline-flex items-center justify-center gap-2"
        >
          {uploading ? (
            <FiLoader className="animate-spin" size={14} />
          ) : (
            <FiUpload size={14} />
          )}
          {uploading ? "Uploading…" : "Upload Hardcopy"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ALLOWED.join(",")}
          className="hidden"
          onChange={handlePick}
        />
      </div>

      {error && <p className="text-xs text-danger">{error}</p>}

      {list.length > 0 && (
        <ul className="divide-y divide-line-subtle rounded-lg border border-line-subtle">
          {list.map((file) => {
            const isPdf = extensionOf(file.name || file.key) === ".pdf";
            const Icon = isPdf ? FiFileText : FiImage;
            const date = uploadedOn(file.uploaded_at);
            return (
              <li
                key={file.key}
                className="flex items-center justify-between gap-3 px-3 py-2"
              >
                <a
                  href={fileUrl(file.key)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-w-0 items-center gap-2 text-sm text-secondary-700 hover:underline"
                >
                  <Icon size={14} className="shrink-0 text-fg-muted" />
                  <span className="truncate">{file.name || "Attendance sheet"}</span>
                  <FiExternalLink size={11} className="shrink-0" />
                </a>
                <div className="flex shrink-0 items-center gap-3">
                  {date && (
                    <span className="hidden text-xs text-fg-muted sm:inline">
                      {date}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(file)}
                    disabled={removingKey === file.key}
                    aria-label={`Remove ${file.name || "attendance sheet"}`}
                    className="touch-target text-fg-muted transition-colors hover:text-danger disabled:opacity-50"
                  >
                    {removingKey === file.key ? (
                      <FiLoader className="animate-spin" size={13} />
                    ) : (
                      <FiTrash2 size={13} />
                    )}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {confirmDialog}
    </div>
  );
}
