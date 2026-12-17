"use client";

import { useEffect, useMemo, useState } from "react";
import {
  FiAlertCircle,
  FiAward,
  FiBarChart2,
  FiDownload,
  FiFileText,
  FiHeart,
  FiLoader,
  FiShield,
} from "react-icons/fi";
import Button from "@/components/ui/Button";
import { CATEGORY_KEYS } from "@/data/lib/specialCategories";
import {
  downloadConsolidatedEquityCsv,
  downloadConsolidatedEquityPdf,
  downloadPwdNeedsReportCsv,
  downloadPwdNeedsReportPdf,
  downloadScholarshipReportCsv,
  downloadScholarshipReportPdf,
} from "@/data/lib/vpaaSummaryExport";
import {
  fetchJson,
  parseTermKey,
  termKey,
  termLabel,
  useVpaaTerms,
} from "../student-status/lib/vpaaShared";
import { CATEGORY_SHORT } from "../special-categories/lib/categoryShared";

/* VPAA Reports: three counts-only / anonymized aggregate reports ready for
   GAD-AR, CHED, UniFAST, and SAS/GPB planning. */

const REPORTS = [
  {
    id: "consolidated",
    title: "Consolidated Term Equity",
    subtitle: "Student statuses + approved special categories (GAD-AR & CHED)",
    icon: FiBarChart2,
  },
  {
    id: "scholarship",
    title: "Scholarship Program Breakdown",
    subtitle: "Program × College × Year Level × Sex (UniFAST & CHED)",
    icon: FiAward,
  },
  {
    id: "pwd-needs",
    title: "PWD Profile & Needs Summary",
    subtitle: "Disability types, compliance, services needed & challenges (SAS & GPB)",
    icon: FiHeart,
  },
];

const fmt = (n) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString() : "—");
const pct = (part, whole) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%");

const selectClass =
  "rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-100";

function KpiCard({ label, value, note, alert = false }) {
  return (
    <div className="rounded-2xl border border-line-subtle bg-white p-4 shadow-sm">
      <div className="text-xs font-medium text-fg-muted">{label}</div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${alert ? "text-danger" : "text-fg"}`}>
        {value}
      </div>
      {note && <div className="mt-1 text-xs text-fg-muted">{note}</div>}
    </div>
  );
}

function SexBar({ label, female = 0, male = 0, unknown = 0, total }) {
  const known = female + male;
  const fW = pct(female, known);
  const mW = pct(male, known);
  const shownTotal = total ?? known + unknown;
  return (
    <div className="space-y-1.5 rounded-xl border border-line-subtle p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold text-fg">{label}</span>
        <span className="text-xs text-fg-muted tabular-nums">
          <strong className="text-fg">{fmt(shownTotal)}</strong> · {fmt(female)} F ({fW}) ·{" "}
          {fmt(male)} M ({mW})
          {unknown > 0 ? ` · ${fmt(unknown)} N/S` : ""}
        </span>
      </div>
      <div
        className="flex h-2.5 overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${label}: ${fmt(female)} female, ${fmt(male)} male`}
      >
        <div className="bg-secondary-600" style={{ width: fW }} />
        <div className="bg-amber-500" style={{ width: mW }} />
      </div>
    </div>
  );
}

function ConsolidatedView({ data }) {
  const ss = data?.studentStatus || {};
  const sc = data?.specialCategories || {};
  const totals = ss.totals || {};
  const approved = sc.approved || {};

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="Enrolled students" value={fmt(totals.students)} note="Selected term" />
        <KpiCard label="Scholars" value={fmt(totals.scholars)} note={pct(totals.scholars, totals.students)} />
        <KpiCard label="Working students" value={fmt(totals.working)} note={pct(totals.working, totals.students)} />
        <KpiCard label="Solo parents" value={fmt(totals.soloParents)} note="Count only" />
        <KpiCard label="First-generation" value={fmt(totals.firstGen)} note="Across terms" />
        <KpiCard
          label="Approved declarations"
          value={fmt(sc.approvedDeclarations)}
          note={`${fmt(sc.pending)} pending`}
        />
      </div>

      {/* Student status by college & by sex */}
      <div className="grid gap-4 2xl:grid-cols-3">
        <section className="min-w-0 rounded-2xl border border-line-subtle bg-white p-5 shadow-sm 2xl:col-span-2">
          <h3 className="text-base font-semibold text-fg">Student statuses by college</h3>
          <p className="mb-3 text-xs text-fg-muted">Selected term counts per college</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm">
              <thead>
                <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
                  <th scope="col" className="py-2 pr-2 font-medium">College</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Students</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Scholars</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Working</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Solo parent</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">First-gen</th>
                  <th scope="col" className="py-2 pl-2 text-right font-medium">Not recorded</th>
                </tr>
              </thead>
              <tbody>
                {(ss.byCollege || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-fg-muted">No enrolled students for this selection.</td>
                  </tr>
                ) : (
                  ss.byCollege.map((r) => (
                    <tr key={r.college} className="border-b border-line-subtle last:border-0">
                      <td className="py-2 pr-2 text-fg">{r.college}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.students)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.scholars)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.working)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.soloParents)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.firstGen)}</td>
                      <td className="py-2 pl-2 text-right font-semibold tabular-nums text-danger">{fmt(r.none)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="min-w-0 space-y-3 rounded-2xl border border-line-subtle bg-white p-5 shadow-sm">
          <div>
            <h3 className="text-base font-semibold text-fg">Student statuses by sex</h3>
            <p className="text-xs text-fg-muted">Female / male distribution</p>
          </div>
          {(ss.bySex || []).map((s) => (
            <SexBar key={s.key} label={s.label} female={s.female} male={s.male} unknown={s.unknown} />
          ))}
        </section>
      </div>

      {/* Approved Special Categories */}
      <section className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm space-y-4">
        <div>
          <h3 className="text-base font-semibold text-fg">
            Approved Special Categories (AY {sc.school_year || "—"})
          </h3>
          <p className="text-xs text-fg-muted">
            Validated special-sector counts by sex and college ({fmt(sc.pwdFormsEncoded)} / {fmt(approved.pwd)} PWD forms encoded).
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(sc.bySex || []).map((s) => (
            <SexBar
              key={s.key}
              label={CATEGORY_SHORT[s.key] || s.label}
              female={s.female}
              male={s.male}
              unknown={s.unknown}
              total={s.total}
            />
          ))}
        </div>
        <div className="overflow-x-auto border-t border-line-subtle pt-4">
          <table className="w-full min-w-[600px] text-sm">
            <thead>
              <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
                <th scope="col" className="py-2 pr-2 font-medium">College</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Approved</th>
                {CATEGORY_KEYS.map((k) => (
                  <th key={k} scope="col" className="px-2 py-2 text-right font-medium">
                    {CATEGORY_SHORT[k]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(sc.byCollege || []).length === 0 ? (
                <tr>
                  <td colSpan={CATEGORY_KEYS.length + 2} className="py-6 text-center text-fg-muted">
                    No approved special category declarations for this scope.
                  </td>
                </tr>
              ) : (
                sc.byCollege.map((r) => (
                  <tr key={r.college} className="border-b border-line-subtle last:border-0">
                    <td className="py-2 pr-2 text-fg">{r.college}</td>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums">{fmt(r.total)}</td>
                    {CATEGORY_KEYS.map((k) => (
                      <td key={k} className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r[k])}</td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function ScholarshipView({ data }) {
  const t = data?.totals || {};
  const byProgram = data?.byProgram || [];
  const byCollege = data?.byCollege || [];
  const byYear = data?.byYearLevel || [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <KpiCard label="Enrolled students" value={fmt(t.enrolled)} note="Selected term" />
        <KpiCard label="Total scholars" value={fmt(t.scholars)} note={`${t.scholarRate ?? 0}% of enrolled`} />
        <KpiCard label="Female scholars" value={fmt(t.femaleScholars)} note={pct(t.femaleScholars, t.scholars)} />
        <KpiCard label="Male scholars" value={fmt(t.maleScholars)} note={pct(t.maleScholars, t.scholars)} />
        <KpiCard label="Active programs" value={fmt(t.programsCount)} note="Distinct scholarships" />
      </div>

      <section className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm">
        <h3 className="text-base font-semibold text-fg">By scholarship program</h3>
        <p className="mb-3 text-xs text-fg-muted">Sex-disaggregated scholar counts and share per program</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-sm">
            <thead>
              <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
                <th scope="col" className="py-2 pr-2 font-medium">Program</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Female</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Male</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Not specified</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Total</th>
                <th scope="col" className="py-2 pl-2 text-right font-medium">Share</th>
              </tr>
            </thead>
            <tbody>
              {byProgram.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-fg-muted">No scholars recorded for this selection.</td>
                </tr>
              ) : (
                byProgram.map((r) => (
                  <tr key={r.program} className="border-b border-line-subtle last:border-0">
                    <td className="py-2 pr-2 font-medium text-fg">{r.program}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r.female)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r.male)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r.unknown)}</td>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums text-fg">{fmt(r.total)}</td>
                    <td className="py-2 pl-2 text-right tabular-nums text-fg-muted">{r.sharePct}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm">
          <h3 className="text-base font-semibold text-fg">By college</h3>
          <p className="mb-3 text-xs text-fg-muted">Scholar rate and leading program per college</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[500px] text-sm">
              <thead>
                <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
                  <th scope="col" className="py-2 pr-2 font-medium">College</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Enrolled</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Scholars</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Rate</th>
                  <th scope="col" className="py-2 pl-2 font-medium">Top program</th>
                </tr>
              </thead>
              <tbody>
                {byCollege.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-fg-muted">No college data for this selection.</td>
                  </tr>
                ) : (
                  byCollege.map((r) => (
                    <tr key={r.college} className="border-b border-line-subtle last:border-0">
                      <td className="py-2 pr-2 text-fg">{r.college}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r.enrolled)}</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums text-fg">{fmt(r.scholars)}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-fg-muted">{r.scholarRate}%</td>
                      <td className="py-2 pl-2 text-fg-3">{r.topProgram}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm">
          <h3 className="text-base font-semibold text-fg">By year level</h3>
          <p className="mb-3 text-xs text-fg-muted">Scholar distribution across year levels</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-sm">
              <thead>
                <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
                  <th scope="col" className="py-2 pr-2 font-medium">Year level</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Enrolled</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Scholars</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Rate</th>
                  <th scope="col" className="py-2 pl-2 text-right font-medium">F / M</th>
                </tr>
              </thead>
              <tbody>
                {byYear.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-fg-muted">No year-level data for this selection.</td>
                  </tr>
                ) : (
                  byYear.map((r) => (
                    <tr key={r.year_level} className="border-b border-line-subtle last:border-0">
                      <td className="py-2 pr-2 text-fg">{r.year_level}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r.enrolled)}</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums text-fg">{fmt(r.scholars)}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-fg-muted">{r.scholarRate}%</td>
                      <td className="py-2 pl-2 text-right tabular-nums text-fg-muted">
                        {fmt(r.female)} / {fmt(r.male)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

function PwdNeedsView({ data }) {
  const c = data?.compliance || {};
  const byType = data?.byDisabilityType || [];
  const byCause = data?.byCause || [];
  const byCollege = data?.byCollege || [];
  const servicesNeeded = data?.servicesNeeded || [];
  const servicesReceived = data?.servicesReceived || [];
  const challenges = data?.challenges || [];
  const coping = data?.copingStrategies || [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <KpiCard label="Approved PWD" value={fmt(c.approvedPwd)} note={`AY ${data?.school_year || "—"}`} />
        <KpiCard
          label="PWD forms encoded"
          value={fmt(c.formsEncoded)}
          note={`${c.formEncodingRate ?? 0}% complete`}
        />
        <KpiCard
          label="Forms pending"
          value={fmt(c.formsPending)}
          note="Awaiting VPAA encoding"
          alert={(c.formsPending || 0) > 0}
        />
        <KpiCard
          label="With PWD docs"
          value={fmt(c.withDocuments)}
          note={`${c.documentRate ?? 0}% documented`}
        />
        <KpiCard
          label="Intake source"
          value={`${fmt(c.walkIns)} / ${fmt(c.studentSubmitted)}`}
          note="Walk-in / Online"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm">
          <h3 className="text-base font-semibold text-fg">By type of disability</h3>
          <p className="mb-3 text-xs text-fg-muted">Sex-disaggregated approved PWD counts</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <thead>
                <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
                  <th scope="col" className="py-2 pr-2 font-medium">Type of disability</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Female</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Male</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">N/S</th>
                  <th scope="col" className="py-2 pl-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {byType.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-fg-muted">No approved PWD declarations yet.</td>
                  </tr>
                ) : (
                  byType.map((r) => (
                    <tr key={r.type} className="border-b border-line-subtle last:border-0">
                      <td className="py-2 pr-2 text-fg">{r.type}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r.female)}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r.male)}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-fg-3">{fmt(r.unknown)}</td>
                      <td className="py-2 pl-2 text-right font-semibold tabular-nums text-fg">{fmt(r.total)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm">
          <h3 className="text-base font-semibold text-fg">By cause &amp; college compliance</h3>
          <p className="mb-3 text-xs text-fg-muted">From encoded PWD forms and approved records</p>
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[360px] text-sm">
                <thead>
                  <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
                    <th scope="col" className="py-1.5 pr-2 font-medium">Cause of disability</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-medium">F</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-medium">M</th>
                    <th scope="col" className="py-1.5 pl-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {byCause.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-fg-muted">No encoded cause data yet.</td>
                    </tr>
                  ) : (
                    byCause.map((r) => (
                      <tr key={r.cause} className="border-b border-line-subtle last:border-0">
                        <td className="py-1.5 pr-2 text-fg">{r.cause}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-fg-3">{fmt(r.female)}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-fg-3">{fmt(r.male)}</td>
                        <td className="py-1.5 pl-2 text-right font-semibold tabular-nums text-fg">{fmt(r.total)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {byCollege.length > 0 && (
              <div className="overflow-x-auto border-t border-line-subtle pt-3">
                <table className="w-full min-w-[380px] text-sm">
                  <thead>
                    <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
                      <th scope="col" className="py-1.5 pr-2 font-medium">College</th>
                      <th scope="col" className="px-2 py-1.5 text-right font-medium">PWD</th>
                      <th scope="col" className="px-2 py-1.5 text-right font-medium">Forms</th>
                      <th scope="col" className="py-1.5 pl-2 text-right font-medium">Docs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byCollege.map((r) => (
                      <tr key={r.college} className="border-b border-line-subtle last:border-0">
                        <td className="py-1.5 pr-2 text-fg">{r.college}</td>
                        <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-fg">{fmt(r.total)}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-fg-3">{fmt(r.formsEncoded)}</td>
                        <td className="py-1.5 pl-2 text-right tabular-nums text-fg-3">{fmt(r.withDocuments)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Services Needed vs Received */}
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm">
          <h3 className="text-base font-semibold text-fg">Services or programs needed</h3>
          <p className="mb-3 text-xs text-fg-muted">Anonymized tally from encoded PWD forms — for GPB &amp; SAS planning</p>
          {servicesNeeded.length === 0 ? (
            <p className="py-4 text-sm text-fg-muted">No services needed recorded in PWD forms yet.</p>
          ) : (
            <ul className="space-y-2">
              {servicesNeeded.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center justify-between gap-3 rounded-xl bg-subtle px-3 py-2 text-sm"
                >
                  <span className="text-fg">{item.label}</span>
                  <span className="rounded-full bg-secondary-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-secondary-700">
                    {fmt(item.count)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm">
          <h3 className="text-base font-semibold text-fg">Services or programs received</h3>
          <p className="mb-3 text-xs text-fg-muted">Existing support reported on encoded PWD forms</p>
          {servicesReceived.length === 0 ? (
            <p className="py-4 text-sm text-fg-muted">No services received recorded in PWD forms yet.</p>
          ) : (
            <ul className="space-y-2">
              {servicesReceived.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center justify-between gap-3 rounded-xl bg-subtle px-3 py-2 text-sm"
                >
                  <span className="text-fg">{item.label}</span>
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums text-fg-3">
                    {fmt(item.count)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Anonymized Challenges & Coping Strategies */}
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm">
          <h3 className="text-base font-semibold text-fg">Reported challenges (anonymized)</h3>
          <p className="mb-3 text-xs text-fg-muted">Qualitative themes from encoded PWD forms</p>
          {challenges.length === 0 ? (
            <p className="py-4 text-sm text-fg-muted">No challenges recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-sm text-fg-3">
              {challenges.map((item, idx) => (
                <li key={idx} className="rounded-xl border border-line-subtle px-3 py-2">
                  <span>{item.text}</span>
                  {item.count > 1 && (
                    <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-fg-muted">
                      ×{item.count}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-line-subtle bg-white p-5 shadow-sm">
          <h3 className="text-base font-semibold text-fg">Coping strategies (anonymized)</h3>
          <p className="mb-3 text-xs text-fg-muted">Self-reported coping strategies from encoded PWD forms</p>
          {coping.length === 0 ? (
            <p className="py-4 text-sm text-fg-muted">No coping strategies recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-sm text-fg-3">
              {coping.map((item, idx) => (
                <li key={idx} className="rounded-xl border border-line-subtle px-3 py-2">
                  <span>{item.text}</span>
                  {item.count > 1 && (
                    <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-fg-muted">
                      ×{item.count}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export default function VpaaReports() {
  const { terms, active, loading: termsLoading, error: termsError } = useVpaaTerms();
  const [reportType, setReportType] = useState("consolidated");
  const [term, setTerm] = useState("");
  const [college, setCollege] = useState("");
  const [colleges, setColleges] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!term && active) setTerm(termKey(active));
  }, [active, term]);

  const termObj = useMemo(() => (term ? parseTermKey(term) : null), [term]);

  /* Fetch college list once per term so picking one college doesn't shrink the filter. */
  useEffect(() => {
    if (!termObj) return;
    let cancelled = false;
    const qs = new URLSearchParams({
      school_year: termObj.school_year,
      semester: termObj.semester,
    });
    fetchJson(`/api/vpaa/summary?${qs}`)
      .then((res) => {
        if (!cancelled) {
          setColleges((res?.byCollege || []).map((r) => r.college).filter(Boolean));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [termObj]);

  useEffect(() => {
    if (!termObj) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = new URLSearchParams({
      type: reportType,
      school_year: termObj.school_year,
      semester: termObj.semester,
    });
    if (college) qs.set("college", college);
    fetchJson(`/api/vpaa/reports?${qs}`)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [reportType, termObj, college]);

  const handleExportCsv = () => {
    if (!data) return;
    if (reportType === "consolidated") downloadConsolidatedEquityCsv(data);
    else if (reportType === "scholarship") downloadScholarshipReportCsv(data);
    else downloadPwdNeedsReportCsv(data);
  };

  const handleExportPdf = () => {
    if (!data) return;
    if (reportType === "consolidated") downloadConsolidatedEquityPdf(data);
    else if (reportType === "scholarship") downloadScholarshipReportPdf(data);
    else downloadPwdNeedsReportPdf(data);
  };

  const canExport = Boolean(data && !loading);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      {/* Page header & filters */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-fg">VPAA Reports</h1>
          <p className="mt-1 text-sm text-fg-muted">
            Privacy-safe, counts-only student equity, scholarship, and PWD planning reports.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs font-medium text-fg-muted">
            Term
            <select
              className={selectClass}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              disabled={termsLoading || terms.length === 0}
            >
              {terms.length === 0 && <option value="">No terms yet</option>}
              {terms.map((t) => (
                <option key={termKey(t)} value={termKey(t)}>
                  {termLabel(t)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-fg-muted">
            College
            <select
              className={selectClass}
              value={college}
              onChange={(e) => setCollege(e.target.value)}
            >
              <option value="">All colleges</option>
              {colleges.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <Button
            variant="secondary"
            icon={<FiDownload aria-hidden="true" />}
            onClick={handleExportCsv}
            disabled={!canExport}
          >
            Export CSV
          </Button>
          <Button
            icon={<FiFileText aria-hidden="true" />}
            onClick={handleExportPdf}
            disabled={!canExport}
          >
            Export PDF
          </Button>
        </div>
      </div>

      {/* Report picker cards */}
      <div
        role="tablist"
        aria-label="VPAA report type"
        className="grid gap-3 md:grid-cols-3"
      >
        {REPORTS.map((r) => {
          const Icon = r.icon;
          const activeTab = reportType === r.id;
          return (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={activeTab}
              onClick={() => setReportType(r.id)}
              className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                activeTab
                  ? "border-secondary-500 bg-secondary-50/70 ring-2 ring-secondary-200"
                  : "border-line-subtle bg-white hover:border-line hover:bg-subtle/60"
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  activeTab
                    ? "bg-secondary-600 text-white"
                    : "bg-subtle text-fg-muted"
                }`}
              >
                <Icon size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-fg">{r.title}</span>
                <span className="mt-0.5 block text-xs text-fg-muted">{r.subtitle}</span>
              </span>
            </button>
          );
        })}
      </div>

      {(termsError || error) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-subtle px-4 py-3 text-sm text-danger"
        >
          <FiAlertCircle className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{termsError || error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-line-subtle bg-white py-14 text-sm text-fg-muted">
          <FiLoader className="animate-spin" aria-hidden="true" />
          <span>Generating report…</span>
        </div>
      ) : data ? (
        <div aria-busy={loading || undefined} className={loading ? "opacity-60 transition-opacity" : ""}>
          {reportType === "consolidated" && <ConsolidatedView data={data} />}
          {reportType === "scholarship" && <ScholarshipView data={data} />}
          {reportType === "pwd-needs" && <PwdNeedsView data={data} />}
        </div>
      ) : (
        <p className="rounded-2xl border border-line-subtle bg-white px-4 py-10 text-center text-sm text-fg-muted">
          No academic terms are recorded yet. Reports appear once students are imported for a term.
        </p>
      )}

      <div className="flex items-center gap-2 rounded-xl border border-line-subtle bg-subtle px-4 py-2.5 text-xs text-fg-muted">
        <FiShield className="shrink-0 text-secondary-600" aria-hidden="true" />
        <span>
          Privacy guarantee: All VPAA reports are strictly aggregate (counts-only or anonymized themes) and never disclose student names or IDs.
        </span>
      </div>
    </div>
  );
}
