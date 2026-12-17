"use client";

import { useEffect, useState } from "react";
import { FiDownload, FiEdit3, FiExternalLink, FiFileText, FiLock } from "react-icons/fi";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/useConfirm";
import {
  CATEGORY_HINTS,
  CATEGORY_KEYS,
  CATEGORY_LABELS,
  REMARKS_MAX,
} from "@/data/lib/specialCategories";
import {
  downloadPwdConsentPdf,
  downloadPwdFunctionalAssessmentPdf,
  downloadPwdRegistrationPdf,
} from "@/data/lib/pwdFormPdf";
import { fetchJson } from "../../student-status/lib/vpaaShared";
import {
  HISTORY_LABELS,
  answerLabel,
  fileUrl,
  formatDate,
  statusBadge,
} from "../lib/categoryShared";

/* One declaration: the answers with their documents, the student's note,
   the workflow so far and, while it waits, Approve / Reject. Opening it
   decrypts the answers on the server, which logs the read. */

const ANSWER_TONES = {
  yes: "bg-secondary-50 text-secondary-700",
  no: "bg-muted text-fg-3",
  prefer_not: "bg-muted text-fg-3",
};

function CategoryRow({ categoryKey, answers, documents, decl, onOpenPwdForm }) {
  const answer = answers?.[categoryKey] || "";
  const docs = documents.filter((d) => d.category === categoryKey);
  const details = [];
  if (categoryKey === "pwd" && answer === "yes" && answers?.pwd_type) details.push(answers.pwd_type);
  if (categoryKey === "soloParent" && answer === "yes" && answers?.num_dependents)
    details.push(`${answers.num_dependents} dependent${answers.num_dependents === "1" ? "" : "s"}`);
  const idTag = decl?.student_id ? `_${decl.student_id}` : "";
  const pwdForm = decl?.pwd_form || null;

  return (
    <li className="rounded-xl border border-line-subtle p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-fg">{CATEGORY_LABELS[categoryKey]}</p>
          {details.length > 0 && <p className="text-xs text-fg-muted">{details.join(" · ")}</p>}
        </div>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ANSWER_TONES[answer] || "bg-danger-subtle text-danger"}`}>
          {answerLabel(answer)}
        </span>
      </div>
      {categoryKey === "pwd" && answer === "yes" && (
        <div className="mt-2.5 rounded-lg border border-secondary-200 bg-secondary-50/60 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-secondary-800">
              PWD Forms (PDF &amp; Encoding)
            </span>
            {decl?.has_pwd_form && (
              <span className="rounded-full bg-success-subtle px-2 py-0.5 text-xs font-semibold text-success">
                PWD Form Encoded
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {onOpenPwdForm && (
              <button
                type="button"
                onClick={() => onOpenPwdForm(decl)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-secondary-300 bg-white px-2.5 py-1 text-xs font-semibold text-secondary-700 hover:bg-secondary-50 transition"
              >
                <FiEdit3 aria-hidden="true" />
                {decl?.has_pwd_form ? "Edit PWD Form" : "Encode PWD Form"}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                downloadPwdConsentPdf(
                  pwdForm
                    ? {
                        date: pwdForm.form_date,
                        name: [pwdForm.first_name, pwdForm.middle_name, pwdForm.last_name]
                          .filter(Boolean)
                          .join(" "),
                        address: [
                          pwdForm.address?.house_street,
                          pwdForm.address?.barangay,
                          pwdForm.address?.municipality,
                          pwdForm.address?.province,
                        ]
                          .filter(Boolean)
                          .join(", "),
                      }
                    : {},
                  `PWD_Consent_Form${idTag}.pdf`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-medium text-fg-3 hover:bg-subtle transition"
            >
              <FiDownload aria-hidden="true" />
              Consent Form (PDF)
            </button>
            <button
              type="button"
              onClick={() =>
                downloadPwdRegistrationPdf(pwdForm || {}, `PWD_Registration_Form${idTag}.pdf`)
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-medium text-fg-3 hover:bg-subtle transition"
            >
              <FiDownload aria-hidden="true" />
              PWD Form (PDF)
            </button>
            <button
              type="button"
              onClick={() =>
                downloadPwdFunctionalAssessmentPdf(
                  `PWD_Functional_Assessment_Form${idTag}.pdf`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-medium text-fg-3 hover:bg-subtle transition"
            >
              <FiDownload aria-hidden="true" />
              Functional Assessment (PDF)
            </button>
          </div>
        </div>
      )}
      {answer === "yes" && (
        <div className="mt-2 space-y-1.5">
          {docs.length === 0 ? (
            <p className="text-xs text-warning">
              No document attached (usually: {CATEGORY_HINTS[categoryKey]}).
            </p>
          ) : (
            docs.map((d) => (
              <div key={d.key} className="flex items-center justify-between gap-2 rounded-lg bg-subtle px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <FiFileText className="shrink-0 text-fg-muted" aria-hidden="true" />
                  <span className="truncate text-fg">{d.name || "Document"}</span>
                </span>
                <a
                  href={fileUrl(d)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-secondary-700 hover:underline"
                  aria-label={`View ${d.name || "document"} (opens in a new tab)`}
                >
                  View <FiExternalLink aria-hidden="true" />
                </a>
              </div>
            ))
          )}
        </div>
      )}
    </li>
  );
}

function Timeline({ history }) {
  if (!history?.length) return <p className="text-sm text-fg-muted">No activity yet.</p>;
  return (
    <ol className="space-y-3 border-l-2 border-line-subtle pl-4">
      {history.map((h, i) => (
        <li key={`${h.action}-${h.at}-${i}`} className="relative">
          <span
            className={`absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full ${
              h.action === "approved" || h.action === "recorded"
                ? "bg-success-solid"
                : h.action === "rejected"
                  ? "bg-danger-solid"
                  : "bg-secondary-500"
            }`}
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-fg">{HISTORY_LABELS[h.action] || h.action}</p>
          <p className="text-xs text-fg-muted">
            {formatDate(h.at, true)}
            {h.by_name ? ` · ${h.by_name}` : ""}
          </p>
          {h.remarks && <p className="mt-1 text-sm text-fg-3">“{h.remarks}”</p>}
        </li>
      ))}
    </ol>
  );
}

export default function ReviewModal({
  open,
  declarationId,
  refreshKey = 0,
  onClose,
  onReviewed,
  onOpenPwdForm,
}) {
  const { confirm, confirmDialog } = useConfirm();
  const [decl, setDecl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [remarks, setRemarks] = useState("");
  const [remarksError, setRemarksError] = useState("");
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (!open || !declarationId) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setDecl(null);
    setRemarks("");
    setRemarksError("");
    fetchJson(`/api/vpaa/special-categories/${encodeURIComponent(declarationId)}`)
      .then((res) => !cancelled && setDecl(res?.declaration || res))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, declarationId, refreshKey]);

  const pending = decl?.status === "submitted";

  const decide = async (decision) => {
    if (!decl || busy) return;
    const text = remarks.trim();
    if (decision === "reject" && !text) {
      setRemarksError("Write the reason for rejecting, so the student knows what to fix.");
      return;
    }
    setRemarksError("");
    const ok = await confirm(
      decision === "approve"
        ? {
            title: "Approve this declaration?",
            message:
              "The approved answers are written to the student's profile and count in reports.",
            confirmLabel: "Approve",
            tone: "primary",
          }
        : {
            title: "Reject this declaration?",
            message: "The student sees your remarks and can update and resubmit.",
            confirmLabel: "Reject",
            tone: "danger",
          },
    );
    if (!ok) return;
    setBusy(decision);
    setError("");
    try {
      await fetchJson(`/api/vpaa/special-categories/${encodeURIComponent(decl.id)}/review`, {
        method: "POST",
        body: JSON.stringify({ decision, remarks: text }),
      });
      onReviewed?.(decision);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const badge = statusBadge(decl?.status);
  const subtitle = decl
    ? [decl.student_id, decl.name, decl.college, decl.school_year && `AY ${decl.school_year}`]
        .filter(Boolean)
        .join(" · ")
    : "";
  const documents = decl?.documents || [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={Boolean(busy)}
      size="lg"
      title={pending ? "Review declaration" : "Declaration"}
      description={subtitle || undefined}
      footer={
        pending ? (
          <>
            <Button variant="secondary" onClick={onClose} disabled={Boolean(busy)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => decide("reject")} loading={busy === "reject"} disabled={Boolean(busy)}>
              Reject
            </Button>
            <Button onClick={() => decide("approve")} loading={busy === "approve"} disabled={Boolean(busy)}>
              Approve
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-red-100 bg-danger-subtle px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {loading && <p className="py-6 text-center text-sm text-fg-muted">Loading…</p>}
      {decl && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge.className}`}>{badge.label}</span>
            {decl.recorded_directly && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-fg-3">Walk-in record</span>
            )}
            {decl.submitted_at && <span className="text-fg-muted">Submitted {formatDate(decl.submitted_at, true)}</span>}
            {decl.reviewed_at && <span className="text-fg-muted">· Reviewed {formatDate(decl.reviewed_at, true)}</span>}
          </div>

          {decl.status === "rejected" && decl.review_remarks && (
            <div className="rounded-xl border border-red-100 bg-danger-subtle px-4 py-3 text-sm text-danger">
              <p className="font-semibold">Reason for rejection</p>
              <p className="mt-0.5">{decl.review_remarks}</p>
            </div>
          )}

          <section className="space-y-2">
            <div className="flex items-center gap-2">
              <FiLock className="text-secondary-600" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-fg">Declared categories</h3>
            </div>
            <ul className="space-y-2">
              {CATEGORY_KEYS.map((key) => (
                <CategoryRow
                  key={key}
                  categoryKey={key}
                  answers={decl.answers || {}}
                  documents={documents}
                  decl={decl}
                  onOpenPwdForm={onOpenPwdForm}
                />
              ))}
            </ul>
          </section>

          {decl.remarks && (
            <section className="space-y-1">
              <h3 className="text-sm font-semibold text-fg">Student&apos;s note</h3>
              <p className="rounded-lg bg-subtle px-3 py-2 text-sm text-fg-3">{decl.remarks}</p>
            </section>
          )}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-fg">Workflow</h3>
            <Timeline history={decl.history} />
          </section>

          {pending && (
            <section className="space-y-1.5 border-t border-line-subtle pt-4">
              <label htmlFor="sc-review-remarks" className="text-sm font-semibold text-fg">
                Remarks <span className="font-normal text-fg-muted">(required to reject)</span>
              </label>
              <textarea
                id="sc-review-remarks"
                rows={3}
                maxLength={REMARKS_MAX}
                value={remarks}
                onChange={(e) => {
                  setRemarks(e.target.value);
                  if (remarksError) setRemarksError("");
                }}
                aria-invalid={Boolean(remarksError) || undefined}
                aria-describedby={remarksError ? "sc-review-remarks-error" : undefined}
                placeholder="e.g. The PWD ID is unreadable. Upload a clearer copy."
                className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-100"
              />
              <div className="flex justify-between gap-2 text-xs">
                <span id="sc-review-remarks-error" className="text-danger">
                  {remarksError}
                </span>
                <span className="text-fg-muted tabular-nums">
                  {remarks.length}/{REMARKS_MAX}
                </span>
              </div>
            </section>
          )}
        </div>
      )}
      {confirmDialog}
    </Modal>
  );
}
