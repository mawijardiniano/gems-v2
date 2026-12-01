import { connectDB } from "@/data/lib/db";
import GFPS from "@/models/gfps";
import { logActivity } from "@/data/lib/activityLog";
import { requireOrgStructureEditor } from "@/data/lib/officialsAccess";
import { NextResponse } from "next/server";
import OrgIssuance from "@/models/orgIssuance";
import { carryCommittee } from "@/data/lib/gfpsServer";
import { findGfpsCommittee } from "@/data/lib/gfpsSnapshots";
import { sortOrgIssuances } from "@/data/lib/orgIssuanceServer";
import { normalizeAcademicYear } from "@/data/lib/academicYear";

/**
 * POST /api/gfps/copy-forward { from, to }
 * Clones the GFPS committee into an empty target AY.
 *
 * The source is the committee IN FORCE in `from` (its newest memo), since a
 * year can hold one committee per memo. The copy is not tied to any of
 * `from`'s memos: it lands with no memo, and the first memo added to `to`
 * takes it over (see /api/org-issuances). If `to` already has memos but no
 * committee, the copy is attached to the newest of them.
 *
 * This is a STRUCTURE copy. GFPS members are manual-first, so each carried row
 * is written as a typed row holding its own name and seat text — no roster
 * lookup happens here, because a GFPS seat is defined by the memorandum rather
 * than by a roster title. The previous year's rows are carried down as they
 * stand, which also means a copy no longer depends on the officials roster
 * being complete.
 *
 * A row is only carried when it can still say who or what it is: it holds a
 * `official_text`, a `position_title`, or both. A row with neither is skipped
 * rather than written as a blank member — carrying blank rows is what produced
 * empty GFPS pages.
 */
export async function POST(req) {
  const { error, status } = await requireOrgStructureEditor(req);
  if (error) return NextResponse.json({ error }, { status });
  await connectDB();

  const body = await req.json();
  const from = normalizeAcademicYear(body?.from);
  const to = normalizeAcademicYear(body?.to);

  if (!from || !to) {
    return Response.json(
      { success: false, error: "from and to must be valid academic years" },
      { status: 400 },
    );
  }
  if (from === to) {
    return Response.json(
      { success: false, error: "from and to must be different years" },
      { status: 400 },
    );
  }

  const [{ committee: source }, targetCount, targetMemos] = await Promise.all([
    findGfpsCommittee(from),
    GFPS.countDocuments({ academic_year: to }),
    OrgIssuance.find({ scope: "gfps", academic_year: to }).lean(),
  ]);

  if (!source) {
    return Response.json(
      { success: false, error: `No GFPS found for AY ${from}` },
      { status: 404 },
    );
  }
  if (targetCount > 0) {
    return Response.json(
      { success: false, error: `AY ${to} already has a GFPS record` },
      { status: 409 },
    );
  }

  /* Only identity fields travel, and a row naming neither a person nor a seat
     is dropped and counted (carryCommittee), so the operator can tell a
     partial copy from an empty one. */
  const { sections, copied, skipped: carried } = carryCommittee(source);
  const newestMemo = sortOrgIssuances(targetMemos)[0] || null;

  const doc = await GFPS.create({
    ...sections,
    academic_year: to,
    issuance_ref: newestMemo?._id || null,
  });

  await logActivity({
    req,
    action: "GFP_COPY_FORWARD",
    description: `GFPS copied from AY ${from} to AY ${to}`,
    resource_type: "gfps",
    resource_id: doc._id,
    severity: "info",
    metadata: {
      from,
      to,
      source_issuance: source.issuance_ref || null,
      issuance: newestMemo?._id || null,
      carried: carried.length,
    },
  });

  return Response.json({
    success: true,
    data: {
      from,
      to,
      _id: doc._id,
      /* Rows that survived as real, renderable members. */
      copied,
      /* Ids skipped because they named neither a person nor a seat. Surfaced so
         the operator knows a copy was partial rather than silently empty. */
      carried,
    },
  });
}
