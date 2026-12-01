import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import { loadCoordinatorsYear, readYear } from "@/data/lib/gadCoordinatorsReportData";
import {
  ayFromYear,
  buildGadCoordinatorsSexPdf,
  gadCoordinatorRows,
} from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/gad-coordinators-sex?year=2026
 *
 * GAD Coordinators by Sex: female / male / not set per designation and per
 * college, campus or office, with % women. Same audience as the other
 * university-wide reports.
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
    const ay = ayFromYear(year);
    const { members, memo } = await loadCoordinatorsYear(ay);
    if (!gadCoordinatorRows(members).length) {
      return NextResponse.json({ message: `No GAD Coordinators recorded for AY ${ay}.` }, { status: 404 });
    }

    const buffer = buildGadCoordinatorsSexPdf({ year, members, memo });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="gad-coordinators-by-sex-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GAD Coordinators by sex report failed:", err);
    return NextResponse.json({ message: "Failed to generate the report." }, { status: 500 });
  }
}
