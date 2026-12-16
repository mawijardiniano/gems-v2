import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { rateLimiters } from "@/data/lib/rateLimit";
import ProfileTerm from "@/models/profileTerm";
import { canViewPII } from "@/data/lib/profileBroker";
import { logActivity, logPiiAccess } from "@/data/lib/activityLog";
import { normalizeRole } from "@/data/lib/notifications";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import { SCOPED_ROLES } from "@/data/lib/colleges";
import {
  DATASET_BY_KEY,
  MAX_CUSTOM_ROWS,
  isFilterable,
  normalizeFields,
  normalizeValueFilters,
} from "@/data/lib/customReports";
import {
  approvedGpbYears,
  customFieldValues,
  loadCustomReportRows,
} from "@/data/lib/customReportData";

/* The Custom Report Builder (Reports page → Custom Report Builder).

   GET  what the caller may build: datasets, full or masked identity, the
        college a scoped role is locked to, and the filter choices.
   POST { dataset, fields, filters, valueFilters } → { rows, truncated } with
        only the picked fields in each row. valueFilters keeps records whose
        field holds one of the listed values ({ civilStatus: ["Single"] }).
   POST { mode: "values", dataset, field, filters, valueFilters }
        → { values: [{ value, count }] }: the choices for one field's value
        filter, counted under the current filters.

   Access, mirroring the standard reports:
   - Student Enrollment / Employees: every Reports role. Deans and GAD
     Coordinators read their own college only.
   - Approved GPB Projects: the roles that download the GPB reports.
   - Events and Activities: Admin, GAD Focal Person and the President read
     every event; a GAD Coordinator reads the events they created.
   - Names and emails are masked except for the full-PII roles (Admin, GAD
     Focal Person); personal details (birthday, religion, ...) are offered
     to those roles only. */

const REPORT_ROLES = [
  "admin",
  "gad focal person",
  "gad coordinator",
  "dean",
  "suc president",
  "president",
];

function accessFor(user) {
  const role = normalizeRole(user?.role);
  if (!REPORT_ROLES.includes(role)) return null;
  const scoped = SCOPED_ROLES.map(normalizeRole).includes(role);
  const college = scoped ? String(user?.assignedCollege || "").trim() : "";
  const datasets = ["students", "employees"];
  if (canViewGpbReports(user?.role)) datasets.push("gpb");
  if (role !== "dean") datasets.push("events");
  return {
    role,
    scoped,
    /* A scoped account with no college sees nobody, never everybody. */
    college: scoped ? college || "__no_college__" : "",
    datasets,
    fullPii: canViewPII(user?.role),
    /* A GAD Coordinator reports on their own events only. */
    eventOwner: role === "gad coordinator" ? String(user._id) : "",
  };
}

export async function GET(req) {
  const { error, status, user } = await requireAuth(req);
  if (error) return NextResponse.json({ error }, { status });
  const access = accessFor(user);
  if (!access)
    return NextResponse.json(
      { message: "You are not allowed to build reports." },
      { status: 403 },
    );

  try {
    await connectDB();
    const [schoolYears, gpbYears] = await Promise.all([
      ProfileTerm.distinct("school_year"),
      access.datasets.includes("gpb") ? approvedGpbYears() : [],
    ]);
    return NextResponse.json({
      datasets: access.datasets,
      fullPii: access.fullPii,
      scopedCollege: access.scoped ? access.college : "",
      ownEventsOnly: Boolean(access.eventOwner),
      schoolYears: schoolYears.filter(Boolean).sort((a, b) => b.localeCompare(a)),
      gpbYears,
    });
  } catch (err) {
    console.error("GET /api/reports/custom failed:", err);
    return NextResponse.json(
      { message: "Unable to load the report builder." },
      { status: 500 },
    );
  }
}

export async function POST(req) {
  const limited = await rateLimiters.analytics(req);
  if (limited.error)
    return NextResponse.json(
      { message: limited.error },
      { status: limited.status, headers: limited.headers },
    );

  const { error, status, user } = await requireAuth(req);
  if (error) return NextResponse.json({ error }, { status });
  const access = accessFor(user);
  if (!access)
    return NextResponse.json(
      { message: "You are not allowed to build reports." },
      { status: 403 },
    );

  try {
    const body = await req.json().catch(() => ({}));
    const dataset = String(body?.dataset || "");
    if (!DATASET_BY_KEY[dataset] || !access.datasets.includes(dataset))
      return NextResponse.json(
        { message: "You cannot build a report on that data." },
        { status: 403 },
      );

    const filters =
      body?.filters && typeof body.filters === "object" ? body.filters : {};
    if (dataset === "gpb" && !filters.year)
      return NextResponse.json(
        { message: "Select a GPB year." },
        { status: 400 },
      );
    /* Filters on fields the caller may not read are dropped, like columns. */
    const valueFilters = normalizeValueFilters(dataset, body?.valueFilters, {
      fullPii: access.fullPii,
    });

    if (body?.mode === "values") {
      const field = String(body?.field || "");
      const [allowed] = normalizeFields(dataset, [field], {
        fullPii: access.fullPii,
      });
      const def = DATASET_BY_KEY[dataset].fields.find((f) => f.key === allowed);
      if (!isFilterable(def))
        return NextResponse.json(
          { message: "That field cannot be filtered." },
          { status: 400 },
        );
      await connectDB();
      const result = await customFieldValues(dataset, field, {
        filters,
        valueFilters,
        fullPii: access.fullPii,
        college: access.college,
        ownerId: access.eventOwner,
      });
      return NextResponse.json(result);
    }

    /* Fields the caller may not read are dropped, never filled in. */
    const fields = normalizeFields(dataset, body?.fields, {
      fullPii: access.fullPii,
    });
    if (!fields.length)
      return NextResponse.json(
        { message: "Select at least one field." },
        { status: 400 },
      );

    await connectDB();
    const result = await loadCustomReportRows(dataset, {
      fields,
      filters,
      valueFilters,
      fullPii: access.fullPii,
      college: access.college,
      ownerId: access.eventOwner,
    });

    const personal = DATASET_BY_KEY[dataset].fields
      .filter(
        (f) => f.pii && (fields.includes(f.key) || valueFilters[f.key]),
      )
      .map((f) => f.key);
    if (DATASET_BY_KEY[dataset].people && personal.length && access.fullPii) {
      await logPiiAccess({
        req,
        user_id: user._id,
        role: user.role,
        fields: personal,
        context: `custom report: ${dataset} (${result.rows.length} rows)`,
      });
    }
    await logActivity({
      req,
      action: "REPORT_CUSTOM_BUILD",
      description: `Built a custom ${DATASET_BY_KEY[dataset].label} report`,
      resource_type: "report",
      severity: "info",
      metadata: {
        dataset,
        fields,
        filters,
        valueFilters,
        rows: result.rows.length,
      },
    });

    return NextResponse.json({
      dataset,
      fields,
      rows: result.rows,
      truncated: result.truncated,
      maxRows: MAX_CUSTOM_ROWS,
      notice: result.notice || "",
      masked: !access.fullPii,
      scopedCollege: access.scoped ? access.college : "",
    });
  } catch (err) {
    console.error("POST /api/reports/custom failed:", err);
    return NextResponse.json(
      { message: "Unable to build the report." },
      { status: 500 },
    );
  }
}
