import { submitMine } from "@/data/lib/specialCategoryService";
import { studentRoute } from "../_utils";

/* POST /api/special-categories/submit
   Sends the saved draft to the VPAA office. -> { declaration } */
export async function POST(req) {
  return studentRoute(req, ({ user }) => submitMine(user, { req }), { limiter: "sensitive" });
}
