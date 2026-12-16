"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FiAlertCircle, FiArrowRight } from "react-icons/fi";
import { CATEGORY_KEYS } from "@/data/lib/specialCategories";
import { fetchJson } from "../student-status/lib/vpaaShared";
import { CATEGORY_SHORT } from "../special-categories/lib/categoryShared";

/* Special Categories on the dashboard: declarations waiting for validation
   and approved counts per category for the academic year. Counts only. */

const fmt = (n) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString() : "—");

export default function SpecialCategoriesCard({ schoolYear }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!schoolYear) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    fetchJson(`/api/vpaa/special-categories/summary?${new URLSearchParams({ school_year: schoolYear })}`)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [schoolYear]);

  const pending = Number(data?.pending || 0);
  const approved = data?.approved || {};

  return (
    <section className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm" aria-busy={loading || undefined}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-fg">Special Categories</h2>
          <p className="text-xs text-fg-muted">
            Approved declarations{schoolYear ? `, AY ${schoolYear}` : ""}. Only these count in reports.
          </p>
        </div>
        <Link
          href="/vpaa/special-categories"
          className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${
            pending > 0
              ? "bg-warning-subtle text-warning hover:bg-warning-border/40"
              : "bg-muted text-fg-3 hover:bg-subtle"
          }`}
        >
          {loading && !data ? "Loading…" : `${fmt(pending)} for validation`}
          <FiArrowRight aria-hidden="true" />
        </Link>
      </div>

      {error ? (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-danger">
          <FiAlertCircle className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : (
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {CATEGORY_KEYS.map((key) => (
            <div key={key} className="rounded-xl bg-subtle px-3 py-2.5">
              <dt className="text-xs font-medium text-fg-muted">{CATEGORY_SHORT[key]}</dt>
              <dd className="mt-0.5 text-xl font-bold tabular-nums text-fg">{data ? fmt(approved[key] || 0) : "—"}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
