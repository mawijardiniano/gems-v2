"use client";

/*
 * Pill / segmented tab bar used inside a project's expanded details — shared by the
 * GAD monitoring page and the office-managed ProjectWorkspace (Research &
 * Extension / Academic).
 *
 * High-contrast design: light gray container + white inactive pills + solid
 * rose active pill, with icons and count badges. The row scrolls sideways
 * instead of wrapping on narrow screens.
 */

import {
  FaCalendarAlt,
  FaChartBar,
  FaCheckCircle,
  FaFileAlt,
  FaFlag,
  FaLink,
  FaWallet,
} from "react-icons/fa";

/* Fallback icons per tab key so callers don't have to pass icons. */
const TAB_ICONS = {
  overview: FaFileAlt,
  details: FaFileAlt,
  approval: FaCheckCircle,
  milestones: FaFlag,
  events: FaCalendarAlt,
  budget: FaWallet,
  accomplishment: FaChartBar,
  linkedEvents: FaLink,
};

/* Tab and panel ids for a caller that passes `idPrefix`; panels use
   `tabPanelId` to point back with aria-labelledby. */
export const tabButtonId = (idPrefix, key) => `${idPrefix}-tab-${key}`;
export const tabPanelId = (idPrefix, key) => `${idPrefix}-panel-${key}`;

/* Optional, so existing callers render exactly as before:
   - idPrefix: wires each tab to its panel (id / aria-controls) and gives the
     row roving focus — Arrow keys move, Home/End jump.
   - tab.shortLabel: shown instead of the label below the `sm` breakpoint.
   - tab.step: a step number shown in a circle in place of the icon.
   - variant "quiet": the active pill without its coloured drop shadow. */
export default function DetailTabs({
  tabs = [],
  active,
  onChange,
  className = "",
  idPrefix = "",
  variant = "default",
}) {
  const activeShadow =
    variant === "quiet" ? "shadow-sm" : "shadow-md shadow-secondary-200";

  const onKeyDown = (event, index) => {
    if (!idPrefix || tabs.length === 0) return;
    const last = tabs.length - 1;
    const next = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const key = tabs[next].key;
    onChange(key);
    document.getElementById(tabButtonId(idPrefix, key))?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label="Project sections"
      className={`flex gap-1.5 overflow-x-auto rounded-2xl border border-line bg-muted/80 p-1.5 ${className}`}
    >
      {tabs.map((tab, index) => {
        const isActive = active === tab.key;
        const Icon = tab.icon || TAB_ICONS[tab.key] || null;
        const wiring = idPrefix
          ? {
              id: tabButtonId(idPrefix, tab.key),
              "aria-controls": tabPanelId(idPrefix, tab.key),
              tabIndex: isActive ? 0 : -1,
              onKeyDown: (event) => onKeyDown(event, index),
            }
          : {};

        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.key)}
            {...wiring}
            className={`whitespace-nowrap inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary-500 focus-visible:ring-offset-1 ${
              isActive
                ? `border-secondary-600 bg-secondary-600 text-white ${activeShadow}`
                : "border-line bg-white text-fg-4 shadow-sm hover:border-secondary-300 hover:bg-secondary-50/60 hover:text-secondary-700"
            }`}
          >
            {typeof tab.step === "number" ? (
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold leading-none ${
                  isActive ? "bg-white/25 text-white" : "bg-muted text-fg-4"
                }`}
                aria-hidden="true"
              >
                {tab.step}
              </span>
            ) : Icon && (
              <Icon
                className={`h-3.5 w-3.5 shrink-0 ${
                  isActive ? "text-white" : "text-fg-muted"
                }`}
              />
            )}
            {tab.shortLabel ? (
              <>
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </>
            ) : (
              tab.label
            )}
            {typeof tab.count === "number" && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-bold leading-none ${
                  isActive
                    ? "bg-white/25 text-white"
                    : "bg-muted text-fg-4"
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
