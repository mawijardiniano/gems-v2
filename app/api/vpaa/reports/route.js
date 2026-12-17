import { activeTerm, VpaaInputError } from "@/data/lib/vpaaStudents";
import {
  consolidatedEquityReport,
  pwdNeedsReport,
  scholarshipReport,
} from "@/data/lib/vpaaReports";
import { termFromQuery, vpaaRoute } from "../_utils";

/* GET /api/vpaa/reports?type=consolidated|scholarship|pwd-needs&school_year=&semester=&college=
   Strictly counts-only / anonymized VPAA reports for GAD, CHED, UniFAST, and SAS. */
export async function GET(req) {
  return vpaaRoute(req, async () => {
    const p = new URL(req.url).searchParams;
    const type = String(p.get("type") || "consolidated").trim().toLowerCase();
    const college = p.get("college") || "";

    if (type === "pwd-needs") {
      return pwdNeedsReport({
        school_year: p.get("school_year") || "",
        college,
      });
    }

    const term = termFromQuery(p, await activeTerm());
    if (type === "consolidated") {
      return consolidatedEquityReport({ term, college });
    }
    if (type === "scholarship") {
      return scholarshipReport({ term, college });
    }

    throw new VpaaInputError(
      "Unknown report type. Choose consolidated, scholarship, or pwd-needs.",
      400,
    );
  });
}
