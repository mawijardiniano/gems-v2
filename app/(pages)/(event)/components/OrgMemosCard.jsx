"use client";

import { useCallback, useEffect, useState } from "react";
import {
  FaFileAlt,
  FaEdit,
  FaExternalLinkAlt,
  FaPlus,
  FaTrash,
} from "react-icons/fa";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/useConfirm";
import {
  MAX_UPLOAD_FILE_BYTES,
  UPLOAD_FOLDER_RULES,
  describeExtensions,
  extensionOf,
} from "@/data/lib/uploadRules";

const FOLDER = "org-issuance";
const ALLOWED = UPLOAD_FOLDER_RULES[FOLDER];

/** "2026-08-01" for an ISO date or Date; "" when empty. */
const toInputDate = (value) => {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};

/** "August 1, 2026"; "—" when empty. */
const toDisplayDate = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      });
};

/* Files are served through the session-checked proxy, never a storage URL. */
const fileUrl = (key) => `/api/files/proxy?key=${encodeURIComponent(key)}`;

/**
 * The memoranda / special orders behind an organizational-structure page for
 * the selected academic year (University Officials, GAD Coordinators).
 *
 * A year can hold several memos: designations change mid-year, and each
 * change comes with a new memo. The newest by effectivity is marked "In force";
 * the older ones stay listed as history. Editors (Admin, GAD Focal Person) can
 * add, edit and remove memos on the active year; everyone else sees them
 * read-only.
 *
 * `scope` is "university-officials", "gad-coordinators" or "gfps".
 *
 * `onChanged(result)` runs after a memo is saved or removed, with the API's
 * response, for pages whose own data depends on the memos (GFPS keeps one
 * committee per memo). `description` and `removeMessage(memo)` replace the
 * default wording where a page needs to say more.
 */
export default function OrgMemosCard({
  scope,
  title,
  academicYear,
  canEdit,
  onToast,
  onChanged,
  description,
  removeMessage,
}) {
  const [memos, setMemos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({});
  const [pendingFile, setPendingFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { confirm, confirmDialog } = useConfirm();

  const load = useCallback(async () => {
    if (!academicYear) return;
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(
        `/api/org-issuances?scope=${encodeURIComponent(scope)}&academic_year=${encodeURIComponent(academicYear)}`,
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setLoadError(json.error || "Failed to load memos");
        setMemos([]);
        return;
      }
      setMemos(Array.isArray(json.data) ? json.data : []);
    } catch {
      setLoadError("Network error");
    } finally {
      setLoading(false);
    }
  }, [scope, academicYear]);

  useEffect(() => {
    load();
  }, [load]);

  const openEditor = (memo) => {
    setEditingId(memo?._id || null);
    setForm({
      number: memo?.number || "",
      subject: memo?.subject || "",
      date: toInputDate(memo?.date),
      effectivity: toInputDate(memo?.effectivity),
      file: memo?.file?.key ? memo.file : null,
    });
    setPendingFile(null);
    setError("");
    setOpen(true);
  };

  const pickFile = (file) => {
    setError("");
    if (!file) return setPendingFile(null);
    if (!ALLOWED.includes(extensionOf(file.name))) {
      setError(`Choose a ${describeExtensions(ALLOWED)} file.`);
      return setPendingFile(null);
    }
    if (file.size > MAX_UPLOAD_FILE_BYTES) {
      setError("The file is larger than 25 MB.");
      return setPendingFile(null);
    }
    setPendingFile(file);
  };

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      let file = form.file || null;
      if (pendingFile) {
        const data = new FormData();
        data.append("file", pendingFile);
        data.append("folder", FOLDER);
        const up = await fetch("/api/upload", { method: "POST", body: data });
        const upJson = await up.json().catch(() => ({}));
        if (!up.ok || !upJson.key) {
          setError(upJson.error || "Upload failed");
          return;
        }
        file = { key: upJson.key, name: pendingFile.name };
      }

      const res = await fetch(
        editingId ? `/api/org-issuances/${editingId}` : "/api/org-issuances",
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scope,
            academic_year: academicYear,
            number: form.number,
            subject: form.subject,
            date: form.date || null,
            effectivity: form.effectivity || null,
            file,
          }),
        },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setError(json.error || "Failed to save the memo or special order");
        return;
      }
      setOpen(false);
      onToast?.("Memo or special order saved.", "success");
      load();
      onChanged?.({ action: editingId ? "update" : "create", ...json });
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (memo) => {
    const ok = await confirm({
      title: "Remove this memo or special order?",
      message:
        removeMessage?.(memo) ||
        `${memo.number || "This memo or special order"} and its attached file will be deleted.`,
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/org-issuances/${memo._id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        onToast?.(json.error || "Failed to remove the memo or special order", "error");
        return;
      }
      onToast?.("Memo or special order removed.", "success");
      load();
      onChanged?.({ action: "remove", ...json });
    } catch {
      onToast?.("Network error", "error");
    }
  };

  const field =
    "w-full border border-line-strong rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-secondary-500 focus:border-secondary-500 outline-none transition";

  return (
    <div className="rounded-2xl border border-line-subtle bg-white px-5 py-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="p-2 rounded-lg bg-secondary-50 text-secondary-600 shrink-0">
            <FaFileAlt className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-fg">{title}</h3>
            <p className="text-xs text-fg-muted mt-0.5">
              {description ||
                `Memorandum or special order for AY ${academicYear}. Add a new memo or special order whenever a designation changes; the latest one is in force.`}
            </p>
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => openEditor(null)}
            className="self-start sm:self-center inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-secondary-600 bg-secondary-50 rounded-lg hover:bg-secondary-100 transition-colors"
          >
            <FaPlus className="h-3 w-3" />
            Add memo or special order
          </button>
        )}
      </div>

      {loading ? (
        <div className="h-10 rounded-xl bg-subtle animate-pulse" />
      ) : loadError ? (
        <p className="text-sm text-danger">{loadError}</p>
      ) : memos.length === 0 ? (
        <p className="text-sm text-fg-muted">No memo or special order recorded for AY {academicYear}.</p>
      ) : (
        <ul className="divide-y divide-line-subtle border border-line-subtle rounded-xl">
          {memos.map((memo, i) => (
            <li
              key={memo._id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5"
            >
              <div className="min-w-0 text-sm">
                <p className="text-fg-2 break-words">
                  <span className="font-medium">{memo.number || "No number recorded"}</span>
                  {memo.date && <> · dated {toDisplayDate(memo.date)}</>}
                  {i === 0 ? (
                    <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-success-subtle text-success border border-success-border">
                      In force
                    </span>
                  ) : (
                    <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-muted text-fg-4 border border-line">
                      Earlier
                    </span>
                  )}
                </p>
                {memo.subject && <p className="text-xs text-fg-3 break-words">{memo.subject}</p>}
                <p className="text-xs text-fg-muted">
                  Effective {toDisplayDate(memo.effectivity)}
                  {memo.file?.key && (
                    <>
                      {" · "}
                      <a
                        href={fileUrl(memo.file.key)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-secondary-700 hover:underline"
                      >
                        {memo.file.name || "View file"}
                        <FaExternalLinkAlt className="h-2.5 w-2.5" />
                      </a>
                    </>
                  )}
                </p>
              </div>
              {canEdit && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditor(memo)}
                    aria-label={`Edit ${memo.number || "memo or special order"}`}
                    className="touch-target inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md border border-line text-fg-4 hover:bg-subtle"
                  >
                    <FaEdit className="h-3 w-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(memo)}
                    aria-label={`Remove ${memo.number || "memo or special order"}`}
                    className="touch-target inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md border border-line text-danger hover:bg-danger-subtle"
                  >
                    <FaTrash className="h-3 w-3" />
                    Remove
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        busy={saving}
        title={editingId ? "Edit memo or special order" : "Add memo or special order"}
        description={`${title} · AY ${academicYear}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-fg-3 mb-1.5">
              Memorandum / Special Order No.
            </label>
            <input
              type="text"
              value={form.number || ""}
              maxLength={120}
              onChange={(e) => setForm((f) => ({ ...f, number: e.target.value }))}
              placeholder="e.g. Memorandum Order No. 45, s. 2026"
              className={field}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-3 mb-1.5">
              Subject <span className="font-normal text-fg-muted">(optional)</span>
            </label>
            <input
              type="text"
              value={form.subject || ""}
              maxLength={300}
              onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
              placeholder="e.g. Amends Memo No. 12 — new coordinator for CBA"
              className={field}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-fg-3 mb-1.5">Date issued</label>
              <input
                type="date"
                value={form.date || ""}
                onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                className={field}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-fg-3 mb-1.5">Effectivity</label>
              <input
                type="date"
                value={form.effectivity || ""}
                onChange={(e) => setForm((f) => ({ ...f, effectivity: e.target.value }))}
                className={field}
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-3 mb-1.5">
              Scanned copy ({describeExtensions(ALLOWED)}, up to 25 MB)
            </label>
            {form.file?.key && !pendingFile && (
              <div className="flex items-center justify-between gap-2 mb-2 text-sm border border-line rounded-xl px-3 py-2">
                <a
                  href={fileUrl(form.file.key)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="truncate text-secondary-700 hover:underline"
                >
                  {form.file.name || "Current file"}
                </a>
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, file: null }))}
                  className="touch-target shrink-0 text-xs px-2 py-1 rounded-md border border-line text-fg-4 hover:bg-subtle"
                >
                  Remove
                </button>
              </div>
            )}
            <input
              type="file"
              accept={ALLOWED.join(",")}
              onChange={(e) => pickFile(e.target.files?.[0] || null)}
              className="block w-full text-sm text-fg-3 file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border-0 file:bg-secondary-50 file:text-secondary-700"
            />
            {form.file?.key && !pendingFile && (
              <p className="mt-1 text-xs text-fg-muted">Choosing a new file replaces the current one.</p>
            )}
          </div>
          {error && (
            <p className="text-sm text-danger bg-danger-subtle border border-danger-border rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}
        </div>
      </Modal>
      {confirmDialog}
    </div>
  );
}
