import { listTerms } from "@/data/lib/vpaaStudents";
import { vpaaRoute } from "../_utils";

/* GET /api/vpaa/terms → { terms: [{ school_year, semester }], active } */
export async function GET(req) {
  return vpaaRoute(req, () => listTerms());
}
