import { activeTerm, summary } from "@/data/lib/vpaaStudents";
import { termFromQuery, vpaaRoute } from "../_utils";

/* GET /api/vpaa/summary?school_year=&semester=&college=
   Dashboard counts: totals, by college and by sex. Solo parents appear only
   as counts. Cached per term and college for five minutes. */
export async function GET(req) {
  return vpaaRoute(req, async () => {
    const { searchParams } = new URL(req.url);
    const term = termFromQuery(searchParams, await activeTerm());
    return summary({ term, college: searchParams.get("college") });
  });
}
