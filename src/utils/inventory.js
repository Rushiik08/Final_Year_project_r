import { labLocationMap } from "../data/labOperations.js";
import {
  parseIPv4,
  parseSubnetCIDR,
  validateGateway,
  validateMacAddress,
  validateWorkstationIP,
} from "./network.js";

export const PC_STATUSES = [
  "Available",
  "In use",
  "Needs check",
  "Under maintenance",
  "Offline",
  "Decommissioned",
];

export const BULK_PC_STATUSES = [
  "Available",
  "Needs check",
  "Under maintenance",
  "Offline",
];

export const LAB_STATUSES = ["Active", "Under maintenance", "Inactive"];

export function isLabBookable(lab) {
  return !lab?.status || lab.status === "Active";
}

export function normalizePcStatus(status) {
  const raw = String(status || "").trim().toLowerCase();
  const match = PC_STATUSES.find((item) => item.toLowerCase() === raw);
  return match || null;
}

function migrateWorkstation(pc) {
  return {
    id: pc.id,
    hostname: pc.hostname || "",
    ip: pc.ip || "",
    seat: Number(pc.seat) || 1,
    status: normalizePcStatus(pc.status) || "Available",
    mac: pc.mac ?? "",
    processor: pc.processor ?? "",
    ram: pc.ram ?? "",
    storage: pc.storage ?? "",
    os: pc.os ?? "",
    lastMaintenanceDate: pc.lastMaintenanceDate ?? "",
    remarks: pc.remarks ?? "",
  };
}

/**
 * Backward-compatible, idempotent migration for i2it-lab-inventory-v2.
 * Preserves all existing labs, workstation IDs, IPs, statuses, and user edits.
 */
export function migrateLabsData(rawLabs, fallbackLabs = []) {
  const source = Array.isArray(rawLabs) && rawLabs.length > 0 ? rawLabs : fallbackLabs;
  return source.map((lab) => {
    const loc = labLocationMap[lab.id];
    const workstations = Array.isArray(lab.workstations)
      ? lab.workstations.map(migrateWorkstation)
      : [];
    const activeCount = workstations.filter(
      (pc) => pc.status !== "Decommissioned",
    ).length;

    return {
      id: lab.id,
      name: lab.name || lab.id,
      department: lab.department || "",
      building: lab.building || "",
      floor: lab.floor || "",
      roomRef: lab.roomRef ?? loc?.twinRoomId ?? "",
      mapPlaceId: lab.mapPlaceId ?? loc?.mapPlaceId ?? "",
      capacity:
        Number.isFinite(Number(lab.capacity)) && Number(lab.capacity) > 0
          ? Number(lab.capacity)
          : Math.max(activeCount, 24),
      subnet: lab.subnet ?? "",
      gateway: lab.gateway ?? "",
      description: lab.description ?? "",
      status: LAB_STATUSES.includes(lab.status) ? lab.status : "Active",
      workstations,
    };
  });
}

export function getLabStats(lab) {
  const list = lab?.workstations || [];
  const active = list.filter((pc) => pc.status !== "Decommissioned");
  const counts = {
    totalRecords: list.length,
    registered: active.length,
    available: 0,
    inUse: 0,
    needsCheck: 0,
    underMaintenance: 0,
    offline: 0,
    decommissioned: list.length - active.length,
    maxCapacity: Number(lab?.capacity) || 0,
  };

  for (const pc of active) {
    if (pc.status === "Available") counts.available += 1;
    else if (pc.status === "In use") counts.inUse += 1;
    else if (pc.status === "Needs check") counts.needsCheck += 1;
    else if (pc.status === "Under maintenance") counts.underMaintenance += 1;
    else if (pc.status === "Offline") counts.offline += 1;
  }

  return counts;
}

export function getGlobalInventoryStats(labs = []) {
  return labs.reduce(
    (acc, lab) => {
      const s = getLabStats(lab);
      acc.totalLabs += 1;
      acc.activeLabs += isLabBookable(lab) ? 1 : 0;
      acc.registered += s.registered;
      acc.available += s.available;
      acc.inUse += s.inUse;
      acc.needsCheck += s.needsCheck;
      acc.underMaintenance += s.underMaintenance;
      acc.offline += s.offline;
      acc.decommissioned += s.decommissioned;
      acc.attentionNeeded += s.needsCheck + s.underMaintenance;
      return acc;
    },
    {
      totalLabs: 0,
      activeLabs: 0,
      registered: 0,
      available: 0,
      inUse: 0,
      needsCheck: 0,
      underMaintenance: 0,
      offline: 0,
      decommissioned: 0,
      attentionNeeded: 0,
    },
  );
}

export function generatePcId(lab) {
  const existingIds = new Set((lab?.workstations || []).map((pc) => pc.id));
  let counter = (lab?.workstations?.length || 0) + 1;
  let candidate = `${lab.id}-PC-${String(counter).padStart(2, "0")}`;
  while (existingIds.has(candidate)) {
    counter += 1;
    candidate = `${lab.id}-PC-${String(counter).padStart(2, "0")}`;
  }
  return candidate;
}

export function suggestNextPcDefaults(lab) {
  const activeSeats = new Set(
    (lab?.workstations || [])
      .filter((pc) => pc.status !== "Decommissioned")
      .map((pc) => Number(pc.seat)),
  );
  let nextSeat = 1;
  while (activeSeats.has(nextSeat)) {
    nextSeat += 1;
  }

  const hostnames = new Set(
    (lab?.workstations || []).map((pc) => String(pc.hostname).toLowerCase()),
  );
  let hostNum = nextSeat;
  let hostname = `I2IT-${lab.id}-PC${String(hostNum).padStart(2, "0")}`;
  while (hostnames.has(hostname.toLowerCase())) {
    hostNum += 1;
    hostname = `I2IT-${lab.id}-PC${String(hostNum).padStart(2, "0")}`;
  }

  return {
    id: generatePcId(lab),
    seat: nextSeat,
    hostname,
  };
}

export function validateWorkstationForm(
  form,
  {
    lab,
    allLabs = [],
    isEdit = false,
    editingPcId = null,
    infraDevices = [],
    networks = [],
  },
) {
  const hostname = String(form.hostname || "").trim();
  const seatNum = Number(form.seat);
  const status = String(form.status || "").trim();

  if (!hostname) return "Computer hostname is required.";
  if (!Number.isInteger(seatNum) || seatNum < 1) {
    return "Seat number must be a positive whole number.";
  }
  if (!PC_STATUSES.includes(status)) {
    return "Select a valid computer status.";
  }

  if (!isEdit) {
    if (!String(form.processor || "").trim()) return "Processor specification is required.";
    if (!String(form.ram || "").trim()) return "RAM specification is required.";
    if (!String(form.storage || "").trim()) return "Storage specification is required.";
    if (!String(form.os || "").trim()) return "Operating system is required.";
  }

  const duplicateHostname = allLabs
    .flatMap((entry) => entry.workstations.map((pc) => ({ labName: entry.name, pc })))
    .find(
      ({ pc }) =>
        pc.id !== editingPcId &&
        pc.hostname.trim().toLowerCase() === hostname.toLowerCase(),
    );
  if (duplicateHostname) {
    return `Duplicate hostname: "${hostname}" already exists in ${duplicateHostname.labName}.`;
  }

  if (status !== "Decommissioned") {
    const duplicateSeat = (lab?.workstations || []).find(
      (pc) =>
        pc.id !== editingPcId &&
        pc.status !== "Decommissioned" &&
        Number(pc.seat) === seatNum,
    );
    if (duplicateSeat) {
      return `Seat ${seatNum} in ${lab.name} is already assigned to ${duplicateSeat.hostname}.`;
    }

    const activeWithoutCurrent = (lab?.workstations || []).filter(
      (pc) => pc.id !== editingPcId && pc.status !== "Decommissioned",
    ).length;
    if (lab?.capacity && activeWithoutCurrent + 1 > Number(lab.capacity)) {
      return `Laboratory capacity (${lab.capacity} seats) reached for ${lab.name}. Increase lab capacity or decommission an existing PC.`;
    }
  }

  const ipErr = validateWorkstationIP(form.ip, {
    lab,
    allLabs,
    excludePcId: editingPcId,
    infraDevices,
    networks,
  });
  if (ipErr) return ipErr;

  const macErr = validateMacAddress(form.mac);
  if (macErr) return macErr;

  return "";
}

export function validateLabForm(form, { allLabs = [], isEdit = false, existingLab = null }) {
  const id = String(form.id || "").trim().toUpperCase();
  const name = String(form.name || "").trim();
  const department = String(form.department || "").trim();
  const building = String(form.building || "").trim();
  const floor = String(form.floor || "").trim();
  const capacity = Number(form.capacity);
  const subnet = String(form.subnet || "").trim();
  const gateway = String(form.gateway || "").trim();
  const status = String(form.status || "").trim();

  if (!id) return "Laboratory ID is required (e.g. CSE-L3).";
  if (!/^[A-Z0-9-]{2,20}$/.test(id)) {
    return "Laboratory ID must be 2–20 uppercase letters, digits, or hyphens.";
  }
  if (!isEdit && allLabs.some((item) => item.id.toUpperCase() === id)) {
    return `Laboratory ID "${id}" already exists.`;
  }
  if (!name) return "Laboratory name is required.";
  if (!department) return "Department is required.";
  if (!building) return "Building is required.";
  if (!floor) return "Floor is required.";
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) {
    return "Maximum seating capacity must be a whole number between 1 and 500.";
  }
  if (!LAB_STATUSES.includes(status)) return "Select a valid laboratory status.";

  if (isEdit && existingLab) {
    const activeCount = (existingLab.workstations || []).filter(
      (pc) => pc.status !== "Decommissioned",
    ).length;
    if (capacity < activeCount) {
      return `Capacity (${capacity}) cannot be less than currently active registered PCs (${activeCount}).`;
    }
  }

  if (subnet && !parseSubnetCIDR(subnet)) {
    return "Network subnet must be valid IPv4 CIDR notation (e.g. 10.12.8.0/24).";
  }

  const gwError = validateGateway(gateway, subnet);
  if (gwError) return gwError;

  // When editing a lab subnet or gateway, ensure existing active PCs don't violate the new network config
  if (isEdit && existingLab) {
    const candidateLab = { ...existingLab, subnet, gateway };
    const conflicts = [];
    for (const pc of existingLab.workstations || []) {
      if (pc.status === "Decommissioned" || !String(pc.ip || "").trim()) continue;
      const err = validateWorkstationIP(pc.ip, {
        lab: candidateLab,
        allLabs: allLabs.map((item) => (item.id === existingLab.id ? candidateLab : item)),
        excludePcId: pc.id,
      });
      if (err) {
        conflicts.push(`${pc.hostname} (${pc.ip})`);
      }
    }
    if (conflicts.length > 0) {
      const sample = conflicts.slice(0, 3).join(", ");
      const extra = conflicts.length > 3 ? ` and ${conflicts.length - 3} more` : "";
      return `Subnet/gateway change conflicts with ${conflicts.length} existing PC IP(s): ${sample}${extra}. Update those PC IPs first.`;
    }
  }

  return "";
}

/* ---------- CSV Import / Export Helpers ---------- */

export function escapeCsvCell(value) {
  let str = String(value ?? "");
  // Prevent spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateInventoryCsv(records) {
  const headers = [
    "Lab ID",
    "Laboratory",
    "Department",
    "Subnet",
    "PC ID",
    "Hostname",
    "Seat",
    "IP Address",
    "MAC Address",
    "Processor",
    "RAM",
    "Storage",
    "Operating System",
    "Status",
    "Last Maintenance Date",
    "Remarks",
  ];
  const rows = records.map(({ lab, pc }) => [
    lab.id,
    lab.name,
    lab.department,
    lab.subnet || "",
    pc.id,
    pc.hostname,
    pc.seat,
    pc.ip || "Unassigned",
    pc.mac || "",
    pc.processor || "",
    pc.ram || "",
    pc.storage || "",
    pc.os || "",
    pc.status,
    pc.lastMaintenanceDate || "",
    pc.remarks || "",
  ]);
  return [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n");
}

export function getSampleInventoryCsv(lab) {
  const prefix = lab?.id || "CSE-L1";
  const parsed = parseSubnetCIDR(lab?.subnet);
  const sampleIp1 = parsed ? `${parsed.networkStr.split(".").slice(0, 3).join(".")}.201` : "10.12.1.201";
  const sampleIp2 = parsed ? `${parsed.networkStr.split(".").slice(0, 3).join(".")}.202` : "";
  const headers = [
    "Hostname",
    "Seat number",
    "IP address",
    "MAC address",
    "Processor",
    "RAM",
    "Storage",
    "Operating system",
    "Status",
    "Remarks",
  ];
  const sampleRows = [
    [
      `I2IT-${prefix}-PC91`,
      "91",
      sampleIp1,
      "00:1B:44:11:3A:91",
      "Intel Core i7-13700",
      "16 GB DDR5",
      "512 GB NVMe",
      "Ubuntu 22.04 LTS",
      "Available",
      "New workstation batch",
    ],
    [
      `I2IT-${prefix}-PC92`,
      "92",
      sampleIp2,
      "",
      "Intel Core i5-12400",
      "16 GB DDR4",
      "512 GB SSD",
      "Windows 11 Pro",
      "Needs check",
      "Pending static IP assignment",
    ],
  ];
  return [headers, ...sampleRows]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n");
}

export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}

const headerMap = {
  hostname: "hostname",
  "computer hostname": "hostname",
  "seat number": "seat",
  seat: "seat",
  "ip address": "ip",
  ip: "ip",
  "mac address": "mac",
  mac: "mac",
  processor: "processor",
  cpu: "processor",
  ram: "ram",
  memory: "ram",
  storage: "storage",
  "operating system": "os",
  os: "os",
  status: "status",
  "computer status": "status",
  remarks: "remarks",
  notes: "remarks",
};

export function parseAndValidateInventoryCsv(
  csvText,
  { lab, allLabs, infraDevices = [], networks = [] },
) {
  const matrix = parseCsvRows(String(csvText || "").replace(/^\uFEFF/, ""));
  if (matrix.length < 2) {
    return {
      fatalError: "CSV must contain a header row and at least one workstation row.",
      validRows: [],
      invalidRows: [],
    };
  }

  const rawHeaders = matrix[0].map((h) => headerMap[h.toLowerCase()] || null);
  if (!rawHeaders.includes("hostname") || !rawHeaders.includes("seat")) {
    return {
      fatalError: "CSV headers must include at least 'Hostname' and 'Seat number'.",
      validRows: [],
      invalidRows: [],
    };
  }

  const validRows = [];
  const invalidRows = [];
  const seenHostnames = new Set(
    allLabs.flatMap((l) => l.workstations.map((pc) => pc.hostname.toLowerCase())),
  );
  const seenSeats = new Set(
    (lab?.workstations || [])
      .filter((pc) => pc.status !== "Decommissioned")
      .map((pc) => Number(pc.seat)),
  );
  const extraIps = [];
  let activeCapacityUsed = (lab?.workstations || []).filter(
    (pc) => pc.status !== "Decommissioned",
  ).length;

  for (let i = 1; i < matrix.length; i += 1) {
    const cols = matrix[i];
    const record = {
      hostname: "",
      seat: "",
      ip: "",
      mac: "",
      processor: "",
      ram: "",
      storage: "",
      os: "",
      status: "Available",
      remarks: "",
    };
    rawHeaders.forEach((key, idx) => {
      if (key && cols[idx] !== undefined) {
        record[key] = cols[idx];
      }
    });

    const rowErrors = [];
    const hostname = record.hostname.trim();
    const seatNum = Number(record.seat);
    const normalizedStatus = record.status
      ? normalizePcStatus(record.status)
      : "Available";

    if (!hostname) rowErrors.push("Missing hostname");
    else if (seenHostnames.has(hostname.toLowerCase())) {
      rowErrors.push(`Duplicate hostname "${hostname}"`);
    }

    if (!Number.isInteger(seatNum) || seatNum < 1) {
      rowErrors.push("Invalid seat number");
    } else if (normalizedStatus !== "Decommissioned" && seenSeats.has(seatNum)) {
      rowErrors.push(`Duplicate seat ${seatNum} in ${lab.name}`);
    }

    if (!normalizedStatus) {
      rowErrors.push(`Invalid status "${record.status}"`);
    }

    const ipErr = validateWorkstationIP(record.ip, {
      lab,
      allLabs,
      extraReservedIps: extraIps,
      infraDevices,
      networks,
    });
    if (ipErr) rowErrors.push(ipErr);

    const macErr = validateMacAddress(record.mac);
    if (macErr) rowErrors.push(macErr);

    if (
      normalizedStatus &&
      normalizedStatus !== "Decommissioned" &&
      lab?.capacity &&
      activeCapacityUsed + 1 > Number(lab.capacity)
    ) {
      rowErrors.push(`Exceeds lab capacity (${lab.capacity})`);
    }

    if (rowErrors.length > 0) {
      invalidRows.push({
        rowNumber: i + 1,
        hostname: hostname || "(blank)",
        seat: record.seat || "—",
        ip: record.ip || "Unassigned",
        reason: rowErrors.join("; "),
      });
    } else {
      const cleanIp =
        !record.ip || record.ip.toLowerCase() === "unassigned"
          ? ""
          : record.ip.trim();
      seenHostnames.add(hostname.toLowerCase());
      if (normalizedStatus !== "Decommissioned") {
        seenSeats.add(seatNum);
        activeCapacityUsed += 1;
      }
      if (cleanIp) {
        extraIps.push({ ip: cleanIp, label: `CSV row ${i + 1} (${hostname})` });
      }
      validRows.push({
        rowNumber: i + 1,
        hostname,
        seat: seatNum,
        ip: cleanIp,
        mac: record.mac.trim(),
        processor: record.processor.trim(),
        ram: record.ram.trim(),
        storage: record.storage.trim(),
        os: record.os.trim(),
        status: normalizedStatus,
        remarks: record.remarks.trim(),
      });
    }
  }

  return { fatalError: "", validRows, invalidRows };
}

export function createHistoryRecord(entry, actor = "Administrator") {
  return {
    id: `HIST-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5)}`,
    timestamp: new Date().toISOString(),
    actor,
    ...entry,
  };
}

export function sortWorkstations(list, sortBy) {
  const copy = [...list];
  copy.sort((a, b) => {
    if (sortBy === "seat") return Number(a.seat) - Number(b.seat);
    if (sortBy === "hostname") return a.hostname.localeCompare(b.hostname);
    if (sortBy === "status") return a.status.localeCompare(b.status);
    if (sortBy === "ip") {
      const aInt = parseIPv4(a.ip);
      const bInt = parseIPv4(b.ip);
      if (aInt === null && bInt === null) return a.seat - b.seat;
      if (aInt === null) return 1;
      if (bInt === null) return -1;
      return aInt - bInt;
    }
    return 0;
  });
  return copy;
}
