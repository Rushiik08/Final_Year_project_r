import { escapeCsvCell } from "./inventory.js";
import { analyzeDeviceImpact } from "./serverRoom.js";

export const ISSUE_CATEGORY_GROUPS = [
  {
    group: "Computer Issues",
    roles: ["admin", "faculty", "student"],
    categories: [
      "Computer not starting",
      "Monitor problem",
      "Keyboard or mouse problem",
      "Hardware problem",
      "Software problem",
      "Operating system problem",
      "Slow computer",
      "Other computer issue",
    ],
  },
  {
    group: "Laboratory Issues",
    roles: ["admin", "faculty", "student"],
    categories: [
      "Laboratory unavailable",
      "Insufficient working computers",
      "Electrical problem",
      "Projector problem",
      "Laboratory equipment problem",
      "Other laboratory issue",
    ],
  },
  {
    group: "Network Issues",
    roles: ["admin", "faculty", "student"],
    categories: [
      "Internet connectivity problem",
      "LAN connectivity problem",
      "Other network issue",
    ],
    adminOnlyCategories: [
      "IP configuration problem",
      "Network switch problem",
      "Router problem",
    ],
  },
  {
    group: "Server Room Issues",
    roles: ["admin"],
    categories: [
      "Server unavailable",
      "Server hardware problem",
      "Storage problem",
      "Network infrastructure problem",
      "Rack or equipment problem",
      "Other infrastructure issue",
    ],
  },
  {
    group: "General Campus Issues",
    roles: ["admin", "faculty", "student"],
    categories: [
      "Classroom issue",
      "Facility issue",
      "Campus navigation information issue",
      "Other",
    ],
  },
];

export const SEVERITY_LEVELS = ["Low", "Medium", "High", "Critical"];
export const PRIORITY_LEVELS = ["Low", "Medium", "High", "Critical"];

export const TICKET_STATUSES = [
  "Open",
  "Acknowledged",
  "In progress",
  "On hold",
  "Resolved",
  "Closed",
  "Rejected",
  "Reopened",
];

export const TERMINAL_OR_DONE_STATUSES = ["Resolved", "Closed", "Rejected"];

export const ALLOWED_STATUS_TRANSITIONS = {
  Open: ["Acknowledged", "In progress", "On hold", "Resolved", "Rejected"],
  Acknowledged: ["In progress", "On hold", "Resolved", "Rejected"],
  "In progress": ["On hold", "Resolved", "Rejected"],
  "On hold": ["In progress", "Resolved", "Rejected"],
  Resolved: ["Closed", "Reopened"],
  Closed: ["Reopened"],
  Rejected: ["Reopened"],
  Reopened: ["Acknowledged", "In progress", "On hold", "Resolved", "Rejected"],
};

export function getCategoriesForRole(role) {
  const groups = [];
  for (const grp of ISSUE_CATEGORY_GROUPS) {
    if (!grp.roles.includes(role)) continue;
    const list =
      role === "admin" && grp.adminOnlyCategories
        ? [...grp.categories, ...grp.adminOnlyCategories]
        : [...grp.categories];
    groups.push({ group: grp.group, categories: list });
  }
  return groups;
}

export function getAllAllowedCategorySet(role) {
  return new Set(
    getCategoriesForRole(role).flatMap((g) => g.categories),
  );
}

export function getCategoryGroupName(category) {
  for (const grp of ISSUE_CATEGORY_GROUPS) {
    if (
      grp.categories.includes(category) ||
      grp.adminOnlyCategories?.includes(category)
    ) {
      return grp.group;
    }
  }
  return "General Campus Issues";
}

export function isTicketUnresolved(ticket) {
  return !TERMINAL_OR_DONE_STATUSES.includes(ticket?.status);
}

export function suggestTicketPriority({
  category,
  severity,
  serverId,
  networkDeviceId,
  labId,
  infraState,
  labs = [],
  allocations = [],
}) {
  const group = getCategoryGroupName(category);
  if (group === "Server Room Issues" || serverId || networkDeviceId) {
    if (severity === "Critical") return "Critical";
    const devId = networkDeviceId || serverId;
    if (devId && infraState) {
      const impact = analyzeDeviceImpact(devId, { ...infraState, labs, allocations });
      if (impact.affectedLabs.length > 0 || impact.upcomingSessions.length > 0) {
        return "Critical";
      }
    }
    return "High";
  }
  if (
    category === "Laboratory unavailable" ||
    category === "Electrical problem" ||
    category === "LAN connectivity problem" ||
    category === "Internet connectivity problem"
  ) {
    if (labId && allocations.some((a) => a.labId === labId && a.status !== "Cancelled")) {
      return "High";
    }
    return severity === "Critical" ? "Critical" : "High";
  }
  if (category === "Computer not starting" || category === "Hardware problem") {
    return severity === "Critical" ? "Critical" : "Medium";
  }
  if (severity && PRIORITY_LEVELS.includes(severity)) {
    return severity;
  }
  return "Medium";
}

/**
 * Backward-compatible, idempotent migration for i2it-tickets.
 * Legacy tickets without verified user IDs are kept Administrator-visible
 * rather than assigned to an arbitrary Faculty or Student.
 */
export function migrateTicketsData(rawTickets = []) {
  const source = Array.isArray(rawTickets) ? rawTickets : [];
  return source.map((item) => {
    const createdAt = item.createdAt || new Date().toISOString();
    const updatedAt = item.updatedAt || createdAt;
    const status = TICKET_STATUSES.includes(item.status) ? item.status : "Open";
    const severity = SEVERITY_LEVELS.includes(item.severity)
      ? item.severity
      : "Medium";
    const priority = PRIORITY_LEVELS.includes(item.priority)
      ? item.priority
      : severity;

    return {
      id: item.id || `MT-${String(Math.random()).slice(2, 6)}`,
      title: item.title || "Campus maintenance issue",
      description: item.description || item.location || item.title || "",
      category: item.category || "Facility issue",
      reportedByUserId: item.reportedByUserId || "LEGACY-UNVERIFIED",
      reportedByName: item.reportedByName || "Legacy / Unverified Reporter",
      reporterRole: item.reporterRole || "legacy",
      department: item.department || "",
      labId: item.labId || "",
      computerId: item.computerId || "",
      computerSeat: item.computerSeat ?? null,
      serverId: item.serverId || "",
      networkDeviceId: item.networkDeviceId || "",
      rackId: item.rackId || "",
      roomRef: item.roomRef || item.location || "",
      allocationId: item.allocationId || "",
      severity,
      priority,
      status,
      assignedTo: item.assignedTo || "",
      createdAt,
      updatedAt,
      resolutionDescription: item.resolutionDescription || "",
      resolvedAt: item.resolvedAt || "",
      rejectionReason: item.rejectionReason || "",
      reopenRequested: Boolean(item.reopenRequested),
      reopenReason: item.reopenReason || "",
      linkedTicketIds: Array.isArray(item.linkedTicketIds)
        ? item.linkedTicketIds
        : [],
      ownershipVerified:
        item.ownershipVerified ??
        Boolean(item.reportedByUserId && item.reportedByUserId !== "LEGACY-UNVERIFIED"),
      comments: Array.isArray(item.comments) ? item.comments : [],
      internalNotes: Array.isArray(item.internalNotes) ? item.internalNotes : [],
      statusHistory:
        Array.isArray(item.statusHistory) && item.statusHistory.length > 0
          ? item.statusHistory
          : [
              {
                id: `SH-${item.id || "init"}`,
                fromStatus: "",
                toStatus: status,
                changedByUserId: item.reportedByUserId || "LEGACY-UNVERIFIED",
                changedByName: item.reportedByName || "Legacy Record",
                timestamp: createdAt,
                note: "Ticket record initialized",
              },
            ],
    };
  });
}

/* ---------- Ownership & Role Filtering ---------- */

export function canUserViewTicket(ticket, currentUser) {
  if (!currentUser || currentUser.role === "visitor") return false;
  if (currentUser.role === "admin") return true;
  if (currentUser.role === "staff") {
    if (!currentUser.permissions?.includes("tickets.view")) return false;
    if (
      ticket.reportedByUserId === currentUser.id ||
      ticket.assignedToUserId === currentUser.id ||
      ticket.assignedToUserId === currentUser.internalUserId
    ) {
      return true;
    }
    const assignments = currentUser.resourceAssignments || [];
    return assignments.some(
      (a) =>
        (a.resourceType === "Laboratory" && a.resourceId === ticket.labId) ||
        (a.resourceType === "Server" && a.resourceId === ticket.serverId) ||
        (a.resourceType === "NetworkDevice" && a.resourceId === ticket.networkDeviceId) ||
        (a.resourceType === "MaintenanceTicket" && a.resourceId === ticket.id),
    );
  }
  return (
    ticket.reportedByUserId === currentUser.id &&
    ticket.reporterRole === currentUser.role
  );
}

export function canUserMutateOwnTicket(ticket, currentUser) {
  if (!currentUser || currentUser.role === "visitor") return false;
  if (currentUser.role === "admin") return true;
  if (currentUser.role === "staff") {
    return canUserViewTicket(ticket, currentUser);
  }
  return (
    ticket.reportedByUserId === currentUser.id &&
    ticket.reporterRole === currentUser.role
  );
}

export function sanitizeTicketForRole(ticket, currentUser, { labs = [] } = {}) {
  if (!canUserViewTicket(ticket, currentUser)) return null;
  if (currentUser.role === "admin") return ticket;

  const lab = labs.find((l) => l.id === ticket.labId);
  const pc = lab?.workstations?.find((w) => w.id === ticket.computerId);
  const seatLabel = pc
    ? `Seat ${String(pc.seat).padStart(2, "0")}`
    : ticket.computerSeat
      ? `Seat ${String(ticket.computerSeat).padStart(2, "0")}`
      : "";

  const isStaff = currentUser.role === "staff";

  // Strip internal administrative notes and private infrastructure references for Faculty/Student
  return {
    id: ticket.id,
    title: ticket.title,
    description: ticket.description,
    category: ticket.category,
    reportedByUserId: ticket.reportedByUserId,
    reportedByName: ticket.reportedByName,
    reporterRole: ticket.reporterRole,
    department: ticket.department,
    labId: ticket.labId,
    labName: lab?.name || (ticket.labId ? "Assigned Laboratory" : ""),
    computerSeat: pc?.seat ?? ticket.computerSeat ?? null,
    publicAssetLabel: [lab?.name, seatLabel].filter(Boolean).join(" · ") || ticket.roomRef || "Campus facility",
    allocationId: ticket.allocationId || "",
    severity: ticket.severity,
    ...(isStaff
      ? {
          computerId: ticket.computerId || "",
          priority: ticket.priority || ticket.severity,
          assignedToUserId: ticket.assignedToUserId || "",
          assignedTo: ticket.assignedTo || "",
        }
      : {}),
    status: ticket.status,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    resolutionDescription: ticket.resolutionDescription || "",
    resolvedAt: ticket.resolvedAt || "",
    rejectionReason: ticket.rejectionReason || "",
    reopenRequested: ticket.reopenRequested,
    reopenReason: ticket.reopenReason || "",
    comments: ticket.comments || [],
    statusHistory: (ticket.statusHistory || []).map((entry) => ({
      id: entry.id,
      fromStatus: entry.fromStatus,
      toStatus: entry.toStatus,
      timestamp: entry.timestamp,
      note: entry.note || "",
    })),
  };
}

/* ---------- Duplicate Detection (Privacy-Safe) ---------- */

export function findPossibleDuplicateTickets(draft, tickets = [], { labs = [] } = {}) {
  const draftGroup = getCategoryGroupName(draft.category);
  const matches = [];

  for (const t of tickets) {
    if (!isTicketUnresolved(t)) continue;
    const samePc = draft.computerId && t.computerId === draft.computerId;
    const sameServer = draft.serverId && t.serverId === draft.serverId;
    const sameNetDev =
      draft.networkDeviceId && t.networkDeviceId === draft.networkDeviceId;
    const sameRack = draft.rackId && t.rackId === draft.rackId;
    const sameLabOnly =
      !draft.computerId &&
      !t.computerId &&
      draft.labId &&
      t.labId === draft.labId;
    const sameRoom =
      !draft.labId &&
      draft.roomRef &&
      t.roomRef &&
      t.roomRef.toLowerCase() === draft.roomRef.toLowerCase();

    const sameAsset =
      samePc || sameServer || sameNetDev || sameRack || sameLabOnly || sameRoom;
    if (!sameAsset) continue;

    const similarCategory =
      t.category === draft.category ||
      getCategoryGroupName(t.category) === draftGroup;
    if (!similarCategory) continue;

    const lab = labs.find((l) => l.id === t.labId);
    matches.push({
      id: t.id,
      category: t.category,
      status: t.status,
      createdAt: t.createdAt,
      assetLabel:
        lab?.name ||
        (t.computerSeat ? `Seat ${t.computerSeat}` : t.roomRef || "Selected asset"),
    });
  }

  return matches;
}

/* ---------- Validation & Lifecycle Transitions ---------- */

export function validateNewTicketInput(form, currentUser, { labs = [] } = {}) {
  if (!currentUser || currentUser.role === "visitor") {
    return "Public visitors cannot submit internal maintenance tickets.";
  }
  const title = String(form.title || "").trim();
  const description = String(form.description || "").trim();
  const category = String(form.category || "").trim();
  const severity = String(form.severity || "").trim();

  if (!title) return "Issue title is required.";
  if (title.length < 4) return "Enter a descriptive issue title (at least 4 characters).";
  if (!description) return "Issue description is required.";
  if (!category) return "Select an issue category.";

  const allowedCategories = getAllAllowedCategorySet(currentUser.role);
  if (!allowedCategories.has(category)) {
    return `Category "${category}" is not available for your role.`;
  }
  if (!SEVERITY_LEVELS.includes(severity)) {
    return "Select a valid reported severity.";
  }

  const group = getCategoryGroupName(category);
  if (group === "Computer Issues" && !form.labId) {
    return "Select the laboratory for a computer issue.";
  }
  if (group === "Laboratory Issues" && !form.labId) {
    return "Select the affected laboratory.";
  }
  if (form.labId && !labs.some((l) => l.id === form.labId)) {
    return "Select a valid laboratory.";
  }

  if (currentUser.role !== "admin") {
    if (form.serverId || form.networkDeviceId || form.rackId) {
      return "Faculty and Students cannot directly target private server room assets.";
    }
  }

  return "";
}

export function canTransitionStatus(fromStatus, toStatus) {
  if (fromStatus === toStatus) return false;
  const allowed = ALLOWED_STATUS_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

export function validateStatusTransition(
  ticket,
  toStatus,
  { resolutionDescription = "", rejectionReason = "" } = {},
) {
  if (!TICKET_STATUSES.includes(toStatus)) {
    return "Invalid ticket status.";
  }
  if (!canTransitionStatus(ticket.status, toStatus)) {
    return `Cannot change status directly from "${ticket.status}" to "${toStatus}".`;
  }
  if (toStatus === "Resolved" && !String(resolutionDescription || "").trim()) {
    return "Resolution description is required before marking a ticket as Resolved.";
  }
  if (toStatus === "Rejected" && !String(rejectionReason || "").trim()) {
    return "Rejection reason is required before marking a ticket as Rejected.";
  }
  return "";
}

/* ---------- Reports & CSV Export ---------- */

export function computeMaintenanceReport(tickets = [], { labs = [] } = {}) {
  const total = tickets.length;
  const resolved = tickets.filter(
    (t) => t.status === "Resolved" || t.status === "Closed",
  ).length;
  const rejected = tickets.filter((t) => t.status === "Rejected").length;
  const unresolved = tickets.filter((t) => isTicketUnresolved(t)).length;

  const byCategory = {};
  const byLab = {};
  const byPriority = {};
  const assetCounts = {};

  let resolvedDurationSumMs = 0;
  let resolvedDurationCount = 0;

  for (const t of tickets) {
    byCategory[t.category] = (byCategory[t.category] || 0) + 1;
    byPriority[t.priority] = (byPriority[t.priority] || 0) + 1;

    if (t.labId) {
      const lab = labs.find((l) => l.id === t.labId);
      const labLabel = lab?.name || t.labId;
      byLab[labLabel] = (byLab[labLabel] || 0) + 1;
    }

    const assetKey = t.computerId
      ? `PC: ${t.computerId}`
      : t.serverId
        ? `Server: ${t.serverId}`
        : t.networkDeviceId
          ? `Device: ${t.networkDeviceId}`
          : t.labId
            ? `Lab: ${labs.find((l) => l.id === t.labId)?.name || t.labId}`
            : t.roomRef
              ? `Facility: ${t.roomRef}`
              : "";
    if (assetKey) {
      assetCounts[assetKey] = (assetCounts[assetKey] || 0) + 1;
    }

    if (t.resolvedAt && t.createdAt) {
      const diff = new Date(t.resolvedAt).getTime() - new Date(t.createdAt).getTime();
      if (Number.isFinite(diff) && diff >= 0) {
        resolvedDurationSumMs += diff;
        resolvedDurationCount += 1;
      }
    }
  }

  const avgResolutionHours =
    resolvedDurationCount > 0
      ? Number((resolvedDurationSumMs / resolvedDurationCount / 3600000).toFixed(2))
      : null;

  const frequentAssets = Object.entries(assetCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([asset, count]) => ({ asset, count }));

  return {
    total,
    resolved,
    rejected,
    unresolved,
    byCategory: Object.entries(byCategory).sort((a, b) => b[1] - a[1]),
    byLab: Object.entries(byLab).sort((a, b) => b[1] - a[1]),
    byPriority: Object.entries(byPriority),
    avgResolutionHours,
    resolvedTimestampCount: resolvedDurationCount,
    frequentAssets,
  };
}

export function generateTicketsCsv(tickets = [], { labs = [] } = {}) {
  const headers = [
    "Ticket ID",
    "Title",
    "Category",
    "Status",
    "Priority",
    "Reported Severity",
    "Reporter",
    "Reporter Role",
    "Department",
    "Laboratory",
    "Computer ID",
    "Seat",
    "Server ID",
    "Network Device ID",
    "Rack ID",
    "Assigned To",
    "Created At",
    "Updated At",
    "Resolved At",
    "Resolution Description",
  ];
  const rows = tickets.map((t) => {
    const lab = labs.find((l) => l.id === t.labId);
    return [
      t.id,
      t.title,
      t.category,
      t.status,
      t.priority,
      t.severity,
      t.reportedByName,
      t.reporterRole,
      t.department || "",
      lab?.name || t.labId || "",
      t.computerId || "",
      t.computerSeat ?? "",
      t.serverId || "",
      t.networkDeviceId || "",
      t.rackId || "",
      t.assignedTo || "",
      t.createdAt,
      t.updatedAt,
      t.resolvedAt || "",
      t.resolutionDescription || "",
    ];
  });
  return [headers, ...rows]
    .map((r) => r.map(escapeCsvCell).join(","))
    .join("\r\n");
}

/* ---------- Pure Mutation & Notification Helpers ---------- */

let idSequence = 0;
function nextSuffix() {
  idSequence = (idSequence + 1) % 10000;
  return idSequence;
}

export function buildNotificationRecord({
  targetUserId = "",
  targetRole = "admin",
  ticketId = "",
  title = "",
  message = "",
  severity = "info",
}) {
  return {
    id: `NTF-${Date.now().toString(36)}-${nextSuffix()}`,
    targetUserId,
    targetRole,
    ticketId,
    title,
    message,
    severity,
    read: false,
    createdAt: new Date().toISOString(),
  };
}

export function getVisibleNotificationsForUser(notifications = [], currentUser) {
  if (!currentUser || currentUser.role === "visitor") return [];
  return notifications.filter((n) => {
    if (currentUser.role === "admin") {
      return n.targetRole === "admin" || n.targetUserId === currentUser.id;
    }
    return n.targetUserId && n.targetUserId === currentUser.id;
  });
}

export function buildNewTicketRecord(
  form,
  currentUser,
  { labs = [], infraState = null, allocations = [], existingTickets = [] } = {},
) {
  if (!currentUser || currentUser.role === "visitor") {
    return { ok: false, error: "Public visitors cannot create internal maintenance tickets." };
  }
  const err = validateNewTicketInput(form, currentUser, { labs });
  if (err) return { ok: false, error: err };

  const now = new Date().toISOString();
  const id = `MT-${Date.now().toString().slice(-5)}-${nextSuffix()}`;
  const lab = labs.find((l) => l.id === form.labId) || null;
  const pc =
    lab && form.computerId
      ? lab.workstations.find((w) => w.id === form.computerId) || null
      : null;

  const isAdmin = currentUser.role === "admin";
  const suggestedPriority = suggestTicketPriority({
    category: form.category,
    severity: form.severity || "Medium",
    serverId: isAdmin ? form.serverId : "",
    networkDeviceId: isAdmin ? form.networkDeviceId : "",
    labId: form.labId || "",
    infraState,
    labs,
    allocations,
  });

  const existingIds = new Set(existingTickets.map((t) => t.id));
  const finalId = existingIds.has(id) ? `${id}-X` : id;

  const ticket = {
    id: finalId,
    title: String(form.title || "").trim(),
    description: String(form.description || "").trim(),
    category: form.category,
    reportedByUserId: currentUser.id,
    reportedByName: currentUser.name,
    reporterRole: currentUser.role,
    department: form.department || lab?.department || currentUser.department || "",
    labId: form.labId || "",
    computerId: pc ? pc.id : "",
    computerSeat: pc ? pc.seat : null,
    serverId: isAdmin ? form.serverId || "" : "",
    networkDeviceId: isAdmin ? form.networkDeviceId || "" : "",
    rackId: isAdmin ? form.rackId || "" : "",
    roomRef: String(form.roomRef || "").trim(),
    allocationId: form.allocationId || "",
    severity: SEVERITY_LEVELS.includes(form.severity) ? form.severity : "Medium",
    priority:
      isAdmin && PRIORITY_LEVELS.includes(form.priority)
        ? form.priority
        : suggestedPriority,
    suggestedPriority,
    status: "Open",
    assignedTo: isAdmin ? String(form.assignedTo || "").trim() : "",
    resolutionDescription: "",
    rejectionReason: "",
    reopenRequested: false,
    reopenReason: "",
    linkedTicketIds: [],
    ownershipVerified: true,
    createdAt: now,
    updatedAt: now,
    resolvedAt: "",
    comments: [],
    internalNotes: [],
    statusHistory: [
      {
        id: `SH-${Date.now().toString(36)}-${nextSuffix()}`,
        fromStatus: "",
        toStatus: "Open",
        timestamp: now,
        changedByUserId: currentUser.id,
        changedByName: currentUser.name,
        note: `Reported by ${currentUser.name} (${currentUser.role})`,
      },
    ],
  };

  const notifications = [];
  if (currentUser.role !== "admin") {
    notifications.push(
      buildNotificationRecord({
        targetUserId: "",
        targetRole: "admin",
        ticketId: ticket.id,
        title:
          ticket.priority === "Critical"
            ? `Critical issue ${ticket.id}`
            : `New issue ${ticket.id}`,
        message: `${currentUser.name} reported "${ticket.title}" (${ticket.category}).`,
        severity: ticket.priority === "Critical" ? "critical" : "info",
      }),
    );
  } else if (ticket.priority === "Critical") {
    notifications.push(
      buildNotificationRecord({
        targetUserId: "",
        targetRole: "admin",
        ticketId: ticket.id,
        title: `Critical issue ${ticket.id}`,
        message: `Admin logged critical issue "${ticket.title}".`,
        severity: "critical",
      }),
    );
  }

  return { ok: true, ticket, notifications };
}

export function applyTicketTransition(
  ticket,
  toStatus,
  currentUser,
  { resolutionDescription = "", rejectionReason = "", note = "" } = {},
) {
  const isStaffAllowed =
    currentUser?.role === "staff" &&
    (toStatus === "Resolved"
      ? currentUser.permissions?.includes("tickets.resolve")
      : currentUser.permissions?.includes("tickets.update") ||
        currentUser.permissions?.includes("tickets.resolve"));
  if (!currentUser || (currentUser.role !== "admin" && !isStaffAllowed)) {
    return {
      ok: false,
      error: "Permission denied: Only Administrator or authorized Operations Staff can transition ticket statuses.",
    };
  }
  const err = validateStatusTransition(ticket, toStatus, {
    resolutionDescription,
    rejectionReason,
  });
  if (err) return { ok: false, error: err };

  const now = new Date().toISOString();
  const nextResolution =
    toStatus === "Resolved"
      ? String(resolutionDescription || "").trim()
      : toStatus === "Reopened"
        ? ticket.resolutionDescription
        : ticket.resolutionDescription || String(resolutionDescription || "").trim();
  const nextRejection =
    toStatus === "Rejected"
      ? String(rejectionReason || "").trim()
      : ticket.rejectionReason || "";

  const historyNote =
    note ||
    (toStatus === "Resolved"
      ? `Resolution: ${nextResolution}`
      : toStatus === "Rejected"
        ? `Reason: ${nextRejection}`
        : ticket.reopenRequested && toStatus === "Reopened"
          ? `Reopen request approved${ticket.reopenReason ? `: ${ticket.reopenReason}` : ""}`
          : "");

  const updated = {
    ...ticket,
    status: toStatus,
    resolutionDescription: nextResolution,
    rejectionReason: nextRejection,
    resolvedAt:
      toStatus === "Resolved"
        ? now
        : toStatus === "Reopened"
          ? ""
          : ticket.resolvedAt || "",
    reopenRequested:
      toStatus === "Reopened" || toStatus === "Closed" || toStatus === "Rejected"
        ? false
        : ticket.reopenRequested,
    updatedAt: now,
    statusHistory: [
      ...(ticket.statusHistory || []),
      {
        id: `SH-${Date.now().toString(36)}-${nextSuffix()}`,
        fromStatus: ticket.status,
        toStatus,
        timestamp: now,
        changedByUserId: currentUser.id,
        changedByName: currentUser.name,
        note: historyNote,
      },
    ],
  };

  const notifications = [];
  if (ticket.reportedByUserId && ticket.reporterRole !== "admin") {
    const labelMap = {
      Acknowledged: `Ticket ${ticket.id} acknowledged`,
      "In progress": `Maintenance started on ${ticket.id}`,
      "On hold": `Ticket ${ticket.id} placed on hold`,
      Resolved: `Ticket ${ticket.id} resolved`,
      Closed: `Ticket ${ticket.id} closed`,
      Rejected: `Ticket ${ticket.id} rejected`,
      Reopened: `Ticket ${ticket.id} reopened`,
    };
    notifications.push(
      buildNotificationRecord({
        targetUserId: ticket.reportedByUserId,
        targetRole: ticket.reporterRole,
        ticketId: ticket.id,
        title: labelMap[toStatus] || `Ticket ${ticket.id} updated`,
        message:
          toStatus === "Resolved"
            ? `${ticket.title} — ${nextResolution}`
            : `${ticket.title} is now ${toStatus}.`,
        severity: toStatus === "Resolved" ? "success" : "info",
      }),
    );
  }

  return { ok: true, ticket: updated, notifications };
}

export function applyTicketComment(ticket, text, currentUser, { isInternal = false } = {}) {
  const clean = String(text || "").trim();
  if (!clean) return { ok: false, error: "Comment text cannot be empty." };
  if (isInternal && currentUser.role !== "admin") {
    return { ok: false, error: "Only Administrator can add internal administrative notes." };
  }
  if (!isInternal && !canUserMutateOwnTicket(ticket, currentUser)) {
    return {
      ok: false,
      error: "Demonstration permission: You can only comment on tickets you reported.",
    };
  }
  const now = new Date().toISOString();
  const entry = {
    id: `CMT-${Date.now().toString(36)}-${nextSuffix()}`,
    authorId: currentUser.id,
    authorName: currentUser.name,
    authorRole: currentUser.role,
    text: clean,
    timestamp: now,
  };
  const updated = isInternal
    ? { ...ticket, updatedAt: now, internalNotes: [...(ticket.internalNotes || []), entry] }
    : { ...ticket, updatedAt: now, comments: [...(ticket.comments || []), entry] };

  const notifications = [];
  if (!isInternal && currentUser.role !== "admin") {
    notifications.push(
      buildNotificationRecord({
        targetUserId: "",
        targetRole: "admin",
        ticketId: ticket.id,
        title: `New comment on ${ticket.id}`,
        message: `${currentUser.name}: ${clean.slice(0, 80)}`,
        severity: "info",
      }),
    );
  } else if (!isInternal && currentUser.role === "admin" && ticket.reportedByUserId && ticket.reporterRole !== "admin") {
    notifications.push(
      buildNotificationRecord({
        targetUserId: ticket.reportedByUserId,
        targetRole: ticket.reporterRole,
        ticketId: ticket.id,
        title: `Admin reply on ${ticket.id}`,
        message: clean.slice(0, 80),
        severity: "info",
      }),
    );
  }

  return { ok: true, ticket: updated, notifications };
}

export function applyReopenRequest(ticket, reason, currentUser) {
  const clean = String(reason || "").trim();
  if (!clean) return { ok: false, error: "Please provide a reason to request reopening." };
  if (!canUserMutateOwnTicket(ticket, currentUser) || currentUser.role === "admin") {
    return {
      ok: false,
      error: "Demonstration permission: Only the ticket owner can request reopening.",
    };
  }
  if (!["Resolved", "Closed", "Rejected"].includes(ticket.status)) {
    return { ok: false, error: "Only Resolved, Closed, or Rejected tickets can request reopening." };
  }
  const now = new Date().toISOString();
  const updated = {
    ...ticket,
    reopenRequested: true,
    reopenReason: clean,
    updatedAt: now,
    comments: [
      ...(ticket.comments || []),
      {
        id: `CMT-${Date.now().toString(36)}-${nextSuffix()}`,
        authorId: currentUser.id,
        authorName: currentUser.name,
        authorRole: currentUser.role,
        text: `Reopen requested: ${clean}`,
        timestamp: now,
      },
    ],
  };
  const notifications = [
    buildNotificationRecord({
      targetUserId: "",
      targetRole: "admin",
      ticketId: ticket.id,
      title: `Reopen requested · ${ticket.id}`,
      message: `${currentUser.name}: ${clean.slice(0, 80)}`,
      severity: "warning",
    }),
  ];
  return { ok: true, ticket: updated, notifications };
}

export function applyTicketMetaUpdate(ticket, meta = {}) {
  const now = new Date().toISOString();
  return {
    ...ticket,
    priority: meta.priority || ticket.priority,
    assignedTo: meta.assignedTo ?? ticket.assignedTo,
    linkedTicketIds: Array.isArray(meta.linkedTicketIds)
      ? meta.linkedTicketIds
      : ticket.linkedTicketIds || [],
    updatedAt: now,
  };
}
