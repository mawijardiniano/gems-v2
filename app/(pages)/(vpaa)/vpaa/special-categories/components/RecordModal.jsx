"use client";

import { useEffect, useState } from "react";
import {
  FiAlertTriangle,
  FiCheckCircle,
  FiDownload,
  FiExternalLink,
  FiFileText,
  FiInfo,
  FiLoader,
  FiPaperclip,
  FiTrash2,
  FiXCircle,
} from "react-icons/fi";
import { useFileUploads } from "@/hooks/useFileUploads";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import {
  downloadPwdConsentPdf,
  downloadPwdFunctionalAssessmentPdf,
  downloadPwdRegistrationPdf,
} from "@/data/lib/pwdFormPdf";
import {
  ANSWERS,
  ANSWER_LABELS,
  CATEGORY_HINTS,
  CATEGORY_KEYS,
  CATEGORY_LABELS,
  DOC_FOLDER,
  MAX_DOCS_PER_CATEGORY,
  PWD_TYPES,
  REMARKS_MAX,
  isComplete,
} from "@/data/lib/specialCategories";
import { fetchJson } from "../../student-status/lib/vpaaShared";
import { CATEGORY_SHORT, fileUrl, statusBadge } from "../lib/categoryShared";

/* Walk-in: the VPAA office records a student's categories directly, after
   seeing the documents in person. It counts as approved at once. */

const inputClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-100";

const blankAnswers = () => ({
  ...Object.fromEntries(CATEGORY_KEYS.map((k) => [k, ""])),
  pwd_type: "",
  num_dependents: "",
});

export default function RecordModal({ open, schoolYears, defaultSchoolYear, onClose, onSaved }) {
  const [studentId, setStudentId] = useState("");
  const [schoolYear, setSchoolYear] = useState("");
  const [answers, setAnswers] = useState(blankAnswers);
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [lookup, setLookup] = useState({ status: "idle", data: null, message: "" });
  /* Scans of what the student brought; uploaded now, saved with the record.
     Closing without saving deletes them. */
  const [documents, setDocuments] = useState([]);
  const uploads = useFileUploads({ rollbackOnUnmount: true });

  /* Starts blank each time it opens. The academic years can load after
     that, so the default fills an empty year then, without wiping what was
     already typed. */
  useEffect(() => {
    if (!open) return;
    setStudentId("");
    setSchoolYear(defaultSchoolYear || "");
    setAnswers(blankAnswers());
    setRemarks("");
    setError("");
    setLookup({ status: "idle", data: null, message: "" });
    setDocuments([]);
    uploads.startSession([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /* Live verification of the typed Student ID for the chosen academic year:
     shows masked identity + college and warns before overwriting an existing
     declaration. */
  useEffect(() => {
    if (!open) return;
    const sid = studentId.trim();
    if (!sid || sid.length < 3 || !schoolYear) {
      setLookup({ status: "idle", data: null, message: "" });
      return;
    }
    let cancelled = false;
    setLookup((prev) => ({ status: "loading", data: prev.data, message: "" }));
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({ student_id: sid, school_year: schoolYear });
      fetchJson(`/api/vpaa/special-categories/lookup?${qs}`)
        .then((res) => {
          if (cancelled) return;
          if (res?.found) {
            setLookup({ status: "found", data: res, message: "" });
          } else {
            setLookup({
              status: "not_found",
              data: res || null,
              message: res?.message || `No student ${sid} found for AY ${schoolYear}.`,
            });
          }
        })
        .catch((err) => {
          if (cancelled) return;
          setLookup({ status: "error", data: null, message: err?.message || "Lookup failed." });
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, studentId, schoolYear]);

  const close = async () => {
    if (saving) return;
    await uploads.rollback();
    onClose?.();
  };

  const docsFor = (category) => documents.filter((d) => d.category === category);

  const addDocuments = async (category, fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (files.length > MAX_DOCS_PER_CATEGORY - docsFor(category).length) {
      setError(`Attach at most ${MAX_DOCS_PER_CATEGORY} documents for ${CATEGORY_LABELS[category]}.`);
      return;
    }
    setError("");
    try {
      const uploaded = await uploads.upload(files, { folder: DOC_FOLDER, label: "Documents", target: category });
      if (!uploaded) return;
      const now = new Date().toISOString();
      setDocuments((prev) => [
        ...prev,
        ...uploaded.map((u) => ({ category, key: u.key, name: u.name, uploaded_at: now })),
      ]);
    } catch (err) {
      setError(err?.message || "Upload failed.");
    }
  };

  const removeDocument = (doc) => {
    uploads.release(doc);
    setDocuments((prev) => prev.filter((d) => d.key !== doc.key));
  };

  useEffect(() => {
    if (open && defaultSchoolYear) setSchoolYear((year) => year || defaultSchoolYear);
  }, [open, defaultSchoolYear]);

  const setAnswer = (key, value) => setAnswers((a) => ({ ...a, [key]: value }));

  const dependentsInvalid =
    answers.soloParent === "yes" && answers.num_dependents !== "" && !/^\d{1,2}$/.test(answers.num_dependents);
  const pwdTypeMissing = answers.pwd === "yes" && !answers.pwd_type;
  const lookupBlocking = lookup.status === "loading" || lookup.status === "not_found";
  const existingDecl = lookup.status === "found" ? lookup.data?.existing || null : null;
  const matchedStudent = lookup.status === "found" ? lookup.data?.student || null : null;
  const canSave =
    studentId.trim() &&
    schoolYear &&
    isComplete(answers) &&
    !dependentsInvalid &&
    !pwdTypeMissing &&
    !lookupBlocking;

  const save = async (e) => {
    e.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetchJson("/api/vpaa/special-categories/record", {
        method: "POST",
        body: JSON.stringify({
          student_id: studentId.trim(),
          school_year: schoolYear,
          answers: {
            ...answers,
            pwd_type: answers.pwd === "yes" ? answers.pwd_type : "",
            num_dependents: answers.soloParent === "yes" ? answers.num_dependents : "",
          },
          remarks: remarks.trim(),
          documents: documents.filter((d) => answers[d.category] === "yes"),
        }),
      });
      /* Documents for categories answered No are dropped, not kept. */
      documents.filter((d) => answers[d.category] !== "yes").forEach((d) => uploads.release(d));
      uploads.syncCurrent(documents.filter((d) => answers[d.category] === "yes").map((d) => d.key));
      await uploads.commit();
      onSaved?.(res?.declaration || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      busy={saving || uploads.isUploading}
      size="lg"
      title="Record walk-in"
      description="For a student who brings their documents to the VPAA office."
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="sc-record" loading={saving} disabled={!canSave || uploads.isUploading}>
            {existingDecl ? "Replace & approve" : "Record as approved"}
          </Button>
        </>
      }
    >
      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-red-100 bg-danger-subtle px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <form id="sc-record" onSubmit={save} className="space-y-5">
        <div className="flex items-start gap-2 rounded-lg bg-secondary-50 px-3 py-2 text-sm text-secondary-800">
          <FiInfo className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            This counts as approved right away and updates the student&apos;s
            profile. It replaces any declaration the student has for that year.
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="sc-rec-id" className="text-sm font-medium text-fg-3">Student ID</label>
            <input
              id="sc-rec-id"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className={inputClass}
              placeholder="e.g. 2024-00100"
              autoComplete="off"
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="sc-rec-year" className="text-sm font-medium text-fg-3">Academic year</label>
            <select
              id="sc-rec-year"
              value={schoolYear}
              onChange={(e) => setSchoolYear(e.target.value)}
              className={inputClass}
              required
            >
              {schoolYears.length === 0 && <option value="">No academic years yet</option>}
              {schoolYears.map((y) => (
                <option key={y} value={y}>
                  AY {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Live Student ID verification banner */}
        {lookup.status === "loading" && (
          <div className="flex items-center gap-2 rounded-lg border border-line-subtle bg-subtle px-3 py-2 text-xs text-fg-muted">
            <FiLoader className="animate-spin shrink-0" aria-hidden="true" />
            <span>Checking student ID for AY {schoolYear}…</span>
          </div>
        )}

        {lookup.status === "not_found" && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-subtle px-3 py-2.5 text-xs text-danger"
          >
            <FiXCircle className="mt-0.5 shrink-0 text-sm" aria-hidden="true" />
            <span>{lookup.message}</span>
          </div>
        )}

        {lookup.status === "found" && matchedStudent && (
          <div
            className={`rounded-xl border p-3 text-xs space-y-2 ${
              existingDecl
                ? "border-warning-border bg-warning-subtle/60"
                : "border-success-border bg-success-subtle/50"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FiCheckCircle
                  className={`shrink-0 text-sm ${existingDecl ? "text-warning" : "text-success"}`}
                  aria-hidden="true"
                />
                <span className="font-semibold text-fg truncate">
                  {matchedStudent.name}
                </span>
                <span className="text-fg-muted tabular-nums">({matchedStudent.student_id})</span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  existingDecl
                    ? "bg-warning-subtle text-warning"
                    : "bg-success-subtle text-success"
                }`}
              >
                {existingDecl ? "Existing declaration" : "Verified · New record"}
              </span>
            </div>

            {(matchedStudent.college || matchedStudent.course || matchedStudent.year_level) && (
              <p className="text-fg-3">
                {[matchedStudent.college, matchedStudent.course, matchedStudent.year_level]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}

            {existingDecl && (
              <div className="flex items-start gap-2 rounded-lg border border-warning-border/80 bg-white/80 px-2.5 py-2 text-warning">
                <FiAlertTriangle className="mt-0.5 shrink-0 text-sm" aria-hidden="true" />
                <div className="space-y-1 min-w-0">
                  <p className="font-semibold">
                    Already has a {statusBadge(existingDecl.status).label.toLowerCase()} declaration for AY {schoolYear}.
                  </p>
                  <p className="text-fg-3">
                    {existingDecl.declared?.length > 0
                      ? `Declared: ${existingDecl.declared.map((k) => CATEGORY_SHORT[k] || k).join(", ")}`
                      : "Declared: None"}
                    {existingDecl.doc_count > 0 ? ` · ${existingDecl.doc_count} attached doc${existingDecl.doc_count === 1 ? "" : "s"}` : ""}
                    {existingDecl.has_pwd_form ? " · PWD Form encoded" : ""}
                  </p>
                  <p className="text-fg-muted">
                    Saving will replace this declaration (existing documents for categories kept as Yes are preserved).
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        <fieldset className="space-y-3 border-t border-line-subtle pt-4">
          <legend className="text-sm font-semibold text-fg">Categories</legend>
          {CATEGORY_KEYS.map((key) => (
            <div key={key} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span id={`sc-rec-${key}-label`} className="text-sm text-fg">{CATEGORY_LABELS[key]}</span>
                <div role="radiogroup" aria-labelledby={`sc-rec-${key}-label`} className="flex flex-wrap gap-1.5">
                  {ANSWERS.map((value) => {
                    const checked = answers[key] === value;
                    return (
                      <label
                        key={value}
                        className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-secondary-200 ${
                          checked
                            ? "border-secondary-600 bg-secondary-600 text-white"
                            : "border-line bg-white text-fg-3 hover:border-secondary-300"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`sc-rec-${key}`}
                          value={value}
                          checked={checked}
                          onChange={() => setAnswer(key, value)}
                          className="sr-only"
                        />
                        {ANSWER_LABELS[value]}
                      </label>
                    );
                  })}
                </div>
              </div>
              {key === "pwd" && answers.pwd === "yes" && (
                <div className="space-y-3 pl-0 sm:pl-4">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="sc-rec-pwdtype" className="text-xs font-medium text-fg-3">Type of disability</label>
                    <select
                      id="sc-rec-pwdtype"
                      value={answers.pwd_type}
                      onChange={(e) => setAnswer("pwd_type", e.target.value)}
                      className={inputClass}
                      aria-invalid={pwdTypeMissing || undefined}
                    >
                      <option value="">Choose…</option>
                      {PWD_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="rounded-lg border border-secondary-200 bg-secondary-50/60 p-2.5 space-y-2">
                    <p className="text-xs font-medium text-secondary-800">
                      PWD Forms (PDF) — download blank copies now, or encode the full PWD Form right after saving.
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => downloadPwdConsentPdf({}, "PWD_Consent_Form.pdf")}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-medium text-fg-3 hover:bg-subtle transition"
                      >
                        <FiDownload aria-hidden="true" />
                        Consent Form (PDF)
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadPwdRegistrationPdf({}, "PWD_Registration_Form.pdf")}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-medium text-fg-3 hover:bg-subtle transition"
                      >
                        <FiDownload aria-hidden="true" />
                        PWD Form (PDF)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadPwdFunctionalAssessmentPdf("PWD_Functional_Assessment_Form.pdf")
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-medium text-fg-3 hover:bg-subtle transition"
                      >
                        <FiDownload aria-hidden="true" />
                        Functional Assessment (PDF)
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {key === "soloParent" && answers.soloParent === "yes" && (
                <div className="flex flex-col gap-1.5 pl-0 sm:pl-4">
                  <label htmlFor="sc-rec-deps" className="text-xs font-medium text-fg-3">Number of dependents (optional)</label>
                  <input
                    id="sc-rec-deps"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max="99"
                    value={answers.num_dependents}
                    onChange={(e) => setAnswer("num_dependents", e.target.value.trim())}
                    aria-invalid={dependentsInvalid || undefined}
                    className={inputClass}
                  />
                  {dependentsInvalid && <p className="text-xs text-danger">Enter a whole number from 0 to 99.</p>}
                </div>
              )}
              {answers[key] === "yes" && (
                <div className="flex flex-col gap-1.5 pl-0 sm:pl-4">
                  <span className="text-xs font-medium text-fg-3">
                    Documents <span className="font-normal text-fg-muted">(optional: {CATEGORY_HINTS[key]})</span>
                  </span>
                  {docsFor(key).length > 0 && (
                    <ul className="space-y-1.5">
                      {docsFor(key).map((doc) => (
                        <li key={doc.key} className="flex items-center gap-2 rounded-lg border border-line-subtle bg-surface-2 px-3 py-1.5">
                          <FiFileText className="shrink-0 text-fg-muted" aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate text-sm text-fg" title={doc.name}>{doc.name}</span>
                          <a
                            href={fileUrl(doc)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-secondary-700 hover:underline"
                            aria-label={`View ${doc.name} (opens in a new tab)`}
                          >
                            View <FiExternalLink aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() => removeDocument(doc)}
                            className="rounded-md p-1 text-danger hover:bg-danger-subtle"
                            aria-label={`Remove ${doc.name}`}
                          >
                            <FiTrash2 aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {docsFor(key).length < MAX_DOCS_PER_CATEGORY && (
                    <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-secondary-700 hover:bg-surface-2 focus-within:ring-2 focus-within:ring-secondary-200">
                      <FiPaperclip aria-hidden="true" />
                      {uploads.isUploadingTarget(key) ? "Uploading..." : "Attach document"}
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.jpg,.jpeg,.png"
                        className="sr-only"
                        disabled={uploads.isUploadingTarget(key)}
                        aria-label={`Attach a document for ${CATEGORY_LABELS[key]}`}
                        onChange={(e) => {
                          addDocuments(key, e.target.files);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                </div>
              )}
            </div>
          ))}
          {!isComplete(answers) && (
            <p className="text-xs text-fg-muted">Answer every category to record.</p>
          )}
        </fieldset>

        <div className="flex flex-col gap-1.5 border-t border-line-subtle pt-4">
          <label htmlFor="sc-rec-remarks" className="text-sm font-medium text-fg-3">
            Remarks <span className="font-normal text-fg-muted">(optional)</span>
          </label>
          <textarea
            id="sc-rec-remarks"
            rows={2}
            maxLength={REMARKS_MAX}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="e.g. Original PWD ID seen at the office."
            className={inputClass}
          />
        </div>
      </form>
    </Modal>
  );
}
