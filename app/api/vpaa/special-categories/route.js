import { listQueue } from "@/data/lib/specialCategoryService";
import { vpaaRoute } from "../_utils";

/* GET /api/vpaa/special-categories
     ?status=submitted|approved|rejected|all&school_year=&category=&college=&q=&page=&limit=
   The validation queue (drafts are never listed). */
export async function GET(req) {
  return vpaaRoute(req, async () => {
    const p = new URL(req.url).searchParams;
    return listQueue({
      status: p.get("status"),
      school_year: p.get("school_year"),
      category: p.get("category"),
      college: p.get("college"),
      q: p.get("q"),
      page: p.get("page"),
      limit: p.get("limit"),
    });
  });
}
