import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import { loadGfpsYear } from "@/data/lib/gfpsSnapshots";
import { ayFromYear, buildGfpsMemoHistoryPdf } from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/gfps-memo-history?year=2026
 *
 * GFPS Memo History for AY 2026-2027: each GFPS memo, oldest first, with what
 * it changed in the committee compared with the memo before it (seats added,
 * removed, filled, vacated, holders replaced, Executive Committee roles).
 * Same audience as the other university-wide reports.
 */
export async function GET(req) {
  try {
    const { error, status, user } = await requireAuth(req);
    if (error) return NextResponse.json({ error }, { status });
    if (!canViewGpbReports(user?.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const year = Number(new URL(req.url).searchParams.get("year"));
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return NextResponse.json({ message: "Valid academic year is required." }, { status: 400 });
    }

    await connectDB();
    const { memos, committees } = await loadGfpsYear(ayFromYear(year));
    if (!memos.length) {
      return NextResponse.json(
        { message: `No GFPS memo recorded for AY ${ayFromYear(year)}.` },
        { status: 404 },
      );
    }

    /* loadGfpsYear sorts newest first; the history reads forwards. */
    const entries = [...memos].reverse().map((memo) => ({
      memo,
      inForce: memo.in_force,
      committee:
        committees.find((c) => String(c.issuance_ref) === String(memo._id)) || null,
    }));

    const buffer = buildGfpsMemoHistoryPdf({ year, entries });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="gfps-memo-history-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GFPS memo history report failed:", err);
    return NextResponse.json({ message: "Failed to generate the GFPS memo history." }, { status: 500 });
  }
}
