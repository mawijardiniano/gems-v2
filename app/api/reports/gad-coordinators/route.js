import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import { loadCoordinatorsYear, readYear } from "@/data/lib/gadCoordinatorsReportData";
import { buildWorkbook, XLSX_TYPE } from "@/data/lib/orgExcel";
import {
  ayFromYear,
  buildGadCoordinatorsPdf,
  gadCoordinatorRows,
  gadCoordinatorsBySex,
  reportDate,
} from "@/data/lib/orgStructureReports";

const SEX_TEXT = { female: "Female", male: "Male", unspecified: "Not set" };

/**
 * GET /api/reports/gad-coordinators?year=2026[&format=pdf|xlsx]
 *
 * The year's GAD Coordinators as on the page (unit, name, designation, sex)
 * with totals, as a PDF (default) or an Excel workbook (Summary + Coordinators
 * sheets). Same audience as the other university-wide reports.
 */
export async function GET(req) {
  try {
    const { error, status, user } = await requireAuth(req);
    if (error) return NextResponse.json({ error }, { status });
    if (!canViewGpbReports(user?.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const params = new URL(req.url).searchParams;
    const year = readYear(params);
    if (!year) {
      return NextResponse.json({ message: "Valid academic year is required." }, { status: 400 });
    }
    const format = params.get("format") || "pdf";
    if (!["pdf", "xlsx"].includes(format)) {
      return NextResponse.json({ message: "format must be pdf or xlsx." }, { status: 400 });
    }

    await connectDB();
    const ay = ayFromYear(year);
    const { members, memo } = await loadCoordinatorsYear(ay);
    if (!gadCoordinatorRows(members).length) {
      return NextResponse.json({ message: `No GAD Coordinators recorded for AY ${ay}.` }, { status: 404 });
    }

    if (format === "xlsx") {
      const s = gadCoordinatorsBySex(members);
      const buffer = await buildWorkbook({
        title: `GAD Coordinators — AY ${ay}`,
        subtitle: memo ? `AY ${ay} · per ${memo.number || "memo with no number"}${memo.effectivity ? `, effective ${reportDate(memo.effectivity)}` : ""}` : `AY ${ay} · no memo recorded`,
        summary: {
          columns: [
            { header: "Designation", key: "label", width: 30 },
            { header: "Female", key: "female" },
            { header: "Male", key: "male" },
            { header: "Not set", key: "unspecified" },
            { header: "Total", key: "total" },
          ],
          rows: [...s.byDesignation, { label: "Total", ...s.total }],
        },
        sheets: [
          {
            name: "Coordinators",
            columns: [
              { header: "College / campus / office", key: "unit", width: 44 },
              { header: "Name", key: "name", width: 30 },
              { header: "Designation", key: "designation", width: 24 },
              { header: "Sex", key: "sex", width: 10 },
            ],
            rows: gadCoordinatorRows(members).map((r) => ({
              ...r,
              name: r.name || "(Vacant)",
              sex: r.name ? SEX_TEXT[r.sex] : "",
            })),
          },
        ],
      });
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type": XLSX_TYPE,
          "Content-Disposition": `attachment; filename="gad-coordinators-${year}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const buffer = buildGadCoordinatorsPdf({ year, members, memo });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="gad-coordinators-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GAD Coordinators report failed:", err);
    return NextResponse.json({ message: "Failed to generate the GAD Coordinators list." }, { status: 500 });
  }
}
