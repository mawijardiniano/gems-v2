import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import { findGfpsCommittee } from "@/data/lib/gfpsSnapshots";
import { ayFromYear, buildGfpsDesignationPdf } from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/gfps-designation?year=2026[&issuance=<memo id>]
 *
 * GFPS by Designation: the committee in force (or the one under `issuance`)
 * grouped by designation, with every section a designation sits in and who
 * holds it. Same audience as the other university-wide reports.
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
    const issuance = params.get("issuance") || "";
    if (issuance && !mongoose.isValidObjectId(issuance)) {
      return NextResponse.json({ message: "issuance must be a memo id." }, { status: 400 });
    }

    await connectDB();
    const { committee, memo } = await findGfpsCommittee(ayFromYear(year), issuance);
    if (!committee) {
      return NextResponse.json(
        { message: `No GFPS recorded for AY ${ayFromYear(year)}.` },
        { status: 404 },
      );
    }

    const buffer = buildGfpsDesignationPdf({ year, gfps: committee, memo });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="gfps-by-designation-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GFPS by designation report failed:", err);
    return NextResponse.json({ message: "Failed to generate the GFPS by designation report." }, { status: 500 });
  }
}
