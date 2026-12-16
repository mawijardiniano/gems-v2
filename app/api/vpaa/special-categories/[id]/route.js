import { getOne } from "@/data/lib/specialCategoryService";
import { vpaaRoute } from "../../_utils";

/* GET /api/vpaa/special-categories/<id>
   One declaration for the review dialog. Each read is logged as PII access.
   -> { declaration } */
export async function GET(req, { params }) {
  return vpaaRoute(req, async ({ user }) => {
    const { id } = await params;
    return getOne({ id, req, user });
  });
}
