"use client";

import { APP_TIME_ZONE } from "@/data/lib/appTime";
import { useState } from "react";
import {
  FiDownload,
  FiPrinter,
  FiSearch,
  FiChevronLeft,
  FiChevronRight,
  FiUsers,
  FiCheck,
  FiX,
  FiClock,
  FiLoader,
  FiUserPlus,
} from "react-icons/fi";
import { FaUserCheck } from "react-icons/fa";
import ManualEncodeModal from "./ManualEncodeModal";
import AttendanceHardcopyCard from "./AttendanceHardcopyCard";
import ProfileMatchModal from "./ProfileMatchModal";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/useConfirm";

const STATUS_META = {
  pending: {
    label: "Pending",
    pill: "bg-secondary-50 text-secondary-700 ring-secondary-600/20",
    icon: FiClock,
  },
  approved: {
    label: "Approved",
    pill: "bg-success-subtle text-success ring-emerald-600/20",
    icon: FiCheck,
  },
  rejected: {
    label: "Not approved",
    pill: "bg-danger-subtle text-danger ring-danger-border",
    icon: FiX,
  },
};

/* Rows created before manual validation have no status — treat as approved. */
const statusOf = (g) => g?.validation_status || "approved";

/* Rows that exist only because somebody with an account scanned the QR: they
   live in the event's own check-in list, not in EventGuest. Their id carries a
   `checkin:` prefix and they have no guest record to validate, so the
   approve/reject actions are hidden for them. */
const isGuestRecord = (g) => !String(g?._id || "").startsWith("checkin:");

/* Pending typed Student/Employee check-ins carry profile_match from the API:
   how well they match a GEMS record. Clicking opens the review dialog. */
const MATCH_META = {
  strong: {
    label: "Matches GEMS record",
    className: "bg-success-subtle text-success ring-emerald-600/20",
  },
  weak: {
    label: "Possible match",
    className: "bg-secondary-50 text-secondary-700 ring-secondary-600/20",
  },
  conflict: {
    label: "ID belongs to someone else",
    className: "bg-danger-subtle text-danger ring-danger-border",
  },
  none: {
    label: "No GEMS record",
    className: "bg-danger-subtle text-danger ring-danger-border",
  },
};

function MatchBadge({ match, onClick }) {
  const meta = MATCH_META[match?.level] || MATCH_META.none;
  const count = match?.candidates?.length || 0;
  /* An ID owned by somebody else outranks the duplicate hint. */
  const duplicate =
    match?.level !== "conflict" &&
    match?.candidates?.some((c) => c.already_on_sheet);
  return (
    <button
      type="button"
      onClick={onClick}
      title="Compare with GEMS records"
      className={`mt-1 flex w-fit items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset hover:opacity-80 ${meta.className}`}
    >
      {duplicate ? "Possible duplicate" : meta.label}
      {match?.level === "weak" && count > 1 ? ` (${count})` : ""}
    </button>
  );
}

export default function AttendanceTab(props) {
  const list = Array.isArray(props.guests) ? props.guests : [];
  const guestsLoading = props.guestsLoading;
  const guestSearch = props.guestSearch || "";
  const setGuestSearch = props.setGuestSearch;
  const guestTypeFilter = props.guestTypeFilter || "all";
  const setGuestTypeFilter = props.setGuestTypeFilter;
  const guestSexFilter = props.guestSexFilter || "all";
  const setGuestSexFilter = props.setGuestSexFilter;
  const validationFilter = props.validationFilter || "all";
  const setValidationFilter = props.setValidationFilter;
  const onValidate = props.onValidate;
  const onLinkProfile = props.onLinkProfile;
  /* The pending row whose GEMS matches are being reviewed. */
  const [matchGuest, setMatchGuest] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [busyId, setBusyId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selected, setSelected] = useState([]);
  const [actionError, setActionError] = useState("");
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectNote, setRejectNote] = useState("");
  const [showManualEncode, setShowManualEncode] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const { confirm, confirmDialog } = useConfirm();

  const q = String(guestSearch || "").toLowerCase();

  /* The parent always fetches every validation status, so the queue filter is
     applied here. Legacy rows without a status count as approved — the same
     rule the Insights numbers use, which keeps both tabs in agreement. */
  const matchesValidation = (g) => {
    if (validationFilter === "all") return true;
    const status = statusOf(g);
    if (validationFilter === "approved") return status === "approved";
    return status === validationFilter;
  };

  const statusList = list.filter(matchesValidation);

  /* Role tabs count every record in the active queue so the numbers stay
     stable while the sex / search filters narrow the table underneath. */
  const roleCounts = {
    all: statusList.length,
    student: statusList.filter((g) => g.participant_type === "Student").length,
    employee: statusList.filter((g) => g.participant_type === "Employee").length,
    stakeholder: statusList.filter((g) => g.participant_type === "Stakeholder")
      .length,
  };

  const matchesRole = (g) => {
    if (guestTypeFilter === "student") return g.participant_type === "Student";
    if (guestTypeFilter === "employee") return g.participant_type === "Employee";
    if (guestTypeFilter === "stakeholder")
      return g.participant_type === "Stakeholder";
    return true;
  };

  const filtered = statusList.filter((g) => {
    if (!matchesRole(g)) return false;
    if (guestSexFilter !== "all" && (g.sex || "").toLowerCase() !== guestSexFilter)
      return false;
    if (q) {
      const hay = `${g.full_name || ""} ${g.department_office_org || ""} ${
        g.program_year_section || ""
      } ${g.position_designation || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const ROLES = [
    { key: "all", label: "All" },
    { key: "student", label: "Student" },
    { key: "employee", label: "Employee" },
    { key: "stakeholder", label: "Stakeholder" },
  ];
  const activeRoleLabel =
    ROLES.find((r) => r.key === guestTypeFilter)?.label || "All";
  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  /* Approving or rejecting rows shrinks the list; clamp so the table never
     sits on an empty page past the end while earlier pages still have rows. */
  const currentPage = Math.min(page, totalPages);
  const rows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  /* Check-in time as Manila time, whatever the browser's timezone. */
  const fmtTime = (t) => {
    if (!t) return "-";
    const d = new Date(t);
    return Number.isNaN(d.getTime())
      ? "-"
      : d.toLocaleString("en-PH", { timeZone: APP_TIME_ZONE });
  };
  const pageIds = rows.map((g) => g._id).filter(Boolean);
  /* Only real guest rows can be approved / rejected / reset. */
  const pageGuestIds = rows.filter(isGuestRecord).map((g) => g._id);
  const allOnPageSelected =
    pageGuestIds.length > 0 && pageGuestIds.every((id) => selected.includes(id));
  /* Queue badges mirror the rows the table would show for each queue, so the
     numbers can never disagree with the list underneath them. */
  const queueCounts = {
    pending: list.filter((g) => isGuestRecord(g) && statusOf(g) === "pending").length,
    approved: list.filter((g) => statusOf(g) === "approved").length,
    rejected: list.filter((g) => isGuestRecord(g) && statusOf(g) === "rejected")
      .length,
  };
  const pendingCount = queueCounts.pending;

  const runValidate = async (ids, action, note) => {
    if (!onValidate) return;
    setActionError("");
    try {
      await onValidate(ids, action, note);
      setSelected((prev) => prev.filter((id) => !ids.includes(id)));
    } catch (err) {
      setActionError(
        err?.response?.data?.message || "Unable to update the guest record.",
      );
    }
  };

  const handleSingle = async (id, action) => {
    setBusyId(id);
    await runValidate([id], action);
    setBusyId(null);
  };

  const handleBulk = async (action, note) => {
    if (selected.length === 0) return;
    setBulkBusy(true);
    await runValidate(selected, action, note);
    setBulkBusy(false);
  };

  /* Every pending check-in on the sheet, whatever the search or filters
     show, after the organizer confirms. */
  const handleApproveAll = async () => {
    const ids = list
      .filter((g) => isGuestRecord(g) && statusOf(g) === "pending")
      .map((g) => g._id);
    if (ids.length === 0) return;
    const ok = await confirm({
      title: `Approve all ${ids.length} pending check-in${ids.length === 1 ? "" : "s"}?`,
      message:
        "Every pending check-in on this event is approved, including any hidden by the search or filters. They will count toward attendance and reports. Rows marked as a possible match to a GEMS profile are approved as typed, without linking. You can still reject any of them later.",
      confirmLabel: `Approve ${ids.length}`,
      tone: "primary",
    });
    if (!ok) return;
    setBulkBusy(true);
    await runValidate(ids, "approve");
    setBulkBusy(false);
  };

  return (
    <div className="space-y-5">
      {/* Manual encoding banner: organizers use this for attendees who cannot
          or did not scan the QR, so it sits above every filter as a primary
          action rather than among the small export buttons. */}
      <div className="flex flex-col gap-3 rounded-xl border border-secondary-200 bg-secondary-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary-600 text-white">
            <FiUserPlus size={18} />
          </span>
          <div>
            <p className="text-sm font-semibold text-secondary-900">
              Manual Attendance Encoding
            </p>
            <p className="text-xs text-secondary-700">
              No QR? Search a student or employee record and record their
              attendance instantly.
            </p>
          </div>
        </div>
        <Button
          type="button"
          onClick={() => setShowManualEncode(true)}
          variant="primary"
          className="!py-2.5 !px-5 !text-sm !rounded-lg shrink-0 inline-flex items-center justify-center gap-2"
        >
          <FiUserPlus size={15} /> Encode Attendance
        </Button>
      </div>

      {/* For events whose participants signed a paper sheet instead. */}
      {props.event?._id && (
        <AttendanceHardcopyCard
          eventId={props.event._id}
          files={props.event.attendance_hardcopies}
          onChange={props.onHardcopiesChange}
          onToast={props.onToast}
        />
      )}

      <div className="flex flex-col sm:flex-row justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted" size={14} />
          <input
            className="input !pl-9 !rounded-lg"
            type="text"
            placeholder="Search by name, department or program..."
            aria-label="Search attendance"
            value={guestSearch}
            /* Clears the selection like the other filters: rows hidden by a
               new search stayed selected and were approved in bulk. */
            onChange={(e) => { setGuestSearch(e.target.value); setPage(1); setSelected([]); }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by sex"
            className="input !w-auto !py-2 !rounded-lg !text-sm"
            value={guestSexFilter}
            onChange={(e) => { setGuestSexFilter?.(e.target.value); setPage(1); setSelected([]); }}
          >
            <option value="all">Sex: All</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
          <select
            aria-label="Filter by validation status"
            className="input !w-auto !py-2 !rounded-lg !text-sm"
            value={validationFilter}
            onChange={(e) => { setValidationFilter?.(e.target.value); setPage(1); setSelected([]); }}
          >
            <option value="all">Validation: All</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Not approved</option>
          </select>
          <Button onClick={() => props.handleDownloadGuestsPdf(filtered)} variant="secondary" className="!py-2 !px-3 !text-xs !rounded-lg">
            <FiDownload size={14} /> Download
          </Button>
          <Button onClick={() => props.handleDownloadBlankGuestsPdf()} variant="secondary" className="!py-2 !px-3 !text-xs !rounded-lg">
            Blank Sheet
          </Button>
          <Button onClick={() => props.handlePrintGuests(filtered)} variant="secondary" className="!py-2 !px-3 !text-xs !rounded-lg">
            <FiPrinter size={14} /> Print
          </Button>
        </div>
      </div>
      {/* Role sub-tabs: Student / Employee / Stakeholder */}
      <div className="flex flex-wrap items-center gap-2">
        {ROLES.map((role) => (
          <button
            key={role.key}
            onClick={() => { setGuestTypeFilter?.(role.key); setPage(1); setSelected([]); }}
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              guestTypeFilter === role.key
                ? "border-secondary-600 bg-secondary-50 text-secondary-700"
                : "border-line bg-white text-fg-muted hover:border-line-strong hover:text-fg-3"
            }`}
          >
            {role.label}
            <span className={`rounded-full px-1.5 py-0.5 text-xs font-semibold ${
              guestTypeFilter === role.key ? "bg-secondary-600 text-white" : "bg-muted text-fg-4"
            }`}>
              {roleCounts[role.key] || 0}
            </span>
          </button>
        ))}
      </div>
      {/* Validation queue tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: "pending", label: "Pending", count: pendingCount },
          { key: "approved", label: "Approved", count: queueCounts.approved },
          { key: "rejected", label: "Not approved", count: queueCounts.rejected },
          { key: "all", label: "All", count: list.length },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => { setValidationFilter?.(tab.key); setPage(1); setSelected([]); }}
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              validationFilter === tab.key
                ? "border-secondary-600 bg-secondary-50 text-secondary-700"
                : "border-line bg-white text-fg-muted hover:border-line-strong hover:text-fg-3"
            }`}
          >
            {tab.label}
            <span className={`rounded-full px-1.5 py-0.5 text-xs font-semibold ${
              validationFilter === tab.key ? "bg-secondary-600 text-white" : "bg-muted text-fg-4"
            }`}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {pendingCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-secondary-200 bg-secondary-50 px-4 py-3">
          <p className="text-sm text-secondary-800">
            <span className="font-semibold">{pendingCount}</span> check-in{pendingCount === 1 ? "" : "s"} awaiting validation. Approved guests count toward attendance and reports.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={bulkBusy}
              onClick={handleApproveAll}
              variant="primary"
              className="!py-2 !px-3 !text-xs !rounded-lg"
            >
              {bulkBusy ? <FiLoader className="animate-spin" size={13} /> : <FaUserCheck size={13} />}
              Approve all pending ({pendingCount})
            </Button>
            {validationFilter === "pending" && (
            <>
            <Button
              disabled={bulkBusy || selected.length === 0}
              onClick={() => handleBulk("approve")}
              variant="primary"
              className="!py-2 !px-3 !text-xs !rounded-lg"
            >
              {bulkBusy ? <FiLoader className="animate-spin" size={13} /> : <FiCheck size={13} />}
              Approve selected ({selected.length})
            </Button>
            <Button
              disabled={bulkBusy || selected.length === 0}
              onClick={() => { setRejectTarget(selected); setRejectNote(""); }}
              variant="secondary"
              className="!py-2 !px-3 !text-xs !rounded-lg !text-danger"
            >
              <FiX size={13} /> Reject selected
            </Button>
            </>
            )}
          </div>
        </div>
      )}

      {actionError && <div className="alert-error text-sm">{actionError}</div>}

      <div className="rounded-xl border border-line-subtle bg-white shadow-sm overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-line-subtle">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-success-subtle text-success">
            <FiUsers size={16} />
          </div>
          <div>
            <p className="font-semibold text-fg text-sm">
              {validationFilter === "all" ? "Attendance" : STATUS_META[validationFilter]?.label} — {activeRoleLabel} ({filtered.length})
            </p>
            <p className="text-xs text-fg-muted">
              {validationFilter === "pending"
                ? "Check-ins waiting for organizer validation."
                : "Only approved guests are counted in attendance and reports."}
            </p>
          </div>
        </div>
        {guestsLoading ? (
          <p className="p-8 text-center text-sm text-fg-muted">Loading attendance...</p>
        ) : rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th className="!w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all on this page"
                      checked={allOnPageSelected}
                      onChange={(e) =>
                        setSelected((prev) => {
                          if (e.target.checked) {
                            return [...new Set([...prev, ...pageGuestIds])];
                          }
                          return prev.filter((id) => !pageGuestIds.includes(id));
                        })
                      }
                    />
                  </th>
                  <th>#</th>
                  <th>Full Name</th>
                  <th className="!text-center">Sex</th>
                  <th className="!text-center">Age</th>
                  <th className="!text-center">Type</th>
                  <th className="!text-center">Dept / Office / Org</th>
                  <th className="!text-center">PYS / Position</th>
                  <th className="!text-center">Status</th>
                  <th className="!text-center">Time In</th>
                  <th className="!text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((g, idx) => {
                  const st = statusOf(g);
                  const meta = STATUS_META[st];
                  const StatusIcon = meta.icon;
                  const editable = isGuestRecord(g);
                  return (
                    <tr key={g._id || idx}>
                      <td>
                        {editable ? (
                          <input
                            type="checkbox"
                            aria-label={`Select ${g.full_name}`}
                            checked={selected.includes(g._id)}
                            onChange={(e) =>
                              setSelected((prev) =>
                                e.target.checked
                                  ? [...new Set([...prev, g._id])]
                                  : prev.filter((id) => id !== g._id),
                              )
                            }
                          />
                        ) : null}
                      </td>
                      <td className="text-fg-muted">{(currentPage - 1) * pageSize + idx + 1}</td>
                      <td className="font-medium text-fg">
                        {g.full_name}
                        {/* Every row says how it was recorded: by an
                            organizer ("Manual") or through the event QR —
                            the public form or a signed-in check-in. */}
                        {g.source === "manual-encode" ? (
                          <span className="ml-2 inline-flex items-center whitespace-nowrap rounded-full bg-secondary-50 px-2 py-0.5 align-middle text-xs font-medium text-secondary-700 ring-1 ring-inset ring-secondary-600/20">
                            Manual
                          </span>
                        ) : (
                          <span
                            className="ml-2 inline-flex items-center whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 align-middle text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-500/20"
                            title={
                              editable
                                ? undefined
                                : "Signed-in QR check-in — counted, with no guest record to validate"
                            }
                          >
                            QR Code
                          </span>
                        )}
                        {st === "pending" && g.profile_match && (
                          <MatchBadge
                            match={g.profile_match}
                            onClick={() => setMatchGuest(g)}
                          />
                        )}
                      </td>
                      <td className="text-center">{g.sex || "-"}</td>
                      <td className="text-center">{g.age ?? "-"}</td>
                      <td className="text-center">{g.participant_type || "-"}</td>
                      <td className="text-center">{g.department_office_org || "-"}</td>
                      <td className="text-center">{g.program_year_section || g.position_designation || "-"}</td>
                      <td className="text-center">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${meta.pill}`}>
                          <StatusIcon size={11} />
                          {meta.label}
                        </span>
                        {st !== "pending" && g.validation_note && (
                          <p className="mt-1 text-xs text-fg-muted max-w-[140px] truncate mx-auto" title={g.validation_note}>
                            {g.validation_note}
                          </p>
                        )}
                      </td>
                      <td className="text-center text-success font-medium">{fmtTime(g.attended_at)}</td>
                      <td className="text-center">
                        <div className="inline-flex items-center gap-1.5 pointer-coarse:gap-3">
                          {!editable ? (
                            <span className="text-xs text-fg-muted">—</span>
                          ) : busyId === g._id ? (
                            <FiLoader className="animate-spin text-fg-muted" size={14} />
                          ) : (
                            <>
                              {st !== "approved" && (
                                <button
                                  title="Approve"
                                  aria-label={`Approve ${g.full_name}`}
                                  onClick={() => handleSingle(g._id, "approve")}
                                  className="touch-target inline-flex h-7 w-7 items-center justify-center rounded-lg border border-success-border bg-success-subtle text-success hover:bg-emerald-100"
                                >
                                  <FiCheck size={13} />
                                </button>
                              )}
                              {st !== "rejected" && (
                                <button
                                  title="Reject"
                                  aria-label={`Reject ${g.full_name}`}
                                  onClick={() => { setRejectTarget([g._id]); setRejectNote(""); }}
                                  className="touch-target inline-flex h-7 w-7 items-center justify-center rounded-lg border border-danger-border bg-danger-subtle text-danger hover:bg-red-100"
                                >
                                  <FiX size={13} />
                                </button>
                              )}
                              {st !== "pending" && (
                                <button
                                  title="Return to pending"
                                  aria-label={`Return ${g.full_name} to pending`}
                                  onClick={() => handleSingle(g._id, "reset")}
                                  className="touch-target inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-subtle text-fg-muted hover:bg-muted"
                                >
                                  <FiClock size={13} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-success-subtle mb-4">
              <FaUserCheck className="text-emerald-500" size={24} />
            </div>
            <p className="text-fg-muted font-medium">
              {validationFilter === "pending"
                ? "No check-ins awaiting validation."
                : validationFilter === "rejected"
                  ? "No rejected check-ins."
                  : guestTypeFilter === "stakeholder"
                    ? "No stakeholder attendance yet."
                    : guestTypeFilter === "student"
                      ? "No student attendance yet."
                      : guestTypeFilter === "employee"
                        ? "No employee attendance yet."
                        : "No attendance recorded yet."}
            </p>
            <p className="text-fg-muted text-sm mt-1">Check-ins appear here as guests scan the QR.</p>
          </div>
        )}
        <div className="flex items-center justify-between px-4 py-3 border-t border-line-subtle">
          <span className="text-sm text-fg-muted">Page {currentPage} of {totalPages}</span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" className="touch-target !py-1.5 !px-2.5 !rounded-lg" aria-label="Previous page" onClick={() => setPage(Math.max(1, currentPage - 1))} disabled={currentPage === 1}>
              <FiChevronLeft size={14} aria-hidden="true" />
            </Button>
            <Button variant="secondary" className="touch-target !py-1.5 !px-2.5 !rounded-lg" aria-label="Next page" onClick={() => setPage(Math.min(totalPages, currentPage + 1))} disabled={currentPage === totalPages}>
              <FiChevronRight size={14} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      {/* Reject reason dialog (single or bulk) */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => { setRejectTarget(null); setRejectNote(""); }}
        busy={rejecting}
        title={
          rejectTarget
            ? `Not approve ${rejectTarget.length === 1 ? "this check-in" : `${rejectTarget.length} check-ins`}?`
            : ""
        }
        description="The guest may submit the form again. Your reason is kept for the audit trail."
        footer={
          <>
            <Button
              variant="secondary"
              className="!rounded-lg"
              onClick={() => { setRejectTarget(null); setRejectNote(""); }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              className="!rounded-lg"
              disabled={rejecting}
              onClick={async () => {
                if (rejecting) return;
                setRejecting(true);
                const ids = rejectTarget;
                const note = rejectNote;
                setRejectTarget(null);
                setBusyId(ids.length === 1 ? ids[0] : null);
                setBulkBusy(ids.length > 1);
                try {
                  await runValidate(ids, "reject", note);
                } finally {
                  setBusyId(null);
                  setBulkBusy(false);
                  setRejectNote("");
                  setRejecting(false);
                }
              }}
            >
              <FiX size={13} /> Reject
            </Button>
          </>
        }
      >
        <textarea
          className="input !rounded-lg w-full"
          rows={3}
          placeholder="Reason (optional)"
          aria-label="Reason (optional)"
          autoFocus
          value={rejectNote}
          onChange={(e) => setRejectNote(e.target.value)}
        />
      </Modal>

      {confirmDialog}

      <ManualEncodeModal
        open={showManualEncode}
        onClose={() => setShowManualEncode(false)}
        eventId={props.event?._id}
        eventTitle={props.event?.title}
        existingGuests={list}
        onEncoded={(result) => {
          /* A recorded guest lands as approved. Show the whole sheet rather
             than guessing a queue, and drop every table filter that could
             mask the new row. The row sorts first, so return to page one. */
          setValidationFilter?.("all");
          setGuestTypeFilter?.("all");
          setGuestSexFilter?.("all");
          setGuestSearch?.("");
          setPage(1);
          setSelected([]);
          props.onEncoded?.(result);
        }}
      />

      {matchGuest && onLinkProfile && (
        <ProfileMatchModal
          guest={matchGuest}
          onClose={() => setMatchGuest(null)}
          onLink={onLinkProfile}
        />
      )}
    </div>
  );
}