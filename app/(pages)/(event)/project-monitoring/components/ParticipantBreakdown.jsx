"use client";

import { useMemo, useState } from "react";
import { Cell, Pie, PieChart, Tooltip } from "recharts";
import { CHART, SERIES } from "@/data/lib/chartColors";
import { FaChartPie } from "react-icons/fa";
import { getParticipantBreakdown } from "@/data/lib/accomplishmentSummary";
import { aggregateIndicatorProgress } from "@/data/lib/performanceTracking";
import ParticipantTargetProgress from "./ParticipantTargetProgress";

/* Fixed pixel size: ResponsiveContainer mis-measures inside flex rows and can both
   render nothing and spill out of the card, so the donut is drawn at a known size. */
const CHART_SIZE = 200;
const OUTER_RADIUS = 84;
const INNER_RADIUS = 56;

/* Colours mirror the event attendance insights so the same slice always reads the same way. */
const SEX_COLORS = {
  Female: SERIES.female,
  Male: SERIES.male,
  Unspecified: SERIES.slate,
};

const SECTOR_COLORS = {
  Student: SERIES.blue,
  Employee: SERIES.mint,
  Unspecified: SERIES.slate,
};

const TABS = [
  { key: "sex", label: "By Sex" },
  { key: "sector", label: "By Sector" },
];

const tooltipStyle = {
  borderRadius: 10,
  border: `1px solid ${CHART.tooltipBorder}`,
  boxShadow: "0 8px 24px rgba(0,0,0,0.10)",
  fontSize: 12,
};

const pct = (part, total) =>
  total > 0 ? Math.round((part / total) * 1000) / 10 : 0;

/**
 * Aggregated participation of every (non-cancelled) event linked to a project,
 * shown as a donut chart with a By Sex / By Sector switch.
 */
export default function ParticipantBreakdown({ project }) {
  const [tab, setTab] = useState("sex");

  const breakdown = useMemo(() => getParticipantBreakdown(project), [project]);

  /* Target vs Actual comes from the project's Performance Indicator / Target. */
  const indicatorProgress = useMemo(
    () => aggregateIndicatorProgress(project),
    [project],
  );

  /* When nothing is measurable, explain WHY so un-encoded rows are actionable. */
  const targetEmptyMessage = useMemo(() => {
    const c = indicatorProgress.classifications || {};
    if (!indicatorProgress.hasIndicators) {
      return "No Performance Indicator / Target encoded yet — add one in the GPB workspace.";
    }
    if (c.qualitative) {
      return "Indicator is qualitative (no numeric participant target) — edit it in the GPB to track Target vs Actual.";
    }
    if (c.percent) {
      return "Indicator declares a percentage target only — attendance cannot measure it.";
    }
    if (c.deliverables) {
      return "Indicator counts deliverables, not participants — track it through milestones.";
    }
    if (c.activities) {
      return "Indicator counts activities, not participants — track it through milestones.";
    }
    return "No participant target found in the Performance Indicator / Target.";
  }, [indicatorProgress]);

  const data = tab === "sex" ? breakdown.bySex : breakdown.bySector;
  const colors = tab === "sex" ? SEX_COLORS : SECTOR_COLORS;

  return (
    <section className="rounded-xl bg-white border border-line-subtle p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-fg-muted flex items-center gap-1.5">
          <FaChartPie className="h-3 w-3" />
          Participant Breakdown
        </p>
        <div className="inline-flex rounded-lg bg-muted p-0.5">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={tab === item.key}
              onClick={(e) => {
                e.stopPropagation();
                setTab(item.key);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                tab === item.key
                  ? "bg-white text-secondary-700 shadow-sm"
                  : "text-fg-muted hover:text-fg-3"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {breakdown.totalAttended === 0 ? (
        <p className="text-xs text-fg-muted italic">
          {breakdown.eventCount === 0
            ? "No linked events yet."
            : "No attendance recorded yet for this project's events."}
        </p>
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-5">
          <div
            className="relative shrink-0"
            style={{ width: CHART_SIZE, height: CHART_SIZE }}
          >
            <PieChart width={CHART_SIZE} height={CHART_SIZE}>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={INNER_RADIUS}
                outerRadius={OUTER_RADIUS}
                paddingAngle={data.length > 1 ? 2 : 0}
                stroke="none"
                /* Mount animations can leave the pie invisible after a remount
                   (StrictMode / tab switch), so it is drawn immediately. */
                isAnimationActive={false}
              >
                {data.map((entry) => (
                  <Cell
                    key={entry.name}
                    fill={colors[entry.name] || SERIES.slate}
                  />
                ))}
              </Pie>
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(value, name) => [
                  `${value} (${pct(value, breakdown.totalAttended)}%)`,
                  name,
                ]}
              />
            </PieChart>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-bold text-fg">
                {breakdown.totalAttended}
              </span>
              <span className="text-2xs uppercase tracking-wider text-fg-muted">
                Total
              </span>
            </div>
          </div>

          <ul className="w-full min-w-0 flex-1 space-y-2">
            {data.map((row) => (
              <li
                key={row.name}
                className="flex items-center gap-2 text-xs text-fg-3"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: colors[row.name] || SERIES.slate }}
                />
                <span>{row.name}</span>
                <span className="ml-auto font-semibold text-fg">
                  {row.value}
                </span>
                <span className="w-14 text-right text-fg-muted">
                  {pct(row.value, breakdown.totalAttended)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(indicatorProgress.hasTarget ||
        breakdown.eventCount > 0 ||
        indicatorProgress.needsEncoding) && (
        <ParticipantTargetProgress
          className="mt-4 border-t border-line-subtle pt-3"
          actual={indicatorProgress.actualTotal}
          target={indicatorProgress.targetTotal}
          emptyMessage={targetEmptyMessage}
        />
      )}

      {breakdown.totalAttended > 0 && (
        <p className="mt-3 text-xs text-fg-muted">
          Aggregated from {breakdown.eventCount} linked event
          {breakdown.eventCount !== 1 ? "s" : ""}
          {tab === "sector"
            ? " — sector follows each participant's status (Student / Employee)."
            : "."}
        </p>
      )}
    </section>
  );
}
