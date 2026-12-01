import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/data/lib/db";
import OrgIssuance from "@/models/orgIssuance";
import GFPS from "@/models/gfps";
import { requireOrgStructureEditor } from "@/data/lib/officialsAccess";
import { parseOrgIssuanceBody } from "@/data/lib/orgIssuanceServer";
import { deleteFileFromBucket } from "@/data/lib/delete";
import { logActivity } from "@/data/lib/activityLog";

async function loadMemo(params) {
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) return null;
  await connectDB();
  return OrgIssuance.findById(id).lean();
}

/* A replaced or removed file is only deleted once the record no longer points
   at it, so a failed save never leaves a memo linking to a missing object. */
async function dropFile(key) {
  if (!key) return;
  try {
    await deleteFileFromBucket(key);
  } catch (err) {
    console.error("Org issuance: old file not deleted", err);
  }
}

/** PUT /api/org-issuances/:id — edit one memo. Editors only. */
export async function PUT(req, { params }) {
  const { user, error, status } = await requireOrgStructureEditor(req);
  if (error) return NextResponse.json({ error }, { status });

  const existing = await loadMemo(params);
  if (!existing) {
    return Response.json({ success: false, error: "Memo not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const previousKey = existing.file?.key || null;
  const parsed = parseOrgIssuanceBody(body, { user, previousKey });
  if (parsed.error) {
    return Response.json({ success: false, error: parsed.error }, { status: 400 });
  }

  const doc = await OrgIssuance.findByIdAndUpdate(
    existing._id,
    { $set: parsed.fields },
    { new: true, runValidators: true },
  ).lean();

  if (previousKey && previousKey !== parsed.fields.file.key) {
    await dropFile(previousKey);
  }

  await logActivity({
    req,
    action: "ORG_ISSUANCE_UPDATE",
    description: `Memo updated for ${existing.scope} AY ${existing.academic_year}`,
    resource_type: "org_issuance",
    resource_id: existing._id,
    severity: "info",
    metadata: {
      scope: existing.scope,
      academic_year: existing.academic_year,
      number: parsed.fields.number,
      has_file: Boolean(parsed.fields.file.key),
      replaced_file: Boolean(previousKey && previousKey !== parsed.fields.file.key),
    },
  });

  return Response.json({ success: true, data: doc });
}

/** DELETE /api/org-issuances/:id — remove one memo and its file (and, for
    GFPS, its committee). Editors only. */
export async function DELETE(req, { params }) {
  const { error, status } = await requireOrgStructureEditor(req);
  if (error) return NextResponse.json({ error }, { status });

  const existing = await loadMemo(params);
  if (!existing) {
    return Response.json({ success: false, error: "Memo not found" }, { status: 404 });
  }

  /* A GFPS memo owns a committee. It goes with the memo — unless it is the
     year's only committee, which is kept with no memo so removing a memo
     recorded by mistake never wipes the members encoded under it. Done before
     the memo is removed, so a failure leaves both in place. */
  let committee = null;
  if (existing.scope === "gfps") {
    const committees = await GFPS.find({ academic_year: existing.academic_year })
      .select("_id issuance_ref")
      .lean();
    const own = committees.find((c) => String(c.issuance_ref) === String(existing._id));
    if (own && committees.length === 1) {
      await GFPS.updateOne({ _id: own._id }, { $set: { issuance_ref: null } });
      committee = "kept";
    } else if (own) {
      await GFPS.deleteOne({ _id: own._id });
      committee = "deleted";
    }
  }

  await OrgIssuance.deleteOne({ _id: existing._id });
  await dropFile(existing.file?.key);

  await logActivity({
    req,
    action: "ORG_ISSUANCE_DELETE",
    description: `Memo removed from ${existing.scope} AY ${existing.academic_year}`,
    resource_type: "org_issuance",
    resource_id: existing._id,
    severity: "warning",
    metadata: {
      scope: existing.scope,
      academic_year: existing.academic_year,
      number: existing.number,
      ...(committee ? { committee } : {}),
    },
  });

  return Response.json({ success: true, committee });
}
