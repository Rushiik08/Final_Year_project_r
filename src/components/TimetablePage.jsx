import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  History,
  List,
  MapPin,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Repeat,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  Upload,
  Wrench,
} from "lucide-react";
import { findRoomById } from "../data/campusTwinData.js";
import { demoProfiles } from "../data/demoProfiles.js";
import { labLocationMap } from "../data/labOperations.js";
import {
  ACADEMIC_YEAR_LEVELS,
  ALLOCATION_STATUSES,
  WEEKDAYS,
} from "../data/academicConfig.js";
import {
  canUserModifyAllocation,
  computeTimetableAnalytics,
  generateTimetableCsv,
  getDayOfWeek,
  getLabAvailabilitySummary,
  getVisibleAllocationsForUser,
  getWeekDatesFromDate,
  isActiveReservationAllocation,
  isCancelledAllocation,
  isCompletedAllocation,
  isDraftAllocation,
  isAllocationOwnedByFaculty,
  normalizeText,
  toMinutes,
} from "../utils/allocations.js";
import {
  addDaysToLocalDate,
  formatDisplayDate,
  getLocalDateString,
} from "../utils/date.js";
import { isTicketUnresolved } from "../utils/maintenance.js";
import { getAllInfraImpactAlerts } from "../utils/serverRoom.js";
import AcademicConfigTab from "./AcademicConfigTab.jsx";
import {
  AllocationFormModal,
  CancelAllocationModal,
  RescheduleAllocationModal,
  TimetableCsvImportModal,
} from "./TimetableModals.jsx";

function triggerDownload(filename, text) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function statusPillClass(status) {
  if (status === "Draft") return "tt-pill tt-pill-draft";
  if (status === "Cancelled") return "tt-pill tt-pill-cancelled";
  if (status === "Completed") return "tt-pill tt-pill-completed";
  return "tt-pill tt-pill-published";
}

function availabilityPillClass(state) {
  if (state === "Available") return "tt-avail tt-avail-ok";
  if (state === "Already allocated") return "tt-avail tt-avail-busy";
  if (state === "Potential infrastructure impact" || state === "Insufficient usable computers") {
    return "tt-avail tt-avail-warn";
  }
  return "tt-avail tt-avail-down";
}

export default function TimetablePage({
  currentUser,
  academicConfig,
  labs,
  allocations,
  facultyUsers = [],
  infraState = null,
  tickets = [],
  inventoryHistory = [],
  initialTab = null,
  initialAction = null,
  focusAllocationId = null,
  onSaveSingle,
  onSaveSeries,
  onUpdateSeries,
  onPublishDraft,
  onReschedule,
  onCancel,
  onImportDrafts,
  onUpdateAcademicConfig,
  onOpenMaintenanceForAsset,
  onNavigate,
  onNotify,
}) {
  const role = currentUser?.role || "visitor";
  const isAdmin = role === "admin";
  const isFaculty = role === "faculty";
  const isStudent = role === "student";
  const isStaff = role === "staff";
  const isVisitor = role === "visitor";
  const today = getLocalDateString();

  const defaultTab = isAdmin
    ? "timetable"
    : isFaculty
      ? "my-schedule"
      : isStaff
        ? "lab-schedules"
        : "my-timetable";

  const [tabOverride, setTabOverride] = useState(initialTab);
  const activeTab = tabOverride || defaultTab;

  // View & Date Controls
  const [viewMode, setViewMode] = useState("daily"); // 'daily' | 'weekly' | 'list'
  const focusAlloc = focusAllocationId
    ? allocations.find((a) => a.id === focusAllocationId)
    : null;
  const [selectedDate, setSelectedDate] = useState(
    () => focusAlloc?.date || getLocalDateString(),
  );

  // Timetable Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState("All");
  const [facultyFilter, setFacultyFilter] = useState("All");
  const [labFilter, setLabFilter] = useState("All");
  const [yearFilter, setYearFilter] = useState("All");
  const [batchFilter, setBatchFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  // Availability Filters
  const [availDate, setAvailDate] = useState(() => getLocalDateString());
  const [availStart, setAvailStart] = useState("09:00");
  const [availEnd, setAvailEnd] = useState("11:00");
  const [availDept, setAvailDept] = useState("All");
  const [availBuilding, setAvailBuilding] = useState("All");
  const [availMinCap, setAvailMinCap] = useState(0);
  const [availMinPcs, setAvailMinPcs] = useState(0);
  const [availStatusFilter, setAvailStatusFilter] = useState("All");

  // Reports Filters
  const [reportFrom, setReportFrom] = useState(() => addDaysToLocalDate(getLocalDateString(), -7));
  const [reportTo, setReportTo] = useState(() => addDaysToLocalDate(getLocalDateString(), 14));

  // Modals
  const [formModal, setFormModal] = useState(() =>
    initialAction === "create" ? { initialData: null } : null,
  ); // null | { initialData }
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [importOpen, setImportOpen] = useState(false);

  const visibleAllocations = useMemo(
    () => getVisibleAllocationsForUser(allocations, currentUser, labs),
    [allocations, currentUser, labs],
  );

  // Operational maintenance map per lab (safe non-sensitive reasons for Faculty/Students, deeper detail for Admin)
  const labAdvisoryMap = useMemo(() => {
    const map = {};
    const alerts = infraState
      ? getAllInfraImpactAlerts({ ...infraState, labs, allocations })
      : [];
    for (const lab of labs) {
      const reasons = [];
      if (lab.status !== "Active") {
        reasons.push(`Laboratory status: ${lab.status}`);
      }
      const openTickets = tickets.filter(
        (t) => isTicketUnresolved(t) && t.labId === lab.id,
      );
      if (openTickets.length > 0) {
        reasons.push(
          isAdmin
            ? `${openTickets.length} open ticket(s) (${openTickets.map((t) => t.id).join(", ")})`
            : `${openTickets.length} active maintenance advisory`,
        );
      }
      const infraAffected = alerts.some((a) =>
        a.affectedLabs.some((al) => al.id === lab.id),
      );
      if (infraAffected) {
        reasons.push(
          isAdmin
            ? "Upstream server/switch infrastructure impact detected"
            : "Potential network/infrastructure maintenance impact",
        );
      }
      if (reasons.length > 0) {
        map[lab.id] = reasons;
      }
    }
    return map;
  }, [labs, tickets, infraState, allocations, isAdmin]);

  // Scoped base items for current active tab
  const scopedItems = useMemo(() => {
    if (isFaculty && activeTab === "my-schedule") {
      return visibleAllocations.filter((a) => isAllocationOwnedByFaculty(a, currentUser));
    }
    if (isFaculty && activeTab === "all-allocations") {
      return visibleAllocations.filter((a) => !isDraftAllocation(a));
    }
    return visibleAllocations;
  }, [isFaculty, activeTab, visibleAllocations, currentUser]);

  // Dashboard / Summary counts
  const summaryStats = useMemo(() => {
    const todaySessions = scopedItems.filter(
      (a) => a.date === today && isActiveReservationAllocation(a),
    );
    const upcomingSessions = scopedItems.filter(
      (a) => a.date > today && isActiveReservationAllocation(a),
    );
    const activeLabs = labs.filter((l) => l.status === "Active");
    const scheduledLabIdsNow = new Set(
      todaySessions.map((a) => a.labId),
    );
    const drafts = scopedItems.filter((a) => isDraftAllocation(a));
    const published = scopedItems.filter((a) => a.status === "Published");
    const cancelled = scopedItems.filter((a) => isCancelledAllocation(a));
    const maintAffected = scopedItems.filter(
      (a) => isActiveReservationAllocation(a) && Boolean(labAdvisoryMap[a.labId]),
    );
    const needsReview = scopedItems.filter((a) => a.mappingStatus === "Needs review");

    const nextUpcoming = [...scopedItems]
      .filter((a) => isActiveReservationAllocation(a) && a.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))[0] || null;

    return {
      todayCount: todaySessions.length,
      upcomingCount: upcomingSessions.length,
      activeLabsCount: activeLabs.length,
      scheduledLabsTodayCount: scheduledLabIdsNow.size,
      availableLabsCount: Math.max(0, activeLabs.length - scheduledLabIdsNow.size),
      draftCount: drafts.length,
      publishedCount: published.length,
      cancelledCount: cancelled.length,
      maintAffectedCount: maintAffected.length,
      needsReviewCount: needsReview.length,
      nextUpcoming,
    };
  }, [scopedItems, labs, today, labAdvisoryMap]);

  // Apply Search & Dropdown Filters
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedItems.filter((item) => {
      // Students never see Cancelled sessions inside active calendar views (shown in separate Notice block)
      if (isStudent && isCancelledAllocation(item)) return false;

      if (deptFilter !== "All" && normalizeText(item.department) !== normalizeText(deptFilter)) {
        return false;
      }
      if (facultyFilter !== "All" && item.faculty !== facultyFilter) return false;
      if (labFilter !== "All" && item.labId !== labFilter) return false;
      if (yearFilter !== "All" && item.year !== yearFilter) return false;
      if (batchFilter !== "All" && item.batch !== batchFilter) return false;
      if (statusFilter !== "All" && (item.status || "Published") !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const labName = labs.find((l) => l.id === item.labId)?.name || item.labId;
      const hay = `${item.id} ${item.subject} ${item.faculty} ${labName} ${item.department} ${item.year} ${item.division} ${item.batch} ${item.sessionType}`.toLowerCase();
      return hay.includes(q);
    });
  }, [scopedItems, isStudent, deptFilter, facultyFilter, labFilter, yearFilter, batchFilter, statusFilter, searchQuery, labs]);

  const weekDates = useMemo(
    () => getWeekDatesFromDate(selectedDate, academicConfig.workingDays),
    [selectedDate, academicConfig.workingDays],
  );

  const daySessions = useMemo(
    () =>
      filteredItems
        .filter((a) => a.date === selectedDate)
        .sort((a, b) => a.start.localeCompare(b.start)),
    [filteredItems, selectedDate],
  );

  // Student separate cancelled/rescheduled notices
  const studentNotices = useMemo(() => {
    if (!isStudent) return [];
    return visibleAllocations
      .filter((a) => isCancelledAllocation(a) || Boolean(a.reschedulingReason))
      .sort((a, b) => b.date.localeCompare(a.date) || b.start.localeCompare(a.start));
  }, [isStudent, visibleAllocations]);

  // Lab Availability Summaries
  const labAvailabilities = useMemo(() => {
    return labs
      .map((lab) =>
        getLabAvailabilitySummary(lab, {
          date: availDate,
          start: availStart,
          end: availEnd,
          allocations,
          infraState: isAdmin ? infraState : null,
          tickets,
          requiredComputers: Number(availMinPcs) || 0,
        }),
      )
      .filter((info) => {
        if (availDept !== "All" && info.lab.department !== availDept) return false;
        if (availBuilding !== "All" && info.lab.building !== availBuilding) return false;
        if (Number(availMinCap) > 0 && info.maxCapacity < Number(availMinCap)) return false;
        if (availStatusFilter !== "All" && info.availabilityState !== availStatusFilter) {
          return false;
        }
        return true;
      });
  }, [labs, availDate, availStart, availEnd, allocations, isAdmin, infraState, tickets, availMinPcs, availMinCap, availDept, availBuilding, availStatusFilter]);

  const reportAnalytics = useMemo(() => {
    if (!isAdmin) return null;
    return computeTimetableAnalytics(allocations, {
      labs,
      academicConfig,
      tickets,
      infraState,
      dateFrom: reportFrom,
      dateTo: reportTo,
    });
  }, [isAdmin, allocations, labs, academicConfig, tickets, infraState, reportFrom, reportTo]);

  const handleLocateLab = (labId) => {
    const lab = labs.find((l) => l.id === labId);
    const mapped = labLocationMap[labId];
    const twinRoomId = lab?.roomRef || mapped?.twinRoomId || "";
    const foundRoom = twinRoomId ? findRoomById(twinRoomId) : null;
    if (foundRoom) {
      onNavigate("campustwin", foundRoom.id, foundRoom.level);
      return;
    }
    const mapPlaceId = lab?.mapPlaceId || mapped?.mapPlaceId || "";
    if (mapPlaceId) {
      onNotify?.(
        `${lab?.name || labId} (${lab?.building || "Campus"}${lab?.floor ? ` · ${lab.floor}` : ""}): detailed 3D geometry is unavailable. Opening Campus Map.`,
      );
      onNavigate("twin", mapPlaceId);
      return;
    }
    onNotify?.(`Campus location details are unavailable for ${lab?.name || labId}.`);
  };

  const handleExportCsv = () => {
    const label = isAdmin
      ? "master-timetable"
      : isFaculty
        ? "faculty-schedule"
        : "student-timetable";
    const csv = generateTimetableCsv(filteredItems, { labs });
    triggerDownload(`i2it-${label}-${selectedDate}.csv`, csv);
    onNotify?.(`Exported ${filteredItems.length} timetable record(s) to CSV.`);
  };

  const shiftPeriod = (dir) => {
    const step = viewMode === "weekly" ? 7 * dir : dir;
    setSelectedDate((cur) => addDaysToLocalDate(cur, step));
  };

  if (isVisitor) {
    return (
      <div className="page-content">
        <div className="panel empty-state">
          <ShieldAlert size={22} />
          <strong>Timetable access restricted</strong>
          <span>
            Public visitors cannot view internal timetables, academic configuration, or allocations.
          </span>
        </div>
      </div>
    );
  }

  const timetableTabs = isAdmin
    ? [
        { id: "timetable", label: "Master Timetable", icon: CalendarDays },
        { id: "availability", label: "Lab Availability", icon: Building2 },
        { id: "config", label: "Academic Configuration", icon: Settings2 },
        { id: "reports", label: "Reports & Analytics", icon: BarChart3 },
        { id: "history", label: "Allocation History", icon: History },
      ]
    : isFaculty
      ? [
          { id: "my-schedule", label: "My Schedule", icon: CalendarDays },
          { id: "availability", label: "Lab Availability", icon: Building2 },
          { id: "all-allocations", label: "Campus Timetable", icon: List },
        ]
      : isStaff
        ? [
            { id: "lab-schedules", label: "Assigned Lab Schedules", icon: CalendarDays },
          ]
        : [
            { id: "my-timetable", label: "My Timetable", icon: CalendarDays },
          ];

  const isCalendarTab = ["timetable", "my-schedule", "all-allocations", "my-timetable", "lab-schedules"].includes(
    activeTab,
  );
  const canCreateHere = isAdmin || (isFaculty && activeTab !== "all-allocations");

  const activeSlots = academicConfig.timeSlots.filter((s) => s.status !== "Inactive");
  const allBuildings = Array.from(new Set(labs.map((l) => l.building).filter(Boolean)));
  const facultySource =
    Array.isArray(facultyUsers) && facultyUsers.length > 0
      ? facultyUsers
      : demoProfiles.faculty;
  const allFacultyNames = Array.from(
    new Set([
      ...facultySource.map((f) => f.fullName || f.name).filter(Boolean),
      ...allocations.map((a) => a.faculty).filter(Boolean),
    ]),
  );

  return (
    <div className="page-content timetable-workspace">
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            {isAdmin
              ? "Academic operations / Master timetable"
              : isFaculty
                ? `Faculty scheduling · ${currentUser.name}`
                : isStaff
                  ? `Operations Staff · Assigned Laboratory Schedules`
                  : `Student academic profile · ${currentUser.studentId || currentUser.id}`}
          </span>
          <h1>
            {isAdmin
              ? "Master Timetable & Lab Allocations"
              : isFaculty
                ? "Faculty Schedule & Lab Availability"
                : isStaff
                  ? "Assigned Laboratory Schedules"
                  : "My Practical Timetable"}
          </h1>
          <p>
            {isAdmin
              ? "Manage academic configuration, conflict-free lab schedules, recurring series, and laboratory utilization."
              : isFaculty
                ? "View your teaching schedule, check real lab workstation availability, and publish or reschedule your sessions."
                : isStaff
                  ? "Read-only schedule visibility for laboratories assigned to your technical role."
                  : `${currentUser.department} · ${currentUser.year} · Division ${currentUser.division} · ${currentUser.batch}`}
          </p>
        </div>
        <div className="pc-header-actions no-print">
          {canCreateHere && (
            <button
              type="button"
              className="primary-button"
              onClick={() => setFormModal({ initialData: { date: selectedDate } })}
            >
              <Plus size={15} /> Allocate a Lab
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              className="outline-button"
              onClick={() => setImportOpen(true)}
            >
              <Upload size={14} /> Import CSV
            </button>
          )}
          <button type="button" className="outline-button" onClick={handleExportCsv}>
            <Download size={14} /> Export CSV
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => window.print()}
          >
            <Printer size={14} /> Print
          </button>
        </div>
      </div>

      {/* Role Sub-Navigation Tabs */}
      {timetableTabs.length > 1 && (
        <div className="sr-tabs no-print" role="tablist" aria-label="Timetable views">
          {timetableTabs.map((t) => {
            const IconComp = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                className={`sr-tab ${activeTab === t.id ? "active" : ""}`}
                onClick={() => setTabOverride(t.id)}
              >
                <IconComp size={15} /> {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* CALENDAR / SCHEDULE TABS */}
      {isCalendarTab && (
        <div className="sr-section-stack">
          {/* Summary Strip / KPIs */}
          {isAdmin ? (
            <div className="sr-kpi-grid">
              <article className="panel sr-kpi-card">
                <span>Today / Upcoming</span>
                <strong>{summaryStats.todayCount} / {summaryStats.upcomingCount}</strong>
                <small>Active scheduled practicals</small>
              </article>
              <article className="panel sr-kpi-card">
                <span>Labs (Active / Busy / Free)</span>
                <strong>
                  {summaryStats.activeLabsCount} / {summaryStats.scheduledLabsTodayCount} / {summaryStats.availableLabsCount}
                </strong>
                <small>Calculated from live today schedule</small>
              </article>
              <article className="panel sr-kpi-card">
                <span>Published / Draft / Cancelled</span>
                <strong>
                  {summaryStats.publishedCount} / {summaryStats.draftCount} / {summaryStats.cancelledCount}
                </strong>
                <small>Drafts do not lock laboratories</small>
              </article>
              <article className="panel sr-kpi-card">
                <span>Maintenance Advisories</span>
                <strong>{summaryStats.maintAffectedCount}</strong>
                <small>
                  {summaryStats.needsReviewCount > 0
                    ? `${summaryStats.needsReviewCount} legacy mapping(s) need review`
                    : "Affected active sessions"}
                </small>
              </article>
            </div>
          ) : (
            <div className="summary-strip lab-summary">
              <div>
                <span>Today's practicals</span>
                <strong>{summaryStats.todayCount}</strong>
              </div>
              <div>
                <span>Upcoming sessions</span>
                <strong>{summaryStats.upcomingCount}</strong>
              </div>
              {isFaculty ? (
                <div>
                  <span>Own drafts / cancelled</span>
                  <strong>{summaryStats.draftCount} / {summaryStats.cancelledCount}</strong>
                </div>
              ) : (
                <div>
                  <span>Cancelled / Rescheduled notices</span>
                  <strong>{studentNotices.length}</strong>
                </div>
              )}
              <div>
                <span>Next scheduled session</span>
                <strong>
                  {summaryStats.nextUpcoming
                    ? `${summaryStats.nextUpcoming.date} · ${summaryStats.nextUpcoming.start}`
                    : "None scheduled"}
                </strong>
              </div>
            </div>
          )}

          {/* Student / Faculty Next Practical Spotlight Card */}
          {!isAdmin && summaryStats.nextUpcoming && (
            <section className="panel next-session-card">
              <div>
                <span className="eyebrow">Next scheduled practical</span>
                <h3>
                  {summaryStats.nextUpcoming.subject} ({summaryStats.nextUpcoming.sessionType})
                </h3>
                <p>
                  {labs.find((l) => l.id === summaryStats.nextUpcoming.labId)?.name ||
                    summaryStats.nextUpcoming.labId}{" "}
                  · {summaryStats.nextUpcoming.date} · {summaryStats.nextUpcoming.start}–
                  {summaryStats.nextUpcoming.end} · {summaryStats.nextUpcoming.faculty}
                </p>
              </div>
              <div className="pc-header-actions no-print">
                <button
                  type="button"
                  className="outline-button"
                  onClick={() => handleLocateLab(summaryStats.nextUpcoming.labId)}
                >
                  <Sparkles size={14} /> Navigate to Lab
                </button>
                <button
                  type="button"
                  className="outline-button"
                  onClick={() =>
                    onOpenMaintenanceForAsset({
                      labId: summaryStats.nextUpcoming.labId,
                      allocationId: summaryStats.nextUpcoming.id,
                    })
                  }
                >
                  <Wrench size={14} /> Report Issue
                </button>
              </div>
            </section>
          )}

          {/* View Mode & Filters Toolbar */}
          <section className="panel sr-section-stack">
            <div className="tt-controls-top no-print">
              <div className="segmented" role="group" aria-label="Timetable view mode">
                <button
                  type="button"
                  className={viewMode === "daily" ? "selected" : ""}
                  onClick={() => setViewMode("daily")}
                >
                  Daily View
                </button>
                <button
                  type="button"
                  className={viewMode === "weekly" ? "selected" : ""}
                  onClick={() => setViewMode("weekly")}
                >
                  Weekly Grid
                </button>
                <button
                  type="button"
                  className={viewMode === "list" ? "selected" : ""}
                  onClick={() => setViewMode("list")}
                >
                  List View
                </button>
              </div>

              <div className="tt-date-nav">
                <button
                  type="button"
                  className="outline-button"
                  onClick={() => shiftPeriod(-1)}
                  aria-label="Previous period"
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <button
                  type="button"
                  className="outline-button"
                  onClick={() => setSelectedDate(getLocalDateString())}
                >
                  Today
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  aria-label="Select reference date"
                />
                <button
                  type="button"
                  className="outline-button"
                  onClick={() => shiftPeriod(1)}
                  aria-label="Next period"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>

            <div className="pc-toolbar no-print">
              <label className="pc-search-box">
                <Search size={14} />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search subject, faculty, lab, batch, ID..."
                  aria-label="Search timetable"
                />
              </label>
              <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
                <option value="All">All departments</option>
                {academicConfig.departments.map((d) => (
                  <option key={d.id} value={d.name}>{d.name}</option>
                ))}
              </select>
              {!isStudent && (
                <>
                  <select value={facultyFilter} onChange={(e) => setFacultyFilter(e.target.value)}>
                    <option value="All">All faculty</option>
                    {allFacultyNames.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                  <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}>
                    <option value="All">All year levels</option>
                    {ACADEMIC_YEAR_LEVELS.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                  <select value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
                    <option value="All">All batch filters</option>
                    <option value="All batches">All batches</option>
                    {academicConfig.batches.map((b) => (
                      <option key={b.id} value={b.name}>{b.name}</option>
                    ))}
                  </select>
                </>
              )}
              <select value={labFilter} onChange={(e) => setLabFilter(e.target.value)}>
                <option value="All">All laboratories</option>
                {labs.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
              {!isStudent && (
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="All">All statuses</option>
                  {ALLOCATION_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              )}
            </div>

            {/* DAILY VIEW */}
            {viewMode === "daily" && (
              <div className="sr-section-stack">
                <div className="allocation-date-heading">
                  <div>
                    <span className="eyebrow">Daily schedule</span>
                    <h2>{formatDisplayDate(selectedDate)}</h2>
                  </div>
                  <span className="read-only-tag">
                    {daySessions.length} session(s)
                  </span>
                </div>

                {daySessions.length > 0 ? (
                  <div className="tt-daily-cards">
                    {daySessions.map((item) => {
                      const lab = labs.find((l) => l.id === item.labId);
                      const canEdit = canUserModifyAllocation(item, currentUser);
                      const advisories = labAdvisoryMap[item.labId];
                      return (
                        <article
                          key={item.id}
                          className={`tt-session-card ${isCancelledAllocation(item) ? "allocation-cancelled" : ""}`}
                        >
                          <div className="tt-session-time">
                            <strong>{item.start} – {item.end}</strong>
                            <span>{item.sessionType || "Practical"}</span>
                            <span className={statusPillClass(item.status)}>{item.status}</span>
                          </div>
                          <div className="tt-session-body">
                            <strong>
                              {item.subject}
                              {item.recurrenceSeriesId && (
                                <span className="tt-series-tag" title={`Recurring series ${item.recurrenceSeriesId}`}>
                                  <Repeat size={11} /> Series
                                </span>
                              )}
                              {item.mappingStatus === "Needs review" && isAdmin && (
                                <span className="alloc-warn-tag">Mapping review</span>
                              )}
                            </strong>
                            <small>
                              <Building2 size={12} /> {lab?.name || item.labId} ({lab?.building}, {lab?.floor}) · {item.department}
                            </small>
                            <small>
                              {item.year} · Div {item.division} · {item.batch} · {item.faculty}
                              {item.expectedStudents ? ` · ${item.expectedStudents} students` : ""}
                            </small>
                            {advisories && !isCancelledAllocation(item) && (
                              <span className="alloc-warn-tag" title={advisories.join(" · ")}>
                                <AlertTriangle size={11} /> {advisories[0]}
                              </span>
                            )}
                            {item.reschedulingReason && (
                              <small className="tt-reason-line">
                                Rescheduled: {item.reschedulingReason}
                              </small>
                            )}
                            {item.cancellationReason && (
                              <small className="tt-reason-line danger-text">
                                Cancelled: {item.cancellationReason}
                              </small>
                            )}
                          </div>
                          <div className="table-row-actions no-print">
                            <button
                              type="button"
                              className="row-button"
                              onClick={() => handleLocateLab(item.labId)}
                            >
                              <MapPin size={12} /> Locate
                            </button>
                            <button
                              type="button"
                              className="row-button"
                              onClick={() =>
                                onOpenMaintenanceForAsset({
                                  labId: item.labId,
                                  allocationId: item.id,
                                })
                              }
                            >
                              Report Issue
                            </button>
                            {canEdit && !isCancelledAllocation(item) && !isCompletedAllocation(item) && (
                              <>
                                {isDraftAllocation(item) && (
                                  <button
                                    type="button"
                                    className="row-button"
                                    onClick={() => onPublishDraft(item.id)}
                                  >
                                    Publish
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="row-button"
                                  onClick={() => setFormModal({ initialData: item })}
                                >
                                  <Pencil size={12} /> Edit
                                </button>
                                <button
                                  type="button"
                                  className="row-button"
                                  onClick={() => setRescheduleTarget(item)}
                                >
                                  <RefreshCw size={12} /> Reschedule
                                </button>
                                <button
                                  type="button"
                                  className="row-button cancel-action"
                                  onClick={() => setCancelTarget(item)}
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="empty-state">
                    <CalendarDays size={20} />
                    <strong>No lab sessions scheduled for {formatDisplayDate(selectedDate)}</strong>
                    <span>Try another date or adjust filters.</span>
                  </div>
                )}
              </div>
            )}

            {/* WEEKLY GRID VIEW */}
            {viewMode === "weekly" && (
              <div className="sr-section-stack">
                <div className="allocation-date-heading">
                  <div>
                    <span className="eyebrow">Weekly practical matrix</span>
                    <h2>
                      {weekDates[0]} to {weekDates[weekDates.length - 1]}
                    </h2>
                  </div>
                  <span className="read-only-tag">
                    Sessions spanning multiple slots appear across intersecting rows
                  </span>
                </div>
                <div className="table-scroll">
                  <table className="weekly-grid-table">
                    <thead>
                      <tr>
                        <th>Time Slot</th>
                        {weekDates.map((dStr) => {
                          const dow = WEEKDAYS.find((w) => w.day === getDayOfWeek(dStr));
                          return (
                            <th key={dStr} className={dStr === today ? "today-col" : ""}>
                              <strong>{dow?.short}</strong>
                              <small>{dStr}</small>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {activeSlots.map((slot) => {
                        const slotStartM = toMinutes(slot.start);
                        const slotEndM = toMinutes(slot.end);
                        return (
                          <tr key={slot.id}>
                            <td className="slot-time-cell">
                              <strong>{slot.start}–{slot.end}</strong>
                              <small>{slot.label}</small>
                            </td>
                            {weekDates.map((dStr) => {
                              const cellSessions = filteredItems.filter((item) => {
                                if (item.date !== dStr) return false;
                                const sM = toMinutes(item.start);
                                const eM = toMinutes(item.end);
                                return sM < slotEndM && eM > slotStartM;
                              });
                              return (
                                <td key={dStr} className="weekly-cell">
                                  <div className="weekly-cell-stack">
                                    {cellSessions.map((item) => {
                                      const lab = labs.find((l) => l.id === item.labId);
                                      const spansMultiple =
                                        toMinutes(item.start) < slotStartM ||
                                        toMinutes(item.end) > slotEndM;
                                      return (
                                        <div
                                          key={`${slot.id}-${item.id}`}
                                          className={`weekly-chip ${isCancelledAllocation(item) ? "is-cancelled" : isDraftAllocation(item) ? "is-draft" : ""}`}
                                        >
                                          <strong>{item.subject}</strong>
                                          <small>
                                            {lab?.name || item.labId} · {item.start}–{item.end}
                                          </small>
                                          <small>
                                            {item.year} Div {item.division} ({item.batch})
                                            {spansMultiple ? " · Multi-slot" : ""}
                                          </small>
                                          {labAdvisoryMap[item.labId] && !isCancelledAllocation(item) && (
                                            <span className="weekly-warn">Advisory</span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* LIST VIEW */}
            {viewMode === "list" && (
              <div className="table-scroll">
                <table className="allocation-table">
                  <thead>
                    <tr>
                      <th>Date & Time</th>
                      <th>Laboratory</th>
                      <th>Cohort & Subject</th>
                      <th>Faculty</th>
                      <th>Status</th>
                      <th className="no-print">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...filteredItems]
                      .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
                      .map((item) => {
                        const lab = labs.find((l) => l.id === item.labId);
                        const canEdit = canUserModifyAllocation(item, currentUser);
                        return (
                          <tr
                            key={item.id}
                            className={isCancelledAllocation(item) ? "allocation-cancelled" : ""}
                          >
                            <td>
                              <strong>{item.date}</strong>
                              <small>{item.start}–{item.end}</small>
                            </td>
                            <td>
                              <strong>
                                {lab?.name || item.labId}
                                {labAdvisoryMap[item.labId] && !isCancelledAllocation(item) && (
                                  <span className="alloc-warn-tag">Advisory</span>
                                )}
                              </strong>
                              <small>{lab?.building} · {lab?.floor}</small>
                            </td>
                            <td>
                              <strong>{item.subject}</strong>
                              <small>
                                {item.department} · {item.year} Div {item.division} ({item.batch})
                              </small>
                            </td>
                            <td>{item.faculty}</td>
                            <td>
                              <span className={statusPillClass(item.status)}>{item.status}</span>
                              {item.cancellationReason && (
                                <small className="tt-reason-line">{item.cancellationReason}</small>
                              )}
                            </td>
                            <td className="no-print">
                              <div className="table-row-actions">
                                <button
                                  type="button"
                                  className="row-button"
                                  onClick={() => handleLocateLab(item.labId)}
                                >
                                  Locate
                                </button>
                                {canEdit && !isCancelledAllocation(item) && !isCompletedAllocation(item) && (
                                  <>
                                    {isDraftAllocation(item) && (
                                      <button
                                        type="button"
                                        className="row-button"
                                        onClick={() => onPublishDraft(item.id)}
                                      >
                                        Publish
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="row-button"
                                      onClick={() => setFormModal({ initialData: item })}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="row-button"
                                      onClick={() => setRescheduleTarget(item)}
                                    >
                                      Reschedule
                                    </button>
                                    <button
                                      type="button"
                                      className="row-button cancel-action"
                                      onClick={() => setCancelTarget(item)}
                                    >
                                      Cancel
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
                {filteredItems.length === 0 && (
                  <div className="empty-state">
                    <CalendarDays size={20} />
                    <strong>No allocations match your filters</strong>
                    <span>Reset filters or create a new allocation.</span>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Student Dedicated Cancellation / Rescheduling Notices Panel */}
          {isStudent && studentNotices.length > 0 && (
            <section className="panel sr-section-stack">
              <div>
                <span className="eyebrow">Schedule updates & cancellations</span>
                <h3>Rescheduled & Cancelled Practical Notices</h3>
              </div>
              <div className="config-list">
                {studentNotices.map((n) => (
                  <div className="config-row" key={n.id}>
                    <div>
                      <strong>
                        {n.subject} — {n.status}
                      </strong>
                      <small>
                        {n.date} ({n.start}–{n.end}) · {labs.find((l) => l.id === n.labId)?.name || n.labId}
                        {n.cancellationReason ? ` · Cancellation reason: ${n.cancellationReason}` : ""}
                        {n.reschedulingReason ? ` · Rescheduling reason: ${n.reschedulingReason}` : ""}
                      </small>
                    </div>
                    <span className={statusPillClass(n.status)}>{n.status}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* LAB AVAILABILITY TAB */}
      {activeTab === "availability" && (
        <section className="panel sr-section-stack">
          <div>
            <span className="eyebrow">Real-time reservation & asset readiness</span>
            <h2>Laboratory Availability Finder</h2>
            <p className="muted-text">
              Checks active timetable reservations and usable workstation capacity without treating manual "In use" PC flags as future booking locks.
            </p>
          </div>
          <div className="pc-toolbar">
            <label>
              <span>Date</span>
              <input type="date" value={availDate} onChange={(e) => setAvailDate(e.target.value)} />
            </label>
            <label>
              <span>Start</span>
              <input type="time" value={availStart} onChange={(e) => setAvailStart(e.target.value)} />
            </label>
            <label>
              <span>End</span>
              <input type="time" value={availEnd} onChange={(e) => setAvailEnd(e.target.value)} />
            </label>
            <select value={availDept} onChange={(e) => setAvailDept(e.target.value)}>
              <option value="All">All departments</option>
              {academicConfig.departments.map((d) => (
                <option key={d.id} value={d.name}>{d.name}</option>
              ))}
            </select>
            <select value={availBuilding} onChange={(e) => setAvailBuilding(e.target.value)}>
              <option value="All">All buildings</option>
              {allBuildings.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            <label>
              <span>Min capacity</span>
              <input
                type="number"
                min="0"
                style={{ width: "80px" }}
                value={availMinCap}
                onChange={(e) => setAvailMinCap(e.target.value)}
              />
            </label>
            <label>
              <span>Min usable PCs</span>
              <input
                type="number"
                min="0"
                style={{ width: "80px" }}
                value={availMinPcs}
                onChange={(e) => setAvailMinPcs(e.target.value)}
              />
            </label>
            <select value={availStatusFilter} onChange={(e) => setAvailStatusFilter(e.target.value)}>
              <option value="All">All availability states</option>
              <option value="Available">Available</option>
              <option value="Already allocated">Already allocated</option>
              <option value="Under maintenance">Under maintenance</option>
              <option value="Inactive">Inactive</option>
              <option value="Insufficient usable computers">Insufficient usable computers</option>
              <option value="Potential infrastructure impact">Potential infrastructure impact</option>
            </select>
          </div>

          <div className="avail-card-grid">
            {labAvailabilities.map((info) => (
              <article className="panel avail-card" key={info.lab.id}>
                <div className="avail-card-head">
                  <div>
                    <span className="eyebrow">{info.lab.department}</span>
                    <h3>{info.lab.name}</h3>
                    <small>{info.lab.building} · {info.lab.floor}</small>
                  </div>
                  <span className={availabilityPillClass(info.availabilityState)}>
                    {info.availabilityState}
                  </span>
                </div>
                <div className="avail-metrics">
                  <div>
                    <span>Max capacity</span>
                    <strong>{info.maxCapacity} seats</strong>
                  </div>
                  <div>
                    <span>Registered PCs</span>
                    <strong>{info.registeredCount}</strong>
                  </div>
                  <div>
                    <span>Usable PCs</span>
                    <strong>{info.usableCount}</strong>
                  </div>
                </div>
                {info.overlappingSessions.length > 0 && (
                  <div className="avail-conflict-note">
                    <strong>Existing booking(s) in window:</strong>
                    {info.overlappingSessions.map((s) => (
                      <small key={s.id}>
                        {s.start}–{s.end} · {s.subject} ({s.faculty})
                      </small>
                    ))}
                  </div>
                )}
                {info.maintenanceAdvisory && (
                  <div className="alloc-warn-tag">
                    <AlertTriangle size={12} />{" "}
                    {info.openTicketCount > 0
                      ? `${info.openTicketCount} open maintenance ticket(s)`
                      : info.hasInfraImpact
                        ? "Potential infrastructure impact advisory"
                        : `Lab status: ${info.lab.status}`}
                  </div>
                )}
                <div className="table-row-actions">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={!info.bookableForSlot}
                    onClick={() =>
                      setFormModal({
                        initialData: {
                          labId: info.lab.id,
                          date: availDate,
                          start: availStart,
                          end: availEnd,
                          expectedStudents: Math.min(20, info.maxCapacity),
                        },
                      })
                    }
                  >
                    <Check size={13} /> Book Laboratory
                  </button>
                  <button
                    type="button"
                    className="outline-button"
                    onClick={() => handleLocateLab(info.lab.id)}
                  >
                    <MapPin size={13} /> Locate
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* ADMIN ACADEMIC CONFIGURATION TAB */}
      {isAdmin && activeTab === "config" && (
        <AcademicConfigTab
          academicConfig={academicConfig}
          allocations={allocations}
          facultyUsers={facultyUsers}
          onUpdateConfig={onUpdateAcademicConfig}
          onNotify={onNotify}
        />
      )}

      {/* ADMIN REPORTS & UTILIZATION TAB */}
      {isAdmin && activeTab === "reports" && reportAnalytics && (
        <div className="sr-section-stack">
          <section className="panel sr-section-stack">
            <div className="panel-heading pc-inventory-head">
              <div>
                <span className="eyebrow">Administrator analytics</span>
                <h2>Timetable Utilization & Scheduling Reports</h2>
              </div>
              <div className="pc-toolbar">
                <label>
                  <span>From</span>
                  <input type="date" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} />
                </label>
                <label>
                  <span>To</span>
                  <input type="date" value={reportTo} onChange={(e) => setReportTo(e.target.value)} />
                </label>
              </div>
            </div>
            <div className="sr-kpi-grid">
              <article className="panel sr-kpi-card">
                <span>Total active sessions</span>
                <strong>{reportAnalytics.totalSessions}</strong>
                <small>{reportAnalytics.draftCount} draft(s) excluded</small>
              </article>
              <article className="panel sr-kpi-card">
                <span>Lab / Faculty scheduled hours</span>
                <strong>{reportAnalytics.totalLabHours}h / {reportAnalytics.totalFacultyHours}h</strong>
                <small>Overlapping intervals merged per day</small>
              </article>
              <article className="panel sr-kpi-card">
                <span>Overall lab utilization</span>
                <strong>
                  {reportAnalytics.utilizationAvailable
                    ? `${reportAnalytics.utilizationPercent}%`
                    : "Unavailable"}
                </strong>
                <small>
                  {academicConfig.workingHours?.start}–{academicConfig.workingHours?.end} operating window
                </small>
              </article>
              <article className="panel sr-kpi-card">
                <span>Cancelled / Rescheduled / Maint</span>
                <strong>
                  {reportAnalytics.cancelledCount} / {reportAnalytics.rescheduledCount} / {reportAnalytics.maintenanceAffectedCount}
                </strong>
                <small>Cancelled excluded from utilization</small>
              </article>
            </div>
          </section>

          <div className="sr-two-col">
            <section className="panel">
              <h3>Laboratory Utilization Breakdown</h3>
              <div className="table-scroll">
                <table className="pc-inventory-table">
                  <thead>
                    <tr>
                      <th>Laboratory</th>
                      <th>Scheduled Hours</th>
                      <th>Utilization</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportAnalytics.labUtilizationRows.map((row) => (
                      <tr key={row.labId}>
                        <td><strong>{row.labName}</strong></td>
                        <td>{row.scheduledHours} hrs</td>
                        <td>
                          {row.utilizationPercent !== null ? `${row.utilizationPercent}%` : "Unavailable"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="panel">
              <h3>Faculty Teaching Hours & Dept Sessions</h3>
              <ul className="report-breakdown-list">
                {reportAnalytics.facultyHoursRows.map((row) => (
                  <li key={row.faculty}>
                    <span>{row.faculty}</span>
                    <strong>{row.hours} hrs</strong>
                  </li>
                ))}
              </ul>
              <h3 style={{ marginTop: "14px" }}>Sessions by Department</h3>
              <ul className="report-breakdown-list">
                {reportAnalytics.byDepartment.map(([dept, count]) => (
                  <li key={dept}>
                    <span>{dept}</span>
                    <strong>{count}</strong>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}

      {/* ADMIN ALLOCATION HISTORY TAB */}
      {isAdmin && activeTab === "history" && (
        <section className="panel sr-section-stack">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Database audit trail</span>
              <h2>Scheduling & Academic Configuration History</h2>
            </div>
          </div>
          <div className="history-banner-note">
            <ShieldAlert size={14} />
            <span>
              Persisted in SQL Server AuditHistoryEntries for administrative governance.
            </span>
          </div>
          <div className="history-list-scroll">
            {inventoryHistory
              .filter((e) => e.scope === "timetable")
              .map((entry) => (
                <div className="history-item-row" key={entry.id}>
                  <div className="history-item-top">
                    <strong><Clock size={12} /> {entry.action}</strong>
                    <time>{new Date(entry.timestamp).toLocaleString("en-IN")}</time>
                  </div>
                  <div className="history-item-meta">
                    <span>{entry.labName}</span>
                    {entry.pcHostname && <span> · {entry.pcHostname}</span>}
                    <span> · By {entry.actor}</span>
                  </div>
                  {(entry.details || entry.remarks) && (
                    <small className="muted-text">{entry.details || entry.remarks}</small>
                  )}
                </div>
              ))}
            {inventoryHistory.filter((e) => e.scope === "timetable").length === 0 && (
              <div className="empty-inline">
                No timetable changes recorded in this browser yet.
              </div>
            )}
          </div>
        </section>
      )}

      {/* MODALS */}
      {formModal && (
        <AllocationFormModal
          currentUser={currentUser}
          academicConfig={academicConfig}
          labs={labs}
          allocations={allocations}
          infraState={infraState}
          tickets={tickets}
          facultyUsers={facultyUsers}
          initialData={formModal.initialData}
          onClose={() => setFormModal(null)}
          onSaveSingle={async (payload) => {
            const res = await onSaveSingle(payload);
            if (res?.ok) setFormModal(null);
            return res;
          }}
          onSaveSeries={async (items, meta) => {
            const res = await onSaveSeries(items, meta);
            if (res?.ok) setFormModal(null);
            return res;
          }}
          onUpdateSeries={async (id, updates, scope) => {
            const res = await onUpdateSeries(id, updates, scope);
            if (res?.ok) setFormModal(null);
            return res;
          }}
        />
      )}

      {rescheduleTarget && (
        <RescheduleAllocationModal
          allocation={rescheduleTarget}
          labs={labs}
          allocations={allocations}
          academicConfig={academicConfig}
          onClose={() => setRescheduleTarget(null)}
          onConfirm={async (id, updates) => {
            const res = await onReschedule(id, updates);
            if (res?.ok) setRescheduleTarget(null);
            return res;
          }}
        />
      )}

      {cancelTarget && (
        <CancelAllocationModal
          allocation={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onConfirm={async (id, reason, scope) => {
            const res = await onCancel(id, reason, scope);
            if (res?.ok) setCancelTarget(null);
            return res;
          }}
        />
      )}

      {importOpen && isAdmin && (
        <TimetableCsvImportModal
          currentUser={currentUser}
          allocations={allocations}
          labs={labs}
          academicConfig={academicConfig}
          onClose={() => setImportOpen(false)}
          onImportDrafts={async (validRows) => onImportDrafts(validRows)}
        />
      )}
    </div>
  );
}
