import mongoose from "mongoose";
import { OFFICIAL_SEX_VALUES } from "../data/lib/universityOfficialsMerge.js";

/* The GAD Coordinators designated for one academic year, typed by hand from
   the designation memo. Like GFPS rows, these are text only: a coordinator on
   this roster does not need a login account, and a login with the "GAD
   Coordinator" role (Manage Role) is not a roster entry. */
const CoordinatorSchema = new mongoose.Schema({
  /* The college, campus or office the person coordinates for. */
  unit: { type: String, trim: true, default: "" },
  name: { type: String, trim: true, default: "" },
  /* Designation as written on the memo ("GAD Coordinator", "Alternate"). */
  designation: { type: String, trim: true, default: "" },
  sex: {
    type: String,
    enum: OFFICIAL_SEX_VALUES,
    default: "unspecified",
  },
  sort_order: { type: Number },
});

const GadCoordinatorsSchema = new mongoose.Schema(
  {
    academic_year: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      match: [/^\d{4}-\d{4}$/, "academic_year must look like 2025-2026"],
    },
    members: [CoordinatorSchema],
  },
  { timestamps: true },
);

export default mongoose.models.GadCoordinators ||
  mongoose.model("GadCoordinators", GadCoordinatorsSchema);
