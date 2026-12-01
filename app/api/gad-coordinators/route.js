import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import GadCoordinators from "@/models/gadCoordinators";
import { requireAuth } from "@/data/lib/auth";
import { requireOrgStructureEditor } from "@/data/lib/officialsAccess";
import { EVENT_ROLE_PAGE_ACCESS } from "@/data/lib/roleAccess";
import { normalizeRole } from "@/data/lib/notifications";
import { normalizeAcademicYear } from "@/data/lib/academicYear";
import { normalizeOfficialSex } from "@/data/lib/universityOfficialsMerge";
import { logActivity } from "@/data/lib/activityLog";

const MAX_MEMBERS = 200;
const MAX_TEXT = 200;

const canRead = (user) =>
  user.role === "Admin" ||
  (EVENT_ROLE_PAGE_ACCESS[normalizeRole(user.role)] || []).includes(
    "gad-coordinators",
  );

/**
 * GET /api/gad-coordinators?academic_year=2026-2027
 * -> { data: { academic_year, members: [...] } | null }
 */
export async function GET(req) {
  const { user, error, status } = await requireAuth(req);
  if (error) return NextResponse.json({ error }, { status });
  if (!canRead(user)) {
    return Response.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const academicYear = normalizeAcademicYear(searchParams.get("academic_year"));
  if (!academicYear) {
    return Response.json(
      { success: false, error: "academic_year must look like 2026-2027" },
      { status: 400 },
    );
  }

  await connectDB();
  const doc = await GadCoordinators.findOne({ academic_year: academicYear }).lean();
  if (doc) {
    doc.members = [...(doc.members || [])].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0),
    );
  }
  return Response.json({ success: true, data: doc || null });
}

/**
 * PUT /api/gad-coordinators
 * { academic_year, members: [{ unit, name, designation, sex }] }
 *
 * Replaces the year's roster with the rows as listed (their order is kept).
 * Editors only (Admin, GAD Focal Person).
 */
export async function PUT(req) {
  const { error, status } = await requireOrgStructureEditor(req);
  if (error) return NextResponse.json({ error }, { status });

  const body = await req.json().catch(() => ({}));
  const academicYear = normalizeAcademicYear(body?.academic_year);
  if (!academicYear) {
    return Response.json(
      { success: false, error: "academic_year must look like 2026-2027" },
      { status: 400 },
    );
  }
  if (!Array.isArray(body?.members) || body.members.length > MAX_MEMBERS) {
    return Response.json(
      { success: false, error: `members must be a list of at most ${MAX_MEMBERS}` },
      { status: 400 },
    );
  }

  const clean = (v) => String(v || "").trim().slice(0, MAX_TEXT);
  const members = body.members
    .map((m) => ({
      unit: clean(m?.unit),
      name: clean(m?.name),
      designation: clean(m?.designation),
      sex: normalizeOfficialSex(m?.sex),
    }))
    /* A row with neither a unit nor a name identifies nothing. */
    .filter((m) => m.unit || m.name)
    .map((m, i) => ({ ...m, sort_order: i }));

  await connectDB();
  const doc = await GadCoordinators.findOneAndUpdate(
    { academic_year: academicYear },
    { $set: { members }, $setOnInsert: { academic_year: academicYear } },
    { upsert: true, new: true, runValidators: true },
  ).lean();

  await logActivity({
    req,
    action: "GAD_COORDINATORS_UPDATE",
    description: `GAD Coordinators roster saved for AY ${academicYear}`,
    resource_type: "gad_coordinators",
    resource_id: doc._id,
    severity: "info",
    metadata: { academic_year: academicYear, count: members.length },
  });

  return Response.json({ success: true, data: doc });
}
