import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  MapPin,
  X,
} from "lucide-react";
import { campusPlaces } from "../data/campusMap.js";
import { getAllRooms } from "../data/campusTwinData.js";
import {
  CONNECTION_STATUSES,
  CONNECTION_TYPES,
  INFRA_STATUSES,
  NETWORK_DEVICE_TYPES,
  RACK_STATUSES,
  SERVER_TYPES,
} from "../data/serverRoomData.js";
import {
  analyzeDeviceImpact,
  generateInfraId,
  getSampleNetworkDevicesCsv,
  getSampleServersCsv,
  parseAndValidateNetworkDeviceCsv,
  parseAndValidateServerCsv,
  validateInfraConnectionForm,
  validateLabConnectionForm,
  validateNetworkDeviceForm,
  validateNetworkForm,
  validateRackForm,
  validateServerForm,
} from "../utils/serverRoom.js";

function downloadText(filename, content) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function ServerFormModal({
  server,
  servers,
  networkDevices,
  racks,
  networks,
  labs,
  labConnections,
  onClose,
  onSave,
}) {
  const isEdit = Boolean(server);
  const [form, setForm] = useState(() => ({
    id: server?.id || generateInfraId("SRV", servers),
    name: server?.name || "",
    hostname: server?.hostname || "",
    ip: server?.ip || "",
    mac: server?.mac || "",
    type: server?.type || SERVER_TYPES[0],
    manufacturer: server?.manufacturer || "",
    model: server?.model || "",
    processor: server?.processor || "",
    ram: server?.ram || "",
    storage: server?.storage || "",
    os: server?.os || "",
    purpose: server?.purpose || "",
    rackId: server?.rackId || "",
    rackStartUnit: server?.rackStartUnit ?? "",
    rackHeight: server?.rackHeight ?? 1,
    networkId: server?.networkId || networks[0]?.id || "",
    status: server?.status || "Operational",
    installDate: server?.installDate || "",
    lastMaintenanceDate: server?.lastMaintenanceDate || "",
    remarks: server?.remarks || "",
  }));
  const [error, setError] = useState("");

  const setField = (k, v) => {
    setError("");
    setForm((prev) => ({ ...prev, [k]: v }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const candidate = {
      ...form,
      id: form.id.trim().toUpperCase(),
      name: form.name.trim(),
      hostname: form.hostname.trim(),
      ip:
        !form.ip.trim() || form.ip.trim().toLowerCase() === "unassigned"
          ? ""
          : form.ip.trim(),
      mac: form.mac.trim(),
      rackStartUnit: form.rackId && form.rackStartUnit !== "" ? Number(form.rackStartUnit) : null,
      rackHeight: form.rackId ? Number(form.rackHeight || 1) : 1,
    };

    const err = validateServerForm(candidate, {
      isEdit,
      editingId: server?.id || null,
      servers,
      networkDevices,
      racks,
      networks,
      labs,
      labConnections,
    });
    if (err) {
      setError(err);
      return;
    }
    const res = await onSave(candidate, isEdit);
    if (res && !res.ok) setError(res.error || "Failed to save server.");
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog inventory-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="srv-modal-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Server inventory</span>
            <h2 id="srv-modal-title">{isEdit ? `Edit ${server.name}` : "Add new server"}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="inventory-form-grid">
          <label>
            Unique Server ID
            <input value={form.id} readOnly disabled />
          </label>
          <label>
            Server name *
            <input
              required
              value={form.name}
              onChange={(e) => setField("name", e.target.value)}
              placeholder="e.g. Campus Portal Server"
            />
          </label>
          <label>
            Hostname *
            <input
              required
              value={form.hostname}
              onChange={(e) => setField("hostname", e.target.value)}
              placeholder="e.g. I2IT-APP-SRV05"
            />
          </label>
          <label>
            Server type *
            <select value={form.type} onChange={(e) => setField("type", e.target.value)}>
              {SERVER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Network assignment
            <select value={form.networkId} onChange={(e) => setField("networkId", e.target.value)}>
              <option value="">Unassigned / Isolated</option>
              {networks.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} ({n.subnet})
                </option>
              ))}
            </select>
          </label>
          <label>
            IP address
            <input
              value={form.ip}
              onChange={(e) => setField("ip", e.target.value)}
              placeholder="IPv4 address or leave blank"
            />
          </label>
          <label>
            MAC address (optional)
            <input
              value={form.mac}
              onChange={(e) => setField("mac", e.target.value)}
              placeholder="00:1A:2B:3C:4D:55"
            />
          </label>
          <label>
            Device status *
            <select value={form.status} onChange={(e) => setField("status", e.target.value)}>
              {INFRA_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            Manufacturer
            <input
              value={form.manufacturer}
              onChange={(e) => setField("manufacturer", e.target.value)}
              placeholder="e.g. Dell, HPE, Lenovo"
            />
          </label>
          <label>
            Model
            <input
              value={form.model}
              onChange={(e) => setField("model", e.target.value)}
              placeholder="e.g. PowerEdge R750"
            />
          </label>
          <label>
            Processor
            <input
              value={form.processor}
              onChange={(e) => setField("processor", e.target.value)}
              placeholder="e.g. Intel Xeon Silver"
            />
          </label>
          <label>
            RAM
            <input
              value={form.ram}
              onChange={(e) => setField("ram", e.target.value)}
              placeholder="e.g. 64 GB ECC"
            />
          </label>
          <label>
            Storage
            <input
              value={form.storage}
              onChange={(e) => setField("storage", e.target.value)}
              placeholder="e.g. 2 TB NVMe RAID-10"
            />
          </label>
          <label>
            Operating system
            <input
              value={form.os}
              onChange={(e) => setField("os", e.target.value)}
              placeholder="e.g. Ubuntu Server 22.04"
            />
          </label>
          <label>
            Rack assignment
            <select value={form.rackId} onChange={(e) => setField("rackId", e.target.value)}>
              <option value="">Not rack-mounted</option>
              {racks.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.totalUnits}U · {r.status})
                </option>
              ))}
            </select>
          </label>
          <label>
            Rack start unit (U) & height
            <div className="rack-unit-pair">
              <input
                type="number"
                min="1"
                disabled={!form.rackId}
                value={form.rackStartUnit}
                onChange={(e) => setField("rackStartUnit", e.target.value)}
                placeholder="Start U"
              />
              <input
                type="number"
                min="1"
                max="20"
                disabled={!form.rackId}
                value={form.rackHeight}
                onChange={(e) => setField("rackHeight", e.target.value)}
                placeholder="Height U"
              />
            </div>
          </label>
          <label>
            Installation date
            <input
              type="date"
              value={form.installDate}
              onChange={(e) => setField("installDate", e.target.value)}
            />
          </label>
          <label>
            Last maintenance date
            <input
              type="date"
              value={form.lastMaintenanceDate}
              onChange={(e) => setField("lastMaintenanceDate", e.target.value)}
            />
          </label>
          <label className="inventory-full-span">
            Server purpose
            <input
              value={form.purpose}
              onChange={(e) => setField("purpose", e.target.value)}
              placeholder="Role in campus infrastructure (no credentials or passwords)"
            />
          </label>
          <label className="inventory-full-span">
            Remarks
            <input
              value={form.remarks}
              onChange={(e) => setField("remarks", e.target.value)}
              placeholder="Optional maintenance or hardware notes"
            />
          </label>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <p className="form-data-note">
          Manual infrastructure record only. Never store passwords, SSH keys, or SNMP secrets here.
        </p>

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            {isEdit ? "Save Server" : "Add Server"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function NetworkDeviceFormModal({
  device,
  servers,
  networkDevices,
  racks,
  networks,
  labs,
  labConnections,
  onClose,
  onSave,
}) {
  const isEdit = Boolean(device);
  const [form, setForm] = useState(() => ({
    id: device?.id || generateInfraId("DEV", networkDevices),
    name: device?.name || "",
    type: device?.type || NETWORK_DEVICE_TYPES[2],
    manufacturer: device?.manufacturer || "",
    model: device?.model || "",
    ip: device?.ip || "",
    mac: device?.mac || "",
    totalPorts: device?.totalPorts ?? "",
    rackId: device?.rackId || "",
    rackStartUnit: device?.rackStartUnit ?? "",
    rackHeight: device?.rackHeight ?? 1,
    networkId: device?.networkId || networks[0]?.id || "",
    vlanRef: device?.vlanRef || "",
    status: device?.status || "Operational",
    installDate: device?.installDate || "",
    lastMaintenanceDate: device?.lastMaintenanceDate || "",
    remarks: device?.remarks || "",
  }));
  const [error, setError] = useState("");

  const setField = (k, v) => {
    setError("");
    setForm((prev) => ({ ...prev, [k]: v }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const candidate = {
      ...form,
      id: form.id.trim().toUpperCase(),
      name: form.name.trim(),
      ip:
        !form.ip.trim() || form.ip.trim().toLowerCase() === "unassigned"
          ? ""
          : form.ip.trim(),
      mac: form.mac.trim(),
      totalPorts: form.totalPorts === "" ? null : Number(form.totalPorts),
      rackStartUnit: form.rackId && form.rackStartUnit !== "" ? Number(form.rackStartUnit) : null,
      rackHeight: form.rackId ? Number(form.rackHeight || 1) : 1,
    };

    const err = validateNetworkDeviceForm(candidate, {
      isEdit,
      editingId: device?.id || null,
      servers,
      networkDevices,
      racks,
      networks,
      labs,
      labConnections,
    });
    if (err) {
      setError(err);
      return;
    }
    const res = await onSave(candidate, isEdit);
    if (res && !res.ok) setError(res.error || "Failed to save network device.");
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog inventory-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="netdev-modal-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Network hardware register</span>
            <h2 id="netdev-modal-title">
              {isEdit ? `Edit ${device.name}` : "Add network device"}
            </h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="inventory-form-grid">
          <label>
            Unique Device ID
            <input value={form.id} readOnly disabled />
          </label>
          <label>
            Device name *
            <input
              required
              value={form.name}
              onChange={(e) => setField("name", e.target.value)}
              placeholder="e.g. Floor 3 Access Switch"
            />
          </label>
          <label>
            Device type *
            <select value={form.type} onChange={(e) => setField("type", e.target.value)}>
              {NETWORK_DEVICE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Device status *
            <select value={form.status} onChange={(e) => setField("status", e.target.value)}>
              {INFRA_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            Manufacturer
            <input
              value={form.manufacturer}
              onChange={(e) => setField("manufacturer", e.target.value)}
              placeholder="e.g. Cisco, Aruba, Fortinet"
            />
          </label>
          <label>
            Model
            <input
              value={form.model}
              onChange={(e) => setField("model", e.target.value)}
              placeholder="e.g. Catalyst 9300-48P"
            />
          </label>
          <label>
            Management network
            <select value={form.networkId} onChange={(e) => setField("networkId", e.target.value)}>
              <option value="">Unassigned / Isolated</option>
              {networks.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} ({n.subnet})
                </option>
              ))}
            </select>
          </label>
          <label>
            Management IP address
            <input
              value={form.ip}
              onChange={(e) => setField("ip", e.target.value)}
              placeholder="IPv4 management IP or leave blank"
            />
          </label>
          <label>
            MAC address (optional)
            <input
              value={form.mac}
              onChange={(e) => setField("mac", e.target.value)}
              placeholder="00:1E:49:20:30:08"
            />
          </label>
          <label>
            Total ports (where applicable)
            <input
              type="number"
              min="1"
              max="512"
              value={form.totalPorts}
              onChange={(e) => setField("totalPorts", e.target.value)}
              placeholder="e.g. 24 or 48"
            />
          </label>
          <label>
            Subnet / VLAN references
            <input
              value={form.vlanRef}
              onChange={(e) => setField("vlanRef", e.target.value)}
              placeholder="e.g. VLAN 101–103"
            />
          </label>
          <label>
            Rack assignment
            <select value={form.rackId} onChange={(e) => setField("rackId", e.target.value)}>
              <option value="">Not rack-mounted</option>
              {racks.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.totalUnits}U · {r.status})
                </option>
              ))}
            </select>
          </label>
          <label>
            Rack start unit (U) & height
            <div className="rack-unit-pair">
              <input
                type="number"
                min="1"
                disabled={!form.rackId}
                value={form.rackStartUnit}
                onChange={(e) => setField("rackStartUnit", e.target.value)}
                placeholder="Start U"
              />
              <input
                type="number"
                min="1"
                max="20"
                disabled={!form.rackId}
                value={form.rackHeight}
                onChange={(e) => setField("rackHeight", e.target.value)}
                placeholder="Height U"
              />
            </div>
          </label>
          <label>
            Installation date
            <input
              type="date"
              value={form.installDate}
              onChange={(e) => setField("installDate", e.target.value)}
            />
          </label>
          <label>
            Last maintenance date
            <input
              type="date"
              value={form.lastMaintenanceDate}
              onChange={(e) => setField("lastMaintenanceDate", e.target.value)}
            />
          </label>
          <label className="inventory-full-span">
            Remarks
            <input
              value={form.remarks}
              onChange={(e) => setField("remarks", e.target.value)}
              placeholder="Notes (no SSH, SNMP, or admin credentials)"
            />
          </label>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <p className="form-data-note">
          Manual registry record — no automatic network discovery or live SNMP/ICMP polling.
        </p>

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            {isEdit ? "Save Device" : "Add Device"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function RackFormModal({ rack, racks, servers, networkDevices, onClose, onSave }) {
  const isEdit = Boolean(rack);
  const [form, setForm] = useState(() => ({
    id: rack?.id || generateInfraId("RACK", racks),
    name: rack?.name || "",
    location: rack?.location || "Central Server Room",
    totalUnits: rack?.totalUnits ?? 42,
    description: rack?.description || "",
    status: rack?.status || "Active",
  }));
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    const candidate = {
      ...form,
      id: form.id.trim().toUpperCase(),
      name: form.name.trim(),
      location: form.location.trim(),
      totalUnits: Number(form.totalUnits),
      description: form.description.trim(),
    };
    const err = validateRackForm(candidate, {
      racks,
      servers,
      networkDevices,
      isEdit,
      existingRack: rack,
    });
    if (err) {
      setError(err);
      return;
    }
    const res = await onSave(candidate, isEdit);
    if (res && !res.ok) setError(res.error || "Failed to save rack.");
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rack-modal-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Server rack register</span>
            <h2 id="rack-modal-title">{isEdit ? `Edit ${rack.name}` : "Add server rack"}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <label>
          Unique Rack ID *
          <input
            required
            readOnly={isEdit}
            disabled={isEdit}
            value={form.id}
            onChange={(e) => setForm((p) => ({ ...p, id: e.target.value.toUpperCase() }))}
          />
        </label>
        <label>
          Rack name *
          <input
            required
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="e.g. Rack C — Research Core"
          />
        </label>
        <label>
          Server room location *
          <input
            required
            value={form.location}
            onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
          />
        </label>
        <label>
          Total rack units (U) *
          <input
            required
            type="number"
            min="4"
            max="60"
            value={form.totalUnits}
            onChange={(e) => setForm((p) => ({ ...p, totalUnits: e.target.value }))}
          />
        </label>
        <label>
          Status *
          <select
            value={form.status}
            onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
          >
            {RACK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Description
          <input
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            placeholder="Optional rack notes"
          />
        </label>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            {isEdit ? "Save Rack" : "Add Rack"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function NetworkFormModal({ network, networks, onClose, onSave }) {
  const isEdit = Boolean(network);
  const [form, setForm] = useState(() => ({
    id: network?.id || generateInfraId("NET", networks),
    name: network?.name || "",
    subnet: network?.subnet || "",
    gateway: network?.gateway || "",
    vlanId: network?.vlanId || "",
    description: network?.description || "",
  }));
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    const candidate = {
      ...form,
      id: form.id.trim().toUpperCase(),
      name: form.name.trim(),
      subnet: form.subnet.trim(),
      gateway: form.gateway.trim(),
      vlanId: String(form.vlanId || "").trim(),
      description: form.description.trim(),
    };
    const err = validateNetworkForm(candidate, { networks, isEdit });
    if (err) {
      setError(err);
      return;
    }
    const res = await onSave(candidate, isEdit);
    if (res && !res.ok) setError(res.error || "Failed to save network.");
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="net-modal-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Logical network definition</span>
            <h2 id="net-modal-title">
              {isEdit ? `Edit ${network.name}` : "Add network / VLAN"}
            </h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <label>
          Network ID *
          <input
            required
            readOnly={isEdit}
            disabled={isEdit}
            value={form.id}
            onChange={(e) => setForm((p) => ({ ...p, id: e.target.value.toUpperCase() }))}
          />
        </label>
        <label>
          Network name *
          <input
            required
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="e.g. Isolated IoT VLAN"
          />
        </label>
        <label>
          Subnet (CIDR) *
          <input
            required
            value={form.subnet}
            onChange={(e) => setForm((p) => ({ ...p, subnet: e.target.value }))}
            placeholder="e.g. 10.12.20.0/24"
          />
        </label>
        <label>
          Default gateway
          <input
            value={form.gateway}
            onChange={(e) => setForm((p) => ({ ...p, gateway: e.target.value }))}
            placeholder="e.g. 10.12.20.1"
          />
        </label>
        <label>
          VLAN ID (optional, 1–4094)
          <input
            type="number"
            min="1"
            max="4094"
            value={form.vlanId}
            onChange={(e) => setForm((p) => ({ ...p, vlanId: e.target.value }))}
          />
        </label>
        <label>
          Description
          <input
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          />
        </label>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <p className="form-data-note">
          Separate network IDs allow isolated networks with overlapping subnets without false IP collisions. Existing lab subnets are not modified silently.
        </p>

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            {isEdit ? "Save Network" : "Add Network"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function LabConnectionModal({
  connection,
  initialLabId,
  labs,
  networkDevices,
  networks,
  labConnections,
  infraConnections,
  onClose,
  onSave,
}) {
  const isEdit = Boolean(connection);
  const switches = networkDevices.filter(
    (d) => d.status !== "Decommissioned",
  );
  const [form, setForm] = useState(() => ({
    id: connection?.id || generateInfraId("LC", labConnections),
    labId: connection?.labId || initialLabId || labs[0]?.id || "",
    switchId: connection?.switchId || switches[0]?.id || "",
    networkId: connection?.networkId || networks[0]?.id || "",
    vlanRef: connection?.vlanRef || "",
    switchPort: connection?.switchPort || "",
    connectionType: connection?.connectionType || CONNECTION_TYPES[1],
    status: connection?.status || CONNECTION_STATUSES[0],
    remarks: connection?.remarks || "",
  }));
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    const candidate = {
      ...form,
      vlanRef: form.vlanRef.trim(),
      switchPort: form.switchPort.trim(),
      remarks: form.remarks.trim(),
    };
    const err = validateLabConnectionForm(candidate, {
      editingId: connection?.id || null,
      labs,
      networkDevices,
      networks,
      labConnections,
      infraConnections,
    });
    if (err) {
      setError(err);
      return;
    }
    const res = await onSave(candidate, isEdit);
    if (res && !res.ok) setError(res.error || "Failed to save laboratory connection.");
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog inventory-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lab-conn-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Laboratory uplink</span>
            <h2 id="lab-conn-title">
              {isEdit ? "Edit laboratory connection" : "Connect laboratory to switch"}
            </h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="inventory-form-grid">
          <label>
            Laboratory *
            <select
              value={form.labId}
              onChange={(e) => setForm((p) => ({ ...p, labId: e.target.value }))}
            >
              {labs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.department} · {l.subnet || "No subnet"})
                </option>
              ))}
            </select>
          </label>
          <label>
            Assigned switch / network device *
            <select
              value={form.switchId}
              onChange={(e) => setForm((p) => ({ ...p, switchId: e.target.value }))}
            >
              {switches.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.id} · {d.status})
                </option>
              ))}
            </select>
          </label>
          <label>
            Network / VLAN definition *
            <select
              value={form.networkId}
              onChange={(e) => setForm((p) => ({ ...p, networkId: e.target.value }))}
            >
              {networks.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} ({n.subnet})
                </option>
              ))}
            </select>
          </label>
          <label>
            VLAN reference (optional)
            <input
              value={form.vlanRef}
              onChange={(e) => setForm((p) => ({ ...p, vlanRef: e.target.value }))}
              placeholder="e.g. VLAN 107"
            />
          </label>
          <label>
            Switch port assignment
            <input
              value={form.switchPort}
              onChange={(e) => setForm((p) => ({ ...p, switchPort: e.target.value }))}
              placeholder="e.g. Gi0/2 or Port 48"
            />
          </label>
          <label>
            Connection type *
            <select
              value={form.connectionType}
              onChange={(e) => setForm((p) => ({ ...p, connectionType: e.target.value }))}
            >
              {CONNECTION_TYPES.map((ct) => (
                <option key={ct} value={ct}>
                  {ct}
                </option>
              ))}
            </select>
          </label>
          <label>
            Connection status *
            <select
              value={form.status}
              onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
            >
              {CONNECTION_STATUSES.map((cs) => (
                <option key={cs} value={cs}>
                  {cs}
                </option>
              ))}
            </select>
          </label>
          <label className="inventory-full-span">
            Remarks
            <input
              value={form.remarks}
              onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
              placeholder="Patch panel or uplink notes (does not invent individual PC ports)"
            />
          </label>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            {isEdit ? "Save Connection" : "Connect Laboratory"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function InfraConnectionModal({
  connection,
  servers,
  networkDevices,
  infraConnections,
  labConnections,
  onClose,
  onSave,
}) {
  const isEdit = Boolean(connection);
  const activeNodes = useMemo(
    () =>
      [
        ...networkDevices.map((d) => ({ ...d, group: "Network Device" })),
        ...servers.map((s) => ({ ...s, group: "Server" })),
      ].filter((item) => item.status !== "Decommissioned"),
    [networkDevices, servers],
  );
  const [form, setForm] = useState(() => ({
    id: connection?.id || generateInfraId("IC", infraConnections),
    sourceId: connection?.sourceId || activeNodes[0]?.id || "",
    targetId: connection?.targetId || activeNodes[1]?.id || "",
    sourcePort: connection?.sourcePort || "",
    targetPort: connection?.targetPort || "",
    connectionType: connection?.connectionType || CONNECTION_TYPES[0],
    status: connection?.status || CONNECTION_STATUSES[0],
    remarks: connection?.remarks || "",
  }));
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    const candidate = {
      ...form,
      sourcePort: form.sourcePort.trim(),
      targetPort: form.targetPort.trim(),
      remarks: form.remarks.trim(),
    };
    const err = validateInfraConnectionForm(candidate, {
      editingId: connection?.id || null,
      servers,
      networkDevices,
      infraConnections,
      labConnections,
    });
    if (err) {
      setError(err);
      return;
    }
    const res = await onSave(candidate, isEdit);
    if (res && !res.ok) setError(res.error || "Failed to save infrastructure connection.");
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog inventory-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="infra-conn-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Logical topology link</span>
            <h2 id="infra-conn-title">
              {isEdit ? `Edit link ${connection.id}` : "Add infrastructure connection"}
            </h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="inventory-form-grid">
          <label>
            Upstream / source device *
            <select
              value={form.sourceId}
              onChange={(e) => setForm((p) => ({ ...p, sourceId: e.target.value }))}
            >
              {activeNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  [{n.group}] {n.name} ({n.id})
                </option>
              ))}
            </select>
          </label>
          <label>
            Downstream / target device *
            <select
              value={form.targetId}
              onChange={(e) => setForm((p) => ({ ...p, targetId: e.target.value }))}
            >
              {activeNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  [{n.group}] {n.name} ({n.id})
                </option>
              ))}
            </select>
          </label>
          <label>
            Source port
            <input
              value={form.sourcePort}
              onChange={(e) => setForm((p) => ({ ...p, sourcePort: e.target.value }))}
              placeholder="e.g. Te1/0/4"
            />
          </label>
          <label>
            Target port
            <input
              value={form.targetPort}
              onChange={(e) => setForm((p) => ({ ...p, targetPort: e.target.value }))}
              placeholder="e.g. Gi0/24 or NIC 1"
            />
          </label>
          <label>
            Connection type *
            <select
              value={form.connectionType}
              onChange={(e) => setForm((p) => ({ ...p, connectionType: e.target.value }))}
            >
              {CONNECTION_TYPES.map((ct) => (
                <option key={ct} value={ct}>
                  {ct}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status *
            <select
              value={form.status}
              onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
            >
              {CONNECTION_STATUSES.map((cs) => (
                <option key={cs} value={cs}>
                  {cs}
                </option>
              ))}
            </select>
          </label>
          <label className="inventory-full-span">
            Remarks
            <input
              value={form.remarks}
              onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
              placeholder="Link purpose or cable label"
            />
          </label>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            {isEdit ? "Save Link" : "Create Connection"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function InfraStatusModal({
  entity,
  initialStatus,
  infraState,
  labs,
  allocations,
  onClose,
  onConfirm,
}) {
  const [status, setStatus] = useState(initialStatus || entity.status);
  const [reason, setReason] = useState("");
  const [remarks, setRemarks] = useState("");

  const showImpact = status === "Offline" || status === "Under maintenance";
  const impact = useMemo(
    () =>
      showImpact
        ? analyzeDeviceImpact(entity.id, { ...infraState, labs, allocations })
        : null,
    [showImpact, entity.id, infraState, labs, allocations],
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    await onConfirm({
      status,
      reason: reason.trim(),
      remarks: remarks.trim(),
    });
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog inventory-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="infra-status-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Manual device status</span>
            <h2 id="infra-status-title">Update {entity.name}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <label>
          New status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {INFRA_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Reason / issue description
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Scheduled firmware maintenance, PSU replacement"
          />
        </label>
        <label>
          Remarks
          <input
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Optional notes saved to local activity history"
          />
        </label>

        {impact && (
          <div className="lab-deactivation-warning">
            <div className="warning-head">
              <AlertTriangle size={16} />
              <strong>
                Potential Infrastructure Impact Warning (Derived from topology — not live outage detection)
              </strong>
            </div>
            <p>
              Connected labs potentially affected: <strong>{impact.affectedLabs.length}</strong> · Registered PCs in those labs:{" "}
              <strong>{impact.affectedPcCount}</strong> · Upcoming practical sessions:{" "}
              <strong>{impact.upcomingSessions.length}</strong> · Downstream devices:{" "}
              <strong>{impact.affectedDevices.length}</strong>
            </p>
            {impact.affectedLabs.length > 0 && (
              <span>
                Labs: {impact.affectedLabs.map((l) => l.name).join(", ")}. Existing PC statuses and timetables will NOT be altered automatically.
              </span>
            )}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            Confirm Status Update
          </button>
        </div>
      </form>
    </div>
  );
}

export function ServerRoomCsvImportModal({
  kind, // 'servers' | 'devices'
  infraState,
  labs,
  onClose,
  onConfirmImport,
}) {
  const [csvText, setCsvText] = useState("");
  const [preview, setPreview] = useState(null);

  const runValidation = (text) => {
    const parser =
      kind === "servers" ? parseAndValidateServerCsv : parseAndValidateNetworkDeviceCsv;
    setPreview(parser(text, { ...infraState, labs }));
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      setCsvText(text);
      runValidation(text);
    };
    reader.readAsText(file);
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog inventory-wide-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sr-import-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Administrator CSV import</span>
            <h2 id="sr-import-title">
              Import {kind === "servers" ? "Servers" : "Network Devices"} CSV
            </h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="csv-toolbar">
          <input type="file" accept=".csv,text/csv" onChange={handleFile} />
          <button
            type="button"
            className="outline-button"
            onClick={() =>
              downloadText(
                kind === "servers"
                  ? "i2it-sample-servers.csv"
                  : "i2it-sample-network-devices.csv",
                kind === "servers" ? getSampleServersCsv() : getSampleNetworkDevicesCsv(),
              )
            }
          >
            <Download size={14} />
            Download sample CSV
          </button>
        </div>

        <label>
          Or paste CSV content
          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setPreview(null);
            }}
            placeholder={
              kind === "servers"
                ? "Server Name,Hostname,IP Address,Server Type,Rack ID,Rack Unit,Height (U),Network ID,Status"
                : "Device Name,Device Type,Management IP,Rack ID,Rack Unit,Height (U),Network ID,Status"
            }
          />
        </label>

        <div className="csv-preview-actions">
          <button
            type="button"
            className="outline-button"
            disabled={!csvText.trim()}
            onClick={() => runValidation(csvText)}
          >
            Validate & Preview CSV
          </button>
        </div>

        {preview && (
          <div className="csv-preview-box">
            {preview.fatalError ? (
              <p className="form-error">{preview.fatalError}</p>
            ) : (
              <>
                <div className="csv-counts">
                  <span className="csv-valid-pill">{preview.validRows.length} valid</span>
                  <span className="csv-invalid-pill">{preview.invalidRows.length} rejected</span>
                </div>
                {preview.validRows.length > 0 && (
                  <div className="csv-list">
                    <strong>Ready to import</strong>
                    <ul>
                      {preview.validRows.slice(0, 5).map((r) => (
                        <li key={r.rowNumber}>
                          Row {r.rowNumber}: {r.name} ({r.ip || "Unassigned"}) · {r.status}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {preview.invalidRows.length > 0 && (
                  <div className="csv-list invalid">
                    <strong>Rejected rows</strong>
                    <ul>
                      {preview.invalidRows.map((r) => (
                        <li key={r.rowNumber}>
                          Row {r.rowNumber} ({r.label}): {r.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={!preview || Boolean(preview.fatalError) || preview.validRows.length === 0}
            onClick={() => onConfirmImport(preview.validRows)}
          >
            Confirm Import ({preview?.validRows?.length || 0})
          </button>
        </div>
      </div>
    </div>
  );
}

export function ServerRoomLocationModal({ location, onClose, onSave }) {
  const twinRooms = useMemo(() => getAllRooms(), []);
  const [twinRoomId, setTwinRoomId] = useState(location?.twinRoomId || "");
  const [mapPlaceId, setMapPlaceId] = useState(location?.mapPlaceId || "");
  const [note, setNote] = useState(location?.note || "");

  const handleSubmit = async (e) => {
    e.preventDefault();
    await onSave({
      twinRoomId,
      mapPlaceId,
      note: note.trim(),
    });
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sr-loc-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Campus Twin integration</span>
            <h2 id="sr-loc-title">Server room spatial reference</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <p>
          No dedicated server room geometry exists in the current 3D Campus Twin dataset. Associate an existing verified room or campus map location, or leave unconfigured.
        </p>

        <label>
          Existing Campus Twin 3D room (optional)
          <select value={twinRoomId} onChange={(e) => setTwinRoomId(e.target.value)}>
            <option value="">Not configured in 3D Twin</option>
            {twinRooms.map((rm) => (
              <option key={rm.id} value={rm.id}>
                {rm.name} ({rm.floorName})
              </option>
            ))}
          </select>
        </label>
        <label>
          Campus Map location fallback (optional)
          <select value={mapPlaceId} onChange={(e) => setMapPlaceId(e.target.value)}>
            <option value="">Not configured on Campus Map</option>
            {campusPlaces.map((place) => (
              <option key={place.id} value={place.id}>
                {place.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Location verification note
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Verified room location pending campus survey"
          />
        </label>

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            <MapPin size={14} />
            Save Location Reference
          </button>
        </div>
      </form>
    </div>
  );
}
