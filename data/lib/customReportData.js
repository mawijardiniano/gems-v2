/* Server side of the Custom Report Builder: reads one dataset from the live
   database and returns rows holding only the fields the caller picked.
   The field registry, and which fields are personal, live in
   data/lib/customReports.js. Access (who may read which dataset, scoped
   colleges, full or masked identity) is decided by the route and passed in. */

import mongoose from "mongoose";
import GemsProfile from "@/models/profile";
import ProfileTerm from "@/models/profileTerm";
import GPB from "@/models/gpb";
import Project from "@/models/projects";
import Event from "@/models/event";
import UserAuth from "@/models/user";
import AccomplishmentReport from "@/models/accomplishment_report";
import { loadDecryptedPiiBatch } from "@/data/lib/profileBroker";
import { calcAge, maskEmail, maskFullName } from "@/data/lib/identityVault";
import { attachGuestRows } from "@/data/lib/eventGuestRows";
import {
  accountSex,
  eventAttendanceParts,
  guestSex,
} from "@/data/lib/eventParticipants";
import { effectiveStatus } from "@/data/lib/eventStatus";
import { fieldList, fieldValue } from "@/data/lib/reportFields";
import {
  MAX_CUSTOM_ROWS,
  countFieldValues,
  matchesValueFilters,
} from "@/data/lib/customReports";

/* Picked field -> the vault fields it needs. Only these are decrypted, so a
   report without names never decrypts a name. */
const VAULT_FIELDS = {
  name: ["first_name", "middle_name", "last_name"],
  sex: ["sexAtBirth"],
  age: ["birthday"],
  birthday: ["birthday"],
  email: ["email"],
  civilStatus: ["civil_status"],
  religion: ["religion"],
  genderIdentity: ["gender_preference"],
  income: ["socioEconomicStatus"],
  pwd: ["isPWD"],
  indigenous: ["isIndigenousPerson"],
};

const PHASE_LABEL = {
  upcoming: "Upcoming",
  ongoing: "Ongoing",
  completed: "Completed",
  cancelled: "Cancelled",
  unknown: "Unknown",
};
const PROJECT_STATUS_LABEL = {
  "for-review": "For review",
  ongoing: "Ongoing",
  completed: "Completed",
};

const isoDay = (value) => {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};

const fullName = (pii) =>
  [pii?.first_name, pii?.middle_name, pii?.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();

const normSex = (value) => {
  const s = String(value || "").trim().toLowerCase();
  return s === "male" ? "Male" : s === "female" ? "Female" : "";
};

const yesNo = (value) =>
  value === true || value === "Yes" ? "Yes" : value === false || value === "No" ? "No" : "";

/* The vault values a person row needs, masked unless `fullPii`. */
async function personPii(profiles, fields, fullPii) {
  const wanted = [
    ...new Set(fields.flatMap((f) => VAULT_FIELDS[f] || [])),
  ];
  /* A sex filter needs the sex even when Sex is not a column. */
  if (!wanted.length) return new Map();
  const refs = profiles.map((p) => p?.vaultRef).filter(Boolean);
  const decrypted = await loadDecryptedPiiBatch(refs, { fields: wanted });
  const out = new Map();
  for (const [ref, pii] of decrypted) {
    out.set(ref, {
      name: fullPii
        ? fullName(pii)
        : pii.first_name || pii.last_name
          ? maskFullName(pii.first_name, pii.last_name)
          : "",
      email: fullPii ? pii.email || "" : maskEmail(pii.email),
      sex: normSex(pii.sexAtBirth),
      age: calcAge(pii.birthday),
      birthday: fullPii ? isoDay(pii.birthday) : "",
      civilStatus: fullPii ? pii.civil_status || "" : "",
      religion: fullPii ? pii.religion || "" : "",
      genderIdentity: fullPii ? pii.gender_preference || "" : "",
      income: fullPii ? pii.socioEconomicStatus || "" : "",
      pwd: yesNo(pii.isPWD),
      indigenous: yesNo(pii.isIndigenousPerson),
    });
  }
  return out;
}

const pick = (row, fields) =>
  Object.fromEntries(fields.map((f) => [f, row[f] ?? ""]));

/* Fields a loader must compute: the columns plus every filtered field. */
const neededFields = (fields, valueFilters) => [
  ...new Set([...fields, ...Object.keys(valueFilters || {})]),
];
const hasValueFilters = (valueFilters) =>
  Object.keys(valueFilters || {}).length > 0;

/* Rows read one past the cap, so the caller can say the report was cut. */
const capped = (rows) => ({
  rows: rows.slice(0, MAX_CUSTOM_ROWS),
  truncated: rows.length > MAX_CUSTOM_ROWS,
});

/* ── Student enrollment: one row per enrollment term ─────────────────── */

async function loadStudents({ fields, filters, fullPii, college, valueFilters }) {
  const termQuery = {};
  if (filters.schoolYear) termQuery.school_year = String(filters.schoolYear);
  if (filters.semester) termQuery.semester = String(filters.semester);
  if (college) termQuery["affiliation.academic_information.college"] = college;

  const sexFilter = normSex(filters.sex);
  /* Sex and value filters drop rows after reading, so read further ahead. */
  const readLimit =
    sexFilter || hasValueFilters(valueFilters)
      ? MAX_CUSTOM_ROWS * 3
      : MAX_CUSTOM_ROWS + 1;
  const terms = await ProfileTerm.find(termQuery)
    .sort({ school_year: -1, semester: 1 })
    .limit(readLimit)
    .lean();

  const profileIds = [...new Set(terms.map((t) => String(t.profile_id)))]
    .filter((id) => mongoose.isValidObjectId(id));
  const profiles = await GemsProfile.find({
    _id: { $in: profileIds },
    "affiliation.person_type": "Student",
  })
    .select("vaultRef affiliation")
    .lean();
  const byId = new Map(profiles.map((p) => [String(p._id), p]));

  const needed = neededFields(sexFilter ? [...fields, "sex"] : fields, valueFilters);
  const pii = await personPii(profiles, needed, fullPii);

  const rows = [];
  for (const term of terms) {
    const profile = byId.get(String(term.profile_id));
    if (!profile) continue;
    /* The term's own snapshot: the program and year level that term. */
    const acad =
      term.affiliation?.academic_information ||
      profile.affiliation?.academic_information ||
      {};
    const person = pii.get(profile.vaultRef) || {};
    if (sexFilter && person.sex !== sexFilter) continue;
    const full = {
      ...person,
      studentId: acad.student_id || "",
      schoolYear: term.school_year || "",
      semester: term.semester || "",
      campus: acad.campus || "",
      college: acad.college || "",
      program: acad.course || "",
      yearLevel: acad.year_level || "",
      scholar: yesNo(acad.isScholar),
      scholarship: acad.isScholar === "Yes" ? acad.scholarship_name || "" : "",
      workingStudent: yesNo(acad.isWorkingStudent),
      enrollmentStatus: acad.enrollment_status || "",
      /* Across terms: the profile holds it even on a term saved before it. */
      firstGen: yesNo(acad.isFirstGen || profile.affiliation?.academic_information?.isFirstGen),
    };
    if (!matchesValueFilters("students", full, valueFilters)) continue;
    rows.push(pick(full, fields));
    if (rows.length > MAX_CUSTOM_ROWS) break;
  }
  return capped(rows);
}

/* ── Employees: one row per employee profile ─────────────────────────── */

async function loadEmployees({ fields, filters, fullPii, college, valueFilters }) {
  const query = { "affiliation.person_type": "Employee" };
  const office = college || filters.office;
  if (office) query["affiliation.employment_information.office"] = office;
  if (filters.employmentStatus)
    query["affiliation.employment_information.employment_status"] = String(
      filters.employmentStatus,
    );

  const sexFilter = normSex(filters.sex);
  const readLimit =
    sexFilter || hasValueFilters(valueFilters)
      ? MAX_CUSTOM_ROWS * 3
      : MAX_CUSTOM_ROWS + 1;
  const profiles = await GemsProfile.find(query)
    .select("vaultRef affiliation")
    .limit(readLimit)
    .lean();

  const needed = neededFields(sexFilter ? [...fields, "sex"] : fields, valueFilters);
  const pii = await personPii(profiles, needed, fullPii);

  const rows = [];
  for (const profile of profiles) {
    const emp = profile.affiliation?.employment_information || {};
    const person = pii.get(profile.vaultRef) || {};
    if (sexFilter && person.sex !== sexFilter) continue;
    const full = {
      ...person,
      employeeId: emp.employee_id || "",
      office: emp.office || "",
      personnelType: emp.employment_status || "",
      appointmentStatus: emp.employment_appointment_status || "",
    };
    if (!matchesValueFilters("employees", full, valueFilters)) continue;
    rows.push(pick(full, fields));
    if (rows.length > MAX_CUSTOM_ROWS) break;
  }
  rows.sort((a, b) =>
    String(a.name || a.office || "").localeCompare(String(b.name || b.office || "")),
  );
  return capped(rows);
}

/* ── Projects of an approved GPB ─────────────────────────────────────── */

/** GPB years whose plan is approved, newest first. */
export async function approvedGpbYears() {
  const rows = await GPB.find({ "status_of_gpb.status": "approved" })
    .select("year")
    .lean();
  return rows.map((g) => Number(g.year)).filter(Boolean).sort((a, b) => b - a);
}

async function loadGpbProjects({ fields, filters, valueFilters }) {
  const year = Number(filters.year);
  const gpb = Number.isFinite(year)
    ? await GPB.findOne({ year, "status_of_gpb.status": "approved" })
        .select("year projects")
        .lean()
    : null;
  if (!gpb) return { rows: [], truncated: false, notice: "No approved GPB for that year." };

  const query = { _id: { $in: Array.isArray(gpb.projects) ? gpb.projects : [] } };
  if (filters.projectStatus) query.project_status = String(filters.projectStatus);
  const projects = await Project.find(query)
    .select("-comments -milestones -gantt_activities -expenditure_evidence")
    .sort({ reference_number: 1 })
    .limit(MAX_CUSTOM_ROWS + 1)
    .lean();

  const typeFilter = filters.projectType ? String(filters.projectType) : "";
  const rows = projects
    .filter((p) => !typeFilter || fieldValue(p.project_type) === typeFilter)
    .map((p) => ({
      referenceNumber: p.reference_number || "",
      year: p.year || gpb.year,
      projectType: fieldValue(p.project_type) || "",
      genderIssue: fieldValue(p.gender_issue) || "",
      causes: fieldList(p.cause_gender_issue),
      objective: fieldList(p.gad_objective),
      relevantAgency: fieldValue(p.relevant_agency) || "",
      activities: fieldList(p.gad_activity),
      indicators: fieldList(p.performance_indicator_target),
      budget: Number(fieldValue(p.gad_budget)) || 0,
      sourceBudget: fieldValue(p.source_budget) || "",
      responsibleOffice: fieldList(p.responsible_office),
      startDate: isoDay(p.start_date),
      endDate: isoDay(p.end_date),
      status: PROJECT_STATUS_LABEL[p.project_status] || p.project_status || "",
      resolutionNo: fieldValue(p.approved_resolution_no) || "",
      accomplishment: Array.isArray(p.actual_accomplishment)
        ? p.actual_accomplishment.filter(Boolean)
        : [],
      expenditures: Number(p.actual_expenditures) || 0,
      eventCount: Array.isArray(p.events) ? p.events.length : 0,
    }))
    .filter((full) => matchesValueFilters("gpb", full, valueFilters))
    .map((full) => pick(full, fields));
  return capped(rows);
}

/* ── Events and activities ───────────────────────────────────────────── */

/* Sex of each signed-in check-in, read from the vault in one batch. */
async function hydrateAccountSex(events) {
  const ids = [
    ...new Set(
      events.flatMap((ev) =>
        (ev.attended_users || []).map((a) => String(a?.user_id || "")).filter(Boolean),
      ),
    ),
  ].filter((id) => mongoose.isValidObjectId(id));
  if (!ids.length) return;
  const users = await UserAuth.find({ _id: { $in: ids } })
    .select("personal_info_id")
    .lean();
  const profileIds = users.map((u) => u.personal_info_id).filter(Boolean);
  const profiles = await GemsProfile.find({ _id: { $in: profileIds } })
    .select("vaultRef")
    .lean();
  const refByProfile = new Map(profiles.map((p) => [String(p._id), p.vaultRef]));
  const pii = await loadDecryptedPiiBatch(
    profiles.map((p) => p.vaultRef).filter(Boolean),
    { fields: ["sexAtBirth"] },
  );
  const sexByUser = new Map(
    users.map((u) => [
      String(u._id),
      pii.get(refByProfile.get(String(u.personal_info_id)))?.sexAtBirth || null,
    ]),
  );
  for (const ev of events) {
    ev.attended_users = (ev.attended_users || []).map((a) => ({
      ...a,
      user_id: {
        _id: String(a?.user_id || ""),
        personal_info_id: {
          gadData: { sexAtBirth: sexByUser.get(String(a?.user_id || "")) },
        },
      },
    }));
  }
}

async function loadEvents({ fields: columns, filters, ownerId, valueFilters }) {
  /* Filtered fields are computed even when they are not columns. */
  const fields = neededFields(columns, valueFilters);
  const query = {};
  if (ownerId) query.created_by = ownerId;
  if (filters.type) query.type_of_activity = String(filters.type);
  const from = filters.from ? new Date(`${filters.from}T00:00:00+08:00`) : null;
  const to = filters.to ? new Date(`${filters.to}T23:59:59+08:00`) : null;
  if (from && !Number.isNaN(from.getTime())) query.start_date = { $gte: from };
  if (to && !Number.isNaN(to.getTime()))
    query.start_date = { ...(query.start_date || {}), $lte: to };

  const events = await Event.find(query)
    .select("-attendance_hardcopies -event_poster -description")
    .populate({ path: "project", select: "reference_number" })
    .sort({ start_date: -1 })
    .limit(MAX_CUSTOM_ROWS + 1)
    .lean();

  const wantsCounts = fields.some((f) => ["participants", "male", "female"].includes(f));
  if (wantsCounts) {
    await attachGuestRows(events);
    if (fields.includes("male") || fields.includes("female")) {
      await hydrateAccountSex(events);
    }
  }
  const withReport = fields.includes("hasReport")
    ? new Set(
        (
          await AccomplishmentReport.find({
            event_id: { $in: events.map((e) => e._id) },
          })
            .select("event_id")
            .lean()
        ).map((r) => String(r.event_id)),
      )
    : new Set();

  const phase = filters.status ? String(filters.status) : "";
  const rows = [];
  for (const ev of events) {
    const status = effectiveStatus(ev);
    if (phase && status !== phase) continue;
    let participants = "";
    let male = "";
    let female = "";
    if (wantsCounts) {
      const parts = eventAttendanceParts(ev);
      participants = parts.total;
      const sexes = [
        ...parts.accounts.map(accountSex),
        ...parts.approvedGuests.map(guestSex),
      ];
      male = sexes.filter((s) => s === "male").length;
      female = sexes.filter((s) => s === "female").length;
    }
    const full = {
      referenceNumber: ev.reference_number || "",
      title: ev.title || "",
      type: ev.type_of_activity || "",
      gadActivity: ev.gad_activity || "",
      project: ev.project?.reference_number || "",
      venue: ev.venue || "",
      startDate: isoDay(ev.start_date),
      endDate: isoDay(ev.end_date),
      days: ev.number_of_days || "",
      organizers: Array.isArray(ev.organizing_office_unit)
        ? ev.organizing_office_unit.filter(Boolean)
        : [],
      coOrganizers: Array.isArray(ev.co_organizing_office_unit)
        ? ev.co_organizing_office_unit.filter(Boolean)
        : [],
      status: PHASE_LABEL[status] || status || "",
      participants,
      male,
      female,
      hasReport: withReport.has(String(ev._id)) ? "Submitted" : "Not yet",
    };
    if (!matchesValueFilters("events", full, valueFilters)) continue;
    rows.push(pick(full, columns));
  }
  return capped(rows);
}

/**
 * @param {string} dataset
 * @param {{ fields: string[], filters: object, fullPii: boolean,
 *   college?: string, ownerId?: string }} opts
 * @returns {Promise<{ rows: object[], truncated: boolean, notice?: string }>}
 */
export async function loadCustomReportRows(dataset, opts) {
  const filters = opts.filters || {};
  const valueFilters = opts.valueFilters || {};
  opts = { ...opts, valueFilters };
  switch (dataset) {
    case "students":
      return loadStudents({ ...opts, filters });
    case "employees":
      return loadEmployees({ ...opts, filters });
    case "gpb":
      return loadGpbProjects({ ...opts, filters });
    case "events":
      return loadEvents({ ...opts, filters });
    default:
      return { rows: [], truncated: false };
  }
}

/**
 * The values `field` takes under the current scope filters, with how many
 * records hold each — the choices of that field's value filter. Other value
 * filters still apply, so the counts match what the report would keep.
 */
export async function customFieldValues(dataset, field, opts) {
  const valueFilters = { ...(opts.valueFilters || {}) };
  delete valueFilters[field];
  const { rows, truncated } = await loadCustomReportRows(dataset, {
    ...opts,
    fields: [field],
    valueFilters,
  });
  return { values: countFieldValues(dataset, field, rows), truncated };
}
