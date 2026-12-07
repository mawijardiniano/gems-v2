"use client";

import axios from "axios";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  FaImage,
  FaExclamationCircle,
  FaCheckCircle,
  FaUpload,
} from "react-icons/fa";
import { defaultOrganizingUnit } from "@/data/lib/colleges";
import { appDateInput, appDayRange } from "@/data/lib/appTime";
import {
  deleteUploadedFile,
  uploadFile,
  validateFiles,
} from "@/data/lib/uploadClient";
import { MAX_UPLOAD_FILE_BYTES } from "@/data/lib/uploadRules";
import EventFormFields from "./EventFormFields";
import Button from "@/components/ui/Button";

const POSTER_FOLDER = "events/posters";

const labelClass =
  "block text-sm font-medium text-fg-3 mb-2 gap-2 flex items-center";

export function AlertBanner({ type = "error", message }) {
  const isError = type === "error";
  return (
    <div
      className={`mb-6 flex items-start gap-3 rounded-xl border px-4 py-3 ${
        isError
          ? "border-danger-border bg-danger-subtle text-danger"
          : "border-success-border bg-success-subtle text-success"
      }`}
      role={isError ? "alert" : "status"}
    >
      {isError ? (
        <FaExclamationCircle className="h-5 w-5 shrink-0 mt-0.5" />
      ) : (
        <FaCheckCircle className="h-5 w-5 shrink-0 mt-0.5" />
      )}
      <p className="text-sm font-medium">{message}</p>
    </div>
  );
}

/* Create keeps the chosen poster in the browser and uploads it on submit, so
   a form abandoned halfway leaves no orphan file in storage. */
function PosterPicker({ posterFile, posterPreview, onSelect, idPrefix }) {
  const inputRef = useRef(null);
  const inputId = `${idPrefix}-poster`;
  return (
    <div>
      <label className={labelClass} htmlFor={inputId}>
        <FaImage
          className="inline h-4 w-4 mr-1.5 text-fg-muted -mt-0.5"
          aria-hidden="true"
        />
        Event Poster
      </label>
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.gif,.webp"
        onChange={onSelect}
        className="hidden"
      />
      <div
        role="button"
        tabIndex={0}
        aria-label={posterPreview ? "Change event poster" : "Choose an event poster"}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`flex items-center gap-4 rounded-xl border-2 border-dashed p-4 cursor-pointer transition ${
          posterPreview
            ? "border-secondary-200 bg-secondary-50/40"
            : "border-line hover:border-secondary-300 hover:bg-secondary-50/30"
        }`}
      >
        {posterPreview ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={posterPreview}
              alt="Poster preview"
              className="h-20 w-20 rounded-lg object-cover border border-line"
            />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-fg-2 truncate">
                {posterFile?.name}
              </p>
              <p className="text-xs text-fg-muted mt-0.5">
                Click to change the poster
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="h-14 w-14 rounded-xl bg-subtle border border-line-subtle flex items-center justify-center shrink-0">
              <FaUpload className="h-5 w-5 text-fg-faint" aria-hidden="true" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-fg-3">
                Upload an event poster
              </p>
              <p className="text-xs text-fg-muted mt-0.5">
                Click to browse · JPG, PNG, GIF or WEBP
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* The Create Event form, shared by the /create page and the GAD project
   "Add event or activity" modal.

   - `presetProject`: a project object already on screen (the modal). The
     form is locked to it and the creator's project list is not fetched.
   - `presetProjectId`: the /create page's ?project=; matched against the
     creator's own projects once they load.
   - `onCreated(event, { userRole })`: called after a successful save; the
     caller decides where to go next. While it runs the button stays busy,
     so a second click cannot create a duplicate.
   - `onCancel()`, `onBusyChange(busy)`: for the parent's buttons/dialog.
   - `variant`: "sections" (page cards) or "compact" (inside a modal). */
export default function CreateEventForm({
  presetProject = null,
  presetProjectId = "",
  onCreated,
  onCancel,
  onBusyChange,
  variant = "sections",
  idPrefix = "event",
  submitLabel = "Create Event",
}) {
  const [userId, setUserId] = useState(null);
  const [userRole, setUserRole] = useState(null);
  /* College the signed-in GAD coordinator is assigned to (see manage-role),
     used to prefill the organising office of the events they create. */
  const [userCollege, setUserCollege] = useState("");
  const [formData, setFormData] = useState({
    event_source: "project",
    title: "",
    description: "",
    date: "",
    venue: "",
    type_of_activity: "GAD",
    organizing_office_unit: [],
    co_organizing_office_unit: [],
    project: "",
    gad_activity: "",
    milestone: "",
  });
  const [projects, setProjects] = useState([]);

  /* Only one of the creator's own projects can be preset; anything else
     leaves the full list. */
  const lockedProject =
    presetProject ||
    (presetProjectId
      ? projects.find((p) => String(p._id) === String(presetProjectId))
      : null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [posterFile, setPosterFile] = useState(null);
  const [posterPreview, setPosterPreview] = useState(null);
  const [uploading, setUploading] = useState(false);

  const busy = loading || uploading;
  useEffect(() => {
    onBusyChange?.(busy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  /* Today's Manila date, the earliest an event may be scheduled. */
  const todayLocal = useMemo(() => appDateInput(new Date()), []);

  /* The profile is loaded once; the creator's projects follow once the user
     id is known. This used to be one effect keyed on the userId it also set,
     so both requests ran twice and the first project filter ran with no id. */
  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const res = await axios.get("/api/profile/my-profile");
        setUserId(res.data?.user?._id || null);
        setUserRole(res.data?.user?.role?.toLowerCase() || null);
        setUserCollege(res.data?.user?.assignedCollege || "");
      } catch (err) {
        console.error("Error loading profile", err);
      }
    };
    fetchProfile();
  }, []);

  useEffect(() => {
    if (!userId || presetProject) return;
    const fetchProjects = async () => {
      try {
        const res = await axios.get("/api/project");
        const allProjects = res.data?.data || [];
        setProjects(
          allProjects.filter(
            (p) => p.createdBy?.toString() === userId.toString(),
          ),
        );
      } catch (err) {
        setProjects([]);
      }
    };
    fetchProjects();
  }, [userId, presetProject]);

  /* The modal's project is known up front, so the activity list is scoped
     to it from the first render. */
  useEffect(() => {
    if (!presetProject?._id) return;
    setFormData((prev) =>
      prev.project ? prev : { ...prev, project: String(presetProject._id) },
    );
  }, [presetProject?._id]);

  const uploadPoster = async () => {
    if (!posterFile) return null;
    setUploading(true);
    try {
      const { url, key } = await uploadFile(posterFile, POSTER_FOLDER);
      return { url, key };
    } finally {
      setUploading(false);
    }
  };

  /* Checked when picked, against the server's poster rule: a HEIC or SVG
     used to be refused only at submit. */
  const handlePosterSelect = (e) => {
    const file = e.target.files[0];
    const problem = file
      ? validateFiles([file], {
          folder: POSTER_FOLDER,
          maxBytes: MAX_UPLOAD_FILE_BYTES,
          label: "The poster",
        })
      : null;
    if (problem) {
      e.target.value = "";
      setError(problem);
      return;
    }
    setError("");
    setPosterFile(file);
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setPosterPreview(reader.result);
      reader.readAsDataURL(file);
    } else {
      setPosterPreview(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    const fail = (message) => {
      setError(message);
      setLoading(false);
    };

    if (!formData.title.trim()) return fail("Event title is required");

    if (formData.event_source === "project") {
      if (
        formData.type_of_activity !== "GAD" ||
        !formData.project ||
        !formData.gad_activity
      ) {
        return fail(
          "Project-based events require a GAD Activity — select a project and its GAD activity.",
        );
      }
    } else {
      if (!formData.type_of_activity) return fail("Select a type of activity.");
      if (formData.type_of_activity === "GAD") {
        return fail(
          "GAD events must be project-based. Select Project-based (GPB) or choose another activity type.",
        );
      }
      if (formData.project || formData.gad_activity) {
        return fail("Independent events cannot be linked to a project.");
      }
    }

    if (!formData.date) return fail("Event date is required");

    /* Events are scheduled by date only: the day runs from Manila midnight to
       23:59 (data/lib/appTime.js), so the stored instant keeps the calendar day
       the user picked even from a browser set to another time zone. */
    const dayRange = appDayRange(formData.date);
    if (!dayRange) return fail("Invalid event date");

    const isProjectBased = formData.event_source === "project";

    /* Uploaded on submit; deleted again if the event is not created, so a
       failed attempt (or each retry) no longer leaves an orphan poster. */
    let posterUrl = null;
    try {
      posterUrl = posterFile ? await uploadPoster() : null;

      const payload = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        start_date: dayRange.start_date,
        end_date: dayRange.end_date,
        venue: formData.venue.trim(),
        type_of_activity: formData.type_of_activity,
        organizing_office_unit: formData.organizing_office_unit,
        co_organizing_office_unit: formData.co_organizing_office_unit,
        ...(isProjectBased && formData.project
          ? { project: formData.project }
          : {}),
        ...(isProjectBased && formData.gad_activity
          ? { gad_activity: formData.gad_activity }
          : {}),
        ...(isProjectBased && formData.milestone
          ? { milestone: formData.milestone }
          : {}),
        ...(userId ? { created_by: userId } : {}),
        ...(posterUrl ? { event_poster: posterUrl } : {}),
      };

      const res = await axios.post("/api/events", payload);
      setSuccess("Event created successfully");
      /* `loading` stays true after a successful save: clearing it re-enabled
         the button while the caller moves on, and a second click created a
         duplicate event with its own reference number. */
      onCreated?.(res.data?.event || null, { userRole });
    } catch (err) {
      if (posterUrl?.key) deleteUploadedFile(posterUrl.key);
      fail(
        err.response?.data?.message ||
          err.response?.data?.error ||
          err.message ||
          "Error creating event. Please try again.",
      );
    }
  };

  return (
    <>
      {error && <AlertBanner type="error" message={error} />}
      {success && <AlertBanner type="success" message={success} />}

      <form onSubmit={handleSubmit} className="space-y-6">
        <EventFormFields
          values={formData}
          setValues={setFormData}
          projects={lockedProject ? [lockedProject] : projects}
          lockToProject={Boolean(lockedProject)}
          minDate={todayLocal}
          variant={variant}
          idPrefix={idPrefix}
          activityPrefill={{
            unit: defaultOrganizingUnit(userRole, userCollege),
          }}
          onError={setError}
          posterField={
            <PosterPicker
              posterFile={posterFile}
              posterPreview={posterPreview}
              onSelect={handlePosterSelect}
              idPrefix={idPrefix}
            />
          }
        />

        <div
          className={`flex items-center justify-end gap-3 pt-2 ${
            variant === "compact"
              ? "sticky bottom-0 -mx-1 border-t border-line-subtle bg-white px-1 py-3"
              : "pb-8"
          }`}
        >
          <Button
            variant="secondary"
            type="button"
            onClick={() => onCancel?.({ userRole })}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={busy}>
            {busy ? "Saving..." : submitLabel}
          </Button>
        </div>
      </form>
    </>
  );
}
