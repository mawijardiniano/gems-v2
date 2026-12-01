import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import OfficialTerm from "@/models/officialTerm";
import OrgIssuance from "@/models/orgIssuance";
import { sortOrgIssuances } from "@/data/lib/orgIssuanceServer";
import { memoEffectiveDate } from "@/data/lib/officialsTermDates";
import { rosterPipeline, toRosterRow } from "@/data/lib/officialsTermsQuery";
import { ayFromYear, buildLeadershipPdf, reportDate } from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/officials-as-of?year=2026[&issuance=<memo id>]
 *
 * University Officials as of a Memo: who held each seat on the day the memo
 * took effect (its effectivity, else its date issued), counted by sex per
 * office, with each holder's start date and memo. Without `issuance`, the
 * year's newest memo is used. Same audience as the other university-wide
 * reports.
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

    const ay = ayFromYear(year);
    await connectDB();
    const memos = sortOrgIssuances(
      await OrgIssuance.find({ scope: "university-officials", academic_year: ay }).lean(),
    );
    const memo = issuance ? memos.find((m) => String(m._id) === issuance) : memos[0];
    if (!memo) {
      return NextResponse.json(
        {
          message: issuance
            ? `That memo is not a University Officials memo for AY ${ay}.`
            : `No University Officials memo recorded for AY ${ay}.`,
        },
        { status: 404 },
      );
    }
    const asOf = memoEffectiveDate(memo);
    if (!asOf) {
      return NextResponse.json(
        { message: "That memo has no effectivity or date issued. Add one on the University Officials page." },
        { status: 400 },
      );
    }

    const pipeline = rosterPipeline(ay, asOf);
    const rows = pipeline
      ? (await OfficialTerm.aggregate(pipeline)).map(toRosterRow).filter(Boolean)
      : [];

    const buffer = buildLeadershipPdf({
      year,
      rows,
      title: "UNIVERSITY OFFICIALS AS OF A MEMO",
      subtitleLines: [
        `AY ${ay}`,
        `Per ${memo.number || "memo with no number"}${memo.subject ? ` — ${memo.subject}` : ""}`,
        `Seat holders on ${reportDate(asOf)}, the day the memo took effect`,
      ],
      showSince: true,
    });
    const slug = String(memo.number || "memo").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "memo";
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="officials-as-of-${slug}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Officials as of a memo report failed:", err);
    return NextResponse.json({ message: "Failed to generate the officials-as-of-a-memo report." }, { status: 500 });
  }
}
