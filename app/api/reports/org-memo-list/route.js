import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import OrgIssuance from "@/models/orgIssuance";
import { isOrgIssuanceScope, sortOrgIssuances } from "@/data/lib/orgIssuanceServer";
import { readYear } from "@/data/lib/gadCoordinatorsReportData";
import { ayFromYear, buildOrgMemoListPdf } from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/org-memo-list?scope=gad-coordinators|university-officials|gfps&year=2026
 *
 * Memo List: every memo of the year for one org-structure page, oldest first,
 * with dates, subject, whether its scanned copy is on record, and which one is
 * in force. Same audience as the other university-wide reports.
 */
export async function GET(req) {
  try {
    const { error, status, user } = await requireAuth(req);
    if (error) return NextResponse.json({ error }, { status });
    if (!canViewGpbReports(user?.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const params = new URL(req.url).searchParams;
    const scope = params.get("scope");
    const year = readYear(params);
    if (!isOrgIssuanceScope(scope) || !year) {
      return NextResponse.json({ message: "scope and a valid academic year are required." }, { status: 400 });
    }

    await connectDB();
    const memos = sortOrgIssuances(
      await OrgIssuance.find({ scope, academic_year: ayFromYear(year) }).lean(),
    );
    const buffer = buildOrgMemoListPdf({ year, scope, memos });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${scope}-memos-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Org memo list report failed:", err);
    return NextResponse.json({ message: "Failed to generate the memo list." }, { status: 500 });
  }
}
