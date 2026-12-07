"use client";

import axios from "axios";
import { activityBadgeColors } from "@/data/lib/activityTypeColors";
import { formatEventWhen } from "@/data/lib/eventDates";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSelector } from "react-redux";
import {
  FaCalendar,
  FaLocationArrow,
  FaArrowRight,
  FaUsers,
  FaFilter,
  FaSearch,
  FaPlus,
  FaChevronDown,
  FaGlobeAsia,
} from "react-icons/fa";
import { eventPhaseStyle } from "@/data/lib/eventStatus";
import Button from "@/components/ui/Button";
import AddEventModal from "../components/AddEventModal";

const ActivityTypeBadge = ({ type }) => {
  /* Shared with the calendar and the check-in page. */
  const colors = activityBadgeColors(type);

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${colors.bg} ${colors.text}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${colors.dot}`} />
      {type}
    </span>
  );
};

/* Phase comes from lib/eventStatus so this badge can never disagree with the
   discover page or the attendance window. Before this, the badge read only the
   dates and ignored `status`, so a cancelled event with a future date still
   read "Upcoming" here while the discover page showed a red "Cancelled". */
const EventStatusBadge = ({ event }) => {
  const style = eventPhaseStyle(event);

  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${style.classes}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
};

/* How many event cards one request returns. The API caps this server-side too. */
const PAGE_SIZE = 60;

const SkeletonCard = () => (
  <div className="rounded-xl border border-line-subtle bg-white overflow-hidden animate-pulse">
    <div className="h-44 bg-emphasis" />
    <div className="p-5 space-y-3">
      <div className="h-5 bg-emphasis rounded w-3/4" />
      <div className="h-4 bg-emphasis rounded w-1/2" />
      <div className="h-4 bg-emphasis rounded w-full" />
      <div className="h-4 bg-emphasis rounded w-2/3" />
    </div>
  </div>
);

export default function EventsListContent() {
  const router = useRouter();
  const storedUserId = useSelector((state) => state.auth.userId);
  /* The Redux id comes from localStorage. With it cleared but the session
     cookie still valid, the list used to show its skeleton forever; the
     signed-in account is asked for instead. */
  const [profileUserId, setProfileUserId] = useState(null);
  const userId = storedUserId || profileUserId;
  useEffect(() => {
    if (storedUserId) return undefined;
    let cancelled = false;
    axios
      .get("/api/profile/my-profile")
      .then((res) => {
        if (cancelled) return;
        const id = res.data?.user?._id;
        if (id) setProfileUserId(String(id));
        else {
          setError("Unable to identify your account. Please sign in again.");
          setLoading(false);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setError("Unable to identify your account. Please sign in again.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [storedUserId]);

  const [events, setEvents] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activityType, setActivityType] = useState("");
  const [selectedYear, setSelectedYear] = useState("");
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  /* "Add event or activity" dialog; a save bumps reloadKey so the list
     fetches again and shows the new event. */
  const [adding, setAdding] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const activityTypes = [
    "Academic",
    "Administrative",
    "GAD",
    "Extension",
    "Research",
    "Students",
    "Others",
  ];

  const goToManage = (id) => {
    if (!id) return;
    router.push(`/events-list/${id}`);
  };

  useEffect(() => {
    const loadProjects = async () => {
      try {
        const res = await axios.get("/api/project");
        setProjects(res.data?.data || []);
      } catch (err) {
        setProjects([]);
      }
    };

    loadProjects();
  }, []);

  /* Filters are resolved by the API now. The page used to download every event
     in the system (each with a decrypted creator identity) and throw almost all
     of it away in `filteredEvents`. Re-runs whenever a filter changes, and the
     AbortController drops a response that a newer filter has already replaced. */
  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();

    const loadEvents = async () => {
      try {
        setLoading(true);
        setError("");

        const params = new URLSearchParams({
          created_by: userId,
          limit: String(PAGE_SIZE),
          page: String(page),
        });
        if (activityType) params.set("type", activityType);
        if (selectedYear) params.set("year", String(selectedYear));

        const res = await axios.get(`/api/events?${params.toString()}`, {
          signal: controller.signal,
        });

        setEvents(res.data?.data || []);
        setTotal(res.data?.meta?.total ?? (res.data?.data || []).length);
      } catch (err) {
        if (err.name === "CanceledError" || err.code === "ERR_CANCELED") return;
        setError(
          err.response?.data?.message || "Unable to load events. Please retry.",
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    loadEvents();

    return () => controller.abort();
  }, [userId, activityType, selectedYear, page, reloadKey]);

  /* A filter change can leave the view on a page that no longer exists — page 4
     of a result that now has one page. Send the reader back to the top. */
  useEffect(() => {
    setPage(1);
  }, [activityType, selectedYear]);

  const availableYears = useMemo(() => {
    const years = [...new Set(projects.map((p) => p.year))];
    return years.sort((a, b) => b - a);
  }, [projects]);

  /* The API applies the creator, type and year filters, so the response is
     already what the organiser should see. This used to walk every event in the
     system on the client and discard almost all of them. */

  const totalPages = Math.max(1, Math.ceil((total || 0) / PAGE_SIZE));

  /* Whole-day events show dates only (no "12:00 AM – 11:59 PM"). */
  const formatRange = (evt) => {
    const when = formatEventWhen(evt);
    if (!when) return null;
    return (
      <div className="flex items-center gap-2 text-fg-4">
        <FaCalendar className="text-fg-muted shrink-0" size={12} />
        <span>{when}</span>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-secondary-50 p-6">
        <div className="max-w-8xl mx-auto space-y-6">
          <div className="h-8 w-48 bg-emphasis rounded animate-pulse" />
          <div className="h-5 w-64 bg-emphasis rounded animate-pulse" />
          <div className="grid gap-6 md:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-secondary-50/30">
      <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-fg">
              Events
            </h1>
            <p className="text-fg-muted text-sm mt-1">
              Browse and manage your university events
            </p>
          </div>

          <Button
            variant="primary"
            onClick={() => setAdding(true)}
          >
            <FaPlus size={14} />
            Create Event
          </Button>
        </div>

        {adding && (
          <AddEventModal
            onClose={() => setAdding(false)}
            onCreated={() => {
              setAdding(false);
              setReloadKey((k) => k + 1);
            }}
          />
        )}

        {/* Error */}
        {error && (
          <div className="p-4 rounded-xl border border-danger-border bg-danger-subtle text-danger text-sm flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
            {error}
          </div>
        )}

        {/* Filters */}
        <div className="bg-white rounded-xl border border-line-subtle shadow-sm p-4">
          <div className="flex flex-wrap gap-3 items-center">
            <FaFilter className="text-fg-muted" size={14} />
            <div className="relative">
              <select
                className="appearance-none bg-subtle border border-line rounded-lg px-3 py-2 pr-8 text-sm text-fg-3 focus:ring-2 focus:ring-secondary-500 focus:border-secondary-500 focus:outline-none cursor-pointer hover:border-line-strong transition-colors"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                aria-label="Filter by year"
              >
                <option value="">All Fiscal Years</option>
                {availableYears.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
              <FaChevronDown
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-fg-muted pointer-events-none"
                size={12}
              />
            </div>

            <div className="relative">
              <select
                className="appearance-none bg-subtle border border-line rounded-lg px-3 py-2 pr-8 text-sm text-fg-3 focus:ring-2 focus:ring-secondary-500 focus:border-secondary-500 focus:outline-none cursor-pointer hover:border-line-strong transition-colors"
                value={activityType}
                onChange={(e) => setActivityType(e.target.value)}
                aria-label="Filter by activity type"
              >
                <option value="">All Types</option>
                {activityTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              <FaChevronDown
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-fg-muted pointer-events-none"
                size={12}
              />
            </div>

            {(activityType || selectedYear) && (
              <button
                onClick={() => {
                  setActivityType("");
                  setSelectedYear("");
                }}
                className="text-xs text-fg-muted hover:text-fg-3 underline underline-offset-2"
              >
                Clear filters
              </button>
            )}

            <span className="ml-auto text-sm text-fg-muted">
              {total > events.length
                ? `Showing ${events.length} of ${total} events`
                : `${events.length} event${events.length !== 1 ? "s" : ""}`}
            </span>
          </div>
        </div>

        {/* Event Cards */}
        <section>
          {events.length === 0 ? (
            <div className="text-center py-16">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-muted mb-4">
                <FaSearch className="text-fg-muted" size={24} />
              </div>
              <p className="text-fg-muted text-lg font-medium">
                No events found
              </p>
              <p className="text-fg-muted text-sm mt-1">
                Try adjusting your filters or create a new event
              </p>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
              {events.map((evt, index) => (
                <div
                  key={evt._id}
                  className="group relative bg-white rounded-xl border border-line-subtle shadow-sm hover:shadow-xl transition duration-300 hover:-translate-y-1 overflow-hidden animate-slide-up"
                  style={{ animationDelay: `${index * 50}ms` }}
                >
                  {/* Top color accent bar */}
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-secondary-400 to-secondary-600" />

                  {/* Poster */}
                  {evt.event_poster?.url ? (
                    <div className="overflow-hidden">
                      <img
                        src={evt.event_poster.url}
                        alt={evt.title}
                        className="w-full h-44 object-cover group-hover:scale-105 transition duration-500 ease-out"
                      />
                    </div>
                  ) : (
                    <div className="w-full h-32 bg-gradient-to-br from-secondary-50 to-secondary-100/60 flex items-center justify-center">
                      <FaGlobeAsia className="text-secondary-300" size={40} />
                    </div>
                  )}

                  <div className="p-5 space-y-3">
                    {/* Title + Type Badge */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-lg font-semibold leading-snug text-fg group-hover:text-secondary-600 transition-colors line-clamp-2">
                          {evt.title}
                        </h3>
                        {evt.reference_number && (
                          <span className="mt-1 inline-block rounded border border-line bg-subtle px-1.5 py-0.5 font-mono text-2xs font-medium text-fg-muted">
                            {evt.reference_number}
                          </span>
                        )}
                      </div>
                      {evt.type_of_activity && (
                        <ActivityTypeBadge type={evt.type_of_activity} />
                      )}
                    </div>

                    {/* Status Badge */}
                    <div>
                      <EventStatusBadge event={evt} />
                    </div>

                    {/* Date Range */}
                    <div className="space-y-1">{formatRange(evt)}</div>

                    {/* Venue */}
                    {evt.venue && (
                      <div className="flex items-center gap-2 text-sm text-fg-muted">
                        <FaLocationArrow
                          className="text-fg-muted shrink-0"
                          size={12}
                        />
                        <span className="truncate">{evt.venue}</span>
                      </div>
                    )}

                    {/* GAD Activity */}
                    {evt.gad_activity && (
                      <div className="text-sm">
                        <span className="font-medium text-fg-3">
                          GAD Activity:
                        </span>{" "}
                        <span className="text-fg-muted">
                          {evt.gad_activity}
                        </span>
                      </div>
                    )}

                    {/* Description */}
                    {evt.description && (
                      <p className="text-sm text-fg-muted line-clamp-2 leading-relaxed">
                        {evt.description}
                      </p>
                    )}

                    {/* Manage Button */}
                    <div className="pt-2 flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs text-fg-muted">
                        <FaUsers size={12} />
                        <span>
                          {evt.attended_count || 0} participant
                          {(evt.attended_count || 0) !== 1 ? "s" : ""}
                        </span>
                      </div>
                      <button
                        onClick={() => goToManage(evt._id)}
                        className="inline-flex items-center gap-2 text-sm font-medium text-secondary-600 hover:text-secondary-700 bg-secondary-50 hover:bg-secondary-100 px-3 py-1.5 rounded-lg transition-colors"
                      >
                        Manage <FaArrowRight size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination. The API caps a page at PAGE_SIZE; without this the
              reader could see "Showing 60 of 340" and never reach the other 280. */}
          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-fg-3 transition-colors hover:border-secondary-300 hover:text-secondary-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-sm text-fg-muted">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-fg-3 transition-colors hover:border-secondary-300 hover:text-secondary-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
