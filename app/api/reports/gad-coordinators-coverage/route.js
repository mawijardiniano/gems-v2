import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import { COLLEGES } from "@/data/lib/colleges";
import { loadCoordinatorsYear, readYear } from "@/data/lib/gadCoordinatorsReportData";
import { buildGadCoveragePdf } from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/gad-coordinators-coverage?year=2026
 *
 * Coverage Check: memo and scan on record, every college covered, every unit
 * named, one coordinator per unit, alternates, and sex recorded. Produced even
 * for a year with no roster, since an empty roster is what it should report.
 * Same audience as the other university-wide reports.
 */
export async function GET(req) {
  try {
    const { error, status, user } = await requireAuth(req);
    if (error) return NextResponse.json({ error }, { status });
    if (!canViewGpbReports(user?.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const year = readYear(new URL(req.url).searchParams);
    if (!year) {
      return NextResponse.json({ message: "Valid academic year is required." }, { status: 400 });
    }

    await connectDB();
    const { members, memo } = await loadCoordinatorsYear(`${year}-${year + 1}`);
    const buffer = buildGadCoveragePdf({ year, members, memo, colleges: COLLEGES });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="gad-coordinators-coverage-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GAD Coordinators coverage report failed:", err);
    return NextResponse.json({ message: "Failed to generate the coverage check." }, { status: 500 });
  }
}
