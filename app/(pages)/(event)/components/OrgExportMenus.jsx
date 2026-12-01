"use client";

import { useEffect, useId, useRef, useState } from "react";
import { FaChevronDown, FaDownload, FaChartBar, FaSpinner } from "react-icons/fa";

/**
 * The Download and Quick reports menus on the organizational-structure pages
 * (University Officials, GFPS, GAD Coordinators).
 *
 * Every item is a report URL built by the page from what is on screen (the
 * academic year, the memo picked, the chart date), so nothing has to be filled
 * in. Files are fetched and saved the same way as on the Reports page; a
 * refused or failed download shows the server's message through `onError`.
 */

/** Fetches a report and saves it under the server's filename (or `fallback`). */
export async function downloadReport(url, fallback) {
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      body.message ||
        body.error ||
        (res.status === 403 ? "You do not have access to this report." : "Could not generate the report."),
    );
  }
  const blob = await res.blob();
  const disposition = res.headers.get("content-disposition") || "";
  const name = (disposition.split("filename=")[1] || fallback || "report").replace(/"/g, "");
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);
}

const KIND_BADGE = {
  pdf: { text: "PDF", cls: "bg-danger-subtle text-danger" },
  xlsx: { text: "XLS", cls: "bg-success-subtle text-success" },
  report: { text: "R", cls: "bg-secondary-50 text-secondary-700" },
};

/**
 * One dropdown.
 * @param {{ label: string, icon: "download"|"report", context?: string,
 *           groups: Array<{ heading?: string, items: Array<{ key, label, description, url, kind, filename? }> }>,
 *           onError?: (message: string) => void, onDone?: (label: string) => void }} props
 */
function ExportMenu({ label, icon, context, groups, onError, onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const wrapRef = useRef(null);
  const menuId = useId();
  const visible = groups.map((g) => ({ ...g, items: g.items.filter(Boolean) })).filter((g) => g.items.length);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !wrapRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const run = async (item) => {
    setBusy(item.key);
    try {
      await downloadReport(item.url, item.filename);
      setOpen(false);
      onDone?.(item.label);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy("");
    }
  };

  if (!visible.length) return null;
  const Icon = icon === "report" ? FaChartBar : FaDownload;

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-secondary-200 bg-secondary-50 text-secondary-700 hover:bg-secondary-100 transition font-semibold text-sm"
      >
        <Icon className="h-3.5 w-3.5" />
        {label}
        <FaChevronDown className={`h-3 w-3 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          className="absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-white shadow-lg p-1.5"
        >
          {context && <p className="px-2.5 pt-1.5 pb-1 text-xs text-fg-muted">{context}</p>}
          {visible.map((g, gi) => (
            <div key={g.heading || gi} className={gi ? "border-t border-line-subtle mt-1 pt-1" : ""}>
              {g.heading && (
                <p className="px-2.5 pt-1.5 pb-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-fg-muted">
                  {g.heading}
                </p>
              )}
              {g.items.map((item) => {
                const badge = KIND_BADGE[item.kind] || KIND_BADGE.report;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="menuitem"
                    disabled={Boolean(busy)}
                    onClick={() => run(item)}
                    className="w-full grid grid-cols-[24px_minmax(0,1fr)] gap-x-2.5 items-start text-left px-2.5 py-2 rounded-lg hover:bg-secondary-50 focus-visible:bg-secondary-50 outline-none disabled:opacity-60"
                  >
                    <span className={`row-span-2 h-6 w-6 rounded-md grid place-items-center text-[9.5px] font-bold ${badge.cls}`}>
                      {busy === item.key ? <FaSpinner className="h-3 w-3 animate-spin" /> : badge.text}
                    </span>
                    <span className="text-sm font-semibold text-fg">{item.label}</span>
                    <span className="text-xs text-fg-muted">{item.description}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** The Download menu: the page's own data as PDF or Excel. */
export function DownloadMenu(props) {
  return <ExportMenu label="Download" icon="download" {...props} />;
}

/** The Quick reports menu: related reports for what is on screen. */
export function QuickReportsMenu(props) {
  return <ExportMenu label="Quick reports" icon="report" {...props} />;
}
