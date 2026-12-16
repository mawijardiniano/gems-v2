"use client";

import React, { useState } from "react";
import axios from "axios";
import { appDateInput } from "@/data/lib/appTime";
import {
  fyLabel,
  formatDate,
  getArrayValue,
  getFieldValue,
} from "../../lib/projectView";
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_META,
  getProjectStatus,
} from "../lib/gadProjects";
import {
  DetailList,
  DetailRow,
  EditButton,
  ErrorNote,
  FieldLabel,
  SaveCancel,
  StatusPill,
  inputClass,
} from "./DetailFields";
import ChangeHistoryModal from "./ChangeHistoryModal";
import Modal from "@/components/ui/Modal";
import GpbEditProjectModal from "../../../gpb/[year]/components/GpbEditProjectModal";
import { useEditProject } from "../../../gpb/[year]/hooks/useProjectForms";
import { normalizeGpbProject } from "../../../gpb/[year]/lib/projectForm";
import { PLAN_FIELDS } from "@/data/lib/projectAccess";

const APPROVAL_MAX_LENGTH = 500;

const card = "rounded-xl bg-white border border-line-subtle p-4 space-y-3";

const SectionTitle = ({ children }) => (
  <h4 className="text-sm font-semibold text-fg">{children}</h4>
);

/* The plan fields as encoded in the GPB. A GAD Focal Person may correct them
   here with the GPB's own edit form, also after PCW has approved or
   disapproved the GPB; each change lands in the Change History, opened with
   the History button. */
function ProjectInformation({ project, canEditPlan, canSeeBudget, onPlanSaved }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const edit = useEditProject({
    year: project.year,
    projects: [],
    onSaved: (saved) => {
      if (!saved) return;
      /* Only the plan fields: the rest of the record (events, attendance)
         is hydrated by the list and is not in the save response. */
      onPlanSaved(
        Object.fromEntries(
          PLAN_FIELDS.filter((f) => saved[f] !== undefined).map((f) => [f, saved[f]]),
        ),
      );
    },
  });

  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-2">
        <SectionTitle>Project Information</SectionTitle>
        <div className="flex items-center gap-2">
          <EditButton onClick={() => setHistoryOpen(true)}>History</EditButton>
          {canEditPlan && (
            <EditButton onClick={() => edit.startEdit(normalizeGpbProject(project))}>
              Edit
            </EditButton>
          )}
        </div>
      </div>
      <ChangeHistoryModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        projectId={project._id}
        projectTitle={getArrayValue(project.gad_activity)[0] || ""}
        canSeeBudget={canSeeBudget}
      />
      {edit.editRow && (
        <GpbEditProjectModal
          cancelEdit={edit.cancelEdit}
          editDuplicateWarnings={edit.editDuplicateWarnings}
          editError={edit.editError}
          editLoading={edit.editLoading}
          editRow={edit.editRow}
          handleAddEditActivityRow={edit.handleAddEditActivityRow}
          handleEditActivityDescriptionChange={edit.handleEditActivityDescriptionChange}
          handleEditActivityTitleChange={edit.handleEditActivityTitleChange}
          handleEditRowChange={edit.handleEditRowChange}
          handleRemoveEditActivityRow={edit.handleRemoveEditActivityRow}
          saveEdit={edit.saveEdit}
          decidedStatus="decided"
        />
      )}
      <DetailRow
        label="Fiscal Year"
        value={project.year ? fyLabel(project.year) : "—"}
      />
      <DetailRow label="Project Type" value={getFieldValue(project.project_type)} />
      <DetailRow
        label="GAD Mandate (Gender Issue)"
        value={getFieldValue(project.gender_issue)}
      />
      <DetailList label="GAD Objective" items={getArrayValue(project.gad_objective)} />
      <DetailList
        label="GAD Activity"
        items={getArrayValue(project.gad_activity)}
        descriptions={getArrayValue(project.gad_activity_description)}
      />
      <DetailRow
        label="Responsible Office/Unit"
        value={getArrayValue(project.responsible_office).join(", ")}
      />
      <DetailList
        label="Performance Indicator / Target"
        items={getArrayValue(project.performance_indicator_target)}
      />
    </section>
  );
}

/* Start/end dates and status, editable by those who manage the project. */
function ScheduleSection({ project, canManage, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const statusMeta = PROJECT_STATUS_META[getProjectStatus(project)];

  const start = () => {
    setError("");
    /* The Manila day of a stored date — the browser's local day showed the
       previous day west of UTC+8, and saving unchanged moved it back a day. */
    setDraft({
      start_date: appDateInput(project.start_date),
      end_date: appDateInput(project.end_date),
      project_status: getProjectStatus(project),
    });
    setEditing(true);
  };

  const save = async () => {
    if (saving) return;
    const { start_date, end_date, project_status } = draft;
    // "YYYY-MM-DD" strings compare in date order.
    if (start_date && end_date && end_date < start_date) {
      setError("End date must be on or after the start date.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const changes = {
        start_date: start_date || null,
        end_date: end_date || null,
        project_status,
      };
      await axios.put(`/api/project/${project._id}`, changes, {
        withCredentials: true,
      });
      onSaved(changes);
      setEditing(false);
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          "Failed to save schedule and status. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  const set = (field) => (e) =>
    setDraft((d) => ({ ...d, [field]: e.target.value }));

  /* Closing the dialog discards the draft; start() rebuilds it next time. */
  const cancel = () => {
    setEditing(false);
    setError("");
  };

  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-2">
        <SectionTitle>Schedule &amp; Status</SectionTitle>
        {canManage && (
          <EditButton onClick={start}>
            {project.start_date || project.end_date ? "Update" : "Set Schedule"}
          </EditButton>
        )}
      </div>
      <Modal
        open={editing && !!draft}
        onClose={cancel}
        busy={saving}
        title="Schedule & Status"
        footer={<SaveCancel saving={saving} onSave={save} onCancel={cancel} />}
      >
        {draft && (
          <div className="space-y-3">
            {error && <ErrorNote>{error}</ErrorNote>}
            <label className="block">
              <FieldLabel className="mb-1">Start Date</FieldLabel>
              <input
                type="date"
                value={draft.start_date}
                onChange={set("start_date")}
                className={inputClass}
              />
            </label>
            <label className="block">
              <FieldLabel className="mb-1">End Date</FieldLabel>
              <input
                type="date"
                value={draft.end_date}
                onChange={set("end_date")}
                className={inputClass}
              />
            </label>
            <label className="block">
              <FieldLabel className="mb-1">Status</FieldLabel>
              <select
                value={draft.project_status}
                onChange={set("project_status")}
                className={inputClass}
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {PROJECT_STATUS_META[s].label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </Modal>
      <DetailRow label="Start Date" value={formatDate(project.start_date)} />
      <DetailRow label="End Date" value={formatDate(project.end_date)} />
      <div>
        <FieldLabel>Status</FieldLabel>
        <span className="mt-0.5 inline-block">
          <StatusPill meta={statusMeta} />
        </span>
      </div>
      {!canManage && (
        <p className="text-xs text-fg-muted italic">
          Only the project creator or a GAD Focal Person can set the schedule
          and status.
        </p>
      )}
    </section>
  );
}

/* Approved resolution number and other approval notes. Both optional and
   saved separately from the schedule. This was its own tab for two fields. */
function ApprovalCard({ project, canManage, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const resolution = getFieldValue(project.approved_resolution_no);
  const otherDetails = getFieldValue(project.other_details);

  const start = () => {
    setError("");
    setDraft({
      approved_resolution_no: String(resolution || ""),
      other_details: String(otherDetails || ""),
    });
    setEditing(true);
  };

  const save = async () => {
    if (saving) return;
    const approved_resolution_no = draft.approved_resolution_no.trim();
    const other_details = draft.other_details.trim();
    if (
      approved_resolution_no.length > APPROVAL_MAX_LENGTH ||
      other_details.length > APPROVAL_MAX_LENGTH
    ) {
      setError(
        `Approval details are too long (max ${APPROVAL_MAX_LENGTH} characters).`,
      );
      return;
    }
    setSaving(true);
    setError("");
    try {
      await axios.put(
        `/api/project/${project._id}`,
        { approved_resolution_no, other_details },
        { withCredentials: true },
      );
      onSaved({
        approved_resolution_no: { value: approved_resolution_no },
        other_details: { value: other_details },
      });
      setEditing(false);
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          "Failed to save approval details. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  const set = (field) => (e) =>
    setDraft((d) => ({ ...d, [field]: e.target.value }));

  /* Closing the dialog discards the draft; start() rebuilds it next time. */
  const cancel = () => {
    setEditing(false);
    setError("");
  };

  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-2">
        <SectionTitle>Approval</SectionTitle>
        {canManage && (
          <EditButton onClick={start}>
            {resolution || otherDetails ? "Update" : "Add Details"}
          </EditButton>
        )}
      </div>
      <Modal
        open={editing && !!draft}
        onClose={cancel}
        busy={saving}
        title="Approval"
        footer={<SaveCancel saving={saving} onSave={save} onCancel={cancel} />}
      >
        {draft && (
          <div className="space-y-3">
            {error && <ErrorNote>{error}</ErrorNote>}
            <label className="block">
              <FieldLabel className="mb-1">Approved Resolution #</FieldLabel>
              <input
                type="text"
                value={draft.approved_resolution_no}
                onChange={set("approved_resolution_no")}
                placeholder="e.g. SP Res. No. 2026-045"
                maxLength={APPROVAL_MAX_LENGTH}
                className={inputClass}
              />
            </label>
            <label className="block">
              <FieldLabel className="mb-1">Other approval notes</FieldLabel>
              <textarea
                value={draft.other_details}
                onChange={set("other_details")}
                rows={3}
                placeholder="Optional — any other approval details or information"
                maxLength={APPROVAL_MAX_LENGTH}
                className={`${inputClass} resize-none`}
              />
            </label>
          </div>
        )}
      </Modal>
      <DetailRow label="Approved Resolution #" value={resolution} />
      <DetailRow label="Other approval notes" value={otherDetails} />
      {!canManage && (
        <p className="text-xs text-fg-muted italic">
          Only the project creator or a GAD Focal Person can update the
          approval details.
        </p>
      )}
    </section>
  );
}

/* "Overview" tab: the plan on the left; schedule and approval, the two
   things a manager updates, stacked on the right. */
export default function OverviewTab({
  project,
  canManage,
  canEditPlan = false,
  canSeeBudget = false,
  onSaved,
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4 items-start animate-fade-in">
      <div className="space-y-4">
        <ProjectInformation
          project={project}
          canEditPlan={canEditPlan}
          canSeeBudget={canSeeBudget}
          onPlanSaved={onSaved}
        />
      </div>
      <div className="space-y-4">
        <ScheduleSection project={project} canManage={canManage} onSaved={onSaved} />
        <ApprovalCard project={project} canManage={canManage} onSaved={onSaved} />
      </div>
    </div>
  );
}
