"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FiAlertCircle, FiArrowRight, FiDownload, FiFileText } from "react-icons/fi";
import { CATEGORY_KEYS } from "@/data/lib/specialCategories";
import {
  downloadSpecialCategoriesCsv,
  downloadSpecialCategoriesPdf,
} from "@/data/lib/vpaaSummaryExport";
import { fetchJson } from "../student-status/lib/vpaaShared";
import { CATEGORY_SHORT } from "../special-categories/lib/categoryShared";

/* Special Categories on the dashboard: declarations waiting for validation,
   approved counts per category, and counts-only breakdowns by College, Sex,
   and PWD Disability Type — plus one-click CSV/PDF export for GAD & CHED. */

const fmt = (n) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString() : "—");
const pct = (part, whole) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%");

const VIEWS = [
  { id: "college", label: "By college" },
  { id: "sex", label: "By sex" },
  { id: "pwdType", label: "PWD by disability type" },
];

export default function SpecialCategoriesCard({ schoolYear, college = "" }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState("college");

  useEffect(() => {
    if (!schoolYear) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = new URLSearchParams({ school_year: schoolYear });
    if (college) qs.set("college", college);
    fetchJson(`/api/vpaa/special-categories/summary?${qs}`)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [schoolYear, college]);

  const pending = Number(data?.pending || 0);
  const approved = data?.approved || {};
  const byCollege = data?.byCollege || [];
  const bySex = data?.bySex || [];
  const byPwdType = data?.byPwdType || [];
  const pwdTotal = Number(approved.pwd || 0);
  const pwdFormsEncoded = Number(data?.pwdFormsEncoded || 0);
  const canExport = Boolean(data && !loading);

  return (
    <section
      className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm space-y-5"
      aria-busy={loading || undefined}
    >
      {/* Header & actions */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-fg">Special Categories</h2>
          <p className="text-xs text-fg-muted">
            Approved declarations{schoolYear ? `, AY ${schoolYear}` : ""}
            {college ? ` · ${college}` : ""}. Counts only — ready for GAD &amp; CHED reporting.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canExport}
            onClick={() => downloadSpecialCategoriesCsv(data)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-fg-3 transition hover:bg-subtle disabled:opacity-50"
          >
            <FiDownload aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={() => downloadSpecialCategoriesPdf(data)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-fg-3 transition hover:bg-subtle disabled:opacity-50"
          >
            <FiFileText aria-hidden="true" />
            Export PDF
          </button>
          <Link
            href="/vpaa/special-categories"
            className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              pending > 0
                ? "bg-warning-subtle text-warning hover:bg-warning-border/40"
                : "bg-muted text-fg-3 hover:bg-subtle"
            }`}
          >
            {loading && !data ? "Loading…" : `${fmt(pending)} for validation`}
            <FiArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>

      {error ? (
        <p role="alert" className="flex items-start gap-2 text-sm text-danger">
          <FiAlertCircle className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : (
        <>
          {/* Category totals strip */}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {CATEGORY_KEYS.map((key) => (
              <div key={key} className="rounded-xl bg-subtle px-3.5 py-3">
                <dt className="text-xs font-medium text-fg-muted">{CATEGORY_SHORT[key]}</dt>
                <dd className="mt-0.5 text-xl font-bold tabular-nums text-fg">
                  {data ? fmt(approved[key] || 0) : "—"}
                </dd>
                {key === "pwd" && data && pwdTotal > 0 && (
                  <p className="mt-0.5 text-[11px] text-fg-muted tabular-nums">
                    {fmt(pwdFormsEncoded)} / {fmt(pwdTotal)} PWD forms encoded
                  </p>
                )}
              </div>
            ))}
          </dl>

          {/* Breakdown view tabs */}
          <div className="space-y-3">
            <div
              role="tablist"
              aria-label="Special categories breakdown"
              className="flex flex-wrap gap-1 border-b border-line-subtle"
            >
              {VIEWS.map((t) => {
                const active = view === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setView(t.id)}
                    className={`-mb-px border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? "border-secondary-600 text-secondary-700"
                        : "border-transparent text-fg-muted hover:text-fg"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {view === "college" && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
                      <th scope="col" className="py-2 pr-2 font-medium">College</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Approved</th>
                      {CATEGORY_KEYS.map((k) => (
                        <th key={k} scope="col" className="px-2 py-2 text-right font-medium">
                          {CATEGORY_SHORT[k]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {byCollege.length === 0 ? (
                      <tr>
                        <td colSpan={CATEGORY_KEYS.length + 2} className="py-6 text-center text-fg-muted">
                          {loading ? "Loading…" : "No approved declarations yet for this selection."}
                        </td>
                      </tr>
                    ) : (
                      byCollege.map((r) => (
                        <tr key={r.college} className="border-b border-line-subtle last:border-0">
                          <td className="py-2 pr-2 text-fg">{r.college}</td>
                          <td className="px-2 py-2 text-right font-semibold tabular-nums text-fg">
                            {fmt(r.total)}
                          </td>
                          {CATEGORY_KEYS.map((k) => (
                            <td key={k} className="px-2 py-2 text-right tabular-nums text-fg-3">
                              {fmt(r[k])}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {view === "sex" && (
              <div className="space-y-3.5 pt-1">
                {bySex.length === 0 ? (
                  <p className="py-4 text-center text-sm text-fg-muted">
                    {loading ? "Loading…" : "No approved data yet."}
                  </p>
                ) : (
                  <>
                    <div className="grid gap-4 md:grid-cols-2">
                      {bySex.map((s) => {
                        const known = (s.female || 0) + (s.male || 0);
                        const femaleW = pct(s.female || 0, known);
                        const maleW = pct(s.male || 0, known);
                        return (
                          <div key={s.key} className="space-y-1.5 rounded-xl border border-line-subtle p-3">
                            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                              <span className="font-semibold text-fg">
                                {CATEGORY_SHORT[s.key] || s.label}
                              </span>
                              <span className="text-xs text-fg-muted tabular-nums">
                                <strong className="text-fg">{fmt(s.total)}</strong> total ·{" "}
                                {fmt(s.female)} F ({femaleW}) · {fmt(s.male)} M ({maleW})
                                {s.unknown > 0 ? ` · ${fmt(s.unknown)} N/S` : ""}
                              </span>
                            </div>
                            <div
                              className="flex h-2.5 overflow-hidden rounded-full bg-muted"
                              role="img"
                              aria-label={`${s.label}: ${fmt(s.female)} female, ${fmt(s.male)} male`}
                            >
                              <div className="bg-secondary-600" style={{ width: femaleW }} />
                              <div className="bg-amber-500" style={{ width: maleW }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-fg-muted">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-secondary-600" aria-hidden="true" />
                        Female
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" aria-hidden="true" />
                        Male
                      </span>
                      <span>N/S = Sex at birth not specified</span>
                    </div>
                  </>
                )}
              </div>
            )}

            {view === "pwdType" && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm">
                  <thead>
                    <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
                      <th scope="col" className="py-2 pr-2 font-medium">Type of disability</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Female</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Male</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Not specified</th>
                      <th scope="col" className="py-2 pl-2 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byPwdType.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-fg-muted">
                          {loading ? "Loading…" : "No approved PWD declarations for this selection."}
                        </td>
                      </tr>
                    ) : (
                      byPwdType.map((r) => (
                        <tr key={r.type} className="border-b border-line-subtle last:border-0">
                          <td className="py-2 pr-2 text-fg">{r.type}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r.female)}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r.male)}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r.unknown)}</td>
                          <td className="py-2 pl-2 text-right font-semibold tabular-nums text-fg">
                            {fmt(r.total)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <p className="border-t border-line-subtle pt-3 text-xs text-fg-muted">
            Privacy notice: Counts only — no individual student identities are listed here. Only VPAA-approved declarations count in reports.
          </p>
        </>
      )}
    </section>
  );
}
