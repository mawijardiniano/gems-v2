import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import OrgIssuance from "@/models/orgIssuance";
import GFPS from "@/models/gfps";
import { carryCommittee } from "@/data/lib/gfpsServer";
import { pickCopySource } from "@/data/lib/gfpsSnapshots";
import { requireAuth } from "@/data/lib/auth";
import { requireOrgStructureEditor } from "@/data/lib/officialsAccess";
import { EVENT_ROLE_PAGE_ACCESS } from "@/data/lib/roleAccess";
import { normalizeRole } from "@/data/lib/notifications";
import { normalizeAcademicYear } from "@/data/lib/academicYear";
import {
  isOrgIssuanceScope,
  parseOrgIssuanceBody,
  sortOrgIssuances,
} from "@/data/lib/orgIssuanceServer";
import { logActivity } from "@/data/lib/activityLog";

/* Who may read a scope's memos: Admin, and the roles that can open its page. */
function canReadScope(user, scope) {
  if (user.role === "Admin") return true;
  return (EVENT_ROLE_PAGE_ACCESS[normalizeRole(user.role)] || []).includes(scope);
}

/**
 * GET /api/org-issuances?scope=university-officials|gad-coordinators|gfps&academic_year=2026-2027
 * -> { data: [memo, ...] } newest first; the first one is in force.
 */
export async function GET(req) {
  const { user, error, status } = await requireAuth(req);
  if (error) return NextResponse.json({ error }, { status });

  const { searchParams } = new URL(req.url);
  const scope = searchParams.get("scope");
  const academicYear = normalizeAcademicYear(searchParams.get("academic_year"));
  if (!isOrgIssuanceScope(scope) || !academicYear) {
    return Response.json(
      { success: false, error: "scope and academic_year are required" },
      { status: 400 },
    );
  }
  if (!canReadScope(user, scope)) {
    return Response.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  await connectDB();
  const list = await OrgIssuance.find({ scope, academic_year: academicYear }).lean();
  return Response.json({ success: true, data: sortOrgIssuances(list) });
}

/**
 * POST /api/org-issuances
 * { scope, academic_year, number, subject, date, effectivity, file: { key, name } | null }
 *
 * Records one more memo for the year. Editors only (Admin, GAD Focal Person).
 * The file must already be uploaded to the `org-issuance` folder by this caller.
 * A GFPS memo also gets its committee (startGfpsCommittee below); the
 * response's `committee` says how.
 */
export async function POST(req) {
  const { user, error, status } = await requireOrgStructureEditor(req);
  if (error) return NextResponse.json({ error }, { status });

  const body = await req.json().catch(() => ({}));
  const scope = body?.scope;
  const academicYear = normalizeAcademicYear(body?.academic_year);
  if (!isOrgIssuanceScope(scope) || !academicYear) {
    return Response.json(
      { success: false, error: "scope and academic_year are required" },
      { status: 400 },
    );
  }

  const parsed = parseOrgIssuanceBody(body, { user });
  if (parsed.error) {
    return Response.json({ success: false, error: parsed.error }, { status: 400 });
  }

  await connectDB();
  const doc = await OrgIssuance.create({
    scope,
    academic_year: academicYear,
    ...parsed.fields,
    created_by: user._id,
  });

  let committee = null;
  if (scope === "gfps") {
    try {
      committee = await startGfpsCommittee(doc);
    } catch (err) {
      /* A GFPS memo without its committee would show an empty chart as "in
         force", so the memo is withdrawn rather than left half-made. */
      console.error("GFPS memo: committee not created", err);
      await OrgIssuance.deleteOne({ _id: doc._id });
      return Response.json(
        { success: false, error: "Could not set up the committee for this memo. Try again." },
        { status: 500 },
      );
    }
  }

  await logActivity({
    req,
    action: "ORG_ISSUANCE_CREATE",
    description: `Memo recorded for ${scope} AY ${academicYear}`,
    resource_type: "org_issuance",
    resource_id: doc._id,
    severity: "info",
    metadata: {
      scope,
      academic_year: academicYear,
      number: parsed.fields.number,
      has_file: Boolean(parsed.fields.file.key),
      ...(committee ? { committee: committee.mode, copied: committee.copied } : {}),
    },
  });

  return Response.json({ success: true, data: doc.toObject(), committee });
}

/**
 * Gives a new GFPS memo its committee.
 *
 * - The year's committee with no memo yet (a copy-forward, or members encoded
 *   before the memo arrived) is taken over: that list is what this memo states.
 * - Otherwise the committee of the memo this one amends is copied, so the
 *   operator edits only what changed (pickCopySource).
 * - A year with no committee at all gets none; the first save creates it.
 *
 * @returns {{ mode: "attached"|"copied"|"none", copied: number, from?: string }}
 */
async function startGfpsCommittee(memo) {
  const year = memo.academic_year;
  const committees = await GFPS.find({ academic_year: year }).lean();

  const unattached = committees.find((c) => !c.issuance_ref);
  if (unattached) {
    await GFPS.updateOne({ _id: unattached._id }, { $set: { issuance_ref: memo._id } });
    return { mode: "attached", copied: carryCommittee(unattached).copied };
  }

  const memos = sortOrgIssuances(
    await OrgIssuance.find({ scope: "gfps", academic_year: year }).lean(),
  );
  const source = pickCopySource(memos, committees, memo);
  if (!source) return { mode: "none", copied: 0 };

  const { sections, copied } = carryCommittee(source);
  await GFPS.create({ ...sections, academic_year: year, issuance_ref: memo._id });
  const sourceMemo = memos.find((m) => String(m._id) === String(source.issuance_ref));
  return { mode: "copied", copied, from: sourceMemo?.number || "" };
}
