import mongoose from "mongoose";
import { OFFICIAL_SEX_VALUES } from "../data/lib/universityOfficialsMerge.js";
import "./user.js";

/* GFPS members are manual-first. The committee is its own record, not a view
   over the officials roster: one person can legitimately sit in several
   sections (a President is in both the Executive Committee and the
   Secretariat), which the unique-per-seat roster model cannot express. So a
   member's identity is its own row, and the row holds text only.

   The row is deliberately four fields: the seat, the typed name, the memo's
   order, and (for the Executive Committee) the role. Everything the roster
   picker used to add — `official_term`, the legacy `official` / `official_ref`
   pointers, the split `first_name` / `last_name`, the `official_group` header
   and the `manual` provenance flag — was removed once the picker was dropped
   and every write path hardcoded it to null/""/true. `manual` had a single
   possible value, so it is derived on read (`lib/gfpsServer.js`) rather than
   stored; the split name parts duplicated `official_text`, which every display
   path reads first anyway. */
const memberFields = {
  /* The seat from the GFPS memorandum ("Director, Research"). Fixed by the
     memo and independent of who holds it — a position outlives its occupant,
     so it must never be conflated with the person's name. This is what lets
     the chart be complete before any appointment is known. */
  position_title: {
    type: String,
    required: false,
    trim: true,
    default: "",
  },
  /* The member's name, typed by hand. This is the source of truth for who
     occupies `position_title`, and it never depends on a roster lookup.
     NOT required: the memo seeds seats before appointments exist, so a vacant
     seat is a valid row. `hasIdentity` in lib/gfpsServer.js enforces that a
     row still identifies something (a person or a seat). */
  official_text: {
    type: String,
    required: false,
    trim: true,
    default: "",
  },
  /* Where the row sits in the memo's listing, so the chart mirrors the
     memorandum instead of database insertion order. */
  sort_order: {
    type: Number,
    required: false,
  },
  /* Sex of the member, typed by hand like the name. "unspecified" is the
     default so rows saved before this field existed stay valid and read as
     "not set". Per row, not per person: GFPS rows are text-only by design. */
  sex: {
    type: String,
    enum: OFFICIAL_SEX_VALUES,
    default: "unspecified",
  },
};

const MemberSchema = new mongoose.Schema(memberFields);

const ExecutiveMemberSchema = new mongoose.Schema({
  ...memberFields,
  role: {
    type: String,
    enum: ["chair", "member"],
    required: true,
  },
});

const ExecutiveCommitteeSchema = new mongoose.Schema({
  members: [ExecutiveMemberSchema],
});

const TechnicalWorkingGroupSchema = new mongoose.Schema({
  members: [MemberSchema],
});

const GFPSchema = new mongoose.Schema({
  /* The academic year this committee belongs to (e.g. "2025-2026"). A year can
     hold several committees, one per memo (see `issuance_ref`). */
  academic_year: {
    type: String,
    required: true,
    trim: true,
    match: [/^\d{4}-\d{4}$/, "academic_year must look like 2025-2026"],
  },
  /* The memo (OrgIssuance, scope "gfps") that constituted this committee.
     A year is re-issued when the committee is amended mid-year, and each memo
     states the whole committee, so each memo keeps its own copy of the member
     list here instead of overwriting the earlier one. The memo in force is the
     newest by effectivity (data/lib/gfpsSnapshots.js).

     `null` is the committee of a year with no memo recorded yet (a fresh
     copy-forward, or members encoded before the memo arrived). The first memo
     added to that year takes this document over rather than copying it. */
  issuance_ref: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "OrgIssuance",
    default: null,
  },
  chairOrHeadOfAgency: MemberSchema,
  executiveCommittee: ExecutiveCommitteeSchema,
  technicalWorkingGroup: TechnicalWorkingGroupSchema,
  secretariat: [MemberSchema],
  /* LEGACY. The single memo a year held before memos moved to OrgIssuance.
     Nothing writes it any more; scripts/migrate-gfps-issuances.mjs copies it
     into an OrgIssuance row, points `issuance_ref` at that row, and (with
     --unset-embedded) removes it. Kept in the schema only so that script can
     still read it through the model. */
  issuance: {
    number: { type: String, trim: true, default: "" },
    date: { type: Date, default: null },
    effectivity: { type: Date, default: null },
    file: {
      key: { type: String, default: null },
      name: { type: String, trim: true, default: "" },
    },
  },
});

/* One committee per (year, memo). A missing `issuance_ref` indexes as null, so
   a year can also hold at most one committee with no memo.

   This replaces the old `unique: true` on `academic_year` alone. Mongoose does
   not drop an index the schema stopped declaring, so the old
   `academic_year_1` index stays in the database — and refuses a second memo's
   committee with E11000 — until scripts/migrate-gfps-issuances.mjs drops it. */
GFPSchema.index(
  { academic_year: 1, issuance_ref: 1 },
  { unique: true, name: "academic_year_issuance_unique" },
);

export default mongoose.models.GFPS || mongoose.model("GFPS", GFPSchema);
