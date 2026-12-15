import Event from "@/models/event";
import Project from "@/models/projects";
import AcademicProject from "@/models/academicProject";
import ResearchExtensionProject from "@/models/researchExtensionProject";
import AccomplishmentReport from "@/models/accomplishment_report";
import EventGuest from "@/models/eventGuest";
import { deleteFileFromBucket } from "@/data/lib/delete";
import { collectReportFileKeys } from "@/data/lib/eventFileKeys";

/**
 * Deletes an event together with everything attached to it:
 *   - poster, handwritten attendance sheets and accomplishment-report files
 *     in the storage bucket
 *   - the accomplishment report document
 *   - the `events` reference held by any project
 *
 * Shared by the event delete route and the project delete cascade so the
 * cleanup logic can never drift apart between the two callers.
 *
 * @param {object|string} eventOrId Event document or event id
 * @returns {Promise<{deleted: boolean, title?: string, keys: string[]}>}
 */
export async function deleteEventCascade(eventOrId) {
  const id = String(eventOrId?._id || eventOrId || "");
  if (!id) return { deleted: false, keys: [] };

  const event = eventOrId?._id ? eventOrId : await Event.findById(id);
  if (!event) return { deleted: false, keys: [] };

  const keys = [];
  if (event.event_poster?.key) keys.push(event.event_poster.key);
  for (const sheet of event.attendance_hardcopies || []) {
    if (sheet?.key) keys.push(sheet.key);
  }

  const reports = await AccomplishmentReport.find({ event_id: id });
  for (const report of reports) keys.push(...collectReportFileKeys(report));

  /* A missing/broken object must not stop the record cleanup. */
  for (const key of keys) {
    try {
      await deleteFileFromBucket(key);
    } catch (err) {
      console.error(`Failed to delete file ${key}:`, err);
    }
  }

  await AccomplishmentReport.deleteMany({ event_id: id });
  /* Walk-in check-ins carry contact numbers and ages; without this they
     outlived the event, linked to nothing. */
  await EventGuest.deleteMany({ event_id: event._id });
  /* Academic and R&E projects link events too; they kept dead references. */
  const unlink = [{ events: event._id }, { $pull: { events: event._id } }];
  await Promise.all([
    Project.updateMany(...unlink),
    AcademicProject.updateMany(...unlink),
    ResearchExtensionProject.updateMany(...unlink),
  ]);
  await Event.deleteOne({ _id: event._id });

  return { deleted: true, title: event.title, keys };
}
