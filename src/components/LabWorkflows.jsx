import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  CircleAlert,
  Computer,
  Download,
  History,
  LayoutGrid,
  MapPin,
  Map as MapIcon,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Server,
  Sparkles,
  Table2,
  Upload,
  Wrench,
} from "lucide-react";
import { labLocationMap } from "../data/labOperations.js";
import { findRoomById } from "../data/campusTwinData.js";
import {
  formatBadgeDate,
  formatDisplayDate,
  getLocalDateString,
} from "../utils/date.js";
import {
  getVisibleAllocationsForUser,
  isActiveReservationAllocation,
  isAllocationOwnedByFaculty,
  isCancelledAllocation,
} from "../utils/allocations.js";
import {
  BULK_PC_STATUSES,
  PC_STATUSES,
  getGlobalInventoryStats,
  getLabStats,
  isLabBookable,
  sortWorkstations,
} from "../utils/inventory.js";
import { getAllInfraImpactAlerts } from "../utils/serverRoom.js";
import { isTicketUnresolved } from "../utils/maintenance.js";
import {
  ActivityHistoryModal,
  CsvImportModal,
  ExportCsvModal,
  LabFormModal,
  ManageInventoryModal,
  PcDecommissionModal,
  PcFormModal,
  StatusRemarkModal,
} from "./LabInventoryModals.jsx";

const sortedAllocations = (items, includeCancelled = false) =>
  [...items]
    .filter((item) => includeCancelled || !isCancelledAllocation(item))
    .sort((a, b) => a.start.localeCompare(b.start));

function Heading({ eyebrow, title, detail, action }) {
  return (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{detail}</p>
      </div>
      {action}
    </div>
  );
}

export function LabOverview({
  role,
  currentUser = null,
  labs,
  allocations,
  infraState,
  history = [],
  onNavigate,
  onNotify,
}) {
  const today = getLocalDateString();
  const visiblePool = useMemo(() => {
    if (!currentUser) return allocations;
    const scoped = getVisibleAllocationsForUser(allocations, currentUser, labs);
    if (currentUser.role === "faculty") {
      return scoped.filter((a) => isAllocationOwnedByFaculty(a, currentUser));
    }
    return scoped;
  }, [allocations, currentUser, labs]);
  const todayItems = sortedAllocations(
    visiblePool.filter((item) => item.date === today && isActiveReservationAllocation(item)),
  );
  const globalStats = getGlobalInventoryStats(labs);
  const next = todayItems.slice(0, 5);
  const student = role === "student";
  const faculty = role === "faculty";
  const admin = role === "admin";
  const activeServers = useMemo(
    () =>
      admin && infraState
        ? infraState.servers.filter((s) => s.status !== "Decommissioned")
        : [],
    [admin, infraState],
  );
  const activeNetDevices = useMemo(
    () =>
      admin && infraState
        ? infraState.networkDevices.filter((d) => d.status !== "Decommissioned")
        : [],
    [admin, infraState],
  );
  const impactAlerts = useMemo(
    () =>
      admin && infraState
        ? getAllInfraImpactAlerts({ ...infraState, labs, allocations })
        : [],
    [admin, infraState, labs, allocations],
  );
  const unconnectedLabsCount = useMemo(() => {
    if (!admin || !infraState) return 0;
    const connectedIds = new Set(
      infraState.labConnections
        .filter((lc) => lc.status !== "Disabled")
        .map((lc) => lc.labId),
    );
    return labs.filter((l) => !connectedIds.has(l.id)).length;
  }, [admin, infraState, labs]);
  const resolveLabLocation = (labId, labObj) => {
    const mapped = labLocationMap[labId];
    const twinRoomId = labObj?.roomRef ?? mapped?.twinRoomId ?? "";
    const foundRoom = twinRoomId ? findRoomById(twinRoomId) : null;
    const mapPlaceId = labObj?.mapPlaceId ?? mapped?.mapPlaceId ?? "";
    return {
      twinRoomId: foundRoom ? foundRoom.id : null,
      floorLevel: foundRoom ? foundRoom.level : null,
      mapPlaceId: mapPlaceId || null,
    };
  };
  const handleLocateLab = (item, lab) => {
    const target = resolveLabLocation(item.labId, lab);
    if (target.twinRoomId) {
      onNavigate("campustwin", target.twinRoomId, target.floorLevel);
      return;
    }
    if (target.mapPlaceId) {
      onNotify?.(
        `${lab?.name || item.labId} (${lab?.building || "Campus"}${lab?.floor ? ` · ${lab.floor}` : ""}) does not have a 3D interior model yet. Opening its Campus Map location.`,
      );
      onNavigate("twin", target.mapPlaceId);
      return;
    }
    onNotify?.(
      `Location unavailable for ${lab?.name || item.labId} in the 3D model and Campus Map.`,
    );
  };
  return (
    <div className="page-content">
      <Heading
        eyebrow="Teaching labs / operations"
        title={
          student
            ? "Your lab timetable"
            : faculty
              ? "Faculty lab operations"
              : "Lab operations overview"
        }
        detail="Department computer labs, scheduled classes, and registered workstations."
        action={
          <span className="data-tag">
            <CalendarDays size={13} /> {formatBadgeDate(today)}
          </span>
        }
      />
      <div className="summary-strip lab-summary">
        <div>
          <span>Computer labs</span>
          <strong>
            {globalStats.activeLabs}
            <small>
              {globalStats.activeLabs === globalStats.totalLabs
                ? " active"
                : ` of ${globalStats.totalLabs} active`}
            </small>
          </strong>
        </div>
        <div>
          <span>{admin ? "Workstations" : "Lab capacity"}</span>
          <strong>
            {admin
              ? globalStats.registered
              : labs.reduce((sum, l) => sum + (Number(l.capacity) || 0), 0)}
            <small>
              {admin ? ` ${globalStats.available} available` : " total seats"}
            </small>
          </strong>
        </div>
        <div>
          <span>Today's allocations</span>
          <strong>
            {todayItems.length}
            <small> published</small>
          </strong>
        </div>
        {admin && (
          <div>
            <span>PCs needing attention</span>
            <strong>
              {globalStats.attentionNeeded}
              <small> manual review</small>
            </strong>
          </div>
        )}
      </div>

      {student && (
        <section className="student-twin-spotlight">
          <div className="spotlight-left">
            <span className="spotlight-badge">
              <Sparkles size={13} /> CAMPUS TWIN 2D + 3D
            </span>
            <h3>Find Your Classrooms, Labs & Facilities</h3>
            <p>
              Navigate floor-by-floor 3D models of the Academic Building, locate workstations and rooms, and trace step-by-step walking routes.
            </p>
          </div>
          <button
            className="spotlight-cta"
            onClick={() => onNavigate("campustwin")}
          >
            Launch Campus Twin Studio <ArrowRight size={15} />
          </button>
        </section>
      )}

      <div className="lab-overview-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Today · {formatDisplayDate(today)}</span>
              <h2>Scheduled lab sessions</h2>
            </div>
            <button
              className="text-link"
              onClick={() => onNavigate("allocations")}
            >
              Open timetable →
            </button>
          </div>
          {next.length ? (
            next.map((item) => {
              const lab = labs.find((entry) => entry.id === item.labId);
              const target = resolveLabLocation(item.labId, lab);
              const has3dRoom = Boolean(target.twinRoomId);
              const hasMapPin = Boolean(target.mapPlaceId);
              return (
                <div className="lab-session-row" key={item.id}>
                  <span className="session-time">
                    {item.start}
                    <small>{item.end}</small>
                  </span>
                  <i className="session-rule" />
                  <div className="session-info">
                    <strong>{item.subject}</strong>
                    <span>
                      {lab?.name} · {item.year}, Division {item.division},{" "}
                      {item.batch}
                    </span>
                    <small>{item.faculty}</small>
                  </div>
                  <div className="session-actions-cell">
                    <button
                      type="button"
                      className="session-locate-twin"
                      onClick={() => handleLocateLab(item, lab)}
                      title={
                        has3dRoom
                          ? "Locate in 3D Campus Twin"
                          : hasMapPin
                            ? "3D model unavailable · Open verified Campus Map location"
                            : "Location unavailable"
                      }
                    >
                      {has3dRoom
                        ? "Locate 3D →"
                        : hasMapPin
                          ? "Campus map →"
                          : "No 3D view"}
                    </button>
                    <span className="published-tag">
                      <Check size={12} />
                      {item.status || "Published"}
                    </span>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="empty-state">
              <CalendarDays size={20} />
              <strong>No allocations for this date</strong>
              <span>Choose another date in the timetable.</span>
            </div>
          )}
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Registered spaces</span>
              <h2>Department labs</h2>
            </div>
            {role === "admin" && (
              <button className="text-link" onClick={() => onNavigate("labs")}>
                Monitor PCs →
              </button>
            )}
          </div>
          <div className="lab-quick-list">
            {labs.slice(0, 6).map((lab) => {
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
                  <span>
                    {admin
                      ? `${stats.available}/${stats.registered} free`
                      : `${lab.capacity} seats`}
                  </span>
                  {admin && attention > 0 && (
                    <i title={`${attention} PC(s) need attention`}>
                      <CircleAlert size={14} />
                    </i>
                  )}
                </div>
              );
            })}
          </div>
          <button
            className="panel-link"
            onClick={() => onNavigate("allocations")}
          >
            {student ? "View published allocations" : "Manage lab timetable"}
            <ArrowRight size={14} />
          </button>
        </section>
      </div>

      {admin && infraState && (
        <div className="admin-infra-dashboard">
          <section className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">Server room & network overview</span>
                <h2>Infrastructure & impact summary</h2>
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
                <span>Infrastructure issues</span>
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
                <span className="eyebrow">Local administrative log</span>
                <h2>Recent activity</h2>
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
                {history.slice(0, 4).map((item) => (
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
                No recent changes logged in this browser yet.
              </div>
            )}
          </section>
        </div>
      )}

      <p className="data-disclaimer">
        Lab names are from the representative campus dataset. PC hostnames, IP
        addresses, classes, and faculty in this build are sample records and
        must be verified by I²IT.
      </p>
    </div>
  );
}

export function LabMonitorPage({
  role,
  permissions = [],
  labs,
  allocations,
  workstations,
  initialLabId,
  history,
  tickets = [],
  onOpenMaintenanceForAsset,
  onSaveLab,
  onUpdateLabStatus,
  onDeleteLab,
  onSavePc,
  onUpdatePcStatus,
  onBulkUpdateStatus,
  onDecommissionPc,
  onReactivatePc,
  onDeletePcPermanently,
  onImportPcs,
  onNotify,
}) {
  const isAdmin = role === "admin";
  const permSet = useMemo(() => new Set(permissions), [permissions]);
  const canView = isAdmin || (role === "staff" && permSet.has("labs.view"));
  const canAddPc = isAdmin || (role === "staff" && permSet.has("pcs.add"));
  const canEditPc = isAdmin || (role === "staff" && permSet.has("pcs.edit"));
  const canChangeStatus = isAdmin || (role === "staff" && permSet.has("pcs.status"));
  const canManageLabs = isAdmin || (role === "staff" && permSet.has("labs.manage"));
  const canExport = isAdmin || (role === "staff" && permSet.has("reports.export"));
  const allLabs = workstations.length ? workstations : labs;
  const [labId, setLabId] = useState(initialLabId || allLabs[0]?.id || "");
  const [date, setDate] = useState(() => getLocalDateString());
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All computers");
  const [sortBy, setSortBy] = useState("seat");
  const [viewMode, setViewMode] = useState("grid");
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [openMenuPcId, setOpenMenuPcId] = useState(null);

  // Modal states
  const [manageModalOpen, setManageModalOpen] = useState(false);
  const [pcModal, setPcModal] = useState(null); // { mode: 'add' | 'edit', pc? }
  const [labModal, setLabModal] = useState(null); // { mode: 'add' | 'edit', lab? }
  const [decommissionPc, setDecommissionPc] = useState(null);
  const [statusModal, setStatusModal] = useState(null); // { mode: 'single' | 'bulk', pc?, initialStatus }
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [historyModal, setHistoryModal] = useState(null); // { pc? }

  const lab = allLabs.find((item) => item.id === labId) || allLabs[0];

  const sessions = sortedAllocations(
    allocations.filter((item) => item.labId === lab?.id && item.date === date),
  );

  const stats = useMemo(() => getLabStats(lab), [lab]);

  const filteredWorkstations = useMemo(() => {
    if (!lab) return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = lab.workstations.filter((pc) => {
      if (statusFilter !== "All computers" && pc.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = `${pc.hostname} ${pc.ip || "unassigned"} seat ${pc.seat} ${pc.seat} ${pc.processor || ""} ${pc.os || ""}`.toLowerCase();
      return haystack.includes(q);
    });
    return sortWorkstations(filtered, sortBy);
  }, [lab, searchQuery, statusFilter, sortBy]);

  if (!canView) {
    return (
      <div className="page-content">
        <div className="panel empty-state">
          <Server size={22} />
          <strong>Inventory permission required</strong>
          <span>
            You need Administrator access or explicit lab view permissions (`labs.view`) to view laboratory workstations.
          </span>
        </div>
      </div>
    );
  }

  const selectLab = (nextId) => {
    setLabId(nextId);
    setSelectedIds(new Set());
    setOpenMenuPcId(null);
  };

  const toggleSelectPc = (pcId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(pcId)) next.delete(pcId);
      else next.add(pcId);
      return next;
    });
  };

  const allFilteredSelected =
    filteredWorkstations.length > 0 &&
    filteredWorkstations.every((pc) => selectedIds.has(pc.id));

  const toggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredWorkstations.forEach((pc) => next.delete(pc.id));
      } else {
        filteredWorkstations.forEach((pc) => next.add(pc.id));
      }
      return next;
    });
  };

  const handleStatusChangeSelect = (pc, nextStatus) => {
    if (nextStatus === pc.status) return;
    if (
      nextStatus === "Needs check" ||
      nextStatus === "Under maintenance" ||
      nextStatus === "Offline"
    ) {
      setStatusModal({
        mode: "single",
        pc,
        initialStatus: nextStatus,
      });
      return;
    }
    onUpdatePcStatus(lab.id, pc.id, nextStatus, {
      issueDescription: "",
      remarks: "",
    });
  };

  const statusToneClass = (status) =>
    `state-${String(status || "available").toLowerCase().replace(/\s+/g, "-")}`;

  return (
    <div className="page-content">
      <Heading
        eyebrow="IT operations / inventory register"
        title="Lab & PC monitor"
        detail="Manage laboratories, workstation specifications, manual IP registers, and published lab schedules."
        action={
          <button
            type="button"
            className="primary-button"
            disabled={!lab}
            onClick={() => setManageModalOpen(true)}
          >
            <Server size={15} />
            Manage Inventory
          </button>
        }
      />

      <div className="lab-monitor-layout">
        <aside className="panel lab-selector">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Department spaces</span>
              <h2>Computer labs ({allLabs.length})</h2>
            </div>
            {canManageLabs && (
              <button
                type="button"
                className="row-button"
                onClick={() => setLabModal({ mode: "add" })}
              >
                <Plus size={12} /> Add Lab
              </button>
            )}
          </div>
          {allLabs.map((item) => {
            const itemStats = getLabStats(item);
            const issues = itemStats.needsCheck + itemStats.underMaintenance;
            return (
              <button
                key={item.id}
                type="button"
                className={`lab-select-row ${item.id === lab?.id ? "selected" : ""}`}
                onClick={() => selectLab(item.id)}
              >
                <Computer size={15} />
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {item.department}
                    {!isLabBookable(item) ? ` · ${item.status}` : ""}
                  </small>
                </span>
                <em>
                  {issues
                    ? `${issues} review`
                    : `${itemStats.registered}/${item.capacity}`}
                </em>
              </button>
            );
          })}
        </aside>

        <div className="lab-detail-column">
          {lab && (
            <>
              <section className="panel lab-detail-head-card">
                <div className="lab-detail-top">
                  <div>
                    <div className="lab-title-row">
                      <span className="eyebrow">{lab.department} · {lab.id}</span>
                      <span className={`lab-status-pill status-${lab.status.toLowerCase().replace(/\s+/g, "-")}`}>
                        {lab.status}
                      </span>
                    </div>
                    <h2>{lab.name}</h2>
                    <p className="lab-meta-line">
                      <MapPin size={13} />
                      {lab.building} · {lab.floor} <span>·</span> Subnet{" "}
                      <code>{lab.subnet || "Not configured"}</code>
                      {lab.gateway && (
                        <>
                          <span>·</span> Gateway <code>{lab.gateway}</code>
                        </>
                      )}
                    </p>
                    {lab.description && (
                      <p className="lab-desc-line">{lab.description}</p>
                    )}
                  </div>
                  <div className="lab-head-actions">
                    {canManageLabs && (
                      <>
                        <button
                          type="button"
                          className="outline-button"
                          onClick={() => setLabModal({ mode: "edit", lab })}
                        >
                          <Pencil size={13} />
                          Edit Lab
                        </button>
                        {lab.status === "Active" ? (
                          <button
                            type="button"
                            className="outline-button"
                            onClick={() => onUpdateLabStatus?.(lab.id, "Inactive")}
                          >
                            Deactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="outline-button"
                            onClick={() => onUpdateLabStatus?.(lab.id, "Active")}
                          >
                            Reactivate
                          </button>
                        )}
                        {role === "admin" && lab.workstations.length === 0 && (
                          <button
                            type="button"
                            className="outline-button cancel-action"
                            onClick={() => {
                              if (window.confirm(`Permanently delete empty laboratory "${lab.name}"?`)) {
                                onDeleteLab?.(lab.id);
                              }
                            }}
                          >
                            Delete Empty Lab
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      className="outline-button"
                      onClick={() => setHistoryModal({ pc: null })}
                    >
                      <History size={13} />
                      View History
                    </button>
                    {onOpenMaintenanceForAsset && (
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => onOpenMaintenanceForAsset({ labId: lab.id })}
                      >
                        <Wrench size={13} />
                        Create Ticket
                      </button>
                    )}
                  </div>
                </div>

                <div className="lab-metrics-strip">
                  <div>
                    <span>Registered PCs</span>
                    <strong>{stats.registered}</strong>
                  </div>
                  <div>
                    <span>Available</span>
                    <strong>{stats.available}</strong>
                  </div>
                  <div>
                    <span>In use</span>
                    <strong>{stats.inUse}</strong>
                  </div>
                  <div>
                    <span>Needs check</span>
                    <strong>{stats.needsCheck}</strong>
                  </div>
                  <div>
                    <span>Under maintenance</span>
                    <strong>{stats.underMaintenance}</strong>
                  </div>
                  <div>
                    <span>Offline</span>
                    <strong>{stats.offline}</strong>
                  </div>
                  <div>
                    <span>Max capacity</span>
                    <strong>
                      {stats.maxCapacity}
                      <small> seats</small>
                    </strong>
                  </div>
                </div>
                {stats.decommissioned > 0 && (
                  <p className="decommissioned-note">
                    {stats.decommissioned} decommissioned workstation record(s) archived in this lab (excluded from active capacity).
                  </p>
                )}
              </section>

              <section className="panel lab-sessions-panel">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">Published timetable</span>
                    <h2>Classes allocated to this lab</h2>
                  </div>
                  <label className="date-compact">
                    <CalendarDays size={14} />
                    <input
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                    />
                  </label>
                </div>
                {sessions.length ? (
                  sessions.map((item) => (
                    <div className="lab-schedule-row" key={item.id}>
                      <strong>
                        {item.start}–{item.end}
                      </strong>
                      <span>
                        {item.subject}
                        <small>
                          {item.year} · Division {item.division} · {item.batch}
                        </small>
                      </span>
                      <em>{item.faculty}</em>
                    </div>
                  ))
                ) : (
                  <div className="empty-inline">
                    No active allocation recorded for {formatDisplayDate(date)}.
                  </div>
                )}
              </section>

              <section className="panel pc-inventory-panel">
                <div className="panel-heading pc-inventory-head">
                  <div>
                    <span className="eyebrow">Manual workstation register</span>
                    <h2>Computer inventory</h2>
                  </div>
                  <div className="pc-header-actions">
                    {canAddPc && (
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => setPcModal({ mode: "add" })}
                      >
                        <Plus size={14} />
                        Add PC
                      </button>
                    )}
                    {canAddPc && (
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => setImportOpen(true)}
                      >
                        <Upload size={14} />
                        Import CSV
                      </button>
                    )}
                    {canExport && (
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => setExportOpen(true)}
                      >
                        <Download size={14} />
                        Export CSV
                      </button>
                    )}
                  </div>
                </div>

                <div className="pc-toolbar">
                  <label className="pc-search-box">
                    <Search size={14} />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search hostname, IP, seat, CPU, OS..."
                      aria-label="Search computers"
                    />
                  </label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filter by status"
                  >
                    <option>All computers</option>
                    {PC_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    aria-label="Sort computers"
                  >
                    <option value="seat">Sort: Seat number</option>
                    <option value="hostname">Sort: Hostname</option>
                    <option value="ip">Sort: IP address</option>
                    <option value="status">Sort: Status</option>
                  </select>
                  <div className="segmented" role="group" aria-label="Display mode">
                    <button
                      type="button"
                      className={viewMode === "grid" ? "selected" : ""}
                      onClick={() => setViewMode("grid")}
                      title="Grid View"
                    >
                      <LayoutGrid size={13} /> Grid
                    </button>
                    <button
                      type="button"
                      className={viewMode === "table" ? "selected" : ""}
                      onClick={() => setViewMode("table")}
                      title="Table View"
                    >
                      <Table2 size={13} /> Table
                    </button>
                  </div>
                  <span className="pc-match-count">
                    {filteredWorkstations.length} of {lab.workstations.length} shown
                  </span>
                </div>

                {selectedIds.size > 0 && (
                  <div className="bulk-action-bar">
                    <span>
                      <strong>{selectedIds.size}</strong> selected
                    </span>
                    <div className="bulk-action-buttons">
                      {BULK_PC_STATUSES.map((status) => (
                        <button
                          key={status}
                          type="button"
                          className="row-button"
                          onClick={() =>
                            setStatusModal({
                              mode: "bulk",
                              initialStatus: status,
                            })
                          }
                        >
                          Mark {status}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="row-button"
                        onClick={() => setExportOpen(true)}
                      >
                        Export selected
                      </button>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => setSelectedIds(new Set())}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}

                {filteredWorkstations.length === 0 ? (
                  <div className="empty-state">
                    <Computer size={22} />
                    <strong>No computers match your current filters</strong>
                    <span>
                      Adjust your search query or status filter, or add a new computer to {lab.name}.
                    </span>
                    {(searchQuery || statusFilter !== "All computers") && (
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => {
                          setSearchQuery("");
                          setStatusFilter("All computers");
                        }}
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : viewMode === "grid" ? (
                  <div className="pc-card-grid">
                    {filteredWorkstations.map((pc) => {
                      const pcOpenCount = tickets.filter(
                        (t) => isTicketUnresolved(t) && t.computerId === pc.id,
                      ).length;
                      return (
                      <article
                        className={`pc-card ${selectedIds.has(pc.id) ? "is-selected" : ""} ${pc.status === "Decommissioned" ? "is-decommissioned" : ""}`}
                        key={pc.id}
                      >
                        <div className="pc-card-top">
                          <label className="pc-check-label">
                            <input
                              type="checkbox"
                              checked={selectedIds.has(pc.id)}
                              onChange={() => toggleSelectPc(pc.id)}
                              aria-label={`Select ${pc.hostname}`}
                            />
                            <span className="pc-icon">
                              <Computer size={15} />
                            </span>
                          </label>
                          <div className="pc-card-title">
                            <strong>
                              {pc.hostname}
                              {pcOpenCount > 0 && (
                                <span className="pc-ticket-badge" title={`${pcOpenCount} unresolved maintenance ticket(s)`}>
                                  {pcOpenCount} ticket{pcOpenCount > 1 ? "s" : ""}
                                </span>
                              )}
                            </strong>
                            <small>
                              Seat {String(pc.seat).padStart(2, "0")} ·{" "}
                              <code>{pc.ip || "Unassigned"}</code>
                            </small>
                          </div>
                          <div className="pc-card-actions">
                            {canEditPc && (
                              <button
                                type="button"
                                className="row-button"
                                onClick={() => setPcModal({ mode: "edit", pc })}
                              >
                                Edit
                              </button>
                            )}
                            <div className="pc-more-wrap">
                              <button
                                type="button"
                                className="icon-button"
                                aria-label={`More actions for ${pc.hostname}`}
                                onClick={() =>
                                  setOpenMenuPcId((cur) => (cur === pc.id ? null : pc.id))
                                }
                              >
                                <MoreVertical size={14} />
                              </button>
                              {openMenuPcId === pc.id && (
                                <div className="pc-more-menu">
                                  {canChangeStatus && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuPcId(null);
                                        setStatusModal({
                                          mode: "single",
                                          pc,
                                          initialStatus: pc.status,
                                        });
                                      }}
                                    >
                                      Update status & remarks
                                    </button>
                                  )}
                                  {onOpenMaintenanceForAsset && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuPcId(null);
                                        onOpenMaintenanceForAsset({
                                          labId: lab.id,
                                          computerId: pc.id,
                                        });
                                      }}
                                    >
                                      Create maintenance ticket
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuPcId(null);
                                      setHistoryModal({ pc });
                                    }}
                                  >
                                    View PC history
                                  </button>
                                  {canChangeStatus && pc.status === "Decommissioned" && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setOpenMenuPcId(null);
                                        await onReactivatePc?.(lab.id, pc.id);
                                      }}
                                    >
                                      Reactivate PC (Available)
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="danger-menu-item"
                                    onClick={() => {
                                      setOpenMenuPcId(null);
                                      setDecommissionPc(pc);
                                    }}
                                  >
                                    Decommission / Delete
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="pc-card-specs">
                          <span>{pc.processor || "Processor: Unknown"}</span>
                          <span>{pc.os || "OS: Unknown"}</span>
                        </div>
                        <div className="pc-card-foot">
                          <span className={`pc-dot-label ${statusToneClass(pc.status)}`}>
                            <i />
                            Manual status
                          </span>
                          <select
                            className={`pc-status-select ${statusToneClass(pc.status)}`}
                            value={pc.status}
                            disabled={!canChangeStatus}
                            aria-label={`Status for ${pc.hostname}`}
                            onChange={(e) => handleStatusChangeSelect(pc, e.target.value)}
                          >
                            {PC_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>
                      </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="pc-inventory-table">
                      <thead>
                        <tr>
                          <th>
                            <input
                              type="checkbox"
                              checked={allFilteredSelected}
                              onChange={toggleSelectAllFiltered}
                              aria-label="Select all visible computers"
                            />
                          </th>
                          <th>Seat</th>
                          <th>Hostname</th>
                          <th>IP address</th>
                          <th>Processor</th>
                          <th>RAM</th>
                          <th>Operating system</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredWorkstations.map((pc) => (
                          <tr
                            key={pc.id}
                            className={pc.status === "Decommissioned" ? "row-decommissioned" : ""}
                          >
                            <td>
                              <input
                                type="checkbox"
                                checked={selectedIds.has(pc.id)}
                                onChange={() => toggleSelectPc(pc.id)}
                                aria-label={`Select ${pc.hostname}`}
                              />
                            </td>
                            <td>
                              <strong>Seat {String(pc.seat).padStart(2, "0")}</strong>
                            </td>
                            <td>
                              <strong>{pc.hostname}</strong>
                              <small>{pc.id}</small>
                            </td>
                            <td>
                              <code>{pc.ip || "Unassigned"}</code>
                            </td>
                            <td>{pc.processor || "Unknown"}</td>
                            <td>{pc.ram || "Unknown"}</td>
                            <td>{pc.os || "Unknown"}</td>
                            <td>
                              <select
                                className={`pc-status-select ${statusToneClass(pc.status)}`}
                                value={pc.status}
                                disabled={!canChangeStatus}
                                aria-label={`Status for ${pc.hostname}`}
                                onChange={(e) => handleStatusChangeSelect(pc, e.target.value)}
                              >
                                {PC_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <div className="table-row-actions">
                                {canEditPc && (
                                  <button
                                    type="button"
                                    className="row-button"
                                    onClick={() => setPcModal({ mode: "edit", pc })}
                                  >
                                    Edit
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="row-button"
                                  onClick={() => setHistoryModal({ pc })}
                                >
                                  History
                                </button>
                                {onOpenMaintenanceForAsset && (
                                  <button
                                    type="button"
                                    className="row-button"
                                    onClick={() =>
                                      onOpenMaintenanceForAsset({
                                        labId: lab.id,
                                        computerId: pc.id,
                                      })
                                    }
                                  >
                                    Ticket
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="row-button cancel-action"
                                  onClick={() => setDecommissionPc(pc)}
                                >
                                  Remove
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      <p className="data-disclaimer">
        Manual inventory register only — statuses, hostnames, and IPv4 addresses are manually maintained records, not live ICMP pings or agent telemetry.
      </p>

      {manageModalOpen && lab && (
        <ManageInventoryModal
          lab={lab}
          allLabs={allLabs}
          filteredCount={filteredWorkstations.length}
          selectedCount={selectedIds.size}
          onClose={() => setManageModalOpen(false)}
          onAddPc={() => setPcModal({ mode: "add" })}
          onEditLab={() => setLabModal({ mode: "edit", lab })}
          onOpenBulk={() =>
            setStatusModal({ mode: "bulk", initialStatus: "Available" })
          }
          onOpenImport={() => setImportOpen(true)}
          onOpenExport={() => setExportOpen(true)}
          onOpenHistory={() => setHistoryModal({ pc: null })}
        />
      )}

      {pcModal && lab && (
        <PcFormModal
          lab={lab}
          allLabs={allLabs}
          pc={pcModal.mode === "edit" ? pcModal.pc : null}
          onClose={() => setPcModal(null)}
          onSave={async (form) => {
            const res = await onSavePc(lab.id, form, pcModal.mode === "edit");
            if (res?.ok) setPcModal(null);
            return res;
          }}
        />
      )}

      {labModal && (
        <LabFormModal
          allLabs={allLabs}
          lab={labModal.mode === "edit" ? labModal.lab : null}
          allocations={allocations}
          onClose={() => setLabModal(null)}
          onSave={async (form) => {
            const res = await onSaveLab(form, labModal.mode === "edit");
            if (res?.ok) {
              setLabModal(null);
              if (labModal.mode === "add") {
                setLabId(form.id);
              }
            }
            return res;
          }}
        />
      )}

      {decommissionPc && lab && (
        <PcDecommissionModal
          lab={lab}
          pc={decommissionPc}
          onClose={() => setDecommissionPc(null)}
          onDecommission={async (pc, reason) => {
            const res = await onDecommissionPc(lab.id, pc.id, reason);
            if (res?.ok) {
              setDecommissionPc(null);
              setSelectedIds((prev) => {
                const next = new Set(prev);
                next.delete(pc.id);
                return next;
              });
            }
            return res;
          }}
          onPermanentDelete={async (pc, reason) => {
            const res = await onDeletePcPermanently(lab.id, pc.id, reason);
            if (res?.ok) {
              setDecommissionPc(null);
              setSelectedIds((prev) => {
                const next = new Set(prev);
                next.delete(pc.id);
                return next;
              });
            }
            return res;
          }}
        />
      )}

      {statusModal && lab && (
        <StatusRemarkModal
          title={
            statusModal.mode === "bulk"
              ? `Bulk update (${selectedIds.size} PCs)`
              : `Update ${statusModal.pc.hostname}`
          }
          subtitle={
            statusModal.mode === "bulk"
              ? `Apply a manual inventory status to ${selectedIds.size} selected workstation(s) in ${lab.name}.`
              : `Record status change and maintenance remarks for ${statusModal.pc.hostname} (Seat ${statusModal.pc.seat}).`
          }
          initialStatus={statusModal.initialStatus}
          allowedStatuses={
            statusModal.mode === "bulk" ? BULK_PC_STATUSES : PC_STATUSES
          }
          requireConfirmation={statusModal.mode === "bulk"}
          onClose={() => setStatusModal(null)}
          onConfirm={async ({ status, issueDescription, remarks }) => {
            if (statusModal.mode === "bulk") {
              const res = await onBulkUpdateStatus(
                lab.id,
                Array.from(selectedIds),
                status,
                { issueDescription, remarks },
              );
              if (res?.ok) {
                setStatusModal(null);
                setSelectedIds(new Set());
              }
              return res;
            }
            const res = await onUpdatePcStatus(lab.id, statusModal.pc.id, status, {
              issueDescription,
              remarks,
            });
            if (res?.ok) setStatusModal(null);
            return res;
          }}
        />
      )}

      {importOpen && lab && (
        <CsvImportModal
          lab={lab}
          allLabs={allLabs}
          onClose={() => setImportOpen(false)}
          onConfirmImport={async (validRows) => {
            const res = await onImportPcs(lab.id, validRows);
            if (res?.ok) setImportOpen(false);
            return res;
          }}
        />
      )}

      {exportOpen && lab && (
        <ExportCsvModal
          lab={lab}
          allLabs={allLabs}
          filteredWorkstations={filteredWorkstations}
          selectedIds={selectedIds}
          onClose={() => setExportOpen(false)}
          onExported={(count, scope) =>
            onNotify?.(`Exported ${count} workstation record(s) (${scope}).`)
          }
        />
      )}

      {historyModal && (
        <ActivityHistoryModal
          history={history}
          lab={lab}
          pcFilter={historyModal.pc}
          onClose={() => setHistoryModal(null)}
        />
      )}
    </div>
  );
}

export function CollegeInformation({ onNavigate }) {
  return (
    <div className="page-content visitor-page">
      <Heading
        eyebrow="Public campus portal"
        title="Welcome to I²IT Pune"
        detail="International Institute of Information Technology, Hinjawadi, Pune."
        action={
          <div className="visitor-action-btns" style={{ display: 'flex', gap: '8px' }}>
            <button className="primary-button" onClick={() => onNavigate("campustwin")}>
              <Sparkles size={15} />
              Open Campus Twin 3D
            </button>
            <button className="secondary-button" onClick={() => onNavigate("twin")}>
              <MapPin size={15} />
              Campus 2D Map
            </button>
          </div>
        }
      />
      <section className="visitor-banner">
        <div>
          <span className="eyebrow">CAMPUS TWIN 2D + 3D</span>
          <h2>Explore the campus in interactive 3D</h2>
          <p>
            Find lecture halls, laboratories, cafeteria, seminar halls and
            restrooms using our live 2D + 3D digital twin with guided walking routes.
          </p>
          <button
            className="visitor-map-cta"
            onClick={() => onNavigate("campustwin")}
          >
            Launch Campus Twin Studio <ArrowRight size={15} />
          </button>
        </div>
        <MapIcon size={66} strokeWidth={1.2} />
      </section>
      <div className="visitor-facilities">
        {[
          { name: "Academic Building", placeId: "academic", roomId: "g-reception", level: 0 },
          { name: "Computer Laboratories (CSE)", placeId: "academic", roomId: "1-cse-lab-1", level: 1 },
          { name: "TPO & Meeting Suites", placeId: "academic", roomId: "2-meet-201", level: 2 },
          { name: "Capstone Project Lab & Boardroom", placeId: "academic", roomId: "3-project-lab", level: 3 },
          { name: "Central Cafeteria & Canteen", placeId: "academic", roomId: "g-cafeteria", level: 0 },
        ].map(({ name, roomId, level }, index) => (
          <article key={roomId || index}>
            <span className="facility-index">0{index + 1}</span>
            <h3>{name}</h3>
            <p>
              Floor-by-floor 3D view with room layout, amenities, and walking route.
            </p>
            <button onClick={() => onNavigate("campustwin", roomId, level)}>
              Locate in 3D Twin <ArrowRight size={13} />
            </button>
          </article>
        ))}
      </div>
      <div className="visitor-only-note">
        Visitor access is limited to public college information and campus
        wayfinding. Lab schedules, classes, student details, and workstation IPs
        are not available in this view.
      </div>
    </div>
  );
}
