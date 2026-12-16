"use client";

import { useEffect, useMemo, useState } from "react";
import {
  FaBriefcase,
  FaCalendarAlt,
  FaCheckCircle,
  FaClipboardList,
  FaDownload,
  FaExclamationTriangle,
  FaEye,
  FaFilter,
  FaGraduationCap,
  FaInfoCircle,
  FaLock,
} from "react-icons/fa";
import Button from "@/components/ui/Button";
import { COLLEGES, OFFICE_OPTIONS } from "@/data/lib/colleges";
import {
  CUSTOM_DATASETS,
  DATASET_BY_KEY,
  EMPLOYMENT_STATUSES,
  EVENT_PHASE_OPTIONS,
  EVENT_TYPES,
  PROJECT_STATUS_OPTIONS,
  SEMESTERS,
  availableFields,
  buildCustomTable,
  isFilterable,
  normalizeFields,
  normalizeValueFilters,
} from "@/data/lib/customReports";
import {
  SAMPLE_REPORT_SCHOOL_YEARS,
  SAMPLE_REPORT_SEMESTERS,
} from "./sampleGenderProfiles";
import {
  downloadCustomReportPdf,
  sampleCustomRows,
  sampleFieldValues,
} from "./customReportClient";
import FieldValuesModal from "./FieldValuesModal";

const ICONS = {
  students: FaGraduationCap,
  employees: FaBriefcase,
  gpb: FaClipboardList,
  events: FaCalendarAlt,
};

const SELECT =
  "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-fg-3 hover:border-line-strong focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500";
const LABEL = "text-sm font-medium text-fg-3 mb-1 block";
const SEMESTER_LABEL = { "1st": "1st Semester", "2nd": "2nd Semester", Summer: "Summer" };
const PROJECT_TYPES = ["Client Focused", "Organization Focused", "Attributed Program"];
/* The preview shows this many rows; the PDF always holds every row. */
const PREVIEW_ROWS = 200;

function Step({ n, title, hint, children }) {
  return (
    <section className="rounded-xl border border-line-subtle bg-white p-5 shadow-sm space-y-4">
      <div className="flex items-start gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary-600 text-xs font-bold text-white">
          {n}
        </span>
        <div>
          <h3 className="text-sm font-semibold text-fg">{title}</h3>
          {hint && <p className="mt-0.5 text-xs text-fg-muted">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Select({ id, label, value, onChange, children }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={SELECT}>
        {children}
      </select>
    </div>
  );
}

/**
 * Custom Report Builder: pick a dataset, narrow it, tick the fields to
 * include and get a table (and PDF) with exactly those columns.
 *
 * `scopeCollege` (the Dean's page) locks people reports to one college; the
 * API enforces the same lock from the account itself.
 */
export default function CustomReportBuilder({ scopeCollege = "" }) {
  const [meta, setMeta] = useState(null);
  const [metaError, setMetaError] = useState("");
  const [dataset, setDataset] = useState("");
  const [source, setSource] = useState("live");
  const [filters, setFilters] = useState({});
  const [fields, setFields] = useState([]);
  /* "Only include" choices per field: { civilStatus: ["Single"] }. */
  const [valueFilters, setValueFilters] = useState({});
  /* The field whose values modal is open, or null. */
  const [filteringField, setFilteringField] = useState(null);
  const [layout, setLayout] = useState("list");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/reports/custom");
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || "Unable to load the report builder.");
        if (active) setMeta(data);
      } catch (err) {
        if (active) setMetaError(err.message || "Unable to load the report builder.");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const datasets = useMemo(
    () => CUSTOM_DATASETS.filter((d) => meta?.datasets?.includes(d.key)),
    [meta],
  );
  const def = DATASET_BY_KEY[dataset];
  const sample = Boolean(def?.people) && source === "sample";
  const fullPii = Boolean(meta?.fullPii);
  const lockedCollege = scopeCollege || meta?.scopedCollege || "";
  const fieldOpts = { fullPii, sample };
  const fieldList = def ? def.fields : [];
  const pickable = useMemo(
    () => new Set(availableFields(dataset, fieldOpts).map((f) => f.key)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dataset, fullPii, sample],
  );
  const chosen = normalizeFields(dataset, fields, fieldOpts);
  /* A filter on a field this source cannot read is dropped, like a column. */
  const activeValueFilters = normalizeValueFilters(dataset, valueFilters, fieldOpts);

  /* Any change makes a built preview stale. */
  const reset = () => {
    setResult(null);
    setError("");
  };

  const chooseDataset = (key) => {
    setDataset(key);
    setSource("live");
    setFilters(
      key === "gpb" && meta?.gpbYears?.length ? { year: String(meta.gpbYears[0]) } : {},
    );
    setFields(DATASET_BY_KEY[key].defaultFields);
    setValueFilters({});
    setLayout("list");
    reset();
  };

  const setFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    reset();
  };

  const toggleField = (key) => {
    setFields((prev) =>
      prev.includes(key) ? prev.filter((f) => f !== key) : [...prev, key],
    );
    reset();
  };

  const setValueFilter = (key, values) => {
    setValueFilters((prev) => {
      const next = { ...prev };
      if (values.length) next[key] = values;
      else delete next[key];
      return next;
    });
    reset();
  };

  /* The choices for one field's value filter, counted under the current
     filters: in the browser for sample data, from the API for live data. */
  const loadValues = async (key) => {
    const scope = { ...filters, college: lockedCollege || filters.college || "" };
    if (sample) {
      return { values: sampleFieldValues(dataset, key, scope, activeValueFilters) };
    }
    const res = await fetch("/api/reports/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "values",
        dataset,
        field: key,
        filters,
        valueFilters: activeValueFilters,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Unable to load the values.");
    return data;
  };

  const table = useMemo(
    () =>
      result
        ? buildCustomTable({ dataset, fields: result.fields, rows: result.rows, layout })
        : null,
    [result, dataset, layout],
  );

  const scopeLines = () => {
    const parts = [];
    if (lockedCollege && def?.people) parts.push(`College / Office: ${lockedCollege}`);
    if (dataset === "students") {
      parts.push(filters.schoolYear ? `School Year: ${filters.schoolYear}` : "All school years");
      if (filters.semester) parts.push(`Semester: ${SEMESTER_LABEL[filters.semester]}`);
      if (filters.college && !lockedCollege) parts.push(`College: ${filters.college}`);
    }
    if (dataset === "employees") {
      if (filters.office && !lockedCollege) parts.push(`Office: ${filters.office}`);
      if (filters.employmentStatus) parts.push(`Personnel: ${filters.employmentStatus}`);
    }
    if (def?.people && filters.sex) parts.push(`Sex: ${filters.sex}`);
    if (dataset === "gpb") {
      parts.push(`GPB ${filters.year} (approved)`);
      if (filters.projectType) parts.push(`Type: ${filters.projectType}`);
      if (filters.projectStatus)
        parts.push(
          `Status: ${PROJECT_STATUS_OPTIONS.find((o) => o.value === filters.projectStatus)?.label}`,
        );
    }
    if (dataset === "events") {
      if (filters.from || filters.to)
        parts.push(`Starting ${filters.from || "…"} to ${filters.to || "…"}`);
      if (filters.type) parts.push(`Type: ${filters.type}`);
      if (filters.status)
        parts.push(`Status: ${EVENT_PHASE_OPTIONS.find((o) => o.value === filters.status)?.label}`);
      if (meta?.ownEventsOnly) parts.push("Events you created");
    }
    for (const [key, values] of Object.entries(activeValueFilters)) {
      const label = def?.fields.find((f) => f.key === key)?.label || key;
      parts.push(`${label}: ${values.map((v) => (v === "—" ? "(blank)" : v)).join(", ")}`);
    }
    return parts;
  };

  const build = async () => {
    setError("");
    if (!chosen.length) {
      setError("Tick at least one field.");
      return null;
    }
    if (dataset === "gpb" && !filters.year) {
      setError("Select a GPB year.");
      return null;
    }
    if (sample) {
      const rows = sampleCustomRows(
        dataset,
        chosen,
        { ...filters, college: lockedCollege || filters.college || "" },
        activeValueFilters,
      );
      const next = { fields: chosen, rows, truncated: false, masked: false, notice: "" };
      setResult(next);
      return next;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/reports/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataset,
          fields: chosen,
          filters,
          valueFilters: activeValueFilters,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Unable to build the report.");
      setResult(data);
      return data;
    } catch (err) {
      setError(err.message || "Unable to build the report.");
      return null;
    } finally {
      setLoading(false);
    }
  };

  const download = async () => {
    const built = result || (await build());
    if (!built) return;
    setDownloading(true);
    try {
      const t = buildCustomTable({ dataset, fields: built.fields, rows: built.rows, layout });
      await downloadCustomReportPdf({
        title: `${def.label} — ${layout === "summary" ? "Summary" : "List"}`,
        scope: [
          `Filters: ${scopeLines().join(" | ") || "none"}`,
          layout === "summary"
            ? `Layout: counts grouped by ${t.groupedBy.join(", ") || "dataset only"}.`
            : `Layout: one row per record; ${built.rows.length.toLocaleString("en-US")} records.`,
          ...(t.ignored.length
            ? [`Not used in the summary (identifying fields): ${t.ignored.join(", ")}.`]
            : []),
          ...(built.masked && def.people
            ? ["Names and emails are masked for this account."]
            : []),
          ...(built.truncated
            ? [`Cut at the first ${built.maxRows.toLocaleString("en-US")} records; narrow the filters for the rest.`]
            : []),
        ],
        table: t,
        sample,
        filename: `custom-${dataset}-${layout}.pdf`,
      });
    } catch (err) {
      setError(err.message || "Could not create the PDF.");
    } finally {
      setDownloading(false);
    }
  };

  if (metaError) {
    return (
      <p className="flex items-center gap-2 rounded-xl border border-danger-border bg-danger-subtle px-4 py-3 text-sm text-danger">
        <FaExclamationTriangle size={13} /> {metaError}
      </p>
    );
  }
  if (!meta) {
    return <div className="h-40 rounded-xl bg-subtle animate-pulse" />;
  }

  const schoolYears = sample ? [...SAMPLE_REPORT_SCHOOL_YEARS].reverse() : meta.schoolYears || [];
  const semesters = sample ? SAMPLE_REPORT_SEMESTERS : SEMESTERS;

  return (
    <div className="space-y-5">
      <Step n={1} title="Choose the data" hint="What the report is about.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {datasets.map((d) => {
            const Icon = ICONS[d.key];
            const active = d.key === dataset;
            return (
              <button
                key={d.key}
                type="button"
                onClick={() => chooseDataset(d.key)}
                aria-pressed={active}
                className={`flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? "border-secondary-500 bg-secondary-50 ring-2 ring-secondary-500/20"
                    : "border-line bg-white hover:border-secondary-300 hover:bg-secondary-50/40"
                }`}
              >
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                    active ? "bg-secondary-600 text-white" : "bg-secondary-50 text-secondary-600"
                  }`}
                >
                  <Icon size={15} />
                </span>
                <span className="text-sm font-semibold text-fg">{d.label}</span>
                <span className="text-xs text-fg-muted">{d.description}</span>
              </button>
            );
          })}
        </div>
      </Step>

      {def && (
        <Step n={2} title="Narrow it down" hint="Leave a filter on All to include everything.">
          {def.people && (
            <div className="inline-flex rounded-lg border border-line bg-subtle p-1" role="radiogroup" aria-label="Data source">
              {[
                ["live", "Live records"],
                ["sample", "Sample data"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={source === value}
                  onClick={() => {
                    setSource(value);
                    setFilters({});
                    setValueFilters({});
                    reset();
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    source === value ? "bg-white text-secondary-700 shadow-sm" : "text-fg-muted hover:text-fg-3"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {sample && (
            <p className="text-xs text-secondary-700">
              Built in your browser from the sample dataset. The PDF is marked as demonstration data.
            </p>
          )}
          {lockedCollege && def.people && (
            <p className="inline-flex items-center gap-1.5 rounded-full border border-secondary-200 bg-secondary-50 px-3 py-1 text-xs font-medium text-secondary-700">
              <FaLock size={10} /> {lockedCollege}
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {dataset === "students" && (
              <>
                <Select id="cr-sy" label="School Year" value={filters.schoolYear || ""} onChange={(v) => setFilter("schoolYear", v)}>
                  <option value="">All school years</option>
                  {schoolYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </Select>
                <Select id="cr-sem" label="Semester" value={filters.semester || ""} onChange={(v) => setFilter("semester", v)}>
                  <option value="">All semesters</option>
                  {semesters.map((s) => (
                    <option key={s} value={s}>
                      {SEMESTER_LABEL[s] || s}
                    </option>
                  ))}
                </Select>
                {!lockedCollege && (
                  <Select id="cr-college" label="College" value={filters.college || ""} onChange={(v) => setFilter("college", v)}>
                    <option value="">All colleges</option>
                    {COLLEGES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                )}
              </>
            )}
            {dataset === "employees" && (
              <>
                {!lockedCollege && (
                  <Select id="cr-office" label="College / Office" value={filters.office || ""} onChange={(v) => setFilter("office", v)}>
                    <option value="">All offices</option>
                    {OFFICE_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                )}
                <Select id="cr-emp" label="Personnel Type" value={filters.employmentStatus || ""} onChange={(v) => setFilter("employmentStatus", v)}>
                  <option value="">All personnel</option>
                  {EMPLOYMENT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </>
            )}
            {def.people && (
              <Select id="cr-sex" label="Sex" value={filters.sex || ""} onChange={(v) => setFilter("sex", v)}>
                <option value="">Male and female</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </Select>
            )}
            {dataset === "gpb" && (
              <>
                <Select id="cr-gpb" label="GPB Year" value={filters.year || ""} onChange={(v) => setFilter("year", v)}>
                  {(meta.gpbYears || []).length === 0 && <option value="">No approved GPB yet</option>}
                  {(meta.gpbYears || []).map((y) => (
                    <option key={y} value={String(y)}>
                      GPB {y}
                    </option>
                  ))}
                </Select>
                <Select id="cr-ptype" label="Project Type" value={filters.projectType || ""} onChange={(v) => setFilter("projectType", v)}>
                  <option value="">All types</option>
                  {PROJECT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
                <Select id="cr-pstatus" label="Project Status" value={filters.projectStatus || ""} onChange={(v) => setFilter("projectStatus", v)}>
                  <option value="">All statuses</option>
                  {PROJECT_STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </>
            )}
            {dataset === "events" && (
              <>
                <div>
                  <label htmlFor="cr-from" className={LABEL}>
                    Starting from
                  </label>
                  <input id="cr-from" type="date" value={filters.from || ""} onChange={(e) => setFilter("from", e.target.value)} className={SELECT} />
                </div>
                <div>
                  <label htmlFor="cr-to" className={LABEL}>
                    Up to
                  </label>
                  <input id="cr-to" type="date" value={filters.to || ""} min={filters.from || undefined} onChange={(e) => setFilter("to", e.target.value)} className={SELECT} />
                </div>
                <Select id="cr-etype" label="Type of Activity" value={filters.type || ""} onChange={(v) => setFilter("type", v)}>
                  <option value="">All types</option>
                  {EVENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
                <Select id="cr-estatus" label="Status" value={filters.status || ""} onChange={(v) => setFilter("status", v)}>
                  <option value="">All statuses</option>
                  {EVENT_PHASE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </>
            )}
          </div>
          {dataset === "students" && !filters.schoolYear && (
            <p className="text-xs text-fg-muted">
              Without a school year, a student appears once per term enrolled.
            </p>
          )}
          {dataset === "events" && meta.ownEventsOnly && (
            <p className="text-xs text-fg-muted">Lists the events you created.</p>
          )}
        </Step>
      )}

      {def && (
        <Step
          n={3}
          title="Pick the fields"
          hint="Only the ticked fields appear in the report, in this order. Use Filter on a field to keep only some of its values (e.g. Civil Status: Single and Married)."
        >
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setFields(fieldList.filter((f) => pickable.has(f.key)).map((f) => f.key));
                reset();
              }}
              className="rounded-md border border-line px-2.5 py-1 font-medium text-fg-4 hover:bg-subtle"
            >
              Select all
            </button>
            <button
              type="button"
              onClick={() => {
                setFields([]);
                reset();
              }}
              className="rounded-md border border-line px-2.5 py-1 font-medium text-fg-4 hover:bg-subtle"
            >
              Clear
            </button>
            <span className="self-center text-fg-muted">{chosen.length} selected</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {fieldList.map((f) => {
              const allowed = pickable.has(f.key);
              const checked = allowed && fields.includes(f.key);
              const note = !allowed
                ? f.liveOnly
                  ? "Live records only"
                  : "Admin and GAD Focal Person only"
                : f.pii === "masked" && !fullPii && !sample
                  ? "Shown masked"
                  : "";
              const filtered = activeValueFilters[f.key];
              const canFilter = allowed && isFilterable(f);
              return (
                <div
                  key={f.key}
                  className={`rounded-lg border text-sm ${
                    allowed
                      ? checked || filtered
                        ? "border-secondary-300 bg-secondary-50/60"
                        : "border-line hover:bg-subtle"
                      : "border-line bg-subtle opacity-60"
                  }`}
                >
                  <div className="flex items-start gap-2 px-3 py-2">
                    <label
                      className={`flex min-w-0 flex-1 items-start gap-2 ${
                        allowed ? "cursor-pointer" : "cursor-not-allowed"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-secondary-600"
                        checked={checked}
                        disabled={!allowed}
                        onChange={() => toggleField(f.key)}
                      />
                      <span className="min-w-0">
                        <span className="text-fg-2">{f.label}</span>
                        {note && (
                          <span className="flex items-center gap-1 text-2xs text-fg-muted">
                            {!allowed && <FaLock size={8} />}
                            {note}
                          </span>
                        )}
                      </span>
                    </label>
                    {canFilter && (
                      <button
                        type="button"
                        onClick={() => setFilteringField(f)}
                        aria-label={`Filter ${f.label} values`}
                        title="Only include some values"
                        className={`touch-target inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-2xs font-medium transition-colors ${
                          filtered
                            ? "bg-secondary-600 text-white hover:bg-secondary-700"
                            : "text-fg-muted hover:bg-white hover:text-secondary-700"
                        }`}
                      >
                        <FaFilter size={8} />
                        {filtered ? filtered.length : "Filter"}
                      </button>
                    )}
                  </div>
                  {filtered && (
                    <p className="border-t border-secondary-200/60 px-3 py-1.5 text-2xs text-secondary-800">
                      Only: {filtered.map((v) => (v === "—" ? "(blank)" : v)).join(", ")}
                      {!checked && " (not a column)"}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </Step>
      )}

      {def && (
        <Step n={4} title="Layout and output">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              ["list", "List", "One row per record with the ticked fields."],
              [
                "summary",
                "Summary (counts)",
                "Counts per combination of the ticked fields. Sex becomes Male / Female columns; names and IDs are left out.",
              ],
            ].map(([value, label, hint]) => (
              <label
                key={value}
                className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2.5 ${
                  layout === value ? "border-secondary-300 bg-secondary-50/60" : "border-line hover:bg-subtle"
                }`}
              >
                <input
                  type="radio"
                  name="cr-layout"
                  className="mt-1 accent-secondary-600"
                  checked={layout === value}
                  onChange={() => setLayout(value)}
                />
                <span>
                  <span className="block text-sm font-medium text-fg-2">{label}</span>
                  <span className="block text-xs text-fg-muted">{hint}</span>
                </span>
              </label>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={build}
              disabled={loading || downloading}
              className="flex items-center justify-center gap-2 rounded-lg border border-secondary-200 bg-secondary-50 px-5 py-2.5 text-sm font-semibold text-secondary-700 transition-colors hover:bg-secondary-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <span className="h-3.5 w-3.5 rounded-full border-2 border-secondary-600 border-t-transparent animate-spin" />
              ) : (
                <FaEye size={13} />
              )}
              Preview
            </button>
            <Button
              variant="primary"
              type="button"
              className="flex-1"
              onClick={download}
              disabled={loading || downloading}
            >
              {downloading ? (
                <span className="h-3.5 w-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
              ) : (
                <FaDownload size={12} />
              )}
              {downloading ? "Creating PDF…" : "Download PDF"}
            </Button>
          </div>
          {error && (
            <p className="flex items-center gap-1.5 text-xs text-danger">
              <FaExclamationTriangle size={11} /> {error}
            </p>
          )}
        </Step>
      )}

      {filteringField && (
        <FieldValuesModal
          key={filteringField.key}
          field={filteringField}
          selected={activeValueFilters[filteringField.key] || []}
          loadValues={() => loadValues(filteringField.key)}
          onApply={(values) => {
            setValueFilter(filteringField.key, values);
            setFilteringField(null);
          }}
          onClose={() => setFilteringField(null)}
        />
      )}

      {result && table && (
        <section className="rounded-xl border border-line-subtle bg-white p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-fg">
              <FaCheckCircle size={12} className="text-success" />
              Preview — {def.label}
            </h3>
            <span className="text-xs text-fg-muted">
              {result.rows.length.toLocaleString("en-US")} records
              {layout === "list" && table.body.length > PREVIEW_ROWS
                ? ` · showing the first ${PREVIEW_ROWS}; the PDF has all`
                : ""}
            </span>
          </div>
          {(result.truncated || result.notice || (result.masked && def.people)) && (
            <div className="space-y-1 text-xs text-fg-muted">
              {result.notice && <p>{result.notice}</p>}
              {result.truncated && (
                <p className="flex items-center gap-1.5 text-secondary-700">
                  <FaInfoCircle size={10} />
                  Cut at the first {result.maxRows.toLocaleString("en-US")} records. Narrow the filters to see the rest.
                </p>
              )}
              {result.masked && def.people && <p>Names and emails are masked for your account.</p>}
            </div>
          )}
          {table.body.length === 0 ? (
            <p className="py-6 text-center text-sm text-fg-muted">No records match the selected filters.</p>
          ) : (
            <div className="max-h-[32rem] overflow-auto rounded-lg border border-line">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-subtle text-2xs uppercase tracking-wider text-fg-muted">
                  <tr>
                    {table.head.map((h, i) => (
                      <th
                        key={h + i}
                        className={`whitespace-nowrap px-3 py-2 ${table.rightAligned.includes(i) ? "text-right" : ""}`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(layout === "list" ? table.body.slice(0, PREVIEW_ROWS) : table.body).map((row, r) => {
                    const isTotal = table.totalRow && r === table.body.length - 1;
                    return (
                      <tr
                        key={r}
                        className={`border-t border-line-subtle align-top ${isTotal ? "bg-subtle font-semibold" : ""}`}
                      >
                        {row.map((cell, c) => (
                          <td
                            key={c}
                            className={`px-3 py-1.5 text-fg-3 ${table.rightAligned.includes(c) ? "text-right tabular-nums" : ""}`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
