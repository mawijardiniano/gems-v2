"use client";

import axios from "axios";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { socketMethods } from "@/utils/socket";
import AddEventModal from "@/app/(pages)/(event)/components/AddEventModal";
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
  FaFolder,
} from "react-icons/fa";

const ActivityTypeBadge = ({ type }) => {
  const colorMap = {
    Academic: "bg-secondary-100 text-secondary-700",
    Administrative: "bg-secondary-100 text-secondary-700",
    GAD: "bg-emerald-100 text-success",
    Extension: "bg-secondary-100 text-secondary-700",
    Research: "bg-rose-100 text-rose-700",
    Students: "bg-cyan-100 text-cyan-700",
    Others: "bg-muted text-fg-3",
  };
  const classes = colorMap[type] || colorMap.Others;
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${classes}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {type}
    </span>
  );
};

const EventStatusBadge = ({ event }) => {
  const getStatus = () => {
    const end =
      event.end_date ||
      (Array.isArray(event.end_dates)
        ? event.end_dates[event.end_dates.length - 1]
        : null) ||
      event.start_date ||
      event.date;
    if (!end) return { label: "Unknown", classes: "bg-muted text-fg-4" };

    const now = new Date();
    const endDate = new Date(end);
    const start =
      event.start_date ||
      (Array.isArray(event.start_dates) ? event.start_dates[0] : null) ||
      event.date;
    const startDate = new Date(start);

    if (endDate.getTime() < now.getTime())
      return { label: "Past", classes: "bg-danger-subtle text-danger border border-danger-border" };
    if (startDate.getTime() <= now.getTime() && endDate.getTime() >= now.getTime())
      return { label: "Ongoing", classes: "bg-success-subtle text-success border border-success-border" };
    return { label: "Upcoming", classes: "bg-secondary-50 text-secondary-600 border border-secondary-200" };
  };

  const status = getStatus();
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${status.classes}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {status.label}
    </span>
  );
};

const SkeletonCard = () => (
  <div className="rounded-xl border border-line-subtle bg-white overflow-hidden animate-pulse">
    <div className="h-44 bg-emphasis" />
    <div className="p-5 space-y-3">
      <div className="h-5 bg-emphasis rounded w-3/4" />
      <div className="h-4 bg-emphasis rounded w-1/2" />
      <div className="h-4 bg-emphasis rounded w-full" />
    </div>
  </div>
);

export default function DeanProjectsContent() {
  const router = useRouter();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activityType, setActivityType] = useState("");
  const [userId, setUserId] = useState(null);
  /* Create Event opens the shared "Add event or activity" dialog. */
  const [adding, setAdding] = useState(false);

  const activityTypes = ["Academic", "Administrative", "GAD", "Extension", "Research", "Students", "Others"];

  const goToManage = (id) => {
    if (!id) return;
    router.push(`/dean/projects/${id}`);
  };

  useEffect(() => {
    let mounted = true;

    const loadData = async () => {
      try {
        setLoading(true);
        const profileRes = await axios.get("/api/profile/my-profile");
        const currentUserId = profileRes.data?.user?._id;
        if (!currentUserId) return;

        setUserId(currentUserId);

        const eventsRes = await axios.get("/api/events", {
          params: { created_by: currentUserId },
        });

        if (mounted) {
          setEvents(eventsRes.data?.data || []);
          setError("");
        }
      } catch (err) {
        if (mounted) {
          setError(err.response?.data?.message || "Unable to load events. Please retry.");
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadData();

    const handleEventCreated = (data) => {
      if (!data?.event) return;
      if (data.event.created_by === userId || data.createdBy === userId) {
        setEvents((prev) => {
          if (prev.some((e) => e._id === data.event._id)) return prev;
          return [data.event, ...prev];
        });
      }
    };

    socketMethods.on("event:created", handleEventCreated);

    return () => {
      mounted = false;
      socketMethods.off("event:created", handleEventCreated);
    };
  }, [userId]);

  const filteredEvents = useMemo(() => {
    return events.filter((evt) => {
      const matchesType =
        !activityType ||
        evt.type_of_activity?.toLowerCase() === activityType.toLowerCase();
      return matchesType;
    });
  }, [events, activityType]);

  const formatRange = (evt) => {
    const start = evt.start_date || (evt.start_dates || [])[0];
    const end = evt.end_date || (evt.end_dates || []).slice(-1).pop() || start;

    if (!start) return null;

    const startStr = new Date(start).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    const timeStart = new Date(start).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const timeEnd =
      end && new Date(end).getTime() !== new Date(start).getTime()
        ? new Date(end).toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
          })
        : null;

    return (
      <div className="flex items-center gap-2 text-fg-4">
        <FaCalendar className="text-fg-muted shrink-0" size={12} />
        <span>
          {startStr} at {timeStart}
          {timeEnd ? ` – ${timeEnd}` : ""}
        </span>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-emerald-50 p-6">
        <div className="max-w-8xl mx-auto space-y-6">
          <div className="h-8 w-48 bg-emphasis rounded animate-pulse" />
          <div className="grid gap-6 md:grid-cols-3">
            {[1, 2, 3].map((i) => <SkeletonCard key={i} />)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-emerald-50/30">
      <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/20 shrink-0">
              <FaFolder className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-fg">Projects</h1>
              <p className="text-fg-muted text-sm mt-1">Events you have created and manage</p>
            </div>
          </div>

          <button
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-5 py-2.5 rounded-xl text-sm font-medium shadow-lg shadow-emerald-200 hover:shadow-xl hover:from-emerald-700 hover:to-teal-600 transition duration-200"
          >
            <FaPlus size={14} />
            Create Event
          </button>
        </div>

        {adding && (
          <AddEventModal
            onClose={() => setAdding(false)}
            onCreated={(created) => {
              setAdding(false);
              /* The socket may already have listed it. */
              if (created?._id) {
                setEvents((prev) =>
                  prev.some((e) => e._id === created._id)
                    ? prev
                    : [created, ...prev],
                );
              }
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
                className="appearance-none bg-subtle border border-line rounded-lg px-3 py-2 pr-8 text-sm text-fg-3 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 focus:outline-none cursor-pointer hover:border-line-strong transition-colors"
                value={activityType}
                onChange={(e) => setActivityType(e.target.value)}
              >
                <option value="">All Types</option>
                {activityTypes.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
              <FaChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 text-fg-muted pointer-events-none" size={12} />
            </div>

            {activityType && (
              <button
                onClick={() => setActivityType("")}
                className="text-xs text-fg-muted hover:text-fg-3 underline underline-offset-2"
              >
                Clear filters
              </button>
            )}

            <span className="ml-auto text-sm text-fg-muted">
              {filteredEvents.length} event{filteredEvents.length !== 1 ? "s" : ""}
            </span>
          </div>
        </div>

        {/* Event Cards */}
        <section>
          {filteredEvents.length === 0 ? (
            <div className="text-center py-16">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-muted mb-4">
                <FaSearch className="text-fg-muted" size={24} />
              </div>
              <p className="text-fg-muted text-lg font-medium">No projects found</p>
              <p className="text-fg-muted text-sm mt-1">Create your first event to get started</p>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
              {filteredEvents.map((evt, index) => (
                <div
                  key={evt._id}
                  className="group relative bg-white rounded-xl border border-line-subtle shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1 overflow-hidden animate-slide-up"
                  style={{ animationDelay: `${index * 50}ms` }}
                >
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-400 to-teal-600" />

                  {evt.event_poster?.url ? (
                    <div className="overflow-hidden">
                      <img
                        src={evt.event_poster.url}
                        alt={evt.title}
                        className="w-full h-44 object-cover group-hover:scale-105 transition duration-500 ease-out"
                      />
                    </div>
                  ) : (
                    <div className="w-full h-32 bg-gradient-to-br from-emerald-50 to-teal-50 flex items-center justify-center">
                      <FaGlobeAsia className="text-emerald-300" size={40} />
                    </div>
                  )}

                  <div className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-lg font-semibold leading-snug text-fg group-hover:text-success transition-colors line-clamp-2">
                        {evt.title}
                      </h3>
                      {evt.type_of_activity && <ActivityTypeBadge type={evt.type_of_activity} />}
                    </div>

                    <div><EventStatusBadge event={evt} /></div>
                    <div className="space-y-1">{formatRange(evt)}</div>

                    {evt.venue && (
                      <div className="flex items-center gap-2 text-sm text-fg-muted">
                        <FaLocationArrow className="text-fg-muted shrink-0" size={12} />
                        <span className="truncate">{evt.venue}</span>
                      </div>
                    )}

                    {evt.gad_activity && (
                      <div className="text-sm">
                        <span className="font-medium text-fg-3">GAD Activity:</span>{" "}
                        <span className="text-fg-muted">{evt.gad_activity}</span>
                      </div>
                    )}

                    {evt.description && (
                      <p className="text-sm text-fg-muted line-clamp-2 leading-relaxed">{evt.description}</p>
                    )}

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
                        className="inline-flex items-center gap-2 text-sm font-medium text-success hover:text-success bg-success-subtle hover:bg-emerald-100 px-3 py-1.5 rounded-lg transition-colors"
                      >
                        Manage <FaArrowRight size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}