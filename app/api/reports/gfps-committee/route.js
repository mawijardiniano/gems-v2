import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import { findGfpsCommittee } from "@/data/lib/gfpsSnapshots";
import { buildWorkbook, XLSX_TYPE } from "@/data/lib/orgExcel";
import { normalizeOfficialSex } from "@/data/lib/universityOfficialsMerge";
import { ayFromYear, GFPS_REPORT_SECTIONS, reportDate } from "@/data/lib/orgStructureReports";

const SEX_TEXT = { female: "Female", male: "Male", unspecified: "Not set" };

/* A section's rows that name a person or a seat (empty rows are skipped). */
const sectionRows = (g, sec) => {
  const raw = sec.single
    ? g[sec.key] ? [g[sec.key]] : []
    : sec.key === "secretariat"
      ? g.secretariat || []
      : g[sec.key]?.members || [];
  return raw.filter(
    (m) => String(m?.official_text || "").trim() || String(m?.position_title || "").trim(),
  );
};

/**
 * GET /api/reports/gfps-committee?year=2026[&issuance=<memo id>]
 *
 * The GFPS committee as an Excel workbook: a Summary sheet (members by sex and
 * vacant seats per section) and a Members sheet (section, seat, name, sex,
 * role). The committee in force unless `issuance` names an earlier memo's —
 * the same committee as the GFPS Composition PDF. Same audience as the other
 * university-wide reports.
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
    const ay = ayFromYear(year);
    const { committee, memo } = await findGfpsCommittee(ay, issuance);
    if (!committee) {
      return NextResponse.json({ message: `No GFPS recorded for AY ${ay}.` }, { status: 404 });
    }

    const memoText = memo
      ? `per ${memo.number || "memo with no number"}${memo.effectivity ? `, effective ${reportDate(memo.effectivity)}` : ""}`
      : "no memo recorded";
    const total = { female: 0, male: 0, unspecified: 0, members: 0, vacant: 0 };
    const summary = [];
    const members = [];
    GFPS_REPORT_SECTIONS.forEach((sec) => {
      const counts = { female: 0, male: 0, unspecified: 0, members: 0, vacant: 0 };
      sectionRows(committee, sec).forEach((m) => {
        const name = String(m.official_text || "").trim();
        const sex = normalizeOfficialSex(m.sex);
        if (name) {
          counts[sex] += 1;
          counts.members += 1;
        } else {
          counts.vacant += 1;
        }
        members.push({
          section: sec.label,
          seat: String(m.position_title || "").trim(),
          name: name || "(Vacant)",
          sex: name ? SEX_TEXT[sex] : "",
          role: m.role === "chair" ? "Chair" : m.role === "member" ? "Member" : "",
        });
      });
      summary.push({ section: sec.label, ...counts });
      Object.keys(total).forEach((k) => {
        total[k] += counts[k];
      });
    });

    const buffer = await buildWorkbook({
      title: `GFPS — AY ${ay}, ${memoText}`,
      subtitle: `AY ${ay} · ${memoText}`,
      summary: {
        columns: [
          { header: "Section", key: "section", width: 28 },
          { header: "Female", key: "female" },
          { header: "Male", key: "male" },
          { header: "Not set", key: "unspecified" },
          { header: "Members", key: "members" },
          { header: "Vacant seats", key: "vacant", width: 14 },
        ],
        rows: [...summary, { section: "Total", ...total }],
      },
      sheets: [
        {
          name: "Members",
          columns: [
            { header: "Section", key: "section", width: 26 },
            { header: "Position / seat", key: "seat", width: 40 },
            { header: "Name", key: "name", width: 30 },
            { header: "Sex", key: "sex", width: 10 },
            { header: "Role", key: "role", width: 10 },
          ],
          rows: members,
        },
      ],
    });

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": `attachment; filename="gfps-committee-${year}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GFPS committee export failed:", err);
    return NextResponse.json({ message: "Failed to generate the GFPS workbook." }, { status: 500 });
  }
}
