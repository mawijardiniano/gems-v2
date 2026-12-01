"use client";

import { escapeHtml } from "@/data/lib/escapeHtml";
import { normalizeOfficialSex, OFFICIAL_SEX_LABELS } from "@/data/lib/universityOfficialsMerge";

/* Units, names and designations are typed text written into a same-origin
   iframe, so every one is escaped (see data/lib/escapeHtml.js). */

/**
 * Prints the GAD Coordinators list as it is on the page, with the memo in
 * force and the totals by sex. Same print mechanism as the University
 * Officials and GFPS pages.
 */
export default function PrintGadCoordinators({ members, academicYear, memo }) {
  const handlePrint = () => {
    const rows = (members || []).filter((m) => m?.unit || m?.name);
    const named = rows.filter((m) => String(m.name || "").trim());
    const count = { female: 0, male: 0, unspecified: 0 };
    named.forEach((m) => {
      count[normalizeOfficialSex(m.sex)] += 1;
    });
    const known = count.female + count.male;
    const share = known ? `${Math.round((count.female / known) * 100)}%` : "—";

    const body = rows
      .map(
        (m, i) => `
          <tr>
            <td class="c">${i + 1}</td>
            <td>${escapeHtml(m.unit || "—")}</td>
            <td>${m.name ? escapeHtml(m.name) : '<span class="vacant">(Vacant)</span>'}</td>
            <td>${escapeHtml(m.designation || "—")}</td>
            <td class="c">${m.name ? escapeHtml(OFFICIAL_SEX_LABELS[normalizeOfficialSex(m.sex)] || "Not set") : "—"}</td>
          </tr>`,
      )
      .join("");

    const memoLine = memo
      ? `Per ${escapeHtml(memo.number || "memo with no number")}`
      : "No memo recorded";
    const yearLabel = academicYear ? `AY ${escapeHtml(academicYear)} · ` : "";

    const html = `
    <html>
      <head>
        <title>GAD Coordinators</title>
        <style>
  body { font-family: Arial, sans-serif; padding: 20px; margin: 0; }
  h2 { text-align: center; margin: 0 0 4px 0; }
  .subtitle { text-align: center; font-size: 12px; color: #444; margin: 0 0 18px 0; }
  table { border-collapse: collapse; width: 100%; margin: 6px 0 12px 0; }
  th, td { border: 1px solid #333; padding: 6px; font-size: 12px; }
  th { background: #f2f2f2; text-align: left; }
  .c { text-align: center; width: 1%; white-space: nowrap; }
  .vacant { color: #777; font-style: italic; }
  .totals { font-size: 12px; font-weight: bold; }
</style>
      </head>
      <body>
        <h2>MARINDUQUE STATE UNIVERSITY</h2>
        <p class="subtitle">GAD Coordinators — ${yearLabel}${memoLine}</p>
        <table>
          <thead><tr><th class="c">#</th><th>College / campus / office</th><th>Name</th><th>Designation</th><th class="c">Sex</th></tr></thead>
          <tbody>${body || '<tr><td colspan="5" class="vacant">No GAD Coordinators recorded.</td></tr>'}</tbody>
        </table>
        <p class="totals">${named.length} coordinator(s) · Female ${count.female} · Male ${count.male}${count.unspecified ? ` · Not set ${count.unspecified}` : ""} · ${share} women</p>
      </body>
    </html>
  `;

    const iframe = document.createElement("iframe");
    Object.assign(iframe.style, {
      position: "fixed",
      right: "0",
      bottom: "0",
      width: "0",
      height: "0",
      border: "0",
    });
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) return;
    doc.open();
    doc.write(html);
    doc.close();
    iframe.onload = () => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => document.body.removeChild(iframe), 1000);
    };
  };

  return (
    <button
      type="button"
      onClick={handlePrint}
      disabled={!members?.length}
      className="px-5 py-2 rounded-xl bg-secondary-600 text-white shadow hover:bg-secondary-700 transition font-semibold disabled:opacity-50"
    >
      Print
    </button>
  );
}
