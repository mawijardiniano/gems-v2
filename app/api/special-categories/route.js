import { getMine, saveMine } from "@/data/lib/specialCategoryService";
import { readBody, studentRoute } from "./_utils";

/* GET /api/special-categories
   The caller's declaration for the current academic year:
   { eligible, school_year, declaration | null, past: [{ school_year, status, reviewed_at }] } */
export async function GET(req) {
  return studentRoute(req, ({ user }) => getMine(user));
}

/* PUT /api/special-categories  { answers, documents, remarks }
   Saves a draft (reopens an approved or rejected one). -> { declaration } */
export async function PUT(req) {
  return studentRoute(
    req,
    async ({ user }) => saveMine(user, await readBody(req)),
    { limiter: "sensitive" },
  );
}
