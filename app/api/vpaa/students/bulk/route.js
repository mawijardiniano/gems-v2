import { bulkUpdate, parseTerm } from "@/data/lib/vpaaStudents";
import { readJson, vpaaRoute } from "../../_utils";

/* POST /api/vpaa/students/bulk
   { school_year, semester, profileIds: [id] (max 500), set: {...} } → { updated }
   Sets the same statuses on every selected student. No sensitive fields. */
export async function POST(req) {
  return vpaaRoute(
    req,
    async ({ user }) => {
      const body = await readJson(req);
      const term = parseTerm(body);
      return bulkUpdate({ term, profileIds: body?.profileIds, set: body?.set || {}, req, user });
    },
    { limiter: "sensitive" },
  );
}
