import mongoose from "mongoose";
import { connectDB } from "@/data/lib/db";
import GFPS from "@/models/gfps";
import OrgIssuance from "@/models/orgIssuance";
import { findGfpsCommittee } from "@/data/lib/gfpsSnapshots";
import { deleteFileFromBucket } from "@/data/lib/delete";
import SystemSetting from "@/models/systemSetting";
import { logActivity } from "@/data/lib/activityLog";
import { requireAuth } from "@/data/lib/auth";
import { requireOrgStructureEditor } from "@/data/lib/officialsAccess";
import { requireAdmin } from "@/app/api/integration/_utils/auth";
import { NextResponse } from "next/server";
import {
  GFPS_SECTION_KEYS,
  makeFilterHelpers,
  normalizeSectionOfficials,
} from "@/data/lib/gfpsServer";
import {
  normalizeAcademicYear,
  resolveAcademicYear,
  sortAcademicYearsDesc,
} from "@/data/lib/academicYear";

async function getActiveTermYear() {
  try {
    const setting = await SystemSetting.findOne({ key: "active_term" }).lean();
    return normalizeAcademicYear(setting?.value?.school_year);
  } catch {
    return null;
  }
}

export async function GET(req) {
  const { error, status } = await requireAuth(req);
  if (error) return NextResponse.json({ error }, { status });
  await connectDB();

  const { searchParams } = new URL(req.url);
  const activeYear = await getActiveTermYear();
  const academicYear = resolveAcademicYear({
    query: searchParams.get("academic_year"),
    activeTerm: activeYear,
  });

  /* GFPS members are manual-first: each row owns its seat and its typed name,
     and nothing here consults — or needs — the officials roster. This used to
     aggregate OfficialTerm on every read to resolve `official_term` links; the
     links are gone, so the aggregation is too. */
  const { filterSectionWithDetails } = makeFilterHelpers();

  const years = sortAcademicYearsDesc(await GFPS.distinct("academic_year"));
  if (!years.includes(academicYear)) years.unshift(academicYear);

  /* A year holds one committee per memo. `?issuance=<memo id>` picks one; by
     default the committee in force is returned. `data` stays a one-element
     array so existing readers (`data[0]`) keep working. */
  const requested = searchParams.get("issuance") || "";
  if (requested && !mongoose.isValidObjectId(requested)) {
    return Response.json(
      { success: false, error: "issuance must be a memo id" },
      { status: 400 },
    );
  }
  const { committee, year } = await findGfpsCommittee(academicYear, requested);
  let gfps = committee ? [committee] : [];

  // Fallback for installs that predate the AY migration: surface the untagged
  // legacy committee instead of an empty page.
  let legacy = false;
  if (!gfps.length && !year.committees.length) {
    const untagged = await GFPS.find({
      $or: [
        { academic_year: { $exists: false } },
        { academic_year: null },
        { academic_year: "" },
      ],
    }).lean();
    if (untagged.length) {
      gfps = untagged;
      legacy = true;
    }
  }

  gfps = gfps.map((doc) => ({
    ...doc,
    ...Object.fromEntries(
      GFPS_SECTION_KEYS.map((key) => [key, filterSectionWithDetails(doc[key])]),
    ),
  }));

  return Response.json({
    success: true,
    data: gfps,
    academic_year: academicYear,
    active_year: activeYear,
    years,
    legacy,
    /* The year's GFPS memos, newest first. Each says whether it has a
       committee and whether it is the one in force, for the memo picker. */
    memos: year.memos.map((m) => ({
      _id: m._id,
      number: m.number || "",
      subject: m.subject || "",
      date: m.date || null,
      effectivity: m.effectivity || null,
      has_committee: m.has_committee,
      in_force: m.in_force,
    })),
  });
}

/**
 * Finds the committee a save goes to, creating it when the year has none yet.
 *
 * `issuance` names the committee the page is showing: a GFPS memo id, or null
 * for a year with no memo. A memo id must belong to this year's GFPS memos, so
 * a stale page cannot write into another year's or another module's memo.
 */
async function committeeForSave(academicYear, issuance) {
  const ref = issuance ? String(issuance) : null;
  if (ref) {
    if (!mongoose.isValidObjectId(ref)) return { error: "issuance must be a memo id" };
    const memo = await OrgIssuance.exists({
      _id: ref,
      scope: "gfps",
      academic_year: academicYear,
    });
    if (!memo) return { error: `That memo is not a GFPS memo for AY ${academicYear}` };
  }
  const doc = await GFPS.findOne({ academic_year: academicYear, issuance_ref: ref });
  return { doc, ref };
}

export async function POST(req) {
  const { error, status } = await requireOrgStructureEditor(req);
  if (error) return NextResponse.json({ error }, { status });
  await connectDB();

  const body = await req.json();
  const academicYear = normalizeAcademicYear(body?.academic_year);

  if (!academicYear) {
    return Response.json(
      {
        success: false,
        error: "Missing or invalid academic_year (e.g. 2025-2026)",
      },
      { status: 400 },
    );
  }

  /* Normalize only the sections the request actually names. Guarding on
     `key in body` rather than on truthiness matters: a section can normalize to
     `null`, which is how "clear this slot" is expressed, and `if (body[key])`
     would skip that assignment and leave the old value in place while reporting
     success. */
  GFPS_SECTION_KEYS.forEach((key) => {
    if (!(key in body)) return;
    body[key] = normalizeSectionOfficials(body[key], {
      isExecutiveCommittee: key === "executiveCommittee",
    });
  });

  /* A request that names no committee saves to the one in force, which is
     what the page shows by default. */
  let issuance = body?.issuance;
  if (!("issuance" in (body || {}))) {
    const { year } = await findGfpsCommittee(academicYear);
    issuance = year.inForce?.issuance_ref || null;
  }
  const target = await committeeForSave(academicYear, issuance);
  if (target.error) {
    return Response.json({ success: false, error: target.error }, { status: 400 });
  }
  delete body.issuance;
  delete body.issuance_ref;

  let doc = target.doc;
  const isCreate = !doc;

  if (!doc) {
    doc = await GFPS.create({
      ...body,
      academic_year: academicYear,
      issuance_ref: target.ref,
    });
  } else {
    /* Assign every named section rather than a hand-written list of fields.
       The previous version named each section individually, which meant any
       section key not spelled out there was accepted, normalized, reported as
       saved — and never written. Driving it off `GFPS_SECTION_KEYS` keeps this
       branch and the model in step by construction. */
    GFPS_SECTION_KEYS.forEach((key) => {
      if (!(key in body)) return;
      const value = body[key];

      /* A single-slot section (`chairOrHeadOfAgency`) is a subdocument, while
         the list sections are either an array (`secretariat`) or an object
         holding `members`. Assigning the normalized value wholesale is what
         makes a cleared slot actually clear. */
      if (key === "chairOrHeadOfAgency") {
        doc.chairOrHeadOfAgency = value;
      } else if (Array.isArray(value)) {
        doc[key] = value;
      } else if (value?.members) {
        doc[key] ||= { members: [] };
        doc[key].members = value.members;
      }

      /* Nested arrays are not guaranteed to be marked dirty by assignment, and
         an unmarked path is saved as-is — the "saved but unchanged" failure. */
      doc.markModified(key);
    });

    await doc.save();
  }

  /* Read the document back from the database rather than trusting the in-memory
     result, and respond with that (`onDisk`). A subdocument path the write did
     not touch is serialized by Mongoose as an empty shell (`{members: []}`),
     which made the response claim sections held members they did not. The lean
     document is also exactly what the client will get from the next GET. */
  const onDisk = await GFPS.findById(doc._id).lean();

  await logActivity({
    req,
    action: isCreate ? "GFP_CREATE" : "GFP_UPDATE",
    description: isCreate
      ? `GFPS structure created (AY ${academicYear})`
      : `GFPS structure updated (AY ${academicYear})`,
    resource_type: "gfps",
    resource_id: doc._id,
    severity: "info",
    metadata: { academic_year: academicYear, issuance: target.ref },
  });

  /* Respond with the document as re-read from disk, so the response matches what
     a following GET will return. */
  return Response.json({ success: true, data: onDisk });
}

/* Wipes an entire academic year's GFPS committee.
 *
 * Admin-only, and audited. It previously required only a valid session, so any
 * logged-in user could remove a whole year's committee and leave no record —
 * the POST handler above logs, but one import in a file satisfied the coverage
 * check while this handler wrote nothing.
 *
 * The count comes from `deleteMany`'s result rather than a prior `countDocuments`
 * so the entry states what was actually removed, not what was expected.
 */
export async function DELETE(req) {
  const { error, status } = await requireAdmin(req);
  if (error) return NextResponse.json({ error }, { status });
  await connectDB();

  const { searchParams } = new URL(req.url);
  const academicYear = normalizeAcademicYear(searchParams.get("academic_year"));
  if (!academicYear) {
    return Response.json(
      { success: false, error: "academic_year query is required" },
      { status: 400 },
    );
  }

  // Scoped delete: never wipe other years' committees.
  const result = await GFPS.deleteMany({ academic_year: academicYear });

  /* The year's GFPS memos go with it: each one only exists to constitute a
     committee that no longer exists. Files are removed after the rows, so a
     failed delete never leaves a memo pointing at a missing file. */
  const memos = await OrgIssuance.find({ scope: "gfps", academic_year: academicYear })
    .select("file.key")
    .lean();
  const memoResult = await OrgIssuance.deleteMany({
    scope: "gfps",
    academic_year: academicYear,
  });
  for (const memo of memos) {
    if (!memo.file?.key) continue;
    try {
      await deleteFileFromBucket(memo.file.key);
    } catch (err) {
      console.error("GFPS year delete: memo file not deleted", err);
    }
  }

  await logActivity({
    req,
    action: "GFPS_YEAR_DELETE",
    description: `Deleted GFPS committee for ${academicYear} (${result.deletedCount} record(s), ${memoResult.deletedCount} memo(s))`,
    resource_type: "gfps",
    severity: "critical",
    metadata: {
      academic_year: academicYear,
      deleted_count: result.deletedCount,
      deleted_memos: memoResult.deletedCount,
    },
  });

  return Response.json({ success: true });
}
