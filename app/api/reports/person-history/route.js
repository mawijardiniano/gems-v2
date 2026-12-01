import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import { loadTermRows, overlapFilter, readRange } from "@/data/lib/officialsReportData";
import { buildPersonHistoryPdf } from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/person-history?year=2026[&from=YYYY-MM-DD&to=YYYY-MM-DD]
 *
 * Person History: every official with a University Officials term in the
 * period (default: the academic year), and every seat each one has ever held,
 * in date order, with seats held at the same time marked. Same audience as
 * the other university-wide reports.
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
    /* The officials with a term in the period, then each one's whole history. */
    const inPeriod = await loadTermRows(overlapFilter(range.from, range.to));
    const officials = [...new Set(inPeriod.map((t) => t.official).filter(Boolean))];
    const terms = officials.length ? await loadTermRows({ official: { $in: officials } }) : [];

    const buffer = buildPersonHistoryPdf({ from: range.from, to: range.to, terms });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="person-history-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Person history report failed:", err);
    return NextResponse.json({ message: "Failed to generate the person history." }, { status: 500 });
  }
}
