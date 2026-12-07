"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FaCalendarAlt, FaArrowLeft } from "react-icons/fa";
import { safeReturnPath } from "@/data/lib/returnPath";
import CreateEventForm from "../components/CreateEventForm";

/* The form itself (fields, poster, validation, saving) lives in
   CreateEventForm, shared with the GAD project "Add event or activity"
   modal. This page adds the header and where to go afterwards. */
export default function CreateEventsContent() {
  const router = useRouter();

  /* Opened from a project's Events / Actuals tab: ?project= narrows the GAD
     activity list to that project and ?return= is where saving or cancelling
     goes. Read from the URL once, client-side only. */
  const [presetProjectId, setPresetProjectId] = useState("");
  const [returnTo, setReturnTo] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setPresetProjectId(params.get("project") || "");
    /* Same-site paths only, so the link cannot send the user elsewhere. */
    setReturnTo(safeReturnPath(params.get("return")));
  }, []);

  const exitPath = (userRole) =>
    returnTo || (userRole === "dean" ? "/dean/projects" : "/events-list");

  return (
    <div className="max-w-5xl mx-auto">
      <button
        type="button"
        onClick={() => router.back()}
        className="inline-flex items-center gap-2 text-sm font-medium text-fg-muted hover:text-secondary-600 mb-4 transition-colors"
      >
        <FaArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back
      </button>

      <div className="flex items-start gap-4 mb-8">
        <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-secondary-500 to-secondary-600 flex items-center justify-center shadow-lg shadow-secondary-500/20 shrink-0">
          <FaCalendarAlt className="h-6 w-6 text-white" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-fg">Create Event</h1>
          <p className="text-fg-muted text-sm mt-0.5">
            Fill out the details below to schedule a new event.
          </p>
        </div>
      </div>

      <CreateEventForm
        presetProjectId={presetProjectId}
        /* The success message shows for a moment before leaving. */
        onCreated={(_event, { userRole }) =>
          setTimeout(() => router.push(exitPath(userRole)), 1200)
        }
        onCancel={({ userRole }) => router.push(exitPath(userRole))}
      />
    </div>
  );
}
