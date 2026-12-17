import { recordDirect } from "@/data/lib/specialCategoryService";
import { readJson, vpaaRoute } from "../../_utils";

/* POST /api/vpaa/special-categories/record  { student_id, school_year, answers, remarks, documents }
   A walk-in: the VPAA records the answers directly; they count as
   approved. -> { declaration } */
export async function POST(req) {
  return vpaaRoute(
    req,
    async ({ user }) => {
      const body = await readJson(req);
      return recordDirect({
        student_id: body?.student_id,
        school_year: body?.school_year,
        answers: body?.answers,
        remarks: body?.remarks,
        documents: body?.documents,
        pwd_form: body?.pwd_form,
        req,
        user,
      });
    },
    { limiter: "sensitive" },
  );
}
