import {
  CONNECTION_STATUSES,
  CONNECTION_TYPES,
  INFRA_STATUSES,
  NETWORK_DEVICE_TYPES,
  RACK_STATUSES,
  SERVER_TYPES,
} from "../data/serverRoomData.js";
import { getActiveAllocationsForLab } from "./allocations.js";
import { getLocalDateString } from "./date.js";
import { escapeCsvCell, parseCsvRows } from "./inventory.js";
import {
  parseSubnetCIDR,
  validateGateway,
  validateInfraIp,
  validateMacAddress,
} from "./network.js";

function norm(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function normalizeInfraStatus(status) {
  const target = norm(status);
  return INFRA_STATUSES.find((item) => item.toLowerCase() === target) || null;
}

export function migrateServerRoomCollection(saved, fallback) {
  return Array.isArray(saved) ? saved : fallback;
}

export function generateInfraId(prefix, existingItems = []) {
  const existingIds = new Set(existingItems.map((item) => item.id));
  let idx = existingItems.length + 1;
  let candidate = `${prefix}-${String(idx).padStart(2, "0")}`;
  while (existingIds.has(candidate)) {
    idx += 1;
    candidate = `${prefix}-${String(idx).padStart(2, "0")}`;
  }
  return candidate;
}

/* ---------- Rack Occupancy & Validation ---------- */

export function getRackOccupancy(rack, servers = [], networkDevices = []) {
  const totalUnits = Number(rack?.totalUnits) || 42;
  const slotMap = new Map();
  const assignedItems = [];

  const collect = (item, kind) => {
    if (item.status === "Decommissioned") return;
    if (item.rackId !== rack?.id) return;
    const start = Number(item.rackStartUnit);
    const height = Math.max(1, Number(item.rackHeight) || 1);
    if (!Number.isInteger(start) || start < 1) return;
    assignedItems.push({ ...item, kind, start, height });
    for (let u = start; u < start + height && u <= totalUnits; u += 1) {
      slotMap.set(u, { ...item, kind, start, height });
    }
  };

  servers.forEach((srv) => collect(srv, "server"));
  networkDevices.forEach((dev) => collect(dev, "device"));

  assignedItems.sort((a, b) => b.start - a.start);
  const usedUnits = slotMap.size;
  return {
    totalUnits,
    usedUnits,
    freeUnits: Math.max(0, totalUnits - usedUnits),
    slotMap,
    assignedItems,
  };
}

export function validateRackAssignment(
  rackId,
  startUnitRaw,
  heightRaw,
  { racks = [], servers = [], networkDevices = [], excludeId = null },
) {
  const trimmedRack = String(rackId || "").trim();
  if (!trimmedRack) return "";

  const rack = racks.find((r) => r.id === trimmedRack);
  if (!rack) return "Select a valid server rack.";
  if (rack.status === "Inactive") {
    return `Rack "${rack.name}" is Inactive and cannot accept new device placements.`;
  }

  const start = Number(startUnitRaw);
  const height = Number(heightRaw || 1);
  if (!Number.isInteger(start) || start < 1) {
    return "Starting rack unit (U) must be a positive whole number.";
  }
  if (!Number.isInteger(height) || height < 1 || height > 20) {
    return "Device height (U) must be a whole number between 1 and 20.";
  }
  const end = start + height - 1;
  if (end > Number(rack.totalUnits)) {
    return `Rack capacity exceeded: U${start}–U${end} exceeds ${rack.name}'s ${rack.totalUnits}U height.`;
  }

  const checkOverlap = (item, labelPrefix) => {
    if (item.id === excludeId || item.status === "Decommissioned") return "";
    if (item.rackId !== rack.id) return "";
    const otherStart = Number(item.rackStartUnit);
    const otherHeight = Math.max(1, Number(item.rackHeight) || 1);
    if (!Number.isInteger(otherStart)) return "";
    const otherEnd = otherStart + otherHeight - 1;
    if (start <= otherEnd && end >= otherStart) {
      return `Rack unit conflict in ${rack.name}: U${start}–U${end} overlaps ${labelPrefix} ${item.name} (U${otherStart}–U${otherEnd}).`;
    }
    return "";
  };

  for (const srv of servers) {
    const err = checkOverlap(srv, "server");
    if (err) return err;
  }
  for (const dev of networkDevices) {
    const err = checkOverlap(dev, "device");
    if (err) return err;
  }

  return "";
}

/* ---------- Entity Form Validations ---------- */

export function validateRackForm(form, { racks = [], servers = [], networkDevices = [], isEdit = false, existingRack = null }) {
  const id = String(form.id || "").trim().toUpperCase();
  const name = String(form.name || "").trim();
  const location = String(form.location || "").trim();
  const totalUnits = Number(form.totalUnits);
  const status = String(form.status || "").trim();

  if (!id || !/^[A-Z0-9-]{2,20}$/.test(id)) {
    return "Rack ID must be 2–20 uppercase letters, digits, or hyphens (e.g. RACK-C).";
  }
  if (!isEdit && racks.some((r) => r.id.toUpperCase() === id)) {
    return `Rack ID "${id}" already exists.`;
  }
  if (!name) return "Rack name is required.";
  if (!location) return "Server room location is required.";
  if (!Number.isInteger(totalUnits) || totalUnits < 4 || totalUnits > 60) {
    return "Total rack units must be a whole number between 4 and 60.";
  }
  if (!RACK_STATUSES.includes(status)) return "Select a valid rack status.";

  if (isEdit && existingRack) {
    const { assignedItems } = getRackOccupancy(existingRack, servers, networkDevices);
    const highestOccupied = assignedItems.reduce(
      (max, item) => Math.max(max, item.start + item.height - 1),
      0,
    );
    if (totalUnits < highestOccupied) {
      return `Cannot shrink rack to ${totalUnits}U: active device occupies up to U${highestOccupied}.`;
    }
    if (status === "Inactive" && assignedItems.length > 0) {
      return `Cannot deactivate ${existingRack.name} while ${assignedItems.length} active device(s) are assigned to it. Move or decommission them first.`;
    }
  }

  return "";
}

export function validateNetworkForm(form, { networks = [], isEdit = false }) {
  const id = String(form.id || "").trim().toUpperCase();
  const name = String(form.name || "").trim();
  const subnet = String(form.subnet || "").trim();
  const gateway = String(form.gateway || "").trim();
  const vlanId = String(form.vlanId || "").trim();

  if (!id || !/^[A-Z0-9-]{2,24}$/.test(id)) {
    return "Network ID must be 2–24 uppercase letters, digits, or hyphens (e.g. NET-LAB-8).";
  }
  if (!isEdit && networks.some((n) => n.id.toUpperCase() === id)) {
    return `Network ID "${id}" already exists.`;
  }
  if (!name) return "Network name is required.";
  if (!subnet || !parseSubnetCIDR(subnet)) {
    return "Valid CIDR subnet is required (e.g. 10.12.10.0/24).";
  }
  const gwErr = validateGateway(gateway, subnet);
  if (gwErr) return gwErr;
  if (vlanId) {
    const vlanNum = Number(vlanId);
    if (!Number.isInteger(vlanNum) || vlanNum < 1 || vlanNum > 4094) {
      return "VLAN ID must be an integer between 1 and 4094.";
    }
  }
  return "";
}

export function validateServerForm(
  form,
  {
    isEdit = false,
    editingId = null,
    servers = [],
    networkDevices = [],
    racks = [],
    networks = [],
    labs = [],
    labConnections = [],
  },
) {
  const id = String(form.id || "").trim().toUpperCase();
  const name = String(form.name || "").trim();
  const hostname = String(form.hostname || "").trim();
  const type = String(form.type || "").trim();
  const status = String(form.status || "").trim();

  if (!id) return "Server ID is required.";
  if (!isEdit && servers.some((s) => s.id.toUpperCase() === id)) {
    return `Server ID "${id}" already exists.`;
  }
  if (!name) return "Server name is required.";
  if (!hostname) return "Hostname is required.";
  if (!SERVER_TYPES.includes(type)) return "Select a valid server type.";
  if (!INFRA_STATUSES.includes(status)) return "Select a valid device status.";

  const dupHost = servers.find(
    (s) => s.id !== editingId && norm(s.hostname) === norm(hostname),
  );
  if (dupHost) {
    return `Duplicate server hostname: "${hostname}" is already assigned to ${dupHost.name}.`;
  }

  const macErr = validateMacAddress(form.mac);
  if (macErr) return macErr;

  if (status !== "Decommissioned") {
    const ipErr = validateInfraIp(form.ip, {
      networkId: form.networkId,
      networks,
      servers,
      networkDevices,
      labs,
      labConnections,
      excludeEntityId: editingId,
    });
    if (ipErr) return ipErr;

    const rackErr = validateRackAssignment(
      form.rackId,
      form.rackStartUnit,
      form.rackHeight,
      { racks, servers, networkDevices, excludeId: editingId },
    );
    if (rackErr) return rackErr;
  }

  return "";
}

export function validateNetworkDeviceForm(
  form,
  {
    isEdit = false,
    editingId = null,
    servers = [],
    networkDevices = [],
    racks = [],
    networks = [],
    labs = [],
    labConnections = [],
  },
) {
  const id = String(form.id || "").trim().toUpperCase();
  const name = String(form.name || "").trim();
  const type = String(form.type || "").trim();
  const status = String(form.status || "").trim();
  const ports = form.totalPorts === "" || form.totalPorts === null ? null : Number(form.totalPorts);

  if (!id) return "Device ID is required.";
  if (!isEdit && networkDevices.some((d) => d.id.toUpperCase() === id)) {
    return `Device ID "${id}" already exists.`;
  }
  if (!name) return "Device name is required.";
  if (!NETWORK_DEVICE_TYPES.includes(type)) return "Select a valid network device type.";
  if (!INFRA_STATUSES.includes(status)) return "Select a valid device status.";
  if (ports !== null && (!Number.isInteger(ports) || ports < 1 || ports > 512)) {
    return "Total ports must be a whole number between 1 and 512 (or leave blank).";
  }

  const dupName = networkDevices.find(
    (d) => d.id !== editingId && norm(d.name) === norm(name),
  );
  if (dupName) {
    return `Duplicate device name: "${name}" (${dupName.id}) already exists.`;
  }

  const macErr = validateMacAddress(form.mac);
  if (macErr) return macErr;

  if (status !== "Decommissioned") {
    const ipErr = validateInfraIp(form.ip, {
      networkId: form.networkId,
      networks,
      servers,
      networkDevices,
      labs,
      labConnections,
      excludeEntityId: editingId,
    });
    if (ipErr) return ipErr;

    const rackErr = validateRackAssignment(
      form.rackId,
      form.rackStartUnit,
      form.rackHeight,
      { racks, servers, networkDevices, excludeId: editingId },
    );
    if (rackErr) return rackErr;
  }

  return "";
}

export function validateLabConnectionForm(
  form,
  {
    editingId = null,
    labs = [],
    networkDevices = [],
    networks = [],
    labConnections = [],
    infraConnections = [],
  },
) {
  if (!form.labId || !labs.some((l) => l.id === form.labId)) {
    return "Select a valid laboratory.";
  }
  const sw = networkDevices.find((d) => d.id === form.switchId);
  if (!sw || sw.status === "Decommissioned") {
    return "Select an active registered switch or network device.";
  }
  if (!form.networkId || !networks.some((n) => n.id === form.networkId)) {
    return "Select a configured network.";
  }
  if (!CONNECTION_TYPES.includes(form.connectionType)) {
    return "Select a valid connection type.";
  }
  if (!CONNECTION_STATUSES.includes(form.status)) {
    return "Select a valid connection status.";
  }

  const port = norm(form.switchPort);
  if (port && form.status !== "Disabled") {
    const labPortConflict = labConnections.find(
      (c) =>
        c.id !== editingId &&
        c.status !== "Disabled" &&
        c.switchId === form.switchId &&
        norm(c.switchPort) === port,
    );
    if (labPortConflict) {
      const otherLab = labs.find((l) => l.id === labPortConflict.labId);
      return `Port conflict on ${sw.name}: "${form.switchPort}" is already assigned to ${otherLab?.name || labPortConflict.labId}.`;
    }

    const infraPortConflict = infraConnections.find(
      (ic) =>
        ic.status !== "Disabled" &&
        ((ic.sourceId === form.switchId && norm(ic.sourcePort) === port) ||
          (ic.targetId === form.switchId && norm(ic.targetPort) === port)),
    );
    if (infraPortConflict) {
      return `Port conflict on ${sw.name}: "${form.switchPort}" is already used by infrastructure connection ${infraPortConflict.id}.`;
    }
  }

  return "";
}

export function validateInfraConnectionForm(
  form,
  { editingId = null, servers = [], networkDevices = [], infraConnections = [], labConnections = [] },
) {
  const allNodes = [...servers, ...networkDevices].filter(
    (n) => n.status !== "Decommissioned",
  );
  if (!form.sourceId || !form.targetId) {
    return "Select both a source device and a target device.";
  }
  if (form.sourceId === form.targetId) {
    return "Source and target devices must be different.";
  }
  const source = allNodes.find((n) => n.id === form.sourceId);
  const target = allNodes.find((n) => n.id === form.targetId);
  if (!source || !target) {
    return "Both connected devices must exist and must not be decommissioned.";
  }
  if (!CONNECTION_TYPES.includes(form.connectionType)) {
    return "Select a valid connection type.";
  }
  if (!CONNECTION_STATUSES.includes(form.status)) {
    return "Select a valid connection status.";
  }

  const checkPort = (deviceId, portRaw, deviceName) => {
    const port = norm(portRaw);
    if (!port || form.status === "Disabled") return "";
    const clashInfra = infraConnections.find(
      (ic) =>
        ic.id !== editingId &&
        ic.status !== "Disabled" &&
        ((ic.sourceId === deviceId && norm(ic.sourcePort) === port) ||
          (ic.targetId === deviceId && norm(ic.targetPort) === port)),
    );
    if (clashInfra) {
      return `Port conflict on ${deviceName}: "${portRaw}" is already assigned on link ${clashInfra.id}.`;
    }
    const clashLab = labConnections.find(
      (lc) =>
        lc.status !== "Disabled" &&
        lc.switchId === deviceId &&
        norm(lc.switchPort) === port,
    );
    if (clashLab) {
      return `Port conflict on ${deviceName}: "${portRaw}" is already assigned to laboratory ${clashLab.labId}.`;
    }
    return "";
  };

  return (
    checkPort(form.sourceId, form.sourcePort, source.name) ||
    checkPort(form.targetId, form.targetPort, target.name)
  );
}

/* ---------- Infrastructure Impact Analysis ---------- */

/**
 * Derives potentially affected infrastructure, laboratories, registered PCs,
 * and upcoming scheduled sessions from manually configured topology links.
 * Does NOT alter PC statuses or claim confirmed outage detection.
 */
export function analyzeDeviceImpact(
  deviceId,
  {
    servers = [],
    networkDevices = [],
    infraConnections = [],
    labConnections = [],
    labs = [],
    allocations = [],
  },
) {
  const allNodes = [...servers, ...networkDevices];
  const nodeMap = new Map(allNodes.map((n) => [n.id, n]));
  const visited = new Set([deviceId]);
  const queue = [deviceId];
  const affectedDevices = [];

  while (queue.length > 0) {
    const currentId = queue.shift();
    for (const link of infraConnections) {
      if (link.status === "Disabled") continue;
      // Downstream traversal along directed source -> target links
      if (link.sourceId === currentId && !visited.has(link.targetId)) {
        const targetNode = nodeMap.get(link.targetId);
        if (targetNode && targetNode.status !== "Decommissioned") {
          visited.add(link.targetId);
          queue.push(link.targetId);
          affectedDevices.push(targetNode);
        }
      }
    }
  }

  const affectedLabLinks = labConnections.filter(
    (lc) => lc.status !== "Disabled" && visited.has(lc.switchId),
  );
  const affectedLabIds = Array.from(new Set(affectedLabLinks.map((lc) => lc.labId)));
  const affectedLabs = labs.filter((lab) => affectedLabIds.includes(lab.id));
  const affectedPcCount = affectedLabs.reduce(
    (sum, lab) =>
      sum +
      (lab.workstations || []).filter((pc) => pc.status !== "Decommissioned").length,
    0,
  );

  const today = getLocalDateString();
  const upcomingSessions = affectedLabIds.flatMap((labId) =>
    getActiveAllocationsForLab(labId, allocations, today),
  );

  return {
    affectedDevices,
    affectedLabs,
    affectedPcCount,
    upcomingSessions,
  };
}

export function getAllInfraImpactAlerts(state) {
  const { servers = [], networkDevices = [] } = state;
  const impactedNodes = [...networkDevices, ...servers].filter(
    (item) => item.status === "Offline" || item.status === "Under maintenance",
  );
  return impactedNodes.map((node) => ({
    device: node,
    ...analyzeDeviceImpact(node.id, state),
  }));
}

/* ---------- CSV Import / Export for Servers & Network Devices ---------- */

export function generateServersCsv(servers, { racks = [], networks = [] }) {
  const headers = [
    "Server ID",
    "Server Name",
    "Hostname",
    "IP Address",
    "MAC Address",
    "Server Type",
    "Manufacturer",
    "Model",
    "Processor",
    "RAM",
    "Storage",
    "Operating System",
    "Purpose",
    "Rack",
    "Rack Unit",
    "Height (U)",
    "Network",
    "Status",
    "Install Date",
    "Last Maintenance",
    "Remarks",
  ];
  const rows = servers.map((srv) => {
    const rack = racks.find((r) => r.id === srv.rackId);
    const net = networks.find((n) => n.id === srv.networkId);
    return [
      srv.id,
      srv.name,
      srv.hostname,
      srv.ip || "Unassigned",
      srv.mac || "",
      srv.type,
      srv.manufacturer || "",
      srv.model || "",
      srv.processor || "",
      srv.ram || "",
      srv.storage || "",
      srv.os || "",
      srv.purpose || "",
      rack ? rack.id : "",
      srv.rackStartUnit || "",
      srv.rackHeight || "",
      net ? net.id : "",
      srv.status,
      srv.installDate || "",
      srv.lastMaintenanceDate || "",
      srv.remarks || "",
    ];
  });
  return [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n");
}

export function generateNetworkDevicesCsv(devices, { racks = [], networks = [] }) {
  const headers = [
    "Device ID",
    "Device Name",
    "Device Type",
    "Manufacturer",
    "Model",
    "Management IP",
    "MAC Address",
    "Total Ports",
    "Rack",
    "Rack Unit",
    "Height (U)",
    "Network",
    "VLAN Ref",
    "Status",
    "Install Date",
    "Last Maintenance",
    "Remarks",
  ];
  const rows = devices.map((dev) => {
    const rack = racks.find((r) => r.id === dev.rackId);
    const net = networks.find((n) => n.id === dev.networkId);
    return [
      dev.id,
      dev.name,
      dev.type,
      dev.manufacturer || "",
      dev.model || "",
      dev.ip || "Unassigned",
      dev.mac || "",
      dev.totalPorts ?? "",
      rack ? rack.id : "",
      dev.rackStartUnit || "",
      dev.rackHeight || "",
      net ? net.id : "",
      dev.vlanRef || "",
      dev.status,
      dev.installDate || "",
      dev.lastMaintenanceDate || "",
      dev.remarks || "",
    ];
  });
  return [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n");
}

export function getSampleServersCsv() {
  return [
    [
      "Server Name",
      "Hostname",
      "IP Address",
      "MAC Address",
      "Server Type",
      "Manufacturer",
      "Model",
      "Processor",
      "RAM",
      "Storage",
      "Operating System",
      "Purpose",
      "Rack ID",
      "Rack Unit",
      "Height (U)",
      "Network ID",
      "Status",
      "Remarks",
    ],
    [
      "Exam Portal Web Server",
      "I2IT-WEB-SRV05",
      "10.12.0.51",
      "00:1A:2B:3C:4D:51",
      "Web server",
      "Dell",
      "PowerEdge R650",
      "Intel Xeon Silver 4310",
      "32 GB ECC",
      "1 TB NVMe",
      "Ubuntu 22.04 LTS",
      "Internal web portal host",
      "RACK-A",
      "25",
      "1",
      "NET-CORE",
      "Operational",
      "Sample CSV server row",
    ],
  ]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n");
}

export function getSampleNetworkDevicesCsv() {
  return [
    [
      "Device Name",
      "Device Type",
      "Manufacturer",
      "Model",
      "Management IP",
      "MAC Address",
      "Total Ports",
      "Rack ID",
      "Rack Unit",
      "Height (U)",
      "Network ID",
      "VLAN Ref",
      "Status",
      "Remarks",
    ],
    [
      "Floor 3 Project Access Switch",
      "Access switch",
      "Aruba",
      "CX 6200F 24G",
      "10.12.0.52",
      "00:1A:1E:30:40:52",
      "24",
      "RACK-B",
      "18",
      "1",
      "NET-CORE",
      "VLAN 108",
      "Operational",
      "Sample CSV network switch row",
    ],
  ]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n");
}

const serverCsvHeaders = {
  "server name": "name",
  name: "name",
  hostname: "hostname",
  "ip address": "ip",
  ip: "ip",
  "mac address": "mac",
  mac: "mac",
  "server type": "type",
  type: "type",
  manufacturer: "manufacturer",
  model: "model",
  processor: "processor",
  ram: "ram",
  storage: "storage",
  "operating system": "os",
  os: "os",
  purpose: "purpose",
  "rack id": "rackId",
  rack: "rackId",
  "rack unit": "rackStartUnit",
  "height (u)": "rackHeight",
  "network id": "networkId",
  network: "networkId",
  status: "status",
  remarks: "remarks",
};

const deviceCsvHeaders = {
  "device name": "name",
  name: "name",
  "device type": "type",
  type: "type",
  manufacturer: "manufacturer",
  model: "model",
  "management ip": "ip",
  "ip address": "ip",
  ip: "ip",
  "mac address": "mac",
  mac: "mac",
  "total ports": "totalPorts",
  ports: "totalPorts",
  "rack id": "rackId",
  rack: "rackId",
  "rack unit": "rackStartUnit",
  "height (u)": "rackHeight",
  "network id": "networkId",
  network: "networkId",
  "vlan ref": "vlanRef",
  vlan: "vlanRef",
  status: "status",
  remarks: "remarks",
};

export function parseAndValidateServerCsv(
  csvText,
  { servers = [], networkDevices = [], racks = [], networks = [], labs = [], labConnections = [] },
) {
  const matrix = parseCsvRows(String(csvText || "").replace(/^\uFEFF/, ""));
  if (matrix.length < 2) {
    return { fatalError: "CSV must include a header row and at least one server row.", validRows: [], invalidRows: [] };
  }
  const colsMap = matrix[0].map((h) => serverCsvHeaders[h.toLowerCase()] || null);
  if (!colsMap.includes("name") || !colsMap.includes("hostname")) {
    return { fatalError: "CSV headers must include 'Server Name' and 'Hostname'.", validRows: [], invalidRows: [] };
  }

  const validRows = [];
  const invalidRows = [];
  let simulatedServers = [...servers];

  for (let i = 1; i < matrix.length; i += 1) {
    const row = matrix[i];
    const rec = {
      id: generateInfraId("SRV", simulatedServers),
      name: "",
      hostname: "",
      ip: "",
      mac: "",
      type: "Other",
      manufacturer: "",
      model: "",
      processor: "",
      ram: "",
      storage: "",
      os: "",
      purpose: "",
      rackId: "",
      rackStartUnit: "",
      rackHeight: "1",
      networkId: "",
      status: "Operational",
      installDate: "",
      lastMaintenanceDate: "",
      remarks: "",
    };
    colsMap.forEach((key, idx) => {
      if (key && row[idx] !== undefined) rec[key] = row[idx];
    });

    const normalizedType = SERVER_TYPES.find((t) => norm(t) === norm(rec.type)) || (rec.type ? "" : "Other");
    const normalizedStatus = normalizeInfraStatus(rec.status || "Operational");

    const candidate = {
      ...rec,
      type: normalizedType || rec.type,
      status: normalizedStatus || rec.status,
      rackStartUnit: rec.rackStartUnit ? Number(rec.rackStartUnit) : null,
      rackHeight: rec.rackHeight ? Number(rec.rackHeight) : 1,
      ip: !rec.ip || norm(rec.ip) === "unassigned" ? "" : rec.ip.trim(),
    };

    const err = validateServerForm(candidate, {
      isEdit: false,
      servers: simulatedServers,
      networkDevices,
      racks,
      networks,
      labs,
      labConnections,
    });

    if (err) {
      invalidRows.push({ rowNumber: i + 1, label: rec.hostname || rec.name || "(blank)", reason: err });
    } else {
      simulatedServers = [...simulatedServers, candidate];
      validRows.push({ rowNumber: i + 1, ...candidate });
    }
  }

  return { fatalError: "", validRows, invalidRows };
}

export function parseAndValidateNetworkDeviceCsv(
  csvText,
  { servers = [], networkDevices = [], racks = [], networks = [], labs = [], labConnections = [] },
) {
  const matrix = parseCsvRows(String(csvText || "").replace(/^\uFEFF/, ""));
  if (matrix.length < 2) {
    return { fatalError: "CSV must include a header row and at least one device row.", validRows: [], invalidRows: [] };
  }
  const colsMap = matrix[0].map((h) => deviceCsvHeaders[h.toLowerCase()] || null);
  if (!colsMap.includes("name") || !colsMap.includes("type")) {
    return { fatalError: "CSV headers must include 'Device Name' and 'Device Type'.", validRows: [], invalidRows: [] };
  }

  const validRows = [];
  const invalidRows = [];
  let simulatedDevices = [...networkDevices];

  for (let i = 1; i < matrix.length; i += 1) {
    const row = matrix[i];
    const rec = {
      id: generateInfraId("DEV", simulatedDevices),
      name: "",
      type: "Other",
      manufacturer: "",
      model: "",
      ip: "",
      mac: "",
      totalPorts: "",
      rackId: "",
      rackStartUnit: "",
      rackHeight: "1",
      networkId: "",
      vlanRef: "",
      status: "Operational",
      installDate: "",
      lastMaintenanceDate: "",
      remarks: "",
    };
    colsMap.forEach((key, idx) => {
      if (key && row[idx] !== undefined) rec[key] = row[idx];
    });

    const normalizedType =
      NETWORK_DEVICE_TYPES.find((t) => norm(t) === norm(rec.type)) || (rec.type ? "" : "Other");
    const normalizedStatus = normalizeInfraStatus(rec.status || "Operational");

    const candidate = {
      ...rec,
      type: normalizedType || rec.type,
      status: normalizedStatus || rec.status,
      totalPorts: rec.totalPorts === "" ? null : Number(rec.totalPorts),
      rackStartUnit: rec.rackStartUnit ? Number(rec.rackStartUnit) : null,
      rackHeight: rec.rackHeight ? Number(rec.rackHeight) : 1,
      ip: !rec.ip || norm(rec.ip) === "unassigned" ? "" : rec.ip.trim(),
    };

    const err = validateNetworkDeviceForm(candidate, {
      isEdit: false,
      servers,
      networkDevices: simulatedDevices,
      racks,
      networks,
      labs,
      labConnections,
    });

    if (err) {
      invalidRows.push({ rowNumber: i + 1, label: rec.name || "(blank)", reason: err });
    } else {
      simulatedDevices = [...simulatedDevices, candidate];
      validRows.push({ rowNumber: i + 1, ...candidate });
    }
  }

  return { fatalError: "", validRows, invalidRows };
}
