import { connectDB } from "@/data/lib/db";
import Event from "@/models/event";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireAuth } from "@/data/lib/auth";
import { logActivity } from "@/data/lib/activityLog";
import { deleteFileFromBucket } from "@/data/lib/delete";
import { isEventOrganizer } from "@/data/lib/eventAccess";
import {
  ATTENDANCE_HARDCOPY_FOLDER,
  isAcceptableKey,
} from "@/data/lib/eventFileKeys";

/* Scans or photos of an event's handwritten attendance sheet, for events
   whose participants signed on paper instead of the QR form. The same people
   who record attendance by hand (the creator, or an oversight role) add and
   remove them. Files are uploaded first through /api/upload into
   ATTENDANCE_HARDCOPY_FOLDER; this route attaches or detaches them.

   POST   { files: [{ url, key, name }] }  attach the caller's uploads
   DELETE { key }                          detach one and delete the file
   Both answer with the event's current list. */

/* Pages of one sheet are uploaded one file each; this keeps a runaway
   client from growing the event document without bound. */
const MAX_HARDCOPIES = 30;

const listOf = (event) =>
  Array.isArray(event?.attendance_hardcopies) ? event.attendance_hardcopies : [];

async function loadForOrganizer(req, params) {
  const { error, status, user } = await requireAuth(req);
  if (error) return { response: NextResponse.json({ error }, { status }) };

  const { id } = await params;
  if (!mongoose.isValidObjectId(id))
    return {
      response: NextResponse.json(
        { message: "Event not found" },
        { status: 404 },
      ),
    };

  await connectDB();
  const event = await Event.findById(id)
    .select("created_by attendance_hardcopies")
    .lean();
  if (!event)
    return {
      response: NextResponse.json(
        { message: "Event not found" },
        { status: 404 },
      ),
    };

  if (!isEventOrganizer(user, event))
    return {
      response: NextResponse.json(
        {
          message:
            "You are not allowed to manage the attendance sheets of this event.",
        },
        { status: 403 },
      ),
    };

  return { user, event, id };
}

export async function POST(req, { params }) {
  try {
    const loaded = await loadForOrganizer(req, params);
    if (loaded.response) return loaded.response;
    const { user, event, id } = loaded;

    const body = await req.json().catch(() => ({}));
    const files = Array.isArray(body?.files) ? body.files : [];
    if (files.length === 0)
      return NextResponse.json(
        { message: "Choose at least one file." },
        { status: 400 },
      );

    /* Only the caller's own uploads into this folder: a key is later handed
       to the bucket delete, so a foreign key would let the caller delete
       somebody else's file by removing it here. */
    const existing = new Set(listOf(event).map((f) => f.key));
    const now = new Date();
    const additions = [];
    for (const file of files) {
      const key = String(file?.key || "");
      if (
        !key ||
        !isAcceptableKey(key, {
          folder: ATTENDANCE_HARDCOPY_FOLDER,
          userId: user._id,
        })
      )
        return NextResponse.json(
          { message: "One of the files was not uploaded by you." },
          { status: 400 },
        );
      if (existing.has(key)) continue;
      existing.add(key);
      additions.push({
        url: String(file?.url || ""),
        key,
        name: String(file?.name || "").slice(0, 255),
        uploaded_by: user._id,
        uploaded_at: now,
      });
    }

    if (listOf(event).length + additions.length > MAX_HARDCOPIES)
      return NextResponse.json(
        {
          message: `An event can hold up to ${MAX_HARDCOPIES} attendance sheet files.`,
        },
        { status: 400 },
      );

    const updated = await Event.findByIdAndUpdate(
      id,
      { $push: { attendance_hardcopies: { $each: additions } } },
      { new: true },
    )
      .select("attendance_hardcopies")
      .lean();

    await logActivity({
      req,
      action: "EVENT_ATTENDANCE_HARDCOPY_ADD",
      description: "Organizer uploaded a handwritten attendance sheet",
      resource_type: "event",
      resource_id: id,
      severity: "info",
      metadata: { files: additions.map((f) => f.name || f.key) },
    });

    return NextResponse.json({ data: listOf(updated) });
  } catch (err) {
    console.error("POST attendance-hardcopy failed:", err);
    return NextResponse.json(
      { message: "Unable to save the attendance sheet." },
      { status: 500 },
    );
  }
}

export async function DELETE(req, { params }) {
  try {
    const loaded = await loadForOrganizer(req, params);
    if (loaded.response) return loaded.response;
    const { event, id } = loaded;

    const body = await req.json().catch(() => ({}));
    const key = String(body?.key || "");
    const file = listOf(event).find((f) => f.key === key);
    if (!file)
      return NextResponse.json(
        { message: "That file is not on this event." },
        { status: 404 },
      );

    const updated = await Event.findByIdAndUpdate(
      id,
      { $pull: { attendance_hardcopies: { key } } },
      { new: true },
    )
      .select("attendance_hardcopies")
      .lean();

    /* The record no longer points at it; a storage hiccup must not undo
       that, so a failed delete is only logged. */
    try {
      await deleteFileFromBucket(key);
    } catch (fileError) {
      console.error(`Failed to delete attendance sheet ${key}:`, fileError);
    }

    await logActivity({
      req,
      action: "EVENT_ATTENDANCE_HARDCOPY_REMOVE",
      description: "Organizer removed a handwritten attendance sheet",
      resource_type: "event",
      resource_id: id,
      severity: "info",
      metadata: { file: file.name || key },
    });

    return NextResponse.json({ data: listOf(updated) });
  } catch (err) {
    console.error("DELETE attendance-hardcopy failed:", err);
    return NextResponse.json(
      { message: "Unable to remove the attendance sheet." },
      { status: 500 },
    );
  }
}
