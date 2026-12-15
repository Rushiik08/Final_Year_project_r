import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  Bell,
  Building2,
  CalendarDays,
  CircleHelp,
  Gauge,
  ImagePlus,
  Map,
  MapPin,
  Moon,
  Network,
  Search,
  Send,
  Server,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  Wrench,
  X,
  Sparkles,
} from "lucide-react";
import { createDefaultAcademicConfig, migrateAcademicConfig } from "../data/academicConfig.js";
import { getBuilding } from "../data/campusData.js";
import { campusPlaces } from "../data/campusMap.js";
import { createCampusRooms } from "../data/operationsData.js";
import { apiRequest } from "../utils/apiClient.js";
import {
  CollegeInformation,
  LabMonitorPage,
} from "./LabWorkflows.jsx";
import { answerCampusQuery } from "../utils/aiAssistant.js";
import {
  applyRecurringSeriesEdit,
  cancelAllocationRecord,
  migrateAllocationsData,
  rescheduleAllocationRecord,
  saveAllocationRecord,
} from "../utils/allocations.js";
import { seededServerRoomLocation } from "../data/serverRoomData.js";
import {
  generatePcId,
  validateLabForm,
  validateWorkstationForm,
} from "../utils/inventory.js";
import {
  getRackOccupancy,
  validateInfraConnectionForm,
  validateLabConnectionForm,
  validateNetworkDeviceForm,
  validateNetworkForm,
  validateRackForm,
  validateServerForm,
} from "../utils/serverRoom.js";
import {
  applyTicketTransition,
  buildNewTicketRecord,
  getVisibleNotificationsForUser,
  isTicketUnresolved,
} from "../utils/maintenance.js";
import { findMatch } from "../utils/search.js";
import CampusTwinStudio from "./CampusTwinStudio.jsx";
import CampusTwinLanding from "./CampusTwinLanding.jsx";
import AuthPortal from "./AuthPortal.jsx";
import MaintenancePage, { ReportIssueModal } from "./MaintenancePage.jsx";
import MyProfilePage from "./MyProfilePage.jsx";
import OperationsStaffDashboard from "./OperationsStaffDashboard.jsx";
import {
  AdminDashboard,
  FacultyDashboard,
  StudentDashboard,
} from "./RoleDashboards.jsx";
import ServerRoomPage from "./ServerRoomPage.jsx";
import TimetablePage from "./TimetablePage.jsx";
import UserManagementPage from "./UserManagementPage.jsx";
import "../OperationsPlatform.css";

const navItems = [
  { id: "overview", label: "Dashboard", roleLabels: { staff: "My Dashboard" }, icon: Gauge, roles: ["admin", "faculty", "student", "staff"] },
  { id: "users", label: "User & access", icon: ShieldCheck, roles: ["admin"] },
  { id: "campustwin", label: "Campus Twin 3D", icon: Sparkles, roles: ["admin", "faculty", "student", "staff", "visitor"] },
  { id: "labs", label: "Lab & PC monitor", roleLabels: { staff: "Assigned labs & PCs" }, icon: Server, roles: ["admin", "staff"], requiredPerms: ["labs.view"] },
  { id: "serverroom", label: "Server room", icon: Network, roles: ["admin", "staff"], requiredPerms: ["servers.view", "network.view", "topology.view"] },
  {
    id: "maintenance",
    label: "Maintenance",
    roleLabels: {
      admin: "Maintenance",
      faculty: "Report issues / My issues",
      student: "Report issues / My issues",
      staff: "Assigned tickets",
    },
    icon: Wrench,
    roles: ["admin", "faculty", "student", "staff"],
    requiredPerms: ["tickets.view"],
  },
  {
    id: "allocations",
    label: "Master timetable",
    roleLabels: {
      admin: "Master timetable",
      faculty: "My schedule & labs",
      student: "My timetable",
      staff: "Assigned lab schedules",
    },
    icon: CalendarDays,
    roles: ["admin", "faculty", "student", "staff"],
    requiredPerms: ["schedules.view"],
  },
  { id: "twin", label: "Campus map", icon: Map, roles: ["admin", "faculty", "student", "staff", "visitor"] },
  { id: "college", label: "College information", icon: Building2, roles: ["student", "visitor"] },
  { id: "assistant", label: "Campus assistant", icon: CircleHelp, roles: ["admin", "faculty", "student", "staff"] },
  { id: "profile", label: "My profile", icon: UserCheck, roles: ["admin", "faculty", "student", "staff"] },
];

function isNavItemAllowed(item, role, permissions = []) {
  if (!item.roles.includes(role)) return false;
  if (role === "staff" && Array.isArray(item.requiredPerms)) {
    return item.requiredPerms.some((p) => permissions.includes(p));
  }
  return true;
}
const mapFilters = [
  { id: "all", label: "All locations", icon: Map },
  { id: "academic", label: "Academic buildings", icon: Building2 },
  { id: "residence", label: "Residences", icon: Users },
  { id: "campus", label: "Campus facilities", icon: MapPin },
];

function createLegacyBackupJson(academicConfig, allocations, tickets) {
  return JSON.stringify(
    {
      exportedAtUtc: new Date().toISOString(),
      academicConfig,
      allocations,
      tickets,
    },
    null,
    2,
  );
}

function readLocal(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved);
  } catch {
    /* Fall back to default state when localStorage is unavailable. */
  }
  return typeof fallback === "function" ? fallback() : fallback;
}
function Icon({ as: Component, size = 17 }) {
  return <Component size={size} strokeWidth={1.8} aria-hidden="true" />;
}
function PageHeading({ eyebrow, title, detail, action }) {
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

function MapSurface({
  selectedPlace,
  setSelectedPlace,
  mapImage,
  onSaveMapImage,
  setPage,
  zoom,
  setZoom,
  role,
  onNotify,
}) {
  const uploadRef = useRef(null);
  const [imageError, setImageError] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [layer, setLayer] = useState("all");
  const canEditMap = role === "admin";
  const activeBuilding = selectedPlace?.buildingId
    ? getBuilding(selectedPlace.buildingId)
    : null;
  const onImage = (event) => {
    if (!canEditMap) {
      onNotify?.("Only administrators can upload or replace the campus map.");
      event.target.value = "";
      return;
    }
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      window.alert("Please choose a campus image under 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const value = String(reader.result);
      const res = await onSaveMapImage?.(value);
      if (res?.ok) {
        setImageError(false);
        setShowUpload(false);
      }
    };
    reader.readAsDataURL(file);
  };
  return (
    <div className="map-workspace">
      <section className="map-card">
        <div className="map-toolbar">
          <div className="map-layer-tabs">
            <button className="active">Campus map</button>
          </div>
          <div className="map-tools">
            <div
              className="map-layer-tabs map-data-layers"
              role="group"
              aria-label="Map data layer"
            >
              {mapFilters.map((item) => (
                <button
                  key={item.id}
                  title={item.label}
                  aria-label={`Show ${item.label.toLowerCase()}`}
                  className={layer === item.id ? "active" : ""}
                  onClick={() => setLayer(item.id)}
                >
                  <Icon as={item.icon} size={13} />
                </button>
              ))}
            </div>
            <button
              onClick={() => setZoom(Math.max(0.8, zoom - 0.1))}
              aria-label="Zoom out"
            >
              −
            </button>
            <button
              onClick={() => setZoom(Math.min(1.4, zoom + 0.1))}
              aria-label="Zoom in"
            >
              +
            </button>
            {canEditMap && (
              <>
                <button
                  onClick={() => uploadRef.current?.click()}
                  aria-label="Upload campus map"
                  title="Upload or replace campus map (Admin only)"
                >
                  <ImagePlus size={16} />
                </button>
                <input
                  ref={uploadRef}
                  type="file"
                  accept="image/*"
                  onChange={onImage}
                  hidden
                />
              </>
            )}
          </div>
        </div>
        <div
          className={`map-surface map-layer-${layer} ${mapImage && !imageError ? "has-map-image" : "map-placeholder"}`}
        >
          <div
            className="map-image-stage"
            style={{ transform: `scale(${zoom})` }}
          >
            {mapImage && !imageError ? (
              <img
                className="campus-aerial"
                src={mapImage}
                alt="Uploaded I²IT Pune campus aerial map"
                onError={() => setImageError(true)}
              />
            ) : (
              <div className="map-fallback">
                <div className="site-outline" />
                <span className="fallback-road road-one" />
                <span className="fallback-road road-two" />
                <span className="fallback-tree tree-a" />
                <span className="fallback-tree tree-b" />
                <span className="fallback-tree tree-c" />
                <div className="map-fallback-title">
                  <MapPin size={16} />
                  I²IT PUNE CAMPUS
                </div>
                {canEditMap && !showUpload && (
                  <button
                    className="upload-map-callout"
                    onClick={() => uploadRef.current?.click()}
                  >
                    <ImagePlus size={17} />
                    <strong>Add your aerial campus map</strong>
                    <span>JPG, PNG or WebP · up to 5 MB</span>
                  </button>
                )}
              </div>
            )}
            {campusPlaces
              .filter((place) => layer === "all" || place.kind === layer)
              .map((place) => (
              <button
                key={place.id}
                className={`map-pin map-pin-${place.kind} ${selectedPlace?.id === place.id ? "pin-selected" : ""}`}
                style={{
                  left: `${place.x}%`,
                  top: `${place.y}%`,
                }}
                onClick={() => {
                  setSelectedPlace(place);
                }}
              >
                <span className="pin-dot">
                  <MapPin size={13} fill="currentColor" />
                </span>
                <span className="pin-label">{place.label}</span>
              </button>
              ))}
          </div>
        </div>
        <div className="map-footer">
          <span>
            <i className="map-legend-dot academic-dot" />
            Academic buildings
          </span>
          <span>
            <i className="map-legend-dot campus-dot" />
            Campus facilities
          </span>
          <span>
            <i className="map-legend-dot residence-dot" />
            Residences
          </span>
          <span className="map-source">
            Locations matched to supplied map · not surveyed coordinates
          </span>
        </div>
      </section>
      <aside className="place-panel">
        <div className="place-panel-head">
          <span className="eyebrow">
            {selectedPlace ? "Selected location" : "Campus directory"}
          </span>
          {selectedPlace && (
            <button
              className="icon-button"
              aria-label="Clear selection"
              onClick={() => setSelectedPlace(null)}
            >
              <X size={16} />
            </button>
          )}
        </div>
        {selectedPlace ? (
          <>
            <h2>{selectedPlace.label}</h2>
            <p className="place-description">{selectedPlace.detail}</p>
            {activeBuilding && role !== "visitor" ? (
              <>
                <div className="place-stats">
                  <div>
                    <span>Mapped floors</span>
                    <strong>{activeBuilding.floors.length}</strong>
                  </div>
                  <div>
                    <span>Campus unit</span>
                    <strong>Academic</strong>
                  </div>
                </div>
                <p className="place-description">{activeBuilding.summary}</p>
                <button className="panel-link" onClick={() => setPage("allocations")}>
                  View published lab timetable <ArrowRight size={14} />
                </button>
              </>
            ) : (
              <div className="location-tag">
                <MapPin size={15} />
                {activeBuilding ? "Public campus location" : "Map location only"}
              </div>
            )}
          </>
        ) : (
          <>
            <h2>Campus locations</h2>
            <p className="place-description">
              {canEditMap
                ? "Select a pin to inspect a facility. Upload an aerial image to use it as the map background."
                : "Select a pin to inspect a campus facility (read-only view)."}
            </p>
            <div className="directory-place-list">
              {campusPlaces.map((place) => (
                <button key={place.id} onClick={() => setSelectedPlace(place)}>
                  <span className={`directory-dot ${place.kind}`} />
                  <span>{place.label}</span>
                  <span>→</span>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="map-caveat">
          Pin positions are approximated campus markers. Official campus map uploads are Administrator-only and persisted in SQL Server.
        </div>
      </aside>
    </div>
  );
}

function TwinPage({
  selectedPlace,
  setSelectedPlace,
  mapImage,
  onSaveMapImage,
  setPage,
  role,
  onNotify,
}) {
  const [zoom, setZoom] = useState(1);
  return (
    <div className="page-content twin-page">
      <PageHeading
        eyebrow="Spatial operations / campus wayfinding"
        title="Campus map"
        detail="Navigate campus facilities and explore the seeded room directory."
        action={
          <span className="data-tag">
            <i className="live-dot" />
            MAP LOCATIONS
          </span>
        }
      />
      <MapSurface
        selectedPlace={selectedPlace}
        setSelectedPlace={setSelectedPlace}
        mapImage={mapImage}
        onSaveMapImage={onSaveMapImage}
        setPage={setPage}
        zoom={zoom}
        setZoom={setZoom}
        role={role}
        onNotify={onNotify}
      />
      <div className="map-note">
        <Map size={15} />
        This campus map is user-provided. Markers are manually aligned to the
        screenshot and should be verified on site.
      </div>
    </div>
  );
}

function AssistantPage({ selectRoom }) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState([
    {
      by: "assistant",
      text: "Ask about campus locations and published lab allocations. Physical room availability and utility-meter readings are not connected.",
    },
  ]);
  const ask = (text) => {
    const query = text.trim();
    if (!query || busy) return;
    setMessages((items) => [...items, { by: "user", text: query }]);
    setQuestion("");
    setBusy(true);
    window.setTimeout(() => {
      const q = query.toLowerCase();
      let answer;
      let results = [];
      if (
        q.includes("free") ||
        q.includes("available") ||
        q.includes("occupancy") ||
        q.includes("people")
      ) {
        answer =
          "Physical room availability cannot be confirmed: no occupancy sensors are connected. Check the published timetable for scheduled classes; an unallocated slot does not guarantee the room is empty.";
      } else if (
        q.includes("energy") ||
        q.includes("power") ||
        q.includes("water")
      ) {
        answer =
          "Energy and water meter readings are not available because no utility sensors or meter integration are connected.";
      } else {
        const res = answerCampusQuery(query);
        answer = res.answer;
        if (res.navigate) {
          const b = getBuilding(res.navigate.buildingId);
          const f = res.navigate.floorId
            ? b?.floors.find((fl) => fl.id === res.navigate.floorId)
            : null;
          const rm = res.navigate.roomId
            ? f?.rooms.find((r) => r.id === res.navigate.roomId)
            : null;
          results = [
            {
              fullId: rm
                ? `${b.id}-${f.id}-${rm.id}`
                : res.navigate.buildingId,
              name: rm?.name || b?.name || "Campus location",
              buildingId: res.navigate.buildingId,
              buildingName: b?.name || "I²IT Campus",
              floorLabel: f?.label || "Campus overview",
            },
          ];
        }
      }
      setMessages((items) => [
        ...items,
        { by: "assistant", text: answer, results },
      ]);
      setBusy(false);
    }, 280);
  };
  return (
    <div className="page-content">
      <PageHeading
        eyebrow="Campus information / natural language"
        title="Campus assistant"
        detail="Ask about room availability, directions, and operational summaries."
        action={<span className="data-tag">LOCAL DATA ASSISTANT</span>}
      />
      <section className="panel assistant-layout">
        <div className="conversation">
          <div className="conversation-scroll" aria-live="polite">
            {messages.map((message, index) => (
              <div
                className={`chat-message ${message.by}`}
                key={`${message.by}-${index}`}
              >
                <span className="chat-avatar">
                  {message.by === "assistant" ? "I" : "Y"}
                </span>
                <div>
                  <small>
                    {message.by === "assistant" ? "Campus assistant" : "You"}
                  </small>
                  <p>{message.text}</p>
                  {message.results?.map((room) => (
                    <button
                      className="assistant-room"
                      key={room.fullId}
                      onClick={() => selectRoom(room)}
                    >
                      <MapPin size={14} />
                      <span>
                        <strong>{room.name}</strong>
                        <small>
                          {room.buildingName} · {room.floorLabel}
                        </small>
                      </span>
                      <span>→</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {busy && (
              <div className="assistant-wait">
                Checking the local campus dataset...
              </div>
            )}
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              ask(question);
            }}
          >
            <input
              aria-label="Ask the campus assistant"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Ask about rooms, availability, or energy..."
            />
            <button className="primary-button" aria-label="Send question">
              <Send size={16} />
            </button>
          </form>
          <p className="data-disclaimer">
            Responses use the local seeded dataset. No external LLM is
            connected.
          </p>
        </div>
        <aside className="assistant-suggestions">
          <span className="eyebrow">Suggested questions</span>
          {[
            "Which labs are free now?",
            "Which building uses the most energy?",
            "Where is the TPO Office?",
            "How many rooms are available?",
          ].map((questionText) => (
            <button key={questionText} onClick={() => ask(questionText)}>
              {questionText}
              <span>↗</span>
            </button>
          ))}
        </aside>
      </section>
    </div>
  );
}

function Modal({ mode, close, submit, issueLocation, availableRooms }) {
  const [title, setTitle] = useState("");
  const [room, setRoom] = useState(availableRooms[0]?.fullId || "");
  if (!mode) return null;
  return (
    <div className="modal-backdrop" role="presentation" onClick={close}>
      <form
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          submit({ title, room });
        }}
      >
        <div className="modal-head">
          <h2 id="modal-title">
            {mode === "issue"
              ? "Report a campus issue"
              : "Create a room booking"}
          </h2>
          <button
            type="button"
            className="icon-button"
            onClick={close}
            aria-label="Close"
          >
            <X size={17} />
          </button>
        </div>
        {mode === "issue" ? (
          <>
            <p>Location: {issueLocation || "I²IT Pune campus"}</p>
            <label>
              Issue description
              <input
                autoFocus
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Describe the issue"
              />
            </label>
          </>
        ) : (
          <>
            <label>
              Available room
              <select
                value={room}
                onChange={(event) => setRoom(event.target.value)}
              >
                {availableRooms.map((item) => (
                  <option key={item.fullId} value={item.fullId}>
                    {item.name} · {item.buildingName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Purpose
              <input
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Class, meeting, or activity"
              />
            </label>
            <p>Booking time: Today, 16:00–17:00</p>
          </>
        )}
        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            {mode === "issue" ? "Create ticket" : "Confirm booking"}
          </button>
        </div>
      </form>
    </div>
  );
}

function NotificationPopover({
  open,
  close,
  notifications = [],
  unreadCount = 0,
  onMarkRead,
  onMarkAllRead,
  onOpenTicket,
  onOpenAllocation,
  allocations,
}) {
  if (!open) return null;
  const notices = allocations
    .filter((item) => item.status === "Published")
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
    .slice(0, 3);
  return (
    <div className="notification-popover">
      <div className="popover-top">
        <strong>Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ""}</strong>
        <div className="popover-actions">
          {unreadCount > 0 && (
            <button
              type="button"
              className="text-link"
              onClick={onMarkAllRead}
            >
              Mark all read
            </button>
          )}
          <button
            className="icon-button"
            onClick={close}
            aria-label="Close notifications"
          >
            <X size={15} />
          </button>
        </div>
      </div>
      {notifications.length > 0 ? (
        <div className="notif-list">
          {notifications.slice(0, 8).map((n) => (
            <button
              key={n.id}
              type="button"
              className={`allocation-notice notif-btn ${!n.read ? "notif-item-unread" : ""}`}
              onClick={() => {
                onMarkRead?.(n.id);
                if (n.ticketId) {
                  onOpenTicket?.(n.ticketId);
                  close();
                } else if (n.allocationId) {
                  onOpenAllocation?.(n.allocationId);
                  close();
                }
              }}
            >
              {n.allocationId ? <CalendarDays size={14} /> : <Wrench size={14} />}
              <span>
                <strong>{n.title}</strong>
                <small>{n.message}</small>
                <small className="notif-meta">
                  {new Date(n.createdAt).toLocaleString("en-IN")} · {n.read ? "Read" : "Unread"}
                </small>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <small className="muted-text">No notifications for this account.</small>
      )}
      {notices.length > 0 && (
        <div className="notif-alloc-divider">
          <span className="eyebrow">Upcoming lab sessions</span>
          {notices.map((item) => (
            <div className="allocation-notice" key={item.id}>
              <CalendarDays size={15} />
              <span>
                <strong>{item.subject}</strong>
                <small>{item.date} · {item.start}–{item.end} · {item.year}, Div {item.division}</small>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const PUBLIC_VISITOR_USER = {
  id: "PUBLIC-VISITOR",
  internalUserId: "PUBLIC",
  name: "Campus Visitor",
  fullName: "Campus Visitor",
  role: "visitor",
  roleType: "Visitor",
  label: "Public Access",
  initials: "VS",
  permissions: [],
  resourceAssignments: [],
};

export default function OperationsPlatform() {
  const initialInviteToken = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get("invite") || "";
    } catch {
      return "";
    }
  }, []);
  const [authUser, setAuthUser] = useState(null);
  const [sessionChecking, setSessionChecking] = useState(!initialInviteToken);
  const role = authUser?.role || "visitor";
  const authenticated = Boolean(authUser);
  const [page, setPage] = useState("overview");
  const [theme, setTheme] = useState(() => readLocal("i2it-theme", "light"));
  const rooms = createCampusRooms();
  const [tickets, setTickets] = useState([]);
  const [appNotifications, setAppNotifications] = useState([]);
  const [academicConfig, setAcademicConfig] = useState(() => createDefaultAcademicConfig());
  const [workstations, setWorkstations] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [inventoryHistory, setInventoryHistory] = useState([]);
  const [networks, setNetworks] = useState([]);
  const [racks, setRacks] = useState([]);
  const [servers, setServers] = useState([]);
  const [networkDevices, setNetworkDevices] = useState([]);
  const [infraConnections, setInfraConnections] = useState([]);
  const [labConnections, setLabConnections] = useState([]);
  const [serverRoomLocation, setServerRoomLocation] = useState(seededServerRoomLocation);
  const [targetLabId, setTargetLabId] = useState(null);
  const [maintenanceContext, setMaintenanceContext] = useState(null);
  const [timetableFocusId, setTimetableFocusId] = useState(null);
  const [userCounts, setUserCounts] = useState(null);
  const [facultyUsers, setFacultyUsers] = useState([]);
  const [usersNavTab, setUsersNavTab] = useState("overview");
  const [usersNavVersion, setUsersNavVersion] = useState(0);
  const [timetableNavTab, setTimetableNavTab] = useState(null);
  const [timetableNavAction, setTimetableNavAction] = useState(null);
  const [timetableNavVersion, setTimetableNavVersion] = useState(0);
  const [mapImage, setMapImage] = useState(null);
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [campusTwinTarget, setCampusTwinTarget] = useState({ roomId: '2-meet-201', floorLevel: 2 });
  const [campusTwinView, setCampusTwinView] = useState('studio'); // 'studio' | 'landing'
  const [notifications, setNotifications] = useState(false);
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState("");
  const searchRef = useRef(null);
  const currentUser = authUser || PUBLIC_VISITOR_USER;
  const user = currentUser;
  const visibleNotifications = useMemo(
    () =>
      role === "visitor"
        ? []
        : appNotifications.length
          ? appNotifications
          : getVisibleNotificationsForUser([], currentUser),
    [role, appNotifications, currentUser],
  );
  const unreadNotifCount = visibleNotifications.filter((n) => !n.read && !n.isRead).length;
  const availableRooms = rooms.filter(
    (room) => room.occupancy === 0 && room.status !== "Maintenance",
  );
  const activeNavEntry = navItems.find((item) => item.id === page);
  const activeNav =
    activeNavEntry?.roleLabels?.[role] || activeNavEntry?.label || "Overview";

  const applyBackendOperationalState = (ops) => {
    if (!ops || typeof ops !== "object") return;
    if (Array.isArray(ops.labs)) {
      setWorkstations(ops.labs);
    }
    if (ops.infraState) {
      setServers(ops.infraState.servers || []);
      setNetworkDevices(ops.infraState.networkDevices || []);
      setRacks(ops.infraState.racks || []);
      setNetworks(ops.infraState.networks || []);
      setLabConnections(ops.infraState.labConnections || []);
      setInfraConnections(ops.infraState.infraConnections || []);
      if (ops.infraState.serverRoomLocationJson) {
        try {
          setServerRoomLocation(JSON.parse(ops.infraState.serverRoomLocationJson));
        } catch {
          /* ignore malformed location json */
        }
      }
    } else {
      setServers([]);
      setNetworkDevices([]);
      setRacks([]);
      setNetworks([]);
      setLabConnections([]);
      setInfraConnections([]);
    }
    if (Array.isArray(ops.tickets)) {
      setTickets(ops.tickets);
    }
    if (ops.academicConfigJson) {
      try {
        setAcademicConfig(migrateAcademicConfig(JSON.parse(ops.academicConfigJson)));
      } catch {
        setAcademicConfig(createDefaultAcademicConfig());
      }
    }
    if (Array.isArray(ops.allocations)) {
      setAllocations(
        ops.allocations.map((a) => ({
          ...a,
          facultyId: a.facultyUserId || a.facultyId || "",
        })),
      );
    }
    if (Array.isArray(ops.notifications)) {
      setAppNotifications(
        ops.notifications.map((n) => ({
          ...n,
          read: Boolean(n.isRead ?? n.read),
          createdAt: n.createdAtUtc || n.createdAt,
        })),
      );
    }
    if (Array.isArray(ops.history)) {
      setInventoryHistory(
        ops.history.map((h) => ({
          ...h,
          pcId: h.entityId || h.pcId || "",
          pcHostname: h.entityLabel || h.pcHostname || "",
          labName: h.entityType || h.scope || "",
          actor: h.actorLabel || h.actor || "",
          timestamp: h.createdAtUtc || h.timestamp,
        })),
      );
    }
    if ("campusMapImage" in ops) {
      setMapImage(ops.campusMapImage || null);
    }
    if ("userCounts" in ops) {
      setUserCounts(ops.userCounts || null);
    }
    if (Array.isArray(ops.facultyUsers)) {
      setFacultyUsers(ops.facultyUsers);
    }
  };

  const refreshBackendState = async () => {
    try {
      const ops = await apiRequest("/api/ops/bootstrap-state");
      applyBackendOperationalState(ops);
    } catch (err) {
      if (err.status === 401) {
        setAuthUser(null);
        toastMessage("Your session expired or was revoked. Please sign in again.");
      }
    }
  };

  // Check active server-side HttpOnly session on boot (unless opening an invitation URL directly)
  useEffect(() => {
    if (initialInviteToken) return;
    let mounted = true;
    apiRequest("/api/auth/me")
      .then(async (u) => {
        if (!mounted) return;
        const enriched = {
          ...u,
          label: `${u.roleType}${u.department ? ` · ${u.department}` : ""}`,
        };
        setAuthUser(enriched);
        setPage(enriched.mustChangePasswordOnLogin ? "profile" : "overview");
        try {
          const ops = await apiRequest("/api/ops/bootstrap-state");
          if (mounted) applyBackendOperationalState(ops);
        } catch {
          /* handled cleanly */
        }
      })
      .catch(() => {
        /* unauthenticated state shows AuthPortal */
      })
      .finally(() => {
        if (mounted) setSessionChecking(false);
      });
    return () => {
      mounted = false;
    };
  }, [initialInviteToken]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("i2it-theme", JSON.stringify(theme));
    } catch {
      /* ignore theme storage error */
    }
  }, [theme]);
  useEffect(() => {
    if (role !== "visitor") return;
    apiRequest("/api/ops/public-campus")
      .then((res) => {
        if (res && "campusMapImage" in res) setMapImage(res.campusMapImage || null);
      })
      .catch(() => {});
  }, [role]);
  useEffect(() => {
    const listener = (event) => {
      setSelectedPlace((place) =>
        place ? { ...place, selectedRoom: event.detail } : place,
      );
      setModal({
        mode: "issue",
        roomRef: event.detail ? String(event.detail) : "",
      });
    };
    window.addEventListener("campus:report-issue", listener);
    return () => window.removeEventListener("campus:report-issue", listener);
  }, []);
  useEffect(() => {
    const listener = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const goPage = (next, buildingId, floorLevel) => {
    const allowed = navItems.some(
      (item) => item.id === next && isNavItemAllowed(item, role, currentUser.permissions),
    );
    if (!allowed) {
      toastMessage("That section is unavailable for your current access permissions.");
      return;
    }
    setPage(next);
    if (next === "users") {
      setUsersNavTab(typeof buildingId === "string" && buildingId ? buildingId : "overview");
      setUsersNavVersion((v) => v + 1);
    } else if (next === "allocations") {
      if (buildingId === "create") {
        setTimetableNavTab(role === "faculty" ? "my-schedule" : "timetable");
        setTimetableNavAction("create");
      } else {
        setTimetableNavTab(typeof buildingId === "string" && buildingId ? buildingId : null);
        setTimetableNavAction(null);
      }
      setTimetableNavVersion((v) => v + 1);
    } else if (next === "maintenance") {
      setMaintenanceContext(null);
    } else if (next === "labs" && buildingId) {
      setTargetLabId(buildingId);
    } else if (next === "campustwin") {
      if (buildingId) {
        setCampusTwinTarget({
          roomId: buildingId,
          floorLevel: typeof floorLevel === "number" ? floorLevel : 2,
        });
        setCampusTwinView("studio");
      }
    } else if (buildingId) {
      setSelectedPlace(
        campusPlaces.find(
          (place) =>
            place.buildingId === buildingId ||
            place.id === buildingId ||
            place.label === buildingId,
        ) || null,
      );
    }
  };
  const toastMessage = (text) => {
    setToast(text);
    window.clearTimeout(toastMessage.timer);
    toastMessage.timer = window.setTimeout(() => setToast(""), 3200);
  };
  const requireAdminMutation = () => {
    if (role !== "admin" && role !== "staff") {
      const msg =
        "Access denied: only authorized Administrators or scoped Operations Staff can modify infrastructure.";
      toastMessage(msg);
      return msg;
    }
    return "";
  };
  const executeBackendMutation = async (requestFn, successMsg, { refresh = true } = {}) => {
    if (!authenticated || role === "visitor") {
      const msg = "Authenticated session required for database persistence.";
      toastMessage(msg);
      return { ok: false, error: msg };
    }
    try {
      const data = await requestFn();
      if (refresh) {
        await refreshBackendState();
      }
      if (successMsg) toastMessage(successMsg);
      return { ok: true, data };
    } catch (err) {
      const msg = err?.message || "Backend authorization or persistence check failed.";
      toastMessage(msg);
      if (err?.status === 401) {
        setAuthUser(null);
      }
      return { ok: false, error: msg };
    }
  };
  const saveCampusMap = async (imageDataUrl) => {
    if (role !== "admin") {
      const msg = "Only administrators can upload or replace the campus map.";
      toastMessage(msg);
      return { ok: false, error: msg };
    }
    return executeBackendMutation(
      () =>
        apiRequest("/api/ops/campus-map", {
          method: "PUT",
          body: { imageDataUrl: imageDataUrl || "" },
        }),
      imageDataUrl ? "Campus map saved to database." : "Campus map reset.",
    );
  };
  const saveLab = async (labForm, isEdit) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const existingLab = isEdit
      ? workstations.find((item) => item.id === labForm.id)
      : null;
    if (isEdit && !existingLab) {
      return { ok: false, error: "Selected laboratory was not found." };
    }
    const validationErr = validateLabForm(labForm, {
      allLabs: workstations,
      isEdit,
      existingLab,
    });
    if (validationErr) {
      toastMessage(validationErr);
      return { ok: false, error: validationErr };
    }
    return executeBackendMutation(
      () =>
        apiRequest(isEdit ? `/api/ops/labs/${existingLab.id}` : "/api/ops/labs", {
          method: isEdit ? "PUT" : "POST",
          body: labForm,
        }),
      isEdit ? `${labForm.name} updated.` : `${labForm.name} registered.`,
    );
  };
  const updateLabStatus = async (labId, nextStatus) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/labs/${labId}/status`, {
          method: "PATCH",
          body: { status: nextStatus },
        }),
      `Laboratory status updated to ${nextStatus}.`,
    );
  };
  const deleteLab = async (labId) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    return executeBackendMutation(
      () => apiRequest(`/api/ops/labs/${labId}`, { method: "DELETE" }),
      "Laboratory deleted.",
    );
  };
  const saveWorkstation = async (labId, pcForm, isEdit) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const lab = workstations.find((item) => item.id === labId);
    if (!lab) return { ok: false, error: "Laboratory not found." };
    const existingPc = isEdit
      ? lab.workstations.find((item) => item.id === pcForm.id)
      : null;
    if (isEdit && !existingPc) {
      return { ok: false, error: "Workstation record not found." };
    }
    const validationErr = validateWorkstationForm(pcForm, {
      lab,
      allLabs: workstations,
      isEdit,
      editingPcId: existingPc?.id || null,
      infraDevices: [...servers, ...networkDevices],
      networks,
    });
    if (validationErr) {
      toastMessage(validationErr);
      return { ok: false, error: validationErr };
    }
    if (isEdit) {
      return executeBackendMutation(
        () =>
          apiRequest(`/api/ops/labs/${labId}/pcs/${existingPc.id}`, {
            method: "PUT",
            body: { ...existingPc, ...pcForm },
          }),
        `${pcForm.hostname} updated.`,
      );
    }
    const createdPc = { ...pcForm, id: pcForm.id || generatePcId(lab) };
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/labs/${labId}/pcs`, {
          method: "POST",
          body: createdPc,
        }),
      `${createdPc.hostname} added to ${lab.name}.`,
    );
  };
  const updateWorkstationStatus = async (
    labId,
    pcId,
    nextStatus,
    { issueDescription = "", remarks = "" } = {},
  ) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const lab = workstations.find((item) => item.id === labId);
    const pc = lab?.workstations.find((item) => item.id === pcId);
    if (!lab || !pc) return { ok: false, error: "Workstation not found." };
    const mergedRemarks = [issueDescription, remarks].filter(Boolean).join(" — ");
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/labs/${labId}/pcs/${pcId}/status`, {
          method: "PATCH",
          body: { status: nextStatus, remarks: mergedRemarks },
        }),
      `${pc.hostname} marked as ${nextStatus}.`,
    );
  };
  const bulkUpdateWorkstationStatus = async (
    labId,
    pcIds,
    nextStatus,
    { issueDescription = "", remarks = "" } = {},
  ) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const lab = workstations.find((item) => item.id === labId);
    if (!lab) return { ok: false, error: "Laboratory not found." };
    if (!pcIds?.length) return { ok: false, error: "No workstations selected." };
    const mergedRemarks = [issueDescription, remarks].filter(Boolean).join(" — ");
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/labs/${labId}/pcs/bulk-status`, {
          method: "POST",
          body: { pcIds, status: nextStatus, remarks: mergedRemarks },
        }),
      `Updated ${pcIds.length} workstation(s) to ${nextStatus}.`,
    );
  };
  const decommissionWorkstation = async (labId, pcId, reason = "") => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const lab = workstations.find((item) => item.id === labId);
    const pc = lab?.workstations.find((item) => item.id === pcId);
    if (!lab || !pc) return { ok: false, error: "Workstation not found." };
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/labs/${labId}/pcs/${pcId}/decommission`, {
          method: "POST",
          body: { reason },
        }),
      `${pc.hostname} decommissioned.`,
    );
  };
  const reactivateWorkstation = async (labId, pcId) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const lab = workstations.find((item) => item.id === labId);
    const pc = lab?.workstations.find((item) => item.id === pcId);
    if (!lab || !pc) return { ok: false, error: "Workstation not found." };
    return executeBackendMutation(
      () => apiRequest(`/api/ops/labs/${labId}/pcs/${pcId}/reactivate`, { method: "POST" }),
      `${pc.hostname} reactivated.`,
    );
  };
  const deleteWorkstationPermanently = async (labId, pcId) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const lab = workstations.find((item) => item.id === labId);
    const pc = lab?.workstations.find((item) => item.id === pcId);
    if (!lab || !pc) return { ok: false, error: "Workstation not found." };
    return executeBackendMutation(
      () => apiRequest(`/api/ops/labs/${labId}/pcs/${pcId}`, { method: "DELETE" }),
      `${pc.hostname} permanently deleted from ${lab.name}.`,
    );
  };
  const importWorkstations = async (labId, validRows) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const lab = workstations.find((item) => item.id === labId);
    if (!lab) return { ok: false, error: "Laboratory not found." };
    let simulatedLab = { ...lab, workstations: [...lab.workstations] };
    const payloadRows = validRows.map((row) => {
      const nextPc = {
        id: generatePcId(simulatedLab),
        hostname: row.hostname,
        seat: row.seat,
        ip: row.ip,
        mac: row.mac,
        processor: row.processor,
        ram: row.ram,
        storage: row.storage,
        os: row.os,
        status: row.status,
        lastMaintenanceDate: "",
        remarks: row.remarks,
      };
      simulatedLab = {
        ...simulatedLab,
        workstations: [...simulatedLab.workstations, nextPc],
      };
      return nextPc;
    });
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/labs/${labId}/pcs/import`, {
          method: "POST",
          body: payloadRows,
        }),
      `Imported ${payloadRows.length} workstation(s) into ${lab.name}.`,
    );
  };

  /* ---------- Server Room & Network Infrastructure Handlers ---------- */
  const infraState = {
    networks,
    racks,
    servers,
    networkDevices,
    infraConnections,
    labConnections,
    serverRoomLocation,
  };
  const saveServer = async (form, isEdit) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const existing = isEdit ? servers.find((s) => s.id === form.id) : null;
    if (isEdit && !existing) return { ok: false, error: "Server not found." };
    const err = validateServerForm(form, {
      isEdit,
      editingId: existing?.id || null,
      servers,
      networkDevices,
      racks,
      networks,
      labs: workstations,
      labConnections,
    });
    if (err) {
      toastMessage(err);
      return { ok: false, error: err };
    }
    return executeBackendMutation(
      () =>
        apiRequest(isEdit ? `/api/ops/servers/${existing.id}` : "/api/ops/servers", {
          method: isEdit ? "PUT" : "POST",
          body: form,
        }),
      isEdit ? `${form.name} updated.` : `${form.name} added to server inventory.`,
    );
  };
  const saveNetworkDevice = async (form, isEdit) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const existing = isEdit ? networkDevices.find((d) => d.id === form.id) : null;
    if (isEdit && !existing) return { ok: false, error: "Network device not found." };
    const err = validateNetworkDeviceForm(form, {
      isEdit,
      editingId: existing?.id || null,
      servers,
      networkDevices,
      racks,
      networks,
      labs: workstations,
      labConnections,
    });
    if (err) {
      toastMessage(err);
      return { ok: false, error: err };
    }
    return executeBackendMutation(
      () =>
        apiRequest(
          isEdit ? `/api/ops/network-devices/${existing.id}` : "/api/ops/network-devices",
          {
            method: isEdit ? "PUT" : "POST",
            body: form,
          },
        ),
      isEdit ? `${form.name} updated.` : `${form.name} added to network inventory.`,
    );
  };
  const updateInfraStatus = async (kind, entityId, nextStatus, { reason = "", remarks = "" } = {}) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const list = kind === "server" ? servers : networkDevices;
    const existing = list.find((item) => item.id === entityId);
    if (!existing) return { ok: false, error: "Device not found." };
    const mergedRemarks = [reason, remarks].filter(Boolean).join(" — ");
    const base = kind === "server" ? "servers" : "network-devices";
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/${base}/${entityId}/status`, {
          method: "PATCH",
          body: { status: nextStatus, remarks: mergedRemarks },
        }),
      `${existing.name} marked as ${nextStatus}.`,
    );
  };
  const saveRack = async (form, isEdit) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const existing = isEdit ? racks.find((r) => r.id === form.id) : null;
    const err = validateRackForm(form, {
      racks,
      servers,
      networkDevices,
      isEdit,
      existingRack: existing,
    });
    if (err) {
      toastMessage(err);
      return { ok: false, error: err };
    }
    return executeBackendMutation(
      () =>
        apiRequest(isEdit ? `/api/ops/racks/${existing.id}` : "/api/ops/racks", {
          method: isEdit ? "PUT" : "POST",
          body: form,
        }),
      isEdit ? `${form.name} updated.` : `${form.name} registered.`,
    );
  };
  const deactivateRack = async (rack) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const targetStatus = rack.status === "Inactive" ? "Active" : "Inactive";
    if (targetStatus === "Inactive") {
      const occ = getRackOccupancy(rack, servers, networkDevices);
      if (occ.assignedItems.length > 0) {
        const msg = `Cannot deactivate ${rack.name}: ${occ.assignedItems.length} active device(s) are still mounted.`;
        toastMessage(msg);
        return { ok: false, error: msg };
      }
      if (!window.confirm(`Deactivate empty rack "${rack.name}"?`)) return { ok: false };
    }
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/racks/${rack.id}/status`, {
          method: "PATCH",
          body: { status: targetStatus },
        }),
      `${rack.name} marked ${targetStatus}.`,
    );
  };
  const saveNetwork = async (form, isEdit) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const err = validateNetworkForm(form, { networks, isEdit });
    if (err) {
      toastMessage(err);
      return { ok: false, error: err };
    }
    return executeBackendMutation(
      () =>
        apiRequest(isEdit ? `/api/ops/networks/${form.id}` : "/api/ops/networks", {
          method: isEdit ? "PUT" : "POST",
          body: form,
        }),
      `${form.name} saved.`,
    );
  };
  const updateNetworkStatus = async (networkId, status) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/networks/${networkId}/status`, {
          method: "PATCH",
          body: { status },
        }),
      `Network marked ${status}.`,
    );
  };
  const saveLabConnection = async (form, isEdit) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const err = validateLabConnectionForm(form, {
      editingId: isEdit ? form.id : null,
      labs: workstations,
      networkDevices,
      networks,
      labConnections,
      infraConnections,
    });
    if (err) {
      toastMessage(err);
      return { ok: false, error: err };
    }
    const targetLab = workstations.find((l) => l.id === form.labId);
    return executeBackendMutation(
      () =>
        apiRequest(isEdit ? `/api/ops/lab-connections/${form.id}` : "/api/ops/lab-connections", {
          method: isEdit ? "PUT" : "POST",
          body: form,
        }),
      `Connection saved for ${targetLab?.name || form.labId}.`,
    );
  };
  const deleteLabConnection = async (link) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const targetLab = workstations.find((l) => l.id === link.labId);
    if (!window.confirm(`Remove uplink connection for ${targetLab?.name || link.labId}?`)) {
      return { ok: false };
    }
    return executeBackendMutation(
      () => apiRequest(`/api/ops/lab-connections/${link.id}`, { method: "DELETE" }),
      `Removed connection for ${targetLab?.name || link.labId}.`,
    );
  };
  const saveInfraConnection = async (form, isEdit) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const err = validateInfraConnectionForm(form, {
      editingId: isEdit ? form.id : null,
      servers,
      networkDevices,
      infraConnections,
      labConnections,
    });
    if (err) {
      toastMessage(err);
      return { ok: false, error: err };
    }
    return executeBackendMutation(
      () =>
        apiRequest(isEdit ? `/api/ops/infra-connections/${form.id}` : "/api/ops/infra-connections", {
          method: isEdit ? "PUT" : "POST",
          body: form,
        }),
      `Infrastructure link ${form.id} saved.`,
    );
  };
  const deleteInfraConnection = async (link) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    if (!window.confirm(`Remove infrastructure link ${link.sourceId} → ${link.targetId}?`)) {
      return { ok: false };
    }
    return executeBackendMutation(
      () => apiRequest(`/api/ops/infra-connections/${link.id}`, { method: "DELETE" }),
      `Removed link ${link.id}.`,
    );
  };
  const importServers = async (validRows) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const clean = validRows.map(({ rowNumber: _rn, ...srv }) => srv);
    return executeBackendMutation(
      () => apiRequest("/api/ops/servers/import", { method: "POST", body: clean }),
      `Imported ${clean.length} server(s).`,
    );
  };
  const importDevices = async (validRows) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const clean = validRows.map(({ rowNumber: _rn, ...dev }) => dev);
    return executeBackendMutation(
      () => apiRequest("/api/ops/network-devices/import", { method: "POST", body: clean }),
      `Imported ${clean.length} network device(s).`,
    );
  };
  const saveServerRoomLocation = async (loc) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    return executeBackendMutation(
      () => apiRequest("/api/ops/server-room-location", { method: "PUT", body: loc }),
      "Server room spatial reference saved.",
    );
  };
  const updateAcademicConfig = async (nextConfig) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    return executeBackendMutation(
      () => apiRequest("/api/ops/academic-config", { method: "PUT", body: nextConfig }),
      "Academic master configuration saved.",
    );
  };
  const saveSingleAllocation = async (entry) => {
    const res = saveAllocationRecord(
      entry,
      allocations,
      workstations,
      currentUser,
      { academicConfig, facultyUsers },
    );
    if (!res.ok) {
      toastMessage(res.error);
      return res;
    }
    const existing = entry.id ? allocations.find((a) => a.id === entry.id) : null;
    const msg = existing
      ? `Allocation ${res.allocation.id} updated.`
      : res.allocation.status === "Draft"
        ? `Draft ${res.allocation.id} saved.`
        : `Allocation ${res.allocation.id} published.`;
    const out = await executeBackendMutation(
      () =>
        apiRequest("/api/ops/allocations", {
          method: "POST",
          body: { ...res.allocation, facultyUserId: res.allocation.facultyId || "" },
        }),
      msg,
    );
    return out.ok ? { ok: true, allocation: out.data } : out;
  };
  const saveRecurringSeries = async (seriesItems, meta = {}) => {
    if (!Array.isArray(seriesItems) || !seriesItems.length) {
      return { ok: false, error: "No valid recurring sessions to create." };
    }
    const facultyPool = facultyUsers.length
      ? facultyUsers
      : currentUser.role === "faculty"
        ? [currentUser]
        : [];
    const created = migrateAllocationsData(
      seriesItems.map((item) => ({
        ...item,
        createdByUserId: currentUser.id,
      })),
      academicConfig,
      workstations,
      facultyPool,
    ).map((item) => ({ ...item, facultyUserId: item.facultyId || "" }));

    const out = await executeBackendMutation(
      () =>
        apiRequest("/api/ops/allocations/batch", {
          method: "POST",
          body: { items: created, actionLabel: `Recurring series ${meta.seriesId || ""}`.trim() },
        }),
      `Created ${created.length} recurring session(s).`,
    );
    return out.ok ? { ok: true, created: out.data?.items || created } : out;
  };
  const updateRecurringSeries = async (allocationId, updates, scope) => {
    const res = applyRecurringSeriesEdit(
      allocationId,
      updates,
      allocations,
      workstations,
      currentUser,
      { scope, academicConfig },
    );
    if (!res.ok) {
      toastMessage(res.error);
      return res;
    }
    const items = res.updatedItems.map((item) => ({
      ...item,
      facultyUserId: item.facultyId || "",
    }));
    return executeBackendMutation(
      () =>
        apiRequest("/api/ops/allocations/batch", {
          method: "POST",
          body: { items, actionLabel: `Series edit (${scope})` },
        }),
      `Updated ${items.length} session(s).`,
    );
  };
  const publishDraftAllocation = async (allocationId) => {
    const draft = allocations.find((a) => a.id === allocationId);
    if (!draft) return { ok: false, error: "Draft not found." };
    return saveSingleAllocation({ ...draft, status: "Published" });
  };
  const rescheduleAllocation = async (allocationId, updates) => {
    const res = rescheduleAllocationRecord(
      allocationId,
      updates,
      allocations,
      workstations,
      currentUser,
      { academicConfig },
    );
    if (!res.ok) {
      toastMessage(res.error);
      return res;
    }
    return executeBackendMutation(
      () =>
        apiRequest("/api/ops/allocations", {
          method: "POST",
          body: { ...res.allocation, facultyUserId: res.allocation.facultyId || "" },
        }),
      `Rescheduled ${res.allocation.subject} (${res.allocation.id}).`,
    );
  };
  const cancelAllocation = async (allocationId, reason, scope = "single") => {
    const res = cancelAllocationRecord(
      allocationId,
      reason,
      allocations,
      workstations,
      currentUser,
      { scope },
    );
    if (!res.ok) {
      toastMessage(res.error);
      return res;
    }
    const items = res.cancelledItems.map((c) => ({
      ...c,
      facultyUserId: c.facultyId || "",
    }));
    return executeBackendMutation(
      () =>
        apiRequest("/api/ops/allocations/batch", {
          method: "POST",
          body: { items, actionLabel: `Cancelled ${items.length} session(s)` },
        }),
      `Marked ${items.length} session(s) as Cancelled.`,
    );
  };
  const importTimetableDrafts = async (validRows) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const clean = migrateAllocationsData(
      validRows.map((row) => ({ ...row, status: "Draft", createdByUserId: currentUser.id })),
      academicConfig,
      workstations,
      [],
    ).map((item) => ({ ...item, facultyUserId: item.facultyId || "" }));

    return executeBackendMutation(
      () =>
        apiRequest("/api/ops/allocations/batch", {
          method: "POST",
          body: { items: clean, actionLabel: "CSV Draft Import" },
        }),
      `Imported ${clean.length} timetable draft(s). Revalidate & publish when ready.`,
    );
  };
  const submitSearch = (event) => {
    event.preventDefault();
    if (role === "visitor") {
      const publicPlace = campusPlaces.find((place) =>
        place.label.toLowerCase().includes(query.trim().toLowerCase()),
      );
      if (publicPlace) {
        setSelectedPlace(publicPlace);
        setPage("twin");
      } else if (query.trim()) {
        toastMessage("Search public campus locations such as Academic Building, Library, or PPCRC.");
      }
      return;
    }
    const match = findMatch(query);
    if (match?.type === "room") {
      const found = rooms.find(
        (room) =>
          room.buildingId === match.buildingId &&
          room.floorId === match.floorId &&
          room.id === match.roomId,
      );
      if (found) {
        setSelectedPlace(
          campusPlaces.find((place) => place.buildingId === found.buildingId),
        );
        setPage("twin");
      }
    } else if (match?.type === "building") {
      setSelectedPlace(
        campusPlaces.find((place) => place.buildingId === match.buildingId),
      );
      setPage("twin");
    } else if (query.trim()) toastMessage(`No location found for “${query}”.`);
  };
  const markNotificationRead = (notifId) => {
    setAppNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, read: true, isRead: true } : n)),
    );
    if (authenticated && role !== "visitor") {
      apiRequest(`/api/ops/notifications/${notifId}/read`, { method: "POST" }).catch(() => {});
    }
  };
  const markAllNotificationsRead = () => {
    const visibleIds = new Set(visibleNotifications.map((n) => n.id));
    setAppNotifications((prev) =>
      prev.map((n) => (visibleIds.has(n.id) ? { ...n, read: true, isRead: true } : n)),
    );
    if (authenticated && role !== "visitor") {
      apiRequest("/api/ops/notifications/read-all", { method: "POST" }).catch(() => {});
    }
  };
  const openMaintenancePage = ({ initialAsset = null, selectedTicketId = null } = {}) => {
    if (role === "visitor") {
      toastMessage("Public visitors cannot access internal maintenance records.");
      return;
    }
    setMaintenanceContext({ initialAsset, selectedTicketId });
    setPage("maintenance");
  };
  const openAllocationFromNotification = (allocationId) => {
    if (role === "visitor") return;
    setTimetableFocusId(allocationId || null);
    setPage("allocations");
  };
  const createMaintenanceTicket = async (form) => {
    const res = buildNewTicketRecord(form, currentUser, {
      labs: workstations,
      infraState,
      allocations,
      existingTickets: tickets,
    });
    if (!res.ok) {
      toastMessage(res.error);
      return res;
    }
    const out = await executeBackendMutation(
      () =>
        apiRequest("/api/ops/tickets", {
          method: "POST",
          body: res.ticket,
        }),
      "Maintenance ticket submitted.",
    );
    return out.ok ? { ok: true, ticket: out.data } : out;
  };
  const transitionTicketStatus = async (ticketId, toStatus, payload = {}) => {
    const ticket = tickets.find((t) => t.id === ticketId);
    if (!ticket) return { ok: false, error: "Ticket not found." };
    const res = applyTicketTransition(ticket, toStatus, currentUser, payload);
    if (!res.ok) {
      toastMessage(res.error);
      return res;
    }
    const out = await executeBackendMutation(
      () =>
        apiRequest(`/api/ops/tickets/${ticketId}/status`, {
          method: "PATCH",
          body: {
            toStatus,
            resolutionDescription: payload.resolutionDescription || "",
            rejectionReason: payload.rejectionReason || "",
            note: payload.note || "",
          },
        }),
      `Ticket ${ticket.id} updated to ${toStatus}.`,
    );
    return out.ok ? { ok: true, ticket: out.data } : out;
  };
  const assignMaintenanceTicket = async (ticketId, assigneeUserId) => {
    if (role !== "admin") {
      const msg = "Only Administrator can assign maintenance tickets.";
      toastMessage(msg);
      return { ok: false, error: msg };
    }
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/tickets/${ticketId}/assign`, {
          method: "POST",
          body: { assigneeUserId },
        }),
      `Ticket ${ticketId} assigned.`,
    );
  };
  const updateTicketMeta = async (ticketId, meta) => {
    if (role !== "admin") {
      const msg = "Only Administrator can update ticket priority or linked tickets.";
      toastMessage(msg);
      return { ok: false, error: msg };
    }
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/tickets/${ticketId}/meta`, {
          method: "PATCH",
          body: {
            priority: meta.priority || null,
            linkedTicketIds: meta.linkedTicketIds || null,
          },
        }),
      `Updated ${ticketId} details.`,
    );
  };
  const addTicketComment = async (ticketId, text) => {
    const clean = String(text || "").trim();
    if (!clean) return { ok: false, error: "Comment text cannot be empty." };
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/tickets/${ticketId}/comments`, {
          method: "POST",
          body: { text: clean, content: clean },
        }),
      "Comment posted.",
    );
  };
  const addTicketInternalNote = async (ticketId, text) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    const clean = String(text || "").trim();
    if (!clean) return { ok: false, error: "Internal note cannot be empty." };
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/tickets/${ticketId}/internal-notes`, {
          method: "POST",
          body: { text: clean, content: clean },
        }),
      "Internal technical note saved.",
    );
  };
  const requestTicketReopen = async (ticketId, reason) => {
    const clean = String(reason || "").trim();
    if (!clean) return { ok: false, error: "Reopen reason is required." };
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/tickets/${ticketId}/reopen-request`, {
          method: "POST",
          body: { reason: clean },
        }),
      `Reopen request submitted for ${ticketId}.`,
    );
  };
  const decideTicketReopen = async (ticketId, approve, note = "") => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    return executeBackendMutation(
      () =>
        apiRequest(`/api/ops/tickets/${ticketId}/reopen-decision`, {
          method: "POST",
          body: { approve, note },
        }),
      approve ? `Reopen approved for ${ticketId}.` : `Reopen request declined for ${ticketId}.`,
    );
  };
  const updatePcStatusFromTicket = async (
    labId,
    pcId,
    nextStatus,
    { ticketId = "", remarks = "" } = {},
  ) => {
    const authErr = requireAdminMutation();
    if (authErr) return { ok: false, error: authErr };
    if (nextStatus === "Available") {
      const otherOpen = tickets.filter(
        (t) =>
          t.id !== ticketId &&
          t.computerId === pcId &&
          isTicketUnresolved(t),
      );
      if (otherOpen.length > 0) {
        const msg = `Cannot mark computer Available while ${otherOpen.length} other unresolved ticket(s) exist (${otherOpen.map((t) => t.id).join(", ")}).`;
        toastMessage(msg);
        return { ok: false, error: msg };
      }
    }
    return updateWorkstationStatus(labId, pcId, nextStatus, {
      issueDescription: ticketId ? `Verified via ${ticketId}` : "",
      remarks,
    });
  };
  const createBooking = () => {
    setModal(null);
    goPage("allocations");
  };
  const selectAssistantRoom = (room) => {
    setSelectedPlace(
      campusPlaces.find((place) => place.buildingId === room.buildingId),
    );
    setPage("twin");
  };

  const handleMigrateLocalSnapshot = async () => {
    const legacyConfig = readLocal("i2it-academic-config", null);
    const legacyAllocs = readLocal("i2it-lab-allocations", []);
    const legacyTickets = readLocal("i2it-tickets", []);
    const backupJson = createLegacyBackupJson(legacyConfig, legacyAllocs, legacyTickets);
    const blob = new Blob([backupJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "i2it-legacy-localstorage-backup.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    try {
      const res = await apiRequest("/api/ops/migrate-local", {
        method: "POST",
        body: {
          academicConfigJson: legacyConfig ? JSON.stringify(legacyConfig) : null,
          allocations: Array.isArray(legacyAllocs) ? legacyAllocs : [],
          tickets: Array.isArray(legacyTickets) ? legacyTickets : [],
        },
      });
      toastMessage(`Backup saved & migrated ${res.migratedAllocs} allocation(s), ${res.migratedTickets} unverified ticket(s).`);
      await refreshBackendState();
    } catch (err) {
      toastMessage(err.message || "Legacy migration failed.");
    }
  };

  if (sessionChecking) {
    return (
      <main className="access-portal">
        <section className="auth-card-wrap">
          <div className="panel auth-card">
            <strong>Verifying institutional session...</strong>
          </div>
        </section>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <AuthPortal
        initialInviteToken={initialInviteToken}
        onAuthenticated={async (authenticatedUser) => {
          const enriched = {
            ...authenticatedUser,
            label: `${authenticatedUser.roleType}${authenticatedUser.department ? ` · ${authenticatedUser.department}` : ""}`,
          };
          setAuthUser(enriched);
          setPage(enriched.mustChangePasswordOnLogin ? "profile" : "overview");
          if (window.location.search.includes("invite=")) {
            window.history.replaceState({}, "", "/");
          }
          await refreshBackendState();
        }}
        onEnterPublicVisitor={() => {
          setAuthUser({
            id: "PUBLIC-VISITOR",
            internalUserId: "PUBLIC",
            name: "Campus Visitor",
            fullName: "Campus Visitor",
            role: "visitor",
            roleType: "Visitor",
            label: "Public Access",
            initials: "VS",
            permissions: [],
            resourceAssignments: [],
          });
          setPage("campustwin");
        }}
      />
    );
  }

  return (
    <div className="app-frame">
      <aside className="app-sidebar">
        <div className="brand-lockup">
          <span className="brand-mark">I</span>
          <span>
            <strong>I²IT Pune</strong>
            <small>Campus operations</small>
          </span>
        </div>
        <div className="campus-switch" aria-label="Configured campus">
          <Building2 size={16} />
          <span>I²IT Main Campus</span>
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {navItems
            .filter((item) => isNavItemAllowed(item, role, currentUser.permissions))
            .map((item) => (
              <button
                key={item.id}
                className={`nav-entry ${page === item.id ? "active" : ""}`}
                onClick={() => goPage(item.id)}
              >
                <Icon as={item.icon} />
                <span>{item.roleLabels?.[role] || item.label}</span>
              </button>
            ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="feed-status">
          <span>
            <Activity size={15} />
          </span>
          <div>
            <strong>{role === "visitor" ? "Public Campus Twin" : "SQL Server connected"}</strong>
            <small>
              <i />
              {role === "visitor" ? "Read-only 2D/3D access" : "I2ITCampusDb · Active"}
            </small>
          </div>
        </div>
        <div className="sidebar-meta">
          I²IT DIGITAL CAMPUS <span>Stage-I Operations Platform</span>
        </div>
      </aside>
      <section className="app-content">
        <header className="app-header">
          <div className="mobile-brand">
            <span className="brand-mark">I</span>
            <strong>I²IT Pune</strong>
          </div>
          <div className="header-crumb">
            <span>Workspace</span>
            <i>/</i>
            <strong>{activeNav}</strong>
          </div>
          <form className="header-search" onSubmit={submitSearch}>
            <Search size={16} />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search rooms, labs, buildings..."
              aria-label="Search campus"
            />
            <kbd>Ctrl K</kbd>
          </form>
          <div className="header-controls">
            <span className="sim-indicator">
              <i />
              {role === "visitor" ? "PUBLIC ACCESS" : "LIVE DATABASE"}
            </span>
            <button
              className="header-icon"
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            >
              {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
            </button>
            {role !== "visitor" && <div className="notifications">
              <button
                className="header-icon notification-trigger"
                onClick={() => setNotifications((value) => !value)}
                aria-label="Notifications"
              >
                <Bell size={17} />
                {unreadNotifCount > 0 && (
                  <span className="notif-badge">{unreadNotifCount}</span>
                )}
              </button>
              <NotificationPopover
                open={notifications}
                close={() => setNotifications(false)}
                notifications={visibleNotifications}
                unreadCount={unreadNotifCount}
                onMarkRead={markNotificationRead}
                onMarkAllRead={markAllNotificationsRead}
                onOpenTicket={(ticketId) =>
                  openMaintenancePage({ selectedTicketId: ticketId })
                }
                onOpenAllocation={(allocationId) =>
                  openAllocationFromNotification(allocationId)
                }
                allocations={allocations}
              />
            </div>}
            <div className="role-control">
              <span className="user-avatar">{user.initials}</span>
              <span className="user-label">
                <strong>{user.name}</strong>
                <small>{user.label}</small>
              </span>
              <button
                className="sign-out-button"
                onClick={async () => {
                  if (role !== "visitor") {
                    await apiRequest("/api/auth/logout", { method: "POST" }).catch(() => {});
                  }
                  setAuthUser(null);
                  setSelectedPlace(null);
                  setWorkstations([]);
                  setTickets([]);
                  setAllocations([]);
                  setUserCounts(null);
                  setFacultyUsers([]);
                  setPage("overview");
                }}
              >
                Sign out
              </button>
            </div>
          </div>
        </header>
        <main className="page-scroll">
          {page === "overview" && role === "staff" && (
            <OperationsStaffDashboard
              currentUser={currentUser}
              labs={workstations}
              infraState={infraState}
              tickets={tickets}
              allocations={allocations}
              onNavigate={goPage}
              onOpenTicket={(ticketId) =>
                openMaintenancePage({ selectedTicketId: ticketId })
              }
            />
          )}
          {page === "overview" && role === "admin" && (
            <AdminDashboard
              currentUser={currentUser}
              userCounts={userCounts}
              labs={workstations}
              allocations={allocations}
              tickets={tickets}
              infraState={infraState}
              history={inventoryHistory}
              onNavigate={goPage}
              onOpenTicket={(ticketId) =>
                openMaintenancePage({ selectedTicketId: ticketId })
              }
              onNotify={toastMessage}
            />
          )}
          {page === "overview" && role === "faculty" && (
            <FacultyDashboard
              currentUser={currentUser}
              labs={workstations}
              allocations={allocations}
              tickets={tickets}
              notifications={visibleNotifications}
              onNavigate={goPage}
              onOpenTicket={(ticketId) =>
                openMaintenancePage({ selectedTicketId: ticketId })
              }
              onNotify={toastMessage}
            />
          )}
          {page === "overview" && role === "student" && (
            <StudentDashboard
              currentUser={currentUser}
              labs={workstations}
              allocations={allocations}
              tickets={tickets}
              notifications={visibleNotifications}
              onNavigate={goPage}
              onOpenTicket={(ticketId) =>
                openMaintenancePage({ selectedTicketId: ticketId })
              }
              onOpenIssueModal={() => setModal({ mode: "issue" })}
              onNotify={toastMessage}
            />
          )}
          {page === "users" && role === "admin" && (
            <UserManagementPage
              key={`users-${usersNavTab}-${usersNavVersion}`}
              academicConfig={academicConfig}
              labs={workstations}
              infraState={infraState}
              initialTab={usersNavTab}
              onMigrateLocalSnapshot={handleMigrateLocalSnapshot}
              onNotify={toastMessage}
            />
          )}
          {page === "profile" && role !== "visitor" && (
            <MyProfilePage
              currentUser={currentUser}
              onProfileUpdated={(updated) =>
                setAuthUser({
                  ...updated,
                  label: `${updated.roleType}${updated.department ? ` · ${updated.department}` : ""}`,
                })
              }
              onNotify={toastMessage}
            />
          )}
          {page === "campustwin" && (
            <div className="campustwin-page-wrapper">
              <div className="campustwin-mode-bar">
                <span className="campustwin-mode-title">
                  <strong>Campus Twin</strong>
                  <small>
                    {campusTwinView === 'studio'
                      ? 'Interactive 2D + 3D Space Finder · I²IT Pune'
                      : 'Platform Showcase & Guided Routes'}
                  </small>
                </span>
                <div className="campustwin-mode-toggle">
                  <button
                    className={campusTwinView === 'studio' ? 'selected' : ''}
                    onClick={() => setCampusTwinView('studio')}
                  >
                    Find Your Space (Studio)
                  </button>
                  <button
                    className={campusTwinView === 'landing' ? 'selected' : ''}
                    onClick={() => setCampusTwinView('landing')}
                  >
                    Showcase & Guided Routes
                  </button>
                </div>
              </div>
              {campusTwinView === 'studio' ? (
                <CampusTwinStudio
                  key={`${campusTwinTarget.roomId}-${campusTwinTarget.floorLevel}`}
                  role={role}
                  initialRoomId={campusTwinTarget.roomId}
                  initialFloorLevel={campusTwinTarget.floorLevel}
                  onNavigateHome={() => setCampusTwinView('landing')}
                />
              ) : (
                <CampusTwinLanding
                  onEnterStudio={(roomId, lvl) => {
                    if (roomId) setCampusTwinTarget({ roomId, floorLevel: lvl ?? 2 });
                    setCampusTwinView('studio');
                  }}
                  onTryGuidedRoute={() => {
                    setCampusTwinTarget({ roomId: '2-meet-201', floorLevel: 2 });
                    setCampusTwinView('studio');
                  }}
                />
              )}
            </div>
          )}
          {page === "labs" && (role === "admin" || (role === "staff" && currentUser.permissions?.includes("labs.view"))) && (
            <LabMonitorPage
              key={targetLabId || "default-lab"}
              role={role}
              permissions={currentUser.permissions || []}
              labs={workstations}
              allocations={allocations}
              workstations={workstations}
              initialLabId={targetLabId}
              history={inventoryHistory}
              tickets={tickets}
              onOpenMaintenanceForAsset={(asset) =>
                openMaintenancePage({ initialAsset: asset })
              }
              onSaveLab={saveLab}
              onUpdateLabStatus={updateLabStatus}
              onDeleteLab={deleteLab}
              onSavePc={saveWorkstation}
              onUpdatePcStatus={updateWorkstationStatus}
              onBulkUpdateStatus={bulkUpdateWorkstationStatus}
              onDecommissionPc={decommissionWorkstation}
              onReactivatePc={reactivateWorkstation}
              onDeletePcPermanently={deleteWorkstationPermanently}
              onImportPcs={importWorkstations}
              onNotify={toastMessage}
            />
          )}
          {page === "serverroom" &&
            (role === "admin" ||
              (role === "staff" &&
                (currentUser.permissions?.includes("servers.view") ||
                  currentUser.permissions?.includes("network.view") ||
                  currentUser.permissions?.includes("topology.view")))) && (
            <ServerRoomPage
              role={role}
              permissions={currentUser.permissions || []}
              infraState={infraState}
              labs={workstations}
              allocations={allocations}
              history={inventoryHistory}
              onSaveServer={saveServer}
              onSaveNetworkDevice={saveNetworkDevice}
              onUpdateInfraStatus={updateInfraStatus}
              onSaveRack={saveRack}
              onDeactivateRack={deactivateRack}
              onSaveNetwork={saveNetwork}
              onUpdateNetworkStatus={updateNetworkStatus}
              onSaveLabConnection={saveLabConnection}
              onDeleteLabConnection={deleteLabConnection}
              onSaveInfraConnection={saveInfraConnection}
              onDeleteInfraConnection={deleteInfraConnection}
              onImportServers={importServers}
              onImportDevices={importDevices}
              onSaveLocation={saveServerRoomLocation}
              onCreateMaintenanceTicket={(asset) =>
                openMaintenancePage({ initialAsset: asset })
              }
              onNavigate={goPage}
              onNotify={toastMessage}
            />
          )}
          {page === "maintenance" && role !== "visitor" && (
            <MaintenancePage
              key={`${currentUser.id}-${maintenanceContext?.selectedTicketId || maintenanceContext?.initialAsset ? "ctx" : "all"}`}
              currentUser={currentUser}
              tickets={tickets}
              labs={workstations}
              allocations={allocations}
              infraState={role === "admin" || role === "staff" ? infraState : null}
              inventoryHistory={role === "admin" ? inventoryHistory : []}
              initialAsset={maintenanceContext?.initialAsset || null}
              selectedTicketId={maintenanceContext?.selectedTicketId || null}
              onClearInitialSelection={() => setMaintenanceContext(null)}
              onCreateTicket={createMaintenanceTicket}
              onTransitionStatus={transitionTicketStatus}
              onAssignTicket={assignMaintenanceTicket}
              onUpdateTicketMeta={updateTicketMeta}
              onAddComment={addTicketComment}
              onAddInternalNote={addTicketInternalNote}
              onRequestReopen={requestTicketReopen}
              onDecideReopen={decideTicketReopen}
              onUpdatePcStatusFromTicket={updatePcStatusFromTicket}
              onNavigate={goPage}
              onNotify={toastMessage}
            />
          )}
          {page === "allocations" && role !== "visitor" && (
            <TimetablePage
              key={`${currentUser.id}-${role}-${timetableNavVersion}`}
              currentUser={currentUser}
              academicConfig={academicConfig}
              labs={workstations}
              allocations={allocations}
              facultyUsers={facultyUsers}
              initialTab={timetableNavTab}
              initialAction={timetableNavAction}
              focusAllocationId={timetableFocusId}
              infraState={role === "admin" ? infraState : null}
              tickets={tickets}
              inventoryHistory={role === "admin" ? inventoryHistory : []}
              onSaveSingle={saveSingleAllocation}
              onSaveSeries={saveRecurringSeries}
              onUpdateSeries={updateRecurringSeries}
              onPublishDraft={publishDraftAllocation}
              onReschedule={rescheduleAllocation}
              onCancel={cancelAllocation}
              onImportDrafts={importTimetableDrafts}
              onUpdateAcademicConfig={updateAcademicConfig}
              onOpenMaintenanceForAsset={(asset) =>
                openMaintenancePage({ initialAsset: asset })
              }
              onNavigate={goPage}
              onNotify={toastMessage}
            />
          )}
          {page === "college" && (role === "visitor" || role === "student") && (
            <CollegeInformation onNavigate={goPage} />
          )}
          {page === "twin" && (
            <TwinPage
              selectedPlace={selectedPlace}
              setSelectedPlace={setSelectedPlace}
              mapImage={mapImage}
              onSaveMapImage={saveCampusMap}
              setPage={goPage}
              role={role}
              onNotify={toastMessage}
            />
          )}
          {page === "assistant" && role !== "visitor" && (
            <AssistantPage selectRoom={selectAssistantRoom} />
          )}
          {!navItems.some(
            (item) => item.id === page && isNavItemAllowed(item, role, currentUser.permissions),
          ) && (
            <div className="page-content">
              <div className="panel empty-state">
                <strong>This page is unavailable for your current access role.</strong>
                <span>Return to your main workspace view.</span>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => setPage(role === "visitor" ? "campustwin" : "overview")}
                >
                  Return to home
                </button>
              </div>
            </div>
          )}
        </main>
      </section>
      {toast && (
        <div className="toast-message" role="status">
          {toast}
        </div>
      )}
      {modal?.mode === "issue" && role !== "visitor" && (
        <ReportIssueModal
          currentUser={currentUser}
          labs={workstations}
          allocations={allocations}
          infraState={role === "admin" ? infraState : null}
          tickets={tickets}
          initialAsset={{
            roomRef: modal.roomRef || selectedPlace?.label || "",
          }}
          onClose={() => setModal(null)}
          onCreateTicket={async (form) => {
            const res = await createMaintenanceTicket(form);
            if (res?.ok) setModal(null);
            return res;
          }}
        />
      )}
      <Modal
        mode={modal?.mode === "issue" ? null : modal?.mode}
        close={() => setModal(null)}
        submit={createBooking}
        issueLocation={selectedPlace?.label}
        availableRooms={availableRooms}
      />
    </div>
  );
}
