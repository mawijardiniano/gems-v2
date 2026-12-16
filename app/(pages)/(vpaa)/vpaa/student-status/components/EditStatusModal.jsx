"use client";

import { useEffect, useState } from "react";
import { FiLock } from "react-icons/fi";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import {
  ENROLLMENT_STATUSES,
  SCHOLARSHIPS,
  YES_NO,
  fetchJson,
  termLabel,
} from "../lib/vpaaShared";

/* Edit one student's statuses for a term. Opening it reads the record
   (the server decrypts only solo parent and dependents, and logs the read). */

const selectClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-100";

function Field({ id, label, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-fg-3">
        {label}
      </label>
      {children}
    </div>
  );
}

function ChoiceSelect({ id, value, onChange, options, emptyLabel = "Not recorded" }) {
  return (
    <select id={id} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{emptyLabel}</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

const soloToValue = (v) => (v === true ? "Yes" : v === false ? "No" : "");
const valueToSolo = (v) => (v === "Yes" ? true : v === "No" ? false : null);

export default function EditStatusModal({ open, profileId, term, onClose, onSaved }) {
  const [student, setStudent] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !profileId || !term) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setStudent(null);
    setForm(null);
    const qs = new URLSearchParams({ school_year: term.school_year, semester: term.semester });
    fetchJson(`/api/vpaa/students/${encodeURIComponent(profileId)}?${qs}`)
      .then(({ student: s }) => {
        if (cancelled) return;
        setStudent(s);
        setForm({
          isScholar: s?.isScholar || "",
          scholarship_name: s?.scholarship_name || "",
          isWorkingStudent: s?.isWorkingStudent || "",
          enrollment_status: s?.enrollment_status || "",
          isFirstGen: s?.isFirstGen || "",
          soloParent: soloToValue(s?.isSoloParent),
          num_dependents: s?.num_dependents || "",
        });
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, profileId, term]);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const dependentsInvalid = form && form.num_dependents !== "" && !/^\d{1,2}$/.test(form.num_dependents);

  const save = async (e) => {
    e.preventDefault();
    if (!form || saving || dependentsInvalid) return;
    setSaving(true);
    setError("");
    try {
      const { student: saved } = await fetchJson(
        `/api/vpaa/students/${encodeURIComponent(profileId)}`,
        {
          method: "PUT",
          body: JSON.stringify({
            school_year: term.school_year,
            semester: term.semester,
            term: {
              isScholar: form.isScholar,
              scholarship_name: form.isScholar === "Yes" ? form.scholarship_name : "",
              isWorkingStudent: form.isWorkingStudent,
              enrollment_status: form.enrollment_status,
            },
            isFirstGen: form.isFirstGen,
            sensitive: {
              isSoloParent: valueToSolo(form.soloParent),
              num_dependents: form.num_dependents,
            },
          }),
        },
      );
      onSaved?.(saved || student);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const subtitle = student
    ? [student.student_id, student.name, [student.college, student.course].filter(Boolean).join(" · "), student.year_level]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="lg"
      title="Edit student status"
      description={subtitle || undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="vpaa-edit-status"
            loading={saving}
            disabled={!form || loading || dependentsInvalid}
          >
            Save changes
          </Button>
        </>
      }
    >
      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-red-100 bg-danger-subtle px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {loading && <p className="py-6 text-center text-sm text-fg-muted">Loading…</p>}
      {form && (
        <form id="vpaa-edit-status" onSubmit={save} className="space-y-5">
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-fg">This term</h3>
              <span className="text-xs text-fg-muted">{termLabel(term)}</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="vpaa-scholar" label="Scholar">
                <ChoiceSelect id="vpaa-scholar" value={form.isScholar} onChange={set("isScholar")} options={YES_NO} />
              </Field>
              {form.isScholar === "Yes" && (
                <Field id="vpaa-scholarship" label="Scholarship">
                  <ChoiceSelect
                    id="vpaa-scholarship"
                    value={form.scholarship_name}
                    onChange={set("scholarship_name")}
                    options={SCHOLARSHIPS}
                  />
                </Field>
              )}
              <Field id="vpaa-working" label="Working student">
                <ChoiceSelect id="vpaa-working" value={form.isWorkingStudent} onChange={set("isWorkingStudent")} options={YES_NO} />
              </Field>
              <Field id="vpaa-enrollment" label="Enrollment status">
                <ChoiceSelect
                  id="vpaa-enrollment"
                  value={form.enrollment_status}
                  onChange={set("enrollment_status")}
                  options={ENROLLMENT_STATUSES}
                />
              </Field>
            </div>
          </section>

          <section className="space-y-3 border-t border-line-subtle pt-4">
            <h3 className="text-sm font-semibold text-fg">All terms</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="vpaa-firstgen" label="First-generation college student">
                <ChoiceSelect id="vpaa-firstgen" value={form.isFirstGen} onChange={set("isFirstGen")} options={YES_NO} />
              </Field>
            </div>
          </section>

          <section className="space-y-3 border-t border-line-subtle pt-4">
            <div className="flex items-center gap-2">
              <FiLock className="text-secondary-600" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-fg">Sensitive (encrypted)</h3>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="vpaa-solo" label="Solo parent">
                <ChoiceSelect id="vpaa-solo" value={form.soloParent} onChange={set("soloParent")} options={YES_NO} />
              </Field>
              <Field id="vpaa-dependents" label="Number of dependents">
                <input
                  id="vpaa-dependents"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="99"
                  value={form.num_dependents}
                  onChange={(e) => set("num_dependents")(e.target.value.trim())}
                  aria-invalid={dependentsInvalid || undefined}
                  className={selectClass}
                  placeholder="Not recorded"
                />
              </Field>
            </div>
            {dependentsInvalid && (
              <p className="text-xs text-danger">Enter a whole number from 0 to 99.</p>
            )}
            <p className="text-xs text-fg-muted">
              Stored in the Identity Vault. Each view and save is logged.
            </p>
          </section>
        </form>
      )}
    </Modal>
  );
}
