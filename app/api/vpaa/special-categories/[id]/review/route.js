import { review } from "@/data/lib/specialCategoryService";
import { readJson, vpaaRoute } from "../../../_utils";

/* POST /api/vpaa/special-categories/<id>/review  { decision: "approve"|"reject", remarks }
   A rejection needs remarks. An approval copies the answers onto the
   profile. -> { declaration } */
export async function POST(req, { params }) {
  return vpaaRoute(
    req,
    async ({ user }) => {
      const { id } = await params;
      const body = await readJson(req);
      return review({ id, decision: body?.decision, remarks: body?.remarks, req, user });
    },
    { limiter: "sensitive" },
  );
}
