"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FiAlertCircle, FiLoader } from "react-icons/fi";
import {
  fetchJson,
  parseTermKey,
  termKey,
  termLabel,
  useVpaaTerms,
} from "../student-status/lib/vpaaShared";
import SpecialCategoriesCard from "./SpecialCategoriesCard";

/* VPAA Dashboard: how many students carry each status in a term, by college
   and by sex. Solo parent is a count only, never a list of people. */

const CARDS = [
  { key: "students", label: "Students this term", note: "Enrolled in the term" },
  { key: "scholars", label: "Scholars", note: "CHED, TES, LGU, private" },
  { key: "working", label: "Working students", note: "Recorded this term" },
  { key: "soloParents", label: "Solo parents", note: "Count only" },
  { key: "firstGen", label: "First-generation", note: "Stays across terms" },
  { key: "none", label: "No status recorded", note: "Still to review", alert: true },
];

const fmt = (n) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString() : "—");
const pct = (part, whole) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%");

export default function VpaaDashboard() {
  const { terms, active, loading: termsLoading, error: termsError } = useVpaaTerms();
  const [term, setTerm] = useState("");
  const [college, setCollege] = useState("");
  const [colleges, setColleges] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!term && active) setTerm(termKey(active));
  }, [active, term]);

  useEffect(() => {
    if (!term) return;
    let cancelled = false;
    const { school_year, semester } = parseTermKey(term);
    const qs = new URLSearchParams({ school_year, semester });
    if (college) qs.set("college", college);
    setLoading(true);
    setError("");
    fetchJson(`/api/vpaa/summary?${qs}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        /* The college list comes from the unfiltered summary, so picking a
           college does not shrink the picker to that one college. */
        if (!college)
          setColleges((res?.byCollege || []).map((r) => r.college).filter(Boolean));
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [term, college]);

  const totals = data?.totals || {};
  const byCollege = data?.byCollege || [];
  const bySex = useMemo(
    () =>
      (data?.bySex || []).map((s) => {
        const known = (s.female || 0) + (s.male || 0);
        return { ...s, femaleW: pct(s.female || 0, known), maleW: pct(s.male || 0, known) };
      }),
    [data],
  );

  const selectClass =
    "rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-100";

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-fg">Student status overview</h1>
          <p className="mt-1 text-sm text-fg-muted">
            Scholars, working students and other statuses recorded by the VPAA
            office for the selected term.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-fg-muted">
            Term
            <select
              className={selectClass}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              disabled={termsLoading || terms.length === 0}
            >
              {terms.length === 0 && <option value="">No terms yet</option>}
              {terms.map((t) => (
                <option key={termKey(t)} value={termKey(t)}>
                  {termLabel(t)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-fg-muted">
            College
            <select
              className={selectClass}
              value={college}
              onChange={(e) => setCollege(e.target.value)}
            >
              <option value="">All colleges</option>
              {colleges.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {(termsError || error) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-100 bg-danger-subtle px-4 py-3 text-sm text-danger"
        >
          <FiAlertCircle className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{termsError || error}</span>
        </div>
      )}

      {!termsLoading && !termsError && terms.length === 0 && (
        <p className="rounded-xl border border-line-subtle bg-white px-4 py-6 text-center text-sm text-fg-muted">
          No academic terms are recorded yet. Terms appear once students are
          imported for a semester.
        </p>
      )}

      <div
        className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"
        aria-busy={loading || undefined}
      >
        {CARDS.map((c) => (
          <div
            key={c.key}
            className="rounded-2xl border border-line-subtle bg-white p-4 shadow-sm"
          >
            <div className="text-xs font-medium text-fg-muted">{c.label}</div>
            <div
              className={`mt-1 text-2xl font-bold ${
                c.alert && totals[c.key] > 0 ? "text-danger" : "text-fg"
              }`}
            >
              {loading && !data ? (
                <FiLoader className="h-5 w-5 animate-spin text-fg-muted" aria-label="Loading" />
              ) : (
                fmt(totals[c.key])
              )}
            </div>
            <div className="mt-1 text-xs text-fg-muted">{c.note}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 2xl:grid-cols-3">
        <section className="min-w-0 rounded-2xl border border-line-subtle bg-white p-5 shadow-sm 2xl:col-span-2">
          <h2 className="text-base font-semibold text-fg">By college</h2>
          <p className="mb-3 text-xs text-fg-muted">Students with each status, per college</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
                  <th scope="col" className="py-2 pr-2 font-medium">College</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Students</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Scholars</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Working</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Solo parent</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">First-gen</th>
                  <th scope="col" className="py-2 pl-2 text-right font-medium">Not recorded</th>
                </tr>
              </thead>
              <tbody>
                {byCollege.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-fg-muted">
                      {loading ? "Loading…" : "No students in this term."}
                    </td>
                  </tr>
                ) : (
                  byCollege.map((r) => (
                    <tr key={r.college || "none"} className="border-b border-line-subtle last:border-0">
                      <td className="py-2 pr-2 text-fg">{r.college || "No college"}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.students)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.scholars)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.working)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.soloParents)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.firstGen)}</td>
                      <td className="py-2 pl-2 text-right font-semibold tabular-nums text-danger">
                        {fmt(r.none)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="min-w-0 space-y-4 rounded-2xl border border-line-subtle bg-white p-5 shadow-sm">
          <div>
            <h2 className="text-base font-semibold text-fg">By sex</h2>
            <p className="text-xs text-fg-muted">Female / male share of each status</p>
          </div>
          {bySex.length === 0 && (
            <p className="text-sm text-fg-muted">{loading ? "Loading…" : "No data."}</p>
          )}
          {bySex.map((s) => (
            <div key={s.key} className="space-y-1.5">
              <div className="flex justify-between text-sm">
                <span className="font-semibold text-fg">{s.label}</span>
                <span className="text-fg-muted">
                  {fmt(s.female)} F · {fmt(s.male)} M
                  {s.unknown > 0 ? ` · ${fmt(s.unknown)} not specified` : ""}
                </span>
              </div>
              <div
                className="flex h-2.5 overflow-hidden rounded-full bg-muted"
                role="img"
                aria-label={`${s.label}: ${fmt(s.female)} female, ${fmt(s.male)} male`}
              >
                <div className="bg-secondary-600" style={{ width: s.femaleW }} />
                <div className="bg-amber-500" style={{ width: s.maleW }} />
              </div>
            </div>
          ))}
          <div className="flex gap-4 text-xs text-fg-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-secondary-600" aria-hidden="true" />
              Female
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" aria-hidden="true" />
              Male
            </span>
          </div>
          <p className="border-t border-line-subtle pt-3 text-xs text-fg-muted">
            Solo parent shows counts only. There is no per-student list for
            this status.
          </p>
        </section>
      </div>

      <SpecialCategoriesCard
        schoolYear={term ? parseTermKey(term).school_year : ""}
        college={college}
      />

      <div className="flex flex-wrap items-center gap-5 text-sm">
        <Link href="/vpaa/student-status" className="font-medium text-secondary-700 hover:underline">
          Record or update student statuses
        </Link>
        <Link href="/vpaa/reports" className="font-medium text-secondary-700 hover:underline">
          Open VPAA Reports (PDF &amp; CSV)
        </Link>
      </div>
    </div>
  );
}
