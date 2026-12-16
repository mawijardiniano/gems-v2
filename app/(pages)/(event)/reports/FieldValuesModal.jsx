"use client";

import { useEffect, useMemo, useState } from "react";
import { FaExclamationTriangle, FaSearch } from "react-icons/fa";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { DASH } from "@/data/lib/customReports";

/**
 * "Only include…" for one field of the Custom Report Builder: lists the
 * values the field takes under the current filters, with how many records
 * hold each, and keeps the ticked ones. Nothing ticked means every value.
 *
 * `loadValues()` resolves to { values: [{ value, count }], truncated }.
 * `onApply(list)` receives the ticked values ([] clears the filter).
 */
export default function FieldValuesModal({ field, selected = [], loadValues, onApply, onClose }) {
  const [state, setState] = useState({ loading: true, error: "", values: [], truncated: false });
  const [ticked, setTicked] = useState(() => new Set(selected));
  const [query, setQuery] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const result = await loadValues();
        if (!active) return;
        /* A saved choice the data no longer holds stays listed, at 0. */
        const values = [...(result.values || [])];
        for (const v of selected) {
          if (!values.some((o) => o.value === v)) values.push({ value: v, count: 0 });
        }
        setState({ loading: false, error: "", values, truncated: Boolean(result.truncated) });
      } catch (err) {
        if (active)
          setState({ loading: false, error: err.message || "Unable to load the values.", values: [], truncated: false });
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? state.values.filter((o) => o.value.toLowerCase().includes(q)) : state.values;
  }, [state.values, query]);

  const toggle = (value) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });

  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title={`Only include: ${field.label}`}
      description="Tick the values to keep. Leave all unticked to include every value."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} className="rounded-lg">
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => onApply(state.values.map((o) => o.value).filter((v) => ticked.has(v)))}
            disabled={state.loading}
            className="rounded-lg"
          >
            Apply
          </Button>
        </>
      }
    >
      {state.loading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-8 rounded-lg bg-subtle animate-pulse" />
          ))}
        </div>
      ) : state.error ? (
        <p className="flex items-center gap-2 text-sm text-danger">
          <FaExclamationTriangle size={12} /> {state.error}
        </p>
      ) : state.values.length === 0 ? (
        <p className="text-sm text-fg-muted">No records match the current filters.</p>
      ) : (
        <div className="space-y-3">
          {state.values.length > 8 && (
            <div className="relative">
              <FaSearch size={11} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search values…"
                aria-label={`Search ${field.label} values`}
                className="w-full rounded-lg border border-line py-2 pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500"
              />
            </div>
          )}
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setTicked(new Set(shown.map((o) => o.value)))}
              className="rounded-md border border-line px-2.5 py-1 font-medium text-fg-4 hover:bg-subtle"
            >
              Tick all shown
            </button>
            <button
              type="button"
              onClick={() => setTicked(new Set())}
              className="rounded-md border border-line px-2.5 py-1 font-medium text-fg-4 hover:bg-subtle"
            >
              Untick all
            </button>
            <span className="text-fg-muted">{ticked.size} ticked</span>
          </div>
          <ul className="max-h-72 space-y-1 overflow-y-auto">
            {shown.map((o) => (
              <li key={o.value}>
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-subtle">
                  <span className="flex min-w-0 items-center gap-2">
                    <input
                      type="checkbox"
                      className="accent-secondary-600"
                      checked={ticked.has(o.value)}
                      onChange={() => toggle(o.value)}
                    />
                    <span className="truncate text-sm text-fg-2">
                      {o.value === DASH ? "(blank)" : o.value}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-fg-muted">
                    {o.count.toLocaleString("en-US")}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {state.truncated && (
            <p className="text-xs text-fg-muted">
              Counted from the first records only; narrow the filters for exact counts.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
