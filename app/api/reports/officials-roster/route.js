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
import { buildWorkbook, XLSX_TYPE } from "@/data/lib/orgExcel";
import { ayFromYear, officialsByOffice, reportDate } from "@/data/lib/orgStructureReports";

const SEX_TEXT = { female: "Female", male: "Male", unspecified: "Not set" };
const STATUS_TEXT = {
  substantive: "Substantive",
  acting: "Acting",
  concurrent: "Concurrent",
  interim: "Interim",
};

/**
 * GET /api/reports/officials-roster?year=2026[&as_of=YYYY-MM-DD]
 *
 * The University Officials roster as an Excel workbook: a Summary sheet
 * (seats, filled, vacant, sex and acting holders per office) and one sheet per
 * office (position, holder, sex, status, since, memo), vacant seats included.
 * The day read is `as_of`, else today in the current academic year, else
 * Aug 1 — the same rule as Officials by Office, whose PDF is the page's other
 * download. Same audience as the other university-wide reports.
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
    const offices = officialsByOffice(seats, holders, officeRank);
    const ay = ayFromYear(year);

    const total = offices.reduce(
      (t, o) => ({
        seats: t.seats + o.tally.seats,
        filled: t.filled + o.tally.filled,
        female: t.female + o.tally.female,
        male: t.male + o.tally.male,
        unspecified: t.unspecified + o.tally.unspecified,
        temporary: t.temporary + o.tally.temporary,
      }),
      { seats: 0, filled: 0, female: 0, male: 0, unspecified: 0, temporary: 0 },
    );
    const summaryRow = (label, t) => ({
      office: label,
      seats: t.seats,
      filled: t.filled,
      vacant: t.seats - t.filled,
      female: t.female,
      male: t.male,
      unspecified: t.unspecified,
      temporary: t.temporary,
    });

    const buffer = await buildWorkbook({
      title: `University Officials — AY ${ay}, as of ${reportDate(asOf)}`,
      subtitle: `AY ${ay} · as of ${reportDate(asOf)}`,
      summary: {
        columns: [
          { header: "Office", key: "office", width: 40 },
          { header: "Seats", key: "seats" },
          { header: "Filled", key: "filled" },
          { header: "Vacant", key: "vacant" },
          { header: "Female", key: "female" },
          { header: "Male", key: "male" },
          { header: "Not set", key: "unspecified" },
          { header: "Acting", key: "temporary" },
        ],
        rows: [...offices.map((o) => summaryRow(o.header, o.tally)), summaryRow("Total", total)],
      },
      sheets: offices.map((o) => ({
        name: o.header,
        columns: [
          { header: "Position", key: "position", width: 44 },
          { header: "Holder", key: "holder", width: 30 },
          { header: "Sex", key: "sex", width: 10 },
          { header: "Status", key: "status", width: 14 },
          { header: "Since", key: "since", width: 12, date: true },
          { header: "Memo", key: "memo", width: 24 },
        ],
        rows: o.seats.flatMap((s) =>
          s.holders.length
            ? s.holders.map((h) => ({
                position: s.name,
                holder: h.official_text || "",
                sex: SEX_TEXT[h.sex] || "Not set",
                status: STATUS_TEXT[h.status] || "Substantive",
                since: h.startDate || null,
                memo: h.start_memo?.number || "",
              }))
            : [{ position: s.name, holder: "(Vacant)" }],
        ),
      })),
    });

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": `attachment; filename="university-officials-${year}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Officials roster export failed:", err);
    return NextResponse.json({ message: "Failed to generate the roster workbook." }, { status: 500 });
  }
}
