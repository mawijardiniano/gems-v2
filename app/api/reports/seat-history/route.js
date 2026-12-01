import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import {
  loadTermRows,
  officeOrder,
  overlapFilter,
  readRange,
} from "@/data/lib/officialsReportData";
import { buildSeatHistoryPdf } from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/seat-history?year=2026[&from=YYYY-MM-DD&to=YYYY-MM-DD]
 *
 * Seat History for every University Officials seat: the holders whose terms
 * overlap the period (default: the academic year), with the vacant gaps,
 * grouped by office. Same audience as the other university-wide reports.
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
    /* The seats with a term in the period, then each one's whole history, so
       a vacant gap that started before the period is still measured. */
    const inPeriod = await loadTermRows(overlapFilter(range.from, range.to));
    const positions = [...new Set(inPeriod.map((t) => t.position))];
    const all = positions.length ? await loadTermRows({ position: { $in: positions } }) : [];

    const seats = new Map();
    all.forEach((t) => {
      if (!seats.has(t.position)) {
        seats.set(t.position, { header: t.header, name: t.name, seat_order: t.seat_order, entries: [] });
      }
      seats.get(t.position).entries.push(t);
    });

    const buffer = buildSeatHistoryPdf({
      from: range.from,
      to: range.to,
      seats: [...seats.values()],
      officeRank: await officeOrder(),
    });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="seat-history-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Seat history report failed:", err);
    return NextResponse.json({ message: "Failed to generate the seat history." }, { status: 500 });
  }
}
