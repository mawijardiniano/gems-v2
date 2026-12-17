"use client";

import React, { useEffect, useState, useMemo, useCallback, useId } from "react";
import { useSelector } from "react-redux";
import {
  FaPlus,
  FaTimes,
  FaEdit,
  FaTrash,
  FaUserTie,
  FaUniversity,
  FaSearch,
  FaChevronDown,
  FaChevronRight,
  FaExclamationTriangle,
  FaBuilding,
  FaMapMarkerAlt,
  FaGraduationCap,
  FaCog,
  FaHistory,
  FaSitemap,
  FaLink,
  FaExchangeAlt,
} from "react-icons/fa";
import { createPortal } from "react-dom";
import Link from "next/link";
import { HEADERS } from "@/data/lib/universityOfficialsConstants";
import {
  buildOrgChart,
  countOfficialsBySex,
  getOfficialPersonName,
  normalizeOfficialSex,
  OFFICIAL_SEX_LABELS,
  OFFICIAL_SEX_VALUES,
} from "@/data/lib/universityOfficialsMerge";
import {
  normalizeOfficeName,
  selectableOffices,
} from "@/data/lib/universityOffices";
import useUniversityOffices from "@/data/lib/useUniversityOffices";
import PrintUniversityOfficials from "../components/Print/PrintUniversityOfficials";
import SeatHistoryPanel from "../components/SeatHistoryPanel";
import PersonSearchField from "../components/PersonSearchField";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import RowActionsMenu from "@/components/ui/RowActionsMenu";
import ActionToast, { useActionToast } from "@/components/ActionToast";
import OrgMemosCard from "../components/OrgMemosCard";
import { DownloadMenu, QuickReportsMenu } from "../components/OrgExportMenus";
import { canViewGpbReports } from "@/data/lib/roleAccess";

/** Sentinel option value for the "+ Add new office…" entry in the picker. */
const ADD_NEW_OFFICE_VALUE = "__add_new_office__";

/**
 * Badge for a term's `status`, as the roster's Status column shows it.
 *
 * The palette mirrors SeatHistoryPanel (amber for the temporary designations,
 * emerald for the regular holder) so a person reads the same in the roster row
 * and in their seat's timeline.
 *
 * `interim` is in the schema enum but has no rows and no logic anywhere, so it
 * is styled alongside `acting` rather than given a meaning of its own. An
 * absent or unrecognised status falls back to `substantive`: the roster row is
 * built from data that always carries a status, and defaulting to the ordinary
 * case is the honest reading for anything that somehow does not.
 */
const STATUS_BADGE = {
  substantive: { label: "Assigned", cls: "bg-success-subtle text-success" },
  acting: { label: "Acting", cls: "bg-secondary-50 text-secondary-700" },
  interim: { label: "Interim", cls: "bg-secondary-50 text-secondary-700" },
  concurrent: {
    label: "Concurrent",
    cls: "bg-secondary-50 text-secondary-700",
  },
};

// ─── Memos and dates ───────────────────────────────────────────────
/* Term dates are stored as UTC midnight, so they are read and written in UTC:
   a local reading would show the day before in timezones behind UTC. */

/** "2027-01-10" for a date input; "" when empty. */
const inputDate = (value) => {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};

/** "Jan 10, 2027"; "" when empty. */
const shortDate = (value) => {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });
};

/** The day a memo takes effect, as "YYYY-MM-DD": effectivity, else date issued. */
const memoDay = (memo) => inputDate(memo?.effectivity || memo?.date);

/** The day before a "YYYY-MM-DD" date, as "YYYY-MM-DD". */
const dayBeforeInput = (day) => {
  if (!day) return "";
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

const memoName = (memo) => memo?.number || "Memo with no number";

/** Aug 1 and Jul 31 of an academic year "2026-2027", as "YYYY-MM-DD". */
const yearBounds = (academicYear) => {
  const start = Number(String(academicYear || "").slice(0, 4));
  if (!Number.isFinite(start) || start < 1900) return null;
  return { opens: `${start}-08-01`, closes: `${start + 1}-07-31` };
};

/**
 * The day the chart opens on for a year: today for the active year (so a
 * mid-year handover shows the current holder), the year's opening otherwise.
 * "" means the year's opening, which is the API's default.
 */
const defaultAsOf = (academicYear, activeYear) => {
  const bounds = yearBounds(academicYear);
  const today = new Date().toISOString().slice(0, 10);
  return bounds && academicYear === activeYear && today >= bounds.opens && today <= bounds.closes
    ? today
    : "";
};

/**
 * A memo picker and a date, for when a designation starts or ends.
 *
 * Picking a memo fills the date with `fillDate(memo)` (its effective day, or
 * the day before it for an end date); the date stays editable for a memo whose
 * effectivity is not the day that applies.
 */
function MemoDateFields({
  idPrefix,
  memos,
  memoId,
  date,
  onChange,
  dateLabel,
  hint,
  required = false,
  fillDate = memoDay,
}) {
  const field = "input";
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label
          htmlFor={`${idPrefix}-memo`}
          className="block text-xs font-semibold text-fg-4 mb-1.5 uppercase tracking-wider"
        >
          Memo
        </label>
        <select
          id={`${idPrefix}-memo`}
          value={memoId || ""}
          onChange={(e) => {
            const memo = (memos || []).find((m) => m._id === e.target.value);
            onChange({
              issuance_id: e.target.value || null,
              ...(memo && fillDate(memo) ? { date: fillDate(memo) } : {}),
            });
          }}
          className={field}
        >
          <option value="">No memo</option>
          {(memos || []).map((m) => (
            <option key={m._id} value={m._id}>
              {memoName(m)}
              {memoDay(m) ? ` (effective ${shortDate(memoDay(m))})` : ""}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label
          htmlFor={`${idPrefix}-date`}
          className="block text-xs font-semibold text-fg-4 mb-1.5 uppercase tracking-wider"
        >
          {dateLabel}
        </label>
        <input
          id={`${idPrefix}-date`}
          type="date"
          value={date || ""}
          required={required}
          onChange={(e) => onChange({ date: e.target.value })}
          className={field}
        />
      </div>
      {hint && <p className="sm:col-span-2 -mt-1 text-xs text-fg-muted">{hint}</p>}
    </div>
  );
}

// ─── Header presentation ───────────────────────────────────────────
const HEADER_ICONS = {
  "EXECUTIVE OFFICIALS": FaUserTie,
  "PROGRAM CHAIRPERSONS": FaGraduationCap,
  "MARSU TORRIJOS BRANCH": FaMapMarkerAlt,
  "MARSU SANTA CRUZ BRANCH": FaMapMarkerAlt,
  "MARSU GASAN BRANCH": FaMapMarkerAlt,
};

const HEADER_COLORS = [
  "amber",
  "blue",
  "green",
  "violet",
  "indigo",
  "emerald",
  "rose",
  "sky",
  "orange",
  "teal",
];

const colorMap = {
  amber: "bg-secondary-50 text-secondary-600",
  blue: "bg-secondary-50 text-secondary-600",
  green: "bg-success-subtle text-success",
  violet: "bg-secondary-50 text-secondary-600",
  indigo: "bg-secondary-50 text-secondary-600",
  emerald: "bg-success-subtle text-success",
  rose: "bg-rose-50 text-rose-600",
  sky: "bg-primary-50 text-primary-600",
  orange: "bg-orange-50 text-orange-600",
  teal: "bg-teal-50 text-teal-600",
};

const headerIcon = (header) => HEADER_ICONS[header] || FaBuilding;
/**
 * Colour for an office card. Offices are added at runtime now, so an unknown
 * one falls back to a stable slot derived from its name instead of -1.
 */
const headerColor = (header) => {
  const index = HEADERS.indexOf(header);
  const slot =
    index >= 0
      ? index
      : String(header)
          .split("")
          .reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return HEADER_COLORS[slot % HEADER_COLORS.length];
};

// ─── Profile link line (form) ───────────────────────────────────────
/**
 * Shows whether the person in the form is linked to an employee profile.
 *
 * `form.profileRef` is only present once the editor acts: a picked search
 * result sets it to the profile token, Unlink sets it to null. Absent, the
 * saved link (`form.linked`) is kept as it is. The token itself is never
 * shown — "Linked to profile" is enough to tell a picked person from a typed
 * one, and the roster other roles read never carries it.
 */
function LinkLine({ form, onUnlink }) {
  const pending = typeof form.profileRef === "string" && form.profileRef;
  const unlinked = form.profileRef === null;
  const linked = pending || (form.linked && !unlinked);

  if (!linked) {
    return (
      <p className="mt-1.5 text-xs text-fg-muted">
        {unlinked && form.linked
          ? "Will be unlinked from the profile when you save."
          : "Not linked to a profile (typed name)."}
      </p>
    );
  }
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
      <span className="inline-flex items-center gap-1.5 text-secondary-700">
        <FaLink className="h-3 w-3" />
        {pending ? "Will link to this employee's profile" : "Linked to profile"}
      </span>
      {!pending && form.linkStatus === "differs" && (
        <span className="px-2 py-0.5 rounded-full bg-warning-subtle text-warning">
          Profile differs
        </span>
      )}
      {!pending && form.linkStatus === "broken" && (
        <span className="px-2 py-0.5 rounded-full bg-danger-subtle text-danger">
          Link broken
        </span>
      )}
      <button
        type="button"
        onClick={onUnlink}
        className="touch-target px-2 py-1 rounded-md border border-line text-fg-4 hover:bg-subtle transition"
      >
        Unlink
      </button>
    </div>
  );
}

// ─── Profile link badge (chart row) ─────────────────────────────────
/**
 * Small marker beside a linked official's name. "ok" is just the link icon;
 * "differs" adds an Update button for editors; "broken" says the profile is
 * gone. The profile's values are never shown here: the update runs on the
 * server.
 */
function LinkBadge({ status, canUpdate, onUpdate }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <FaLink
        className="h-3 w-3 text-secondary-600"
        aria-label="Linked to profile"
        title="Linked to profile"
      />
      {status === "differs" && (
        <>
          <span className="text-xs px-2 py-0.5 rounded-full bg-warning-subtle text-warning">
            Profile differs
          </span>
          {canUpdate && (
            <button
              type="button"
              onClick={onUpdate}
              className="touch-target text-xs px-2 py-0.5 rounded-md border border-line text-fg-4 hover:bg-subtle transition"
            >
              Update
            </button>
          )}
        </>
      )}
      {status === "broken" && (
        <span className="text-xs px-2 py-0.5 rounded-full bg-danger-subtle text-danger">
          Link broken
        </span>
      )}
    </span>
  );
}

// ─── Office / Group picker ──────────────────────────────────────────
/**
 * Picks one office from the shared list.
 *
 * The list itself is edited on the Settings page ("Offices & Groups —" card),
 * so this stays a plain picker plus an "add a name that is not there yet"
 * dialog stacked on top — the one write the modal still needs, because
 * assigning somebody to a brand-new office should not require leaving the
 * modal. Deactivating lives in Settings only, so the two surfaces cannot
 * disagree about it.
 */
function OfficeSelect({
  offices,
  value,
  onChange,
  includeInactive,
  onToggleInactive,
  onAddOffice,
  canAddOffice = false,
  busy,
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");

  const options = useMemo(
    () =>
      selectableOffices(offices, includeInactive).filter(
        (o) => o.is_active !== false || o.header === value,
      ),
    [offices, includeInactive, value],
  );

  /* A failed add (duplicate, server error) is reported by the hook's toast;
     the dialog stays open with the name so it can be corrected. */
  const submitNewOffice = async () => {
    const name = normalizeOfficeName(draft);
    if (!name || busy) return;
    const created = await onAddOffice(name);
    if (!created) return;
    setDraft("");
    setAdding(false);
    onChange(created.header);
  };

  const cancelNewOffice = () => {
    setAdding(false);
    setDraft("");
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <select
          value={adding ? "" : value || ""}
          onChange={(e) => {
            if (e.target.value === ADD_NEW_OFFICE_VALUE) {
              setAdding(true);
              return;
            }
            onChange(e.target.value);
          }}
          className="input flex-1 min-w-0"
        >
          <option value="">Select office / group</option>
          {options.map((office) => (
            <option key={office._id || office.header} value={office.header}>
              {office.header}
              {office.is_active === false ? " (inactive)" : ""}
            </option>
          ))}
          {canAddOffice && (
            <option value={ADD_NEW_OFFICE_VALUE}>+ Add new office…</option>
          )}
        </select>
      </div>

      {/* Portalled to <body>: the Official dialog's panel is transformed
          (animate-scale-in) and clips overflow, which would trap a fixed
          overlay inside it. Outside the <form> as well, so Enter here cannot
          submit the assignment. useDialog keeps Escape on the top dialog. */}
      {adding &&
        createPortal(
          <Modal
            open
            size="sm"
            onClose={cancelNewOffice}
            busy={busy}
            title="Add new office"
            description="Adds the office to the shared list and selects it."
            footer={
              <>
                <Button
                  variant="secondary"
                  type="button"
                  onClick={cancelNewOffice}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  type="button"
                  onClick={submitNewOffice}
                  disabled={busy || !normalizeOfficeName(draft)}
                >
                  <FaPlus className="h-3 w-3" />
                  {busy ? "Saving…" : "Save"}
                </Button>
              </>
            }
          >
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-fg-4">
                Office / group name
              </span>
              <input
                type="text"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submitNewOffice();
                  }
                }}
                placeholder="e.g. OFFICE OF THE REGISTRAR"
                className="w-full px-3 py-2 text-sm border border-line rounded-lg focus:ring-2 focus:ring-secondary-100 focus:border-secondary-500 outline-none transition bg-white"
              />
            </label>
          </Modal>,
          document.body,
        )}

      <label className="inline-flex items-center gap-2 text-xs text-fg-muted cursor-pointer select-none">
        <input
          type="checkbox"
          checked={includeInactive}
          onChange={(e) => onToggleInactive(e.target.checked)}
          className="h-3.5 w-3.5 rounded border-line-strong text-secondary-600 focus:ring-secondary-100"
        />
        Show inactive offices
      </label>
    </div>
  );
}

// ─── Assign / Edit Modal ───────────────────────────────────────
function OfficialModal({
  open,
  mode,
  onClose,
  onSubmit,
  onFormChange,
  form,
  positionSuggestions,
  loading,
  error,
  offices,
  includeInactiveOffices,
  onToggleInactiveOffices,
  canAddOffice = false,
  onAddOffice,
  assignedCounts,
  officeBusy,
  memos,
}) {
  const formId = useId();

  if (!open) return null;

  const isEdit = mode === "edit";
  /* Replace hands the seat to a new holder: the current term ends the day
     before the new one starts. The seat is fixed, like in edit. */
  const isReplace = mode === "replace";
  const seatFixed = isEdit || isReplace;

  const title = isEdit
    ? "Edit Official"
    : isReplace
      ? "Replace Holder"
      : "Assign Official";
  const description = isEdit
    ? "Correct the name, status or start. For a new holder, use Replace."
    : isReplace
      ? "The current holder's term ends the day before the new holder starts."
      : "Pick a seat from the MarSU chart, then the person who fills it";

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={loading}
      size="lg"
      title={title}
      description={description}
      footer={
        <>
          <Button
            variant="secondary"
            type="button"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form={formId}
            disabled={loading}
          >
            {loading
              ? "Saving..."
              : isEdit
                ? "Save Changes"
                : isReplace
                  ? "Replace Holder"
                  : "Assign Official"}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={onSubmit}
        className="max-h-[68vh] overflow-y-auto pr-1 space-y-5"
      >
        {error && (
          <div className="flex items-center gap-2.5 rounded-xl bg-danger-subtle border border-danger-border px-4 py-3 text-sm text-danger">
            <FaExclamationTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {seatFixed ? (
          <div>
            <label className="block text-xs font-semibold text-fg-4 mb-1.5 uppercase tracking-wider">
              Seat
            </label>
            <div className="w-full px-3.5 py-2.5 text-sm border border-line rounded-xl bg-subtle text-fg-3">
              {form.name || ""}
            </div>
            <p className="mt-1.5 text-xs text-fg-muted">
              {form.header}
              {isReplace && form.currentHolder
                ? ` · Current holder: ${form.currentHolder}`
                : ""}
            </p>
          </div>
        ) : (
          <>
            <div>
              <label className="block text-xs font-semibold text-fg-4 mb-1.5 uppercase tracking-wider">
                Office / Group
              </label>
              <OfficeSelect
                offices={offices || []}
                value={form.header}
                onChange={(header) => onFormChange("header", header)}
                includeInactive={includeInactiveOffices}
                onToggleInactive={onToggleInactiveOffices}
                onAddOffice={onAddOffice}
                canAddOffice={canAddOffice}
                busy={officeBusy}
              />
              {assignedCounts && form.header ? (
                <p className="mt-1.5 text-xs text-fg-muted">
                  {assignedCounts.map[form.header] || 0} assigned official
                  {(assignedCounts.map[form.header] || 0) === 1 ? "" : "s"}{" "}
                  already in this office.
                </p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-4 mb-1.5 uppercase tracking-wider">
                Seat (type manually)
              </label>
              <input
                type="text"
                list="official-seat-suggestions"
                value={form.name || ""}
                onChange={(e) => onFormChange("name", e.target.value)}
                required
                disabled={!form.header}
                placeholder="e.g. Secretary of the University and of the Board of Regents"
                className="input"
              />
              <datalist id="official-seat-suggestions">
                {(positionSuggestions || []).map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
          </>
        )}

        <div>
          <label className="block text-xs font-semibold text-fg-4 mb-1.5 uppercase tracking-wider">
            {isReplace ? "New holder" : "Official"} (search an employee or type a name)
          </label>
          <PersonSearchField
            value={form.official_text}
            onChange={(name) => onFormChange("official_text", name)}
            onPick={(person) => {
              onFormChange("sex", normalizeOfficialSex(person?.sex));
              /* Picking a search result links the person to that profile;
                 typing a name never does. */
              if (person?.gemsPublicId) {
                onFormChange("profileRef", person.gemsPublicId);
              }
            }}
            autoFocus={isEdit}
          />
          <LinkLine form={form} onUnlink={() => onFormChange("profileRef", null)} />
        </div>

        {/* Stored on the person, so changing it here changes it on every
            seat they hold. Pre-filled when an employee is picked from the
            search; always editable for typed names. */}
        <fieldset>
          <legend className="block text-xs font-semibold text-fg-4 mb-1.5 uppercase tracking-wider">
            Sex
          </legend>
          <div className="flex flex-wrap gap-2">
            {OFFICIAL_SEX_VALUES.map((value) => {
              const checked = (form.sex || "unspecified") === value;
              return (
                <label
                  key={value}
                  className={`touch-target inline-flex items-center gap-2 px-3 py-2 text-sm rounded-xl border cursor-pointer transition ${
                    checked
                      ? "border-secondary-500 bg-secondary-50 text-secondary-700"
                      : "border-line text-fg-3 hover:bg-subtle"
                  }`}
                >
                  <input
                    type="radio"
                    name="official-sex"
                    value={value}
                    checked={checked}
                    onChange={() => onFormChange("sex", value)}
                    className="accent-secondary-600"
                  />
                  {OFFICIAL_SEX_LABELS[value]}
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* How the seat is held, not who holds it. Only the three statuses
            that carry data are offered: `interim` is in the schema enum but
            has no rows and nothing in the app reads it, so offering it would
            invent vocabulary the data does not have. Whether an acting or
            concurrent designation can be filed on a seat that already has a
            substantive holder is enforced server-side, not here. */}
        <div>
          <label className="block text-xs font-semibold text-fg-4 mb-1.5 uppercase tracking-wider">
            Status
          </label>
          <select
            value={form.status || "substantive"}
            onChange={(e) => onFormChange("status", e.target.value)}
            className="input"
          >
            <option value="substantive">Substantive — regular holder</option>
            <option value="acting">Acting — temporary designation</option>
            <option value="concurrent">
              Concurrent — holds a second seat
            </option>
          </select>
        </div>

        {/* When the designation took effect, and the memo behind it. */}
        <MemoDateFields
          idPrefix="official-start"
          memos={memos}
          memoId={form.issuance_id}
          date={form.startDate}
          onChange={(patch) => {
            if ("issuance_id" in patch) onFormChange("issuance_id", patch.issuance_id);
            if ("date" in patch) onFormChange("startDate", patch.date);
          }}
          dateLabel={isEdit ? "Started" : "Starts"}
          required={isReplace}
          hint={
            isReplace
              ? "Pick the memo, or enter the day the new holder starts."
              : isEdit
                ? "Correct the start date or the memo that designated this holder."
                : "Leave both blank to start the term when the academic year opened (August 1)."
          }
        />
      </form>
    </Modal>
  );
}

// ─── Vacate Modal ──────────────────────────────────────────────────
/**
 * Vacating a seat, with when the holder left.
 *
 * "On a date" closes the term on that day (from a memo or typed), and the
 * person stays in the seat's history until then. "Before this academic year"
 * is the old behavior: the term ends on 31 July, so the person is not on this
 * year's chart at all (a term that began this year is removed).
 */
function VacateModal({ open, official, academicYear, memos, onClose, onSubmit, loading, error }) {
  const formId = useId();
  const [mode, setMode] = useState("dated");
  const [memoId, setMemoId] = useState("");
  const [endDate, setEndDate] = useState("");

  useEffect(() => {
    if (open) {
      setMode("dated");
      setMemoId("");
      setEndDate("");
    }
  }, [open]);

  if (!open || !official) return null;

  const submit = (e) => {
    e.preventDefault();
    onSubmit(
      mode === "dated"
        ? { endDate: endDate || null, issuance_id: memoId || null }
        : {},
    );
  };

  const option = (value, label, detail) => (
    <label
      className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
        mode === value
          ? "border-secondary-500 bg-secondary-50"
          : "border-line hover:bg-subtle"
      }`}
    >
      <input
        type="radio"
        name="vacate-mode"
        value={value}
        checked={mode === value}
        onChange={() => setMode(value)}
        className="mt-0.5 accent-secondary-600"
      />
      <span>
        <span className="block text-sm font-medium text-fg-2">{label}</span>
        <span className="block text-xs text-fg-muted">{detail}</span>
      </span>
    </label>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={loading}
      size="lg"
      title={`Vacate “${official.name}”`}
      description={`${getOfficialPersonName(official.official_text)} leaves the seat. It can be assigned again later.`}
      footer={
        <>
          <Button
            variant="secondary"
            type="button"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            type="submit"
            form={formId}
            disabled={loading}
          >
            {loading ? "Vacating..." : "Vacate"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2.5 rounded-xl bg-danger-subtle border border-danger-border px-4 py-3 text-sm text-danger">
            <FaExclamationTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <fieldset className="space-y-2">
          <legend className="block text-xs font-semibold text-fg-4 mb-1.5 uppercase tracking-wider">
            When did they leave?
          </legend>
          {option(
            "dated",
            "On a date",
            "The term ends that day. They stay in the seat's history until then.",
          )}
          {option(
            "before-year",
            `Before AY ${academicYear}`,
            "Takes them off this year's chart entirely, as if the seat was vacant when the year opened.",
          )}
        </fieldset>
        {mode === "dated" && (
          <MemoDateFields
            idPrefix="vacate-end"
            memos={memos}
            memoId={memoId}
            date={endDate}
            onChange={(patch) => {
              if ("issuance_id" in patch) setMemoId(patch.issuance_id || "");
              if ("date" in patch) setEndDate(patch.date);
            }}
            dateLabel="Last day in the seat"
            fillDate={(memo) => dayBeforeInput(memoDay(memo))}
            required
            hint="Picking a memo sets the last day to the day before it takes effect."
          />
        )}
      </form>
    </Modal>
  );
}

// ─── Header Card ───────────────────────────────────────────────────
function HeaderCard({
  header,
  seats,
  expanded,
  onToggle,
  onEdit,
  onVacate,
  onReplace,
  onSync,
  isCoordinator,
}) {
  const Icon = headerIcon(header);
  const color = headerColor(header);
  const filled = seats.length;
  const total = seats.length;
  const sexCounts = countOfficialsBySex(seats);

  /* Which seat rows have their tenure trail open. Keyed by seat name (unique
     within one office), held here rather than in the parent so collapsing the
     office also discards it — reopening a card starts from the roster again. */
  const [historyFor, setHistoryFor] = useState({});

  const toggleHistory = (seatName) =>
    setHistoryFor((prev) => ({ ...prev, [seatName]: !prev[seatName] }));

  return (
    <div className="rounded-2xl bg-white border border-line-subtle shadow-sm mb-4 transition duration-200 hover:shadow-md">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className={`w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-subtle/50 transition ${
          expanded ? "rounded-t-2xl" : "rounded-2xl"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`h-9 w-9 rounded-xl shrink-0 ${colorMap[color] || colorMap.blue} flex items-center justify-center`}
          >
            <Icon className="h-4 w-4" />
          </div>
          <div className="text-left min-w-0">
            <h3 className="text-sm font-semibold text-fg truncate">{header}</h3>
            <p className="text-xs text-fg-muted">
              {filled} assigned official{total !== 1 ? "s" : ""}
              {" · "}
              <span className="tabular-nums">
                {sexCounts.female} F · {sexCounts.male} M
                {sexCounts.unspecified > 0 &&
                  ` · ${sexCounts.unspecified} not set`}
              </span>
            </p>
          </div>
        </div>
        <span className="shrink-0 text-fg-muted">
          {expanded ? (
            <FaChevronDown className="h-3.5 w-3.5" />
          ) : (
            <FaChevronRight className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-line-faint">
          {/* Mobile stacked seat cards (< sm) */}
          <div className="sm:hidden divide-y divide-line-subtle">
            {seats.map((seat) => {
              const official = seat.official;
              const person = official
                ? getOfficialPersonName(
                    official.official_text || official.official,
                  )
                : "";
              const historyOpen = !!historyFor[seat.name];
              const badge = official
                ? STATUS_BADGE[official.status] || STATUS_BADGE.substantive
                : null;
              const canMutateRow = !isCoordinator && official && !official.endDate;
              const sexLabel =
                official &&
                (normalizeOfficialSex(official.sex) === "unspecified"
                  ? "Sex not set"
                  : OFFICIAL_SEX_LABELS[normalizeOfficialSex(official.sex)]);

              return (
                <div key={seat.key} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-fg-muted">
                        {seat.name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-fg">
                          {person || "Vacant"}
                        </span>
                        {official?.linked && (
                          <LinkBadge
                            status={official.linkStatus}
                            canUpdate={!isCoordinator}
                            onUpdate={() => onSync(official)}
                          />
                        )}
                      </div>
                    </div>
                    {badge ? (
                      <span
                        className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded-full ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs font-medium px-2 py-0.5 rounded-full bg-muted text-fg-muted">
                        Vacant
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
                    {sexLabel && <span>{sexLabel}</span>}
                    {official?.startDate && (
                      <span>
                        {official.endDate
                          ? `${shortDate(official.startDate)} – ${shortDate(official.endDate)}`
                          : `Since ${shortDate(official.startDate)}`}
                        {official.start_memo
                          ? ` · ${memoName(official.start_memo)}`
                          : ""}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {canMutateRow ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onEdit(official)}
                          className="touch-target flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-fg-3 bg-white border border-line rounded-lg hover:bg-subtle transition"
                        >
                          <FaEdit className="h-3 w-3 text-fg-muted" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onReplace(official)}
                          className="touch-target flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-secondary-700 bg-secondary-50 border border-secondary-200 rounded-lg hover:bg-secondary-100 transition"
                        >
                          <FaExchangeAlt className="h-3 w-3" />
                          Replace
                        </button>
                        <RowActionsMenu
                          label={`More actions for ${seat.name}`}
                          items={[
                            {
                              key: "history",
                              label: historyOpen
                                ? "Hide seat history"
                                : "View seat history",
                              icon: FaHistory,
                              onClick: () => toggleHistory(seat.name),
                            },
                            {
                              key: "vacate",
                              label: "Vacate seat",
                              icon: FaTrash,
                              tone: "danger",
                              dividerBefore: true,
                              onClick: () => onVacate(official),
                            },
                          ]}
                        />
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleHistory(seat.name)}
                        aria-expanded={historyOpen}
                        className={`touch-target inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition ${
                          historyOpen
                            ? "text-fg-2 bg-muted border-line-strong"
                            : "text-fg-4 bg-white border-line hover:bg-subtle"
                        }`}
                      >
                        <FaHistory className="h-3 w-3" />
                        {historyOpen ? "Hide history" : "Seat history"}
                      </button>
                    )}
                  </div>

                  {historyOpen && (
                    <div className="rounded-xl overflow-hidden border border-line-subtle">
                      <SeatHistoryPanel header={header} name={seat.name} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop table (>= sm) */}
          <div className="hidden sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-subtle/60 border-b border-line-subtle">
                  <th className="px-5 py-3 text-left text-xs font-semibold text-fg-muted uppercase tracking-wider">
                    Seat
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-fg-muted uppercase tracking-wider">
                    Official
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-fg-muted uppercase tracking-wider">
                    Sex
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-fg-muted uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-5 py-3 text-right text-xs font-semibold text-fg-muted uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-faint">
                {seats.map((seat) => {
                  const official = seat.official;
                  const person = official
                    ? getOfficialPersonName(
                        official.official_text || official.official,
                      )
                    : "";
                  const historyOpen = !!historyFor[seat.name];
                  const badge = official
                    ? STATUS_BADGE[official.status] || STATUS_BADGE.substantive
                    : null;
                  const canMutateRow = !isCoordinator && official && !official.endDate;

                  return (
                    <React.Fragment key={seat.key}>
                      <tr className="hover:bg-subtle/70 transition-colors duration-150">
                        <td className="px-5 py-3.5">
                          <span className="text-sm text-fg-3">
                            {seat.name}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="h-8 w-8 rounded-full bg-gradient-to-br from-secondary-50 to-secondary-100 border border-secondary-200 flex items-center justify-center text-xs font-bold text-secondary-700 shrink-0">
                              {(person[0] || "?").toUpperCase()}
                            </div>
                            <span className="text-sm font-medium text-fg">
                              {person}
                            </span>
                            {official?.linked && (
                              <LinkBadge
                                status={official.linkStatus}
                                canUpdate={!isCoordinator}
                                onUpdate={() => onSync(official)}
                              />
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          {official &&
                            (normalizeOfficialSex(official.sex) ===
                            "unspecified" ? (
                              <span className="text-xs text-fg-muted italic whitespace-nowrap">
                                Not set
                              </span>
                            ) : (
                              <span className="text-sm text-fg-3">
                                {OFFICIAL_SEX_LABELS[normalizeOfficialSex(official.sex)]}
                              </span>
                            ))}
                        </td>
                        <td className="px-5 py-3.5">
                          {badge ? (
                            <div>
                              <span
                                className={`text-xs font-medium px-2 py-0.5 rounded-full ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                              {official.startDate && (
                                <p className="mt-1 text-xs text-fg-muted whitespace-nowrap">
                                  {official.endDate
                                    ? `${shortDate(official.startDate)} – ${shortDate(official.endDate)}`
                                    : `Since ${shortDate(official.startDate)}`}
                                  {official.start_memo
                                    ? ` · ${memoName(official.start_memo)}`
                                    : ""}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-muted text-fg-muted">
                              Vacant
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {historyOpen && canMutateRow && (
                              <button
                                type="button"
                                onClick={() => toggleHistory(seat.name)}
                                aria-expanded="true"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-fg-3 bg-muted border border-line-strong rounded-lg hover:bg-subtle transition"
                              >
                                <FaHistory className="h-3 w-3" />
                                Hide
                              </button>
                            )}
                            {canMutateRow ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onEdit(official)}
                                  className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-fg-3 bg-white border border-line rounded-lg hover:border-secondary-300 hover:bg-secondary-50 hover:text-secondary-700 transition"
                                >
                                  <FaEdit className="h-3 w-3" />
                                  Edit
                                </button>
                                <RowActionsMenu
                                  label={`More actions for ${seat.name}`}
                                  items={[
                                    {
                                      key: "replace",
                                      label: "Replace holder",
                                      icon: FaExchangeAlt,
                                      onClick: () => onReplace(official),
                                    },
                                    {
                                      key: "history",
                                      label: historyOpen
                                        ? "Hide seat history"
                                        : "View seat history",
                                      icon: FaHistory,
                                      onClick: () => toggleHistory(seat.name),
                                    },
                                    {
                                      key: "vacate",
                                      label: "Vacate seat",
                                      icon: FaTrash,
                                      tone: "danger",
                                      dividerBefore: true,
                                      onClick: () => onVacate(official),
                                    },
                                  ]}
                                />
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleHistory(seat.name)}
                                aria-expanded={historyOpen}
                                className={`touch-target inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition ${
                                  historyOpen
                                    ? "text-fg-3 bg-muted border-line-strong"
                                    : "text-fg-4 bg-white border-line hover:bg-subtle hover:border-line-strong"
                                }`}
                              >
                                <FaHistory className="h-3 w-3" />
                                {historyOpen ? "Hide" : "History"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {historyOpen && (
                        <tr>
                          <td colSpan={5} className="p-0">
                            <SeatHistoryPanel header={header} name={seat.name} />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Unlisted Assignments (unused in assigned-only mode) ─────────────
function UnlistedCard() {
  return null;
}

// ─── Main Component ────────────────────────────────────────────────
export default function UniversityOfficialsContent() {
  const role = useSelector((state) => state.auth.role);
  const isCoordinator = role === "gad coordinator";
  const { toast, show: showToast, hide: hideToast } = useActionToast();
  const setSuccess = useCallback(
    (msg) => {
      if (msg) showToast(msg, "success");
    },
    [showToast],
  );
  const setError = useCallback(
    (msg) => {
      if (msg) showToast(msg, "error");
    },
    [showToast],
  );

  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState({});

  /* Academic-year snapshot state. Every roster is year-scoped; past years
     stay viewable + printable, only the active year is editable. Declared
     before the office hook because the office counts are scoped to it. */
  const [academicYear, setAcademicYear] = useState("");
  const [yearOptions, setYearOptions] = useState([]);
  const [activeYear, setActiveYear] = useState("");

  /* ── Offices & Groups ────────────────────────────────────────────────
     The office list is global and shared with the Settings > Offices & Groups
     card through lib/useUniversityOffices.js, so both surfaces show the same
     rows and the same assigned-official counts. Adding/deactivating is done
     from Settings; the modal's picker can still create a new name inline. */
  const {
    offices,
    busy: officeBusy,
    includeInactive: includeInactiveOffices,
    setIncludeInactive: setIncludeInactiveOffices,
    activeHeaders,
    counts: officeCounts,
    addOffice: handleAddOffice,
    refresh: refreshOffices,
  } = useUniversityOffices({
    includeCounts: true,
    academicYear,
    onError: setError,
    onSuccess: setSuccess,
  });

  // Org-chart filters (applied on top of the selected year).
  const [search, setSearch] = useState("");
  const [headerFilter, setHeaderFilter] = useState("all");

  const isArchived = Boolean(
    activeYear && academicYear && academicYear !== activeYear,
  );
  const canEdit = !isCoordinator && !isArchived;

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState("assign");
  const [modalForm, setModalForm] = useState({});
  const [modalError, setModalError] = useState("");
  const [modalLoading, setModalLoading] = useState(false);

  /* The year's University Officials memos, for the memo pickers and the
     "as of" view. Refreshed when the memo card changes them. */
  const [memos, setMemos] = useState([]);
  /* The day the chart is read at ("YYYY-MM-DD"); "" is the year's opening
     (1 August). Opens on today for the active year. */
  const [asOfDate, setAsOfDate] = useState("");
  const [vacating, setVacating] = useState(null);
  const [vacateError, setVacateError] = useState("");
  const [vacateLoading, setVacateLoading] = useState(false);

  const filteredChart = useMemo(() => {
    const base = buildOrgChart(assignments);
    const q = search.trim().toLowerCase();
    const matchesSeat = (row) => {
      if (headerFilter !== "all" && row.header !== headerFilter) return false;
      if (!q) return true;
      const person = getOfficialPersonName(
        row.official?.official_text || row.official?.official,
      ).toLowerCase();
      return person.includes(q) || (row.name || "").toLowerCase().includes(q);
    };
    const rows = base.rows.filter(matchesSeat);
    const byHeader = base.byHeader
      .map((group) => {
        const seats = group.seats.filter(matchesSeat);
        return {
          ...group,
          seats,
          filled: seats.length,
          total: seats.length,
        };
      })
      .filter((group) => group.seats.length > 0);
    return { ...base, rows, byHeader };
  }, [assignments, search, headerFilter]);

  const chart = filteredChart;
  const yearSex = useMemo(() => countOfficialsBySex(assignments), [assignments]);

  const positionSuggestions = useMemo(() => {
    const header = modalForm.header;
    if (!header) return [];
    return [
      ...new Set(
        assignments
          .filter((a) => a.header === header)
          .map((a) => a.name)
          .filter(Boolean),
      ),
    ];
  }, [assignments, modalForm.header]);

  const hasActiveFilter = Boolean(search.trim() || headerFilter !== "all");
  const allExpanded =
    chart.byHeader.length > 0 &&
    chart.byHeader.every(({ header }) => Boolean(expanded[header]));

  const toggleAllHeaders = () => {
    if (allExpanded) {
      setExpanded({});
      return;
    }
    const next = {};
    chart.byHeader.forEach(({ header }) => {
      next[header] = true;
    });
    setExpanded(next);
  };

  const sexTotalKnown = yearSex.female + yearSex.male;
  const femalePct = sexTotalKnown
    ? Math.round((yearSex.female / sexTotalKnown) * 100)
    : 0;
  const malePct = sexTotalKnown ? 100 - femalePct : 0;

  const fetchOfficials = useCallback(
    async (year, asOf = asOfDate) => {
      const target = year || academicYear;
      if (!target) return;
      setLoading(true);
      try {
        const res = await fetch(
          `/api/university-officials?academic_year=${encodeURIComponent(target)}&include_inactive=true` +
            (asOf ? `&as_of=${encodeURIComponent(asOf)}` : ""),
        );
        const data = await res.json();
        setAssignments(Array.isArray(data.data) ? data.data : []);
        /* The roster response's `offices` carry no counts. Copying them into
           the shared office list wiped the counts the hook had loaded, so the
           assign form read "0 assigned officials" for every office. The hook
           owns the list; it is refreshed after each change instead. */
        if (Array.isArray(data.years) && data.years.length) {
          setYearOptions(data.years);
        }
        if (data.active_year) setActiveYear(data.active_year);
        if (data.academic_year && data.academic_year !== target) {
          setAcademicYear(data.academic_year);
        }
      } catch {
        setError("Failed to load officials");
      } finally {
        setLoading(false);
      }
    },
    [academicYear, asOfDate],
  );

  const loadMemos = useCallback(async (year) => {
    if (!year) return;
    try {
      const res = await fetch(
        `/api/org-issuances?scope=university-officials&academic_year=${encodeURIComponent(year)}`,
      );
      const data = await res.json().catch(() => ({}));
      setMemos(res.ok && Array.isArray(data.data) ? data.data : []);
    } catch {
      setMemos([]);
    }
  }, []);

  useEffect(() => {
    loadMemos(academicYear);
  }, [academicYear, loadMemos]);

  /* The days the chart can be read at: the year's opening, today (when it
     falls in the year) and each memo's effective day. */
  const asOfOptions = useMemo(() => {
    const bounds = yearBounds(academicYear);
    if (!bounds) return [];
    const options = [{ value: "", label: `Year opening (${shortDate(bounds.opens)})` }];
    const today = new Date().toISOString().slice(0, 10);
    if (today >= bounds.opens && today <= bounds.closes) {
      options.push({ value: today, label: `Today (${shortDate(today)})` });
    }
    memos.forEach((m) => {
      const day = memoDay(m);
      if (!day || day < bounds.opens || day > bounds.closes) return;
      options.push({ value: day, label: `${memoName(m)} (effective ${shortDate(day)})` });
    });
    if (asOfDate && !options.some((o) => o.value === asOfDate)) {
      options.push({ value: asOfDate, label: shortDate(asOfDate) });
    }
    const seen = new Set();
    return options.filter((o) => (seen.has(o.value) ? false : seen.add(o.value)));
  }, [academicYear, memos, asOfDate]);

  useEffect(() => {
    (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const requested = params.get("ay");
        const res = await fetch("/api/university-officials/years");
        const data = await res.json();
        const years = Array.isArray(data.data) ? data.data : [];
        if (data.active_year) setActiveYear(data.active_year);
        const initial =
          (requested && years.includes(requested) && requested) ||
          data.active_year ||
          years[0] ||
          "";
        setYearOptions(years.length ? years : initial ? [initial] : []);
        if (initial) {
          setAsOfDate(defaultAsOf(initial, data.active_year));
          setAcademicYear(initial);
        } else setLoading(false);
      } catch {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (academicYear) fetchOfficials(academicYear, asOfDate);
  }, [academicYear, asOfDate]);

  // Expand the first office on first load so the page does not look empty.
  useEffect(() => {
    if (!loading && activeHeaders.length) {
      setExpanded((prev) =>
        Object.keys(prev).length ? prev : { [activeHeaders[0]]: true },
      );
    }
  }, [loading, activeHeaders]);

  const toggleHeader = (header) =>
    setExpanded((prev) => ({ ...prev, [header]: !prev[header] }));

  const changeModalForm = (field, value) =>
    setModalForm((prev) => ({ ...prev, [field]: value }));

  const openAssign = (seat) => {
    const header = seat?.header || activeHeaders[0] || "";

    setModalMode("assign");
    setModalForm({
      header,
      name: "",
      official_text: "",
      /* Substantive is the ordinary case, so the picker opens on it and an
         operator who ignores the field gets the same term as before. */
      sex: "unspecified",
      status: "substantive",
    });
    setModalError("");
    setModalOpen(true);
  };

  const openEdit = (official) => {
    setModalMode("edit");
    setModalForm({
      header: official.header,
      name: official.name,
      official_text:
        official.official_text ||
        (typeof official.official === "string" ? official.official : ""),
      /* Seeded from the row so the picker reflects the term that is actually
         there rather than silently resetting it to substantive. */
      sex: normalizeOfficialSex(official.sex),
      linked: Boolean(official.linked),
      linkStatus: official.linkStatus || null,
      status: official.status || "substantive",
      editingId: official._id,
      startDate: inputDate(official.startDate),
      issuance_id: official.start_memo?._id || null,
      /* Kept so a save sends the dates only when they were changed. */
      origStartDate: inputDate(official.startDate),
      origIssuance: official.start_memo?._id || null,
    });
    setModalError("");
    setModalOpen(true);
  };

  /* A new holder for the seat: the current term ends the day before the new
     one starts. The newest memo is pre-selected, since a handover usually
     comes with the latest memo. */
  const openReplace = (official) => {
    const latest = memos[0] || null;
    setModalMode("replace");
    setModalForm({
      header: official.header,
      name: official.name,
      currentHolder: getOfficialPersonName(official.official_text),
      editingId: official._id,
      official_text: "",
      sex: "unspecified",
      status: "substantive",
      issuance_id: latest?._id || null,
      startDate: memoDay(latest),
    });
    setModalError("");
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setModalForm({});
    setModalError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setModalError("");
    setModalLoading(true);
    /* The day the chart is reloaded at; a Replace moves it to the handover
       day so the new holder is visible. */
    let nextAsOf = asOfDate;

    try {
      const personName = String(modalForm.official_text || "").trim();
      if (!modalForm.header) {
        setModalError("Select an office");
        return;
      }
      if (!personName) {
        setModalError("Search an employee or type a name");
        return;
      }

      if (modalMode === "replace") {
        const res = await fetch(
          `/api/university-officials/${modalForm.editingId}/succeed`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              official_text: personName,
              sex: modalForm.sex || "unspecified",
              ...(modalForm.profileRef !== undefined
                ? { profileRef: modalForm.profileRef }
                : {}),
              status: modalForm.status || "substantive",
              issuance_id: modalForm.issuance_id || null,
              startDate: modalForm.startDate || null,
            }),
          },
        );
        const data = await res.json();
        if (!res.ok || !data.success) {
          setModalError(data.error || "Failed to replace the holder");
          return;
        }
        setSuccess(
          `${data.data.started.official_text} holds the seat from ${shortDate(data.data.started.startDate)}.`,
        );
        /* Read the chart on the handover day so the change is visible. */
        const handover = inputDate(data.data.started.startDate);
        const bounds = yearBounds(academicYear);
        if (bounds && handover >= bounds.opens && handover <= bounds.closes && handover > (asOfDate || bounds.opens)) {
          nextAsOf = handover;
          setAsOfDate(handover);
        }
      } else if (modalMode === "edit") {
        const datesChanged =
          (modalForm.startDate || "") !== (modalForm.origStartDate || "") ||
          (modalForm.issuance_id || null) !== (modalForm.origIssuance || null);
        const res = await fetch(
          `/api/university-officials/${modalForm.editingId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              official_text: personName,
            sex: modalForm.sex || "unspecified",
            ...(modalForm.profileRef !== undefined
              ? { profileRef: modalForm.profileRef }
              : {}),
              status: modalForm.status || "substantive",
              ...(datesChanged
                ? {
                    startDate: modalForm.startDate || null,
                    issuance_id: modalForm.issuance_id || null,
                  }
                : {}),
            }),
          },
        );
        const data = await res.json();
        if (!res.ok || !data.success) {
          setModalError(data.error || "Failed to update official");
          return;
        }
        setSuccess("Official updated.");
      } else {
        const seatName = String(modalForm.name || "").trim();
        if (!seatName) {
          setModalError("Type the seat");
          return;
        }
        const res = await fetch("/api/university-officials", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            header: modalForm.header,
            name: seatName,
            official_text: personName,
            sex: modalForm.sex || "unspecified",
            ...(modalForm.profileRef !== undefined
              ? { profileRef: modalForm.profileRef }
              : {}),
            academic_year: academicYear,
            status: modalForm.status || "substantive",
            ...(modalForm.issuance_id ? { issuance_id: modalForm.issuance_id } : {}),
            ...(modalForm.startDate ? { startDate: modalForm.startDate } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setModalError(data.error || "Failed to assign official");
          return;
        }
        setSuccess("Official assigned successfully!");
        setExpanded((prev) => ({ ...prev, [modalForm.header]: true }));
      }

      closeModal();
      fetchOfficials(academicYear, nextAsOf);
      refreshOffices();
    } catch {
      setModalError("Network error");
    } finally {
      setModalLoading(false);
    }
  };

  /* "Update from profile": refreshes the copied name/sex from the linked
     employee profile. Offered only when the roster reports "differs". */
  const handleSync = async (official) => {
    try {
      const res = await fetch(
        `/api/university-officials/${official._id}/sync`,
        { method: "POST" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(data.error || "Failed to update from profile");
        return;
      }
      setSuccess(
        data.data?.changed?.length
          ? `Updated ${data.data.changed.join(" and ")} from the profile.`
          : "Already matches the profile.",
      );
      fetchOfficials(academicYear);
    } catch {
      setError("Network error");
    }
  };

  const handleVacate = (official) => {
    setVacateError("");
    setVacating(official);
  };

  /* `when` is { endDate, issuance_id } for a dated vacate, {} for the
     before-this-year one. */
  const submitVacate = async (when) => {
    if (!vacating) return;
    setVacateError("");
    if (when.endDate === null && !when.issuance_id && "endDate" in when) {
      setVacateError("Pick the memo or enter the last day in the seat");
      return;
    }
    setVacateLoading(true);
    try {
      const res = await fetch(`/api/university-officials/${vacating._id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(when),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setVacateError(data.error || "Failed to vacate seat");
        return;
      }
      setSuccess(
        data.data?.endDate && "endDate" in when
          ? `Seat vacated — the term ended ${shortDate(data.data.endDate)}.`
          : "Seat vacated — it now shows as vacant.",
      );
      setVacating(null);
      fetchOfficials(academicYear);
      refreshOffices();
    } catch {
      setVacateError("Network error");
    } finally {
      setVacateLoading(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-8xl mx-auto space-y-5">
      {/* ── Page Header (Identity + Primary Actions) ────────────── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-11 w-11 shrink-0 rounded-2xl bg-gradient-to-br from-secondary-500 to-secondary-600 flex items-center justify-center shadow-lg shadow-secondary-200">
            <FaUniversity className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold text-fg tracking-tight">
                University Officials
              </h1>
              {academicYear &&
                (isArchived ? (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-secondary-50 text-secondary-700 border border-secondary-200">
                    AY {academicYear} · Archived
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-success-subtle text-success border border-success-border">
                    AY {academicYear} · Active
                  </span>
                ))}
            </div>
            <p className="text-sm text-fg-muted mt-0.5">
              MarSU offices and administrative designations per academic year
              {" · "}
              <Link
                href="/gad-settings#offices"
                className="inline-flex items-center gap-1 font-medium text-fg-4 hover:text-secondary-700 underline decoration-line-strong underline-offset-2 transition"
              >
                <FaCog className="h-3 w-3" />
                Manage Offices
              </Link>
              {" · "}
              <Link
                href="/gad-settings#positions"
                className="inline-flex items-center gap-1 font-medium text-fg-4 hover:text-secondary-700 underline decoration-line-strong underline-offset-2 transition"
              >
                <FaSitemap className="h-3 w-3" />
                Manage Positions
              </Link>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <PrintUniversityOfficials
            officials={assignments}
            academicYear={academicYear}
          />
          {canViewGpbReports(role) &&
            academicYear &&
            (() => {
              /* Report routes take the academic year's first year, and read
                 the chart's own day: "Year opening" is Aug 1, sent explicitly
                 because Officials by Office alone would default to today. */
              const year = Number(academicYear.slice(0, 4));
              const day = asOfDate || `${year}-08-01`;
              const memoInForce = memos[0] || null;
              const onReportError = (message) => setError(message);
              return (
                <>
                  <DownloadMenu
                    context={`The chart as shown: AY ${academicYear}, as of ${shortDate(day)}`}
                    onError={onReportError}
                    groups={[
                      {
                        items: [
                          {
                            key: "pdf",
                            kind: "pdf",
                            label: "Roster (PDF)",
                            description:
                              "Every seat per office, vacant seats included",
                            url: `/api/reports/officials-by-office?year=${year}&as_of=${day}`,
                          },
                          {
                            key: "xlsx",
                            kind: "xlsx",
                            label: "Roster (Excel)",
                            description:
                              "One sheet per office, plus a Summary sheet",
                            url: `/api/reports/officials-roster?year=${year}&as_of=${day}`,
                          },
                        ],
                      },
                    ]}
                  />
                  <QuickReportsMenu
                    onError={onReportError}
                    groups={[
                      {
                        heading: "For the chart on screen",
                        items: [
                          {
                            key: "office",
                            kind: "report",
                            label: "Officials by Office",
                            description: `As of ${shortDate(day)}, vacant seats included`,
                            url: `/api/reports/officials-by-office?year=${year}&as_of=${day}`,
                          },
                          {
                            key: "sex",
                            kind: "report",
                            label: "Leadership by Sex",
                            description: "Seat holders on Aug 1, counted by sex",
                            url: `/api/reports/leadership-sex?year=${year}`,
                          },
                          memoInForce && {
                            key: "asof",
                            kind: "report",
                            label: "As of the memo in force",
                            description:
                              memoInForce.number || "Memo with no number",
                            url: `/api/reports/officials-as-of?year=${year}&issuance=${memoInForce._id}`,
                          },
                        ],
                      },
                      {
                        heading: `AY ${academicYear}`,
                        items: [
                          {
                            key: "changes",
                            kind: "report",
                            label: "Changes in the year",
                            description: "Who started and left, Aug 1 – Jul 31",
                            url: `/api/reports/officials-changes?year=${year}`,
                          },
                          {
                            key: "seats",
                            kind: "report",
                            label: "Seat History (all seats)",
                            description: "Holders and vacant gaps",
                            url: `/api/reports/seat-history?year=${year}`,
                          },
                          {
                            key: "people",
                            kind: "report",
                            label: "Person History",
                            description: "Every seat each official held",
                            url: `/api/reports/person-history?year=${year}`,
                          },
                          {
                            key: "memohistory",
                            kind: "report",
                            label: "Memo History",
                            description: "What each memo started and ended",
                            url: `/api/reports/officials-memo-history?year=${year}`,
                          },
                          {
                            key: "memolist",
                            kind: "report",
                            label: "Memo List",
                            description:
                              "Every memo: dates, subject, scanned copy",
                            url: `/api/reports/org-memo-list?scope=university-officials&year=${year}`,
                          },
                        ],
                      },
                    ]}
                  />
                </>
              );
            })()}
          {canEdit && (
            <Button variant="primary" onClick={() => openAssign(null)}>
              <FaPlus className="h-3.5 w-3.5" />
              Assign Official
            </Button>
          )}
        </div>
      </div>

      {isArchived && (
        <div className="flex items-center gap-3 p-4 rounded-xl border border-secondary-200 bg-secondary-50 text-secondary-700 text-sm">
          <FaExclamationTriangle className="h-5 w-5 shrink-0" />
          <span>
            Viewing archived AY {academicYear} — read-only. Switch to AY{" "}
            {activeYear} to make changes.
          </span>
        </div>
      )}

      {!loading && canEdit && assignments.length === 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-secondary-200 bg-secondary-50 text-secondary-800 text-sm">
          <span>
            No officials on the chart for AY {academicYear} yet. Officials stay
            on the chart every year until their seat is vacated.
          </span>
          <Button
            variant="primary"
            className="shrink-0"
            onClick={() => openAssign(null)}
          >
            <FaPlus className="h-3.5 w-3.5" />
            Assign Official
          </Button>
        </div>
      )}

      {/* The year's designation memos. Shown even before any official is
          assigned: the memo usually comes first. */}
      {academicYear && (
        <OrgMemosCard
          scope="university-officials"
          title="University Officials Memos & Special Orders"
          academicYear={academicYear}
          canEdit={canEdit}
          onToast={(message, tone) =>
            tone === "error" ? setError(message) : setSuccess(message)
          }
          onChanged={() => loadMemos(academicYear)}
        />
      )}

      {/* ── Unified Context & Filter Toolbar ────────────────────── */}
      {academicYear && (
        <div className="rounded-2xl bg-white border border-line-subtle shadow-sm p-3.5 flex flex-wrap items-center gap-2.5">
          {!loading && assignments.length > 0 && (
            <div className="relative flex-1 min-w-[200px]">
              <FaSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-fg-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or seat..."
                aria-label="Search officials by name or seat"
                className="w-full pl-9 pr-8 py-2 text-sm border border-line rounded-xl bg-subtle/60 focus:bg-white focus:ring-2 focus:ring-secondary-100 focus:border-secondary-500 outline-none transition"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="touch-target absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-fg-muted hover:bg-muted hover:text-fg-3 transition"
                >
                  <FaTimes className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="officials-year" className="sr-only">
              Academic Year
            </label>
            <select
              id="officials-year"
              value={academicYear}
              onChange={(e) => {
                setAsOfDate(defaultAsOf(e.target.value, activeYear));
                setAcademicYear(e.target.value);
              }}
              className="rounded-xl border border-line bg-white px-3 py-2 text-sm text-fg-3 focus:outline-none focus:ring-2 focus:ring-secondary-100 focus:border-secondary-500 transition"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  AY {y}
                  {y === activeYear ? " (Active)" : ""}
                </option>
              ))}
            </select>

            {asOfOptions.length > 1 && (
              <>
                <label htmlFor="officials-as-of" className="sr-only">
                  Chart as of
                </label>
                <select
                  id="officials-as-of"
                  value={asOfDate}
                  onChange={(e) => setAsOfDate(e.target.value)}
                  className="rounded-xl border border-line bg-white px-3 py-2 text-sm text-fg-3 focus:outline-none focus:ring-2 focus:ring-secondary-100 focus:border-secondary-500 transition max-w-[230px]"
                >
                  {asOfOptions.map((o) => (
                    <option key={o.value || "opening"} value={o.value}>
                      As of: {o.label}
                    </option>
                  ))}
                </select>
              </>
            )}

            {!loading && assignments.length > 0 && (
              <>
                <label htmlFor="officials-office-filter" className="sr-only">
                  Filter by office
                </label>
                <select
                  id="officials-office-filter"
                  value={headerFilter}
                  onChange={(e) => setHeaderFilter(e.target.value)}
                  className="rounded-xl border border-line bg-white px-3 py-2 text-sm text-fg-3 focus:outline-none focus:ring-2 focus:ring-secondary-100 focus:border-secondary-500 transition max-w-[220px]"
                >
                  <option value="all">All offices</option>
                  {activeHeaders.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </>
            )}

            {!loading && chart.byHeader.length > 1 && !hasActiveFilter && (
              <button
                type="button"
                onClick={toggleAllHeaders}
                className="touch-target px-3 py-2 rounded-xl text-xs font-medium text-secondary-700 hover:bg-secondary-50 transition whitespace-nowrap"
              >
                {allExpanded ? "Collapse all" : "Expand all"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Compact Summary Strip ───────────────────────────────── */}
      {!loading && (
        <div className="rounded-2xl bg-white border border-line-subtle shadow-sm px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <div className="flex items-baseline gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-fg-muted">
                Assigned
              </span>
              <span className="text-base font-bold text-fg tabular-nums">
                {chart.stats.filled}
              </span>
            </div>

            <div className="hidden sm:block h-4 w-px bg-line" aria-hidden="true" />

            <div className="flex items-baseline gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-fg-muted">
                Offices shown
              </span>
              <span className="text-base font-bold text-fg tabular-nums">
                {chart.byHeader.length}
              </span>
            </div>

            <div className="hidden sm:block h-4 w-px bg-line" aria-hidden="true" />

            {/* Seats by the holder's sex for the whole year (not the filtered
                view). The share of women is taken over seats whose holder's sex
                is recorded, so "not set" rows do not drag it down silently. */}
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-fg-muted">
                Female / Male
              </span>
              <span className="text-base font-bold text-fg tabular-nums">
                {yearSex.female} / {yearSex.male}
              </span>
              <span className="text-xs text-fg-muted tabular-nums">
                {sexTotalKnown > 0
                  ? `(${femalePct}% women)`
                  : "(No sex recorded yet)"}
                {yearSex.unspecified > 0 && ` · ${yearSex.unspecified} not set`}
              </span>
            </div>
          </div>

          {sexTotalKnown > 0 && (
            <div
              className="flex items-center gap-2.5 min-w-[150px] sm:w-44"
              aria-label={`Gender split: ${femalePct}% female, ${malePct}% male`}
            >
              <div className="h-2 flex-1 rounded-full bg-emphasis overflow-hidden flex">
                <div
                  className="h-full bg-series-female transition-all duration-300"
                  style={{ width: `${femalePct}%` }}
                  title={`Female: ${yearSex.female} (${femalePct}%)`}
                />
                <div
                  className="h-full bg-series-male transition-all duration-300"
                  style={{ width: `${malePct}%` }}
                  title={`Male: ${yearSex.male} (${malePct}%)`}
                />
              </div>
              <span className="text-xs font-medium text-fg-muted tabular-nums shrink-0">
                {femalePct}% F
              </span>
            </div>
          )}
        </div>
      )}

      {/* ── Org chart ───────────────────────────────────────────── */}
      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-16 rounded-2xl bg-white border border-line-subtle shadow-sm animate-pulse"
            />
          ))}
        </div>
      ) : assignments.length > 0 && chart.byHeader.length === 0 ? (
        <div className="rounded-2xl bg-white border border-line-subtle shadow-sm px-6 py-10 text-center space-y-3">
          <div className="mx-auto h-10 w-10 rounded-xl bg-subtle flex items-center justify-center text-fg-muted">
            <FaSearch className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-fg">
              No officials match your filter
            </p>
            <p className="text-xs text-fg-muted mt-1">
              {search.trim()
                ? `No seat or official matched “${search.trim()}”.`
                : "No assigned officials in the selected office."}
            </p>
          </div>
          <Button
            variant="secondary"
            type="button"
            onClick={() => {
              setSearch("");
              setHeaderFilter("all");
            }}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <>
          {chart.byHeader.map(({ header, seats }) => (
            <HeaderCard
              key={header}
              header={header}
              seats={seats}
              expanded={Boolean(expanded[header] || hasActiveFilter)}
              onToggle={() => toggleHeader(header)}
              onEdit={openEdit}
              onVacate={handleVacate}
              onReplace={openReplace}
              onSync={handleSync}
              isCoordinator={isCoordinator || isArchived}
            />
          ))}

          <UnlistedCard />
        </>
      )}

      <OfficialModal
        open={modalOpen}
        mode={modalMode}
        onClose={closeModal}
        onSubmit={handleSubmit}
        onFormChange={changeModalForm}
        form={modalForm}
        positionSuggestions={positionSuggestions}
        loading={modalLoading}
        error={modalError}
        offices={offices}
        includeInactiveOffices={includeInactiveOffices}
        onToggleInactiveOffices={setIncludeInactiveOffices}
        canAddOffice={canEdit}
        onAddOffice={handleAddOffice}
        assignedCounts={officeCounts}
        officeBusy={officeBusy}
        memos={memos}
      />
      <VacateModal
        open={Boolean(vacating)}
        official={vacating}
        academicYear={academicYear}
        memos={memos}
        onClose={() => setVacating(null)}
        onSubmit={submitVacate}
        loading={vacateLoading}
        error={vacateError}
      />
      <ActionToast toast={toast} onClose={hideToast} />
    </div>
  );
}
