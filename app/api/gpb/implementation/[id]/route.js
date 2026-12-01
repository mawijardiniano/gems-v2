import { connectDB } from "@/data/lib/db";
import GPB from "@/models/gpb";
import { logActivity } from "@/data/lib/activityLog";
import { requireAuth } from "@/data/lib/auth";
import { normalizeRole } from "@/data/lib/notifications";
import {
  canMarkForImplementation,
  GPB_STATUS_ROLES,
} from "@/data/lib/gpbStatus";
import { clearProjectReportCaches } from "@/data/lib/cache";
import { NextResponse } from "next/server";
import mongoose from "mongoose";

/* POST { enabled: boolean } — marks (or unmarks) a GPB year "For
   implementation". Only marked years feed Project Monitoring
   (GET /api/project?scope=monitoring). Same roles as the status update. */
export async function POST(req, { params }) {
  const { error, status, user } = await requireAuth(req);
  if (error) return NextResponse.json({ error }, { status });

  if (!GPB_STATUS_ROLES.includes(normalizeRole(user?.role))) {
    return NextResponse.json(
      { error: "You are not allowed to mark this GPB for implementation." },
      { status: 403 },
    );
  }

  await connectDB();

  try {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return Response.json({ error: "GPB not found" }, { status: 404 });
    }

    const body = (await req.json().catch(() => null)) || {};
    if (typeof body.enabled !== "boolean") {
      return Response.json(
        { error: "`enabled` must be true or false." },
        { status: 400 },
      );
    }
    const enabled = body.enabled;

    /* The status check is part of the write: a plan sent back to draft in
       another tab between load and click is not marked. */
    const updated = await GPB.findOneAndUpdate(
      enabled
        ? {
            _id: id,
            "status_of_gpb.status": { $in: ["approved", "disapproved"] },
          }
        : { _id: id },
      {
        $set: {
          for_implementation: {
            enabled,
            at: enabled ? new Date() : null,
            by: enabled ? user._id : null,
          },
        },
      },
      { new: true, runValidators: true },
    );

    if (!updated) {
      const exists = await GPB.findById(id)
        .select("status_of_gpb.status")
        .lean();
      if (!exists) {
        return Response.json({ error: "GPB not found" }, { status: 404 });
      }
      if (!canMarkForImplementation(exists.status_of_gpb?.status)) {
        return Response.json(
          {
            error:
              "Only a GPB approved or disapproved by PCW can be marked for implementation.",
          },
          { status: 409 },
        );
      }
      return Response.json({ error: "Unable to update." }, { status: 500 });
    }

    clearProjectReportCaches();

    await logActivity({
      req,
      action: "GPB_FOR_IMPLEMENTATION",
      description: enabled
        ? `GPB ${updated.year} marked for implementation`
        : `GPB ${updated.year} no longer marked for implementation`,
      resource_type: "gpb",
      resource_id: id,
      severity: "info",
    });

    return Response.json({
      success: true,
      data: updated.for_implementation,
    });
  } catch (err) {
    console.error("GPB implementation route failed:", err);
    return Response.json(
      { error: "Unable to update the GPB implementation flag." },
      { status: 500 },
    );
  }
}
