import { savePwdForm } from "@/data/lib/specialCategoryService";
import { readJson, vpaaRoute } from "../../../_utils";

/* PUT /api/vpaa/special-categories/<id>/pwd-form  { pwd_form }
   Encodes or updates the Person With Disability Form on a PWD declaration.
   -> { declaration } */
export async function PUT(req, { params }) {
  return vpaaRoute(
    req,
    async ({ user }) => {
      const { id } = await params;
      const body = await readJson(req);
      return savePwdForm({
        id,
        pwdForm: body?.pwd_form ?? body,
        req,
        user,
      });
    },
    { limiter: "sensitive" },
  );
}
