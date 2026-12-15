import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Download,
  History,
  Layers,
  Link2,
  MapPin,
  Network,
  Pencil,
  Plus,
  Router,
  Search,
  Server,
  ShieldAlert,
  Upload,
  Wrench,
} from "lucide-react";
import { campusPlaces } from "../data/campusMap.js";
import { findRoomById } from "../data/campusTwinData.js";
import {
  INFRA_STATUSES,
  NETWORK_DEVICE_TYPES,
  SERVER_TYPES,
} from "../data/serverRoomData.js";
import { getLocalDateString } from "../utils/date.js";
import { escapeCsvCell, getLabStats } from "../utils/inventory.js";
import {
  getAllInfraImpactAlerts,
  getRackOccupancy,
  generateNetworkDevicesCsv,
  generateServersCsv,
} from "../utils/serverRoom.js";
import NetworkTopologyView from "./NetworkTopologyView.jsx";
import {
  InfraConnectionModal,
  InfraStatusModal,
  LabConnectionModal,
  NetworkDeviceFormModal,
  NetworkFormModal,
  RackFormModal,
  ServerFormModal,
  ServerRoomCsvImportModal,
  ServerRoomLocationModal,
} from "./ServerRoomModals.jsx";

const TABS = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "servers", label: "Servers", icon: Server },
  { id: "devices", label: "Network Devices", icon: Router },
  { id: "racks", label: "Server Racks", icon: Layers },
  { id: "connectivity", label: "Lab Connectivity", icon: Link2 },
  { id: "topology", label: "Network Topology", icon: Network },
  { id: "history", label: "Activity History", icon: History },
];

function triggerDownload(filename, csvText) {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function ServerRoomPage({
  role,
  permissions = [],
  infraState,
  labs,
  allocations,
  history,
  onSaveServer,
  onSaveNetworkDevice,
  onUpdateInfraStatus,
  onSaveRack,
  onDeactivateRack,
  onSaveNetwork,
  onUpdateNetworkStatus,
  onSaveLabConnection,
  onDeleteLabConnection,
  onSaveInfraConnection,
  onDeleteInfraConnection,
  onImportServers,
  onImportDevices,
  onSaveLocation,
  onCreateMaintenanceTicket,
  onNavigate,
  onNotify,
}) {
  const permSet = useMemo(() => new Set(permissions), [permissions]);
  const isAdmin =
    role === "admin" ||
    (role === "staff" &&
      (permSet.has("servers.view") ||
        permSet.has("network.view") ||
        permSet.has("topology.view")));
  const {
    servers,
    networkDevices,
    racks,
    networks,
    infraConnections,
    labConnections,
    serverRoomLocation,
  } = infraState;

  const [activeTab, setActiveTab] = useState("overview");
  const [selectedRackId, setSelectedRackId] = useState(racks[0]?.id || "");

  // Search & filter state
  const [serverQuery, setServerQuery] = useState("");
  const [serverTypeFilter, setServerTypeFilter] = useState("All");
  const [serverStatusFilter, setServerStatusFilter] = useState("All");
  const [serverRackFilter, setServerRackFilter] = useState("All");
  const [serverNetFilter, setServerNetFilter] = useState("All");

  const [deviceQuery, setDeviceQuery] = useState("");
  const [deviceTypeFilter, setDeviceTypeFilter] = useState("All");
  const [deviceStatusFilter, setDeviceStatusFilter] = useState("All");
  const [deviceRackFilter, setDeviceRackFilter] = useState("All");
  const [deviceNetFilter, setDeviceNetFilter] = useState("All");

  // History filters
  const [historyDeviceFilter, setHistoryDeviceFilter] = useState("All");
  const [historyActionFilter, setHistoryActionFilter] = useState("All");
  const [historyLabFilter, setHistoryLabFilter] = useState("All");
  const [historyDateFilter, setHistoryDateFilter] = useState("");

  // Modals
  const [serverModal, setServerModal] = useState(null);
  const [deviceModal, setDeviceModal] = useState(null);
  const [rackModal, setRackModal] = useState(null);
  const [networkModal, setNetworkModal] = useState(null);
  const [labConnModal, setLabConnModal] = useState(null);
  const [infraConnModal, setInfraConnModal] = useState(null);
  const [statusModal, setStatusModal] = useState(null); // { kind: 'server'|'device', entity, initialStatus }
  const [importModal, setImportModal] = useState(null); // 'servers' | 'devices'
  const [locationModalOpen, setLocationModalOpen] = useState(false);

  const activeServers = useMemo(
    () => servers.filter((s) => s.status !== "Decommissioned"),
    [servers],
  );
  const activeDevices = useMemo(
    () => networkDevices.filter((d) => d.status !== "Decommissioned"),
    [networkDevices],
  );
  const allActiveInfra = useMemo(
    () => [...activeServers, ...activeDevices],
    [activeServers, activeDevices],
  );

  const connectedLabIds = useMemo(
    () =>
      new Set(
        labConnections
          .filter((lc) => lc.status !== "Disabled")
          .map((lc) => lc.labId),
      ),
    [labConnections],
  );

  const unconnectedLabs = useMemo(
    () => labs.filter((l) => !connectedLabIds.has(l.id)),
    [labs, connectedLabIds],
  );

  const impactAlerts = useMemo(
    () => getAllInfraImpactAlerts({ ...infraState, labs, allocations }),
    [infraState, labs, allocations],
  );

  const infraHistory = useMemo(
    () =>
      history.filter(
        (h) => h.scope === "infra" || h.action?.includes("Server") || h.action?.includes("Network") || h.action?.includes("Rack") || h.action?.includes("Laboratory connection"),
      ),
    [history],
  );

  const filteredServers = useMemo(() => {
    const q = serverQuery.trim().toLowerCase();
    return servers.filter((s) => {
      if (serverTypeFilter !== "All" && s.type !== serverTypeFilter) return false;
      if (serverStatusFilter !== "All" && s.status !== serverStatusFilter) return false;
      if (serverRackFilter !== "All" && s.rackId !== serverRackFilter) return false;
      if (serverNetFilter !== "All" && s.networkId !== serverNetFilter) return false;
      if (!q) return true;
      const hay = `${s.name} ${s.hostname} ${s.ip || ""} ${s.manufacturer || ""} ${s.model || ""} ${s.rackId || ""} ${s.id}`.toLowerCase();
      return hay.includes(q);
    });
  }, [servers, serverQuery, serverTypeFilter, serverStatusFilter, serverRackFilter, serverNetFilter]);

  const filteredDevices = useMemo(() => {
    const q = deviceQuery.trim().toLowerCase();
    return networkDevices.filter((d) => {
      if (deviceTypeFilter !== "All" && d.type !== deviceTypeFilter) return false;
      if (deviceStatusFilter !== "All" && d.status !== deviceStatusFilter) return false;
      if (deviceRackFilter !== "All" && d.rackId !== deviceRackFilter) return false;
      if (deviceNetFilter !== "All" && d.networkId !== deviceNetFilter) return false;
      if (!q) return true;
      const hay = `${d.name} ${d.type} ${d.ip || ""} ${d.manufacturer || ""} ${d.model || ""} ${d.rackId || ""} ${d.id}`.toLowerCase();
      return hay.includes(q);
    });
  }, [networkDevices, deviceQuery, deviceTypeFilter, deviceStatusFilter, deviceRackFilter, deviceNetFilter]);

  const activeRack = racks.find((r) => r.id === selectedRackId) || racks[0];
  const rackOccupancy = useMemo(
    () => (activeRack ? getRackOccupancy(activeRack, servers, networkDevices) : null),
    [activeRack, servers, networkDevices],
  );

  const filteredHistory = useMemo(() => {
    return history.filter((item) => {
      if (historyDeviceFilter !== "All" && item.pcId !== historyDeviceFilter) return false;
      if (historyActionFilter !== "All" && item.action !== historyActionFilter) return false;
      if (historyLabFilter !== "All" && item.labId !== historyLabFilter) return false;
      if (historyDateFilter) {
        const localDate = getLocalDateString(new Date(item.timestamp));
        if (localDate !== historyDateFilter) return false;
      }
      return true;
    });
  }, [history, historyDeviceFilter, historyActionFilter, historyLabFilter, historyDateFilter]);

  const historyActionTypes = useMemo(
    () => Array.from(new Set(history.map((h) => h.action).filter(Boolean))),
    [history],
  );

  if (!isAdmin) {
    return (
      <div className="page-content">
        <div className="panel empty-state">
          <ShieldAlert size={22} />
          <strong>Administrator access required</strong>
          <span>
            Server room inventory, network topology, and private infrastructure IPs are restricted to Administrator in this frontend demo.
          </span>
        </div>
      </div>
    );
  }

  const twinRoom = serverRoomLocation?.twinRoomId
    ? findRoomById(serverRoomLocation.twinRoomId)
    : null;
  const mapPlace = serverRoomLocation?.mapPlaceId
    ? campusPlaces.find((p) => p.id === serverRoomLocation.mapPlaceId)
    : null;

  const handleLocateServerRoom = () => {
    if (twinRoom) {
      onNavigate("campustwin", twinRoom.id, twinRoom.level);
      return;
    }
    if (mapPlace) {
      onNavigate("twin", mapPlace.id);
      return;
    }
    setLocationModalOpen(true);
  };

  const statusPillClass = (status) =>
    `infra-pill status-${String(status || "").toLowerCase().replace(/\s+/g, "-")}`;

  const renderStatusSelect = (kind, entity) => (
    <select
      className="pc-status-select"
      value={entity.status}
      aria-label={`Manual status for ${entity.name}`}
      onChange={(e) => {
        const nextStatus = e.target.value;
        if (nextStatus === entity.status) return;
        setStatusModal({ kind, entity, initialStatus: nextStatus });
      }}
    >
      {INFRA_STATUSES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">IT governance / server room & network</span>
          <h1>Server room & infrastructure</h1>
          <p>
            Manually maintained server inventory, switches, racks, logical topology, and laboratory network links.
          </p>
        </div>
        <div className="sr-head-actions">
          <button
            type="button"
            className="outline-button"
            onClick={handleLocateServerRoom}
          >
            <MapPin size={14} />
            {twinRoom || mapPlace ? "Locate Server Room" : "Location not configured"}
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => setLocationModalOpen(true)}
          >
            <Pencil size={13} />
            Spatial Ref
          </button>
        </div>
      </div>

      {/* Functional Sub-navigation Tabs */}
      <div className="sr-tabs" role="tablist" aria-label="Server room sections">
        {TABS.map(({ id, label, icon: TabIcon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`sr-tab ${activeTab === id ? "active" : ""}`}
            onClick={() => setActiveTab(id)}
          >
            <TabIcon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="sr-section-stack">
          <div className="sr-kpi-grid">
            <article className="panel sr-kpi-card">
              <span>Registered servers</span>
              <strong>{activeServers.length}</strong>
              <small>{servers.length - activeServers.length} decommissioned</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Network devices</span>
              <strong>{activeDevices.length}</strong>
              <small>switches, firewalls & APs</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Operational</span>
              <strong>
                {allActiveInfra.filter((d) => d.status === "Operational").length}
              </strong>
              <small>manual status</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Offline</span>
              <strong>
                {allActiveInfra.filter((d) => d.status === "Offline").length}
              </strong>
              <small>manual status</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Under maintenance</span>
              <strong>
                {
                  allActiveInfra.filter(
                    (d) =>
                      d.status === "Under maintenance" || d.status === "Needs check",
                  ).length
                }
              </strong>
              <small>review / maintenance</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Server racks</span>
              <strong>{racks.length}</strong>
              <small>{racks.filter((r) => r.status === "Active").length} active</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Connected labs</span>
              <strong>{connectedLabIds.size}</strong>
              <small>of {labs.length} laboratories</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Labs unconfigured</span>
              <strong>{unconnectedLabs.length}</strong>
              <small>without switch link</small>
            </article>
          </div>

          <section className="panel sr-quick-actions-panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">Infrastructure actions</span>
                <h2>Quick management</h2>
              </div>
              <span className="read-only-tag">ILLUSTRATIVE SAMPLE DATA · NO LIVE PING</span>
            </div>
            <div className="sr-quick-buttons">
              <button
                type="button"
                className="primary-button"
                onClick={() => setServerModal({ mode: "add" })}
              >
                <Plus size={14} /> Add Server
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => setDeviceModal({ mode: "add" })}
              >
                <Plus size={14} /> Add Network Device
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => setRackModal({ mode: "add" })}
              >
                <Layers size={14} /> Add Rack
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => setLabConnModal({ mode: "add" })}
              >
                <Link2 size={14} /> Connect Laboratory
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => setActiveTab("topology")}
              >
                <Network size={14} /> View Network Topology
              </button>
            </div>
          </section>

          <div className="sr-two-col">
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Topology-derived warnings</span>
                  <h2>Potential infrastructure impact</h2>
                </div>
                <span>{impactAlerts.length} device(s)</span>
              </div>
              {impactAlerts.length > 0 ? (
                <div className="sr-impact-list">
                  {impactAlerts.map((alert) => (
                    <div className="sr-impact-card" key={alert.device.id}>
                      <div className="sr-impact-head">
                        <AlertTriangle size={15} />
                        <strong>
                          {alert.device.name} ({alert.device.status})
                        </strong>
                      </div>
                      <p>
                        May affect{" "}
                        <strong>{alert.affectedLabs.length}</strong> lab(s) (
                        {alert.affectedPcCount} PCs),{" "}
                        <strong>{alert.upcomingSessions.length}</strong> upcoming session(s), and{" "}
                        <strong>{alert.affectedDevices.length}</strong> downstream device(s).
                      </p>
                      {alert.affectedLabs.length > 0 && (
                        <small>
                          Labs: {alert.affectedLabs.map((l) => l.name).join(", ")} · Derived from manual topology; existing PC statuses preserved.
                        </small>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-inline">
                  No Offline or Under maintenance devices currently impacting connected labs.
                </div>
              )}
              {unconnectedLabs.length > 0 && (
                <div className="sr-unconnected-box">
                  <strong>Laboratories without network connection:</strong>{" "}
                  {unconnectedLabs.map((l) => l.name).join(", ")}
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => setActiveTab("connectivity")}
                  >
                    Configure →
                  </button>
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Local log</span>
                  <h2>Recent infrastructure activity</h2>
                </div>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setActiveTab("history")}
                >
                  View all →
                </button>
              </div>
              {infraHistory.length > 0 ? (
                <div className="sr-recent-history">
                  {infraHistory.slice(0, 6).map((item) => (
                    <div className="history-item-row" key={item.id}>
                      <div className="history-item-top">
                        <strong>{item.action}</strong>
                        <time>{new Date(item.timestamp).toLocaleString("en-IN")}</time>
                      </div>
                      <div className="history-item-meta">
                        <span>{item.pcHostname || item.labName}</span>
                        {item.details && <span> · {item.details}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-inline">
                  No infrastructure changes logged yet in this browser. Add or update a server, switch, rack, or lab connection to record activity.
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: SERVERS */}
      {activeTab === "servers" && (
        <section className="panel sr-section-stack">
          <div className="panel-heading pc-inventory-head">
            <div>
              <span className="eyebrow">Compute register</span>
              <h2>Servers ({filteredServers.length})</h2>
            </div>
            <div className="pc-header-actions">
              <button
                type="button"
                className="primary-button"
                onClick={() => setServerModal({ mode: "add" })}
              >
                <Plus size={14} /> Add Server
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => setImportModal("servers")}
              >
                <Upload size={14} /> Import CSV
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => {
                  triggerDownload(
                    `i2it-servers-${getLocalDateString()}.csv`,
                    generateServersCsv(filteredServers, { racks, networks }),
                  );
                  onNotify?.(`Exported ${filteredServers.length} server record(s).`);
                }}
              >
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>

          <div className="pc-toolbar">
            <label className="pc-search-box">
              <Search size={14} />
              <input
                value={serverQuery}
                onChange={(e) => setServerQuery(e.target.value)}
                placeholder="Search name, hostname, IP, model, rack..."
                aria-label="Search servers"
              />
            </label>
            <select value={serverTypeFilter} onChange={(e) => setServerTypeFilter(e.target.value)}>
              <option value="All">All server types</option>
              {SERVER_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <select value={serverStatusFilter} onChange={(e) => setServerStatusFilter(e.target.value)}>
              <option value="All">All statuses</option>
              {INFRA_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select value={serverRackFilter} onChange={(e) => setServerRackFilter(e.target.value)}>
              <option value="All">All racks</option>
              {racks.map((r) => (
                <option key={r.id} value={r.id}>{r.id}</option>
              ))}
            </select>
            <select value={serverNetFilter} onChange={(e) => setServerNetFilter(e.target.value)}>
              <option value="All">All networks</option>
              {networks.map((n) => (
                <option key={n.id} value={n.id}>{n.name}</option>
              ))}
            </select>
          </div>

          <div className="table-scroll">
            <table className="pc-inventory-table">
              <thead>
                <tr>
                  <th>Server / Hostname</th>
                  <th>Type</th>
                  <th>IP & Network</th>
                  <th>Specs</th>
                  <th>Rack Position</th>
                  <th>Manual Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredServers.map((srv) => {
                  const net = networks.find((n) => n.id === srv.networkId);
                  return (
                    <tr
                      key={srv.id}
                      className={srv.status === "Decommissioned" ? "row-decommissioned" : ""}
                    >
                      <td>
                        <strong>{srv.name}</strong>
                        <small>{srv.hostname} · {srv.id}</small>
                      </td>
                      <td>
                        {srv.type}
                        <small>{srv.manufacturer} {srv.model}</small>
                      </td>
                      <td>
                        <code>{srv.ip || "Unassigned"}</code>
                        <small>{net ? net.name : "Unassigned"}</small>
                      </td>
                      <td>
                        {srv.processor || "—"}
                        <small>{[srv.ram, srv.os].filter(Boolean).join(" · ") || "Specs unset"}</small>
                      </td>
                      <td>
                        {srv.rackId ? `${srv.rackId} · U${srv.rackStartUnit} (${srv.rackHeight || 1}U)` : "Unmounted"}
                      </td>
                      <td>{renderStatusSelect("server", srv)}</td>
                      <td>
                        <div className="table-row-actions">
                          <button
                            type="button"
                            className="row-button"
                            onClick={() => setServerModal({ mode: "edit", server: srv })}
                          >
                            Edit
                          </button>
                          {onCreateMaintenanceTicket && (
                            <button
                              type="button"
                              className="row-button"
                              onClick={() =>
                                onCreateMaintenanceTicket({
                                  serverId: srv.id,
                                  rackId: srv.rackId || "",
                                  category: "Server unavailable",
                                })
                              }
                            >
                              Create Ticket
                            </button>
                          )}
                          {srv.status !== "Decommissioned" && (
                            <button
                              type="button"
                              className="row-button cancel-action"
                              onClick={() =>
                                setStatusModal({
                                  kind: "server",
                                  entity: srv,
                                  initialStatus: "Decommissioned",
                                })
                              }
                            >
                              Decommission
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!filteredServers.length && (
              <div className="empty-state">
                <Server size={20} />
                <strong>No servers match your filters</strong>
                <span>Try clearing filters or add a new server record.</span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: NETWORK DEVICES */}
      {activeTab === "devices" && (
        <section className="panel sr-section-stack">
          <div className="panel-heading pc-inventory-head">
            <div>
              <span className="eyebrow">Switching, routing & security</span>
              <h2>Network devices ({filteredDevices.length})</h2>
            </div>
            <div className="pc-header-actions">
              <button
                type="button"
                className="primary-button"
                onClick={() => setDeviceModal({ mode: "add" })}
              >
                <Plus size={14} /> Add Network Device
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => setImportModal("devices")}
              >
                <Upload size={14} /> Import CSV
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => {
                  triggerDownload(
                    `i2it-network-devices-${getLocalDateString()}.csv`,
                    generateNetworkDevicesCsv(filteredDevices, { racks, networks }),
                  );
                  onNotify?.(`Exported ${filteredDevices.length} network device(s).`);
                }}
              >
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>

          <div className="pc-toolbar">
            <label className="pc-search-box">
              <Search size={14} />
              <input
                value={deviceQuery}
                onChange={(e) => setDeviceQuery(e.target.value)}
                placeholder="Search device name, IP, manufacturer, model, rack..."
                aria-label="Search network devices"
              />
            </label>
            <select value={deviceTypeFilter} onChange={(e) => setDeviceTypeFilter(e.target.value)}>
              <option value="All">All device types</option>
              {NETWORK_DEVICE_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <select value={deviceStatusFilter} onChange={(e) => setDeviceStatusFilter(e.target.value)}>
              <option value="All">All statuses</option>
              {INFRA_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select value={deviceRackFilter} onChange={(e) => setDeviceRackFilter(e.target.value)}>
              <option value="All">All racks</option>
              {racks.map((r) => (
                <option key={r.id} value={r.id}>{r.id}</option>
              ))}
            </select>
            <select value={deviceNetFilter} onChange={(e) => setDeviceNetFilter(e.target.value)}>
              <option value="All">All networks</option>
              {networks.map((n) => (
                <option key={n.id} value={n.id}>{n.name}</option>
              ))}
            </select>
          </div>

          <div className="table-scroll">
            <table className="pc-inventory-table">
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Type & Model</th>
                  <th>Mgmt IP & VLAN</th>
                  <th>Ports</th>
                  <th>Rack Position</th>
                  <th>Manual Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDevices.map((dev) => (
                  <tr
                    key={dev.id}
                    className={dev.status === "Decommissioned" ? "row-decommissioned" : ""}
                  >
                    <td>
                      <strong>{dev.name}</strong>
                      <small>{dev.id}</small>
                    </td>
                    <td>
                      {dev.type}
                      <small>{dev.manufacturer} {dev.model}</small>
                    </td>
                    <td>
                      <code>{dev.ip || "Unassigned"}</code>
                      <small>{dev.vlanRef || "No VLAN ref"}</small>
                    </td>
                    <td>{dev.totalPorts ? `${dev.totalPorts} ports` : "—"}</td>
                    <td>
                      {dev.rackId ? `${dev.rackId} · U${dev.rackStartUnit} (${dev.rackHeight || 1}U)` : "Unmounted"}
                    </td>
                    <td>{renderStatusSelect("device", dev)}</td>
                    <td>
                      <div className="table-row-actions">
                        <button
                          type="button"
                          className="row-button"
                          onClick={() => setDeviceModal({ mode: "edit", device: dev })}
                        >
                          Edit
                        </button>
                        {onCreateMaintenanceTicket && (
                          <button
                            type="button"
                            className="row-button"
                            onClick={() =>
                              onCreateMaintenanceTicket({
                                networkDeviceId: dev.id,
                                rackId: dev.rackId || "",
                                category: "Network switch problem",
                              })
                            }
                          >
                            Create Ticket
                          </button>
                        )}
                        {dev.status !== "Decommissioned" && (
                          <button
                            type="button"
                            className="row-button cancel-action"
                            onClick={() =>
                              setStatusModal({
                                kind: "device",
                                entity: dev,
                                initialStatus: "Decommissioned",
                              })
                            }
                          >
                            Decommission
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filteredDevices.length && (
              <div className="empty-state">
                <Router size={20} />
                <strong>No network devices match your filters</strong>
                <span>Adjust filters or register a new network device.</span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 4: SERVER RACKS (2D ELEVATION DIAGRAM) */}
      {activeTab === "racks" && (
        <div className="lab-monitor-layout">
          <aside className="panel lab-selector">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">Physical enclosures</span>
                <h2>Racks ({racks.length})</h2>
              </div>
              <button
                type="button"
                className="row-button"
                onClick={() => setRackModal({ mode: "add" })}
              >
                <Plus size={12} /> Add Rack
              </button>
            </div>
            {racks.map((r) => {
              const occ = getRackOccupancy(r, servers, networkDevices);
              return (
                <button
                  key={r.id}
                  type="button"
                  className={`lab-select-row ${r.id === activeRack?.id ? "selected" : ""}`}
                  onClick={() => setSelectedRackId(r.id)}
                >
                  <Layers size={15} />
                  <span>
                    <strong>{r.name}</strong>
                    <small>{r.location} · {r.status}</small>
                  </span>
                  <em>{occ.usedUnits}/{occ.totalUnits}U</em>
                </button>
              );
            })}
          </aside>

          <div className="lab-detail-column">
            {activeRack && rackOccupancy && (
              <section className="panel sr-section-stack">
                <div className="lab-detail-top">
                  <div>
                    <div className="lab-title-row">
                      <span className="eyebrow">{activeRack.id} · {activeRack.totalUnits}U</span>
                      <span className={statusPillClass(activeRack.status)}>
                        {activeRack.status}
                      </span>
                    </div>
                    <h2>{activeRack.name}</h2>
                    <p className="lab-meta-line">
                      <MapPin size={13} />
                      {activeRack.location} · {rackOccupancy.usedUnits}U occupied ·{" "}
                      {rackOccupancy.freeUnits}U available
                    </p>
                    {activeRack.description && (
                      <p className="lab-desc-line">{activeRack.description}</p>
                    )}
                  </div>
                  <div className="lab-head-actions">
                    <button
                      type="button"
                      className="outline-button"
                      onClick={() => setRackModal({ mode: "edit", rack: activeRack })}
                    >
                      <Pencil size={13} /> Edit Rack
                    </button>
                    {onCreateMaintenanceTicket && (
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() =>
                          onCreateMaintenanceTicket({
                            rackId: activeRack.id,
                            category: "Rack or equipment problem",
                          })
                        }
                      >
                        <Wrench size={13} /> Create Ticket
                      </button>
                    )}
                    {activeRack.status !== "Inactive" ? (
                      <button
                        type="button"
                        className="outline-button cancel-action"
                        onClick={() => onDeactivateRack(activeRack)}
                      >
                        Deactivate Empty Rack
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => onDeactivateRack(activeRack)}
                      >
                        Reactivate Rack
                      </button>
                    )}
                  </div>
                </div>

                <div className="rack-two-col">
                  <div>
                    <h3 className="rack-subhead">2D Rack Elevation (Top U{rackOccupancy.totalUnits} → Bottom U1)</h3>
                    <div className="rack-elevation-frame">
                      {Array.from(
                        { length: rackOccupancy.totalUnits },
                        (_, idx) => rackOccupancy.totalUnits - idx,
                      ).map((u) => {
                        const occupant = rackOccupancy.slotMap.get(u);
                        const isTopOfOccupant =
                          occupant && u === occupant.start + occupant.height - 1;
                        return (
                          <div
                            key={u}
                            className={`rack-u-row ${occupant ? `occupied kind-${occupant.kind}` : "empty"}`}
                          >
                            <span className="rack-u-num">U{String(u).padStart(2, "0")}</span>
                            {occupant ? (
                              <button
                                type="button"
                                className="rack-u-occupant"
                                onClick={() =>
                                  occupant.kind === "server"
                                    ? setServerModal({ mode: "edit", server: occupant })
                                    : setDeviceModal({ mode: "edit", device: occupant })
                                }
                                title={`Edit ${occupant.name} to change rack position`}
                              >
                                <strong>
                                  {isTopOfOccupant
                                    ? `${occupant.name} (${occupant.id})`
                                    : `↳ ${occupant.name} (cont.)`}
                                </strong>
                                <span>
                                  {occupant.ip || "No IP"} · {occupant.status}
                                </span>
                              </button>
                            ) : (
                              <span className="rack-u-free">Available</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <h3 className="rack-subhead">
                      Assigned Equipment ({rackOccupancy.assignedItems.length})
                    </h3>
                    <div className="rack-assigned-list">
                      {rackOccupancy.assignedItems.length > 0 ? (
                        rackOccupancy.assignedItems.map((item) => (
                          <div className="rack-assigned-card" key={item.id}>
                            <div>
                              <strong>{item.name}</strong>
                              <small>
                                U{item.start}–U{item.start + item.height - 1} ({item.height}U) · {item.ip || "Unassigned"}
                              </small>
                            </div>
                            <button
                              type="button"
                              className="row-button"
                              onClick={() =>
                                item.kind === "server"
                                  ? setServerModal({ mode: "edit", server: item })
                                  : setDeviceModal({ mode: "edit", device: item })
                              }
                            >
                              Reposition / Edit
                            </button>
                          </div>
                        ))
                      ) : (
                        <div className="empty-inline">
                          No active servers or network devices assigned to this rack.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: LAB CONNECTIVITY & NETWORK DEFINITIONS */}
      {activeTab === "connectivity" && (
        <div className="sr-section-stack">
          <section className="panel">
            <div className="panel-heading pc-inventory-head">
              <div>
                <span className="eyebrow">Shared laboratory integration</span>
                <h2>Laboratory network connectivity</h2>
              </div>
              <button
                type="button"
                className="primary-button"
                onClick={() => setLabConnModal({ mode: "add" })}
              >
                <Plus size={14} /> Connect Laboratory
              </button>
            </div>
            <div className="table-scroll">
              <table className="pc-inventory-table">
                <thead>
                  <tr>
                    <th>Laboratory</th>
                    <th>PC Count</th>
                    <th>Lab Subnet</th>
                    <th>Assigned Switch & Port</th>
                    <th>Connected Network</th>
                    <th>Connection Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {labs.map((lab) => {
                    const stats = getLabStats(lab);
                    const links = labConnections.filter((lc) => lc.labId === lab.id);
                    if (links.length === 0) {
                      return (
                        <tr key={lab.id}>
                          <td>
                            <strong>{lab.name}</strong>
                            <small>{lab.department} · {lab.id}</small>
                          </td>
                          <td>{stats.registered} PCs</td>
                          <td><code>{lab.subnet || "Not configured"}</code></td>
                          <td><span className="not-configured-tag">Not configured</span></td>
                          <td>—</td>
                          <td><span className="infra-pill status-offline">Not configured</span></td>
                          <td>
                            <button
                              type="button"
                              className="primary-button"
                              onClick={() =>
                                setLabConnModal({ mode: "add", initialLabId: lab.id })
                              }
                            >
                              Connect
                            </button>
                          </td>
                        </tr>
                      );
                    }
                    return links.map((link) => {
                      const sw = networkDevices.find((d) => d.id === link.switchId);
                      const net = networks.find((n) => n.id === link.networkId);
                      return (
                        <tr key={link.id}>
                          <td>
                            <strong>{lab.name}</strong>
                            <small>{lab.department} · {lab.id}</small>
                          </td>
                          <td>{stats.registered} PCs</td>
                          <td><code>{lab.subnet || "Not configured"}</code></td>
                          <td>
                            <strong>{sw?.name || link.switchId}</strong>
                            <small>{link.switchPort || "Port not specified"} · {link.connectionType}</small>
                          </td>
                          <td>
                            {net ? `${net.name} (${net.subnet})` : link.networkId}
                            <small>{link.vlanRef || (net?.vlanId ? `VLAN ${net.vlanId}` : "")}</small>
                          </td>
                          <td>
                            <span className={statusPillClass(link.status)}>
                              {link.status}
                            </span>
                          </td>
                          <td>
                            <div className="table-row-actions">
                              <button
                                type="button"
                                className="row-button"
                                onClick={() =>
                                  setLabConnModal({ mode: "edit", connection: link })
                                }
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="row-button cancel-action"
                                onClick={() => onDeleteLabConnection(link)}
                              >
                                Remove
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    });
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel">
            <div className="panel-heading pc-inventory-head">
              <div>
                <span className="eyebrow">Subnets & VLAN registry</span>
                <h2>Configured networks ({networks.length})</h2>
              </div>
              <button
                type="button"
                className="outline-button"
                onClick={() => setNetworkModal({ mode: "add" })}
              >
                <Plus size={14} /> Add Network
              </button>
            </div>
            <div className="table-scroll">
              <table className="pc-inventory-table">
                <thead>
                  <tr>
                    <th>Network ID</th>
                    <th>Name</th>
                    <th>Subnet (CIDR)</th>
                    <th>Gateway</th>
                    <th>VLAN ID</th>
                    <th>Description</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {networks.map((net) => (
                    <tr key={net.id}>
                      <td><code>{net.id}</code></td>
                      <td><strong>{net.name}</strong></td>
                      <td><code>{net.subnet}</code></td>
                      <td><code>{net.gateway || "—"}</code></td>
                      <td>{net.vlanId || "—"}</td>
                      <td>{net.description || "—"} <small className="infra-pill">{net.status || "Active"}</small></td>
                      <td>
                        <div className="table-row-actions">
                          <button
                            type="button"
                            className="row-button"
                            onClick={() => setNetworkModal({ mode: "edit", network: net })}
                          >
                            Edit
                          </button>
                          {onUpdateNetworkStatus && (
                            <button
                              type="button"
                              className="row-button"
                              onClick={() =>
                                onUpdateNetworkStatus(
                                  net.id,
                                  (net.status || "Active") === "Active" ? "Inactive" : "Active",
                                )
                              }
                            >
                              {(net.status || "Active") === "Active" ? "Deactivate" : "Reactivate"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: NETWORK TOPOLOGY */}
      {activeTab === "topology" && (
        <section className="panel">
          <NetworkTopologyView
            infraState={infraState}
            labs={labs}
            allocations={allocations}
            onAddInfraLink={() => setInfraConnModal({ mode: "add" })}
            onEditInfraLink={(connection) =>
              setInfraConnModal({ mode: "edit", connection })
            }
            onDeleteInfraLink={onDeleteInfraConnection}
            onAddLabLink={() => setLabConnModal({ mode: "add" })}
            onEditLabLink={(connection) =>
              setLabConnModal({ mode: "edit", connection })
            }
            onDeleteLabLink={onDeleteLabConnection}
            onOpenLabInventory={(targetLabId) => onNavigate("labs", targetLabId)}
          />
        </section>
      )}

      {/* TAB 7: ACTIVITY HISTORY */}
      {activeTab === "history" && (
        <section className="panel sr-section-stack">
          <div className="panel-heading pc-inventory-head">
            <div>
              <span className="eyebrow">Local browser demonstration log</span>
              <h2>Infrastructure & inventory activity ({filteredHistory.length})</h2>
            </div>
            <button
              type="button"
              className="outline-button"
              onClick={() => {
                const headers = ["Timestamp", "Action", "Lab/Scope", "Device/PC", "Previous Status", "New Status", "Actor", "Details"];
                const rows = filteredHistory.map((h) => [
                  h.timestamp,
                  h.action,
                  h.labName || "",
                  h.pcHostname || h.pcId || "",
                  h.previousStatus || "",
                  h.newStatus || "",
                  h.actor || "",
                  [h.issueDescription, h.remarks, h.details].filter(Boolean).join(" | "),
                ]);
                triggerDownload(
                  `i2it-activity-history-${getLocalDateString()}.csv`,
                  [headers, ...rows].map((r) => r.map(escapeCsvCell).join(",")).join("\r\n"),
                );
              }}
            >
              <Download size={14} /> Export Log CSV
            </button>
          </div>

          <div className="history-banner-note">
            <ShieldAlert size={14} />
            <span>
              Database-backed operational audit log persisted in SQL Server (not live network switch telemetry).
            </span>
          </div>

          <div className="pc-toolbar">
            <select
              value={historyDeviceFilter}
              onChange={(e) => setHistoryDeviceFilter(e.target.value)}
              aria-label="Filter by device"
            >
              <option value="All">All servers & devices</option>
              {[...servers, ...networkDevices].map((d) => (
                <option key={d.id} value={d.id}>{d.name} ({d.id})</option>
              ))}
            </select>
            <select
              value={historyActionFilter}
              onChange={(e) => setHistoryActionFilter(e.target.value)}
              aria-label="Filter by action type"
            >
              <option value="All">All action types</option>
              {historyActionTypes.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
            <select
              value={historyLabFilter}
              onChange={(e) => setHistoryLabFilter(e.target.value)}
              aria-label="Filter by laboratory"
            >
              <option value="All">All laboratories / server room</option>
              <option value="SERVER-ROOM">Server Room</option>
              {labs.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            <input
              type="date"
              value={historyDateFilter}
              onChange={(e) => setHistoryDateFilter(e.target.value)}
              aria-label="Filter by date"
            />
          </div>

          <div className="history-list-scroll">
            {filteredHistory.length ? (
              filteredHistory.map((entry) => (
                <div className="history-item-row" key={entry.id}>
                  <div className="history-item-top">
                    <strong>{entry.action}</strong>
                    <time>{new Date(entry.timestamp).toLocaleString("en-IN")}</time>
                  </div>
                  <div className="history-item-meta">
                    <span>{entry.labName || "Infrastructure"}</span>
                    {entry.pcHostname && <span> · {entry.pcHostname}</span>}
                    <span> · By {entry.actor}</span>
                  </div>
                  {(entry.previousStatus || entry.newStatus) && (
                    <div className="history-status-diff">
                      {entry.previousStatus || "—"} → <strong>{entry.newStatus}</strong>
                    </div>
                  )}
                  {entry.issueDescription && <p>Reason: {entry.issueDescription}</p>}
                  {entry.remarks && <p>Remarks: {entry.remarks}</p>}
                  {entry.details && <p>{entry.details}</p>}
                </div>
              ))
            ) : (
              <div className="empty-state">
                <History size={20} />
                <strong>No activity records match those filters</strong>
                <span>Clear filters or perform infrastructure changes to see logs here.</span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* MODALS */}
      {serverModal && (
        <ServerFormModal
          server={serverModal.mode === "edit" ? serverModal.server : null}
          servers={servers}
          networkDevices={networkDevices}
          racks={racks}
          networks={networks}
          labs={labs}
          labConnections={labConnections}
          onClose={() => setServerModal(null)}
          onSave={async (form, isEdit) => {
            const res = await onSaveServer(form, isEdit);
            if (res?.ok) setServerModal(null);
            return res;
          }}
        />
      )}

      {deviceModal && (
        <NetworkDeviceFormModal
          device={deviceModal.mode === "edit" ? deviceModal.device : null}
          servers={servers}
          networkDevices={networkDevices}
          racks={racks}
          networks={networks}
          labs={labs}
          labConnections={labConnections}
          onClose={() => setDeviceModal(null)}
          onSave={async (form, isEdit) => {
            const res = await onSaveNetworkDevice(form, isEdit);
            if (res?.ok) setDeviceModal(null);
            return res;
          }}
        />
      )}

      {rackModal && (
        <RackFormModal
          rack={rackModal.mode === "edit" ? rackModal.rack : null}
          racks={racks}
          servers={servers}
          networkDevices={networkDevices}
          onClose={() => setRackModal(null)}
          onSave={async (form, isEdit) => {
            const res = await onSaveRack(form, isEdit);
            if (res?.ok) {
              setRackModal(null);
              if (!isEdit) setSelectedRackId(form.id);
            }
            return res;
          }}
        />
      )}

      {networkModal && (
        <NetworkFormModal
          network={networkModal.mode === "edit" ? networkModal.network : null}
          networks={networks}
          onClose={() => setNetworkModal(null)}
          onSave={async (form, isEdit) => {
            const res = await onSaveNetwork(form, isEdit);
            if (res?.ok) setNetworkModal(null);
            return res;
          }}
        />
      )}

      {labConnModal && (
        <LabConnectionModal
          connection={labConnModal.mode === "edit" ? labConnModal.connection : null}
          initialLabId={labConnModal.initialLabId}
          labs={labs}
          networkDevices={networkDevices}
          networks={networks}
          labConnections={labConnections}
          infraConnections={infraConnections}
          onClose={() => setLabConnModal(null)}
          onSave={async (form, isEdit) => {
            const res = await onSaveLabConnection(form, isEdit);
            if (res?.ok) setLabConnModal(null);
            return res;
          }}
        />
      )}

      {infraConnModal && (
        <InfraConnectionModal
          connection={infraConnModal.mode === "edit" ? infraConnModal.connection : null}
          servers={servers}
          networkDevices={networkDevices}
          infraConnections={infraConnections}
          labConnections={labConnections}
          onClose={() => setInfraConnModal(null)}
          onSave={async (form, isEdit) => {
            const res = await onSaveInfraConnection(form, isEdit);
            if (res?.ok) setInfraConnModal(null);
            return res;
          }}
        />
      )}

      {statusModal && (
        <InfraStatusModal
          entity={statusModal.entity}
          initialStatus={statusModal.initialStatus}
          infraState={infraState}
          labs={labs}
          allocations={allocations}
          onClose={() => setStatusModal(null)}
          onConfirm={async ({ status, reason, remarks }) => {
            const res = await onUpdateInfraStatus(
              statusModal.kind,
              statusModal.entity.id,
              status,
              { reason, remarks },
            );
            if (res?.ok) setStatusModal(null);
            return res;
          }}
        />
      )}

      {importModal && (
        <ServerRoomCsvImportModal
          kind={importModal}
          infraState={infraState}
          labs={labs}
          onClose={() => setImportModal(null)}
          onConfirmImport={async (validRows) => {
            const res =
              importModal === "servers"
                ? await onImportServers(validRows)
                : await onImportDevices(validRows);
            if (res?.ok) setImportModal(null);
            return res;
          }}
        />
      )}

      {locationModalOpen && (
        <ServerRoomLocationModal
          location={serverRoomLocation}
          onClose={() => setLocationModalOpen(false)}
          onSave={async (loc) => {
            const res = await onSaveLocation(loc);
            if (res?.ok) setLocationModalOpen(false);
            return res;
          }}
        />
      )}
    </div>
  );
}
