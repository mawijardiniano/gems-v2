import { lookupWalkInStudent } from "@/data/lib/specialCategoryService";
import { vpaaRoute } from "../../_utils";

/* GET /api/vpaa/special-categories/lookup?student_id=&school_year=
   Live walk-in verification: confirms the student exists for the academic year,
   returns masked name + college/course/year, and warns if a reviewable
   declaration already exists. Drafts are never disclosed. */
export async function GET(req) {
  return vpaaRoute(req, async () => {
    const p = new URL(req.url).searchParams;
    return lookupWalkInStudent({
      student_id: p.get("student_id"),
      school_year: p.get("school_year"),
    });
  });
}
