"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { FaChevronLeft, FaChevronRight, FaEye } from "react-icons/fa";
import { formatPeso } from "@/data/lib/money";
import { canManageProject, isGpbManagerRole } from "@/data/lib/projectAccess";
import { BUDGET_VIEW, canViewProjectBudget } from "@/data/lib/budgetVisibility";
import { EVENT_CREATOR_ROLES } from "@/data/lib/eventAccess";
import DetailTabs, { tabButtonId, tabPanelId } from "../../components/DetailTabs";
import {
  fyLabel,
  formatDate,
  getArrayValue,
  getFieldValue,
} from "../../lib/projectView";
import {
  PROJECTS_PER_PAGE,
  PROJECT_STATUS_META,
  getMilestoneProgress,
  getProjectStatus,
  isOwnProject,
  pageWindow,
} from "../lib/gadProjects";
import { StatusPill } from "./DetailFields";
import OverviewTab from "./OverviewTab";
import ProjectSummary from "./ProjectSummary";
import MilestonesTab from "./MilestonesTab";
import EventsTab from "./EventsTab";
import BudgetTab from "./BudgetTab";
import AccomplishmentTab from "./AccomplishmentTab";

const HEADERS = [
  { label: "#", className: "text-center w-14" },
  { label: "GAD Activity" },
  { label: "College/Office" },
  { label: "GAD Mandate" },
  { label: "Start", className: "whitespace-nowrap" },
  { label: "End", className: "whitespace-nowrap" },
  { label: "Budget", className: "whitespace-nowrap", budget: true },
  { label: "Status" },
  { label: "Progress", className: "whitespace-nowrap" },
  { label: "Actions", className: "text-center w-24" },
];

function ProgressBar({ project }) {
  const progress = getMilestoneProgress(project);
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 shrink-0 rounded-full bg-emphasis overflow-hidden">
        <div
          className="h-full rounded-full bg-rose-500 transition-all duration-300"
          style={{ width: `${progress.percent}%` }}
        />
      </div>
      <span
        className="text-xs font-medium text-fg-4 whitespace-nowrap"
        title={
          progress.total > 0
            ? `${progress.done} of ${progress.total} milestones completed`
            : "No milestones recorded yet"
        }
      >
        {progress.total > 0
          ? `${progress.done}/${progress.total} · ${progress.percent}%`
          : "0%"}
      </span>
    </div>
  );
}

/* This project's Events & Attendance tab, where an event's own page returns. */
const eventsTabPath = (projectId, pathname) =>
  `${pathname}?focus=${projectId}&tab=events`;

/* The opened project: its summary, tabs and the active tab's content. */
function ProjectPanel({ project, access, list, viewer, actions }) {
  /* Numbered in working order (1 Overview … Accomplishment last) instead of
     item counts; the summary chips above already give the counts. */
  const tabs = [
    { key: "overview", label: "Overview" },
    { key: "milestones", label: "Milestones" },
    { key: "events", label: "Events & Attendance", shortLabel: "Events" },
    /* Only for viewers whose budget scope covers this project. */
    ...(access.canSeeBudget ? [{ key: "budget", label: "Budget" }] : []),
    { key: "accomplishment", label: "Accomplishment", shortLabel: "Report" },
  ].map((tab, i) => ({ ...tab, step: i + 1 }));
  /* A tab this viewer does not have (e.g. ?tab=budget without budget access)
     falls back to Overview rather than showing an empty panel. */
  const activeTab = tabs.some((t) => t.key === list.detailTab)
    ? list.detailTab
    : "overview";
  /* Unique per project row, so tab and panel ids never collide. */
  const idPrefix = `gad-${project._id}`;
  const pathname = usePathname();
  const onSaved = (changes) => actions.patchProject(project._id, changes);

  return (
    <div className="p-4 sm:p-5 animate-fade-in space-y-4">
      <ProjectSummary
        project={project}
        canSeeBudget={access.canSeeBudget}
        onOpenTab={list.setDetailTab}
        onClose={list.closeProject}
      />

      <DetailTabs
        tabs={tabs}
        active={activeTab}
        onChange={list.setDetailTab}
        idPrefix={idPrefix}
        variant="quiet"
      />

      <div
        role="tabpanel"
        id={tabPanelId(idPrefix, activeTab)}
        aria-labelledby={tabButtonId(idPrefix, activeTab)}
      >
        {activeTab === "overview" && (
          <OverviewTab
            project={project}
            canManage={access.canManage}
            canEditPlan={access.canEditPlan}
            canSeeBudget={access.canSeeBudget}
            onSaved={onSaved}
          />
        )}
        {activeTab === "milestones" && (
          <MilestonesTab
            project={project}
            canManage={access.canManage}
            userId={viewer.userId}
            onMilestonesSaved={(milestones, activities) =>
              onSaved({
                milestones,
                ...(Array.isArray(activities) ? { gantt_activities: activities } : {}),
              })
            }
          />
        )}
        {activeTab === "events" && (
          <EventsTab
            project={project}
            returnPath={eventsTabPath(project._id, pathname)}
            canCreateEvent={access.canCreateEvent}
            /* The new event is listed at once, without reloading every
               project. */
            onEventCreated={(event) =>
              onSaved({
                events: [
                  ...(Array.isArray(project.events) ? project.events : []),
                  event,
                ],
              })
            }
          />
        )}
        {activeTab === "budget" && (
          <BudgetTab
            project={project}
            canManage={access.canManage}
            onEditExpenditure={() => actions.editActuals(project, "expenditure")}
          />
        )}
        {activeTab === "accomplishment" && (
          <AccomplishmentTab
            project={project}
            canManage={access.canManage}
            canSeeBudget={access.canSeeBudget}
            onEditAccomplishment={() => actions.editActuals(project, "accomplishment")}
          />
        )}
      </div>
    </div>
  );
}

function ProjectRow({ project, displayIndex, showBudget, list, viewer, budgetView, actions }) {
  const activities = getArrayValue(project.gad_activity);
  /* Index-paired with the titles; shorter on legacy projects. */
  const descriptions = getArrayValue(project.gad_activity_description);
  const office = getArrayValue(project.responsible_office).join(", ");
  const statusMeta = PROJECT_STATUS_META[getProjectStatus(project)];
  const budget = Number(getFieldValue(project.gad_budget) || 0);
  const isExpanded = list.expandedId === project._id;

  /* The same rule the API enforces: the creator, a GAD Focal Person or an
     Admin. The creator also keeps sight of their own project's budget even
     when it falls outside their budget scope. */
  const access = {
    canManage:
      Boolean(viewer.userId) &&
      canManageProject({ _id: viewer.userId, role: viewer.role }, project),
    canSeeBudget:
      canViewProjectBudget(budgetView, project, viewer.assignedCollege) ||
      isOwnProject(project, viewer.userId),
    /* Plan fields (GPB columns): a GAD Focal Person only, since Project
       Monitoring lists GPBs PCW has already approved or disapproved. */
    canEditPlan: isGpbManagerRole(viewer.role),
    /* The events API links an event only to the creator's own project, and
       only event-creator roles may create one. */
    canCreateEvent:
      isOwnProject(project, viewer.userId) &&
      EVENT_CREATOR_ROLES.includes(viewer.role),
  };

  const cell = "px-3 py-4 align-top text-xs text-fg-2";

  return (
    <>
      <tr
        id={`gad-project-${project._id}`}
        onClick={() => list.toggleExpand(project._id)}
        className={`transition-colors ${
          isExpanded ? "bg-secondary-50/40" : "hover:bg-subtle cursor-pointer"
        }`}
      >
        <td className="px-3 py-4 text-center text-xs font-medium text-fg-2 align-top">
          <div>{displayIndex}</div>
          {project.reference_number && (
            <div
              className="mt-1 font-mono text-2xs font-normal text-fg-muted whitespace-nowrap"
              title="Project reference number"
            >
              {project.reference_number}
            </div>
          )}
        </td>
        <td className={cell}>
          {activities.length > 0 ? (
            <ol className="list-decimal list-inside space-y-0.5">
              {activities.map((a, i) => (
                <li key={i}>
                  {a}
                  {descriptions[i] ? (
                    <span className="mt-0.5 block">{descriptions[i]}</span>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            "—"
          )}
        </td>
        <td className={cell}>{office || "—"}</td>
        <td className={cell}>{getFieldValue(project.gender_issue) || "—"}</td>
        <td className={`${cell} whitespace-nowrap`}>
          {formatDate(project.start_date) || "—"}
        </td>
        <td className={`${cell} whitespace-nowrap`}>
          {formatDate(project.end_date) || "—"}
        </td>
        {showBudget && (
          <td className={`${cell} font-medium whitespace-nowrap`}>
            {access.canSeeBudget && budget > 0 ? formatPeso(budget) : "—"}
          </td>
        )}
        <td className="px-3 py-4 align-top text-xs">
          <StatusPill meta={statusMeta} className="text-xs" />
        </td>
        <td className="px-3 py-4 align-top text-xs">
          <ProgressBar project={project} />
        </td>
        <td className="px-3 py-4 text-center align-top">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              list.toggleExpand(project._id);
            }}
            title={isExpanded ? "Hide details" : "View details"}
            aria-expanded={isExpanded}
            className={`touch-target inline-flex items-center justify-center h-8 w-8 rounded-lg border transition ${
              isExpanded
                ? "bg-secondary-600 border-secondary-600 text-white hover:bg-secondary-700"
                : "bg-white border-line text-fg-muted hover:bg-secondary-50 hover:text-secondary-700 hover:border-secondary-200"
            }`}
          >
            <FaEye className="h-3.5 w-3.5" />
          </button>
        </td>
      </tr>

      {isExpanded && (
        <tr>
          <td colSpan={showBudget ? 10 : 9} className="p-0 bg-subtle/60">
            <ProjectPanel
              project={project}
              access={access}
              list={list}
              viewer={viewer}
              actions={actions}
            />
          </td>
        </tr>
      )}
    </>
  );
}

function Pagination({ list }) {
  const { currentPage, totalPages, filteredProjects, expandedId, filters } = list;
  const count = filteredProjects.length;
  const plural = count !== 1 ? "s" : "";
  const yearNote = filters.yearFilter ? ` for ${fyLabel(filters.yearFilter)}` : "";
  const pageStart = count === 0 ? 0 : (currentPage - 1) * PROJECTS_PER_PAGE + 1;
  const pageEnd = Math.min(currentPage * PROJECTS_PER_PAGE, count);
  const navButton =
    "touch-target p-1.5 rounded-lg border border-line bg-white text-fg-4 hover:bg-subtle transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <div className="px-4 py-3 border-t border-line-subtle bg-subtle/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <p className="text-xs text-fg-muted">
        {expandedId ? (
          <>
            Viewing <span className="font-medium text-fg-3">1</span> of {count}{" "}
            project{plural}
            {yearNote} — close the details to show the rest
          </>
        ) : (
          <>
            Showing{" "}
            <span className="font-medium text-fg-3">
              {pageStart}–{pageEnd}
            </span>{" "}
            of {count} project{plural}
            {yearNote} — click a row to view its details
          </>
        )}
      </p>

      {!expandedId && totalPages > 1 && (
        <div className="flex items-center gap-1 pointer-coarse:gap-3 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => list.goToPage(currentPage - 1)}
            disabled={currentPage <= 1}
            aria-label="Previous page"
            className={navButton}
          >
            <FaChevronLeft className="text-xs" />
          </button>
          {pageWindow(currentPage, totalPages).map((p, i) =>
            p === null ? (
              <span key={`gap-${i}`} className="px-1 text-xs text-fg-muted">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => list.goToPage(p)}
                aria-current={p === currentPage ? "page" : undefined}
                className={`w-7 h-7 rounded-lg text-xs font-medium transition-colors ${
                  p === currentPage
                    ? "bg-secondary-600 text-white"
                    : "border border-line bg-white text-fg-4 hover:bg-subtle"
                }`}
              >
                {p}
              </button>
            ),
          )}
          <button
            type="button"
            onClick={() => list.goToPage(currentPage + 1)}
            disabled={currentPage >= totalPages}
            aria-label="Next page"
            className={navButton}
          >
            <FaChevronRight className="text-xs" />
          </button>
        </div>
      )}
    </div>
  );
}

/* The GAD projects table: one row per project, the opened project's
   panel underneath its row, and pagination. */
export default function GadProjectsTable({ list, viewer, budgetView, actions }) {
  const showBudget = budgetView !== BUDGET_VIEW.NONE;
  const indexOf = new Map(
    list.filteredProjects.map((p, i) => [String(p._id), i + 1]),
  );

  return (
    <div
      id="gad-projects-table"
      className="rounded-2xl bg-white border border-line-subtle shadow-sm overflow-hidden"
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-subtle text-fg-4">
              {HEADERS.filter((h) => showBudget || !h.budget).map((h) => (
                <th
                  key={h.label}
                  className={`px-3 py-3 text-xs font-semibold uppercase tracking-wider ${
                    h.className?.includes("text-center") ? "" : "text-left"
                  } ${h.className || ""}`}
                >
                  {h.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line-subtle">
            {list.visibleProjects.map((project, idx) => (
              <ProjectRow
                key={project._id || idx}
                project={project}
                displayIndex={indexOf.get(String(project._id)) || idx + 1}
                showBudget={showBudget}
                list={list}
                viewer={viewer}
                budgetView={budgetView}
                actions={actions}
              />
            ))}
          </tbody>
        </table>
      </div>
      <Pagination list={list} />
    </div>
  );
}
