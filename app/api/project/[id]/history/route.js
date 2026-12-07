import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireAuth } from "@/data/lib/auth";
import ActivityLog from "@/models/activity_log";
import Project from "@/models/projects";
import { PLAN_FIELDS, canViewProjectDetails } from "@/data/lib/projectAccess";

/* Most entries one project's Change History returns, newest first. */
const MAX_ENTRIES = 200;

/**
 * GET /api/project/:id/history: the plan's change history, newest first.
 *
 * Built from the activity log, which is the record of truth:
 * - PROJECT_PLAN_EDIT: plan fields with their old and new values.
 * - PROJECT_CREATE: when the project was added.
 * - PROJECT_UPDATE written before plan edits were diffed (no `planDiffed`
 *   flag) that touched plan fields: which fields changed, without values,
 *   since those were never recorded.
 *
 * Same audience as the project itself (canViewProjectDetails). Budget rows
 * come back like the rest of the project; the page hides them from viewers
 * outside the budget scope, as it does the project's own budget.
 */
export async function GET(req, { params }) {
  const { error, status, user } = await requireAuth(req);
  if (error) return NextResponse.json({ error }, { status });
  if (!canViewProjectDetails(user?.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await connectDB();
  if (!(await Project.exists({ _id: id }))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const rows = await ActivityLog.find({
    resource_type: "project",
    resource_id: id,
    action: { $in: ["PROJECT_CREATE", "PROJECT_PLAN_EDIT", "PROJECT_UPDATE"] },
    "outcome.result": { $ne: "failure" },
  })
    .sort({ createdAt: -1 })
    .limit(MAX_ENTRIES * 3)
    .select("action actor createdAt created_at changes metadata")
    .lean();

  const entries = [];
  for (const row of rows) {
    const base = {
      id: String(row._id),
      at: row.created_at || row.createdAt,
      by: row.actor?.name || row.actor?.username || "Unknown user",
      role: row.actor?.role || "",
    };

    if (row.action === "PROJECT_CREATE") {
      entries.push({ ...base, kind: "created" });
    } else if (row.action === "PROJECT_PLAN_EDIT") {
      entries.push({
        ...base,
        kind: "edited",
        gpbStatus: row.metadata?.gpbStatus || "",
        changes: (row.changes || [])
          .filter((c) => PLAN_FIELDS.includes(c.field))
          .map((c) => ({ field: c.field, before: c.before, after: c.after })),
      });
    } else if (!row.metadata?.planDiffed) {
      const fields = (row.metadata?.updatedFields || []).filter((f) =>
        PLAN_FIELDS.includes(f),
      );
      if (fields.length) {
        entries.push({ ...base, kind: "edited-no-values", fields });
      }
    }
    if (entries.length >= MAX_ENTRIES) break;
  }

  return NextResponse.json({ success: true, data: entries });
}
