"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/useConfirm";
import { BULK_FIELDS, SCHOLARSHIPS, fetchJson, termLabel } from "../lib/vpaaShared";

/* Sets one status on every selected student. Sensitive fields are never
   bulk-set: those are recorded one student at a time in Edit. */

const selectClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-100";

export default function BulkTagModal({ open, profileIds, term, onClose, onDone }) {
  const { confirm, confirmDialog } = useConfirm();
  const [field, setField] = useState(BULK_FIELDS[0].key);
  const [value, setValue] = useState("Yes");
  const [scholarship, setScholarship] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setField(BULK_FIELDS[0].key);
      setValue("Yes");
      setScholarship("");
      setError("");
    }
  }, [open]);

  const def = BULK_FIELDS.find((f) => f.key === field) || BULK_FIELDS[0];
  const count = profileIds.length;
  const valueLabel = value === "" ? "Not recorded" : value;

  const apply = async (e) => {
    e.preventDefault();
    if (saving || count === 0) return;
    const ok = await confirm({
      title: `Set ${def.label} to ${valueLabel} for ${count} student${count === 1 ? "" : "s"}?`,
      message:
        field === "isFirstGen"
          ? "First-generation applies to every term of these students."
          : `This changes ${termLabel(term)} only.`,
      confirmLabel: `Update ${count}`,
      tone: "primary",
    });
    if (!ok) return;
    setSaving(true);
    setError("");
    const set = { [field]: value };
    if (field === "isScholar") set.scholarship_name = value === "Yes" ? scholarship : "";
    try {
      const res = await fetchJson("/api/vpaa/students/bulk", {
        method: "POST",
        body: JSON.stringify({
          school_year: term.school_year,
          semester: term.semester,
          profileIds,
          set,
        }),
      });
      onDone?.(res?.updated ?? count);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        busy={saving}
        title="Bulk tag"
        description={`${count} student${count === 1 ? "" : "s"} selected · ${termLabel(term)}`}
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="vpaa-bulk-tag" loading={saving} disabled={count === 0}>
              Apply to {count}
            </Button>
          </>
        }
      >
        {error && (
          <p role="alert" className="mb-4 rounded-lg border border-red-100 bg-danger-subtle px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <form id="vpaa-bulk-tag" onSubmit={apply} className="space-y-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="vpaa-bulk-field" className="text-sm font-medium text-fg-3">
              Status
            </label>
            <select
              id="vpaa-bulk-field"
              className={selectClass}
              value={field}
              onChange={(e) => {
                setField(e.target.value);
                setValue(BULK_FIELDS.find((f) => f.key === e.target.value)?.options[0] || "");
              }}
            >
              {BULK_FIELDS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="vpaa-bulk-value" className="text-sm font-medium text-fg-3">
              Set to
            </label>
            <select id="vpaa-bulk-value" className={selectClass} value={value} onChange={(e) => setValue(e.target.value)}>
              {def.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
              <option value="">Not recorded (clear)</option>
            </select>
          </div>
          {field === "isScholar" && value === "Yes" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="vpaa-bulk-scholarship" className="text-sm font-medium text-fg-3">
                Scholarship
              </label>
              <select
                id="vpaa-bulk-scholarship"
                className={selectClass}
                value={scholarship}
                onChange={(e) => setScholarship(e.target.value)}
              >
                <option value="">Not recorded</option>
                {SCHOLARSHIPS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          )}
          <p className="text-xs text-fg-muted">
            Solo parent and dependents are sensitive and can only be set one
            student at a time, from Edit.
          </p>
        </form>
      </Modal>
      {confirmDialog}
    </>
  );
}
