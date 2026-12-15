import { useMemo } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  CalendarDays,
  Check,
  CircleAlert,
  Computer,
  FilePlus2,
  KeyRound,
  MapPin,
  Plus,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wrench,
} from "lucide-react";
import { findRoomById } from "../data/campusTwinData.js";
import { labLocationMap } from "../data/labOperations.js";
import {
  getVisibleAllocationsForUser,
  isActiveReservationAllocation,
  isAllocationOwnedByFaculty,
  isPublishedAllocation,
} from "../utils/allocations.js";
import { formatBadgeDate, formatDisplayDate, getLocalDateString } from "../utils/date.js";
import { getGlobalInventoryStats, getLabStats, isLabBookable } from "../utils/inventory.js";
import { isTicketUnresolved } from "../utils/maintenance.js";
import { getAllInfraImpactAlerts } from "../utils/serverRoom.js";

function sortedAllocations(items = []) {
  return [...items].sort((a, b) =>
    `${a.date || ""} ${a.start || ""}`.localeCompare(`${b.date || ""} ${b.start || ""}`),
  );
}

function resolveLabLocation(labId, labObj) {
  const mapped = labLocationMap[labId];
  const twinRoomId = labObj?.roomRef ?? mapped?.twinRoomId ?? "";
  const foundRoom = twinRoomId ? findRoomById(twinRoomId) : null;
  const mapPlaceId = labObj?.mapPlaceId ?? mapped?.mapPlaceId ?? "";
  return {
    twinRoomId: foundRoom ? foundRoom.id : null,
    floorLevel: foundRoom ? foundRoom.level : null,
    mapPlaceId: mapPlaceId || null,
  };
}

function locateLabSpace(labId, lab, onNavigate, onNotify) {
  const target = resolveLabLocation(labId, lab);
  if (target.twinRoomId) {
    onNavigate("campustwin", target.twinRoomId, target.floorLevel);
    return;
  }
  if (target.mapPlaceId) {
    onNotify?.(
      `${lab?.name || labId} (${lab?.building || "Campus"}${lab?.floor ? ` · ${lab.floor}` : ""}) does not have a 3D interior model yet. Opening its Campus Map location.`,
    );
    onNavigate("twin", target.mapPlaceId);
    return;
  }
  onNotify?.(
    `Location unavailable for ${lab?.name || labId} in the 3D model and Campus Map.`,
  );
}

/* ============================================================================
 * 1. ADMINISTRATOR DASHBOARD — Campus Governance, Assets, Users & Infra
 * ========================================================================== */
export function AdminDashboard({
  currentUser,
  userCounts = null,
  labs = [],
  allocations = [],
  tickets = [],
  infraState = null,
  history = [],
  onNavigate,
  onOpenTicket,
}) {
  const today = getLocalDateString();
  const globalStats = getGlobalInventoryStats(labs);
  const activeReservations = useMemo(
    () => sortedAllocations(allocations.filter((a) => isActiveReservationAllocation(a))),
    [allocations],
  );
  const todayAllocs = useMemo(
    () => activeReservations.filter((a) => a.date === today),
    [activeReservations, today],
  );
  const unresolvedTickets = useMemo(
    () => tickets.filter((t) => isTicketUnresolved(t)),
    [tickets],
  );
  const criticalOrHighTickets = unresolvedTickets.filter(
    (t) => t.priority === "Critical" || t.priority === "High",
  ).length;
  const activeServers = useMemo(
    () => (infraState?.servers || []).filter((s) => s.status !== "Decommissioned"),
    [infraState],
  );
  const activeNetDevices = useMemo(
    () => (infraState?.networkDevices || []).filter((d) => d.status !== "Decommissioned"),
    [infraState],
  );
  const impactAlerts = useMemo(
    () => (infraState ? getAllInfraImpactAlerts({ ...infraState, labs, allocations }) : []),
    [infraState, labs, allocations],
  );
  const unconnectedLabsCount = useMemo(() => {
    if (!infraState) return 0;
    const connectedIds = new Set(
      (infraState.labConnections || [])
        .filter((lc) => lc.status !== "Disabled")
        .map((lc) => lc.labId),
    );
    return labs.filter((l) => !connectedIds.has(l.id)).length;
  }, [infraState, labs]);

  const pendingApprovals = userCounts?.pendingApprovals ?? 0;

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Campus governance / administrator control center</span>
          <h1>Administrator Operations Overview</h1>
          <p>
            Signed in as {currentUser.fullName} · Unified view of campus users, laboratories, workstations, infrastructure, tickets, and schedules.
          </p>
        </div>
        <span className="data-tag">
          <CalendarDays size={13} /> {formatBadgeDate(today)}
        </span>
      </div>

      {/* Database-backed KPI cards */}
      <div className="sr-kpi-grid">
        <article className="panel sr-kpi-card">
          <span>Total Users</span>
          <strong>{userCounts?.totalUsers ?? "—"}</strong>
          <small>
            {userCounts
              ? `${userCounts.activeFaculty} Faculty · ${userCounts.activeStudents} Students · ${userCounts.activeStaff} Staff`
              : "Connected to SQL Server Identity"}
          </small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Pending Registration Requests</span>
          <strong>{pendingApprovals}</strong>
          <small>
            {pendingApprovals > 0
              ? "Awaiting Administrator review"
              : "All registrations verified"}
          </small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Total Laboratories</span>
          <strong>{globalStats.totalLabs}</strong>
          <small>{globalStats.activeLabs} active &amp; bookable</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Registered Computers</span>
          <strong>{globalStats.registered}</strong>
          <small>{globalStats.available} available</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>PCs Requiring Maintenance</span>
          <strong>{globalStats.attentionNeeded}</strong>
          <small>{globalStats.underMaintenance} under maintenance · {globalStats.needsCheck} needs check</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Active Maintenance Tickets</span>
          <strong>{unresolvedTickets.length}</strong>
          <small>{criticalOrHighTickets} High / Critical priority</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Today&apos;s Timetable Allocations</span>
          <strong>{todayAllocs.length}</strong>
          <small>{activeReservations.length} total active sessions</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Infrastructure Devices</span>
          <strong>{activeServers.length + activeNetDevices.length}</strong>
          <small>{activeServers.length} servers · {activeNetDevices.length} network devices</small>
        </article>
      </div>

      {/* Administrative Quick Actions */}
      <section className="panel sr-section-stack" style={{ marginBottom: 14 }}>
        <div className="panel-heading" style={{ marginBottom: 4 }}>
          <div>
            <span className="eyebrow">Administrative actions</span>
            <h2>Quick Governance Workflows</h2>
          </div>
        </div>
        <div className="staff-quick-grid">
          <button
            type="button"
            className="primary-button"
            onClick={() => onNavigate("users", "invitations")}
          >
            <KeyRound size={15} /> Create Registration Invitation
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("users", "pending")}
          >
            <UserCheck size={15} /> Approve Users ({pendingApprovals})
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("labs")}
          >
            <Building2 size={15} /> Manage Laboratories
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("labs")}
          >
            <Plus size={15} /> Add Computers
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("serverroom")}
          >
            <Server size={15} /> Manage Infrastructure
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("maintenance")}
          >
            <Wrench size={15} /> Assign Maintenance Tickets
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("allocations", "config")}
          >
            <Settings2 size={15} /> Academic Configuration
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("allocations", "timetable")}
          >
            <CalendarDays size={15} /> View Master Timetable
          </button>
        </div>
      </section>

      <div className="lab-overview-grid">
        {/* Active Maintenance Tickets Queue */}
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Issue triage</span>
              <h2>Active Maintenance Queue</h2>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() => onNavigate("maintenance")}
            >
              Open Maintenance →
            </button>
          </div>
          {unresolvedTickets.length > 0 ? (
            <div className="config-list">
              {unresolvedTickets.slice(0, 5).map((t) => (
                <button
                  type="button"
                  key={t.id}
                  className="config-row"
                  style={{ width: "100%", textAlign: "left", background: "transparent", border: 0, borderBottom: "1px solid var(--border)", cursor: "pointer" }}
                  onClick={() => onOpenTicket?.(t.id)}
                >
                  <div>
                    <strong>{t.title}</strong>
                    <small style={{ display: "block", color: "var(--muted)" }}>
                      {t.id} · {t.reportedByName} · {t.labId || t.category}
                      {t.assignedToName ? ` · Assigned: ${t.assignedToName}` : " · Unassigned"}
                    </small>
                  </div>
                  <span className="tt-series-tag">
                    {t.priority} · {t.status}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <ShieldCheck size={20} />
              <strong>No pending maintenance tickets</strong>
              <span>All campus issues are currently resolved or closed.</span>
            </div>
          )}
        </section>

        {/* Department Labs & Today's Schedule Snapshot */}
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Today · {formatDisplayDate(today)}</span>
              <h2>Lab Fleet &amp; Active Sessions</h2>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() => onNavigate("labs")}
            >
              Monitor PCs →
            </button>
          </div>
          <div className="lab-quick-list">
            {labs.slice(0, 5).map((lab) => {
              const stats = getLabStats(lab);
              const attention = stats.needsCheck + stats.underMaintenance;
              return (
                <div className="lab-quick-row" key={lab.id}>
                  <span className="quick-lab-icon">
                    <Computer size={16} />
                  </span>
                  <div>
                    <strong>{lab.name}</strong>
                    <small>
                      {lab.department}
                      {!isLabBookable(lab) ? ` · ${lab.status}` : ""}
                    </small>
                  </div>
                  <span>{stats.available}/{stats.registered} free</span>
                  {attention > 0 && (
                    <i title={`${attention} PC(s) need attention`}>
                      <CircleAlert size={14} />
                    </i>
                  )}
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className="panel-link"
            onClick={() => onNavigate("allocations", "timetable")}
          >
            View all {todayAllocs.length} allocation(s) today
            <ArrowRight size={14} />
          </button>
        </section>
      </div>

      {infraState && (
        <div className="admin-infra-dashboard">
          <section className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">Server room &amp; network overview</span>
                <h2>Infrastructure &amp; Impact Summary</h2>
              </div>
              <button
                type="button"
                className="text-link"
                onClick={() => onNavigate("serverroom")}
              >
                Manage Server Room →
              </button>
            </div>
            <div className="admin-infra-kpis">
              <div>
                <span>Registered servers</span>
                <strong>{activeServers.length}</strong>
                <small>
                  {activeServers.filter((s) => s.status === "Operational").length} operational
                </small>
              </div>
              <div>
                <span>Network devices</span>
                <strong>{activeNetDevices.length}</strong>
                <small>
                  {activeNetDevices.filter((d) => d.status === "Operational").length} operational
                </small>
              </div>
              <div>
                <span>Racks / Networks</span>
                <strong>
                  {infraState.racks.length} / {infraState.networks.length}
                </strong>
                <small>{unconnectedLabsCount} unlinked lab(s)</small>
              </div>
              <div>
                <span>Impact warnings</span>
                <strong>{impactAlerts.length}</strong>
                <small>
                  {impactAlerts.reduce((sum, a) => sum + a.affectedLabs.length, 0)} lab(s) potentially affected
                </small>
              </div>
            </div>
            {impactAlerts.length > 0 && (
              <div className="admin-impact-strip">
                <AlertTriangle size={15} />
                <span>
                  <strong>Potential impact warning:</strong>{" "}
                  {impactAlerts
                    .map(
                      (a) =>
                        `${a.device.name} (${a.device.status} → ${a.affectedLabs.length} lab(s), ${a.affectedPcCount} PCs)`,
                    )
                    .join(" · ")}
                </span>
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">SQL Server audit log</span>
                <h2>Recent Campus Activity</h2>
              </div>
              <button
                type="button"
                className="text-link"
                onClick={() => onNavigate("serverroom")}
              >
                Full log →
              </button>
            </div>
            {history.length > 0 ? (
              <div className="admin-recent-activity">
                {history.slice(0, 5).map((item) => (
                  <div className="admin-activity-row" key={item.id}>
                    <Activity size={14} />
                    <div>
                      <strong>{item.action}</strong>
                      <small>
                        {item.labName}
                        {item.pcHostname ? ` · ${item.pcHostname}` : ""}
                      </small>
                    </div>
                    <time>{new Date(item.timestamp).toLocaleDateString("en-IN")}</time>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-inline">
                No recent changes recorded in AuditHistoryEntries yet.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. FACULTY DASHBOARD — Teaching Schedule, Lab Availability & Own Issues
 * ========================================================================== */
export function FacultyDashboard({
  currentUser,
  labs = [],
  allocations = [],
  tickets = [],
  notifications = [],
  onNavigate,
  onOpenTicket,
  onNotify,
}) {
  const today = getLocalDateString();
  const myAllocations = useMemo(() => {
    const visible = getVisibleAllocationsForUser(allocations, currentUser, labs);
    return sortedAllocations(
      visible.filter((a) => isAllocationOwnedByFaculty(a, currentUser)),
    );
  }, [allocations, currentUser, labs]);

  const todayMine = myAllocations.filter(
    (a) => a.date === today && isActiveReservationAllocation(a),
  );
  const upcomingMine = myAllocations.filter(
    (a) => a.date >= today && isActiveReservationAllocation(a),
  );
  const myPublishedCount = myAllocations.filter((a) => isPublishedAllocation(a)).length;
  const myDraftCount = myAllocations.filter((a) => a.status === "Draft").length;

  const bookableLabs = labs.filter((l) => isLabBookable(l));
  const totalSeats = labs.reduce((sum, l) => sum + (Number(l.capacity) || 0), 0);
  const myTickets = tickets; // Backend already scopes Faculty to own tickets
  const openTickets = myTickets.filter((t) => isTicketUnresolved(t));
  const unreadCount = notifications.filter((n) => !n.read && !n.isRead).length;

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Academic workspace · {currentUser.department || "Faculty"}</span>
          <h1>Welcome, {currentUser.fullName}</h1>
          <p>
            Manage your laboratory teaching schedule, check workstation availability before booking, and track reported lab issues.
          </p>
        </div>
        <span className="data-tag">
          <CalendarDays size={13} /> {formatBadgeDate(today)}
        </span>
      </div>

      {/* Faculty-only KPIs */}
      <div className="sr-kpi-grid">
        <article className="panel sr-kpi-card">
          <span>Today&apos;s Scheduled Sessions</span>
          <strong>{todayMine.length}</strong>
          <small>{todayMine.length ? "Published practicals today" : "No sessions today"}</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Upcoming Practical Sessions</span>
          <strong>{upcomingMine.length}</strong>
          <small>{myPublishedCount} published · {myDraftCount} draft(s)</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Bookable Laboratories</span>
          <strong>{bookableLabs.length}</strong>
          <small>of {labs.length} labs · {totalSeats} total seats</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>My Reported Lab Issues</span>
          <strong>{myTickets.length}</strong>
          <small>{openTickets.length} open / in progress</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Unread Notifications</span>
          <strong>{unreadCount}</strong>
          <small>Schedule &amp; ticket updates</small>
        </article>
      </div>

      {/* Faculty Quick Actions */}
      <section className="panel sr-section-stack" style={{ marginBottom: 14 }}>
        <div className="panel-heading" style={{ marginBottom: 4 }}>
          <div>
            <span className="eyebrow">Faculty quick actions</span>
            <h2>Teaching &amp; Lab Scheduling</h2>
          </div>
        </div>
        <div className="staff-quick-grid">
          <button
            type="button"
            className="primary-button"
            onClick={() => onNavigate("allocations", "availability")}
          >
            <Building2 size={15} /> Check Laboratory Availability
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("allocations", "create")}
          >
            <FilePlus2 size={15} /> Create Timetable Allocation
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("allocations", "my-schedule")}
          >
            <CalendarDays size={15} /> View My Timetable
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("maintenance")}
          >
            <Wrench size={15} /> Report Laboratory Issue
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("campustwin")}
          >
            <Sparkles size={15} /> Open Campus Twin
          </button>
        </div>
      </section>

      <div className="lab-overview-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Upcoming schedule · From {formatDisplayDate(today)}</span>
              <h2>My Scheduled Sessions</h2>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() => onNavigate("allocations", "my-schedule")}
            >
              Full timetable →
            </button>
          </div>
          {upcomingMine.length > 0 ? (
            upcomingMine.slice(0, 5).map((item) => {
              const lab = labs.find((l) => l.id === item.labId);
              const target = resolveLabLocation(item.labId, lab);
              return (
                <div className="lab-session-row" key={item.id}>
                  <span className="session-time">
                    {item.start}
                    <small>{item.date === today ? "Today" : item.date}</small>
                  </span>
                  <i className="session-rule" />
                  <div className="session-info">
                    <strong>{item.subject}</strong>
                    <span>
                      {lab?.name || item.labId} · {item.year}, Div {item.division}, {item.batch}
                    </span>
                    <small>{item.sessionType || "Practical"} · {item.start}–{item.end}</small>
                  </div>
                  <div className="session-actions-cell">
                    <button
                      type="button"
                      className="session-locate-twin"
                      onClick={() => locateLabSpace(item.labId, lab, onNavigate, onNotify)}
                    >
                      {target.twinRoomId
                        ? "Locate 3D →"
                        : target.mapPlaceId
                          ? "Campus map →"
                          : "No 3D view"}
                    </button>
                    <span className="published-tag">
                      <Check size={12} /> {item.status}
                    </span>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="empty-state">
              <CalendarDays size={20} />
              <strong>No upcoming allocations scheduled</strong>
              <span>Use Check Laboratory Availability or Create Timetable Allocation to book a lab.</span>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Capacity &amp; readiness</span>
              <h2>Laboratory Availability Snapshot</h2>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() => onNavigate("allocations", "availability")}
            >
              Filter by slot →
            </button>
          </div>
          <div className="lab-quick-list">
            {labs.slice(0, 6).map((lab) => {
              const stats = getLabStats(lab);
              const usable = stats.available + stats.inUse;
              return (
                <div className="lab-quick-row" key={lab.id}>
                  <span className="quick-lab-icon">
                    <Building2 size={16} />
                  </span>
                  <div>
                    <strong>{lab.name}</strong>
                    <small>
                      {lab.building || "Academic Block"}{lab.floor ? ` · ${lab.floor}` : ""} · {lab.department}
                    </small>
                  </div>
                  <span>
                    {isLabBookable(lab) ? `${usable || lab.capacity} seats ready` : lab.status}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Faculty Reported Issues & Recent Notifications */}
      <div className="sr-two-col" style={{ marginTop: 14 }}>
        <section className="panel sr-section-stack">
          <div className="panel-heading" style={{ marginBottom: 0 }}>
            <div>
              <span className="eyebrow">Issue tracking</span>
              <h2>My Reported Lab Issues</h2>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() => onNavigate("maintenance")}
            >
              Manage issues →
            </button>
          </div>
          {myTickets.length > 0 ? (
            <div className="config-list">
              {myTickets.slice(0, 4).map((t) => (
                <button
                  type="button"
                  key={t.id}
                  className="config-row"
                  style={{ width: "100%", textAlign: "left", background: "transparent", border: 0, borderBottom: "1px solid var(--border)", cursor: "pointer" }}
                  onClick={() => onOpenTicket?.(t.id)}
                >
                  <div>
                    <strong>{t.title}</strong>
                    <small style={{ display: "block", color: "var(--muted)" }}>
                      {t.id} · {t.labId || t.category}
                    </small>
                  </div>
                  <span className="tt-series-tag">{t.status}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="empty-inline">You have not reported any laboratory issues.</div>
          )}
        </section>

        <section className="panel sr-section-stack">
          <div className="panel-heading" style={{ marginBottom: 0 }}>
            <div>
              <span className="eyebrow">Alerts</span>
              <h2>Recent Notifications</h2>
            </div>
          </div>
          {notifications.length > 0 ? (
            <div className="config-list">
              {notifications.slice(0, 4).map((n) => (
                <div className="config-row" key={n.id}>
                  <div>
                    <strong>{n.title}</strong>
                    <small style={{ display: "block", color: "var(--muted)" }}>{n.message}</small>
                  </div>
                  <span className="tt-series-tag">{n.read || n.isRead ? "Read" : "Unread"}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-inline">No schedule or maintenance notifications right now.</div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. STUDENT DASHBOARD — Personalized Timetable, Wayfinding & Issue Tracking
 * ========================================================================== */
export function StudentDashboard({
  currentUser,
  labs = [],
  allocations = [],
  tickets = [],
  notifications = [],
  onNavigate,
  onOpenTicket,
  onOpenIssueModal,
  onNotify,
}) {
  const today = getLocalDateString();
  const studentProfile = currentUser.studentProfile || {};
  const deptName = currentUser.department || currentUser.departmentName || "";
  const yearLevel = currentUser.year || studentProfile.yearLevel || "";
  const division = currentUser.division || studentProfile.division || "";
  const batch = currentUser.batch || studentProfile.batch || "";

  const mySchedule = useMemo(() => {
    const visible = getVisibleAllocationsForUser(allocations, currentUser, labs);
    return sortedAllocations(visible.filter((a) => isActiveReservationAllocation(a)));
  }, [allocations, currentUser, labs]);

  const todayClasses = mySchedule.filter((a) => a.date === today);
  const upcomingClasses = mySchedule.filter((a) => a.date >= today);

  const assignedLabs = useMemo(() => {
    const scheduledIds = new Set(mySchedule.map((a) => a.labId));
    return labs.filter(
      (l) =>
        scheduledIds.has(l.id) ||
        (deptName && l.department?.toLowerCase() === deptName.toLowerCase()),
    );
  }, [labs, mySchedule, deptName]);

  const openIssues = tickets.filter((t) => isTicketUnresolved(t));
  const unreadCount = notifications.filter((n) => !n.read && !n.isRead).length;

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            Student portal · {studentProfile.studentPrn || currentUser.internalUserId}
          </span>
          <h1>Welcome, {currentUser.fullName}</h1>
          <p>
            {[deptName, yearLevel, division ? `Division ${division}` : "", batch]
              .filter(Boolean)
              .join(" · ") || "Personalized practical timetable, Campus Twin navigation, and issue tracking"}
          </p>
        </div>
        <span className="data-tag">
          <CalendarDays size={13} /> {formatBadgeDate(today)}
        </span>
      </div>

      {/* Student-only KPIs */}
      <div className="sr-kpi-grid">
        <article className="panel sr-kpi-card">
          <span>Today&apos;s Timetable</span>
          <strong>{todayClasses.length}</strong>
          <small>{todayClasses.length ? "Scheduled practical(s) today" : "No practicals today"}</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Upcoming Sessions</span>
          <strong>{upcomingClasses.length}</strong>
          <small>For your division &amp; batch</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Department Labs &amp; Spaces</span>
          <strong>{assignedLabs.length}</strong>
          <small>3D &amp; campus map accessible</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>My Reported Issues</span>
          <strong>{tickets.length}</strong>
          <small>{openIssues.length} open / active</small>
        </article>
        <article className="panel sr-kpi-card">
          <span>Notifications</span>
          <strong>{unreadCount}</strong>
          <small>Unread class or ticket alerts</small>
        </article>
      </div>

      {/* Campus Twin Student Spotlight */}
      <section className="student-twin-spotlight">
        <div className="spotlight-left">
          <span className="spotlight-badge">
            <Sparkles size={13} /> CAMPUS TWIN 2D + 3D
          </span>
          <h3>Find Your Classrooms, Labs &amp; Facilities</h3>
          <p>
            Navigate floor-by-floor 3D models of the Academic Block, locate classrooms and practical labs, and follow indoor walking routes.
          </p>
        </div>
        <button
          type="button"
          className="spotlight-cta"
          onClick={() => onNavigate("campustwin")}
        >
          Launch Campus Twin Studio <ArrowRight size={15} />
        </button>
      </section>

      {/* Student Quick Actions */}
      <section className="panel sr-section-stack" style={{ marginBottom: 14 }}>
        <div className="panel-heading" style={{ marginBottom: 4 }}>
          <div>
            <span className="eyebrow">Student shortcuts</span>
            <h2>Quick Navigation &amp; Support</h2>
          </div>
        </div>
        <div className="staff-quick-grid">
          <button
            type="button"
            className="primary-button"
            onClick={() => onNavigate("allocations")}
          >
            <CalendarDays size={15} /> View My Timetable
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("campustwin", "2-meet-201", 2)}
          >
            <MapPin size={15} /> Find Classroom (3D)
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("campustwin", "1-cse-lab-1", 1)}
          >
            <Building2 size={15} /> Find Laboratory (3D)
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onOpenIssueModal?.()}
          >
            <Wrench size={15} /> Report an Issue
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => onNavigate("maintenance")}
          >
            <Bell size={15} /> Track Reported Issues ({tickets.length})
          </button>
        </div>
      </section>

      <div className="lab-overview-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Personalized schedule</span>
              <h2>Today&apos;s &amp; Upcoming Practicals</h2>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() => onNavigate("allocations")}
            >
              Open timetable →
            </button>
          </div>
          {upcomingClasses.length > 0 ? (
            upcomingClasses.slice(0, 5).map((item) => {
              const lab = labs.find((l) => l.id === item.labId);
              const target = resolveLabLocation(item.labId, lab);
              return (
                <div className="lab-session-row" key={item.id}>
                  <span className="session-time">
                    {item.start}
                    <small>{item.date === today ? "Today" : item.date}</small>
                  </span>
                  <i className="session-rule" />
                  <div className="session-info">
                    <strong>{item.subject}</strong>
                    <span>
                      {lab?.name || item.labId} · {item.year}, Div {item.division}, {item.batch}
                    </span>
                    <small>{item.faculty} · {item.start}–{item.end}</small>
                  </div>
                  <div className="session-actions-cell">
                    <button
                      type="button"
                      className="session-locate-twin"
                      onClick={() => locateLabSpace(item.labId, lab, onNavigate, onNotify)}
                    >
                      {target.twinRoomId
                        ? "Locate 3D →"
                        : target.mapPlaceId
                          ? "Campus map →"
                          : "No 3D view"}
                    </button>
                    <span className="published-tag">
                      <Check size={12} /> {item.status}
                    </span>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="empty-state">
              <CalendarDays size={20} />
              <strong>No upcoming practicals published</strong>
              <span>Published classes matching your department, division, and batch appear here.</span>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Safe room directory</span>
              <h2>Assigned Classrooms &amp; Labs</h2>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() => onNavigate("twin")}
            >
              Campus map →
            </button>
          </div>
          {assignedLabs.length > 0 ? (
            <div className="lab-quick-list">
              {assignedLabs.slice(0, 6).map((lab) => (
                <div className="lab-quick-row" key={lab.id}>
                  <span className="quick-lab-icon">
                    <Building2 size={16} />
                  </span>
                  <div>
                    <strong>{lab.name}</strong>
                    <small>
                      {lab.building || "Academic Block"}{lab.floor ? ` · ${lab.floor}` : ""} · {lab.capacity} seats
                    </small>
                  </div>
                  <button
                    type="button"
                    className="session-locate-twin"
                    onClick={() => locateLabSpace(lab.id, lab, onNavigate, onNotify)}
                  >
                    Find →
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-inline">
              Use Campus Twin or Campus Map to explore campus rooms and facilities.
            </div>
          )}
        </section>
      </div>

      {/* Own Reported Issues + Notifications */}
      <div className="sr-two-col" style={{ marginTop: 14 }}>
        <section className="panel sr-section-stack">
          <div className="panel-heading" style={{ marginBottom: 0 }}>
            <div>
              <span className="eyebrow">Support tickets</span>
              <h2>My Reported Issues</h2>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() => onNavigate("maintenance")}
            >
              Track all →
            </button>
          </div>
          {tickets.length > 0 ? (
            <div className="config-list">
              {tickets.slice(0, 4).map((t) => (
                <button
                  type="button"
                  key={t.id}
                  className="config-row"
                  style={{ width: "100%", textAlign: "left", background: "transparent", border: 0, borderBottom: "1px solid var(--border)", cursor: "pointer" }}
                  onClick={() => onOpenTicket?.(t.id)}
                >
                  <div>
                    <strong>{t.title}</strong>
                    <small style={{ display: "block", color: "var(--muted)" }}>
                      {t.id} · Seat {t.seatNumber || "General"}
                    </small>
                  </div>
                  <span className="tt-series-tag">{t.status}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="empty-inline">No reported issues submitted from this account.</div>
          )}
        </section>

        <section className="panel sr-section-stack">
          <div className="panel-heading" style={{ marginBottom: 0 }}>
            <div>
              <span className="eyebrow">Recent updates</span>
              <h2>Notifications</h2>
            </div>
          </div>
          {notifications.length > 0 ? (
            <div className="config-list">
              {notifications.slice(0, 4).map((n) => (
                <div className="config-row" key={n.id}>
                  <div>
                    <strong>{n.title}</strong>
                    <small style={{ display: "block", color: "var(--muted)" }}>{n.message}</small>
                  </div>
                  <span className="tt-series-tag">{n.read || n.isRead ? "Read" : "Unread"}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-inline">No notifications right now.</div>
          )}
        </section>
      </div>
    </div>
  );
}
