import { categorySummary } from "@/data/lib/specialCategoryService";
import { vpaaRoute } from "../../_utils";

/* GET /api/vpaa/special-categories/summary?school_year=
   Dashboard counts (default: the active academic year):
   { school_year, pending, rejected, approvedDeclarations, approved: { pwd, ... }, labels } */
export async function GET(req) {
  return vpaaRoute(req, async () => {
    const p = new URL(req.url).searchParams;
    return categorySummary({ school_year: p.get("school_year") });
  });
}
