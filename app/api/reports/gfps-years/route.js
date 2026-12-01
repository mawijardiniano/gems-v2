import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import { loadGfpsYear } from "@/data/lib/gfpsSnapshots";
import { ayFromYear, buildGfpsYearsPdf } from "@/data/lib/orgStructureReports";

const MAX_SPAN = 5;

/**
 * GET /api/reports/gfps-years?year=2026[&span=3]
 *
 * GFPS Year-to-Year: the committees of the `span` academic years ending with
 * `year` (default 3, at most 5), one column per memo, oldest first, with
 * composition counts and each designation's holder in every column. Same
 * audience as the other university-wide reports.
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
    const span = params.get("span") ? Number(params.get("span")) : 3;
    if (!Number.isInteger(span) || span < 1 || span > MAX_SPAN) {
      return NextResponse.json({ message: `span must be 1 to ${MAX_SPAN} years.` }, { status: 400 });
    }

    await connectDB();
    const fromYear = year - span + 1;
    const columns = [];
    for (let y = fromYear; y <= year; y += 1) {
      const ay = ayFromYear(y);
      const { memos, committees } = await loadGfpsYear(ay);
      /* loadGfpsYear sorts memos newest first; columns read forwards. */
      [...memos].reverse().forEach((memo) => {
        const committee = committees.find((c) => String(c.issuance_ref) === String(memo._id));
        if (committee) columns.push({ academicYear: ay, memo, committee });
      });
      const unattached = committees.find((c) => !c.issuance_ref);
      if (unattached) columns.push({ academicYear: ay, memo: null, committee: unattached });
    }
    if (!columns.length) {
      return NextResponse.json(
        { message: `No GFPS recorded for AY ${ayFromYear(fromYear)} to AY ${ayFromYear(year)}.` },
        { status: 404 },
      );
    }

    const buffer = buildGfpsYearsPdf({ fromYear, toYear: year, columns });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="gfps-year-to-year-${fromYear}-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GFPS year-to-year report failed:", err);
    return NextResponse.json({ message: "Failed to generate the GFPS year-to-year report." }, { status: 500 });
  }
}
