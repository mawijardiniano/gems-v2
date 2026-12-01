import OfficialTerm from "@/models/officialTerm";
import Position from "@/models/position";
import UniversityOffice from "@/models/universityOffice";
import "@/models/official";
import "@/models/orgIssuance";
import { parseTermDate } from "@/data/lib/officialsTermDates";

/**
 * Data for the University Officials reports that read terms across many seats
 * (Seat History, Changes in a Period, Officials by Office).
 *
 * Kept apart from the PDF builders (data/lib/orgStructureReports.js), which
 * stay pure so tests can build them without a database.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Aug 1 of `year` to Jul 31 of `year + 1`, as UTC-midnight Dates. */
export function academicYearBounds(year) {
  const y = Number(year);
  return {
    opens: new Date(Date.UTC(y, 7, 1)),
    closes: new Date(Date.UTC(y + 1, 6, 31)),
  };
}

/**
 * Reads `from` / `to` ("YYYY-MM-DD") from the query, defaulting to the
 * academic year's bounds.
 * @returns {{ from: Date, to: Date } | { error: string }}
 */
export function readRange(params, year) {
  const bounds = academicYearBounds(year);
  const from = params.get("from") ? parseTermDate(params.get("from")) : bounds.opens;
  const to = params.get("to") ? parseTermDate(params.get("to")) : bounds.closes;
  if (!from || !to) return { error: "from and to must be dates (YYYY-MM-DD)." };
  if (to < from) return { error: "to cannot be before from." };
  if ((to - from) / DAY_MS > 366 * 10) return { error: "The range can cover at most ten years." };
  return { from, to };
}

/** Office headers in the order the University Officials page shows them. */
export async function officeOrder() {
  const offices = await UniversityOffice.find({}).sort({ sort_order: 1, header: 1 }).lean();
  return new Map(offices.map((o, i) => [o.header, i]));
}

/**
 * Terms matching `filter`, flattened to report rows with their seat, holder
 * and memo numbers.
 */
export async function loadTermRows(filter) {
  const terms = await OfficialTerm.find(filter)
    .populate("position", "header name sort_order is_active")
    .populate("official", "name sex")
    .populate("startIssuance", "number")
    .populate("endIssuance", "number")
    .lean();
  return terms
    .filter((t) => t.position)
    .map((t) => ({
      _id: t._id,
      position: String(t.position._id),
      header: t.position.header,
      name: t.position.name,
      seat_order: t.position.sort_order || 0,
      official: t.official?._id ? String(t.official._id) : "",
      official_text: t.official?.name || "",
      sex: t.official?.sex || "unspecified",
      status: t.status || "substantive",
      startDate: t.startDate,
      endDate: t.endDate,
      start_memo: t.startIssuance ? { number: t.startIssuance.number || "" } : null,
      end_memo: t.endIssuance ? { number: t.endIssuance.number || "" } : null,
    }));
}

/** Terms that overlap [from, to]: started by `to` and not ended before `from`. */
export const overlapFilter = (from, to) => ({
  startDate: { $lte: to },
  $or: [{ endDate: null }, { endDate: { $gte: from } }],
});

/** Every seat, active ones by default, with its office. */
export async function loadSeats({ includeInactive = false } = {}) {
  return Position.find(includeInactive ? {} : { is_active: { $ne: false } })
    .sort({ header: 1, sort_order: 1, name: 1 })
    .lean();
}
