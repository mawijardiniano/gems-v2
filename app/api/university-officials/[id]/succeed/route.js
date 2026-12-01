import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/data/lib/db";
import OfficialTerm from "@/models/officialTerm";
import Official from "@/models/official";
import Position from "@/models/position";
import { logActivity } from "@/data/lib/activityLog";
import { requireOrgStructureEditor } from "@/data/lib/officialsAccess";
import {
  officialNameFromBody,
  upsertOfficialFromBody,
} from "@/data/lib/officialsPerson";
import {
  dayBefore,
  formatTermDate,
  resolveTermChange,
} from "@/data/lib/officialsTermDates";

const ASSIGNABLE_STATUSES = ["substantive", "acting", "concurrent"];

/**
 * POST /api/university-officials/:termId/succeed
 * { official_text, sex?, profileRef?, status?, issuance_id?, startDate? }
 *
 * Replaces a seat's holder in one step, the way a memo does: the current term
 * ends the day before the new holder starts, and the new term opens that day.
 * Both point at the memo when one is given.
 *
 * Before this, a mid-year handover was Vacate + Assign, and both worked in
 * whole academic years: Vacate ended the term on 31 July (or deleted a term
 * that began this year, losing the outgoing holder from the history) and
 * Assign started the new one on 1 August. Neither could say "from 10 January".
 *
 * The start date is required: from `startDate`, else the memo's effectivity
 * (else its date issued). The two writes run in one transaction, so a failure
 * never leaves the seat closed with nobody in it, or with two open holders.
 */
export async function POST(req, { params }) {
  const { error, status } = await requireOrgStructureEditor(req);
  if (error) return NextResponse.json({ error }, { status });
  await connectDB();

  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) {
    return Response.json({ success: false, error: "Not found" }, { status: 404 });
  }
  const body = await req.json().catch(() => ({}));

  const term = await OfficialTerm.findById(id);
  if (!term) {
    return Response.json({ success: false, error: "Not found" }, { status: 404 });
  }
  if (!term.isOpen) {
    return Response.json(
      { success: false, error: "This term has already ended. Assign the seat instead." },
      { status: 409 },
    );
  }
  if (!officialNameFromBody(body)) {
    return Response.json(
      { success: false, error: "Search an employee or type the new holder's name" },
      { status: 400 },
    );
  }

  const change = await resolveTermChange({
    date: body.startDate,
    issuanceId: body.issuance_id,
  });
  if (change.error) {
    return Response.json({ success: false, error: change.error }, { status: 400 });
  }
  if (!change.date) {
    return Response.json(
      { success: false, error: "Pick the memo or enter the date the new holder starts" },
      { status: 400 },
    );
  }
  if (term.startDate && change.date <= term.startDate) {
    return Response.json(
      {
        success: false,
        error: `The current holder started ${formatTermDate(term.startDate)}. The new holder must start after that.`,
      },
      { status: 400 },
    );
  }

  const [position, outgoing] = await Promise.all([
    Position.findById(term.position).lean(),
    Official.findById(term.official).lean(),
  ]);

  const person = await upsertOfficialFromBody(body);
  if (person.error) {
    return Response.json({ success: false, error: person.error }, { status: person.status });
  }
  const incoming = person.official;
  const memoId = change.memo?._id || null;
  const endDate = dayBefore(change.date);
  const newStatus = ASSIGNABLE_STATUSES.includes(body?.status)
    ? body.status
    : "substantive";

  const session = await mongoose.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      term.endDate = endDate;
      term.endIssuance = memoId;
      await term.save({ session });
      [created] = await OfficialTerm.create(
        [
          {
            official: incoming._id,
            position: term.position,
            startDate: change.date,
            endDate: null,
            status: newStatus,
            startIssuance: memoId,
          },
        ],
        { session },
      );
    });
  } catch (err) {
    const isDuplicate = err?.code === 11000;
    return Response.json(
      {
        success: false,
        error: isDuplicate
          ? "This seat already has another open substantive holder. Vacate it first."
          : err.message,
      },
      { status: isDuplicate ? 409 : 400 },
    );
  } finally {
    await session.endSession();
  }

  await logActivity({
    req,
    action: "OFFICIAL_SUCCEED",
    description: `"${position?.name || "seat"}" handed over to ${incoming.name}`,
    resource_type: "university_official",
    resource_id: created._id,
    severity: "info",
    metadata: {
      header: position?.header || null,
      name: position?.name || null,
      prev_name: outgoing?.name || null,
      new_name: incoming.name,
      ended_term: term._id,
      endDate,
      startDate: change.date,
      status: newStatus,
      issuance: memoId,
      issuance_number: change.memo?.number || null,
    },
  });

  return Response.json({
    success: true,
    data: {
      ended: { _id: term._id, endDate },
      started: {
        _id: created._id,
        official_text: incoming.name,
        startDate: created.startDate,
        status: created.status,
      },
    },
  });
}
