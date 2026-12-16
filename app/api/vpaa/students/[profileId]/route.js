import { activeTerm, getStudent, parseTerm, updateStudent } from "@/data/lib/vpaaStudents";
import { readJson, termFromQuery, vpaaRoute } from "../../_utils";

/* GET /api/vpaa/students/<profileId>?school_year=&semester=
   One student for the Edit dialog, with the two vaulted answers (solo
   parent, dependents). Each read is logged as PII access. */
export async function GET(req, { params }) {
  return vpaaRoute(req, async ({ user }) => {
    const { profileId } = await params;
    const { searchParams } = new URL(req.url);
    const term = termFromQuery(searchParams, await activeTerm());
    return { student: await getStudent({ profileId, term, req, user }) };
  });
}

/* PUT /api/vpaa/students/<profileId>
   { school_year, semester, term: {...}, isFirstGen, sensitive: {...} } */
export async function PUT(req, { params }) {
  return vpaaRoute(
    req,
    async ({ user }) => {
      const { profileId } = await params;
      const body = await readJson(req);
      const term = parseTerm(body);
      return { student: await updateStudent({ profileId, term, body, req, user }) };
    },
    { limiter: "sensitive" },
  );
}
