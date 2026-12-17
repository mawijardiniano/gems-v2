import mongoose, { Schema } from "mongoose";
import { CATEGORY_KEYS, STATUSES } from "../data/lib/specialCategories.js";

/*
 * A student's Special Categories declaration for one academic year: PWD,
 * Solo Parent, Indigent, Child of a Solo Parent, Working Student, with
 * supporting documents. The VPAA office approves or rejects it; only an
 * approved declaration is copied onto the profile (data/lib/
 * specialCategoryService.js applyApproved), so reports count approved
 * answers only.
 *
 * The answers and the student's note are sensitive (disability, family
 * situation): they are stored as Identity Vault envelopes (encryptValue),
 * never as plaintext. Document keys and file names are not encrypted; the
 * files themselves are served only to the owner and the VPAA
 * (data/lib/fileAccess.js).
 */

const documentSchema = new Schema(
  {
    category: { type: String, enum: CATEGORY_KEYS, required: true },
    key: { type: String, required: true },
    name: { type: String, default: "" },
    uploaded_at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const historySchema = new Schema(
  {
    action: {
      type: String,
      enum: ["submitted", "approved", "rejected", "recorded", "updated"],
      required: true,
    },
    by: { type: Schema.Types.ObjectId, ref: "UserAuth", default: null },
    by_role: { type: String, default: "" },
    at: { type: Date, default: Date.now },
    remarks: { type: String, default: "" },
  },
  { _id: false },
);

const specialCategoryDeclarationSchema = new Schema(
  {
    profile_id: { type: Schema.Types.ObjectId, ref: "GemsProfile", required: true },
    user_id: { type: Schema.Types.ObjectId, ref: "UserAuth", default: null },
    school_year: { type: String, required: true },

    /* Snapshots from the student's term record, for the VPAA queue filters. */
    student_id: { type: String, default: "" },
    college: { type: String, default: "" },

    status: { type: String, enum: STATUSES, default: "draft" },

    /* Encrypted envelopes ({ v, iv, tag, c }); see the note above. */
    answers_enc: { type: Schema.Types.Mixed, default: null },
    remarks_enc: { type: Schema.Types.Mixed, default: null },
    /* Encrypted Person With Disability Form encoded by VPAA (PWD declarations only). */
    pwd_form_enc: { type: Schema.Types.Mixed, default: null },

    documents: { type: [documentSchema], default: [] },

    submitted_at: { type: Date, default: null },
    reviewed_by: { type: Schema.Types.ObjectId, ref: "UserAuth", default: null },
    reviewed_at: { type: Date, default: null },
    /* The VPAA's reason for a rejection (or a note on approval). */
    review_remarks: { type: String, default: "" },
    /* Recorded by the VPAA for a walk-in; counts as approved. */
    recorded_directly: { type: Boolean, default: false },

    history: { type: [historySchema], default: [] },
  },
  { timestamps: true },
);

specialCategoryDeclarationSchema.index({ profile_id: 1, school_year: 1 }, { unique: true });
specialCategoryDeclarationSchema.index({ status: 1, school_year: 1 });
specialCategoryDeclarationSchema.index({ "documents.key": 1 });

export default mongoose.models.SpecialCategoryDeclaration ||
  mongoose.model("SpecialCategoryDeclaration", specialCategoryDeclarationSchema);
