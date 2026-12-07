"use client";

import React, { useEffect, useState } from "react";
import axios from "axios";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { APP_TIME_ZONE } from "@/data/lib/appTime";
import { formatPeso } from "@/data/lib/money";
import { PLAN_FIELD_LABELS } from "@/data/lib/projectAccess";

/* Budget rows follow the viewer's budget visibility. */
const BUDGET_FIELDS = ["gad_budget", "source_budget"];

const whenFormat = new Intl.DateTimeFormat("en-PH", {
  timeZone: APP_TIME_ZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/* One logged value as text: lists joined, the budget as pesos, nothing as "—". */
function showValue(field, value) {
  if (value === null || value === undefined || value === "") return "—";
  if (field === "gad_budget") return formatPeso(Number(value) || 0);
  if (Array.isArray(value)) {
    const items = value
      .map((v) => (v && typeof v === "object" ? JSON.stringify(v) : String(v ?? "")))
      .filter((v) => v.trim());
    return items.length ? items.join("; ") : "—";
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

const label = (field) => PLAN_FIELD_LABELS[field] || field;

/* The entries, read from the activity log (GET /api/project/:id/history).
   Mounted only while the dialog is open, so each opening fetches afresh. */
function ChangeHistoryList({ projectId, canSeeBudget }) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    axios
      .get(`/api/project/${projectId}/history`, { withCredentials: true })
      .then((res) => {
        if (!cancelled) setEntries(res.data?.data || []);
      })
      .catch((err) => {
        if (cancelled) return;
        setEntries([]);
        setError(err?.response?.data?.error || "Unable to load the change history.");
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const visible = (entries || [])
    .map((entry) => {
      if (entry.kind === "edited") {
        const changes = entry.changes.filter(
          (c) => canSeeBudget || !BUDGET_FIELDS.includes(c.field),
        );
        return changes.length ? { ...entry, changes } : null;
      }
      if (entry.kind === "edited-no-values") {
        const fields = entry.fields.filter(
          (f) => canSeeBudget || !BUDGET_FIELDS.includes(f),
        );
        return fields.length ? { ...entry, fields } : null;
      }
      return entry;
    })
    .filter(Boolean);

  if (entries === null) {
    return <div className="h-10 rounded-lg bg-subtle animate-pulse" />;
  }
  if (error) return <p className="text-sm text-danger">{error}</p>;
  if (visible.length === 0) {
    return <p className="text-sm text-fg-muted">No plan changes recorded.</p>;
  }

  return (
    <ol className="space-y-4">
      {visible.map((entry) => (
        <li key={entry.id} className="border-l-2 border-line pl-3 space-y-1.5">
          <p className="text-xs text-fg-muted">
            {entry.at ? whenFormat.format(new Date(entry.at)) : "Unknown date"}
            {" · "}
            <span className="font-medium text-fg-3">{entry.by}</span>
            {entry.kind === "edited" && entry.gpbStatus && entry.gpbStatus !== "draft" && (
              <span className="ml-1.5 rounded-full bg-warning-subtle px-2 py-0.5 text-[11px] font-medium text-warning">
                after GPB {entry.gpbStatus}
              </span>
            )}
          </p>

          {entry.kind === "created" && (
            <p className="text-sm text-fg-3">Project added to the GPB.</p>
          )}

          {entry.kind === "edited" && (
            <ul className="space-y-2">
              {entry.changes.map((change) => (
                <li key={change.field} className="text-sm">
                  <span className="font-medium text-fg-3">{label(change.field)}</span>
                  <dl className="mt-0.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5">
                    <dt className="text-xs text-fg-muted pt-0.5">Before</dt>
                    <dd className="break-words text-fg-muted">
                      {showValue(change.field, change.before)}
                    </dd>
                    <dt className="text-xs text-fg-muted pt-0.5">After</dt>
                    <dd className="break-words text-fg">
                      {showValue(change.field, change.after)}
                    </dd>
                  </dl>
                </li>
              ))}
            </ul>
          )}

          {entry.kind === "edited-no-values" && (
            <p className="text-sm text-fg-3">
              Changed {entry.fields.map(label).join(", ")}
              <span className="text-fg-muted"> (old values were not recorded)</span>
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

/* A project's plan change history: who changed which plan field, from what to
   what. Opened from the History button on the GPB page's project rows and on
   Project Monitoring's Project Information card. */
export default function ChangeHistoryModal({
  open,
  onClose,
  projectId,
  projectTitle = "",
  canSeeBudget = false,
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Change History"
      description={projectTitle || undefined}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="max-h-[60vh] overflow-y-auto -mx-1 px-1">
        {open && projectId && (
          <ChangeHistoryList projectId={projectId} canSeeBudget={canSeeBudget} />
        )}
      </div>
    </Modal>
  );
}
