import { connectDB } from "@/data/lib/db";
import Event from "@/models/event";
import EventGuest from "@/models/eventGuest";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireAuth } from "@/data/lib/auth";
import { logActivity } from "@/data/lib/activityLog";
import { cacheDelPrefix } from "@/data/lib/cache";
import {
  GUEST_STATUSES as STATUSES,
  isEventOrganizer,
  legacySafeStatusFilter,
} from "@/data/lib/eventAccess";
import GemsProfile from "@/models/profile";
import UserAuth from "@/models/user";
import { loadDecryptedPii } from "@/data/lib/profileBroker";
import { guestDetailsFromProfile } from "@/data/lib/attendeeLookup";
import {
  attachProfileMatches,
  needsProfileMatch,
} from "@/data/lib/guestProfileMatch";

export async function GET(req) {
  const { error, status, user } = await requireAuth(req);
  if (error) return NextResponse.json({ error }, { status });
  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const event_id = searchParams.get("event_id");
    if (!event_id || !mongoose.Types.ObjectId.isValid(event_id))
      return NextResponse.json(
        { message: "Valid event_id is required" },
        { status: 400 },
      );
    /* The sheet carries contact numbers, ages and sex/gender identity, so
       only the event's organizers may read it — the same gate as PATCH. */
    const event = await Event.findById(event_id)
      .select("created_by attended_users.user_id")
      .lean();
    if (!event)
      return NextResponse.json({ message: "Event not found" }, { status: 404 });
    if (!isEventOrganizer(user, event))
      return NextResponse.json(
        { message: "Only the event's organizers can view its guest list." },
        { status: 403 },
      );
    const requested = searchParams.get("validation_status") || "all";
    if (requested !== "all" && !STATUSES.includes(requested))
      return NextResponse.json(
        {
          message:
            "validation_status must be pending, approved, rejected, or all",
        },
        { status: 400 },
      );
    const statusFilter = legacySafeStatusFilter(requested);
    const query = statusFilter ? { event_id, ...statusFilter } : { event_id };
    const rows = await EventGuest.find(query)
      .sort({ attended_at: -1 })
      .lean();
    /* Typed Student/Employee check-ins awaiting validation get their likely
       GEMS records (profile_match) so the organizer can cross-check them. A
       matching failure never blocks the sheet. */
    let guests = rows;
    if (rows.some(needsProfileMatch)) {
      try {
        guests = await attachProfileMatches(rows, event);
      } catch (matchErr) {
        console.error("GET /api/events/guests: profile matching failed:", matchErr);
      }
    }
    const counts = { pending: 0, approved: 0, rejected: 0 };
    const countAgg = await EventGuest.aggregate([
      { $match: { event_id: new mongoose.Types.ObjectId(event_id) } },
      {
        $group: {
          _id: {
            $ifNull: ["$validation_status", "approved"],
          },
          n: { $sum: 1 },
        },
      },
    ]);
    countAgg.forEach((row) => {
      if (STATUSES.includes(row._id)) counts[row._id] = row.n;
    });
    return NextResponse.json({ status: "success", data: guests, counts });
  } catch (err) {
    console.error("GET /api/events/guests failed:", err);
    return NextResponse.json(
      { message: "Unable to load guests." },
      { status: 500 },
    );
  }
}

export async function PATCH(req) {
  const { error, status, user } = await requireAuth(req);
  if (error) return NextResponse.json({ error }, { status });
  try {
    await connectDB();
    const body = await req.json();
    const event_id = body?.event_id;
    if (!event_id || !mongoose.Types.ObjectId.isValid(event_id))
      return NextResponse.json(
        { message: "Valid event_id is required" },
        { status: 400 },
      );

    const action = body?.action;
    if (action === "link") return await linkAndApprove({ req, user, body });
    if (!["approve", "reject", "reset"].includes(action))
      return NextResponse.json(
        { message: "action must be approve, reject, reset, or link" },
        { status: 400 },
      );

    const rawIds = Array.isArray(body?.guest_ids)
      ? body.guest_ids
      : [body?.guest_id ?? body?.guest_ids];
    const ids = [...new Set(rawIds.filter(Boolean).map(String))];
    if (
      ids.length === 0 ||
      ids.some((id) => !mongoose.Types.ObjectId.isValid(id))
    )
      return NextResponse.json(
        { message: "Valid guest_id or guest_ids is required" },
        { status: 400 },
      );

    const event = await Event.findById(event_id)
      .select("created_by title")
      .lean();
    if (!event)
      return NextResponse.json({ message: "Event not found" }, { status: 404 });

    if (!isEventOrganizer(user, event))
      return NextResponse.json(
        {
          message:
            "You are not allowed to validate guest check-ins for this event.",
        },
        { status: 403 },
      );
    const note = String(body?.note || "")
      .trim()
      .slice(0, 500);
    const nextStatus =
      action === "approve"
        ? "approved"
        : action === "reject"
          ? "rejected"
          : "pending";

    const update = {
      validation_status: nextStatus,
      validated_by: action === "reset" ? null : user._id,
      validated_at: action === "reset" ? null : new Date(),
      validation_note: action === "reset" ? "" : note,
    };

    const result = await EventGuest.updateMany(
      { _id: { $in: ids }, event_id },
      { $set: update },
    );

    if (result.matchedCount === 0)
      return NextResponse.json(
        { message: "No matching guest records found for this event." },
        { status: 404 },
      );

    /* A rejected or reopened row that was linked from a profile match goes
       back to what was typed, so it is matched again. */
    const restored =
      action === "approve"
        ? { unlinked: 0, failed: 0 }
        : await restoreTypedEntries(ids, event_id);

    cacheDelPrefix("events:list:");
    await logActivity({
      req,
      action:
        action === "approve"
          ? "GUEST_ATTENDANCE_APPROVE"
          : action === "reject"
            ? "GUEST_ATTENDANCE_REJECT"
            : "GUEST_ATTENDANCE_RESET",
      description:
        action === "approve"
          ? "Guest check-in(s) approved"
          : action === "reject"
            ? "Guest check-in(s) rejected"
            : "Guest check-in(s) returned to pending",
      resource_type: "event",
      resource_id: event_id,
      severity: "info",
      metadata: {
        guest_ids: ids,
        count: result.matchedCount,
        note,
        ...(restored.unlinked ? { unlinked: restored.unlinked } : {}),
      },
    });

    return NextResponse.json({
      status: "success",
      validation_status: nextStatus,
      updated: result.matchedCount,
      modified: result.modifiedCount,
      unlinked: restored.unlinked,
      ...(restored.failed
        ? {
            warning:
              "Some check-ins could not be unlinked because the same typed check-in is already on the sheet.",
          }
        : {}),
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { message: "Unable to update guest validation." },
      { status: 500 },
    );
  }
}

/* "Link & approve": the organizer confirms that a typed QR check-in is the
   GEMS record they picked from its profile_match. The row is linked to that
   account, its sheet details are replaced by the profile's (the typed contact
   number is kept), and it is approved in the same step. */
async function linkAndApprove({ req, user, body }) {
  const { event_id, guest_id, user_id } = body || {};
  for (const [value, label] of [
    [event_id, "event_id"],
    [guest_id, "guest_id"],
    [user_id, "user_id"],
  ]) {
    if (!value || !mongoose.Types.ObjectId.isValid(value))
      return NextResponse.json(
        { message: `Valid ${label} is required` },
        { status: 400 },
      );
  }

  const event = await Event.findById(event_id)
    .select("created_by attended_users.user_id")
    .lean();
  if (!event)
    return NextResponse.json({ message: "Event not found" }, { status: 404 });
  if (!isEventOrganizer(user, event))
    return NextResponse.json(
      {
        message:
          "You are not allowed to validate guest check-ins for this event.",
      },
      { status: 403 },
    );

  const guest = await EventGuest.findOne({ _id: guest_id, event_id });
  if (!guest)
    return NextResponse.json(
      { message: "No matching guest record found for this event." },
      { status: 404 },
    );
  if (!needsProfileMatch(guest.toObject()))
    return NextResponse.json(
      {
        message:
          "Only a pending, unlinked Student or Employee check-in can be linked to a record.",
      },
      { status: 400 },
    );

  /* One row per account per event: linking a second row to an account that
     is already on the sheet would count the person twice. */
  const signedIn = (event.attended_users || []).some(
    (entry) => String(entry?.user_id) === String(user_id),
  );
  /* A rejected row is not on the sheet. */
  const linkedRow = signedIn
    ? null
    : await EventGuest.exists({
        event_id,
        user_id,
        _id: { $ne: guest._id },
        validation_status: { $ne: "rejected" },
      });
  if (signedIn || linkedRow)
    return NextResponse.json(
      {
        message:
          "That person is already on this event's attendance. This check-in is a duplicate; reject it instead.",
        code: "ALREADY_ON_SHEET",
      },
      { status: 409 },
    );

  const account = await UserAuth.findById(user_id)
    .select("personal_info_id")
    .lean();
  const profile = account?.personal_info_id
    ? await GemsProfile.findById(account.personal_info_id).lean()
    : null;
  if (!profile || profile.affiliation?.person_type !== guest.participant_type)
    return NextResponse.json(
      {
        message: `That account has no ${guest.participant_type.toLowerCase()} record to link.`,
      },
      { status: 400 },
    );

  const pii = profile.vaultRef ? await loadDecryptedPii(profile.vaultRef) : null;
  const details = await guestDetailsFromProfile(
    profile,
    pii,
    guest.participant_type,
  );
  const typed = {
    full_name: guest.full_name,
    sex: guest.sex,
    contact: guest.contact,
  };
  /* Kept so that rejecting the row or returning it to pending can undo the
     link (restoreTypedEntries). */
  const typedEntry = {
    full_name: guest.full_name,
    sex: guest.sex,
    gender_identity: guest.gender_identity,
    age: guest.age,
    department_office_org: guest.department_office_org,
    position_designation: guest.position_designation,
    program_year_section: guest.program_year_section,
  };
  const note = String(body?.note || "")
    .trim()
    .slice(0, 500);

  guest.set({
    ...details,
    user_id: details.user_id || user_id,
    /* The sheet's required columns fall back to what was typed. */
    full_name: details.full_name || typed.full_name,
    sex: details.sex || typed.sex,
    contact: typed.contact,
    typed_entry: typedEntry,
    validation_status: "approved",
    validated_by: user._id,
    validated_at: new Date(),
    validation_note: note || "Linked to GEMS record",
  });
  try {
    await guest.save();
  } catch (err) {
    if (err?.code === 11000)
      return NextResponse.json(
        {
          message:
            "That person is already on this event's attendance. This check-in is a duplicate; reject it instead.",
          code: "ALREADY_ON_SHEET",
        },
        { status: 409 },
      );
    throw err;
  }

  cacheDelPrefix("events:list:");
  await logActivity({
    req,
    action: "GUEST_ATTENDANCE_LINK_APPROVE",
    description: "Guest check-in linked to a GEMS record and approved",
    resource_type: "event",
    resource_id: event_id,
    severity: "info",
    metadata: { guest_id: guest._id, user_id },
  });

  return NextResponse.json({
    status: "success",
    validation_status: "approved",
    updated: 1,
  });
}

/* Undoes "Link & approve" on the given rows: the GEMS account is removed and
   the details typed on the QR form (typed_entry) are put back. Only rows
   linked from a profile match carry typed_entry; ID/email check-ins and
   manual encodes are left alone. Saved one by one so dedupe_key is computed
   again from the typed details. A row whose typed key is now taken by
   another row (the guest checked in again after the link) stays linked. */
async function restoreTypedEntries(ids, event_id) {
  const rows = await EventGuest.find({
    _id: { $in: ids },
    event_id,
    typed_entry: { $type: "object" },
  });
  let unlinked = 0;
  let failed = 0;
  for (const row of rows) {
    const typed = row.typed_entry?.toObject?.() || row.typed_entry || {};
    row.set({
      full_name: typed.full_name || row.full_name,
      sex: typed.sex || row.sex,
      gender_identity: typed.gender_identity || undefined,
      age: typed.age ?? null,
      department_office_org: typed.department_office_org || "",
      position_designation: typed.position_designation || "",
      program_year_section: typed.program_year_section || "",
      user_id: null,
    });
    row.typed_entry = undefined;
    try {
      await row.save();
      unlinked += 1;
    } catch (err) {
      if (err?.code !== 11000) throw err;
      failed += 1;
    }
  }
  return { unlinked, failed };
}
