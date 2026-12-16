import Event from "@/models/event";
import AccomplishmentReport from "@/models/accomplishment_report";
import Project from "@/models/projects";
import AcademicProject from "@/models/academicProject";
import ResearchExtensionProject from "@/models/researchExtensionProject";
import GPB from "@/models/gpb";
import GFPS from "@/models/gfps";
import OrgIssuance from "@/models/orgIssuance";
import SpecialCategoryDeclaration from "@/models/specialCategoryDeclaration";
import { canViewEventReport, isEventOrganizer } from "@/data/lib/eventAccess";
import { canViewProjectDetails } from "@/data/lib/projectAccess";
import { canAccessGpb, EVENT_ROLE_PAGE_ACCESS } from "@/data/lib/roleAccess";
import { normalizeRole } from "@/data/lib/notifications";
import { KNOWLEDGE_ROLES } from "@/data/lib/knowledgeResources";
import { REPORT_FILE_FIELDS, REPORT_FILE_LISTS } from "@/data/lib/eventFileKeys";
import { fileKeyKind, uploaderOfKey } from "@/data/lib/fileKeyKinds";

/**
 * Whether `user` may read the stored object `key` through /api/files/proxy
 * or /api/download.
 *
 * Both routes used to serve any key to any signed-in account, and the keys
 * are not secret (report and project APIs return them). So a student could
 * fetch another office's signed attendance sheet, and the audit-log archives
 * share the bucket. Now a key must belong to a record the caller may read:
 *
 * - event posters: anyone signed in (they are shown publicly anyway)
 * - accomplishment-report files: who may read that event's report
 * - expenditure evidence / milestone proofs: who may read that project
 * - handwritten attendance sheets: that event's organizers
 * - GPB scanned copies: the GPB roles
 * - knowledge resources: the knowledge-resource roles
 * - GFPS issuances: the roles that can open the GFPS page
 * - officials / coordinators memos: the roles that can open those pages
 * - Special Categories documents: the student who declared, and the VPAA
 * - anything else (audit archives, unknown folders): Admin only
 *
 * A file nobody has saved onto a record yet (still in an open form) is
 * readable by the person who uploaded it.
 */
export async function canReadStoredFile(user, key) {
  if (!user || !key) return false;
  if (user.role === "Admin") return true;

  const kind = fileKeyKind(key);
  if (!kind) return false;

  switch (kind) {
    case "poster":
      return true;
    case "knowledge":
      return KNOWLEDGE_ROLES.includes(normalizeRole(user.role));
    case "report":
      return canReadReportFile(user, key);
    case "project":
      return canReadProjectFile(user, key);
    case "gpb-scan":
      return canReadGpbScan(user, key);
    case "gfps-issuance":
      return canReadGfpsIssuance(user, key);
    case "org-issuance":
      return canReadOrgIssuance(user, key);
    case "attendance-hardcopy":
      return canReadAttendanceHardcopy(user, key);
    case "special-category":
      return canReadSpecialCategoryDoc(user, key);
    default:
      return false;
  }
}

const isUploader = (user, key) =>
  String(uploaderOfKey(key) || "") === String(user._id);

async function canReadReportFile(user, key) {
  const or = [
    ...REPORT_FILE_FIELDS.map((f) => ({ [`${f}.key`]: key })),
    ...REPORT_FILE_LISTS.map((f) => ({ [`${f}.key`]: key })),
  ];
  const report = await AccomplishmentReport.findOne({ $or: or })
    .select("event_id")
    .lean();
  if (!report) return isUploader(user, key);
  const event = await Event.findById(report.event_id)
    .select("created_by")
    .lean();
  return Boolean(event) && canViewEventReport(user, event);
}

/* A signed paper attendance sheet carries names and signatures: the same
   people who may read the event's guest sheet may read it. */
async function canReadAttendanceHardcopy(user, key) {
  const event = await Event.findOne({ "attendance_hardcopies.key": key })
    .select("created_by")
    .lean();
  if (!event) return isUploader(user, key);
  return isEventOrganizer(user, event);
}

/* A Special Categories document (a PWD ID, a certificate of indigency) is
   for the student who declared and the VPAA office that validates it. */
async function canReadSpecialCategoryDoc(user, key) {
  if (normalizeRole(user.role) === normalizeRole("VPAA")) return true;
  const decl = await SpecialCategoryDeclaration.findOne({ "documents.key": key })
    .select("user_id")
    .lean();
  if (!decl) return isUploader(user, key);
  return String(decl.user_id) === String(user._id);
}

const PROJECT_KEY_QUERY = (key) => ({
  $or: [{ "expenditure_evidence.key": key }, { "milestones.proofs.key": key }],
});

async function canReadProjectFile(user, key) {
  if (canViewProjectDetails(user.role)) return true;
  for (const Model of [Project, AcademicProject, ResearchExtensionProject]) {
    const project = await Model.findOne(PROJECT_KEY_QUERY(key))
      .select("createdBy")
      .lean();
    if (project) return String(project.createdBy) === String(user._id);
  }
  return isUploader(user, key);
}

async function canReadGpbScan(user, key) {
  if (canAccessGpb(user.role)) return true;
  const used = await GPB.exists({ "status_of_gpb.scanned_copy.key": key });
  return !used && isUploader(user, key);
}

/* The GFPS issuance is shown on the GFPS page, so the roles that can open
   that page may read it. An issuance not yet saved onto a record is readable
   only by whoever uploaded it.

   Files in this folder were uploaded when each year held one embedded memo.
   scripts/migrate-gfps-issuances.mjs moves those memos into OrgIssuance rows
   that keep the same key, so a key counts as in use on either record. */
async function canReadGfpsIssuance(user, key) {
  const role = normalizeRole(user.role);
  if ((EVENT_ROLE_PAGE_ACCESS[role] || []).includes("gfps")) return true;
  const used =
    (await GFPS.exists({ "issuance.file.key": key })) ||
    (await OrgIssuance.exists({ "file.key": key }));
  return !used && isUploader(user, key);
}

/* Memos on the University Officials, GAD Coordinators and GFPS pages: the
   roles that can open any of those pages may read them. A memo not yet saved
   onto a record is readable only by whoever uploaded it. */
async function canReadOrgIssuance(user, key) {
  const pages = EVENT_ROLE_PAGE_ACCESS[normalizeRole(user.role)] || [];
  if (
    pages.includes("university-officials") ||
    pages.includes("gad-coordinators") ||
    pages.includes("gfps")
  ) {
    return true;
  }
  const used = await OrgIssuance.exists({ "file.key": key });
  return !used && isUploader(user, key);
}
