import { activeTerm, listStudents } from "@/data/lib/vpaaStudents";
import { termFromQuery, vpaaRoute } from "../_utils";

/* GET /api/vpaa/students?school_year=&semester=&q=&college=&year_level=&status=&page=&limit=
   One page of a term's students with masked names and their statuses. No
   solo parent or dependents here: those are read one student at a time. */
export async function GET(req) {
  return vpaaRoute(req, async () => {
    const { searchParams } = new URL(req.url);
    const term = termFromQuery(searchParams, await activeTerm());
    return listStudents({
      term,
      q: searchParams.get("q"),
      college: searchParams.get("college"),
      year_level: searchParams.get("year_level"),
      status: searchParams.get("status") || "",
      page: searchParams.get("page"),
      limit: searchParams.get("limit"),
    });
  });
}
