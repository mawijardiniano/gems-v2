"use client";

import { saveErrorMessage, toastDuration } from "../../components/saveError";

import { useCallback, useEffect, useMemo, useState } from "react";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import { useFileUploads } from "@/hooks/useFileUploads";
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
  STATUS_LABELS,
  declaredCategories,
  isComplete,
} from "@/data/lib/specialCategories";
import {
  FaCheckCircle,
  FaTimes,
  FaSave,
  FaPaperPlane,
  FaUserShield,
  FaWheelchair,
  FaUserFriends,
  FaHandHoldingHeart,
  FaChild,
  FaBriefcase,
  FaPaperclip,
  FaFileAlt,
  FaFilePdf,
  FaExternalLinkAlt,
  FaTrash,
  FaHourglassHalf,
  FaTimesCircle,
  FaEdit,
  FaInfoCircle,
  FaHistory,
} from "react-icons/fa";
import {
  downloadPwdConsentPdf,
  downloadPwdRegistrationPdf,
} from "@/data/lib/pwdFormPdf";

const CATEGORY_ICONS = {
  pwd: <FaWheelchair />,
  soloParent: <FaUserFriends />,
  indigent: <FaHandHoldingHeart />,
  childOfSoloParent: <FaChild />,
  workingStudent: <FaBriefcase />,
};

const HISTORY_LABELS = {
  submitted: "Submitted for validation",
  approved: "Approved by the VPAA office",
  rejected: "Rejected by the VPAA office",
  recorded: "Recorded by the VPAA office",
  updated: "Updated",
};

const EMPTY_ANSWERS = {
  pwd: "",
  pwd_type: "",
  soloParent: "",
  num_dependents: "",
  indigent: "",
  childOfSoloParent: "",
  workingStudent: "",
};

const fileUrl = (doc) =>
  doc?.url || `/api/files/proxy?key=${encodeURIComponent(doc?.key || "")}`;

const formatDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

const formatDateTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

function Toast({ message, type, visible }) {
  if (!visible) return null;
  return (
    <div className="fixed bottom-6 right-6 z-[60] animate-slide-up">
      <div className={`flex items-center gap-3 px-6 py-4 rounded-xl shadow-lg border ${
        type === "success"
          ? "bg-success-subtle border-success-border text-success"
          : "bg-danger-subtle border-danger-border text-danger"
      }`}>
        {type === "success" ? (
          <FaCheckCircle className="text-emerald-500 shrink-0 text-lg" />
        ) : (
          <FaTimes className="text-danger shrink-0 text-lg" />
        )}
        <p className="text-sm font-semibold">{message}</p>
      </div>
    </div>
  );
}

/* The declaration's state, at the top of the page. */
function StatusCard({ declaration, schoolYear, onUpdate, canUpdate }) {
  const status = declaration?.status || null;

  const look = {
    none: {
      icon: <FaInfoCircle />,
      tone: "bg-secondary-50 border-secondary-200 text-secondary-800",
      iconTone: "bg-secondary-100 text-secondary-700",
      title: "Not declared",
      body: `You have not declared your special categories for academic year ${schoolYear}. Answer each one below, attach supporting documents where you can, then submit for validation.`,
    },
    draft: {
      icon: <FaEdit />,
      tone: "bg-secondary-50 border-secondary-200 text-secondary-800",
      iconTone: "bg-secondary-100 text-secondary-700",
      title: STATUS_LABELS.draft,
      body: "Your answers are saved as a draft. The VPAA office sees them only after you submit.",
    },
    submitted: {
      icon: <FaHourglassHalf />,
      tone: "bg-amber-50 border-amber-200 text-amber-900",
      iconTone: "bg-amber-100 text-amber-700",
      title: STATUS_LABELS.submitted,
      body: `Submitted on ${formatDate(declaration?.submitted_at) || "—"}. The VPAA office is reviewing your declaration; you cannot change it until they decide.`,
    },
    approved: {
      icon: <FaCheckCircle />,
      tone: "bg-success-subtle border-success-border text-success",
      iconTone: "bg-emerald-100 text-emerald-700",
      title: STATUS_LABELS.approved,
      body: declaration?.recorded_directly
        ? `Recorded by the VPAA office on ${formatDate(declaration?.reviewed_at) || "—"}. These answers now count in reports.`
        : `Approved on ${formatDate(declaration?.reviewed_at) || "—"}. These answers now count in reports.`,
    },
    rejected: {
      icon: <FaTimesCircle />,
      tone: "bg-danger-subtle border-danger-border text-danger",
      iconTone: "bg-red-100 text-red-700",
      title: STATUS_LABELS.rejected,
      body: `Rejected on ${formatDate(declaration?.reviewed_at) || "—"}. Fix what the VPAA office asked for, then submit again.`,
    },
  }[status || "none"];

  return (
    <div className={`mb-8 rounded-xl border p-5 ${look.tone}`} role="status">
      <div className="flex flex-col sm:flex-row sm:items-start gap-4">
        <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-lg shrink-0 ${look.iconTone}`}>
          {look.icon}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wider opacity-80">
            Academic year {schoolYear}
          </p>
          <p className="text-lg font-semibold mt-0.5">{look.title}</p>
          <p className="text-sm mt-1">{look.body}</p>
          {status === "rejected" && declaration?.review_remarks && (
            <p className="mt-3 rounded-lg bg-white/70 px-4 py-3 text-sm text-fg">
              <span className="font-semibold">Reason: </span>
              {declaration.review_remarks}
            </p>
          )}
        </div>
        {canUpdate && (
          <div className="shrink-0">
            <Button variant="secondary" onClick={onUpdate}>
              <FaEdit className="text-xs" />
              {status === "rejected" ? "Update and resubmit" : "Update"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function SpecialCategoriesContent() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [schoolYear, setSchoolYear] = useState("");
  const [eligible, setEligible] = useState(true);
  const [declaration, setDeclaration] = useState(null);

  const [answers, setAnswers] = useState(EMPTY_ANSWERS);
  const [documents, setDocuments] = useState([]);
  const [remarks, setRemarks] = useState("");
  /* An approved or rejected declaration opens read-only; Update unlocks it. */
  const [unlocked, setUnlocked] = useState(false);

  const [saving, setSaving] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: "", type: "success" });

  const uploads = useFileUploads({ rollbackOnUnmount: true });

  const showToast = (message, type = "success") => {
    setToast({ visible: true, message, type });
    setTimeout(() => setToast((t) => ({ ...t, visible: false })), toastDuration(type));
  };

  /* The form starts over from a saved declaration (or from nothing). */
  const loadForm = useCallback(
    (decl) => {
      setDeclaration(decl || null);
      setAnswers({ ...EMPTY_ANSWERS, ...(decl?.answers || {}) });
      const docs = Array.isArray(decl?.documents) ? decl.documents : [];
      setDocuments(docs);
      setRemarks(decl?.remarks || "");
      setUnlocked(false);
      uploads.startSession(docs.map((d) => d.key));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/special-categories", { credentials: "include" });
        if (res.status === 403) {
          if (!active) return;
          setEligible(false);
          setLoadError(await saveErrorMessage(res, "Special Categories are for students."));
          return;
        }
        if (!res.ok) throw new Error(await saveErrorMessage(res, "Could not load your special categories."));
        const body = await res.json();
        if (!active) return;
        setSchoolYear(body.school_year || "");
        setEligible(body.eligible !== false);
        loadForm(body.declaration);
      } catch (err) {
        if (active) setLoadError(err?.message || "Could not load your special categories.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadForm]);

  /* The lifecycle tracks which keys the form still holds, so a save deletes
     the ones dropped and leaving the page deletes unsaved uploads. */
  useEffect(() => {
    uploads.syncCurrent(documents.map((d) => d.key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documents]);

  const status = declaration?.status || null;
  const editable =
    eligible &&
    status !== "submitted" &&
    (status === null || status === "draft" || unlocked);

  const setAnswer = (key, value) => {
    setAnswers((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "pwd" && value !== "yes") next.pwd_type = "";
      if (key === "soloParent" && value !== "yes") next.num_dependents = "";
      return next;
    });
  };

  const docsFor = (category) => documents.filter((d) => d.category === category);

  const addDocuments = async (category, fileList) => {
    const room = MAX_DOCS_PER_CATEGORY - docsFor(category).length;
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (files.length > room) {
      showToast(`Attach at most ${MAX_DOCS_PER_CATEGORY} documents for ${CATEGORY_LABELS[category]}.`, "failure");
      return;
    }
    try {
      const uploaded = await uploads.upload(files, {
        folder: DOC_FOLDER,
        label: "Documents",
        target: category,
      });
      if (!uploaded) return;
      const now = new Date().toISOString();
      setDocuments((prev) => [
        ...prev,
        ...uploaded.map((u) => ({
          category,
          key: u.key,
          name: u.name,
          url: `/api/files/proxy?key=${encodeURIComponent(u.key)}`,
          uploaded_at: now,
        })),
      ]);
    } catch (err) {
      showToast(err?.message || "Upload failed.", "failure");
    }
  };

  const removeDocument = (doc) => {
    uploads.release(doc);
    setDocuments((prev) => prev.filter((d) => d.key !== doc.key));
  };

  /* Documents only for the categories still answered Yes. */
  const keptDocuments = useMemo(() => {
    const yes = new Set(declaredCategories(answers));
    return documents.filter((d) => yes.has(d.category));
  }, [documents, answers]);

  const validate = () => {
    if (answers.pwd === "yes" && !answers.pwd_type) return "Choose the type of disability.";
    if (answers.num_dependents && !/^\d{1,2}$/.test(String(answers.num_dependents)))
      return "Number of dependents must be a whole number from 0 to 99.";
    if (remarks.length > REMARKS_MAX) return `Remarks must be at most ${REMARKS_MAX} characters.`;
    return "";
  };

  /* Saves the draft; returns the saved declaration or null. */
  const save = async () => {
    const problem = validate();
    if (problem) {
      showToast(problem, "failure");
      return null;
    }
    const dropped = documents.filter((d) => !keptDocuments.includes(d));
    const res = await fetch("/api/special-categories", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        answers,
        documents: keptDocuments.map(({ category, key, name, uploaded_at }) => ({
          category,
          key,
          name,
          uploaded_at,
        })),
        remarks,
      }),
    });
    if (!res.ok) throw new Error(await saveErrorMessage(res, "Could not save your declaration."));
    const body = await res.json();
    /* Uploads for a category now answered No are no longer on the record. */
    dropped.forEach((doc) => uploads.release(doc));
    uploads.syncCurrent(keptDocuments.map((d) => d.key));
    await uploads.commit();
    return body.declaration || null;
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      const saved = await save();
      if (!saved) return;
      loadForm(saved);
      showToast("Draft saved.");
    } catch (err) {
      showToast(err?.message || "Could not save your declaration.", "failure");
    } finally {
      setSaving(false);
    }
  };

  const openReview = () => {
    if (!isComplete(answers)) {
      showToast("Answer every category (Yes, No or Prefer not to say) before submitting.", "failure");
      return;
    }
    const problem = validate();
    if (problem) {
      showToast(problem, "failure");
      return;
    }
    setReviewOpen(true);
  };

  const handleSubmit = async () => {
    setSaving(true);
    try {
      const saved = await save();
      if (!saved) return;
      const res = await fetch("/api/special-categories/submit", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        loadForm(saved);
        throw new Error(await saveErrorMessage(res, "Could not submit your declaration."));
      }
      const body = await res.json();
      loadForm(body.declaration || saved);
      setReviewOpen(false);
      showToast("Submitted for validation.");
    } catch (err) {
      showToast(err?.message || "Could not submit your declaration.", "failure");
    } finally {
      setSaving(false);
    }
  };

  /* Cancel on an unlocked approved/rejected declaration restores it. */
  const cancelUpdate = async () => {
    await uploads.rollback();
    loadForm(declaration);
  };

  if (loading) {
    return (
      <div className="py-6 px-0 md:px-2 max-w-5xl mx-auto">
        <div className="h-8 w-64 rounded bg-surface-2 animate-pulse mb-4" />
        <div className="h-28 rounded-xl bg-surface-2 animate-pulse mb-6" />
        <div className="h-64 rounded-xl bg-surface-2 animate-pulse" />
      </div>
    );
  }

  const header = (
    <div className="mb-8">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center text-primary-600">
          <FaUserShield />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-fg">Special Categories</h1>
          <p className="text-sm text-fg-muted mt-1">
            Declare the categories that apply to you. The VPAA office validates them; only approved answers count in reports.
          </p>
        </div>
      </div>
    </div>
  );

  if (!eligible || loadError) {
    return (
      <div className="py-6 px-0 md:px-2 max-w-5xl mx-auto">
        {header}
        <div className="rounded-xl border border-line-subtle bg-white p-6 text-sm text-fg-muted" role="alert">
          {loadError || "Special Categories are for students."}
        </div>
      </div>
    );
  }

  const answerLabel = (key) => ANSWER_LABELS[answers[key]] || "Not answered";
  const history = Array.isArray(declaration?.history) ? declaration.history : [];

  return (
    <div className="py-6 px-0 md:px-2 max-w-5xl mx-auto">
      {header}

      <StatusCard
        declaration={declaration}
        schoolYear={schoolYear || "—"}
        canUpdate={(status === "approved" || status === "rejected") && !unlocked}
        onUpdate={() => setUnlocked(true)}
      />

      {/* Categories */}
      <div className="mb-8 space-y-4">
        {CATEGORY_KEYS.map((key) => {
          const docs = docsFor(key);
          const busy = uploads.isUploadingTarget(key);
          const inputId = `docs-${key}`;
          return (
            <section
              key={key}
              aria-labelledby={`cat-${key}`}
              className="bg-white rounded-xl border border-line-subtle p-5 shadow-sm"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-12 h-12 rounded-xl flex items-center justify-center text-lg shrink-0 bg-secondary-50 text-secondary-600">
                    {CATEGORY_ICONS[key]}
                  </div>
                  <div className="min-w-0">
                    <h2 id={`cat-${key}`} className="text-base font-semibold text-fg">
                      {CATEGORY_LABELS[key]}
                    </h2>
                    {!editable && (
                      <p className="text-sm text-fg-muted mt-0.5">{answerLabel(key)}</p>
                    )}
                  </div>
                </div>
                {editable && (
                  <div role="radiogroup" aria-labelledby={`cat-${key}`} className="flex flex-wrap gap-2">
                    {ANSWERS.map((value) => {
                      const selected = answers[key] === value;
                      return (
                        <label
                          key={value}
                          className={`cursor-pointer rounded-lg border px-4 py-2 text-sm font-medium transition focus-within:ring-2 focus-within:ring-secondary-200 ${
                            selected
                              ? "border-secondary-400 bg-secondary-50 text-secondary-800"
                              : "border-line bg-white text-fg hover:bg-surface-2"
                          }`}
                        >
                          <input
                            type="radio"
                            className="sr-only"
                            name={`answer-${key}`}
                            value={value}
                            checked={selected}
                            onChange={() => setAnswer(key, value)}
                          />
                          {ANSWER_LABELS[value]}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {answers[key] === "yes" && (
                <div className="mt-5 border-t border-line-subtle pt-5 space-y-4">
                  {key === "pwd" && (
                    <div className="space-y-4">
                      <div className="max-w-sm">
                        <label htmlFor="pwd_type" className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">
                          Type of disability {editable && <span className="text-red-400">*</span>}
                        </label>
                        {editable ? (
                          <select
                            id="pwd_type"
                            className="w-full rounded-lg border border-line bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-secondary-200 focus:border-secondary-300 transition"
                            value={answers.pwd_type}
                            onChange={(e) => setAnswer("pwd_type", e.target.value)}
                          >
                            <option value="">Select type of disability</option>
                            {PWD_TYPES.map((t) => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                        ) : (
                          <p className="text-sm font-semibold text-fg">{answers.pwd_type || "—"}</p>
                        )}
                      </div>

                      {/* PWD-only downloadable forms (Consent Form + Person With Disability Form) */}
                      <div className="rounded-xl border border-secondary-200 bg-secondary-50/60 p-4 space-y-2.5">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-secondary-800">
                            PWD Forms (PDF)
                          </p>
                          <p className="text-xs text-fg-4 mt-0.5">
                            {declaration?.has_pwd_form
                              ? "Download your PWD Consent Form or your VPAA-encoded Person With Disability Form as PDF."
                              : "Download the PWD Consent Form and Person With Disability Form as PDF. Print, sign the consent form, and bring or upload it for VPAA validation."}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            className="rounded-lg px-3 py-1.5 text-xs"
                            onClick={() => downloadPwdConsentPdf({}, "PWD_Consent_Form.pdf")}
                          >
                            <FaFilePdf className="text-danger" aria-hidden="true" />
                            PWD Consent Form (PDF)
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="rounded-lg px-3 py-1.5 text-xs"
                            onClick={() =>
                              downloadPwdRegistrationPdf(
                                declaration?.pwd_form || {},
                                "PWD_Registration_Form.pdf",
                              )
                            }
                          >
                            <FaFilePdf className="text-danger" aria-hidden="true" />
                            {declaration?.has_pwd_form
                              ? "Person With Disability Form (PDF · Encoded)"
                              : "Person With Disability Form (PDF)"}
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {key === "soloParent" && (
                    <div className="max-w-sm">
                      <label htmlFor="num_dependents" className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">
                        Number of dependents
                      </label>
                      {editable ? (
                        <input
                          id="num_dependents"
                          inputMode="numeric"
                          maxLength={2}
                          className="w-full rounded-lg border border-line bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-secondary-200 focus:border-secondary-300 transition"
                          value={answers.num_dependents}
                          onChange={(e) => setAnswer("num_dependents", e.target.value.replace(/\D/g, "").slice(0, 2))}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-fg">{answers.num_dependents || "—"}</p>
                      )}
                    </div>
                  )}

                  <div>
                    <p className="text-xs font-semibold text-fg-4 uppercase tracking-wider mb-1">
                      Supporting documents
                    </p>
                    {editable && (
                      <p className="text-sm text-fg-muted mb-3">
                        {CATEGORY_HINTS[key]}. Optional, but it helps the VPAA office approve your declaration. PDF, JPG or PNG; up to {MAX_DOCS_PER_CATEGORY}.
                      </p>
                    )}
                    {docs.length > 0 && (
                      <ul className="mb-3 space-y-2">
                        {docs.map((doc) => (
                          <li
                            key={doc.key}
                            className="flex items-center gap-3 rounded-lg border border-line-subtle bg-surface-2 px-3 py-2"
                          >
                            <FaFileAlt className="text-fg-muted shrink-0" aria-hidden="true" />
                            <span className="min-w-0 flex-1 truncate text-sm text-fg" title={doc.name}>
                              {doc.name}
                            </span>
                            <a
                              href={fileUrl(doc)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-sm font-semibold text-secondary-700 hover:underline"
                            >
                              View <FaExternalLinkAlt className="text-[10px]" aria-hidden="true" />
                            </a>
                            {editable && (
                              <button
                                type="button"
                                onClick={() => removeDocument(doc)}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-danger hover:bg-danger-subtle"
                                aria-label={`Remove ${doc.name}`}
                              >
                                <FaTrash className="text-xs" aria-hidden="true" />
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {!editable && docs.length === 0 && (
                      <p className="text-sm text-fg-muted">No documents attached.</p>
                    )}
                    {editable && docs.length < MAX_DOCS_PER_CATEGORY && (
                      <label
                        htmlFor={inputId}
                        className={`inline-flex items-center gap-2 rounded-lg border border-dashed border-line px-4 py-2 text-sm font-medium text-secondary-700 transition hover:bg-secondary-50 ${
                          busy ? "pointer-events-none opacity-60" : "cursor-pointer"
                        }`}
                      >
                        <FaPaperclip className="text-xs" aria-hidden="true" />
                        {busy ? "Uploading..." : "Attach document"}
                        <input
                          id={inputId}
                          type="file"
                          multiple
                          accept=".pdf,.jpg,.jpeg,.png"
                          className="sr-only"
                          disabled={busy}
                          onChange={(e) => {
                            const files = e.target.files;
                            addDocuments(key, files);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Remarks */}
      <div className="mb-8 bg-white rounded-xl border border-line-subtle p-5 shadow-sm">
        <label htmlFor="remarks" className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">
          Remarks for the VPAA office (optional)
        </label>
        {editable ? (
          <>
            <textarea
              id="remarks"
              rows={3}
              maxLength={REMARKS_MAX}
              className="w-full rounded-lg border border-line bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-secondary-200 focus:border-secondary-300 transition"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
            />
            <p className="mt-1 text-right text-xs text-fg-muted">
              {remarks.length}/{REMARKS_MAX}
            </p>
          </>
        ) : (
          <p className="text-sm text-fg whitespace-pre-line">{remarks || "—"}</p>
        )}
      </div>

      {editable && (
        <div className="mb-8 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          {unlocked && (
            <Button variant="secondary" onClick={cancelUpdate} disabled={saving || uploads.isUploading}>
              <FaTimes className="text-xs" /> Cancel
            </Button>
          )}
          <Button variant="secondary" onClick={handleSaveDraft} disabled={saving || uploads.isUploading}>
            <FaSave className="text-xs" />
            {saving ? "Saving..." : "Save draft"}
          </Button>
          <Button onClick={openReview} disabled={saving || uploads.isUploading}>
            <FaPaperPlane className="text-xs" /> Review &amp; submit
          </Button>
        </div>
      )}

      {/* Workflow history */}
      {history.length > 0 && (
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-secondary-50 flex items-center justify-center text-secondary-600">
              <FaHistory />
            </div>
            <h2 className="text-lg font-semibold text-fg">History</h2>
          </div>
          <ol className="relative ml-5 border-l-2 border-line-subtle space-y-5">
            {[...history].reverse().map((entry, i) => (
              <li key={`${entry.action}-${entry.at}-${i}`} className="ml-5">
                <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full bg-secondary-400" aria-hidden="true" />
                <p className="text-sm font-semibold text-fg">
                  {HISTORY_LABELS[entry.action] || entry.action}
                </p>
                <p className="text-xs text-fg-muted">
                  {formatDateTime(entry.at)}
                  {entry.by_name ? ` · ${entry.by_name}` : ""}
                </p>
                {entry.remarks && (
                  <p className="mt-1 text-sm text-fg whitespace-pre-line">{entry.remarks}</p>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Review before submitting */}
      <Modal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        busy={saving}
        size="lg"
        title="Review and submit"
        description={`Academic year ${schoolYear}. After you submit, you cannot change your answers until the VPAA office decides.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReviewOpen(false)} disabled={saving}>
              <FaTimes className="text-xs" /> Back
            </Button>
            <Button onClick={handleSubmit} disabled={saving}>
              <FaPaperPlane className="text-xs" />
              {saving ? "Submitting..." : "Submit for validation"}
            </Button>
          </>
        }
      >
        <div className="max-h-[60vh] overflow-y-auto -mx-6 px-6 py-1">
          <dl className="divide-y divide-line-subtle">
            {CATEGORY_KEYS.map((key) => {
              const docs = answers[key] === "yes" ? docsFor(key) : [];
              return (
                <div key={key} className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                  <dt className="text-sm font-medium text-fg-muted">{CATEGORY_LABELS[key]}</dt>
                  <dd className="sm:col-span-2 text-sm text-fg">
                    <span className="font-semibold">{answerLabel(key)}</span>
                    {key === "pwd" && answers.pwd === "yes" && answers.pwd_type && (
                      <span> · {answers.pwd_type}</span>
                    )}
                    {key === "soloParent" && answers.soloParent === "yes" && answers.num_dependents && (
                      <span> · {answers.num_dependents} dependent{answers.num_dependents === "1" ? "" : "s"}</span>
                    )}
                    {answers[key] === "yes" && (
                      <span className="block text-xs text-fg-muted mt-0.5">
                        {docs.length
                          ? `${docs.length} document${docs.length === 1 ? "" : "s"} attached`
                          : "No documents attached"}
                      </span>
                    )}
                  </dd>
                </div>
              );
            })}
            {remarks && (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                <dt className="text-sm font-medium text-fg-muted">Remarks</dt>
                <dd className="sm:col-span-2 text-sm text-fg whitespace-pre-line">{remarks}</dd>
              </div>
            )}
          </dl>
        </div>
      </Modal>

      <Toast message={toast.message} type={toast.type} visible={toast.visible} />
    </div>
  );
}
