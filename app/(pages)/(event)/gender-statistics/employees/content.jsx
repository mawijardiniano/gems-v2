"use client";

import { useEffect, useMemo, useState } from "react";
import { FaUserTie, FaLightbulb, FaFileDownload } from "react-icons/fa";
import { AGE_GROUP_ORDER } from "../components/ageGroups";
import { OFFICE_OPTIONS } from "@/data/lib/colleges";
import {
  useGenderStats,
  LoadingState,
  ErrorState,
  SummaryCards,
  SexDonut,
  GenderIdentityDonut,
  SexTable,
  DemographicTable,
  MultiSelect,
  YearTotalsTable,
  YearSexDonuts,
  YearGroupedBars,
  YearComparisonTable,
} from "../components/GenderStatsShared";
import {
  APPOINTMENT_ORDER,
  CATEGORY_ORDER,
  EMPTY_EMPLOYEE_FILTERS,
  LIVE_APPOINTMENT_STATUSES,
  LIVE_PERSONNEL_TYPES,
  POSITION_LEVEL_ORDER,
  activeFilterCount,
  computeEmployeeStats,
  departmentOptions,
  filterEmployeeRecords,
} from "../components/employeeStats";
import {
  SAMPLE_EMPLOYEE_PROFILE_COUNT as SAMPLE_EMPLOYEE_COUNT,
  SAMPLE_EMPLOYEE_PROFILE_RECORDS as SAMPLE_EMPLOYEE_RECORDS,
} from "../components/sampleProfileRecords";
import {
  QUICK_REPORT_OPTIONS,
  downloadQuickReport,
} from "../components/quickReports";

function buildInsights(data) {
  const t = data?.totals;
  if (!t || !t.total) return [];
  const insights = [];

  insights.push(
    `Female employees constitute ${t.pctFemale}% of the total employee population (${t.Female.toLocaleString()} of ${t.total.toLocaleString()}).`,
  );
  insights.push(
    `Male employees account for ${t.pctMale}% (${t.Male.toLocaleString()}) of employees.`,
  );

  const offices = (data.byOffice || []).filter((o) => o.total >= 3);
  if (offices.length > 1) {
    const mostFemale = [...offices].sort(
      (a, b) => b.pctFemale - a.pctFemale,
    )[0];
    const mostMale = [...offices].sort((a, b) => a.pctFemale - b.pctFemale)[0];
    insights.push(
      `${mostFemale.office} has the highest share of female employees (${mostFemale.pctFemale}%).`,
    );
    insights.push(
      `${mostMale.office} is the most male-dominated office (${100 - mostMale.pctFemale}% male).`,
    );
    insights.push(
      `${offices[0].office} is the largest office by headcount (${offices[0].total.toLocaleString()} employees).`,
    );
  }

  const appointments = data.byAppointment || [];
  if (appointments.length > 0) {
    insights.push(
      `${appointments[0].status} is the most common appointment status (${appointments[0].total.toLocaleString()} employees).`,
    );
  }

  if (t.lgbtqia > 0) {
    insights.push(
      `${t.lgbtqia.toLocaleString()} employee${t.lgbtqia === 1 ? "" : "s"} (${t.pctLgbtqia}%) identify as LGBTQIA+.`,
    );
  }

  return insights;
}

/* The page opens on the newest academic year the active dataset carries rather
   than every year, so the headline figures describe the latest term instead of
   a multi-year rollup. The year is read from the data (see `newestYear`), not
   hard-coded, so a rollover needs no code change. "Clear filters" restores
   this default rather than "All academic years". */
const baselineEmployeeFilters = (year) => ({
  ...EMPTY_EMPLOYEE_FILTERS,
  schoolYear: year ? [year] : [],
});

export default function EmployeeGenderStatsContent() {
  const [filters, setFilters] = useState(EMPTY_EMPLOYEE_FILTERS);
  /* The year last applied as the default, or null before the first options
     arrive. Lets the default follow the data without overriding a reader's
     own year choice. */
  const [autoYear, setAutoYear] = useState(null);
  /* Live data is the default; the synthetic dataset is opt-in via the toggle. */
  const [useSample, setUseSample] = useState(false);

  const setFilter = (key) => (value) =>
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      /* The department list depends on the offices, so drop departments that
         no longer belong to any selected office (same as student programs). */
      if (key === "office") {
        const choices = departmentOptions(SAMPLE_EMPLOYEE_RECORDS, value);
        next.department = (next.department || []).filter((d) =>
          choices.includes(d),
        );
      }
      return next;
    });

  /* Live data only supports the filters the database backs: personnel type
     (employment_status), college/office, employment status (appointment) and
     a single academic year (ProfileTerm). Selecting two or more years compares
     them in sample mode only; live, no year is sent and all years count. */
  const params = useMemo(
    () => ({
      ...(filters.schoolYear.length === 1
        ? { school_year: filters.schoolYear[0] }
        : {}),
      ...(filters.office.length ? { college: filters.office.join(",") } : {}),
      ...(filters.personnelType.length
        ? { personnel_type: filters.personnelType.join(",") }
        : {}),
      ...(filters.appointmentStatus.length
        ? { appointment_status: filters.appointmentStatus.join(",") }
        : {}),
      ...(filters.ageGroups.length
        ? { age_group: filters.ageGroups.join(",") }
        : {}),
      ...(filters.sexes.length ? { sex: filters.sexes.join(",") } : {}),
      ...(filters.demographics.length
        ? { demographic: filters.demographics.join(",") }
        : {}),
    }),
    [
      filters.schoolYear,
      filters.office,
      filters.personnelType,
      filters.appointmentStatus,
      filters.ageGroups,
      filters.demographics,
      filters.sexes,
    ],
  );

  const { data, loading, error, refetch } = useGenderStats("employees", params);

  /* Demo dataset: individual records (../components/sampleProfileRecords)
     expanded from the curated totals, so every filter â€” including the
     sample-only Department and Position Level dimensions â€” re-aggregates the
     same way the API would. The JSON snapshot in data/sample-profiles.json
     is only a fixture for tests/scripts; regenerate it with
     `node scripts/generate-sample-profiles.mjs`. */
  const filteredSampleRecords = useMemo(
    () => filterEmployeeRecords(SAMPLE_EMPLOYEE_RECORDS, filters),
    [filters],
  );
  const sampleStats = useMemo(
    () => computeEmployeeStats(filteredSampleRecords, SAMPLE_EMPLOYEE_RECORDS),
    [filteredSampleRecords],
  );

  const activeData = useSample ? sampleStats : data;

  /* Comparison mode (sample-only; the live API filters by one year at a
     time): one stats payload per selected academic year. */
  const selectedYears = useMemo(
    () => [...(filters.schoolYear || [])].sort(),
    [filters.schoolYear],
  );
  const comparing = selectedYears.length >= 2;
  const perYear = useMemo(() => {
    if (!useSample || !comparing) return [];
    return selectedYears.map((year) => ({
      year,
      stats: computeEmployeeStats(
        filterEmployeeRecords(SAMPLE_EMPLOYEE_RECORDS, {
          ...filters,
          schoolYear: [year],
        }),
        SAMPLE_EMPLOYEE_RECORDS,
      ),
    }));
  }, [useSample, comparing, selectedYears, filters]);
  const showComparison = useSample && comparing && perYear.length >= 2;

  const totals = activeData?.totals || { Female: 0, Male: 0, total: 0 };
  const insights = useMemo(() => buildInsights(activeData), [activeData]);
  const showContent = useSample || (!loading && !!data);
  /* The default academic year is the page's resting state, not a filter the
     reader applied, so it is subtracted out: "Clear filters" stays hidden on
     load and counts only the dimensions the reader actually narrowed. */
  const baselineFilters = useMemo(
    () => baselineEmployeeFilters(autoYear),
    [autoYear],
  );
  const filterCount =
    activeFilterCount(filters) - activeFilterCount(baselineFilters);

  /* Live profiles mostly have employment_information blank, so the API reports
     them under "Unspecified" â€” counted here for the coverage warning below. */
  const liveUnspecifiedEmployment = useMemo(() => {
    const row = (data?.byEmploymentStatus || []).find(
      (entry) => entry.status === "Unspecified",
    );
    return row?.total || 0;
  }, [data]);

  const personnelTypeOptions = useSample
    ? CATEGORY_ORDER
    : LIVE_PERSONNEL_TYPES;
  const appointmentOptions = useSample
    ? APPOINTMENT_ORDER
    : LIVE_APPOINTMENT_STATUSES;
  const departmentChoices = useMemo(
    () => departmentOptions(SAMPLE_EMPLOYEE_RECORDS, filters.office),
    [filters.office],
  );

  /* Academic-year options follow the active dataset: sample mode lists the
     five sample years (2020-2021 to 2024-2025), live mode the years that hold
     employee term rows. */
  const schoolYearOptions = activeData?.schoolYears || [];
  const newestYear = [...schoolYearOptions].sort().at(-1) || "";

  /* Moves the default year to the newest one whenever the options change
     (first load, sample/live toggle, a new term). Only a filter still sitting
     on the previous default is moved — a year the reader picked, or cleared to
     "All academic years", is left alone. Waits for data so a loading or failed
     request does not wipe the default. */
  useEffect(() => {
    if (!activeData) return;
    setFilters((prev) => {
      const years = prev.schoolYear || [];
      /* No previous default (null) or an all-years default ("") means an
         empty selection is the untouched state. */
      const untouched = autoYear
        ? years.length === 1 && years[0] === autoYear
        : years.length === 0;
      if (!untouched) return prev;
      return { ...prev, schoolYear: newestYear ? [newestYear] : [] };
    });
    setAutoYear(newestYear || "");
  }, [newestYear, !!activeData]);

  /* Printed on the quick-report PDFs so a filtered report is self-describing. */
  const filterSummary = useMemo(() => {
    const parts = [];
    if (filters.personnelType.length)
      parts.push(`Personnel Type: ${filters.personnelType.join(", ")}`);
    if (filters.office.length)
      parts.push(`College/Office: ${filters.office.join(", ")}`);
    if (filters.department.length)
      parts.push(`Department: ${filters.department.join(", ")}`);
    if (filters.appointmentStatus.length) {
      parts.push(`Employment Status: ${filters.appointmentStatus.join(", ")}`);
    }
    if (filters.positionLevel.length) {
      parts.push(`Position Level: ${filters.positionLevel.join(", ")}`);
    }
    /* Live mode filters by one year only (see params); with more selected,
       the live figures span all years, so the label must not name them. */
    if (
      filters.schoolYear.length &&
      (useSample || filters.schoolYear.length === 1)
    ) {
      parts.push(`Academic Year: ${filters.schoolYear.join(", ")}`);
    }
    if (filters.demographics.length) {
      parts.push(`Demographic Profile: ${filters.demographics.join(", ")}`);
    }
    if (filters.ageGroups.length) {
      parts.push(`Age Group: ${filters.ageGroups.join(", ")}`);
    }
    if (filters.sexes.length) {
      parts.push(`Sex: ${filters.sexes.join(", ")}`);
    }
    return parts.join(" | ");
  }, [filters, useSample]);

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-fg flex items-center gap-3">
          <span className="h-10 w-10 rounded-xl bg-gradient-to-br from-secondary-600 to-secondary-400 flex items-center justify-center text-white shadow-lg shadow-secondary-200">
            <FaUserTie size={18} />
          </span>
          Employee Gender Statistics
        </h1>
        <p className="text-fg-muted text-sm mt-1">
          Explore the distribution of female and male employees by sex, office,
          appointment status, and other demographic indicators.
        </p>
      </div>

      {/* ===== FILTERS ===== */}
      <div className="rounded-xl border border-line-subtle bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col">
            <label className="text-xs font-medium text-fg-muted mb-1 block">
              Academic Year
            </label>
            <MultiSelect
              label="Academic Year"
              allLabel="All academic years"
              options={schoolYearOptions}
              value={filters.schoolYear}
              onChange={setFilter("schoolYear")}
            />
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-medium text-fg-muted mb-1 block">
              Personnel Type
            </label>
            <MultiSelect
              label="Personnel Type"
              allLabel="All personnel types"
              options={personnelTypeOptions}
              value={filters.personnelType}
              onChange={setFilter("personnelType")}
            />
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-medium text-fg-muted mb-1 block">
              College/Office
            </label>
            <MultiSelect
              label="College/Office"
              allLabel="All colleges/offices"
              options={OFFICE_OPTIONS}
              value={filters.office}
              onChange={setFilter("office")}
            />
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-medium text-fg-muted mb-1 block">
              Department
            </label>
            <MultiSelect
              label="Department"
              allLabel="All departments"
              options={departmentChoices}
              value={filters.department}
              onChange={setFilter("department")}
            />
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-medium text-fg-muted mb-1 block">
              Employment Status
            </label>
            <MultiSelect
              label="Employment Status"
              allLabel="All employment statuses"
              options={appointmentOptions}
              value={filters.appointmentStatus}
              onChange={setFilter("appointmentStatus")}
            />
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-medium text-fg-muted mb-1 block">
              Position Level
            </label>
            <MultiSelect
              label="Position Level"
              allLabel="All position levels"
              options={POSITION_LEVEL_ORDER}
              value={filters.positionLevel}
              onChange={setFilter("positionLevel")}
            />
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-medium text-fg-muted mb-1 block">
              Demographic Profile
            </label>
            <MultiSelect
              label="Demographic Profile"
              allLabel="All demographics"
              options={activeData?.demographicOptions || []}
              value={filters.demographics}
              onChange={setFilter("demographics")}
            />
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-medium text-fg-muted mb-1 block">
              Age Group
            </label>
            <MultiSelect
              label="Age Group"
              allLabel="All age groups"
              options={
                activeData?.ageGroups?.length
                  ? activeData.ageGroups
                  : AGE_GROUP_ORDER
              }
              value={filters.ageGroups}
              onChange={setFilter("ageGroups")}
            />
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-medium text-fg-muted mb-1 block">
              Sex
            </label>
            <MultiSelect
              label="Sex"
              allLabel="All sexes"
              options={activeData?.sexes || ["Female", "Male"]}
              value={filters.sexes}
              onChange={setFilter("sexes")}
            />
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-medium text-fg-muted mb-1 block">
              Data source
            </label>
            <button
              type="button"
              onClick={() => setUseSample((prev) => !prev)}
              aria-pressed={useSample}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                useSample
                  ? "border-secondary-300 bg-secondary-50 text-secondary-700"
                  : "border-line bg-white text-fg-3 hover:bg-subtle"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  useSample ? "bg-secondary-500" : "bg-gray-300"
                }`}
              />
              {useSample ? "Sample data: ON" : "Use sample data"}
            </button>
          </div>
          {filterCount > 0 && (
            <button
              type="button"
              onClick={() => setFilters(baselineFilters)}
              className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-medium text-fg-4 transition-colors hover:bg-subtle"
            >
              Clear filters ({filterCount})
            </button>
          )}
        </div>
        <p className="text-xs text-fg-muted">
          {useSample
            ? `Filters re-aggregate the sample records in your browser â€” ${filteredSampleRecords.length.toLocaleString()} of ${SAMPLE_EMPLOYEE_COUNT.toLocaleString()} employees match. Department, Position Level and Academic Year exist in the sample dataset only; the live database does not store them.`
            : "Live data can be filtered by personnel type, college/office, employment status and one academic year. Department and Position Level are available with sample data only."}
        </p>
      </div>

      {!useSample && filters.schoolYear.length > 1 && (
        <div className="rounded-lg border border-secondary-200 bg-secondary-50 px-4 py-3 text-xs text-secondary-800">
          Year-by-year comparison uses sample data only. Live figures below
          count all academic years — select a single year to filter them.
        </div>
      )}

      {useSample && (
        <div className="rounded-lg border border-secondary-200 bg-secondary-50 px-4 py-3 text-xs text-secondary-800">
          Showing synthetic <strong>sample data</strong> built from
          <code className="mx-1">data/sample-profiles.json</code>(
          {SAMPLE_EMPLOYEE_COUNT.toLocaleString()} named employees · 413 female
          / 272 male / 26 LGBTQIA+), expanded into individual records with a
          five-year appointment history (2020-2021 to 2024-2025) so the filters
          compose. Your database is not being read and nothing is saved â€” turn
          the toggle off to return to live data.
        </div>
      )}

      {!useSample && error && <ErrorState message={error} onRetry={refetch} />}
      {!useSample && loading && <LoadingState />}

      {!useSample &&
        !loading &&
        data &&
        filterCount > 0 &&
        totals.total === 0 && (
          <div className="rounded-lg border border-secondary-200 bg-secondary-50 px-4 py-3 text-xs text-secondary-800">
            No employees match the selected filters.
            {liveUnspecifiedEmployment > 0 && (
              <>
                {" "}
                {liveUnspecifiedEmployment.toLocaleString()} of{" "}
                {(data.totals?.total || 0).toLocaleString()} employee profiles
                have no employment information recorded (personnel type,
                employment status and office are blank), so these filters can
                only match the profiles that do.
              </>
            )}
          </div>
        )}

      {showContent && (
        <>
          {showComparison ? (
            <>
              <YearTotalsTable perYear={perYear} what="Employees" />
              <YearSexDonuts perYear={perYear} />
              <YearGroupedBars
                title="Personnel by College / Office"
                perYear={perYear}
                rowsOf={(s) => s.byOffice}
                nameKey="office"
                height={320}
              />
              <YearGroupedBars
                title="Personnel by Teaching Category"
                perYear={perYear}
                rowsOf={(s) => s.byTeaching}
                nameKey="name"
              />
              <YearGroupedBars
                title="Personnel by Category"
                perYear={perYear}
                rowsOf={(s) => s.byCategory}
                nameKey="category"
              />
              <YearGroupedBars
                title="Personnel by Appointment Status"
                perYear={perYear}
                rowsOf={(s) => s.byAppointment}
                nameKey="status"
              />
              <YearGroupedBars
                title="Personnel by Position Level"
                perYear={perYear}
                rowsOf={(s) => s.byPositionLevel}
                nameKey="level"
              />
              <YearGroupedBars
                title="Personnel by Age Group"
                perYear={perYear}
                rowsOf={(s) => s.byAgeGroup}
                nameKey="age_group"
              />
              <YearComparisonTable
                title="Demographic Profile (Institutional Data)"
                perYear={perYear}
                rowsOf={(s) => s.demographics}
                nameKey="label"
              />
              <p className="text-xs text-fg-muted">
                Insights and quick reports below describe the combined selection
                ({selectedYears.join(", ")}).
              </p>
            </>
          ) : (
            <>
              <SummaryCards totals={totals} what="Employees" />

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                <SexDonut totals={totals} what="employees" />
                <GenderIdentityDonut rows={activeData.byGenderIdentity || []} />
              </div>

              {/* Teaching vs non-teaching is a two-bucket rollup of the three-way
              Personnel Category below, so the two are kept apart by a heading:
              the Faculty row appears in both with identical figures, and side
              by side they read as a double count. */}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-fg-muted">
                  Teaching vs Non-Teaching
                </p>
                <SexTable
                  title="Personnel by Teaching Category and Sex"
                  data={activeData.byTeaching || []}
                  nameKey="name"
                  nameHeader="Teaching Category"
                  describe={{ what: "employees", groups: "teaching categories" }}
                />
              </div>

              <p className="mb-2 mt-2 text-xs font-semibold uppercase tracking-wider text-fg-muted">
                Detailed Breakdown
              </p>

              {Array.isArray(activeData.byCategory) &&
                activeData.byCategory.length > 0 && (
                  <SexTable
                    title="Personnel Category and Sex"
                    data={activeData.byCategory}
                    nameKey="category"
                    nameHeader="Personnel Category"
                    describe={{ what: "employees", groups: "personnel categories" }}
                  />
                )}

              {Array.isArray(activeData.byAcademicYear) &&
                activeData.byAcademicYear.length > 0 && (
                  <SexTable
                    title="Personnel by Academic Year and Sex"
                    subtitle="Headcount on board each sample year"
                    data={activeData.byAcademicYear}
                    nameKey="school_year"
                    nameHeader="Academic Year"
                    describe={{ what: "employees", groups: "academic years" }}
                  />
                )}

              {Array.isArray(activeData.byEmploymentStatus) &&
                activeData.byEmploymentStatus.length > 0 && (
                  <SexTable
                    title="Personnel by Employment Type and Sex"
                    data={activeData.byEmploymentStatus}
                    nameKey="status"
                    nameHeader="Employment Type"
                    describe={{ what: "employees", groups: "employment types" }}
                  />
                )}

              {Array.isArray(activeData.byPositionLevel) &&
                activeData.byPositionLevel.length > 0 && (
                  <SexTable
                    title="Personnel by Position Level and Sex"
                    data={activeData.byPositionLevel}
                    nameKey="level"
                    nameHeader="Position Level"
                    describe={{ what: "employees", groups: "position levels" }}
                  />
                )}

              {Array.isArray(activeData.byAcademicRank) &&
                activeData.byAcademicRank.length > 0 && (
                  <SexTable
                    title="Personnel by Academic Rank and Sex"
                    subtitle="Faculty only"
                    data={activeData.byAcademicRank}
                    nameKey="rank"
                    nameHeader="Academic Rank"
                    describe={{ what: "employees", groups: "academic ranks" }}
                  />
                )}

              <SexTable
                title="Personnel by Age Group and Sex"
                data={activeData.byAgeGroup || []}
                nameKey="age_group"
                nameHeader="Age Group"
                describe={{ what: "employees", groups: "age groups" }}
              />

              {/* Civil status and religion are PII: the API returns them from the
              vault, and the sample toggle returns the same row shape. Stacked
              rather than side by side - religion has 9 rows and civil status 5,
              so a two-column grid stretched the shorter card into whitespace. */}
              <SexTable
                title="Personnel by Civil Status and Sex"
                data={activeData.civilData || []}
                nameKey="name"
                nameHeader="Civil Status"
                describe={{ what: "employees", groups: "civil statuses" }}
              />
              <SexTable
                title="Personnel by Religion and Sex"
                data={activeData.religionData || []}
                nameKey="name"
                nameHeader="Religion"
                describe={{ what: "employees", groups: "religions" }}
              />

              <SexTable
                title="Personnel by Appointment Status and Sex"
                data={activeData.byAppointment || []}
                nameKey="status"
                nameHeader="Appointment Status"
                describe={{ what: "employees", groups: "appointment statuses" }}
              />

              <SexTable
                title="Personnel by College / Office and Sex"
                data={activeData.byOffice || []}
                nameKey="office"
                nameHeader="College / Office"
                describe={{ what: "employees", groups: "colleges / offices" }}
              />

              <DemographicTable
                rows={activeData.demographics || []}
                total={totals.total}
              />
            </>
          )}
          <KeyInsightsCard insights={insights} />
          <QuickReportsCard
            data={activeData}
            useSample={useSample}
            filterSummary={filterSummary}
            college={filters.office}
          />
        </>
      )}
    </div>
  );
}

/* Buttons shared by the quick-report card, so the sample-data and live-data
   variants look identical. */
const QUICK_REPORT_BTN_CLS =
  "inline-flex items-center gap-2 rounded-lg border border-line bg-white px-4 py-2 text-xs font-medium text-fg-3 transition-colors hover:bg-secondary-50 hover:border-secondary-200 hover:text-secondary-600 disabled:opacity-50 disabled:cursor-not-allowed";

function QuickReportsCard({ data, useSample, filterSummary, college }) {
  const [busy, setBusy] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [status, setStatus] = useState("");

  const downloadEmployeeReport = async () => {
    setDownloading(true);
    setStatus("");
    try {
      const query = new URLSearchParams({ type: "employees" });
      /* The PDF endpoint takes a single college — send the first selection and
         let the on-screen stats carry the full multi-select. */
      const colleges = Array.isArray(college)
        ? college.filter(Boolean)
        : college
          ? [college]
          : [];
      if (colleges.length) query.set("college", colleges[0]);
      const res = await fetch(
        `/api/analytics/sex-disaggregated-data/report?${query.toString()}`,
        { method: "GET" },
      );
      if (!res.ok) throw new Error("Failed to generate report");
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      const filename =
        (res.headers.get("content-disposition") || "").split("filename=")[1] ||
        "employee-gender-statistics-report.pdf";
      link.href = url;
      link.download = filename.replace(/"/g, "");
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setStatus("Report ready â€” download started.");
    } catch (err) {
      setStatus("Could not generate the report. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  /* Sample data never reaches the server, so the sample quick reports are built
     in the browser from the JSON already rendered on the page. */
  const downloadSampleReport = async (kind, label) => {
    setBusy(kind);
    setStatus("");
    try {
      await downloadQuickReport(kind, data, {
        isSample: useSample,
        filterSummary,
      });
      setStatus(`${label.replace(" (PDF)", "")} ready â€” download started.`);
    } catch (err) {
      console.error("Quick report generation failed:", err);
      setStatus("Could not generate the report. Please try again.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="rounded-xl border border-line-subtle bg-white p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-fg mb-4">
        <FaFileDownload className="inline-block mr-1.5 align-[-2px] text-secondary-600" />{" "}
        Quick Reports
      </h3>
      <div className="flex flex-wrap gap-3">
        {useSample ? (
          QUICK_REPORT_OPTIONS.map((report) => (
            <button
              key={report.kind}
              type="button"
              onClick={() => downloadSampleReport(report.kind, report.label)}
              disabled={Boolean(busy)}
              className={QUICK_REPORT_BTN_CLS}
            >
              {busy === report.kind ? "Generatingâ€¦" : report.label}
            </button>
          ))
        ) : (
          <button
            type="button"
            onClick={downloadEmployeeReport}
            disabled={downloading}
            className={QUICK_REPORT_BTN_CLS}
          >
            {downloading ? "Generatingâ€¦" : "Employee Gender Report (PDF)"}
          </button>
        )}
        <a href="/gad-ars" className={QUICK_REPORT_BTN_CLS}>
          GAD Accomplishment Report
        </a>
      </div>
      {useSample && (
        <p className="text-xs text-fg-muted mt-2">
          Generated in your browser from the sample dataset â€” no database
          reads or writes.
        </p>
      )}
      {status && <p className="text-xs text-fg-muted mt-2">{status}</p>}
    </div>
  );
}

function KeyInsightsCard({ insights }) {
  const list = Array.isArray(insights) ? insights : [];
  return (
    <div className="rounded-xl border border-line-subtle bg-white p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-fg mb-4">
        <FaLightbulb className="inline-block mr-1.5 align-[-2px] text-secondary-500" />{" "}
        Key Insights
      </h3>
      {list.length === 0 ? (
        <p className="text-xs text-fg-muted italic">
          No insights available for the current data.
        </p>
      ) : (
        <ul className="space-y-2">
          {list.map((line, i) => (
            <li
              key={i}
              className="flex items-start gap-2 text-sm text-fg-3"
            >
              <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-secondary-500 shrink-0" />
              {line}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
