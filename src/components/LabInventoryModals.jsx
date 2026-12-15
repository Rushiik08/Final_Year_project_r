import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  History,
  Pencil,
  Plus,
  Server,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { campusPlaces } from "../data/campusMap.js";
import { getAllRooms } from "../data/campusTwinData.js";
import { getActiveAllocationsForLab } from "../utils/allocations.js";
import { getLocalDateString } from "../utils/date.js";
import {
  LAB_STATUSES,
  PC_STATUSES,
  generateInventoryCsv,
  getSampleInventoryCsv,
  parseAndValidateInventoryCsv,
  suggestNextPcDefaults,
  validateLabForm,
  validateWorkstationForm,
} from "../utils/inventory.js";

function triggerCsvDownload(filename, content) {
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

export function ManageInventoryModal({
  lab,
  allLabs,
  filteredCount,
  selectedCount,
  onClose,
  onAddPc,
  onEditLab,
  onOpenBulk,
  onOpenImport,
  onOpenExport,
  onOpenHistory,
}) {
  if (!lab) return null;
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog inventory-manage-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-inventory-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Inventory workspace · {lab.id}</span>
            <h2 id="manage-inventory-title">Manage {lab.name}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>
        <p className="manage-lab-meta">
          {lab.department} · {lab.building} ({lab.floor}) · Subnet{" "}
          <code>{lab.subnet || "Not configured"}</code> · Capacity {lab.capacity} seats
        </p>
        <div className="manage-action-grid">
          <button
            type="button"
            className="manage-action-card"
            onClick={() => {
              onClose();
              onAddPc();
            }}
          >
            <Plus size={18} />
            <span>
              <strong>Add new computer</strong>
              <small>Register workstation with IP & hardware specs</small>
            </span>
          </button>
          <button
            type="button"
            className="manage-action-card"
            onClick={() => {
              onClose();
              onEditLab();
            }}
          >
            <Pencil size={18} />
            <span>
              <strong>Edit laboratory & network</strong>
              <small>Update capacity, subnet, gateway, or status</small>
            </span>
          </button>
          <button
            type="button"
            className="manage-action-card"
            disabled={selectedCount === 0}
            onClick={() => {
              onClose();
              onOpenBulk();
            }}
          >
            <CheckCircle2 size={18} />
            <span>
              <strong>Bulk status update ({selectedCount} selected)</strong>
              <small>
                {selectedCount > 0
                  ? "Apply Available, Needs check, Maintenance, or Offline"
                  : "Select checkboxes in Table View first"}
              </small>
            </span>
          </button>
          <button
            type="button"
            className="manage-action-card"
            onClick={() => {
              onClose();
              onOpenImport();
            }}
          >
            <Upload size={18} />
            <span>
              <strong>Import CSV inventory</strong>
              <small>Upload & validate batch workstations into {lab.name}</small>
            </span>
          </button>
          <button
            type="button"
            className="manage-action-card"
            onClick={() => {
              onClose();
              onOpenExport();
            }}
          >
            <Download size={18} />
            <span>
              <strong>Export inventory CSV</strong>
              <small>
                Current lab ({lab.workstations.length}), filtered ({filteredCount}), or all ({allLabs.length} labs)
              </small>
            </span>
          </button>
          <button
            type="button"
            className="manage-action-card"
            onClick={() => {
              onClose();
              onOpenHistory();
            }}
          >
            <History size={18} />
            <span>
              <strong>View activity history</strong>
              <small>Inspect local inventory & maintenance log</small>
            </span>
          </button>
        </div>
        <p className="form-data-note">
          Server-enforced permissions: authorized Administrator and scoped Operations Staff mutations persist directly to SQL Server.
        </p>
      </div>
    </div>
  );
}

export function PcFormModal({ lab, allLabs, pc, onClose, onSave }) {
  const isEdit = Boolean(pc);
  const defaults = useMemo(
    () => (pc ? null : suggestNextPcDefaults(lab)),
    [lab, pc],
  );
  const [form, setForm] = useState(() => ({
    id: pc?.id || defaults.id,
    hostname: pc?.hostname || defaults.hostname,
    seat: pc?.seat ?? defaults.seat,
    ip: pc?.ip || "",
    mac: pc?.mac || "",
    processor: pc?.processor || "",
    ram: pc?.ram || "",
    storage: pc?.storage || "",
    os: pc?.os || "",
    status: pc?.status || "Available",
    lastMaintenanceDate: pc?.lastMaintenanceDate || "",
    remarks: pc?.remarks || "",
  }));
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const updateField = (name, value) => {
    setError("");
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);

    const validationError = validateWorkstationForm(form, {
      lab,
      allLabs,
      isEdit,
      editingPcId: pc?.id || null,
    });

    if (validationError) {
      setError(validationError);
      setSubmitting(false);
      return;
    }

    const result = await onSave({
      ...form,
      id: form.id,
      hostname: form.hostname.trim(),
      seat: Number(form.seat),
      ip:
        !form.ip.trim() || form.ip.trim().toLowerCase() === "unassigned"
          ? ""
          : form.ip.trim(),
      mac: form.mac.trim(),
      processor: form.processor.trim(),
      ram: form.ram.trim(),
      storage: form.storage.trim(),
      os: form.os.trim(),
      lastMaintenanceDate: form.lastMaintenanceDate || "",
      remarks: form.remarks.trim(),
    });

    if (result && !result.ok) {
      setError(result.error || "Unable to save workstation.");
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog inventory-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pc-modal-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Workstation inventory · {lab.name}</span>
            <h2 id="pc-modal-title">{isEdit ? `Edit ${pc.hostname}` : "Add new computer"}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="inventory-form-grid">
          <label>
            Unique PC ID
            <input value={form.id} readOnly disabled />
          </label>
          <label>
            Laboratory
            <input value={`${lab.name} (${lab.id})`} readOnly disabled />
          </label>
          <label>
            Computer hostname *
            <input
              required
              value={form.hostname}
              onChange={(e) => updateField("hostname", e.target.value)}
              placeholder="e.g. I2IT-CSE-L1-PC31"
            />
          </label>
          <label>
            Seat number *
            <input
              required
              type="number"
              min="1"
              value={form.seat}
              onChange={(e) => updateField("seat", e.target.value)}
            />
          </label>
          <label>
            IP address {lab.subnet ? `(Subnet ${lab.subnet})` : ""}
            <input
              value={form.ip}
              onChange={(e) => updateField("ip", e.target.value)}
              placeholder="Leave blank for unassigned or enter IPv4"
            />
          </label>
          <label>
            MAC address (optional)
            <input
              value={form.mac}
              onChange={(e) => updateField("mac", e.target.value)}
              placeholder="e.g. 00:1B:44:11:3A:B7"
            />
          </label>
          <label>
            Processor {isEdit ? "" : "*"}
            <input
              required={!isEdit}
              value={form.processor}
              onChange={(e) => updateField("processor", e.target.value)}
              placeholder="e.g. Intel Core i7-13700"
            />
          </label>
          <label>
            RAM {isEdit ? "" : "*"}
            <input
              required={!isEdit}
              value={form.ram}
              onChange={(e) => updateField("ram", e.target.value)}
              placeholder="e.g. 16 GB DDR5"
            />
          </label>
          <label>
            Storage {isEdit ? "" : "*"}
            <input
              required={!isEdit}
              value={form.storage}
              onChange={(e) => updateField("storage", e.target.value)}
              placeholder="e.g. 512 GB NVMe SSD"
            />
          </label>
          <label>
            Operating system {isEdit ? "" : "*"}
            <input
              required={!isEdit}
              value={form.os}
              onChange={(e) => updateField("os", e.target.value)}
              placeholder="e.g. Ubuntu 22.04 / Windows 11"
            />
          </label>
          <label>
            Computer status *
            <select
              value={form.status}
              onChange={(e) => updateField("status", e.target.value)}
            >
              {PC_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>
          <label>
            Last maintenance date (optional)
            <input
              type="date"
              value={form.lastMaintenanceDate}
              onChange={(e) => updateField("lastMaintenanceDate", e.target.value)}
            />
          </label>
          <label className="inventory-full-span">
            Remarks (optional)
            <input
              value={form.remarks}
              onChange={(e) => updateField("remarks", e.target.value)}
              placeholder="Hardware notes, issue description, or maintenance remarks"
            />
          </label>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <p className="form-data-note">
          Manual inventory record only — no live network ping or remote agent is connected.
          {lab.gateway ? ` Reserved gateway: ${lab.gateway}.` : ""}
        </p>

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={submitting}>
            {isEdit ? "Save Changes" : "Add PC"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function StatusRemarkModal({
  title,
  subtitle,
  initialStatus,
  allowedStatuses,
  requireConfirmation = false,
  onClose,
  onConfirm,
}) {
  const [status, setStatus] = useState(initialStatus || allowedStatuses[0]);
  const [issueDescription, setIssueDescription] = useState("");
  const [remarks, setRemarks] = useState("");
  const [confirmed, setConfirmed] = useState(!requireConfirmation);

  const submit = async (e) => {
    e.preventDefault();
    if (!confirmed) return;
    await onConfirm({
      status,
      issueDescription: issueDescription.trim(),
      remarks: remarks.trim(),
    });
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="status-modal-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Manual inventory status</span>
            <h2 id="status-modal-title">{title}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>
        <p>{subtitle}</p>
        <label>
          New status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {allowedStatuses.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Reason / issue description (optional)
          <input
            value={issueDescription}
            onChange={(e) => setIssueDescription(e.target.value)}
            placeholder="e.g. Display flicker, LAN port issue, OS reimage"
          />
        </label>
        <label>
          Maintenance remarks (optional)
          <input
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Notes saved to local activity log"
          />
        </label>
        {requireConfirmation && (
          <label className="confirm-check-row">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span>Confirm updating all selected workstations to "{status}".</span>
          </label>
        )}
        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={!confirmed}>
            Update Status
          </button>
        </div>
      </form>
    </div>
  );
}

export function PcDecommissionModal({ lab, pc, onClose, onDecommission, onPermanentDelete }) {
  const [reason, setReason] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [modalError, setModalError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="decommission-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Workstation lifecycle</span>
            <h2 id="decommission-title">Decommission or remove PC</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>
        <div className="decommission-summary">
          <div>
            <span>Hostname</span>
            <strong>{pc.hostname}</strong>
          </div>
          <div>
            <span>IP address</span>
            <strong>{pc.ip || "Unassigned"}</strong>
          </div>
          <div>
            <span>Laboratory</span>
            <strong>{lab.name}</strong>
          </div>
          <div>
            <span>Seat number</span>
            <strong>Seat {String(pc.seat).padStart(2, "0")}</strong>
          </div>
        </div>
        <label>
          Decommission / removal reason (optional)
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Hardware retired, motherboard failure"
          />
        </label>
        {modalError && <p className="form-error" role="alert">{modalError}</p>}
        <div className="decommission-actions-box">
          <button
            type="button"
            className="primary-button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setModalError("");
              const res = await onDecommission(pc, reason.trim());
              if (res && !res.ok) setModalError(res.error || "Unable to decommission computer.");
              setBusy(false);
            }}
          >
            Decommission PC (Recommended — keep history)
          </button>
          <div className="permanent-delete-box">
            <label className="confirm-check-row">
              <input
                type="checkbox"
                checked={confirmDelete}
                onChange={(e) => setConfirmDelete(e.target.checked)}
              />
              <span>
                Permanently delete this PC record from {lab.name} (cannot be undone).
              </span>
            </label>
            <button
              type="button"
              className="danger-button"
              disabled={!confirmDelete || busy}
              onClick={async () => {
                setBusy(true);
                setModalError("");
                const res = await onPermanentDelete(pc, reason.trim());
                if (res && !res.ok) setModalError(res.error || "Cannot permanently delete this computer.");
                setBusy(false);
              }}
            >
              <Trash2 size={14} />
              Permanently Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LabFormModal({ allLabs, lab, allocations, onClose, onSave }) {
  const isEdit = Boolean(lab);
  const twinRooms = useMemo(() => getAllRooms(), []);
  const [form, setForm] = useState(() => ({
    id: lab?.id || "",
    name: lab?.name || "",
    department: lab?.department || "",
    building: lab?.building || "Academic Building",
    floor: lab?.floor || "1st Floor",
    roomRef: lab?.roomRef || "",
    mapPlaceId: lab?.mapPlaceId || "academic",
    capacity: lab?.capacity ?? 30,
    subnet: lab?.subnet || "",
    gateway: lab?.gateway || "",
    description: lab?.description || "",
    status: lab?.status || "Active",
  }));
  const [error, setError] = useState("");
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const isDisabling = isEdit && form.status !== "Active";
  const affectedAllocations = useMemo(
    () => (isEdit && isDisabling ? getActiveAllocationsForLab(lab.id, allocations) : []),
    [isEdit, isDisabling, lab, allocations],
  );
  const needsDeactivationConfirm =
    isEdit && lab.status === "Active" && form.status !== "Active";

  const updateField = (name, value) => {
    setError("");
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const err = validateLabForm(form, {
      allLabs,
      isEdit,
      existingLab: lab,
    });
    if (err) {
      setError(err);
      return;
    }
    if (needsDeactivationConfirm && !confirmDeactivate) {
      setError(
        "Confirm laboratory status change below before deactivating or putting this lab under maintenance.",
      );
      return;
    }

    const result = await onSave({
      ...form,
      id: form.id.trim().toUpperCase(),
      name: form.name.trim(),
      department: form.department.trim(),
      building: form.building.trim(),
      floor: form.floor.trim(),
      capacity: Number(form.capacity),
      subnet: form.subnet.trim(),
      gateway: form.gateway.trim(),
      description: form.description.trim(),
      roomRef: form.roomRef,
      mapPlaceId: form.roomRef ? "academic" : form.mapPlaceId,
    });
    if (result && !result.ok) {
      setError(result.error || "Unable to save laboratory.");
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog inventory-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lab-modal-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Laboratory register</span>
            <h2 id="lab-modal-title">{isEdit ? `Edit ${lab.name}` : "Add new laboratory"}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="inventory-form-grid">
          <label>
            Unique Lab ID *
            <input
              required
              value={form.id}
              readOnly={isEdit}
              disabled={isEdit}
              onChange={(e) => updateField("id", e.target.value.toUpperCase())}
              placeholder="e.g. CSE-L3"
            />
          </label>
          <label>
            Laboratory name *
            <input
              required
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              placeholder="e.g. AI & ML Lab"
            />
          </label>
          <label>
            Department *
            <input
              required
              value={form.department}
              onChange={(e) => updateField("department", e.target.value)}
              placeholder="e.g. Computer Engineering"
            />
          </label>
          <label>
            Maximum seating capacity *
            <input
              required
              type="number"
              min="1"
              max="500"
              value={form.capacity}
              onChange={(e) => updateField("capacity", e.target.value)}
            />
          </label>
          <label>
            Building *
            <input
              required
              value={form.building}
              onChange={(e) => updateField("building", e.target.value)}
            />
          </label>
          <label>
            Floor *
            <input
              required
              value={form.floor}
              onChange={(e) => updateField("floor", e.target.value)}
            />
          </label>
          <label>
            Network subnet (CIDR)
            <input
              value={form.subnet}
              onChange={(e) => updateField("subnet", e.target.value)}
              placeholder="e.g. 10.12.8.0/24"
            />
          </label>
          <label>
            Default gateway (optional)
            <input
              value={form.gateway}
              onChange={(e) => updateField("gateway", e.target.value)}
              placeholder="e.g. 10.12.8.1"
            />
          </label>
          <label>
            Verified 3D Campus Twin room
            <select
              value={form.roomRef}
              onChange={(e) => updateField("roomRef", e.target.value)}
            >
              <option value="">None (use Campus Map fallback)</option>
              {twinRooms.map((rm) => (
                <option key={rm.id} value={rm.id}>
                  {rm.name} ({rm.floorName})
                </option>
              ))}
            </select>
          </label>
          <label>
            Campus Map location fallback
            <select
              value={form.mapPlaceId}
              disabled={Boolean(form.roomRef)}
              onChange={(e) => updateField("mapPlaceId", e.target.value)}
            >
              <option value="">No map pin</option>
              {campusPlaces.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Laboratory status *
            <select
              value={form.status}
              onChange={(e) => updateField("status", e.target.value)}
            >
              {LAB_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="inventory-full-span">
            Laboratory description (optional)
            <input
              value={form.description}
              onChange={(e) => updateField("description", e.target.value)}
              placeholder="Purpose, installed software stack, or special equipment"
            />
          </label>
        </div>

        {needsDeactivationConfirm && (
          <div className="lab-deactivation-warning">
            <div className="warning-head">
              <AlertTriangle size={16} />
              <strong>
                Changing status to "{form.status}" blocks new Faculty bookings
              </strong>
            </div>
            {affectedAllocations.length > 0 ? (
              <div className="affected-allocations-list">
                <span>
                  {affectedAllocations.length} active/upcoming timetable session(s) remain preserved:
                </span>
                <ul>
                  {affectedAllocations.slice(0, 4).map((item) => (
                    <li key={item.id}>
                      {item.date} {item.start}–{item.end} · {item.subject} ({item.faculty})
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <span>No upcoming active timetable sessions are affected.</span>
            )}
            <label className="confirm-check-row">
              <input
                type="checkbox"
                checked={confirmDeactivate}
                onChange={(e) => setConfirmDeactivate(e.target.checked)}
              />
              <span>
                Confirm changing status to "{form.status}" (existing timetable & PC records will be preserved).
              </span>
            </label>
          </div>
        )}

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
            {isEdit ? "Save Lab Changes" : "Register Laboratory"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function CsvImportModal({ lab, allLabs, onClose, onConfirmImport }) {
  const [csvText, setCsvText] = useState("");
  const [preview, setPreview] = useState(null);

  const handleFile = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      setCsvText(text);
      setPreview(parseAndValidateInventoryCsv(text, { lab, allLabs }));
    };
    reader.readAsText(file);
  };

  const runPreview = () => {
    setPreview(parseAndValidateInventoryCsv(csvText, { lab, allLabs }));
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog inventory-wide-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="csv-import-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Bulk import · {lab.name}</span>
            <h2 id="csv-import-title">Import Computer Inventory (CSV)</h2>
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
              triggerCsvDownload(
                `${lab.id.toLowerCase()}-sample-template.csv`,
                getSampleInventoryCsv(lab),
              )
            }
          >
            <Download size={14} />
            Download sample CSV template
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
            placeholder="Hostname,Seat number,IP address,MAC address,Processor,RAM,Storage,Operating system,Status,Remarks"
          />
        </label>
        <div className="csv-preview-actions">
          <button
            type="button"
            className="outline-button"
            disabled={!csvText.trim()}
            onClick={runPreview}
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
                  <span className="csv-valid-pill">
                    {preview.validRows.length} valid record(s)
                  </span>
                  <span className="csv-invalid-pill">
                    {preview.invalidRows.length} invalid record(s)
                  </span>
                </div>
                {preview.validRows.length > 0 && (
                  <div className="csv-list">
                    <strong>Ready to import into {lab.name}</strong>
                    <ul>
                      {preview.validRows.slice(0, 6).map((row) => (
                        <li key={row.rowNumber}>
                          Row {row.rowNumber}: {row.hostname} · Seat {row.seat} ·{" "}
                          {row.ip || "Unassigned"} · {row.status}
                        </li>
                      ))}
                      {preview.validRows.length > 6 && (
                        <li>...and {preview.validRows.length - 6} more valid row(s)</li>
                      )}
                    </ul>
                  </div>
                )}
                {preview.invalidRows.length > 0 && (
                  <div className="csv-list invalid">
                    <strong>Rejected rows (will be skipped)</strong>
                    <ul>
                      {preview.invalidRows.map((row) => (
                        <li key={row.rowNumber}>
                          Row {row.rowNumber} ({row.hostname}): {row.reason}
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
            Confirm Import ({preview?.validRows?.length || 0} PCs)
          </button>
        </div>
      </div>
    </div>
  );
}

export function ExportCsvModal({
  lab,
  allLabs,
  filteredWorkstations,
  selectedIds,
  onClose,
  onExported,
}) {
  const [scope, setScope] = useState("current");

  const records = useMemo(() => {
    if (scope === "current") {
      return lab.workstations.map((pc) => ({ lab, pc }));
    }
    if (scope === "filtered") {
      return filteredWorkstations.map((pc) => ({ lab, pc }));
    }
    if (scope === "selected") {
      return lab.workstations
        .filter((pc) => selectedIds.has(pc.id))
        .map((pc) => ({ lab, pc }));
    }
    return allLabs.flatMap((entry) =>
      entry.workstations.map((pc) => ({ lab: entry, pc })),
    );
  }, [scope, lab, allLabs, filteredWorkstations, selectedIds]);

  const handleDownload = () => {
    if (records.length === 0) return;
    const csv = generateInventoryCsv(records);
    triggerCsvDownload(
      `i2it-inventory-${scope}-${getLocalDateString()}.csv`,
      csv,
    );
    onExported?.(records.length, scope);
    onClose();
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-csv-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Administrator export</span>
            <h2 id="export-csv-title">Export Computer Inventory</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>
        <div className="export-scope-list">
          <label className="export-radio">
            <input
              type="radio"
              name="exportScope"
              checked={scope === "current"}
              onChange={() => setScope("current")}
            />
            <span>
              <strong>Current laboratory ({lab.name})</strong>
              <small>{lab.workstations.length} workstation(s)</small>
            </span>
          </label>
          <label className="export-radio">
            <input
              type="radio"
              name="exportScope"
              checked={scope === "filtered"}
              onChange={() => setScope("filtered")}
            />
            <span>
              <strong>Filtered computer records</strong>
              <small>{filteredWorkstations.length} matching workstation(s)</small>
            </span>
          </label>
          <label className="export-radio">
            <input
              type="radio"
              name="exportScope"
              disabled={selectedIds.size === 0}
              checked={scope === "selected"}
              onChange={() => setScope("selected")}
            />
            <span>
              <strong>Selected computer records</strong>
              <small>{selectedIds.size} selected workstation(s)</small>
            </span>
          </label>
          <label className="export-radio">
            <input
              type="radio"
              name="exportScope"
              checked={scope === "all"}
              onChange={() => setScope("all")}
            />
            <span>
              <strong>All laboratories inventory</strong>
              <small>
                {allLabs.reduce((sum, l) => sum + l.workstations.length, 0)} workstation(s) across {allLabs.length} labs
              </small>
            </span>
          </label>
        </div>
        <p className="form-data-note">
          Exported CSV escapes cells against spreadsheet formula injection. Private network exports are restricted to Administrator.
        </p>
        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={records.length === 0}
            onClick={handleDownload}
          >
            <Download size={14} />
            Download CSV ({records.length})
          </button>
        </div>
      </div>
    </div>
  );
}

export function ActivityHistoryModal({ history, lab, pcFilter, onClose }) {
  const [scope, setScope] = useState(pcFilter ? "pc" : "lab");

  const items = useMemo(() => {
    return history.filter((entry) => {
      if (scope === "pc" && pcFilter) return entry.pcId === pcFilter.id;
      if (scope === "lab" && lab) return entry.labId === lab.id;
      return true;
    });
  }, [history, scope, lab, pcFilter]);

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog inventory-wide-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Local activity log</span>
            <h2 id="history-modal-title">
              {pcFilter ? `History · ${pcFilter.hostname}` : "Inventory & Maintenance History"}
            </h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="history-scope-tabs">
          {pcFilter && (
            <button
              type="button"
              className={scope === "pc" ? "active" : ""}
              onClick={() => setScope("pc")}
            >
              This PC
            </button>
          )}
          <button
            type="button"
            className={scope === "lab" ? "active" : ""}
            onClick={() => setScope("lab")}
          >
            {lab?.name || "Current lab"}
          </button>
          <button
            type="button"
            className={scope === "all" ? "active" : ""}
            onClick={() => setScope("all")}
          >
            All labs ({history.length})
          </button>
        </div>

        <div className="history-banner-note">
          <ShieldAlert size={14} />
          <span>
            Local browser activity history (demonstration only — not a secure server-side audit log).
          </span>
        </div>

        <div className="history-list-scroll">
          {items.length ? (
            items.map((entry) => (
              <div className="history-item-row" key={entry.id}>
                <div className="history-item-top">
                  <strong>{entry.action}</strong>
                  <time>{new Date(entry.timestamp).toLocaleString("en-IN")}</time>
                </div>
                <div className="history-item-meta">
                  <span>{entry.labName}</span>
                  {entry.pcHostname && <span>· {entry.pcHostname} ({entry.pcId})</span>}
                  <span>· By {entry.actor}</span>
                </div>
                {(entry.previousStatus || entry.newStatus) && (
                  <div className="history-status-diff">
                    {entry.previousStatus || "—"} → <strong>{entry.newStatus || "—"}</strong>
                  </div>
                )}
                {entry.issueDescription && <p>Issue: {entry.issueDescription}</p>}
                {entry.remarks && <p>Remarks: {entry.remarks}</p>}
                {entry.details && <p>{entry.details}</p>}
              </div>
            ))
          ) : (
            <div className="empty-state">
              <Server size={20} />
              <strong>No recorded inventory activity yet</strong>
              <span>Add, edit, status-update, or decommission records to see activity here.</span>
            </div>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="primary-button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
