/* The Custom Report Builder on the Reports page: which datasets it offers,
   the fields (columns) each one has, and how picked rows become a table.
   Pure, shared by the page and /api/reports/custom, so the two always agree
   on what a field is called and who may see it.

   Field flags:
   - pii: "masked"  identity field (name, email). Roles without full PII
                    access get it masked ("J*** D***"), like every list screen.
   - pii: "full"    personal detail that only the full-PII roles may read
                    (Admin, GAD Focal Person). Others cannot pick it.
   - listOnly       identifies one record; ignored when rows are summarized.
   - numeric        summed, not grouped, when rows are summarized.
   - liveOnly       only the live database carries it (not the sample set).
   - sexSplit       in a summary, becomes Male / Female count columns
                    instead of a grouping column. */

export const DASH = "—";

/* Who may use which dataset is decided by the API; this only names them. */
export const CUSTOM_DATASETS = [
  {
    key: "students",
    label: "Student Enrollment",
    description:
      "Students enrolled per school year and semester: program, year level and GAD profile.",
    people: true,
    fields: [
      { key: "name", label: "Name", pii: "masked", listOnly: true },
      { key: "studentId", label: "Student ID", listOnly: true },
      { key: "sex", label: "Sex", sexSplit: true },
      { key: "age", label: "Age" },
      { key: "schoolYear", label: "School Year", liveOnly: true },
      { key: "semester", label: "Semester", liveOnly: true },
      { key: "campus", label: "Campus" },
      { key: "college", label: "College" },
      { key: "program", label: "Program" },
      { key: "yearLevel", label: "Year Level" },
      { key: "scholar", label: "Scholar" },
      /* Recorded by the VPAA office per term (Student Status Records). */
      { key: "scholarship", label: "Scholarship", liveOnly: true },
      { key: "workingStudent", label: "Working Student", liveOnly: true },
      { key: "enrollmentStatus", label: "Enrollment Status", liveOnly: true },
      { key: "firstGen", label: "First-generation Student", liveOnly: true },
      { key: "pwd", label: "PWD" },
      { key: "indigenous", label: "Indigenous Person (IP)" },
      { key: "civilStatus", label: "Civil Status", pii: "full" },
      { key: "religion", label: "Religion", pii: "full" },
      { key: "genderIdentity", label: "Gender Identity", pii: "full" },
      { key: "income", label: "Income Level", pii: "full" },
      { key: "birthday", label: "Birthday", pii: "full", listOnly: true },
      { key: "email", label: "Email", pii: "masked", listOnly: true },
    ],
    defaultFields: ["name", "sex", "college", "program", "yearLevel"],
  },
  {
    key: "employees",
    label: "Employees",
    description:
      "Faculty and personnel: office, appointment status and GAD profile.",
    people: true,
    fields: [
      { key: "name", label: "Name", pii: "masked", listOnly: true },
      { key: "employeeId", label: "Employee ID", listOnly: true },
      { key: "sex", label: "Sex", sexSplit: true },
      { key: "age", label: "Age" },
      { key: "office", label: "College / Office" },
      { key: "personnelType", label: "Personnel Type" },
      { key: "appointmentStatus", label: "Appointment Status" },
      { key: "pwd", label: "PWD" },
      { key: "indigenous", label: "Indigenous Person (IP)" },
      { key: "civilStatus", label: "Civil Status", pii: "full" },
      { key: "religion", label: "Religion", pii: "full" },
      { key: "genderIdentity", label: "Gender Identity", pii: "full" },
      { key: "income", label: "Income Level", pii: "full" },
      { key: "birthday", label: "Birthday", pii: "full", listOnly: true },
      { key: "email", label: "Email", pii: "masked", listOnly: true },
    ],
    defaultFields: ["name", "sex", "office", "personnelType", "appointmentStatus"],
  },
  {
    key: "gpb",
    label: "Approved GPB Projects",
    description:
      "Projects in an approved GAD Plan and Budget: plan details, budget and accomplishment.",
    fields: [
      { key: "referenceNumber", label: "Reference No.", listOnly: true },
      { key: "year", label: "GPB Year" },
      { key: "projectType", label: "Project Type" },
      { key: "genderIssue", label: "Gender Issue / GAD Mandate", listOnly: true },
      { key: "causes", label: "Cause of the Gender Issue", listOnly: true },
      { key: "objective", label: "GAD Result Statement / Objective", listOnly: true },
      { key: "relevantAgency", label: "Relevant Agency MFO / PAP" },
      { key: "activities", label: "GAD Activities", listOnly: true },
      { key: "indicators", label: "Performance Indicators / Targets", listOnly: true },
      { key: "budget", label: "GAD Budget", numeric: true, money: true },
      { key: "sourceBudget", label: "Source of Budget" },
      { key: "responsibleOffice", label: "Responsible Office" },
      { key: "startDate", label: "Start Date", listOnly: true },
      { key: "endDate", label: "End Date", listOnly: true },
      { key: "status", label: "Project Status" },
      { key: "resolutionNo", label: "Approving Resolution No.", listOnly: true },
      { key: "accomplishment", label: "Actual Accomplishment", listOnly: true },
      {
        key: "expenditures",
        label: "Actual Expenditures",
        numeric: true,
        money: true,
      },
      { key: "eventCount", label: "Linked Events", numeric: true },
    ],
    defaultFields: [
      "referenceNumber",
      "projectType",
      "genderIssue",
      "budget",
      "responsibleOffice",
      "status",
    ],
  },
  {
    key: "events",
    label: "Events and Activities",
    description:
      "Events and activities: schedule, organizers, status and sex-disaggregated participants.",
    fields: [
      { key: "referenceNumber", label: "Reference No.", listOnly: true },
      { key: "title", label: "Title", listOnly: true },
      { key: "type", label: "Type of Activity" },
      { key: "gadActivity", label: "GAD Activity", listOnly: true },
      { key: "project", label: "Linked Project", listOnly: true },
      { key: "venue", label: "Venue" },
      { key: "startDate", label: "Start Date", listOnly: true },
      { key: "endDate", label: "End Date", listOnly: true },
      { key: "days", label: "No. of Days", numeric: true },
      { key: "organizers", label: "Organizing Office" },
      { key: "coOrganizers", label: "Co-organizing Office", listOnly: true },
      { key: "status", label: "Status" },
      { key: "participants", label: "Participants", numeric: true },
      { key: "male", label: "Male Participants", numeric: true },
      { key: "female", label: "Female Participants", numeric: true },
      { key: "hasReport", label: "Accomplishment Report" },
    ],
    defaultFields: [
      "title",
      "type",
      "startDate",
      "organizers",
      "status",
      "participants",
    ],
  },
];

export const DATASET_BY_KEY = Object.fromEntries(
  CUSTOM_DATASETS.map((d) => [d.key, d]),
);

/* Filter choices the page offers and the API accepts. */
export const SEMESTERS = ["1st", "2nd", "Summer"];
export const EMPLOYMENT_STATUSES = ["Faculty", "Non-teaching Personnel"];
export const EVENT_TYPES = [
  "Academic",
  "Administrative",
  "GAD",
  "Extension",
  "Research",
  "Students",
  "Others",
];
export const EVENT_PHASE_OPTIONS = [
  { value: "upcoming", label: "Upcoming" },
  { value: "ongoing", label: "Ongoing" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];
export const PROJECT_STATUS_OPTIONS = [
  { value: "for-review", label: "For review" },
  { value: "ongoing", label: "Ongoing" },
  { value: "completed", label: "Completed" },
];

/** The most rows one request returns; the page says when a report hit it. */
export const MAX_CUSTOM_ROWS = 10000;

/**
 * The fields of `dataset` a caller may pick, in registry order.
 * @param {string} dataset
 * @param {{ fullPii?: boolean, sample?: boolean }} opts
 */
export function availableFields(dataset, { fullPii = false, sample = false } = {}) {
  const def = DATASET_BY_KEY[dataset];
  if (!def) return [];
  return def.fields.filter((f) => {
    if (sample) return !f.liveOnly;
    return f.pii !== "full" || fullPii;
  });
}

/** `selected`, cleaned to fields the caller may pick, in registry order. */
export function normalizeFields(dataset, selected = [], opts = {}) {
  const wanted = new Set(Array.isArray(selected) ? selected : []);
  return availableFields(dataset, opts)
    .filter((f) => wanted.has(f.key))
    .map((f) => f.key);
}

const fieldDef = (dataset, key) =>
  DATASET_BY_KEY[dataset]?.fields.find((f) => f.key === key) || null;

/* Age brackets for summaries: a single age is too fine to count by. */
const AGE_BRACKETS = [
  [0, 17, "Below 18"],
  [18, 24, "18–24"],
  [25, 34, "25–34"],
  [35, 44, "35–44"],
  [45, 54, "45–54"],
  [55, 64, "55–64"],
  [65, 200, "65 and above"],
];
export const ageBracket = (age) => {
  const n = Number(age);
  if (age === null || age === "" || age === DASH || !Number.isFinite(n))
    return "Unspecified";
  return AGE_BRACKETS.find(([lo, hi]) => n >= lo && n <= hi)?.[2] || "Unspecified";
};

const moneyFormat = new Intl.NumberFormat("en-PH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** A cell as text, the way the table and the PDF print it. */
export function formatCell(def, value) {
  if (value === null || value === undefined || value === "") return DASH;
  if (def?.money) {
    const n = Number(value);
    return Number.isFinite(n) ? moneyFormat.format(n) : DASH;
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.filter(Boolean).join("; ") || DASH;
  return String(value);
}

/* ── Value filters: "only these values" for one field ────────────────────
   { civilStatus: ["Single", "Married"], scholar: ["Yes"] } keeps the records
   whose field holds one of the listed values. A field does not have to be a
   column to filter by it. Values are compared as printed (formatCell), age
   by bracket, and a list field (organizers) matches when any entry does. */

/** The most values one field filter may list. */
export const MAX_FILTER_VALUES = 200;

/** True when records can be narrowed by `def`'s values. Identifying fields,
    masked ones and amounts are not: their values are unique or hidden. */
export const isFilterable = (def) =>
  Boolean(def) && !def.listOnly && !def.numeric && def.pii !== "masked";

/** The value(s) `row` holds for `def`, as filter values. */
export function filterValuesOf(def, row) {
  const raw = row?.[def.key];
  if (def.key === "age") return [ageBracket(raw)];
  if (Array.isArray(raw)) {
    const list = raw.filter(Boolean).map(String);
    return list.length ? list : [DASH];
  }
  return [formatCell(def, raw)];
}

/** `valueFilters` cleaned to fields the caller may use, as string sets. */
export function normalizeValueFilters(dataset, valueFilters, opts = {}) {
  const out = {};
  if (!valueFilters || typeof valueFilters !== "object") return out;
  const allowed = new Set(
    availableFields(dataset, opts)
      .filter(isFilterable)
      .map((f) => f.key),
  );
  for (const [key, values] of Object.entries(valueFilters)) {
    if (!allowed.has(key) || !Array.isArray(values)) continue;
    const list = [...new Set(values.map(String))].slice(0, MAX_FILTER_VALUES);
    if (list.length) out[key] = list;
  }
  return out;
}

/** True when `row` passes every value filter (normalized). */
export function matchesValueFilters(dataset, row, valueFilters = {}) {
  for (const [key, values] of Object.entries(valueFilters)) {
    const def = fieldDef(dataset, key);
    if (!def) continue;
    const wanted = new Set(values);
    if (!filterValuesOf(def, row).some((v) => wanted.has(v))) return false;
  }
  return true;
}

/** [{ value, count }] of `field` across `rows`, most common first; blank
    ("—") and "Unspecified" last. */
export function countFieldValues(dataset, field, rows = []) {
  const def = fieldDef(dataset, field);
  if (!def) return [];
  const counts = new Map();
  for (const row of rows) {
    for (const v of new Set(filterValuesOf(def, row))) {
      counts.set(v, (counts.get(v) || 0) + 1);
    }
  }
  const last = (v) => v === DASH || v === "Unspecified";
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => {
      if (last(a.value) !== last(b.value)) return last(a.value) ? 1 : -1;
      if (def.key === "age")
        return AGE_BRACKETS.findIndex(([, , l]) => l === a.value) -
          AGE_BRACKETS.findIndex(([, , l]) => l === b.value);
      return b.count - a.count || a.value.localeCompare(b.value);
    });
}

const normSex = (value) => {
  const s = String(value || "").trim().toLowerCase();
  return s === "male" ? "Male" : s === "female" ? "Female" : "Unspecified";
};

/**
 * The table for `rows` (objects keyed by field key).
 *
 * layout "list": one row per record, the picked columns only.
 * layout "summary": rows grouped by the picked categorical fields with a
 *   count; numeric fields are summed; identifying fields are left out; Sex
 *   turns into Male / Female columns; Age is grouped by bracket.
 *
 * @returns {{ head: string[], body: string[][], rightAligned: number[],
 *   totalRow: boolean, groupedBy: string[], ignored: string[] }}
 */
export function buildCustomTable({ dataset, fields = [], rows = [], layout = "list" }) {
  const defs = fields.map((key) => fieldDef(dataset, key)).filter(Boolean);
  const list = Array.isArray(rows) ? rows : [];

  if (layout !== "summary") {
    const head = ["#", ...defs.map((d) => d.label)];
    const body = list.map((row, i) => [
      String(i + 1),
      ...defs.map((d) => formatCell(d, row[d.key])),
    ]);
    const rightAligned = [0];
    defs.forEach((d, i) => {
      if (d.numeric) rightAligned.push(i + 1);
    });
    return { head, body, rightAligned, totalRow: false, groupedBy: [], ignored: [] };
  }

  const ignored = defs.filter((d) => d.listOnly).map((d) => d.label);
  const groupDefs = defs.filter((d) => !d.listOnly && !d.numeric && !d.sexSplit);
  const sumDefs = defs.filter((d) => d.numeric);
  const splitSex = defs.some((d) => d.sexSplit);

  const groupValue = (d, row) =>
    d.key === "age" ? ageBracket(row.age) : formatCell(d, row[d.key]);

  const groups = new Map();
  for (const row of list) {
    const keyParts = groupDefs.map((d) => groupValue(d, row));
    const key = JSON.stringify(keyParts);
    if (!groups.has(key)) {
      groups.set(key, {
        parts: keyParts,
        count: 0,
        Male: 0,
        Female: 0,
        sums: sumDefs.map(() => 0),
      });
    }
    const g = groups.get(key);
    g.count += 1;
    if (splitSex) {
      const sex = normSex(row.sex);
      if (sex !== "Unspecified") g[sex] += 1;
    }
    sumDefs.forEach((d, i) => {
      const n = Number(row[d.key]);
      if (Number.isFinite(n)) g.sums[i] += n;
    });
  }

  const sorted = [...groups.values()].sort((a, b) => {
    for (let i = 0; i < a.parts.length; i += 1) {
      const cmp = String(a.parts[i]).localeCompare(String(b.parts[i]), undefined, {
        numeric: true,
      });
      if (cmp) return cmp;
    }
    return 0;
  });

  const countHeads = splitSex ? ["Male", "Female", "Total"] : ["Count"];
  const head = [
    ...groupDefs.map((d) => (d.key === "age" ? "Age Group" : d.label)),
    ...countHeads,
    ...sumDefs.map((d) => `${d.label} (total)`),
  ];
  const countCells = (g) =>
    splitSex ? [g.Male, g.Female, g.count] : [g.count];
  const sumCells = (sums) =>
    sumDefs.map((d, i) => formatCell(d, sums[i]));

  const body = sorted.map((g) => [
    ...g.parts,
    ...countCells(g).map(String),
    ...sumCells(g.sums),
  ]);

  const totals = sorted.reduce(
    (acc, g) => {
      acc.count += g.count;
      acc.Male += g.Male;
      acc.Female += g.Female;
      g.sums.forEach((n, i) => {
        acc.sums[i] += n;
      });
      return acc;
    },
    { count: 0, Male: 0, Female: 0, sums: sumDefs.map(() => 0) },
  );
  const totalRow = body.length > 0;
  if (totalRow) {
    const label = groupDefs.length ? ["Total", ...groupDefs.slice(1).map(() => "")] : [];
    body.push([
      ...label,
      ...countCells(totals).map(String),
      ...sumCells(totals.sums),
    ]);
  }

  const firstStat = groupDefs.length;
  const rightAligned = head.map((_, i) => i).filter((i) => i >= firstStat);
  return {
    head,
    body,
    rightAligned,
    totalRow,
    groupedBy: groupDefs.map((d) => d.label),
    ignored,
  };
}
