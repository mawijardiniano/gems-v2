"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { FaUserFriends, FaEdit, FaPlus, FaTrash, FaArrowUp, FaArrowDown } from "react-icons/fa";
import OrgMemosCard from "../components/OrgMemosCard";
import PrintGadCoordinators from "../components/Print/PrintGadCoordinators";
import { DownloadMenu, QuickReportsMenu } from "../components/OrgExportMenus";
import { canViewGpbReports } from "@/data/lib/roleAccess";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import ActionToast, { useActionToast } from "@/components/ActionToast";
import { useConfirm } from "@/components/ui/useConfirm";
import { COLLEGES } from "@/data/lib/colleges";
import {
  OFFICIAL_SEX_VALUES,
  OFFICIAL_SEX_LABELS,
  normalizeOfficialSex,
} from "@/data/lib/universityOfficialsMerge";

const blankRow = () => ({ unit: "", name: "", designation: "GAD Coordinator", sex: "unspecified" });

/**
 * GAD Coordinators per academic year, typed by hand from the designation memo.
 *
 * This roster is separate from login accounts: a person listed here does not
 * need an account, and the "GAD Coordinator" role in Manage Role is not read
 * here. Editors (Admin, GAD Focal Person) change the active year; everyone
 * else, and every past year, is read-only.
 */
export default function GadCoordinatorsContent() {
  const role = useSelector((state) => state.auth.role);
  const { toast, show: showToast, hide: hideToast } = useActionToast();
  const { confirm, confirmDialog } = useConfirm();

  const [academicYear, setAcademicYear] = useState("");
  const [yearOptions, setYearOptions] = useState([]);
  const [activeYear, setActiveYear] = useState("");
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const isArchived = Boolean(activeYear && academicYear && academicYear !== activeYear);
  /* Same editors the server allows (ORG_STRUCTURE_EDITOR_ROLES), so no other
     role sees an Edit button that only ends in "Forbidden". */
  const isEditor = ["admin", "gad focal person"].includes(String(role || "").toLowerCase());
  const canEdit = isEditor && !isArchived;
  /* Index of the member being edited on its own, or null when the modal holds
     the whole roster. */
  const [editIndex, setEditIndex] = useState(null);
  /* Print, Download and Quick reports: the roles that may download reports
     (every role that can open this page today). */
  const canExport = canViewGpbReports(role);
  /* The memo in force (newest by effectivity), named on the printout. */
  const [memoInForce, setMemoInForce] = useState(null);
  const loadMemoInForce = useCallback(async (year) => {
    if (!year) return;
    try {
      const res = await fetch(
        `/api/org-issuances?scope=gad-coordinators&academic_year=${encodeURIComponent(year)}`,
      );
      const json = await res.json().catch(() => ({}));
      setMemoInForce(res.ok && Array.isArray(json.data) ? json.data[0] || null : null);
    } catch {
      setMemoInForce(null);
    }
  }, []);
  useEffect(() => {
    loadMemoInForce(academicYear);
  }, [academicYear, loadMemoInForce]);
  /* Report routes take the academic year's first year: "2026-2027" -> 2026. */
  const reportYear = academicYear ? Number(academicYear.slice(0, 4)) : null;

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/university-officials/years");
        const data = await res.json();
        const years = Array.isArray(data.data) ? data.data : [];
        if (data.active_year) setActiveYear(data.active_year);
        const requested = new URLSearchParams(window.location.search).get("ay");
        const initial =
          (requested && years.includes(requested) && requested) ||
          data.active_year ||
          years[0] ||
          "";
        setYearOptions(years.length ? years : initial ? [initial] : []);
        if (initial) setAcademicYear(initial);
        else setLoading(false);
      } catch {
        setLoading(false);
      }
    })();
  }, []);

  const fetchRoster = useCallback(async (year) => {
    if (!year) return [];
    const res = await fetch(`/api/gad-coordinators?academic_year=${encodeURIComponent(year)}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) throw new Error(json.error || "Failed to load coordinators");
    return Array.isArray(json.data?.members) ? json.data.members : [];
  }, []);

  const load = useCallback(async () => {
    if (!academicYear) return;
    setLoading(true);
    setLoadError("");
    try {
      setMembers(await fetchRoster(academicYear));
    } catch (err) {
      setLoadError(err.message || "Failed to load coordinators");
      setMembers([]);
    } finally {
      setLoading(false);
    }
  }, [academicYear, fetchRoster]);

  useEffect(() => {
    load();
  }, [load]);

  const sexCount = useMemo(() => {
    const c = { female: 0, male: 0, unspecified: 0 };
    members.forEach((m) => {
      c[normalizeOfficialSex(m.sex)] += 1;
    });
    return c;
  }, [members]);

  const toRow = (m) => ({
    unit: m.unit || "",
    name: m.name || "",
    designation: m.designation || "",
    sex: normalizeOfficialSex(m.sex),
  });

  const openRowEditor = (i) => {
    setEditIndex(i);
    setRows([toRow(members[i])]);
    setFormError("");
    setOpen(true);
  };

  /* Saves the whole roster as given; the API replaces the year's list. */
  const putRoster = async (list) => {
    const res = await fetch("/api/gad-coordinators", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ academic_year: academicYear, members: list }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) throw new Error(json.error || "Failed to save");
  };

  const removeMember = async (i) => {
    const m = members[i];
    const ok = await confirm({
      title: "Remove this coordinator?",
      message: `${m.name || m.unit || "This coordinator"} will be removed from the AY ${academicYear} roster.`,
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await putRoster(members.filter((_, idx) => idx !== i).map(toRow));
      showToast("Coordinator removed.", "success");
      load();
    } catch (err) {
      showToast(err.message || "Failed to remove", "error");
    }
  };

  const openEditor = (seed) => {
    setEditIndex(null);
    const source = seed ?? members;
    setRows(
      source.length
        ? source.map((m) => ({
            unit: m.unit || "",
            name: m.name || "",
            designation: m.designation || "",
            sex: normalizeOfficialSex(m.sex),
          }))
        : [blankRow()],
    );
    setFormError("");
    setOpen(true);
  };

  /* Seeds the editor from the closest earlier year that has a roster. Nothing
     is saved until the operator reviews the rows and presses Save. */
  const copyFromPrevious = async () => {
    const earlier = [...yearOptions].filter((y) => y < academicYear).sort((a, b) => b.localeCompare(a));
    for (const year of earlier) {
      try {
        const list = await fetchRoster(year);
        if (list.length) {
          openEditor(list);
          showToast(`Loaded ${list.length} coordinator(s) from AY ${year}. Review, then save.`, "success");
          return;
        }
      } catch {
        /* try the next year */
      }
    }
    showToast("No earlier year has a GAD Coordinators roster.", "error");
  };

  const setRow = (i, field, value) =>
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, [field]: value } : r)));
  const moveRow = (i, delta) =>
    setRows((prev) => {
      const j = i + delta;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const removeRow = (i) => setRows((prev) => prev.filter((_, idx) => idx !== i));

  const save = async () => {
    const kept = rows.filter((r) => r.unit.trim() || r.name.trim());
    if (editIndex !== null && kept.length === 0) {
      setFormError("Enter a college/office or a name, or use Remove instead.");
      return;
    }
    /* Editing one member: put it back in its place in the full roster. */
    const list =
      editIndex === null
        ? kept
        : members.map((m, idx) => (idx === editIndex ? kept[0] : toRow(m)));
    setSaving(true);
    setFormError("");
    try {
      await putRoster(list);
      setOpen(false);
      showToast(editIndex === null ? "GAD Coordinators saved." : "Coordinator updated.", "success");
      load();
    } catch (err) {
      setFormError(err.message || "Network error");
    } finally {
      setSaving(false);
    }
  };

  const field =
    "w-full border border-line-strong rounded-xl px-3.5 py-2.5 text-sm bg-white focus:ring-2 focus:ring-secondary-500 focus:border-secondary-500 outline-none transition";

  return (
    <div className="p-6 max-w-8xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-secondary-500 to-secondary-600 text-white shadow-lg shadow-secondary-200">
            <FaUserFriends className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-fg">GAD Coordinators</h1>
            <p className="text-sm text-fg-muted mt-0.5">
              Coordinators designated per college or office, per academic year
            </p>
            {academicYear && (
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <label htmlFor="coord-year" className="text-xs font-medium text-fg-muted">
                  Academic Year
                </label>
                <select
                  id="coord-year"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-fg-3 focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      AY {y}
                      {y === activeYear ? " (Active)" : ""}
                    </option>
                  ))}
                </select>
                {isArchived ? (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-secondary-50 text-secondary-700 border border-secondary-200">
                    Archived
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-success-subtle text-success border border-success-border">
                    Active
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        {academicYear && (canEdit || canExport) && (
          <div className="flex flex-wrap items-center gap-3">
            {canExport && (
              <>
                <PrintGadCoordinators
                  members={members}
                  academicYear={academicYear}
                  memo={memoInForce}
                />
                <DownloadMenu
                  context={`The list on screen: AY ${academicYear}`}
                  onError={(message) => showToast(message, "error")}
                  groups={[
                    {
                      items: members.length
                        ? [
                            {
                              key: "pdf",
                              kind: "pdf",
                              label: "Coordinators (PDF)",
                              description: "Unit, name, designation, sex, with totals",
                              url: `/api/reports/gad-coordinators?year=${reportYear}&format=pdf`,
                            },
                            {
                              key: "xlsx",
                              kind: "xlsx",
                              label: "Coordinators (Excel)",
                              description: "One row per coordinator, plus a Summary sheet",
                              url: `/api/reports/gad-coordinators?year=${reportYear}&format=xlsx`,
                            },
                          ]
                        : [],
                    },
                  ]}
                />
                <QuickReportsMenu
                  onError={(message) => showToast(message, "error")}
                  groups={[
                    {
                      heading: `AY ${academicYear}`,
                      items: [
                        members.length && {
                          key: "sex",
                          kind: "report",
                          label: "Coordinators by Sex",
                          description: "Female / male per designation and unit, % women",
                          url: `/api/reports/gad-coordinators-sex?year=${reportYear}`,
                        },
                        {
                          key: "coverage",
                          kind: "report",
                          label: "Coverage Check",
                          description: "Colleges without a coordinator, alternates, sex not set",
                          url: `/api/reports/gad-coordinators-coverage?year=${reportYear}`,
                        },
                        {
                          key: "memos",
                          kind: "report",
                          label: "Memo List",
                          description: "Every memo of the year: dates, subject, scanned copy",
                          url: `/api/reports/org-memo-list?scope=gad-coordinators&year=${reportYear}`,
                        },
                      ],
                    },
                  ]}
                />
              </>
            )}
            {canEdit && !loading && members.length === 0 && (
              <button
                type="button"
                onClick={copyFromPrevious}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-secondary-50 text-secondary-700 border border-secondary-200 rounded-xl hover:bg-secondary-100 transition font-medium text-sm"
              >
                Copy from previous year
              </button>
            )}
            {canEdit && (
              <Button variant="primary" onClick={() => openEditor()}>
                {members.length ? <FaEdit className="h-3.5 w-3.5" /> : <FaPlus className="h-3.5 w-3.5" />}
                {members.length ? "Edit coordinators" : "Add coordinators"}
              </Button>
            )}
          </div>
        )}
      </div>

      {isArchived && (
        <div className="p-4 rounded-xl border border-secondary-200 bg-secondary-50 text-secondary-700 text-sm">
          Viewing archived AY {academicYear} — read-only. Switch to AY {activeYear} to make changes.
        </div>
      )}

      {academicYear && (
        <OrgMemosCard
          scope="gad-coordinators"
          title="GAD Coordinators Memos & Special Orders"
          academicYear={academicYear}
          canEdit={canEdit}
          onToast={showToast}
          onChanged={() => loadMemoInForce(academicYear)}
        />
      )}

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 rounded-xl bg-white border border-line-subtle animate-pulse" />
          ))}
        </div>
      ) : loadError ? (
        <p className="p-4 rounded-xl border border-danger-border bg-danger-subtle text-danger text-sm">{loadError}</p>
      ) : members.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-white p-8 text-center text-sm text-fg-muted">
          No GAD Coordinators recorded for AY {academicYear}.
        </div>
      ) : (
        <div className="rounded-2xl border border-line-subtle bg-white overflow-hidden">
          <div className="px-5 py-3 border-b border-line-subtle text-xs text-fg-muted tabular-nums">
            {members.length} coordinator(s) · {sexCount.female} female / {sexCount.male} male
            {sexCount.unspecified > 0 && ` · ${sexCount.unspecified} not set`}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-subtle text-left text-xs uppercase tracking-wider text-fg-muted">
                <tr>
                  <th className="px-5 py-2.5 font-medium">College / Office</th>
                  <th className="px-5 py-2.5 font-medium">Name</th>
                  <th className="px-5 py-2.5 font-medium">Designation</th>
                  <th className="px-5 py-2.5 font-medium">Sex</th>
                  {canEdit && <th className="px-5 py-2.5 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {members.map((m, i) => (
                  <tr key={m._id}>
                    <td className="px-5 py-2.5 text-fg-2">{m.unit || "—"}</td>
                    <td className="px-5 py-2.5 text-fg font-medium">{m.name || <span className="text-fg-muted font-normal">Vacant</span>}</td>
                    <td className="px-5 py-2.5 text-fg-3">{m.designation || "—"}</td>
                    <td className="px-5 py-2.5 text-fg-3">
                      {m.sex && m.sex !== "unspecified" ? OFFICIAL_SEX_LABELS[m.sex] : "—"}
                    </td>
                    {canEdit && (
                      <td className="px-5 py-1.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openRowEditor(i)}
                          aria-label={`Edit ${m.name || m.unit || "coordinator"}`}
                          title="Edit"
                          className="touch-target p-2 rounded-lg text-fg-muted hover:text-secondary-700 hover:bg-secondary-50 transition-colors"
                        >
                          <FaEdit className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeMember(i)}
                          aria-label={`Remove ${m.name || m.unit || "coordinator"}`}
                          title="Remove"
                          className="touch-target p-2 rounded-lg text-fg-muted hover:text-danger hover:bg-danger-subtle transition-colors"
                        >
                          <FaTrash className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        busy={saving}
        size="lg"
        title={editIndex === null ? "GAD Coordinators" : "Edit coordinator"}
        description={
          editIndex === null
            ? `Roster for AY ${academicYear}, as listed on the memo`
            : `AY ${academicYear}, as listed on the memo`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </>
        }
      >
        <datalist id="coord-units">
          {COLLEGES.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <div className="space-y-3">
          {editIndex === null && (
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-fg-3">
              Coordinators{" "}
              <span className="font-normal text-fg-muted tabular-nums">({rows.length})</span>
            </p>
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, blankRow()])}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary-600 hover:text-secondary-700"
            >
              <FaPlus className="h-3 w-3" />
              Add coordinator
            </button>
          </div>
          )}

          {rows.length === 0 && (
            <p className="text-sm text-fg-muted border border-dashed border-line rounded-xl px-4 py-6 text-center">
              No coordinators yet. Use “Add coordinator” to start the list.
            </p>
          )}

          {rows.map((r, i) => (
            <div key={i} className="border border-line rounded-xl bg-white overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-4 py-2 bg-subtle border-b border-line-subtle">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-full bg-secondary-100 text-secondary-700 text-xs font-semibold tabular-nums">
                    {i + 1}
                  </span>
                  <span className="text-sm font-medium text-fg-2 truncate">
                    {r.name.trim() || r.unit.trim() || "New coordinator"}
                  </span>
                </div>
                {editIndex === null && (
                <div className="flex items-center gap-0.5 shrink-0">
                  <button type="button" onClick={() => moveRow(i, -1)} disabled={i === 0} aria-label="Move up" title="Move up" className="touch-target p-2 rounded-lg text-fg-muted hover:text-fg-3 hover:bg-muted transition-colors disabled:opacity-30 disabled:pointer-events-none">
                    <FaArrowUp className="h-3 w-3" />
                  </button>
                  <button type="button" onClick={() => moveRow(i, 1)} disabled={i === rows.length - 1} aria-label="Move down" title="Move down" className="touch-target p-2 rounded-lg text-fg-muted hover:text-fg-3 hover:bg-muted transition-colors disabled:opacity-30 disabled:pointer-events-none">
                    <FaArrowDown className="h-3 w-3" />
                  </button>
                  <button type="button" onClick={() => removeRow(i)} aria-label="Remove coordinator" title="Remove" className="touch-target p-2 rounded-lg text-fg-muted hover:text-danger hover:bg-danger-subtle transition-colors">
                    <FaTrash className="h-3 w-3" />
                  </button>
                </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4">
                <div className="sm:col-span-2">
                  <label htmlFor={`coord-unit-${i}`} className="block text-xs font-medium text-fg-muted mb-1">
                    College / Office
                  </label>
                  <input
                    id={`coord-unit-${i}`}
                    list="coord-units"
                    value={r.unit}
                    maxLength={200}
                    onChange={(e) => setRow(i, "unit", e.target.value)}
                    placeholder="Pick a college or type an office"
                    className={field}
                  />
                </div>
                <div>
                  <label htmlFor={`coord-name-${i}`} className="block text-xs font-medium text-fg-muted mb-1">
                    Full name
                  </label>
                  <input
                    id={`coord-name-${i}`}
                    value={r.name}
                    maxLength={200}
                    onChange={(e) => setRow(i, "name", e.target.value)}
                    placeholder="e.g. Dr. Maria Santos"
                    className={field}
                  />
                </div>
                <div>
                  <label htmlFor={`coord-desig-${i}`} className="block text-xs font-medium text-fg-muted mb-1">
                    Designation
                  </label>
                  <input
                    id={`coord-desig-${i}`}
                    value={r.designation}
                    maxLength={200}
                    onChange={(e) => setRow(i, "designation", e.target.value)}
                    placeholder="e.g. GAD Coordinator"
                    className={field}
                  />
                </div>
                <div className="sm:col-span-2">
                  <span id={`coord-sex-${i}`} className="block text-xs font-medium text-fg-muted mb-1">
                    Sex
                  </span>
                  <div role="radiogroup" aria-labelledby={`coord-sex-${i}`} className="inline-flex rounded-xl border border-line-strong p-0.5 bg-subtle">
                    {OFFICIAL_SEX_VALUES.map((v) => {
                      const selected = r.sex === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setRow(i, "sex", v)}
                          className={`px-3.5 py-1.5 text-sm rounded-lg transition-colors ${
                            selected
                              ? "bg-white text-secondary-700 font-medium shadow-sm"
                              : "text-fg-4 hover:text-fg-2"
                          }`}
                        >
                          {v === "unspecified" ? "Not set" : OFFICIAL_SEX_LABELS[v]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ))}

          {editIndex === null && rows.length > 0 && (
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, blankRow()])}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm font-medium text-secondary-600 border border-dashed border-secondary-200 rounded-xl hover:bg-secondary-50 transition-colors"
            >
              <FaPlus className="h-3 w-3" />
              Add another coordinator
            </button>
          )}
          <p className="text-xs text-fg-muted">Entries with no college/office and no name are skipped when saving.</p>
          {formError && (
            <p className="text-sm text-danger bg-danger-subtle border border-danger-border rounded-xl px-3.5 py-2.5">
              {formError}
            </p>
          )}
        </div>
      </Modal>
      {confirmDialog}
      <ActionToast toast={toast} onClose={hideToast} />
    </div>
  );
}
