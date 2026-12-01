"use client";

import axios from "axios";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  FaCheckCircle,
  FaExclamationTriangle,
  FaEye,
  FaFileAlt,
  FaInfoCircle,
} from "react-icons/fa";
import {
  SAMPLE_QUICK_REPORTS,
  SAMPLE_REPORT_SCHOOL_YEARS,
  SAMPLE_REPORT_SEMESTERS,
  downloadSampleQuickReport,
  isSampleAllYearsReport,
  isSampleQuickReport,
  sampleQuickReportSections,
} from "./sampleGenderProfiles";
import FieldMultiSelect from "./FieldMultiSelect";
import ReportTablePreview from "./ReportTablePreview";
import ReportSectionsPreview from "./ReportSectionsPreview";
import {
  PROFILE_POPULATIONS,
  buildProfileTable,
  defaultProfileFields,
  normalizeProfileFields,
  profileFieldsFor,
  profileMode,
} from "./profileReportFields";
import {
  downloadProfileReport,
  baseProfileRecords,
  profileReportRecords,
  profileScopeSummary,
} from "./profileReport";
import {
  PROFILE_FILTER_KINDS,
  normalizeProfileFilters,
  profileFilterOptions,
  profileFilterSummary,
} from "./profileFilters";
import Button from "@/components/ui/Button";

const PROFILE_REPORT = "gender-profile";
const FLAG_FILTER_FIELDS = Object.keys(PROFILE_FILTER_KINDS).filter(
  (key) => PROFILE_FILTER_KINDS[key] === "flag",
);

const REPORT_TYPES = [
  {
    value: "gar",
    label: "GAD Accomplishment Report (GAR)",
    mode: "download",
  },
  {
    value: PROFILE_REPORT,
    label: "Gender Profile Report (Masterlist / Breakdown) — Sample",
    mode: "download",
  },
  {
    value: "students",
    label: "Gender Profile (Students) — Sample",
    mode: "download",
  },
  {
    value: "employees",
    label: "Gender Profile (Employees) — Sample",
    mode: "download",
  },
  {
    value: "employees-position-level",
    label: "Personnel by Position Level — Sample",
    mode: "download",
  },
  {
    value: "employees-gender-gap",
    label: "Gender Gap Analysis (Faculty & Personnel) — Sample",
    mode: "download",
  },
  {
    value: "students-enrollment",
    label: "Enrollment by Program — Sample",
    mode: "download",
  },
  {
    value: "students-gender-gap",
    label: "Gender Gap Analysis (Students) — Sample",
    mode: "download",
  },
  {
    value: "students-intersectional",
    label: "Intersectional Analysis — Sample",
    mode: "download",
  },
  {
    value: "students-multi-year",
    label: "Comparative Multi-Year Enrollment — Sample",
    mode: "download",
  },
  {
    value: "gpb-matrix",
    label: "GPB Plan and Budget Matrix",
    mode: "download",
  },
  {
    value: "milestones",
    label: "GAD Projects Milestone Progress",
    mode: "download",
  },
  {
    value: "projects-events",
    label: "Projects & Events Status (Quarterly)",
    mode: "download",
  },
  {
    value: "leadership-sex",
    label: "Leadership by Sex (University Officials)",
    mode: "download",
  },
  {
    value: "gfps-composition",
    label: "GFPS Composition",
    mode: "download",
  },
  {
    value: "gfps-compliance",
    label: "GFPS Compliance Checklist",
    mode: "download",
  },
  {
    value: "gfps-memo-history",
    label: "GFPS Memo History",
    mode: "download",
  },
  {
    value: "officials-memo-history",
    label: "University Officials Memo History",
    mode: "download",
  },
  {
    value: "officials-as-of",
    label: "University Officials as of a Memo",
    mode: "download",
  },
  {
    value: "officials-by-office",
    label: "University Officials by Office",
    mode: "download",
  },
  {
    value: "seat-history",
    label: "Seat History (All Seats)",
    mode: "download",
  },
  {
    value: "officials-changes",
    label: "University Officials Changes in a Period",
    mode: "download",
  },
  {
    value: "person-history",
    label: "University Officials Person History",
    mode: "download",
  },
  {
    value: "gfps-designation",
    label: "GFPS by Designation",
    mode: "download",
  },
  {
    value: "gfps-years",
    label: "GFPS Year-to-Year",
    mode: "download",
  },
  {
    value: "gfps-change-log",
    label: "GFPS Change Log (Admin, GAD Focal Person)",
    mode: "download",
  },
  {
    value: "gad-coordinators",
    label: "GAD Coordinators List",
    mode: "download",
  },
  {
    value: "gad-coordinators-sex",
    label: "GAD Coordinators by Sex",
    mode: "download",
  },
  {
    value: "gad-coordinators-coverage",
    label: "GAD Coordinators Coverage Check",
    mode: "download",
  },
  {
    value: "gad-coordinators-memos",
    label: "GAD Coordinators Memo List",
    mode: "download",
  },
];

/* Live sex-disaggregated PDF. The API locks scoped roles (Dean, GAD
   Coordinator) to their assigned college, so it is offered on the
   college-scoped page only. */
const LIVE_SEX_DISAGGREGATED = "sex-disaggregated";

/* College-scoped (Dean) page: person-type reports only. The GAR, GPB matrix,
   milestones and projects/events reports are university-wide. */
const SCOPED_REPORT_VALUES = [
  PROFILE_REPORT,
  "students",
  "employees",
  "employees-position-level",
  "employees-gender-gap",
  "students-enrollment",
  "students-gender-gap",
  "students-intersectional",
  "students-multi-year",
];
const SCOPED_REPORT_TYPES = [
  ...REPORT_TYPES.filter((t) => SCOPED_REPORT_VALUES.includes(t.value)),
  {
    value: LIVE_SEX_DISAGGREGATED,
    label: "Sex-Disaggregated Data (Live)",
    mode: "download",
  },
];

/* Quarter filter for the milestone progress report. A milestone is grouped by
   its target date; the actual date is the fallback when no target is set. */
const QUARTERS = [
  { value: "", label: "All quarters (full year)" },
  { value: "breakdown", label: "Per-quarter breakdown (all quarters)" },
  { value: "1", label: "Q1 — January to March" },
  { value: "2", label: "Q2 — April to June" },
  { value: "3", label: "Q3 — July to September" },
  { value: "4", label: "Q4 — October to December" },
];

/* The per-quarter breakdown is a milestone-report variant only. */
const quarterOptionsFor = (reportType) =>
  reportType === "milestones"
    ? QUARTERS
    : QUARTERS.filter((option) => option.value !== "breakdown");

const QUARTER_REPORT_TYPES = ["milestones", "projects-events"];

/* Display labels for the sample term values (1st / 2nd / Summer). */
const SEMESTER_LABEL = {
  "1st": "1st Semester",
  "2nd": "2nd Semester",
  Summer: "Summer",
};

/* `scopeCollege` (Dean) locks every report to one college and limits the list
   to the person-type reports; empty keeps the university-wide page. */
export default function ReportsContent({ scopeCollege = "" }) {
  const router = useRouter();
  const scoped = Boolean(scopeCollege);
  const reportTypes = scoped ? SCOPED_REPORT_TYPES : REPORT_TYPES;

  const [years, setYears] = useState([]);
  const [year, setYear] = useState("");
  /* Academic year for the sample-based reports; "" keeps the whole five-year
     sample window, exactly like "All academic years" on Gender Statistics. */
  const [sampleYear, setSampleYear] = useState("");
  /* Semester for the student sample reports; "" keeps every term, matching the
     "All semesters" default. Employee reports have no semester history. */
  const [sampleSemester, setSampleSemester] = useState("");
  const [reportType, setReportType] = useState(PROFILE_REPORT);
  /* Gender Profile Report: who is covered, which fields it lists/groups by,
     and which values to include (filters). */
  const [population, setPopulation] = useState("both");
  const [profileFields, setProfileFields] = useState(
    defaultProfileFields("both"),
  );
  const [profileFilters, setProfileFilters] = useState({});
  const isProfile = reportType === PROFILE_REPORT;
  const isLive = reportType === LIVE_SEX_DISAGGREGATED;
  const usesSample = isProfile || isSampleQuickReport(reportType);
  /* Reports that need a GPB academic year (the database-backed ones). */
  const needsGpbYear = !usesSample && !isLive;
  /* Option lists and counts follow the population, year and semester. When
     scoped they only count the college's records, and the College filter is
     dropped so it cannot be widened or changed. */
  const profileFilterOptionsMemo = useMemo(() => {
    if (!isProfile) return {};
    const base = baseProfileRecords(population, {
      schoolYear: sampleYear,
      semester: population === "employees" ? "" : sampleSemester,
      college: scopeCollege,
    });
    const options = profileFilterOptions(population, base);
    if (scoped) delete options.college;
    return options;
  }, [isProfile, population, sampleYear, sampleSemester, scopeCollege, scoped]);
  const [quarter, setQuarter] = useState("");
  /* University Officials as of a Memo: the year's memos and the one picked
     ("" = the newest, which the API uses by default). */
  const [officialMemos, setOfficialMemos] = useState([]);
  const [officialMemo, setOfficialMemo] = useState("");
  /* Seat History and Changes in a Period: a date range ("" = the academic
     year's Aug 1 / Jul 31). Officials by Office: the day to read ("" = today
     in the current year, else Aug 1). Reset when the year changes. */
  const [rangeFrom, setRangeFrom] = useState("");
  const [rangeTo, setRangeTo] = useState("");
  const [officeAsOf, setOfficeAsOf] = useState("");
  /* GFPS Year-to-Year: how many academic years, ending with the one picked. */
  const [gfpsSpan, setGfpsSpan] = useState("3");
  useEffect(() => {
    setRangeFrom("");
    setRangeTo("");
    setOfficeAsOf("");
  }, [year]);
  const [generating, setGenerating] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [readiness, setReadiness] = useState(null);
  const [readinessLoading, setReadinessLoading] = useState(false);
  /* Table preview of the Gender Profile Report; null means closed. */
  const [preview, setPreview] = useState(null);
  /* Section preview of a sample quick report; null means closed. */
  const [sectionPreview, setSectionPreview] = useState(null);

  /* Load available years from the GPB collection. The scoped page has no
     GPB-year report, so it skips this. */
  useEffect(() => {
    if (reportType !== "officials-as-of" || !year) return undefined;
    let mounted = true;
    setOfficialMemo("");
    (async () => {
      try {
        const res = await axios.get("/api/org-issuances", {
          params: {
            scope: "university-officials",
            academic_year: `${year}-${Number(year) + 1}`,
          },
        });
        if (mounted) setOfficialMemos(Array.isArray(res.data?.data) ? res.data.data : []);
      } catch {
        if (mounted) setOfficialMemos([]);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [reportType, year]);

  useEffect(() => {
    if (scoped) return undefined;
    let mounted = true;
    (async () => {
      try {
        const res = await axios.get("/api/gpb");
        const list = Array.isArray(res.data?.data)
          ? res.data.data
          : Array.isArray(res.data)
            ? res.data
            : [];
        const ys = [...new Set(list.map((g) => Number(g.year)).filter(Boolean))]
          .sort((a, b) => b - a);
        if (!mounted) return;
        setYears(ys);
        setYear((prev) => prev || String(ys[0] || ""));
      } catch {
        if (mounted) setYears([]);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [scoped]);


  const loadReadiness = useCallback(async (y) => {
    if (!y) return;
    setReadinessLoading(true);
    try {
      const res = await axios.get(
        `/api/analytics/report-readiness?year=${encodeURIComponent(y)}`,
      );
      setReadiness(res.data || null);
    } catch {
      setReadiness(null);
    } finally {
      setReadinessLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!scoped) loadReadiness(year);
  }, [scoped, year, loadReadiness]);

  /* Single source of truth for what the Gender Profile Report covers. Preview
     and download both go through this so the two can never drift apart. */
  const resolveProfileArgs = useCallback(() => {
    const fields = normalizeProfileFields(population, profileFields);
    const filters = {
      schoolYear: sampleYear,
      semester: population === "employees" ? "" : sampleSemester,
    };
    /* The scoped college always wins over anything in the picker state. */
    const valueFilters = normalizeProfileFilters(
      population,
      scoped ? { ...profileFilters, college: [scopeCollege] } : profileFilters,
    );
    return { fields, filters, valueFilters };
  }, [
    population,
    profileFields,
    sampleYear,
    sampleSemester,
    profileFilters,
    scoped,
    scopeCollege,
  ]);

  /* Builds the same table the PDF prints, but as plain data — no jsPDF, so the
     preview opens instantly and follows every filter change. */
  const handlePreview = () => {
    setError("");
    const { fields, filters, valueFilters } = resolveProfileArgs();
    if (!fields.length) {
      setError("Select at least one report field.");
      return;
    }
    const records = profileReportRecords(population, filters, valueFilters);
    setPreview({
      table: buildProfileTable({ population, fields, records }),
      scope: profileScopeSummary(population, filters, records.length, valueFilters),
    });
  };

  /* Builds the sample quick report as section data, using the same filter
     resolution as the download path above (all-years reports ignore the year,
     employee reports ignore the semester) so preview and PDF agree. */
  const handleSectionPreview = (type) => {
    setError("");
    setStatus("");
    if (!isSampleQuickReport(type)) return;
    const reportAllYears = isSampleAllYearsReport(type);
    const reportSampleYear = reportAllYears ? "" : sampleYear;
    const reportSemester =
      reportAllYears || SAMPLE_QUICK_REPORTS[type].source !== "students"
        ? ""
        : sampleSemester;
    try {
      const sections = sampleQuickReportSections(type, {
        schoolYear: reportSampleYear,
        semester: reportSemester,
        college: scopeCollege,
      });
      const scope = [
        scopeCollege,
        reportSampleYear ? `AY ${reportSampleYear}` : "All sample years",
        reportSemester ? SEMESTER_LABEL[reportSemester] || reportSemester : "",
      ]
        .filter(Boolean)
        .join(", ");
      setSectionPreview({
        type,
        title: SAMPLE_QUICK_REPORTS[type].label,
        sections,
        scope,
      });
    } catch {
      setError("Could not build the report preview. Try again.");
    }
  };

  const downloadReport = async (type) => {
    setGenerating(true);
    setStatus("");
    setError("");
    try {
      if (type === PROFILE_REPORT) {
        const { fields, filters, valueFilters } = resolveProfileArgs();
        if (!fields.length) {
          setError("Select at least one report field.");
          return;
        }
        await downloadProfileReport(population, filters, fields, valueFilters);
        const popLabel = PROFILE_POPULATIONS.find(
          (p) => p.value === population,
        )?.label;
        setStatus(
          `Gender Profile ${
            profileMode(fields) === "masterlist" ? "Masterlist" : "Breakdown"
          } (${scoped ? `${scopeCollege}, ` : ""}${popLabel}${sampleYear ? `, AY ${sampleYear}` : ", all sample years"}${
            profileFilterSummary(population, profileFilters)
              ? `; ${profileFilterSummary(population, profileFilters)}`
              : ""
          }) generated from sample data — download started.`,
        );
        return;
      }

      if (isSampleQuickReport(type)) {
        /* The comparative multi-year report always spans the whole sample
           window, so a year left selected for another report type is ignored. */
        const reportAllYears = isSampleAllYearsReport(type);
        const reportSampleYear = reportAllYears ? "" : sampleYear;
        /* Only student reports carry a semester term history, and the
           comparative multi-year report keeps the whole window. */
        const reportSemester =
          reportAllYears || SAMPLE_QUICK_REPORTS[type].source !== "students"
            ? ""
            : sampleSemester;
        await downloadSampleQuickReport(type, {
          schoolYear: reportSampleYear,
          semester: reportSemester,
          college: scopeCollege,
        });
        const scope = [
          scopeCollege,
          reportSampleYear ? `AY ${reportSampleYear}` : "",
          reportSemester ? SEMESTER_LABEL[reportSemester] || reportSemester : "",
        ]
          .filter(Boolean)
          .join(", ");
        setStatus(
          `${SAMPLE_QUICK_REPORTS[type].label}${
            scope ? ` (${scope})` : " (all sample years)"
          } generated from sample data — download started.`,
        );
        return;
      }

      const params = new URLSearchParams();
      let endpoint;
      if (type === LIVE_SEX_DISAGGREGATED) {
        /* No college param: the API forces the Dean's assigned college. */
        params.set("type", population);
        endpoint = `/api/analytics/sex-disaggregated-data/report?${params.toString()}`;
      } else if (type === "gar") {
        endpoint = `/api/reports/gad-ar?year=${encodeURIComponent(year)}`;
      } else if (type === "milestones") {
        if (quarter === "breakdown") {
          params.set("mode", "breakdown");
        } else if (quarter) {
          params.set("mode", "quarter");
          params.set("quarter", quarter);
        } else {
          params.set("mode", "overall");
        }
        endpoint = `/api/reports/gpb-progress?year=${encodeURIComponent(year)}&${params.toString()}`;
      } else if (type === "gpb-matrix") {
        endpoint = `/api/reports/gpb-matrix?year=${encodeURIComponent(year)}`;
      } else if (type === "projects-events") {
        /* The API treats a missing quarter as the whole academic year. */
        const quarterParam =
          quarter && quarter !== "breakdown" ? `&quarter=${quarter}` : "";
        endpoint = `/api/reports/projects-events?year=${encodeURIComponent(year)}${quarterParam}`;
      } else if (type === "leadership-sex") {
        endpoint = `/api/reports/leadership-sex?year=${encodeURIComponent(year)}`;
      } else if (type === "gfps-composition") {
        endpoint = `/api/reports/gfps-composition?year=${encodeURIComponent(year)}`;
      } else if (type === "gfps-compliance") {
        endpoint = `/api/reports/gfps-compliance?year=${encodeURIComponent(year)}`;
      } else if (type === "gfps-memo-history") {
        endpoint = `/api/reports/gfps-memo-history?year=${encodeURIComponent(year)}`;
      } else if (type === "officials-memo-history") {
        endpoint = `/api/reports/officials-memo-history?year=${encodeURIComponent(year)}`;
      } else if (type === "officials-as-of") {
        /* The memo picked in the filters, when this is the report type there;
           otherwise (the quick-download list) the API takes the newest memo. */
        const memoParam =
          reportType === "officials-as-of" && officialMemo
            ? `&issuance=${encodeURIComponent(officialMemo)}`
            : "";
        endpoint = `/api/reports/officials-as-of?year=${encodeURIComponent(year)}${memoParam}`;
      } else if (
        type === "seat-history" ||
        type === "officials-changes" ||
        type === "person-history"
      ) {
        /* The filters' dates apply when this is the report type there; the
           quick-download list uses the whole academic year. */
        const own = reportType === type;
        const range =
          (own && rangeFrom ? `&from=${rangeFrom}` : "") +
          (own && rangeTo ? `&to=${rangeTo}` : "");
        endpoint = `/api/reports/${type}?year=${encodeURIComponent(year)}${range}`;
      } else if (type === "officials-by-office") {
        const asOf =
          reportType === type && officeAsOf ? `&as_of=${officeAsOf}` : "";
        endpoint = `/api/reports/officials-by-office?year=${encodeURIComponent(year)}${asOf}`;
      } else if (type === "gfps-designation" || type === "gfps-change-log") {
        endpoint = `/api/reports/${type}?year=${encodeURIComponent(year)}`;
      } else if (
        type === "gad-coordinators" ||
        type === "gad-coordinators-sex" ||
        type === "gad-coordinators-coverage"
      ) {
        endpoint = `/api/reports/${type}?year=${encodeURIComponent(year)}`;
      } else if (type === "gad-coordinators-memos") {
        endpoint = `/api/reports/org-memo-list?scope=gad-coordinators&year=${encodeURIComponent(year)}`;
      } else if (type === "gfps-years") {
        const span = reportType === type ? `&span=${gfpsSpan}` : "";
        endpoint = `/api/reports/gfps-years?year=${encodeURIComponent(year)}${span}`;
      }

      const res = await axios.get(endpoint, { responseType: "blob" });

      const url = window.URL.createObjectURL(res.data);
      const link = document.createElement("a");
      const names = {
        gar: `gad-accomplishment-report-${year}.pdf`,
        "gpb-matrix": `gpb-matrix-${year}.pdf`,
        milestones: `gpb-progress-${year}${
          quarter === "breakdown"
            ? "-by-quarter"
            : quarter
              ? `-q${quarter}`
              : ""
        }.pdf`,
        "projects-events": `projects-events-status-${year}${
          quarter && quarter !== "breakdown" ? `-q${quarter}` : ""
        }.pdf`,
        [LIVE_SEX_DISAGGREGATED]: `sex-disaggregated-${population}.pdf`,
        "leadership-sex": `leadership-by-sex-${year}.pdf`,
        "gfps-composition": `gfps-composition-${year}.pdf`,
        "gfps-compliance": `gfps-compliance-${year}.pdf`,
        "gfps-memo-history": `gfps-memo-history-${year}.pdf`,
        "officials-memo-history": `officials-memo-history-${year}.pdf`,
        "officials-as-of": `officials-as-of-memo-${year}.pdf`,
        "officials-by-office": `officials-by-office-${year}.pdf`,
        "seat-history": `seat-history-${year}.pdf`,
        "officials-changes": `officials-changes-${year}.pdf`,
        "person-history": `person-history-${year}.pdf`,
        "gfps-designation": `gfps-by-designation-${year}.pdf`,
        "gfps-years": `gfps-year-to-year-${year}.pdf`,
        "gfps-change-log": `gfps-change-log-${year}.pdf`,
        "gad-coordinators": `gad-coordinators-${year}.pdf`,
        "gad-coordinators-sex": `gad-coordinators-by-sex-${year}.pdf`,
        "gad-coordinators-coverage": `gad-coordinators-coverage-${year}.pdf`,
        "gad-coordinators-memos": `gad-coordinators-memos-${year}.pdf`,
      };
      const filename =
        (res.headers?.["content-disposition"] || "").split("filename=")[1] ||
        names[type] ||
        "gad-report.pdf";
      link.href = url;
      link.download = filename.replace(/"/g, "");
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setStatus("Report generated — download started.");
    } catch (err) {
      setError(
        type === LIVE_SEX_DISAGGREGATED && err?.response?.status === 404
          ? "No live records found for this scope yet."
          : (type === "gad-coordinators" || type === "gad-coordinators-sex") &&
              err?.response?.status === 404
            ? "No GAD Coordinators recorded for this academic year."
          : type === "gfps-change-log" && err?.response?.status === 403
            ? "Only Admin and GAD Focal Person can download the GFPS Change Log."
          : (type === "gfps-composition" ||
              type === "gfps-compliance" ||
              type === "gfps-designation" ||
              type === "gfps-years") &&
              err?.response?.status === 404
            ? "No GFPS recorded for this academic year."
            : type === "gfps-memo-history" && err?.response?.status === 404
              ? "No GFPS memo recorded for this academic year."
              : type === "officials-as-of" && err?.response?.status === 404
                ? "No University Officials memo recorded for this academic year."
                : type === "officials-as-of" && err?.response?.status === 400
                  ? "That memo has no effectivity or date issued. Add one on the University Officials page."
                  : ["seat-history", "officials-changes", "officials-by-office", "person-history"].includes(type) &&
                      err?.response?.status === 400
                    ? "Check the dates: they must be valid, and To cannot be before From."
                    : "Could not generate the report. Please try again.",
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerate = () => {
    const type = reportTypes.find((t) => t.value === reportType);
    if (!type) return;

    /* Sample-based gender profiles are generated in the browser and the live
       sex-disaggregated report covers all years, so neither needs a GPB year;
       the other database-backed reports do. */
    if (needsGpbYear && !year) {
      setError("Select an academic year first.");
      return;
    }

    downloadReport(type.value);
  };

  const readinessItems = useMemo(() => {
    if (!readiness) return [];
    const items = [];

    const { projects, events, gpbStatus } = readiness;

    if (projects?.total === 0) {
      items.push({
        level: "info",
        text: "No GAD projects are filed for this academic year yet.",
      });
    }

    if (projects?.missingAccomplishments?.length > 0) {
      items.push({
        level: "warning",
        text: `${projects.missingAccomplishments.length} project${projects.missingAccomplishments.length === 1 ? "" : "s"} still missing actual accomplishments.`,
        href: `/project-monitoring/gad-projects?focus=${projects.missingAccomplishments[0].id}`,
        linkLabel: "Encode in GAD Projects",
      });
    }
    if (projects?.missingEvidence?.length > 0) {
      items.push({
        level: "warning",
        text: `${projects.missingEvidence.length} project${projects.missingEvidence.length === 1 ? "" : "s"} with expenditures but no evidence attached (audit risk).`,
        href: `/project-monitoring/gad-projects?focus=${projects.missingEvidence[0].id}`,
        linkLabel: "Attach evidence",
      });
    }
    if (events?.missingReports?.length > 0) {
      items.push({
        level: "warning",
        text: `${events.missingReports.length} completed event${events.missingReports.length === 1 ? "" : "s"} without an accomplishment report (ACR).`,
        href: "/gad-ars",
        linkLabel: "View ACRs",
      });
    }
    if (
      projects?.total > 0 &&
      projects?.missingAccomplishments?.length === 0 &&
      projects?.missingEvidence?.length === 0 &&
      events?.missingReports?.length === 0
    ) {
      items.push({
        level: "ok",
        text: "All projects have accomplishments, evidence, and event reports. Ready to generate.",
      });
    }
    if (gpbStatus && gpbStatus !== "approved") {
      items.push({
        level: "info",
        text: `GPB ${readiness.year} is not yet approved (status: ${gpbStatus}).`,
      });
    }
    return items;
  }, [readiness]);

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-fg flex items-center gap-3">
          <span className="h-10 w-10 rounded-xl bg-gradient-to-br from-secondary-700 to-secondary-500 flex items-center justify-center text-white shadow-lg shadow-secondary-200">
            <FaFileAlt size={18} />
          </span>
          Generate Report
        </h1>
        <p className="text-fg-muted text-sm mt-1">
          {scoped
            ? "Gender profile reports for students and employees of your college."
            : "Reports Module — select a report and check data readiness before generating."}
        </p>
        {scoped && (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-secondary-200 bg-secondary-50 px-3 py-1 text-xs font-medium text-secondary-700">
            <FaInfoCircle size={11} />
            Scope: {scopeCollege}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 items-start xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">

        <div className="rounded-xl border border-line-subtle bg-white p-6 shadow-sm space-y-4 xl:col-span-2">
          <h2 className="text-sm font-semibold text-fg pb-3 border-b border-line-subtle">
            Filters
          </h2>
          <div>
            <label className="text-sm font-medium text-fg-3 mb-1 block">
              Report Type
            </label>
            <select
              value={reportType}
              onChange={(e) => {
                setReportType(e.target.value);
                /* Some quarters only exist for one report type. */
                setQuarter("");
                /* The semester filter only applies to the student sample
                   reports, so it resets whenever the type changes. */
                setSampleSemester("");
              }}
              className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-fg-3 hover:border-line-strong focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
            >
              {reportTypes.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          {(isProfile || isLive) && (
              <div>
                <label className="text-sm font-medium text-fg-3 mb-1 block">
                  Population
                </label>
                <select
                  value={population}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPopulation(next);
                    setProfileFields(defaultProfileFields(next));
                    setProfileFilters({});
                    /* Employees carry no semester history. */
                    if (next === "employees") setSampleSemester("");
                  }}
                  className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-fg-3 hover:border-line-strong focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
                >
                  {PROFILE_POPULATIONS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
          )}

          {isProfile && (
              <div>
                <label className="text-sm font-medium text-fg-3 mb-1 block">
                  Report Fields
                </label>
                <FieldMultiSelect
                  fields={profileFieldsFor(population)}
                  value={profileFields}
                  onChange={setProfileFields}
                  filterOptions={profileFilterOptionsMemo}
                  filters={profileFilters}
                  flagFields={FLAG_FILTER_FIELDS}
                  onFiltersChange={setProfileFilters}
                />
                <p className="text-xs text-fg-muted mt-1">
                  Name selected → one row per person (masterlist). Name not
                  selected → counts grouped by the selected fields, split by
                  sex when Sex is selected. Use each field&apos;s Filter… to
                  narrow by{" "}
                  {scoped
                    ? "Program or Department within your college"
                    : "College / Office, Program or Department"}
                  . To compare students against employees, run the report once
                  per Population.
                </p>
              </div>
          )}

          {isLive && (
            <div className="rounded-lg border border-secondary-200 bg-secondary-50 px-3 py-2.5 text-xs leading-relaxed text-secondary-800">
              Built from the live database for {scopeCollege || "the selected college"}{" "}
              (students by academic college, employees by office), covering all
              academic years.
            </div>
          )}

          {/* Every report except the comparative multi-year one accepts an
              academic year: the database-backed reports use the GPB years, the
              sample-based reports the five-year sample window, where "All
              academic years" keeps the whole sample population exactly as
              before. */}
          {isSampleAllYearsReport(reportType) ? (
            <div>
              <label className="text-sm font-medium text-fg-3 mb-1 block">
                Academic Year
              </label>
              <div className="w-full rounded-lg border border-dashed border-line bg-subtle px-3 py-2 text-sm text-fg-muted">
                All sample years (AY {SAMPLE_REPORT_SCHOOL_YEARS[0]} to{" "}
                {SAMPLE_REPORT_SCHOOL_YEARS[SAMPLE_REPORT_SCHOOL_YEARS.length - 1]})
              </div>
              <p className="text-xs text-fg-muted mt-1">
                A comparative multi-year report always covers every sample year,
                so it has no academic-year filter.
              </p>
            </div>
          ) : usesSample ? (
            <div>
              <label className="text-sm font-medium text-fg-3 mb-1 block">
                Academic Year
              </label>
              <select
                value={sampleYear}
                onChange={(e) => setSampleYear(e.target.value)}
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-fg-3 hover:border-line-strong focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
              >
                <option value="">All academic years</option>
                {[...SAMPLE_REPORT_SCHOOL_YEARS].reverse().map((y) => (
                  <option key={y} value={y}>
                    AY {y}
                  </option>
                ))}
              </select>
              <p className="text-xs text-fg-muted mt-1">
                Sample window: AY {SAMPLE_REPORT_SCHOOL_YEARS[0]} to{" "}
                {SAMPLE_REPORT_SCHOOL_YEARS[SAMPLE_REPORT_SCHOOL_YEARS.length - 1]}{" "}
                — every sample year is a complete snapshot.
              </p>
            </div>
          ) : needsGpbYear ? (
            <div>
              <label className="text-sm font-medium text-fg-3 mb-1 block">
                Academic Year
              </label>
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-fg-3 hover:border-line-strong focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
              >
                {years.length === 0 && <option value="">No years available</option>}
                {years.map((y) => (
                  <option key={y} value={String(y)}>
                    AY {y}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {/* Student sample reports can also pin a semester; the sample term
              history is the only dataset that carries one. */}
          {((isProfile && population !== "employees") ||
            (isSampleQuickReport(reportType) &&
              !isSampleAllYearsReport(reportType) &&
              SAMPLE_QUICK_REPORTS[reportType]?.source === "students")) && (
              <div>
                <label className="text-sm font-medium text-fg-3 mb-1 block">
                  Semester
                </label>
                <select
                  value={sampleSemester}
                  onChange={(e) => setSampleSemester(e.target.value)}
                  className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-fg-3 hover:border-line-strong focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
                >
                  <option value="">All semesters</option>
                  {SAMPLE_REPORT_SEMESTERS.map((s) => (
                    <option key={s} value={s}>
                      {SEMESTER_LABEL[s] || s}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-fg-muted mt-1">
                  Narrows the sample term history; every sample student holds at
                  least one term in each enrolled year.
                </p>
              </div>
            )}

          {QUARTER_REPORT_TYPES.includes(reportType) && (
            <div>
              <label className="text-sm font-medium text-fg-3 mb-1 block">
                Quarter
              </label>
              <select
                value={quarter}
                onChange={(e) => setQuarter(e.target.value)}
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-fg-3 hover:border-line-strong focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
              >
                {quarterOptionsFor(reportType).map((q) => (
                  <option key={q.value || "all"} value={q.value}>
                    {q.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-fg-muted mt-1">
                {reportType === "milestones"
                  ? "Calendar quarters (Q1 = Jan–Mar … Q4 = Oct–Dec) covering the whole academic year. Each milestone follows its target date (actual date when no target is set); undated ones are listed at the end of the report."
                  : "Calendar quarters (Q1 = Jan–Mar … Q4 = Oct–Dec) covering the whole academic year. Projects follow their start date, events their start date; undated ones are listed at the end of the report."}
              </p>
            </div>
          )}

          {reportType === "gfps-years" && (
            <div>
              <label
                htmlFor="report-gfps-span"
                className="text-sm font-medium text-fg-3 mb-1 block"
              >
                Years
              </label>
              <select
                id="report-gfps-span"
                value={gfpsSpan}
                onChange={(e) => setGfpsSpan(e.target.value)}
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-fg-3 hover:border-line-strong focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
              >
                {["1", "2", "3", "4", "5"].map((n) => (
                  <option key={n} value={n}>
                    {n === "1" ? "This year only" : `${n} years, ending with this one`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(reportType === "seat-history" ||
            reportType === "officials-changes" ||
            reportType === "person-history") && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="report-range-from"
                  className="text-sm font-medium text-fg-3 mb-1 block"
                >
                  From
                </label>
                <input
                  id="report-range-from"
                  type="date"
                  value={rangeFrom}
                  onChange={(e) => setRangeFrom(e.target.value)}
                  className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg-3 focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
                />
              </div>
              <div>
                <label
                  htmlFor="report-range-to"
                  className="text-sm font-medium text-fg-3 mb-1 block"
                >
                  To
                </label>
                <input
                  id="report-range-to"
                  type="date"
                  value={rangeTo}
                  onChange={(e) => setRangeTo(e.target.value)}
                  className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg-3 focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
                />
              </div>
              <p className="sm:col-span-2 text-xs text-fg-muted -mt-1">
                Leave blank for the whole academic year (Aug 1 – Jul 31).
              </p>
            </div>
          )}

          {reportType === "officials-by-office" && (
            <div>
              <label
                htmlFor="report-office-as-of"
                className="text-sm font-medium text-fg-3 mb-1 block"
              >
                As of
              </label>
              <input
                id="report-office-as-of"
                type="date"
                value={officeAsOf}
                onChange={(e) => setOfficeAsOf(e.target.value)}
                className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg-3 focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
              />
              <p className="text-xs text-fg-muted mt-1">
                Leave blank for today (or Aug 1 for a past academic year).
              </p>
            </div>
          )}

          {reportType === "officials-as-of" && (
            <div>
              <label
                htmlFor="report-officials-memo"
                className="text-sm font-medium text-fg-3 mb-1 block"
              >
                Memo
              </label>
              <select
                id="report-officials-memo"
                value={officialMemo}
                onChange={(e) => setOfficialMemo(e.target.value)}
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-fg-3 hover:border-line-strong focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
              >
                {officialMemos.length === 0 ? (
                  <option value="">No memo recorded for this year</option>
                ) : (
                  <option value="">Newest memo</option>
                )}
                {officialMemos.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.number || "Memo with no number"}
                  </option>
                ))}
              </select>
              <p className="text-xs text-fg-muted mt-1">
                Lists who held each seat on the day the memo took effect.
              </p>
            </div>
          )}

          {usesSample && (
            <div className="rounded-lg border border-secondary-200 bg-secondary-50 px-3 py-2.5 text-xs leading-relaxed text-secondary-800">
              Built in your browser from the sample dataset (same source as
              Gender Statistics → Quick Reports), so every figure is complete.
              No database reads — the PDF is marked “Sample data”.{" "}
              {isSampleAllYearsReport(reportType)
                ? "This report always spans the whole five-year sample window; every sample year is a complete snapshot, so the figures stay comparable year to year."
                : "The Academic Year filter narrows the sample window and student reports also accept a Semester; every sample year is a complete snapshot, so the figures stay comparable year to year."}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            {isProfile && (
              <button
                type="button"
                onClick={handlePreview}
                disabled={generating}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-secondary-200 bg-secondary-50 px-5 py-2.5 text-sm font-semibold text-secondary-700 transition-colors hover:bg-secondary-100 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                <FaEye size={13} />
                Preview
              </button>
            )}
            {isSampleQuickReport(reportType) && (
              <button
                type="button"
                onClick={() => handleSectionPreview(reportType)}
                disabled={generating}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-secondary-200 bg-secondary-50 px-5 py-2.5 text-sm font-semibold text-secondary-700 transition-colors hover:bg-secondary-100 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                <FaEye size={13} />
                Preview
              </button>
            )}
            <Button
              variant="primary"
              className="flex-1"
              type="button"
              onClick={handleGenerate}
              disabled={generating || (needsGpbYear && !year)}
            >
              {generating && (
                <span className="h-3.5 w-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
              )}
              {generating ? "Generating…" : "Generate Report"}
            </Button>
          </div>

          {status && (
            <p className="text-xs text-success flex items-center gap-1.5">
              <FaCheckCircle size={11} />
              {status}
            </p>
          )}
          {error && (
            <p className="text-xs text-danger flex items-center gap-1.5">
              <FaExclamationTriangle size={11} />
              {error}
            </p>
          )}
        </div>

        {/* The readiness check reads the live database for a specific academic
            year — it does not apply to the sample-based reports. */}
        {needsGpbYear && (
        <div className="rounded-xl border border-line-subtle bg-white p-6 shadow-sm">
          <h3 className="text-sm font-semibold text-fg mb-1">
            Data Readiness
          </h3>
          <p className="text-xs text-fg-muted mb-4">
            {year ? `AY ${year}` : "Select a year"} — what's still missing
            before this report is complete.
          </p>

          {readinessLoading ? (
            <p className="text-xs text-fg-muted">Checking…</p>
          ) : !readiness ? (
            <p className="text-xs text-fg-muted italic">
              Select an academic year to check readiness.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {readinessItems.length === 0 && (
                <li className="text-xs text-fg-muted italic">
                  Nothing to check yet.
                </li>
              )}
              {readinessItems.map((item, i) => (
                <li key={i} className="flex items-start gap-2 text-xs">
                  {item.level === "ok" && (
                    <FaCheckCircle
                      size={12}
                      className="mt-0.5 text-emerald-500 shrink-0"
                    />
                  )}
                  {item.level === "warning" && (
                    <FaExclamationTriangle
                      size={12}
                      className="mt-0.5 text-secondary-500 shrink-0"
                    />
                  )}
                  {item.level === "info" && (
                    <FaInfoCircle
                      size={12}
                      className="mt-0.5 text-secondary-400 shrink-0"
                    />
                  )}
                  <span
                    className={
                      item.level === "warning"
                        ? "text-secondary-700"
                        : item.level === "ok"
                          ? "text-success"
                          : "text-fg-4"
                    }
                  >
                    {item.text}
                    {item.href && (
                      <Link
                        href={item.href}
                        className="ml-1.5 text-secondary-600 font-medium hover:underline"
                      >
                        {item.linkLabel} →
                      </Link>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        )}

        <div className="rounded-xl border border-line-subtle bg-white p-6 shadow-sm">
          <h3 className="text-sm font-semibold text-fg mb-1">
            Available Reports
          </h3>
          <p className="text-xs text-fg-muted mb-4">
            {scoped
              ? `One-click downloads for ${scopeCollege}; the sample-based reports are built in the browser from the sample datasets.`
              : "One-click downloads; the GAR opens the print preview workspace and the sample-based reports are built in the browser from the sample datasets."}
          </p>
          <ul className="divide-y divide-line-subtle">
            {reportTypes.map((t) => (
              <li
                key={t.value}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <span className="text-sm text-fg-3 flex items-center gap-2 min-w-0">
                  <FaFileAlt size={11} className="text-fg-muted shrink-0" />
                  <span className="truncate">{t.label}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {t.value === "gar" && (
                    <button
                      type="button"
                      onClick={() =>
                        router.push(`/gad-ars${year ? `?year=${year}` : ""}`)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-secondary-200 bg-secondary-50 px-3 py-1.5 text-xs font-medium text-secondary-700 hover:bg-secondary-100 transition-colors"
                    >
                      <FaEye size={10} />
                      Preview
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => downloadReport(t.value)}
                    disabled={generating}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-fg-4 hover:bg-secondary-50 hover:border-secondary-200 hover:text-secondary-700 transition-colors disabled:opacity-50"
                    title="Download report"
                  >
                    ⬇
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {!scoped && (
            <p className="text-xs text-fg-muted mt-3 flex items-start gap-1">
              <FaInfoCircle size={9} className="mt-0.5 shrink-0" />
              Actuals are encoded in Project Monitoring → GAD Projects; completed
              events auto-fill their accomplishment lines.
            </p>
          )}
        </div>
      </div>

      {sectionPreview && (
        <ReportSectionsPreview
          title={sectionPreview.title}
          sections={sectionPreview.sections}
          scope={sectionPreview.scope}
          downloading={generating}
          onClose={() => setSectionPreview(null)}
          onDownload={() => downloadReport(sectionPreview.type)}
        />
      )}

      {preview && (
        <ReportTablePreview
          table={preview.table}
          scope={preview.scope}
          downloading={generating}
          onClose={() => setPreview(null)}
          onDownload={() => downloadReport(PROFILE_REPORT)}
        />
      )}
    </div>
  );
}




