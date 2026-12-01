import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import OfficialTerm from "@/models/officialTerm";
import OrgIssuance from "@/models/orgIssuance";
import "@/models/position";
import "@/models/official";
import { sortOrgIssuances } from "@/data/lib/orgIssuanceServer";
import { academicYearAsOf } from "@/data/lib/officialsTermsQuery";
import { ayFromYear, buildOfficialsMemoHistoryPdf } from "@/data/lib/orgStructureReports";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * GET /api/reports/officials-memo-history?year=2026
 *
 * University Officials Memo History for AY 2026-2027: each memo, oldest
 * first, with the terms it started and ended (OfficialTerm.startIssuance /
 * endIssuance), then the terms that started or ended inside the year with no
 * memo recorded. Same audience as the other university-wide reports.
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
    const ay = ayFromYear(year);
    const opens = academicYearAsOf(ay); // Aug 1
    const closes = new Date(academicYearAsOf(ayFromYear(year + 1)).getTime() - DAY_MS); // Jul 31

    await connectDB();
    const memos = sortOrgIssuances(
      await OrgIssuance.find({ scope: "university-officials", academic_year: ay }).lean(),
    );
    const ids = memos.map((m) => m._id);
    const inYear = { $gte: opens, $lte: closes };

    /* `null` also matches a term that predates the memo fields. */
    const terms = await OfficialTerm.find({
      $or: [
        { startIssuance: { $in: ids } },
        { endIssuance: { $in: ids } },
        { startIssuance: null, startDate: inYear },
        { endIssuance: null, endDate: inYear },
      ],
    })
      .populate("position", "header name")
      .populate("official", "name sex")
      .lean();

    const row = (t) => ({
      header: t.position?.header || "",
      name: t.position?.name || "",
      official_text: t.official?.name || "",
      sex: t.official?.sex || "unspecified",
      status: t.status,
      startDate: t.startDate,
      endDate: t.endDate,
    });
    const bySeat = (a, b) => a.header.localeCompare(b.header) || a.name.localeCompare(b.name);
    const same = (a, b) => a && b && String(a) === String(b);
    const inRange = (d) => d && d >= opens && d <= closes;

    const entries = [...memos].reverse().map((memo) => ({
      memo,
      inForce: same(memo._id, memos[0]?._id),
      started: terms.filter((t) => same(t.startIssuance, memo._id)).map(row).sort(bySeat),
      ended: terms.filter((t) => same(t.endIssuance, memo._id)).map(row).sort(bySeat),
    }));
    const unlinked = {
      started: terms.filter((t) => !t.startIssuance && inRange(t.startDate)).map(row).sort(bySeat),
      ended: terms.filter((t) => !t.endIssuance && inRange(t.endDate)).map(row).sort(bySeat),
    };

    const buffer = buildOfficialsMemoHistoryPdf({ year, memos: entries, unlinked });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="officials-memo-history-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Officials memo history report failed:", err);
    return NextResponse.json({ message: "Failed to generate the officials memo history." }, { status: 500 });
  }
}
