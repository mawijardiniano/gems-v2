import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import { parseTermDate } from "@/data/lib/officialsTermDates";
import { termAsOfFilter } from "@/data/lib/officialsTermsQuery";
import {
  academicYearBounds,
  loadSeats,
  loadTermRows,
  officeOrder,
} from "@/data/lib/officialsReportData";
import { ayFromYear, buildOfficialsByOfficePdf } from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/officials-by-office?year=2026[&as_of=YYYY-MM-DD]
 *
 * Officials by Office: every active seat of every office, who held it on the
 * day (vacant seats included), and a tally per office. The day defaults to
 * today when it falls in the academic year, else the year's opening (Aug 1).
 * Same audience as the other university-wide reports.
 */
export async function GET(req) {
  try {
    const { error, status, user } = await requireAuth(req);
    if (error) return NextResponse.json({ error }, { status });
    if (!canViewGpbReports(user?.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const params = new URL(req.url).searchParams;
    const year = Number(params.get("year"));
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return NextResponse.json({ message: "Valid academic year is required." }, { status: 400 });
    }
    const bounds = academicYearBounds(year);
    let asOf;
    if (params.get("as_of")) {
      asOf = parseTermDate(params.get("as_of"));
      if (!asOf) {
        return NextResponse.json({ message: "as_of must be a date (YYYY-MM-DD)." }, { status: 400 });
      }
    } else {
      const today = parseTermDate(new Date());
      asOf = today >= bounds.opens && today <= bounds.closes ? today : bounds.opens;
    }

    await connectDB();
    const [seats, holders, officeRank] = await Promise.all([
      loadSeats(),
      loadTermRows(termAsOfFilter(asOf)),
      officeOrder(),
    ]);

    const buffer = buildOfficialsByOfficePdf({
      academicYear: ayFromYear(year),
      asOf,
      seats,
      holders,
      officeRank,
    });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="officials-by-office-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Officials by office report failed:", err);
    return NextResponse.json({ message: "Failed to generate the officials-by-office report." }, { status: 500 });
  }
}
