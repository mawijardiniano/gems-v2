import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import { requireOrgStructureEditor } from "@/data/lib/officialsAccess";
import ActivityLog from "@/models/activity_log";
import UserAuth from "@/models/user";
import { loadGfpsYear } from "@/data/lib/gfpsSnapshots";
import { ayFromYear, buildGfpsChangeLogPdf } from "@/data/lib/orgStructureReports";

/**
 * GET /api/reports/gfps-change-log?year=2026
 *
 * GFPS Change Log: every activity-log entry for the year's GFPS committees and
 * GFPS memos, oldest first, grouped by memo.
 *
 * Narrower audience than the other reports: it names who made each edit, so
 * only the GFPS editors (Admin, GAD Focal Person) may download it — the same
 * roles that make the edits.
 */
export async function GET(req) {
  try {
    const { error, status } = await requireOrgStructureEditor(req);
    if (error) return NextResponse.json({ message: error }, { status });

    const year = Number(new URL(req.url).searchParams.get("year"));
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return NextResponse.json({ message: "Valid academic year is required." }, { status: 400 });
    }
    const ay = ayFromYear(year);

    await connectDB();
    const { memos, committees } = await loadGfpsYear(ay);
    const committeeIds = committees.map((c) => c._id);
    const memoIds = memos.map((m) => m._id);

    /* By id for what still exists; by the year in the metadata for what was
       deleted since (a removed memo, a wiped year). */
    const logs = await ActivityLog.find({
      $or: [
        { resource_type: "gfps", resource_id: { $in: committeeIds } },
        { resource_type: "gfps", "metadata.academic_year": ay },
        { resource_type: "gfps", "metadata.to": ay },
        { resource_type: "org_issuance", resource_id: { $in: memoIds } },
        { resource_type: "org_issuance", "metadata.scope": "gfps", "metadata.academic_year": ay },
      ],
    })
      .sort({ createdAt: 1 })
      .select("createdAt actor user_id action description resource_type resource_id metadata")
      .lean();

    /* Which memo each entry belongs to. A committee entry goes to its
       committee's memo; a memo entry to that memo. */
    const memoOfCommittee = new Map(committees.map((c) => [String(c._id), c.issuance_ref ? String(c.issuance_ref) : ""]));
    const memoKeyOf = (log) => {
      if (log.resource_type === "org_issuance") return log.resource_id ? String(log.resource_id) : "";
      if (log.resource_id && memoOfCommittee.has(String(log.resource_id))) {
        return memoOfCommittee.get(String(log.resource_id));
      }
      return log.metadata?.issuance ? String(log.metadata.issuance) : "";
    };

    /* The session token carries no username, so an entry's actor holds only
       the user id and role; usernames are looked up by id. An account since
       deleted falls back to its role at the time. */
    const userIds = [...new Set(logs.map((l) => l.actor?.user_id || l.user_id).filter(Boolean).map(String))];
    const users = userIds.length
      ? await UserAuth.find({ _id: { $in: userIds } }).select("username").lean()
      : [];
    const usernameOf = new Map(users.map((u) => [String(u._id), u.username]));
    const byOf = (log) => {
      const id = String(log.actor?.user_id || log.user_id || "");
      const username = log.actor?.name || log.actor?.username || usernameOf.get(id) || "";
      const role = log.actor?.role || "";
      if (username && role) return `${username}\n(${role})`;
      return username || role || "";
    };

    const groups = new Map();
    [...memos].reverse().forEach((m) =>
      groups.set(String(m._id), { title: `${m.number || "Memo with no number"}${m.in_force ? " (in force)" : ""}`, entries: [] }),
    );
    const other = { title: "No memo, or a memo since removed", entries: [] };
    logs.forEach((log) => {
      const group = groups.get(memoKeyOf(log)) || other;
      group.entries.push({
        at: log.createdAt,
        by: byOf(log),
        action: log.action,
        description: log.description,
      });
    });

    const buffer = buildGfpsChangeLogPdf({ year, groups: [...groups.values(), other] });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="gfps-change-log-${year}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GFPS change log report failed:", err);
    return NextResponse.json({ message: "Failed to generate the GFPS change log." }, { status: 500 });
  }
}
