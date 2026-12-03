"use client";

import { useEffect, useMemo, useState } from "react";
import { FaUserGraduate, FaLightbulb, FaFileDownload } from "react-icons/fa";
import { AGE_GROUP_ORDER } from "../components/ageGroups";
import { COLLEGES, COLLEGE_TO_PROGRAMS } from "@/data/lib/colleges";
import {
  useGenderStats,
  LoadingState,
  ErrorState,
  SummaryCards,
  SexDonut,
  GenderIdentityDonut,
  StackedSexBar,
  StackedSexBarVertical,
  SexTable,
  DemographicTable,
  useGenderStatsByYears,
  YearMultiSelect,
  MultiSelect,
  YearTotalsTable,
  YearSexDonuts,
  YearGroupedBars,
  YearComparisonTable,
} from "../components/GenderStatsShared";
import {
  EMPTY_STUDENT_FILTERS,
  STUDENT_TYPE_ORDER,
  YEAR_LEVEL_ORDER,
  activeFilterCount,
  computeStudentStats,
  filterStudentRecords,
} from "../components/studentStats";
import {
  SAMPLE_STUDENT_PROFILE_COUNT as SAMPLE_STUDENT_COUNT,
  SAMPLE_STUDENT_PROFILE_RECORDS as SAMPLE_STUDENT_RECORDS,
} from "../components/sampleProfileRecords";
import {
  STUDENT_QUICK_REPORT_OPTIONS,
  downloadStudentQuickReport,
} from "../components/quickReportsStudents";

const CAMPUSES = ["Boac", "Gasan", "Sta. Cruz"];

const ALL_PROGRAMS = Object.values(COLLEGE_TO_PROGRAMS).flat();

const FILTER_LABELS = {
  campus: "Campus",
  college: "College",
  course: "Program",
  yearLevel: "Year Level",
  studentType: "Student Type",
  demographics: "Demographic Profile",
  schoolYear: "Academic Year",
  semester: "Semester",
  ageGroups: "Age Group",
  sexes: "Sex",
};

/** Human-readable one-liner of the active filters, printed on each PDF. */
function buildFilterSummary(filters) {
  return Object.entries(filters || {})
    .filter(([, value]) =>
      Array.isArray(value) ? value.length > 0 : Boolean(value),
    )
    .map(
      ([key, value]) =>
        `${FILTER_LABELS[key] || key}: ${Array.isArray(value) ? value.join(", ") : value}`,
    )
    .join("; ");
}

function buildInsights(data) {
  const t = data?.totals;
  if (!t || !t.total) return [];
  const insights = [];

  insights.push(
    `Female students constitute ${t.pctFemale}% of the total student population (${t.Female.toLocaleString()} of ${t.total.toLocaleString()}).`,
  );
  insights.push(
    `Male students account for ${t.pctMale}% (${t.Male.toLocaleString()}) of enrolled students.`,
  );

  const colleges = (data.byCollege || []).filter((c) => c.total >= 5);
  if (colleges.length > 1) {
    const mostFemale = [...colleges].sort(
      (a, b) => b.pctFemale - a.pctFemale,
    )[0];
    const mostMale = [...colleges].sort((a, b) => a.pctFemale - b.pctFemale)[0];
    insights.push(
      `${mostFemale.college} has the highest share of female students (${mostFemale.pctFemale}%).`,
    );
    insights.push(
      `${mostMale.college} is the most male-dominated college (${100 - mostMale.pctFemale}% male).`,
    );
    insights.push(
      `${colleges[0].college} is the largest college by enrollment (${colleges[0].total.toLocaleString()} students).`,
    );
  }

  const programs = data.byProgram || [];
  if (programs.length > 0) {
    insights.push(
      `${programs[0].program} is the largest program by enrollment (${programs[0].total.toLocaleString()} students, ${programs[0].pctFemale}% female).`,
    );
  }

  if (t.lgbtqia > 0) {
    insights.push(
      `${t.lgbtqia.toLocaleString()} student${t.lgbtqia === 1 ? "" : "s"} (${t.pctLgbtqia}%) identify as LGBTQIA+.`,
    );
  }

  return insights;
}

export default function StudentGenderStatsContent() {
  const [campuses, setCampuses] = useState([]);
  const [colleges, setColleges] = useState([]);
  const [courses, setCourses] = useState([]);
  /* Selected academic years, ascending. The latest one drives the single-year
     panels; two or more switch the page into comparison mode. */
  const [schoolYears, setSchoolYears] = useState([]);
  const schoolYear = schoolYears.length
    ? schoolYears[schoolYears.length - 1]
    : "";
  const [semesters, setSemesters] = useState([]);
  const [yearLevels, setYearLevels] = useState([]);
  const [studentType, setStudentType] = useState("");
  const [demographics, setDemographics] = useState([]);
  const [ageGroups, setAgeGroups] = useState([]);
  const [sexes, setSexes] = useState([]);
  /* Live data is the default; the synthetic dataset is opt-in via the toggle. */
  const [useSample, setUseSample] = useState(false);

  const params = useMemo(
    () => ({
      ...(ageGroups.length ? { age_group: ageGroups.join(",") } : {}),
      ...(sexes.length ? { sex: sexes.join(",") } : {}),
      ...(campuses.length ? { campus: campuses.join(",") } : {}),
      ...(colleges.length ? { college: colleges.join(",") } : {}),
      ...(courses.length ? { course: courses.join(",") } : {}),
      ...(schoolYear ? { school_year: schoolYear } : {}),
      ...(semesters.length ? { semester: semesters.join(",") } : {}),
      ...(yearLevels.length ? { year_level: yearLevels.join(",") } : {}),
      ...(studentType ? { student_type: studentType } : {}),

      ...(demographics.length ? { demographic: demographics.join(",") } : {}),
    }),
    [
      campuses,
      colleges,
      courses,
      schoolYear,
      semesters,
      yearLevels,
      studentType,
      demographics,
      ageGroups,
      sexes,
    ],
  );

  const { data, loading, error, refetch } = useGenderStats("students", params);

  const filters = useMemo(
    () => ({
      campus: campuses,
      college: colleges,
      course: courses,
      yearLevel: yearLevels,
      studentType,
      demographics,
      schoolYear,
      semester: semesters,
      ageGroups,
      sexes,
    }),
    [
      campuses,
      colleges,
      courses,
      yearLevels,
      studentType,
      demographics,
      schoolYear,
      semesters,
      ageGroups,
      sexes,
    ],
  );

  /* Demo dataset: individual records (../components/sampleProfileRecords), so
     every filter - including year level and student type - re-aggregates the
     same way the API would. The JSON snapshot in data/sample-profiles.json
     is only a fixture for tests/scripts; regenerate it with
     `node scripts/generate-sample-profiles.mjs`. */
  const filteredSampleRecords = useMemo(
    () => filterStudentRecords(SAMPLE_STUDENT_RECORDS, filters),
    [filters],
  );
  const sampleStats = useMemo(
    () => computeStudentStats(filteredSampleRecords, SAMPLE_STUDENT_RECORDS),
    [filteredSampleRecords],
  );

  const activeData = useSample ? sampleStats : data;

  /* Comparison mode: one stats payload per selected year. Sample mode
     re-aggregates the records; live mode fires one request per year. */
  const comparing = schoolYears.length >= 2;
  const sampleYearStats = useMemo(() => {
    if (!useSample || !comparing) return [];
    return schoolYears.map((year) => ({
      year,
      stats: computeStudentStats(
        filterStudentRecords(SAMPLE_STUDENT_RECORDS, {
          ...filters,
          schoolYear: year,
        }),
        SAMPLE_STUDENT_RECORDS,
      ),
    }));
  }, [useSample, comparing, schoolYears, filters]);

  const liveBaseParams = useMemo(() => {
    const { school_year, ...rest } = params;
    return rest;
  }, [params]);
  const live = useGenderStatsByYears(
    "students",
    liveBaseParams,
    schoolYears,
    !useSample && comparing,
  );
  const perYear = useSample ? sampleYearStats : live.results;
  const showComparison = comparing && perYear.length >= 2;

  const programOptions = useMemo(() => {
    if (colleges.length) {
      const union = [
        ...new Set(colleges.flatMap((c) => COLLEGE_TO_PROGRAMS[c] || [])),
      ];
      if (union.length) return union;
    }
    return ALL_PROGRAMS;
  }, [colleges]);

  /* Drop programs that no longer belong to any selected college. */
  useEffect(() => {
    if (!courses.length) return;
    const next = courses.filter((c) => programOptions.includes(c));
    if (next.length !== courses.length) setCourses(next);
  }, [programOptions, courses]);

  const yearLevelOptions = activeData?.yearLevels || YEAR_LEVEL_ORDER;

  const studentTypeOptions = activeData?.studentTypes || STUDENT_TYPE_ORDER;

  /* Academic-year and semester options follow the active dataset, so sample
     mode lists the five sample terms instead of the live ones (the sample
     dataset covers 2020-2021 to 2024-2025, the live data starts 2025-2026). */
  const schoolYearOptions = activeData?.schoolYears || [];
  const semesterOptions = activeData?.semesters || [];

  const totals = activeData?.totals || { Female: 0, Male: 0, total: 0 };
  const insights = useMemo(() => buildInsights(activeData), [activeData]);
  const showContent = useSample || (!loading && !!data);
  const filterCount = activeFilterCount(filters);

  const deltas = useMemo(() => {
    const years = activeData?.byAcademicYear || [];
    if (!schoolYear || years.length < 2) return null;
    const idx = years.findIndex((y) => y.school_year === schoolYear);
    if (idx <= 0) return null;
    const cur = years[idx];
    const prev = years[idx - 1];
    const pct = (curr, prv) =>
      prv > 0 ? Math.round(((curr - prv) / prv) * 1000) / 10 : null;
    return {
      Female: pct(cur.Female, prev.Female),
      Male: pct(cur.Male, prev.Male),
    };
  }, [activeData, schoolYear]);

  /* Always pin to a specific AY: default to the latest year and drop a year the
     current dataset does not contain (the sample dataset starts 2020-2021). */
  useEffect(() => {
    const years = activeData?.schoolYears || [];
    if (!years.length) return;
    const valid = schoolYears.filter((y) => years.includes(y));
    if (valid.length === 0) setSchoolYears([years[0]]);
    else if (valid.length !== schoolYears.length) setSchoolYears(valid);
  }, [activeData, schoolYears]);

  const clearFilters = () => {
    setCampuses(EMPTY_STUDENT_FILTERS.campus);
    setColleges(EMPTY_STUDENT_FILTERS.college);
    setCourses(EMPTY_STUDENT_FILTERS.course);
    setYearLevels(EMPTY_STUDENT_FILTERS.yearLevel);
    setStudentType(EMPTY_STUDENT_FILTERS.studentType);
    setDemographics([]);
    setSchoolYears([]);
    setSemesters(EMPTY_STUDENT_FILTERS.semester);
    setAgeGroups([]);
    setSexes([]);
  };

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6 animate-fade-in">
      {/* ===== HEADER ===== */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-fg flex items-center gap-3">
          <span className="h-10 w-10 rounded-xl bg-gradient-to-br from-pink-600 to-rose-600 flex items-center justify-center text-white shadow-lg shadow-pink-200">
            <FaUserGraduate size={18} />
          </span>
          Student Gender Statistics
        </h1>
        <p className="text-fg-muted text-sm mt-1">
          Explore the distribution of female and male students by sex, academic
          level, program, and other demographic indicators.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="text-xs font-medium text-fg-muted mb-1 block">
            Academic Year
          </label>
          <YearMultiSelect
            options={schoolYearOptions}
            value={schoolYears}
            onChange={setSchoolYears}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-fg-muted mb-1 block">
            Semester
          </label>
          <MultiSelect
            label="Semester"
            allLabel="All Semesters"
            options={semesterOptions}
            value={semesters}
            onChange={setSemesters}
            formatOption={(s) =>
              s === "1st"
                ? "1st Semester"
                : s === "2nd"
                  ? "2nd Semester"
                  : "Summer"
            }
          />
        </div>
        <div>
          <label className="text-xs font-medium text-fg-muted mb-1 block">
            Campus
          </label>
          <MultiSelect
            label="Campus"
            allLabel="All Campuses"
            options={CAMPUSES}
            value={campuses}
            onChange={setCampuses}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-fg-muted mb-1 block">
            College
          </label>
          <MultiSelect
            label="College"
            allLabel="All Colleges"
            options={COLLEGES}
            value={colleges}
            onChange={setColleges}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-fg-muted mb-1 block">
            Program
          </label>
          <MultiSelect
            label="Program"
            allLabel="All Programs"
            options={programOptions}
            value={courses}
            onChange={setCourses}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-fg-muted mb-1 block">
            Year Level
          </label>
          <MultiSelect
            label="Year Level"
            allLabel="All Year Levels"
            options={yearLevelOptions}
            value={yearLevels}
            onChange={setYearLevels}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-fg-muted mb-1 block">
            Demographic Profile
          </label>
          <MultiSelect
            label="Demographic Profile"
            allLabel="All demographics"
            options={activeData?.demographicOptions || []}
            value={demographics}
            onChange={setDemographics}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-fg-muted mb-1 block">
            Age Group
          </label>
          <MultiSelect
            label="Age Group"
            allLabel="All Age Groups"
            options={
              activeData?.ageGroups?.length
                ? activeData.ageGroups
                : AGE_GROUP_ORDER
            }
            value={ageGroups}
            onChange={setAgeGroups}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-fg-muted mb-1 block">
            Sex
          </label>
          <MultiSelect
            label="Sex"
            allLabel="All Sexes"
            options={activeData?.sexes || ["Female", "Male"]}
            value={sexes}
            onChange={setSexes}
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
                useSample ? "bg-secondary-500" : "bg-emerald-500"
              }`}
            />
            {useSample ? "Sample data" : "Live data"}
          </button>
        </div>
        {filterCount > 0 && (
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-medium text-fg-4 transition-colors hover:bg-subtle"
          >
            Clear filters ({filterCount})
          </button>
        )}
      </div>

      {useSample && (
        <div className="rounded-lg border border-secondary-200 bg-secondary-50 px-4 py-3 text-xs text-secondary-800">
          Showing synthetic <strong>sample data</strong> for{" "}
          {SAMPLE_STUDENT_COUNT.toLocaleString()} students with a five-year
          enrollment history (2020-2021 to 2024-2025), expanded into individual
          records from <code className="mx-1">data/sample-profiles.json</code>{" "}
          so every filter composes. Your database is not being read and nothing
          is saved - turn the toggle off to return to live data.
        </div>
      )}

      {!useSample && error && <ErrorState message={error} onRetry={refetch} />}

      <p className="text-xs text-fg-muted -mt-2">
        Students enrolled in both semesters of the same academic year are
        counted once per year.
      </p>

      {!useSample && loading && <LoadingState />}

      {useSample && filterCount > 0 && filteredSampleRecords.length === 0 && (
        <div className="rounded-lg border border-secondary-200 bg-secondary-50 px-4 py-3 text-xs text-secondary-800">
          No sample students match the selected filters -{" "}
          <button
            type="button"
            onClick={clearFilters}
            className="font-semibold underline underline-offset-2"
          >
            clear the filters
          </button>{" "}
          to see all {SAMPLE_STUDENT_COUNT.toLocaleString()} students.
        </div>
      )}

      {showContent && (
        <>
          {comparing && !useSample && live.loading && (
            <LoadingState label="Loading selected academic years…" />
          )}
          {comparing && !useSample && live.error && (
            <ErrorState message={live.error} onRetry={refetch} />
          )}
          {showComparison ? (
            <>
              <YearTotalsTable perYear={perYear} what="Students" />
              <YearSexDonuts perYear={perYear} />
              <YearGroupedBars
                title="Students by Academic Level"
                perYear={perYear}
                rowsOf={(s) => s.byLevel}
                nameKey="level"
              />
              <YearGroupedBars
                title="Students by Student Type"
                perYear={perYear}
                rowsOf={(s) => s.byStudentType}
                nameKey="type"
              />
              <YearGroupedBars
                title="Students by Year Level"
                perYear={perYear}
                rowsOf={(s) => s.byYearLevel}
                nameKey="year_level"
              />
              <YearGroupedBars
                title="Students by Age Group"
                perYear={perYear}
                rowsOf={(s) => s.byAgeGroup}
                nameKey="age_group"
              />
              <YearGroupedBars
                title="Students by College / Unit"
                perYear={perYear}
                rowsOf={(s) => s.byCollege}
                nameKey="college"
                height={320}
              />
              <StackedSexBarVertical
                title="Enrollment by Academic Year and Sex"
                data={activeData.byAcademicYear || []}
                nameKey="school_year"
              />
              <YearComparisonTable
                title="Top Programs by Gender Population"
                perYear={perYear}
                rowsOf={(s) => s.byProgram}
                nameKey="program"
                nameHeader="Program"
              />
              <YearComparisonTable
                title="Demographic Profile (Institutional Data)"
                perYear={perYear}
                rowsOf={(s) => s.demographics}
                nameKey="label"
              />
              <p className="text-xs text-fg-muted">
                Insights and quick reports below describe the latest selected
                year (AY {schoolYear}).
              </p>
            </>
          ) : (
            <>
              <SummaryCards totals={totals} what="Students" deltas={deltas} />

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                <SexDonut totals={totals} what="students" />
                <GenderIdentityDonut rows={activeData.byGenderIdentity || []} />
                <div className="xl:col-span-2">
                  <StackedSexBarVertical
                    title="Students by Academic Level and Sex"
                    data={activeData.byLevel || []}
                    nameKey="level"
                    describe={{ what: "students", groups: "academic levels" }}
                  />
                </div>
              </div>

              {Array.isArray(activeData.byStudentType) &&
                activeData.byStudentType.length > 0 && (
                  <StackedSexBarVertical
                    title="Students by Student Type and Sex"
                    data={activeData.byStudentType}
                    nameKey="type"
                    describe={{ what: "students", groups: "student types" }}
                  />
                )}

              {Array.isArray(activeData.byYearLevel) &&
                activeData.byYearLevel.length > 0 && (
                  <StackedSexBarVertical
                    title="Students by Year Level and Sex"
                    data={activeData.byYearLevel}
                    nameKey="year_level"
                    describe={{ what: "students", groups: "year levels" }}
                  />
                )}

              <StackedSexBarVertical
                title="Students by Age Group and Sex"
                data={activeData.byAgeGroup || []}
                nameKey="age_group"
                describe={{ what: "students", groups: "age groups" }}
              />

              {/* Civil status and religion are PII: the API returns them from the
              vault, and the sample toggle returns the same row shape. Stacked
              rather than side by side - religion has 9 rows and civil status 5,
              so a two-column grid stretched the shorter card into whitespace. */}
              <SexTable
                title="Students by Civil Status and Sex"
                data={activeData.civilData || []}
                nameKey="name"
                nameHeader="Civil Status"
                describe={{ what: "students", groups: "civil statuses" }}
              />
              <SexTable
                title="Students by Religion and Sex"
                data={activeData.religionData || []}
                nameKey="name"
                nameHeader="Religion"
                describe={{ what: "students", groups: "religions" }}
              />

              <StackedSexBar
                title="Students by College / Unit and Sex"
                data={activeData.byCollege || []}
                nameKey="college"
                describe={{ what: "students", groups: "colleges / units" }}
              />

              <StackedSexBarVertical
                title="Enrollment by Academic Year and Sex"
                data={activeData.byAcademicYear || []}
                nameKey="school_year"
                describe={{ what: "students", groups: "academic years" }}
              />

              <TopProgramsTable rows={activeData.byProgram || []} />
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
            filters={filters}
          />
        </>
      )}
    </div>
  );
}

function TopProgramsTable({ rows }) {
  const safeRows = Array.isArray(rows) ? rows : [];
  return (
    <div className="rounded-xl border border-line-subtle bg-white p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-fg mb-4">
        Top 10 Programs by Gender Population
      </h3>
      {safeRows.length === 0 ? (
        <p className="text-xs text-fg-muted italic">No data available.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line-subtle text-xs uppercase tracking-wider text-fg-muted">
                <th className="py-2 pr-3 font-medium">#</th>
                <th className="py-2 pr-3 font-medium">Program</th>
                <th className="py-2 pr-3 font-medium text-right">Female</th>
                <th className="py-2 pr-3 font-medium text-right">Male</th>
                <th className="py-2 pr-3 font-medium text-right">Total</th>
                <th className="py-2 font-medium text-right">% Female</th>
              </tr>
            </thead>
            <tbody>
              {safeRows.map((r, i) => (
                <tr
                  key={r.program}
                  className="border-b border-line-faint last:border-0 hover:bg-subtle/60"
                >
                  <td className="py-2.5 pr-3 text-fg-muted">{i + 1}</td>
                  <td className="py-2.5 pr-3 font-medium text-fg-2">
                    {r.program}
                  </td>
                  <td className="py-2.5 pr-3 text-right text-pink-600 font-medium">
                    {r.Female}
                  </td>
                  <td className="py-2.5 pr-3 text-right text-secondary-600 font-medium">
                    {r.Male}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-semibold text-fg">
                    {r.total}
                  </td>
                  <td className="py-2.5 text-right text-xs text-fg-muted">
                    {r.pctFemale}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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
              <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-pink-500 shrink-0" />
              {line}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function QuickReportsCard({ data, useSample = false, filters }) {
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");

  const filterSummary = useMemo(() => buildFilterSummary(filters), [filters]);

  /* One button per report kind - each renders its own separate PDF from the
     breakdown currently on screen (works for live and sample data alike). */
  const downloadQuick = async (kind) => {
    setBusy(kind);
    setStatus("");
    try {
      await downloadStudentQuickReport(kind, data, {
        isSample: useSample,
        filterSummary,
      });
      setStatus("Report ready - download started.");
    } catch (err) {
      setStatus("Could not generate the report. Please try again.");
    } finally {
      setBusy("");
    }
  };

  const buttonClass =
    "inline-flex items-center gap-2 rounded-lg border border-line bg-white px-4 py-2 text-xs font-medium text-fg-3 transition-colors hover:bg-secondary-50 hover:border-secondary-200 hover:text-secondary-600 disabled:opacity-50 disabled:cursor-not-allowed";

  return (
    <div className="rounded-xl border border-line-subtle bg-white p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-fg mb-4">
        <FaFileDownload className="inline-block mr-1.5 align-[-2px] text-secondary-600" />{" "}
        Quick Reports
      </h3>
      <p className="text-xs text-fg-muted mt-1 mb-4">
        Each button generates its own separate PDF from the data currently shown
        {useSample ? " (sample dataset)" : ""}.
      </p>
      <div className="flex flex-wrap gap-3">
        {STUDENT_QUICK_REPORT_OPTIONS.map((option) => (
          <button
            key={option.kind}
            type="button"
            onClick={() => downloadQuick(option.kind)}
            disabled={Boolean(busy)}
            title={option.title}
            className={buttonClass}
          >
            {busy === option.kind ? "Generatingâ€¦" : option.label}
          </button>
        ))}
      </div>
      {status && <p className="text-xs text-fg-muted mt-2">{status}</p>}
    </div>
  );
}
