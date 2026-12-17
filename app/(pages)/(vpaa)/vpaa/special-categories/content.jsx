"use client";

import { useCallback, useEffect, useState } from "react";
import { FiAlertCircle, FiEdit3, FiPaperclip, FiUserPlus } from "react-icons/fi";
import Button from "@/components/ui/Button";
import ActionToast, { useActionToast } from "@/components/ActionToast";
import ReviewModal from "./components/ReviewModal";
import RecordModal from "./components/RecordModal";
import PwdFormModal from "./components/PwdFormModal";
import { fetchJson, useVpaaTerms } from "../student-status/lib/vpaaShared";
import {
  CATEGORY_OPTIONS,
  CATEGORY_SHORT,
  QUEUE_TABS,
  formatDate,
  schoolYearsOf,
  statusBadge,
} from "./lib/categoryShared";

/* Special Categories: students declare PWD, solo parent, indigent, child of
   a solo parent and working student per academic year; the VPAA office
   approves or rejects each declaration here. Only approved answers reach the
   profile and the reports. Names arrive masked; drafts never show here. */

const LIMIT = 25;

const selectClass =
  "rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-100";

function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const EMPTY = { rows: [], total: 0, counts: {}, colleges: [] };

export default function SpecialCategories() {
  const { terms, active, error: termsError } = useVpaaTerms();
  const { toast, show: showToast, hide: hideToast } = useActionToast();
  const schoolYears = schoolYearsOf(terms);

  const [tab, setTab] = useState("submitted");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [schoolYear, setSchoolYear] = useState("");
  const [category, setCategory] = useState("");
  const [college, setCollege] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  const [reviewId, setReviewId] = useState(null);
  const [reviewRefresh, setReviewRefresh] = useState(0);
  const [recordOpen, setRecordOpen] = useState(false);
  const [pwdFormTarget, setPwdFormTarget] = useState(null);

  useEffect(() => {
    setPage(1);
  }, [tab, q, schoolYear, category, college]);

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ status: tab, page: String(page), limit: String(LIMIT) });
    if (q) qs.set("q", q);
    if (schoolYear) qs.set("school_year", schoolYear);
    if (category) qs.set("category", category);
    if (college) qs.set("college", college);
    setLoading(true);
    setError("");
    fetchJson(`/api/vpaa/special-categories?${qs}`)
      .then((res) => {
        if (cancelled) return;
        setData({
          rows: res?.rows || [],
          total: res?.total || 0,
          counts: res?.counts || {},
          colleges: res?.colleges || [],
        });
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [tab, q, schoolYear, category, college, page, reload]);

  const refresh = useCallback(() => setReload((n) => n + 1), []);

  const rows = data.rows;
  const pageCount = Math.max(1, Math.ceil(data.total / LIMIT));
  const from = data.total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const to = Math.min(page * LIMIT, data.total);

  const emptyText = loading
    ? "Loading…"
    : tab === "submitted"
      ? "No declarations are waiting for validation."
      : "No declarations match these filters.";

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-fg">Special Categories</h1>
          <p className="mt-1 max-w-2xl text-sm text-fg-muted">
            Validate what students declare: PWD, solo parent, indigent, child
            of a solo parent and working student. Only approved declarations
            count in reports.
          </p>
        </div>
        <Button
          variant="secondary"
          icon={<FiUserPlus aria-hidden="true" />}
          onClick={() => setRecordOpen(true)}
        >
          Record walk-in
        </Button>
      </div>

      <div role="tablist" aria-label="Declaration status" className="flex flex-wrap gap-1 border-b border-line-subtle">
        {QUEUE_TABS.map((t) => {
          const selected = tab === t.value;
          const count = data.counts?.[t.value];
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(t.value)}
              className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                selected
                  ? "border-secondary-600 text-secondary-700"
                  : "border-transparent text-fg-muted hover:text-fg"
              }`}
            >
              {t.label}
              {Number.isFinite(count) && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                    t.value === "submitted" && count > 0
                      ? "bg-warning-subtle text-warning"
                      : "bg-muted text-fg-3"
                  }`}
                >
                  {count.toLocaleString()}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2 rounded-2xl border border-line-subtle bg-white p-3 shadow-sm">
        <label className="sr-only" htmlFor="sc-search">Search by student ID</label>
        <input
          id="sc-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student ID"
          className={`${selectClass} min-w-[180px] flex-1`}
        />
        <label className="sr-only" htmlFor="sc-year">Academic year</label>
        <select id="sc-year" className={selectClass} value={schoolYear} onChange={(e) => setSchoolYear(e.target.value)}>
          <option value="">All academic years</option>
          {schoolYears.map((y) => (
            <option key={y} value={y}>
              AY {y}
              {active?.school_year === y ? " (current)" : ""}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="sc-category">Category</label>
        <select id="sc-category" className={selectClass} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORY_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="sc-college">College</label>
        <select id="sc-college" className={selectClass} value={college} onChange={(e) => setCollege(e.target.value)}>
          <option value="">All colleges</option>
          {data.colleges.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {(termsError || error) && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-100 bg-danger-subtle px-4 py-3 text-sm text-danger">
          <FiAlertCircle className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error || termsError}</span>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-line-subtle bg-white shadow-sm" aria-busy={loading || undefined}>
        <table className="w-full min-w-[960px] text-sm">
          <thead className="bg-subtle text-left text-xs text-fg-muted">
            <tr>
              <th scope="col" className="px-3 py-3 font-medium">Student ID</th>
              <th scope="col" className="px-3 py-3 font-medium">Name</th>
              <th scope="col" className="px-3 py-3 font-medium">College</th>
              <th scope="col" className="px-3 py-3 font-medium">AY</th>
              <th scope="col" className="px-3 py-3 font-medium">Declared</th>
              <th scope="col" className="px-3 py-3 font-medium">Docs</th>
              <th scope="col" className="px-3 py-3 font-medium">Submitted</th>
              <th scope="col" className="px-3 py-3 font-medium">Status</th>
              <th scope="col" className="px-3 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-fg-muted">
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const badge = statusBadge(r.status);
                const declared = r.declared || [];
                return (
                  <tr key={r.id} className="border-t border-line-subtle">
                    <td className="px-3 py-3 font-semibold tabular-nums text-fg">{r.student_id || "—"}</td>
                    <td className="px-3 py-3 text-fg-3">{r.name || "—"}</td>
                    <td className="px-3 py-3 text-fg">{r.college || "—"}</td>
                    <td className="px-3 py-3 tabular-nums text-fg">{r.school_year || "—"}</td>
                    <td className="px-3 py-3">
                      {declared.length === 0 ? (
                        <span className="text-xs text-fg-muted">None declared</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {declared.map((key) => (
                            <span key={key} className="rounded-full bg-secondary-50 px-2 py-0.5 text-xs font-semibold text-secondary-700">
                              {CATEGORY_SHORT[key] || key}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 tabular-nums text-fg">
                      <span className="inline-flex items-center gap-1">
                        <FiPaperclip className="text-fg-muted" aria-hidden="true" />
                        {Number(r.doc_count || 0)}
                        <span className="sr-only"> documents</span>
                      </span>
                    </td>
                    <td className="px-3 py-3 text-fg">{formatDate(r.submitted_at)}</td>
                    <td className="px-3 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge.className}`}>{badge.label}</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {declared.includes("pwd") && (
                          <Button
                            variant="secondary"
                            icon={<FiEdit3 aria-hidden="true" />}
                            onClick={() => setPwdFormTarget({ id: r.id, initial: null })}
                            aria-label={`${r.has_pwd_form ? "Edit" : "Encode"} PWD Form for ${r.student_id || "student"}`}
                          >
                            {r.has_pwd_form ? "PWD Form ✓" : "PWD Form"}
                          </Button>
                        )}
                        <Button
                          variant={r.status === "submitted" ? "primary" : "secondary"}
                          onClick={() => setReviewId(r.id)}
                          aria-label={`${r.status === "submitted" ? "Review" : "View"} ${r.student_id || "declaration"}`}
                        >
                          {r.status === "submitted" ? "Review" : "View"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle px-4 py-3 text-sm text-fg-muted">
          <span>
            Showing {from.toLocaleString()}–{to.toLocaleString()} of {data.total.toLocaleString()} declarations
          </span>
          <span className="flex gap-2">
            <Button variant="secondary" onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || loading}>
              Previous
            </Button>
            <Button variant="secondary" onClick={() => setPage((p) => p + 1)} disabled={page >= pageCount || loading}>
              Next
            </Button>
          </span>
        </div>
      </div>
      <p className="text-xs text-fg-muted">
        Names are masked. Opening a declaration shows its answers and
        documents, and each opening is logged.
      </p>

      <ReviewModal
        open={Boolean(reviewId)}
        declarationId={reviewId}
        refreshKey={reviewRefresh}
        onClose={() => setReviewId(null)}
        onOpenPwdForm={(decl) =>
          setPwdFormTarget({ id: decl.id, initial: decl })
        }
        onReviewed={(decision) => {
          setReviewId(null);
          showToast(decision === "approve" ? "Declaration approved." : "Declaration rejected. The student was notified.");
          refresh();
        }}
      />
      <RecordModal
        open={recordOpen}
        schoolYears={schoolYears}
        defaultSchoolYear={active?.school_year || schoolYears[0] || ""}
        onClose={() => setRecordOpen(false)}
        onSaved={(savedDecl) => {
          setRecordOpen(false);
          refresh();
          if (savedDecl?.answers?.pwd === "yes") {
            showToast("Walk-in recorded. You can now encode their PWD Form.");
            setPwdFormTarget({ id: savedDecl.id, initial: savedDecl });
          } else {
            showToast("Walk-in declaration recorded as approved.");
          }
        }}
      />
      <PwdFormModal
        open={Boolean(pwdFormTarget)}
        declarationId={pwdFormTarget?.id || null}
        initialDeclaration={pwdFormTarget?.initial || null}
        onClose={() => setPwdFormTarget(null)}
        onSaved={() => {
          setPwdFormTarget(null);
          setReviewRefresh((n) => n + 1);
          showToast("Person With Disability Form saved.");
          refresh();
        }}
      />
      <ActionToast toast={toast} onClose={hideToast} />
    </div>
  );
}
