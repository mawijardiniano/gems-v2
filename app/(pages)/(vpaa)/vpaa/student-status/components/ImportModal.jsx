"use client";

import { useEffect, useState } from "react";
import { FiFileText } from "react-icons/fi";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import {
  IMPORT_STATUSES,
  SCHOLARSHIPS,
  downloadCsv,
  fetchJson,
  parseTermKey,
  termKey,
  termLabel,
} from "../lib/vpaaShared";
import { guessIdColumn, readListFile } from "../lib/parseList";

/* Tags a list of students (a scholarship office list, say) with one status.
   The file is read here; only the student IDs go to the server, which
   matches them, shows a preview, and on commit writes the matched rows. */

const MAX_IDS = 5000;
const PREVIEW_ROWS = 200;

const selectClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-100";

const RESULT = {
  matched: { label: "Matched", className: "bg-success-subtle text-success" },
  already: { label: "Already tagged", className: "bg-muted text-fg-3" },
  notfound: { label: "Not found", className: "bg-danger-subtle text-danger" },
};

export default function ImportModal({ open, terms, defaultTerm, onClose, onDone }) {
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("scholar");
  const [scholarship, setScholarship] = useState("");
  const [file, setFile] = useState(null);
  const [table, setTable] = useState(null);
  const [idCol, setIdCol] = useState(-1);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setTerm(termKey(defaultTerm));
    setStatus("scholar");
    setScholarship("");
    setFile(null);
    setTable(null);
    setIdCol(-1);
    setPreview(null);
    setError("");
  }, [open, defaultTerm]);

  /* Any change to what would be sent invalidates the preview. */
  const resetPreview = () => setPreview(null);

  const studentIds = () => {
    if (!table || idCol < 0) return [];
    const seen = new Set();
    const ids = [];
    for (const r of table.rows) {
      const id = String(r[idCol] || "").trim();
      if (id && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
    return ids;
  };

  const onFile = async (e) => {
    const f = e.target.files?.[0] || null;
    setFile(f);
    setTable(null);
    setIdCol(-1);
    resetPreview();
    setError("");
    if (!f) return;
    setBusy("read");
    try {
      const t = await readListFile(f);
      setTable(t);
      setIdCol(guessIdColumn(t.headers));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  };

  const body = (mode) => {
    const { school_year, semester } = parseTermKey(term);
    return JSON.stringify({
      mode,
      school_year,
      semester,
      status,
      ...(status === "scholar" && scholarship ? { scholarship_name: scholarship } : {}),
      studentIds: studentIds(),
    });
  };

  const runPreview = async () => {
    const ids = studentIds();
    if (ids.length === 0) return setError("No student IDs found in the chosen column.");
    if (ids.length > MAX_IDS)
      return setError(`The list has ${ids.length.toLocaleString()} IDs. Split it into files of up to ${MAX_IDS.toLocaleString()}.`);
    setBusy("preview");
    setError("");
    try {
      setPreview(await fetchJson("/api/vpaa/import", { method: "POST", body: body("preview") }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  };

  const commit = async () => {
    setBusy("commit");
    setError("");
    try {
      const res = await fetchJson("/api/vpaa/import", { method: "POST", body: body("commit") });
      onDone?.(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  };

  const downloadNotFound = () => {
    const rows = (preview?.rows || []).filter((r) => r.result === "notfound");
    downloadCsv(
      "not-found-student-ids.csv",
      ["Row", "Student ID"],
      rows.map((r) => [r.row, r.student_id]),
    );
  };

  const statusLabel = IMPORT_STATUSES.find((s) => s.value === status)?.label || status;
  const ids = table ? studentIds().length : 0;
  const ready = term && table && idCol >= 0;
  const working = Boolean(busy);

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy === "commit"}
      size="xl"
      title="Import status list"
      description="Upload a CSV or Excel list of student IDs, such as a scholarship office list."
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {preview?.notFound > 0 && (
              <Button variant="ghost" onClick={downloadNotFound} disabled={working}>
                Download not-found rows
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} disabled={busy === "commit"}>
              Cancel
            </Button>
            {preview ? (
              <Button onClick={commit} loading={busy === "commit"} disabled={working || !preview.matched}>
                Tag {preview.matched?.toLocaleString?.() ?? preview.matched} matched student{preview.matched === 1 ? "" : "s"}
              </Button>
            ) : (
              <Button onClick={runPreview} loading={busy === "preview"} disabled={!ready || working}>
                Preview
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {error && (
          <p role="alert" className="rounded-lg border border-red-100 bg-danger-subtle px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="vpaa-imp-term" className="text-sm font-medium text-fg-3">Term</label>
            <select
              id="vpaa-imp-term"
              className={selectClass}
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
                resetPreview();
              }}
            >
              {terms.map((t) => (
                <option key={termKey(t)} value={termKey(t)}>
                  {termLabel(t)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="vpaa-imp-status" className="text-sm font-medium text-fg-3">Set this status</label>
            <select
              id="vpaa-imp-status"
              className={selectClass}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                resetPreview();
              }}
            >
              {IMPORT_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          {status === "scholar" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="vpaa-imp-scholarship" className="text-sm font-medium text-fg-3">Scholarship</label>
              <select
                id="vpaa-imp-scholarship"
                className={selectClass}
                value={scholarship}
                onChange={(e) => {
                  setScholarship(e.target.value);
                  resetPreview();
                }}
              >
                <option value="">Not recorded</option>
                {SCHOLARSHIPS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-line-strong bg-subtle px-4 py-3">
          <FiFileText className="h-6 w-6 shrink-0 text-secondary-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-fg">{file ? file.name : "No file chosen"}</div>
            <div className="text-xs text-fg-muted">
              {busy === "read"
                ? "Reading…"
                : table
                  ? `${table.rows.length.toLocaleString()} rows · ${ids.toLocaleString()} unique student IDs`
                  : ".csv or .xlsx, first row = column names"}
            </div>
          </div>
          <label className="btn-secondary cursor-pointer">
            {file ? "Change file" : "Choose file"}
            <input type="file" accept=".csv,.xlsx" className="sr-only" onChange={onFile} disabled={working} />
          </label>
        </div>

        {table && (
          <div className="flex flex-col gap-1.5 sm:max-w-sm">
            <label htmlFor="vpaa-imp-col" className="text-sm font-medium text-fg-3">Student ID column</label>
            <select
              id="vpaa-imp-col"
              className={selectClass}
              value={idCol}
              onChange={(e) => {
                setIdCol(Number(e.target.value));
                resetPreview();
              }}
            >
              <option value={-1}>Choose a column…</option>
              {table.headers.map((h, i) => (
                <option key={i} value={i}>
                  {h}
                </option>
              ))}
            </select>
          </div>
        )}

        {preview && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-success-border bg-success-subtle px-4 py-3">
                <div className="text-xs text-success">Matched</div>
                <div className="text-xl font-bold text-success">{preview.matched.toLocaleString()}</div>
              </div>
              <div className="rounded-xl border border-line bg-subtle px-4 py-3">
                <div className="text-xs text-fg-3">Already tagged</div>
                <div className="text-xl font-bold text-fg">{preview.already.toLocaleString()}</div>
              </div>
              <div className="rounded-xl border border-red-100 bg-danger-subtle px-4 py-3">
                <div className="text-xs text-danger">Not found</div>
                <div className="text-xl font-bold text-danger">{preview.notFound.toLocaleString()}</div>
              </div>
            </div>
            <div className="max-h-72 overflow-auto rounded-xl border border-line-subtle">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-subtle text-left text-xs text-fg-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">Row</th>
                    <th scope="col" className="px-3 py-2 font-medium">Student ID</th>
                    <th scope="col" className="px-3 py-2 font-medium">Name</th>
                    <th scope="col" className="px-3 py-2 font-medium">College</th>
                    <th scope="col" className="px-3 py-2 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {(preview.rows || []).slice(0, PREVIEW_ROWS).map((r) => {
                    const res = RESULT[r.result] || RESULT.notfound;
                    return (
                      <tr key={`${r.row}-${r.student_id}`} className="border-t border-line-subtle">
                        <td className="px-3 py-2 text-fg-muted">{r.row}</td>
                        <td className="px-3 py-2 font-medium tabular-nums">{r.student_id}</td>
                        <td className="px-3 py-2">{r.name || "—"}</td>
                        <td className="px-3 py-2">{r.college || "—"}</td>
                        <td className="px-3 py-2">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${res.className}`}>{res.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-fg-muted">
              {(preview.rows || []).length > PREVIEW_ROWS && `Showing the first ${PREVIEW_ROWS} rows. `}
              Only matched students are tagged as {statusLabel} for {termLabel(parseTermKey(term))}.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
