"use client";

import React, { useState } from "react";
import Link from "next/link";
import { FaCalendarAlt, FaClipboardCheck, FaEye, FaPlus } from "react-icons/fa";
import { participantCount } from "@/data/lib/eventParticipants";
import ParticipantBreakdown from "../../components/ParticipantBreakdown";
import { formatDate, getEventStart, getSortedEvents } from "../../lib/projectView";
import { eventStatusMeta } from "../lib/gadProjects";
import { StatusPill } from "./DetailFields";
import EventAttendanceModal from "./EventAttendanceModal";
import AddEventModal from "../../../components/AddEventModal";

/* Opens the "Add event or activity" modal (the Create Event form, locked to
   this project) instead of leaving for the /create page. */
const CreateEventButton = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-secondary-700 hover:bg-subtle transition-colors"
  >
    <FaPlus className="h-3 w-3" aria-hidden="true" />
    Create Event
  </button>
);

/* Linked events with their status, office and attendance, plus an Attendance
   button per event (QR form or blank sheet). The attendance per row is the
   only per-event count; the old "Participants per Event" table repeated it. */
const rowAction =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-fg-3 hover:bg-subtle transition-colors";

/* The event's own page; its Back button returns to this tab when a return
   path is given. */
const eventHref = (id, returnPath) =>
  `/events-list/${id}${returnPath ? `?return=${encodeURIComponent(returnPath)}` : ""}`;

function LinkedEvents({ project, canCreateEvent, onEventCreated, returnPath }) {
  const events = getSortedEvents(project);
  const [attendanceEvent, setAttendanceEvent] = useState(null);
  const [adding, setAdding] = useState(false);
  const openAdd = () => setAdding(true);
  const head = "text-left py-2 px-2 font-semibold";
  return (
    <section className="rounded-xl bg-white border border-line-subtle p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-fg flex items-center gap-2">
          <FaCalendarAlt className="h-3.5 w-3.5 text-fg-muted" aria-hidden="true" />
          Linked Events
        </h4>
        {canCreateEvent && events.length > 0 && (
          <CreateEventButton onClick={openAdd} />
        )}
      </div>
      {events.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-line px-4 py-5">
          <p className="text-sm text-fg-muted">
            No linked events yet.
            {canCreateEvent
              ? " Create the first one; attendance is counted from it."
              : " Events linked to this project appear here."}
          </p>
          {canCreateEvent && <CreateEventButton onClick={openAdd} />}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-2xs uppercase tracking-wider text-fg-muted border-b border-line-subtle">
                <th className={head}>Activity</th>
                <th className={`${head} whitespace-nowrap`}>Date</th>
                <th className={head}>Status</th>
                <th className={head}>Office</th>
                <th className={head}>Participation</th>
                <th className="py-2 px-2 w-px" aria-label="Actions" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line-faint">
              {events.map((ev, i) => {
                const offices = Array.isArray(ev?.organizing_office_unit)
                  ? ev.organizing_office_unit.filter(Boolean).join(", ")
                  : "";
                const count = participantCount(ev);
                return (
                  <tr key={ev?._id || i} className="align-top">
                    <td className="py-2.5 px-2">
                      <span className="block font-medium text-fg-2 line-clamp-2">
                        {ev?.title || "Untitled event"}
                      </span>
                      {ev?.type_of_activity && (
                        <span className="block text-fg-muted mt-0.5">
                          {ev.type_of_activity}
                        </span>
                      )}
                      {ev?.milestone && (
                        <span className="block text-fg-muted mt-0.5 line-clamp-1">
                          Milestone: {ev.milestone}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap text-fg-2">
                      {formatDate(getEventStart(ev)) || "—"}
                    </td>
                    <td className="py-2.5 px-2">
                      <StatusPill meta={eventStatusMeta(ev)} />
                    </td>
                    <td className="py-2.5 px-2 text-fg-2">{offices || "—"}</td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      {count > 0 ? (
                        <span className="text-fg-2">{count} attended</span>
                      ) : (
                        <span className="text-fg-muted italic">Not yet reported</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="flex justify-end gap-1.5">
                        {ev?._id && (
                          <Link
                            href={eventHref(ev._id, returnPath)}
                            aria-label={`View ${ev?.title || "event"}`}
                            className={rowAction}
                          >
                            <FaEye className="h-3 w-3" aria-hidden="true" />
                            View
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => setAttendanceEvent(ev)}
                          className={rowAction}
                        >
                          <FaClipboardCheck className="h-3 w-3" aria-hidden="true" />
                          Attendance
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {attendanceEvent && (
        <EventAttendanceModal
          event={attendanceEvent}
          onClose={() => setAttendanceEvent(null)}
        />
      )}
      {adding && (
        <AddEventModal
          project={project}
          onClose={() => setAdding(false)}
          onCreated={(event) => {
            setAdding(false);
            if (event) onEventCreated?.(event);
          }}
        />
      )}
    </section>
  );
}

/* "Events & Attendance" tab: the events, then who came — by sex or sector —
   with the one Target vs Actual bar. Budget moved to its own tab. */
export default function EventsTab({
  project,
  canCreateEvent = false,
  onEventCreated,
  returnPath = "",
}) {
  return (
    <div className="space-y-4 animate-fade-in">
      <LinkedEvents
        project={project}
        canCreateEvent={canCreateEvent}
        onEventCreated={onEventCreated}
        returnPath={returnPath}
      />
      <ParticipantBreakdown project={project} />
    </div>
  );
}
