"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import CreateEventForm from "./CreateEventForm";

/* "Add event or activity": the full Create Event form in a dialog, used by
   Event Management (/events-list) and a GAD project's Events & Attendance
   tab. With `project` the form is locked to that project; without it the
   creator picks project-based or independent, as on the /create page.
   `onCreated(event)` receives the saved event so the caller can list it. */
export default function AddEventModal({ project = null, onClose, onCreated }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="lg"
      title="Add event or activity"
      description={
        project
          ? "Link an activity to one of this project's milestones."
          : "Link an activity to a project milestone, or record an independent office activity."
      }
    >
      {/* The form is long, so it scrolls inside the dialog; its Cancel/Save
          row stays pinned to the bottom of this area. */}
      <div className="-mx-6 -my-5 max-h-[70vh] overflow-y-auto px-6 pt-5">
        <CreateEventForm
          presetProject={project}
          variant="compact"
          idPrefix={project ? `add-event-${project._id}` : "add-event"}
          submitLabel="Save activity"
          onBusyChange={setBusy}
          onCancel={onClose}
          onCreated={(event) => onCreated?.(event)}
        />
      </div>
    </Modal>
  );
}
