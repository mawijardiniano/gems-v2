"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FiAlertCircle, FiDownload, FiUpload } from "react-icons/fi";
import Button from "@/components/ui/Button";
import ActionToast, { useActionToast } from "@/components/ActionToast";
import EditStatusModal from "./components/EditStatusModal";
import BulkTagModal from "./components/BulkTagModal";
import ImportModal from "./components/ImportModal";
import {
  STATUS_FILTERS,
  downloadCsv,
  fetchJson,
  parseTermKey,
  statusChips,
  termKey,
  termLabel,
  useVpaaTerms,
} from "./lib/vpaaShared";

/* Student Status Records: the VPAA records scholar, working student,
   first-generation and enrollment status per term. Names arrive masked from
   the server; students are found by student ID. Solo parent is never listed
   here, only recorded inside Edit. */

const LIMIT = 25;
const EXPORT_CAP = 10000;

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

export default function StudentStatusRecords() {
  const { terms, active, loading: termsLoading, error: termsError } = useVpaaTerms();
  const { toast, show: showToast, hide: hideToast } = useActionToast();

  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [college, setCollege] = useState("");
  const [yearLevel, setYearLevel] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState({ rows: [], total: 0, colleges: [], yearLevels: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  const [selected, setSelected] = useState(() => new Set());
  const [editId, setEditId] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!term && active) setTerm(termKey(active));
  }, [active, term]);

  const termObj = useMemo(() => (term ? parseTermKey(term) : null), [term]);

  /* A new filter starts at page 1 and drops the selection, which belongs to
     the rows that were on screen. */
  useEffect(() => {
    setPage(1);
    setSelected(new Set());
  }, [term, q, college, yearLevel, status]);

  const query = useCallback(
    (p, limit) => {
      const qs = new URLSearchParams({
        school_year: termObj.school_year,
        semester: termObj.semester,
        page: String(p),
        limit: String(limit),
      });
      if (q) qs.set("q", q);
      if (college) qs.set("college", college);
      if (yearLevel) qs.set("year_level", yearLevel);
      if (status) qs.set("status", status);
      return `/api/vpaa/students?${qs}`;
    },
    [termObj, q, college, yearLevel, status],
  );

  useEffect(() => {
    if (!termObj) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    fetchJson(query(page, LIMIT))
      .then((res) => {
        if (cancelled) return;
        setData({
          rows: res?.rows || [],
          total: res?.total || 0,
          colleges: res?.colleges || [],
          yearLevels: res?.yearLevels || [],
        });
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [termObj, query, page, reload]);

  const rows = data.rows;
  const pageCount = Math.max(1, Math.ceil(data.total / LIMIT));
  const from = data.total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const to = Math.min(page * LIMIT, data.total);

  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.profileId));
  const togglePage = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (allOnPage) rows.forEach((r) => next.delete(r.profileId));
      else rows.forEach((r) => next.add(r.profileId));
      return next;
    });
  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const refresh = () => setReload((n) => n + 1);

  const exportCsv = async () => {
    if (!termObj || exporting) return;
    setExporting(true);
    try {
      const all = [];
      const per = 500;
      for (let p = 1; all.length < EXPORT_CAP; p++) {
        const res = await fetchJson(query(p, per));
        const batch = res?.rows || [];
        all.push(...batch);
        if (batch.length < per || all.length >= (res?.total || 0)) break;
      }
      downloadCsv(
        `student-status-${termObj.school_year}-${termObj.semester}.csv`,
        ["Student ID", "Name", "College", "Course", "Year level", "Scholar", "Scholarship", "Working student", "Enrollment status", "First-generation"],
        all.slice(0, EXPORT_CAP).map((r) => [
          r.student_id, r.name, r.college, r.course, r.year_level,
          r.isScholar, r.scholarship_name, r.isWorkingStudent, r.enrollment_status, r.isFirstGen,
        ]),
      );
      if (all.length >= EXPORT_CAP)
        showToast(`Exported the first ${EXPORT_CAP.toLocaleString()} students. Narrow the filters for the rest.`, "info");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-fg">Student Status Records</h1>
          <p className="mt-1 text-sm text-fg-muted">
            Record scholar, working student, solo parent and other statuses per term.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={<FiUpload aria-hidden="true" />}
            onClick={() => setImportOpen(true)}
            disabled={!termObj}
          >
            Import list
          </Button>
          <Button
            variant="secondary"
            icon={<FiDownload aria-hidden="true" />}
            onClick={exportCsv}
            loading={exporting}
            disabled={!termObj || data.total === 0}
          >
            Export
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 rounded-2xl border border-line-subtle bg-white p-3 shadow-sm">
        <label className="sr-only" htmlFor="vpaa-search">Search by student ID</label>
        <input
          id="vpaa-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student ID"
          className={`${selectClass} min-w-[180px] flex-1`}
        />
        <label className="sr-only" htmlFor="vpaa-term">Term</label>
        <select
          id="vpaa-term"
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
        <label className="sr-only" htmlFor="vpaa-college">College</label>
        <select id="vpaa-college" className={selectClass} value={college} onChange={(e) => setCollege(e.target.value)}>
          <option value="">All colleges</option>
          {data.colleges.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="vpaa-year">Year level</label>
        <select id="vpaa-year" className={selectClass} value={yearLevel} onChange={(e) => setYearLevel(e.target.value)}>
          <option value="">All year levels</option>
          {data.yearLevels.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="vpaa-status">Status</label>
        <select id="vpaa-status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUS_FILTERS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {(termsError || error) && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-100 bg-danger-subtle px-4 py-3 text-sm text-danger">
          <FiAlertCircle className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{termsError || error}</span>
        </div>
      )}

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-secondary-200 bg-secondary-50 px-4 py-2.5 text-sm">
          <span className="font-semibold text-secondary-800">{selected.size} selected</span>
          <Button onClick={() => setBulkOpen(true)}>Bulk tag…</Button>
          <Button variant="ghost" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-line-subtle bg-white shadow-sm" aria-busy={loading || undefined}>
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-subtle text-left text-xs text-fg-muted">
            <tr>
              <th scope="col" className="w-10 px-3 py-3">
                <input
                  type="checkbox"
                  aria-label="Select all students on this page"
                  checked={allOnPage}
                  onChange={togglePage}
                  disabled={rows.length === 0}
                  className="h-4 w-4 accent-secondary-600"
                />
              </th>
              <th scope="col" className="px-3 py-3 font-medium">Student ID</th>
              <th scope="col" className="px-3 py-3 font-medium">Name</th>
              <th scope="col" className="px-3 py-3 font-medium">College · Course</th>
              <th scope="col" className="px-3 py-3 font-medium">Year</th>
              <th scope="col" className="px-3 py-3 font-medium">Statuses this term</th>
              <th scope="col" className="px-3 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center text-fg-muted">
                  {loading ? "Loading…" : termObj ? "No students match these filters." : "Choose a term."}
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const isSel = selected.has(r.profileId);
                return (
                  <tr key={r.profileId} className={`border-t border-line-subtle ${isSel ? "bg-secondary-50/60" : ""}`}>
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${r.student_id}`}
                        checked={isSel}
                        onChange={() => toggle(r.profileId)}
                        className="h-4 w-4 accent-secondary-600"
                      />
                    </td>
                    <td className="px-3 py-3 font-semibold tabular-nums text-fg">{r.student_id || "—"}</td>
                    <td className="px-3 py-3 text-fg-3">{r.name || "—"}</td>
                    <td className="px-3 py-3 text-fg">{[r.college, r.course].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="px-3 py-3 text-fg">{r.year_level || "—"}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {statusChips(r).map((c) => (
                          <span key={c.key} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c.className}`}>
                            {c.label}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Button variant="secondary" onClick={() => setEditId(r.profileId)} aria-label={`Edit ${r.student_id}`}>
                        Edit
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle px-4 py-3 text-sm text-fg-muted">
          <span>
            Showing {from.toLocaleString()}–{to.toLocaleString()} of {data.total.toLocaleString()} students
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
        Names are masked. Find a student by ID. Solo parent is recorded in Edit
        and is not shown in this list.
      </p>

      <EditStatusModal
        open={Boolean(editId)}
        profileId={editId}
        term={termObj}
        onClose={() => setEditId(null)}
        onSaved={() => {
          setEditId(null);
          showToast("Student status saved.");
          refresh();
        }}
      />
      <BulkTagModal
        open={bulkOpen}
        profileIds={[...selected]}
        term={termObj}
        onClose={() => setBulkOpen(false)}
        onDone={(updated) => {
          setBulkOpen(false);
          setSelected(new Set());
          showToast(`Updated ${Number(updated).toLocaleString()} student${updated === 1 ? "" : "s"}.`);
          refresh();
        }}
      />
      <ImportModal
        open={importOpen}
        terms={terms}
        defaultTerm={termObj}
        onClose={() => setImportOpen(false)}
        onDone={(res) => {
          setImportOpen(false);
          const parts = [`Tagged ${Number(res?.updated || 0).toLocaleString()}`];
          if (res?.already) parts.push(`${Number(res.already).toLocaleString()} already tagged`);
          if (res?.notFound) parts.push(`${Number(res.notFound).toLocaleString()} not found`);
          showToast(`${parts.join(" · ")}.`);
          refresh();
        }}
      />
      <ActionToast toast={toast} onClose={hideToast} />
    </div>
  );
}
