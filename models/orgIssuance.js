import mongoose from "mongoose";
import "./user.js";

/* The memoranda / special orders behind an organizational-structure page
   (University Officials, GAD Coordinators, GFPS) for one academic year.

   Unlike the GFPS issuance (one per year, stored on the GFPS document), these
   pages can be re-issued within a year: a new memo amends or replaces the
   earlier one when someone is reassigned. So each memo is its own row, and a
   year may hold several. The newest by effectivity (then date issued) is the
   one in force; the rest stay on record as history.

   For "gfps" each memo also owns a GFPS document (`GFPS.issuance_ref`): the
   whole committee as that memo constituted it, so an amending memo does not
   overwrite the committee the earlier memo recorded. */
export const ORG_ISSUANCE_SCOPES = [
  "university-officials",
  "gad-coordinators",
  "gfps",
];

const OrgIssuanceSchema = new mongoose.Schema(
  {
    scope: {
      type: String,
      enum: ORG_ISSUANCE_SCOPES,
      required: true,
    },
    academic_year: {
      type: String,
      required: true,
      trim: true,
      match: [/^\d{4}-\d{4}$/, "academic_year must look like 2025-2026"],
    },
    number: { type: String, trim: true, default: "" },
    /* What this memo does ("Designation of GAD Coordinators", "Amends Memo
       No. 12") so a year with several memos reads without opening the files. */
    subject: { type: String, trim: true, default: "" },
    date: { type: Date, default: null },
    effectivity: { type: Date, default: null },
    file: {
      key: { type: String, default: null },
      name: { type: String, trim: true, default: "" },
    },
    created_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);

OrgIssuanceSchema.index({ scope: 1, academic_year: 1 });
OrgIssuanceSchema.index({ "file.key": 1 });

export default mongoose.models.OrgIssuance ||
  mongoose.model("OrgIssuance", OrgIssuanceSchema);
