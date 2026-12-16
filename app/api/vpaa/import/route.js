import { importStatuses, parseTerm } from "@/data/lib/vpaaStudents";
import { readJson, vpaaRoute } from "../_utils";

/* POST /api/vpaa/import
   { mode: "preview" | "commit", school_year, semester, status, scholarship_name?,
     studentIds: [string] (max 5000) }
   The page parses the CSV/XLSX file and sends the IDs. Preview matches them
   against the term's students; commit matches again and tags only the
   matched rows. */
export async function POST(req) {
  return vpaaRoute(
    req,
    async ({ user }) => {
      const body = await readJson(req);
      const term = parseTerm(body);
      return importStatuses({
        mode: body?.mode,
        term,
        status: body?.status,
        scholarship_name: body?.scholarship_name,
        studentIds: body?.studentIds,
        req,
        user,
      });
    },
    { limiter: "sensitive" },
  );
}
