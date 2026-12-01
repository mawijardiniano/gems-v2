import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import { loadTermRows, overlapFilter, readRange } from "@/data/lib/officialsReportData";
import { buildOfficialsChangesPdf } from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/officials-changes?year=2026[&from=YYYY-MM-DD&to=YYYY-MM-DD]
 *
 * Changes in a Period: every University Officials term that started or ended
 * in the period (default: the academic year), in date order, with the memo,
 * and the seats left vacant at the end. Same audience as the other
 * university-wide reports.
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
    const range = readRange(params, year);
    if (range.error) return NextResponse.json({ message: range.error }, { status: 400 });

    await connectDB();
    /* Every term that touches the period: those starting or ending in it, and
       those running across its end (which decide whether a seat is vacant). */
    const terms = await loadTermRows(overlapFilter(range.from, range.to));

    const buffer = buildOfficialsChangesPdf({ from: range.from, to: range.to, terms });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="officials-changes-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Officials changes report failed:", err);
    return NextResponse.json({ message: "Failed to generate the changes report." }, { status: 500 });
  }
}
