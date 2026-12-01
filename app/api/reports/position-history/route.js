import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import Position from "@/models/position";
import { seatHistoryPipeline, toHistoryEntry } from "@/data/lib/officialsTermsQuery";
import { buildPositionHistoryPdf } from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/position-history?header=&name=
 *
 * Position History PDF for one University Officials seat: everyone who has
 * held it, newest first, with the gaps where it stood vacant, each term's
 * memos, and the time it was held by an acting holder.
 *
 * Opened from the seat's history panel, so it has the same audience as that
 * panel (/api/university-officials/history): any signed-in user. It carries
 * the same fields the panel shows, plus the holder's sex.
 */
export async function GET(req) {
  try {
    const { error, status } = await requireAuth(req);
    if (error) return NextResponse.json({ error }, { status });

    const params = new URL(req.url).searchParams;
    const seat = {
      header: String(params.get("header") || "").trim(),
      name: String(params.get("name") || "").trim(),
    };
    const pipeline = seatHistoryPipeline(seat);
    if (!pipeline) {
      return NextResponse.json({ message: "header and name are required." }, { status: 400 });
    }

    await connectDB();
    if (!(await Position.exists({ header: seat.header, name: seat.name }))) {
      return NextResponse.json({ message: "No such seat." }, { status: 404 });
    }
    const rows = await Position.aggregate(pipeline);
    const entries = rows.map(toHistoryEntry).filter(Boolean);

    const buffer = buildPositionHistoryPdf({ seat, entries, asOf: new Date() });
    const slug = seat.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "seat";
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="position-history-${slug}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Position history report failed:", err);
    return NextResponse.json({ message: "Failed to generate the position history." }, { status: 500 });
  }
}
