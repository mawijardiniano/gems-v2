import { categorySummary } from "@/data/lib/specialCategoryService";
import { vpaaRoute } from "../../_utils";

/* GET /api/vpaa/special-categories/summary?school_year=&college=
   Dashboard counts and aggregate breakdowns (default: active academic year).
   Strictly counts-only — never returns individual identities. */
export async function GET(req) {
  return vpaaRoute(req, async () => {
    const p = new URL(req.url).searchParams;
    return categorySummary({
      school_year: p.get("school_year"),
      college: p.get("college"),
    });
  });
}
