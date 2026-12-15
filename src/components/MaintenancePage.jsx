import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../utils/apiClient.js";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  ClipboardList,
  Download,
  History,
  Link2,
  Lock,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Wrench,
  X,
} from "lucide-react";
import { getAllRooms } from "../data/campusTwinData.js";
import { getActiveAllocationsForLab } from "../utils/allocations.js";
import { getLocalDateString } from "../utils/date.js";
import {
  ALLOWED_STATUS_TRANSITIONS,
  PRIORITY_LEVELS,
  SEVERITY_LEVELS,
  TICKET_STATUSES,
  computeMaintenanceReport,
  findPossibleDuplicateTickets,
  generateTicketsCsv,
  getCategoriesForRole,
  isTicketUnresolved,
  sanitizeTicketForRole,
  suggestTicketPriority,
  validateNewTicketInput,
} from "../utils/maintenance.js";
import { analyzeDeviceImpact } from "../utils/serverRoom.js";

function downloadCsv(filename, content) {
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

const PRIORITY_RANK = { Critical: 4, High: 3, Medium: 2, Low: 1 };

function statusBadgeClass(status) {
  return `maint-pill status-${String(status || "open").toLowerCase().replace(/\s+/g, "-")}`;
}

function priorityBadgeClass(priority) {
  return `maint-prio prio-${String(priority || "medium").toLowerCase()}`;
}

export function ReportIssueModal({
  currentUser,
  labs,
  allocations,
  infraState,
  tickets,
  initialAsset = null,
  onClose,
  onCreateTicket,
}) {
  const isAdmin = currentUser.role === "admin";
  const categoryGroups = useMemo(
    () => getCategoriesForRole(currentUser.role),
    [currentUser.role],
  );
  const twinRooms = useMemo(() => getAllRooms(), []);

  const [category, setCategory] = useState(
    initialAsset?.category || categoryGroups[0]?.categories[0] || "",
  );
  const [labId, setLabId] = useState(initialAsset?.labId || "");
  const [computerId, setComputerId] = useState(initialAsset?.computerId || "");
  const [serverId, setServerId] = useState(initialAsset?.serverId || "");
  const [networkDeviceId, setNetworkDeviceId] = useState(
    initialAsset?.networkDeviceId || "",
  );
  const [rackId, setRackId] = useState(initialAsset?.rackId || "");
  const [roomRef, setRoomRef] = useState(initialAsset?.roomRef || "");
  const [allocationId, setAllocationId] = useState(initialAsset?.allocationId || "");
  const [title, setTitle] = useState(initialAsset?.title || "");
  const [description, setDescription] = useState(initialAsset?.description || "");
  const [severity, setSeverity] = useState("Medium");
  const [duplicateAcknowledged, setDuplicateAcknowledged] = useState(false);
  const [error, setError] = useState("");

  const selectedLab = labs.find((l) => l.id === labId) || null;
  const activeLabWorkstations = useMemo(
    () =>
      (selectedLab?.workstations || [])
        .filter((pc) => pc.status !== "Decommissioned")
        .sort((a, b) => Number(a.seat) - Number(b.seat)),
    [selectedLab],
  );

  const labAllocations = useMemo(() => {
    if (!labId) return [];
    return getActiveAllocationsForLab(labId, allocations, getLocalDateString());
  }, [labId, allocations]);

  const draft = useMemo(
    () => ({
      title,
      description,
      category,
      severity,
      labId,
      computerId,
      serverId: isAdmin ? serverId : "",
      networkDeviceId: isAdmin ? networkDeviceId : "",
      rackId: isAdmin ? rackId : "",
      roomRef,
      allocationId,
    }),
    [
      title,
      description,
      category,
      severity,
      labId,
      computerId,
      isAdmin,
      serverId,
      networkDeviceId,
      rackId,
      roomRef,
      allocationId,
    ],
  );

  const possibleDuplicates = useMemo(
    () => findPossibleDuplicateTickets(draft, tickets, { labs }),
    [draft, tickets, labs],
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    const err = validateNewTicketInput(draft, currentUser, { labs });
    if (err) {
      setError(err);
      return;
    }
    if (possibleDuplicates.length > 0 && !duplicateAcknowledged) {
      setError(
        "A similar unresolved ticket exists for this asset. Review the warning below or confirm to submit anyway.",
      );
      return;
    }
    const res = await onCreateTicket(draft);
    if (res && !res.ok) {
      setError(res.error || "Unable to submit ticket.");
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog inventory-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-issue-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">
              {isAdmin ? "Administrator ticket creation" : "Report an issue"}
            </span>
            <h2 id="report-issue-title">
              {isAdmin ? "Create maintenance ticket" : "Submit campus or lab issue"}
            </h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="reporter-identity-strip">
          <span>
            Reporter: <strong>{currentUser.name}</strong> ({currentUser.id} · {currentUser.role})
          </span>
          {currentUser.department && <span>Dept: {currentUser.department}</span>}
        </div>

        <div className="inventory-form-grid">
          <label>
            Issue category *
            <select
              value={category}
              onChange={(e) => {
                setError("");
                setDuplicateAcknowledged(false);
                setCategory(e.target.value);
              }}
            >
              {categoryGroups.map((grp) => (
                <optgroup key={grp.group} label={grp.group}>
                  {grp.categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label>
            Reported severity *
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
            >
              {SEVERITY_LEVELS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            Laboratory (where applicable)
            <select
              value={labId}
              onChange={(e) => {
                setError("");
                setDuplicateAcknowledged(false);
                setLabId(e.target.value);
                setComputerId("");
                setAllocationId("");
              }}
            >
              <option value="">None / General campus</option>
              {labs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} · {l.department} ({l.building}, {l.floor})
                </option>
              ))}
            </select>
          </label>
          <label>
            Computer seat (where applicable)
            <select
              value={computerId}
              disabled={!labId}
              onChange={(e) => {
                setDuplicateAcknowledged(false);
                setComputerId(e.target.value);
              }}
            >
              <option value="">Whole lab / No specific PC</option>
              {activeLabWorkstations.map((pc) => (
                <option key={pc.id} value={pc.id}>
                  Seat {String(pc.seat).padStart(2, "0")}
                  {isAdmin ? ` · ${pc.hostname} (${pc.status})` : ""}
                </option>
              ))}
            </select>
          </label>

          {(currentUser.role === "faculty" || isAdmin) && labId && (
            <label className="inventory-full-span">
              Related practical session (optional)
              <select
                value={allocationId}
                onChange={(e) => setAllocationId(e.target.value)}
              >
                <option value="">None / General issue</option>
                {labAllocations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.date} {a.start}–{a.end} · {a.subject} ({a.year} Div {a.division} · {a.batch})
                  </option>
                ))}
              </select>
            </label>
          )}

          {isAdmin && infraState && (
            <>
              <label>
                Linked server (Admin only)
                <select
                  value={serverId}
                  onChange={(e) => {
                    setDuplicateAcknowledged(false);
                    setServerId(e.target.value);
                  }}
                >
                  <option value="">None</option>
                  {infraState.servers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.id} · {s.status})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Linked network device (Admin only)
                <select
                  value={networkDeviceId}
                  onChange={(e) => {
                    setDuplicateAcknowledged(false);
                    setNetworkDeviceId(e.target.value);
                  }}
                >
                  <option value="">None</option>
                  {infraState.networkDevices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.id} · {d.status})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Linked server rack (Admin only)
                <select
                  value={rackId}
                  onChange={(e) => setRackId(e.target.value)}
                >
                  <option value="">None</option>
                  {infraState.racks.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.id})
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          <label>
            Room / campus facility reference (optional)
            <select
              value={roomRef}
              onChange={(e) => setRoomRef(e.target.value)}
            >
              <option value="">Not specified</option>
              {twinRooms.map((rm) => (
                <option key={rm.id} value={rm.name}>
                  {rm.name} ({rm.floorName})
                </option>
              ))}
            </select>
          </label>

          <label className="inventory-full-span">
            Issue title *
            <input
              required
              value={title}
              onChange={(e) => {
                setError("");
                setTitle(e.target.value);
              }}
              placeholder="Short summary of the problem"
            />
          </label>
          <label className="inventory-full-span">
            Issue description *
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => {
                setError("");
                setDescription(e.target.value);
              }}
              placeholder="Describe symptoms, error observed, and context"
            />
          </label>
        </div>

        {possibleDuplicates.length > 0 && (
          <div className="lab-deactivation-warning">
            <div className="warning-head">
              <AlertTriangle size={16} />
              <strong>
                Possible duplicate unresolved issue(s) found ({possibleDuplicates.length})
              </strong>
            </div>
            <ul>
              {possibleDuplicates.slice(0, 3).map((d) => (
                <li key={d.id}>
                  {d.id} · {d.category} · {d.assetLabel} · Status: {d.status}
                </li>
              ))}
            </ul>
            <label className="confirm-check-row">
              <input
                type="checkbox"
                checked={duplicateAcknowledged}
                onChange={(e) => setDuplicateAcknowledged(e.target.checked)}
              />
              <span>
                This is a separate or genuinely different issue — submit anyway.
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
            Submit Issue
          </button>
        </div>
      </form>
    </div>
  );
}

function TicketDetailModal({
  ticket,
  currentUser,
  labs,
  allocations,
  infraState,
  allTickets,
  inventoryHistory,
  onClose,
  onTransitionStatus,
  onAssignTicket,
  onUpdateTicketMeta,
  onAddComment,
  onAddInternalNote,
  onRequestReopen,
  onDecideReopen,
  onUpdatePcStatusFromTicket,
  onNavigate,
}) {
  const isAdmin = currentUser.role === "admin";
  const isStaff = currentUser.role === "staff";
  const staffPerms = new Set(currentUser.permissions || []);
  const canOperateTickets =
    isAdmin || (isStaff && (staffPerms.has("tickets.update") || staffPerms.has("tickets.resolve")));
  const [commentText, setCommentText] = useState("");
  const [noteText, setNoteText] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [reopenDecisionNote, setReopenDecisionNote] = useState("");
  const [showReopenBox, setShowReopenBox] = useState(false);

  const [nextStatus, setNextStatus] = useState(
    ALLOWED_STATUS_TRANSITIONS[ticket.status]?.[0] || "",
  );
  const [resolutionText, setResolutionText] = useState(
    ticket.resolutionDescription || "",
  );
  const [rejectionText, setRejectionText] = useState(ticket.rejectionReason || "");
  const [transitionNote, setTransitionNote] = useState("");
  const [statusError, setStatusError] = useState("");

  const [eligibleStaff, setEligibleStaff] = useState([]);
  const [staffLoadedKey, setStaffLoadedKey] = useState("");
  const [staffSearch, setStaffSearch] = useState("");
  const [selectedAssigneeId, setSelectedAssigneeId] = useState(ticket.assignedToUserId || "");
  const [linkTicketId, setLinkTicketId] = useState("");

  // Asset status confirmation state (Admin / Staff)
  const [confirmAssetStatus, setConfirmAssetStatus] = useState("");
  const [assetConfirmChecked, setAssetConfirmChecked] = useState(false);

  const linkedLab = labs.find((l) => l.id === ticket.labId) || null;
  const linkedPc =
    linkedLab?.workstations?.find((pc) => pc.id === ticket.computerId) || null;

  const staffRequestKey = isAdmin
    ? `${ticket.labId || ""}|${ticket.serverId || ""}|${ticket.networkDeviceId || ""}|${linkedLab?.department || ticket.department || ""}`
    : "";
  const staffLoading = Boolean(isAdmin && staffLoadedKey !== staffRequestKey);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    const params = new URLSearchParams();
    if (ticket.labId) params.set("labId", ticket.labId);
    if (ticket.serverId) params.set("serverId", ticket.serverId);
    if (ticket.networkDeviceId) params.set("deviceId", ticket.networkDeviceId);
    if (ticket.department || linkedLab?.department) {
      params.set("department", linkedLab?.department || ticket.department || "");
    }
    apiRequest(`/api/ops/eligible-staff?${params.toString()}`)
      .then((rows) => {
        if (active && Array.isArray(rows)) setEligibleStaff(rows);
      })
      .catch(() => {
        if (active) setEligibleStaff([]);
      })
      .finally(() => {
        if (active) setStaffLoadedKey(staffRequestKey);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, staffRequestKey, ticket.labId, ticket.serverId, ticket.networkDeviceId, ticket.department, linkedLab?.department]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return eligibleStaff;
    return eligibleStaff.filter((s) =>
      `${s.fullName} ${s.employeeId} ${s.designation} ${s.department} ${(s.assignedResources || []).join(" ")}`
        .toLowerCase()
        .includes(q),
    );
  }, [eligibleStaff, staffSearch]);
  const linkedServer =
    isAdmin && infraState?.servers?.find((s) => s.id === ticket.serverId);
  const linkedDevice =
    isAdmin &&
    infraState?.networkDevices?.find((d) => d.id === ticket.networkDeviceId);
  const linkedRack =
    isAdmin && infraState?.racks?.find((r) => r.id === ticket.rackId);
  const linkedAllocation = ticket.allocationId
    ? allocations.find((a) => a.id === ticket.allocationId)
    : null;

  const otherUnresolvedForPc = useMemo(() => {
    if (!isAdmin || !linkedPc) return [];
    return allTickets.filter(
      (t) =>
        t.id !== ticket.id &&
        t.computerId === linkedPc.id &&
        isTicketUnresolved(t),
    );
  }, [isAdmin, linkedPc, allTickets, ticket.id]);

  const infraImpact = useMemo(() => {
    if (!isAdmin || !infraState) return null;
    const targetId = ticket.networkDeviceId || ticket.serverId;
    if (!targetId) return null;
    return analyzeDeviceImpact(targetId, { ...infraState, labs, allocations });
  }, [isAdmin, infraState, ticket.networkDeviceId, ticket.serverId, labs, allocations]);

  const upcomingLabSessions = useMemo(() => {
    if (!ticket.labId) return [];
    return getActiveAllocationsForLab(
      ticket.labId,
      allocations,
      getLocalDateString(),
    );
  }, [ticket.labId, allocations]);

  const suggestedPrio = useMemo(
    () =>
      isAdmin
        ? suggestTicketPriority({
            category: ticket.category,
            severity: ticket.severity,
            serverId: ticket.serverId,
            networkDeviceId: ticket.networkDeviceId,
            labId: ticket.labId,
            infraState,
            labs,
            allocations,
          })
        : null,
    [isAdmin, ticket, infraState, labs, allocations],
  );

  const pcHistory = useMemo(() => {
    if (!isAdmin || !linkedPc) return [];
    return inventoryHistory.filter((h) => h.pcId === linkedPc.id).slice(0, 5);
  }, [isAdmin, linkedPc, inventoryHistory]);

  const validNextStatuses = ALLOWED_STATUS_TRANSITIONS[ticket.status] || [];

  const handleTransition = async (e) => {
    e.preventDefault();
    if (!nextStatus) return;
    const res = await onTransitionStatus(ticket.id, nextStatus, {
      resolutionDescription: resolutionText,
      rejectionReason: rejectionText,
      note: transitionNote,
    });
    if (res && !res.ok) {
      setStatusError(res.error || "Invalid transition.");
    } else {
      setStatusError("");
      setTransitionNote("");
      const updatedNext = ALLOWED_STATUS_TRANSITIONS[nextStatus]?.[0] || "";
      setNextStatus(updatedNext);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog ticket-detail-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ticket-detail-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">
              {ticket.id} · {ticket.category}
            </span>
            <h2 id="ticket-detail-title">{ticket.title}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="ticket-badges-row">
          <span className={statusBadgeClass(ticket.status)}>{ticket.status}</span>
          {isAdmin && (
            <span className={priorityBadgeClass(ticket.priority)}>
              Priority: {ticket.priority}
            </span>
          )}
          <span className="maint-sev-tag">Reported severity: {ticket.severity}</span>
          {ticket.reopenRequested && (
            <span className="maint-reopen-tag">Reopen requested</span>
          )}
        </div>

        <div className="ticket-detail-grid">
          <div className="ticket-detail-main">
            <section className="ticket-box">
              <h3>Issue details</h3>
              <p className="ticket-desc">{ticket.description}</p>
              <div className="ticket-meta-grid">
                <div>
                  <span>Reported by</span>
                  <strong>{ticket.reportedByName}</strong>
                </div>
                <div>
                  <span>Created</span>
                  <strong>{new Date(ticket.createdAt).toLocaleString("en-IN")}</strong>
                </div>
                <div>
                  <span>Location / Asset</span>
                  <strong>
                    {isAdmin
                      ? [
                          linkedLab?.name,
                          linkedPc ? `${linkedPc.hostname} (Seat ${linkedPc.seat})` : "",
                          linkedServer ? `${linkedServer.name} (${linkedServer.id})` : "",
                          linkedDevice ? `${linkedDevice.name} (${linkedDevice.id})` : "",
                          linkedRack ? linkedRack.name : "",
                          ticket.roomRef,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "General Campus"
                      : ticket.publicAssetLabel}
                  </strong>
                </div>
                {linkedAllocation && (
                  <div>
                    <span>Practical session</span>
                    <strong>
                      {linkedAllocation.date} {linkedAllocation.start}–{linkedAllocation.end} ·{" "}
                      {linkedAllocation.subject}
                    </strong>
                  </div>
                )}
              </div>
              {ticket.resolutionDescription && (
                <div className="ticket-resolution-box">
                  <strong>Resolution</strong>
                  <p>{ticket.resolutionDescription}</p>
                  {ticket.resolvedAt && (
                    <small>
                      Resolved on {new Date(ticket.resolvedAt).toLocaleString("en-IN")}
                    </small>
                  )}
                </div>
              )}
              {ticket.rejectionReason && (
                <div className="ticket-rejection-box">
                  <strong>Rejection reason</strong>
                  <p>{ticket.rejectionReason}</p>
                </div>
              )}
            </section>

            {/* Reporter Comments */}
            <section className="ticket-box">
              <h3>
                <MessageSquare size={14} /> Comments ({ticket.comments?.length || 0})
              </h3>
              <div className="ticket-comments-list">
                {ticket.comments?.length ? (
                  ticket.comments.map((c) => (
                    <div className="ticket-comment-item" key={c.id}>
                      <div className="comment-head">
                        <strong>
                          {c.authorName} ({c.authorRole})
                        </strong>
                        <time>{new Date(c.timestamp).toLocaleString("en-IN")}</time>
                      </div>
                      <p>{c.text}</p>
                    </div>
                  ))
                ) : (
                  <small className="muted-text">No comments yet.</small>
                )}
              </div>
              <form
                className="inline-comment-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!commentText.trim()) return;
                  const res = await onAddComment(ticket.id, commentText.trim());
                  if (res?.ok) setCommentText("");
                }}
              >
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Add a reporter-visible comment..."
                />
                <button type="submit" className="primary-button">
                  <Send size={13} /> Post
                </button>
              </form>
            </section>

            {/* Reopen request for Faculty / Student */}
            {!isAdmin &&
              !isStaff &&
              ["Resolved", "Closed", "Rejected"].includes(ticket.status) &&
              !ticket.reopenRequested && (
                <section className="ticket-box">
                  {!showReopenBox ? (
                    <button
                      type="button"
                      className="outline-button"
                      onClick={() => setShowReopenBox(true)}
                    >
                      <RotateCcw size={14} /> Request Reopen
                    </button>
                  ) : (
                    <form
                      className="reopen-form"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!reopenReason.trim()) return;
                        const res = await onRequestReopen(ticket.id, reopenReason.trim());
                        if (res?.ok) {
                          setShowReopenBox(false);
                          setReopenReason("");
                        }
                      }}
                    >
                      <label>
                        Why does this issue need reopening? *
                        <input
                          required
                          value={reopenReason}
                          onChange={(e) => setReopenReason(e.target.value)}
                          placeholder="Describe why the problem persists"
                        />
                      </label>
                      <div className="modal-actions">
                        <button
                          type="button"
                          className="outline-button"
                          onClick={() => setShowReopenBox(false)}
                        >
                          Cancel
                        </button>
                        <button type="submit" className="primary-button">
                          Submit Reopen Request
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              )}

            {/* Status Timeline */}
            <section className="ticket-box">
              <h3>
                <History size={14} /> Status timeline
              </h3>
              <ol className="status-timeline">
                {(ticket.statusHistory || []).map((entry) => (
                  <li key={entry.id}>
                    <strong>
                      {entry.fromStatus ? `${entry.fromStatus} → ${entry.toStatus}` : entry.toStatus}
                    </strong>
                    <span>
                      {new Date(entry.timestamp).toLocaleString("en-IN")}
                      {isAdmin && entry.changedByUserId ? ` · ${entry.changedByUserId}` : ""}
                    </span>
                    {entry.note && <p>{entry.note}</p>}
                  </li>
                ))}
              </ol>
            </section>
          </div>

          {/* Right Column: Admin / Authorized Staff Governance & Asset Integration */}
          {canOperateTickets && (
            <div className="ticket-detail-admin">
              <section className="ticket-box">
                <h3>Status transition</h3>
                {validNextStatuses.length > 0 ? (
                  <form className="admin-transition-form" onSubmit={handleTransition}>
                    <label>
                      Next valid status
                      <select
                        value={nextStatus}
                        onChange={(e) => {
                          setStatusError("");
                          setNextStatus(e.target.value);
                        }}
                      >
                        {validNextStatuses.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                    {nextStatus === "Resolved" && (
                      <label>
                        Resolution description *
                        <textarea
                          required
                          rows={2}
                          value={resolutionText}
                          onChange={(e) => setResolutionText(e.target.value)}
                          placeholder="Describe steps taken to resolve the issue"
                        />
                      </label>
                    )}
                    {nextStatus === "Rejected" && (
                      <label>
                        Rejection reason *
                        <input
                          required
                          value={rejectionText}
                          onChange={(e) => setRejectionText(e.target.value)}
                          placeholder="Reason for rejecting this ticket"
                        />
                      </label>
                    )}
                    <label>
                      Transition note (optional)
                      <input
                        value={transitionNote}
                        onChange={(e) => setTransitionNote(e.target.value)}
                        placeholder="Logged in status history"
                      />
                    </label>
                    {statusError && (
                      <p className="form-error" role="alert">
                        {statusError}
                      </p>
                    )}
                    <button type="submit" className="primary-button">
                      Apply Status: {nextStatus}
                    </button>
                  </form>
                ) : (
                  <p className="muted-text">No further transitions available.</p>
                )}
                  {ticket.reopenRequested && onDecideReopen && (
                    <div className="asset-warn-note" style={{ marginTop: "0.75rem" }}>
                      <strong>Reopen Requested:</strong> {ticket.reopenReason || "Problem persists"}
                      <div style={{ display: "grid", gap: "0.45rem", marginTop: "0.45rem" }}>
                        <input
                          value={reopenDecisionNote}
                          onChange={(e) => setReopenDecisionNote(e.target.value)}
                          placeholder="Decision remarks (optional)"
                        />
                        <div className="inline-assign-row">
                          <button
                            type="button"
                            className="primary-button"
                            onClick={async () => {
                              const r = await onDecideReopen(ticket.id, true, reopenDecisionNote.trim());
                              if (r?.ok) setReopenDecisionNote("");
                            }}
                          >
                            Approve Reopen
                          </button>
                          <button
                            type="button"
                            className="outline-button"
                            onClick={async () => {
                              const r = await onDecideReopen(ticket.id, false, reopenDecisionNote.trim());
                              if (r?.ok) setReopenDecisionNote("");
                            }}
                          >
                            Decline Reopen
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
              </section>

              {isAdmin && (
                <section className="ticket-box">
                  <h3>Priority & Operations Staff assignment</h3>
                <div className="admin-meta-controls">
                  <label>
                    Assigned priority (Suggested: {suggestedPrio})
                    <select
                      value={ticket.priority}
                      onChange={async (e) =>
                        await onUpdateTicketMeta(ticket.id, { priority: e.target.value })
                      }
                    >
                      {PRIORITY_LEVELS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Search & assign eligible Operations Staff
                    <input
                      value={staffSearch}
                      onChange={(e) => setStaffSearch(e.target.value)}
                      placeholder="Filter by name, employee ID, designation, dept, or lab..."
                    />
                  </label>
                  <label>
                    Eligible technical personnel ({filteredStaff.length})
                    <div className="inline-assign-row">
                      <select
                        value={selectedAssigneeId}
                        onChange={(e) => setSelectedAssigneeId(e.target.value)}
                        disabled={staffLoading}
                      >
                        <option value="">
                          {staffLoading
                            ? "Loading eligible Operations Staff..."
                            : "Select active Operations Staff..."}
                        </option>
                        {filteredStaff.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.fullName} ({s.employeeId || s.internalUserId}) · {s.designation} · {s.department}
                            {s.assignedResources?.length ? ` · [${s.assignedResources.join(", ")}]` : ""}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="row-button"
                        disabled={!selectedAssigneeId || selectedAssigneeId === ticket.assignedToUserId}
                        onClick={async () => {
                          if (!selectedAssigneeId) return;
                          await onAssignTicket?.(ticket.id, selectedAssigneeId);
                        }}
                      >
                        {ticket.assignedToUserId ? "Reassign" : "Assign"}
                      </button>
                    </div>
                  </label>
                  <label>
                    Link related ticket
                    <div className="inline-assign-row">
                      <select
                        value={linkTicketId}
                        onChange={(e) => setLinkTicketId(e.target.value)}
                      >
                        <option value="">Select ticket...</option>
                        {allTickets
                          .filter(
                            (t) =>
                              t.id !== ticket.id &&
                              !(ticket.linkedTicketIds || []).includes(t.id),
                          )
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.id} · {t.title}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        className="row-button"
                        disabled={!linkTicketId}
                        onClick={async () => {
                          const r = await onUpdateTicketMeta(ticket.id, {
                            linkedTicketIds: [
                              ...(ticket.linkedTicketIds || []),
                              linkTicketId,
                            ],
                          });
                          if (r?.ok) setLinkTicketId("");
                        }}
                      >
                        <Link2 size={12} /> Link
                      </button>
                    </div>
                  </label>
                    {ticket.linkedTicketIds?.length > 0 && (
                      <small className="linked-tickets-line">
                        Linked: {ticket.linkedTicketIds.join(", ")}
                      </small>
                    )}
                  </div>
                </section>
              )}

              {/* Computer Inventory Integration */}
              {isAdmin && linkedPc && (
                <section className="ticket-box">
                  <div className="box-head-inline">
                    <h3>Computer inventory link</h3>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => {
                        onClose();
                        onNavigate("labs", linkedLab.id);
                      }}
                    >
                      Open Lab Monitor →
                    </button>
                  </div>
                  <p className="asset-status-line">
                    {linkedPc.hostname} (Seat {linkedPc.seat}) · Current status:{" "}
                    <strong>{linkedPc.status}</strong>
                  </p>
                  {otherUnresolvedForPc.length > 0 && (
                    <p className="asset-warn-note">
                      {otherUnresolvedForPc.length} other unresolved ticket(s) exist for this PC ({otherUnresolvedForPc.map((t) => t.id).join(", ")}). Do not mark Available until all are verified.
                    </p>
                  )}
                  <div className="asset-confirm-box">
                    <select
                      value={confirmAssetStatus}
                      onChange={(e) => {
                        setConfirmAssetStatus(e.target.value);
                        setAssetConfirmChecked(false);
                      }}
                    >
                      <option value="">Update PC status...</option>
                      {["Needs check", "Under maintenance", "Offline", "Available"].map(
                        (s) => (
                          <option
                            key={s}
                            value={s}
                            disabled={
                              s === "Available" && otherUnresolvedForPc.length > 0
                            }
                          >
                            {s}
                            {s === "Available" && otherUnresolvedForPc.length > 0
                              ? " (blocked: unresolved tickets)"
                              : ""}
                          </option>
                        ),
                      )}
                    </select>
                    {confirmAssetStatus && (
                      <>
                        <label className="confirm-check-row">
                          <input
                            type="checkbox"
                            checked={assetConfirmChecked}
                            onChange={(e) => setAssetConfirmChecked(e.target.checked)}
                          />
                          <span>
                            Confirm changing {linkedPc.hostname} to "{confirmAssetStatus}".
                          </span>
                        </label>
                        <button
                          type="button"
                          className="primary-button"
                          disabled={!assetConfirmChecked}
                          onClick={async () => {
                            await onUpdatePcStatusFromTicket(
                              linkedLab.id,
                              linkedPc.id,
                              confirmAssetStatus,
                              { ticketId: ticket.id },
                            );
                            setConfirmAssetStatus("");
                            setAssetConfirmChecked(false);
                          }}
                        >
                          Apply PC Status
                        </button>
                      </>
                    )}
                  </div>
                  {pcHistory.length > 0 && (
                    <div className="mini-pc-hist">
                      <strong>Recent PC history:</strong>
                      {pcHistory.map((h) => (
                        <small key={h.id}>
                          {h.action} ({h.previousStatus || "—"} → {h.newStatus || "—"})
                        </small>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Server Room & Timetable Integration */}
              {(linkedServer || linkedDevice || upcomingLabSessions.length > 0) && (
                <section className="ticket-box">
                  <div className="box-head-inline">
                    <h3>Infrastructure & timetable</h3>
                    <div className="inline-links-pair">
                      {(linkedServer || linkedDevice) && (
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => {
                            onClose();
                            onNavigate("serverroom");
                          }}
                        >
                          Server Room →
                        </button>
                      )}
                      {ticket.labId && (
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => {
                            onClose();
                            onNavigate("allocations");
                          }}
                        >
                          Timetable →
                        </button>
                      )}
                    </div>
                  </div>
                  {linkedServer && (
                    <p className="asset-status-line">
                      Server: {linkedServer.name} ({linkedServer.status})
                    </p>
                  )}
                  {linkedDevice && (
                    <p className="asset-status-line">
                      Network device: {linkedDevice.name} ({linkedDevice.status})
                    </p>
                  )}
                  {infraImpact && (
                    <div className="lab-deactivation-warning">
                      <strong>Derived Dependency Analysis (Topology)</strong>
                      <span>
                        Potentially affected labs: {infraImpact.affectedLabs.length} (
                        {infraImpact.affectedPcCount} PCs) · Upcoming sessions:{" "}
                        {infraImpact.upcomingSessions.length}
                      </span>
                      {infraImpact.affectedLabs.length > 0 && (
                        <small>
                          Labs: {infraImpact.affectedLabs.map((l) => l.name).join(", ")}. Downstream PCs & timetables are preserved unchanged.
                        </small>
                      )}
                    </div>
                  )}
                  {upcomingLabSessions.length > 0 && (
                    <div className="affected-sessions-mini">
                      <strong>Upcoming sessions in {linkedLab?.name}:</strong>
                      <ul>
                        {upcomingLabSessions.slice(0, 3).map((s) => (
                          <li key={s.id}>
                            {s.date} {s.start}–{s.end} · {s.subject} ({s.faculty})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}

              {/* Internal Technical Notes (Admin & Authorized Technical Personnel) */}
              {canOperateTickets && <section className="ticket-box admin-notes-box">
                <h3>
                  <Lock size={13} /> Internal technical notes (hidden from Faculty/Students)
                </h3>
                <div className="ticket-comments-list">
                  {ticket.internalNotes?.length ? (
                    ticket.internalNotes.map((n) => (
                      <div className="ticket-comment-item internal" key={n.id}>
                        <div className="comment-head">
                          <strong>{n.authorName}</strong>
                          <time>{new Date(n.timestamp).toLocaleString("en-IN")}</time>
                        </div>
                        <p>{n.text}</p>
                      </div>
                    ))
                  ) : (
                    <small className="muted-text">No internal notes yet.</small>
                  )}
                </div>
                <form
                  className="inline-comment-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!noteText.trim()) return;
                    const res = await onAddInternalNote(ticket.id, noteText.trim());
                    if (res?.ok) setNoteText("");
                  }}
                >
                  <input
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Add internal investigation note..."
                  />
                  <button type="submit" className="outline-button">
                    Save Note
                  </button>
                </form>
              </section>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MaintenancePage({
  currentUser,
  tickets,
  labs,
  allocations,
  infraState,
  inventoryHistory,
  initialAsset = null,
  selectedTicketId = null,
  onClearInitialSelection,
  onCreateTicket,
  onTransitionStatus,
  onAssignTicket,
  onUpdateTicketMeta,
  onAddComment,
  onAddInternalNote,
  onRequestReopen,
  onDecideReopen,
  onUpdatePcStatusFromTicket,
  onNavigate,
  onNotify,
}) {
  const isAdmin = currentUser.role === "admin";
  const isStaff = currentUser.role === "staff";
  const staffPerms = useMemo(() => new Set(currentUser.permissions || []), [currentUser.permissions]);
  const canManageTickets = isAdmin || (isStaff && staffPerms.has("tickets.view"));
  const isVisitor = currentUser.role === "visitor";

  const [adminTab, setAdminTab] = useState("tickets"); // 'tickets' | 'reports' | 'history'
  const [reportModalOpen, setReportModalOpen] = useState(Boolean(initialAsset));
  const [activeTicketId, setActiveTicketId] = useState(selectedTicketId);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [deptFilter, setDeptFilter] = useState("All");
  const [labFilter, setLabFilter] = useState("All");
  const [roleFilter, setRoleFilter] = useState("All");
  const [assigneeFilter, setAssigneeFilter] = useState("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState("newest");

  // History sub-tab filter
  const [historyAssetFilter, setHistoryAssetFilter] = useState("All");

  // Role-scoped visible tickets
  const visibleBaseTickets = useMemo(() => {
    if (isVisitor) return [];
    if (isAdmin || canManageTickets) return tickets;
    return tickets
      .map((t) => sanitizeTicketForRole(t, currentUser, { labs }))
      .filter(Boolean);
  }, [isVisitor, isAdmin, canManageTickets, tickets, currentUser, labs]);

  const adminStats = useMemo(() => {
    if (!isAdmin) return null;
    const pcUnderMaint = labs.reduce(
      (sum, l) =>
        sum +
        l.workstations.filter(
          (pc) => pc.status === "Under maintenance" || pc.status === "Needs check",
        ).length,
      0,
    );
    const infraUnderMaint = [
      ...(infraState?.servers || []),
      ...(infraState?.networkDevices || []),
    ].filter(
      (d) => d.status === "Under maintenance" || d.status === "Offline",
    ).length;
    const affectedLabIds = new Set(
      tickets.filter((t) => isTicketUnresolved(t) && t.labId).map((t) => t.labId),
    );
    return {
      total: tickets.length,
      open: tickets.filter((t) => t.status === "Open" || t.status === "Reopened").length,
      inProgress: tickets.filter((t) => t.status === "In progress").length,
      resolved: tickets.filter(
        (t) => t.status === "Resolved" || t.status === "Closed",
      ).length,
      critical: tickets.filter(
        (t) => t.priority === "Critical" && isTicketUnresolved(t),
      ).length,
      pcUnderMaint,
      infraUnderMaint,
      affectedLabsCount: affectedLabIds.size,
    };
  }, [isAdmin, tickets, labs, infraState]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = visibleBaseTickets.filter((t) => {
      if (statusFilter === "PENDING") {
        if (!isTicketUnresolved(t)) return false;
      } else if (statusFilter !== "All" && t.status !== statusFilter) {
        return false;
      }
      if (isAdmin && priorityFilter !== "All" && t.priority !== priorityFilter) {
        return false;
      }
      if (categoryFilter !== "All" && t.category !== categoryFilter) {
        return false;
      }
      if (isAdmin && deptFilter !== "All" && t.department !== deptFilter) {
        return false;
      }
      if (labFilter !== "All" && t.labId !== labFilter) {
        return false;
      }
      if (isAdmin && roleFilter !== "All" && t.reporterRole !== roleFilter) {
        return false;
      }
      if (isAdmin && assigneeFilter !== "All" && (t.assignedTo || "Unassigned") !== assigneeFilter) {
        return false;
      }
      if (dateFrom || dateTo) {
        const createdLocal = getLocalDateString(new Date(t.createdAt));
        if (dateFrom && createdLocal < dateFrom) return false;
        if (dateTo && createdLocal > dateTo) return false;
      }
      if (!q) return true;
      const lab = labs.find((l) => l.id === t.labId);
      const pc = lab?.workstations?.find((w) => w.id === t.computerId);
      const devName =
        isAdmin &&
        ([...(infraState?.servers || []), ...(infraState?.networkDevices || [])].find(
          (d) => d.id === t.serverId || d.id === t.networkDeviceId,
        )?.name || "");
      const hay = `${t.id} ${t.title} ${t.category} ${lab?.name || ""} ${
        isAdmin ? pc?.hostname || "" : ""
      } ${t.computerSeat ? `seat ${t.computerSeat}` : ""} ${devName} ${
        t.reportedByName
      }`.toLowerCase();
      return hay.includes(q);
    });

    list.sort((a, b) => {
      if (sortBy === "oldest") return a.createdAt.localeCompare(b.createdAt);
      if (sortBy === "updated") return b.updatedAt.localeCompare(a.updatedAt);
      if (sortBy === "priority" && isAdmin) {
        return (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0);
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
    return list;
  }, [
    visibleBaseTickets,
    searchQuery,
    statusFilter,
    priorityFilter,
    categoryFilter,
    deptFilter,
    labFilter,
    roleFilter,
    assigneeFilter,
    dateFrom,
    dateTo,
    sortBy,
    isAdmin,
    labs,
    infraState,
  ]);

  const reportData = useMemo(
    () => (isAdmin ? computeMaintenanceReport(tickets, { labs }) : null),
    [isAdmin, tickets, labs],
  );

  const activeTicket = useMemo(() => {
    const id = activeTicketId || selectedTicketId;
    if (!id) return null;
    return visibleBaseTickets.find((t) => t.id === id) || null;
  }, [activeTicketId, selectedTicketId, visibleBaseTickets]);

  if (isVisitor) {
    return (
      <div className="page-content">
        <div className="panel empty-state">
          <ShieldAlert size={22} />
          <strong>Maintenance access restricted</strong>
          <span>
            Public visitors cannot access internal campus maintenance records.
          </span>
        </div>
      </div>
    );
  }

  const allDepartments = Array.from(
    new Set(tickets.map((t) => t.department).filter(Boolean)),
  );
  const allAssignees = Array.from(
    new Set(tickets.map((t) => t.assignedTo || "Unassigned")),
  );
  const allCategories = Array.from(
    new Set(visibleBaseTickets.map((t) => t.category)),
  );

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            {isAdmin ? "IT operations / maintenance" : "Issue reporting & tracking"}
          </span>
          <h1>{isAdmin ? "Maintenance & issue management" : "Report issues & my tickets"}</h1>
          <p>
            {isAdmin
              ? "Investigate reported issues, link campus assets, manage priorities, and track resolutions."
              : `Logged in as ${currentUser.name} (${currentUser.id}). Only your own submitted issues are shown.`}
          </p>
        </div>
        <button
          type="button"
          className="primary-button"
          onClick={() => setReportModalOpen(true)}
        >
          <Plus size={15} />
          {isAdmin ? "Create Maintenance Ticket" : "Report an Issue"}
        </button>
      </div>

      {/* ADMIN TABS */}
      {isAdmin && (
        <div className="sr-tabs" role="tablist" aria-label="Maintenance views">
          <button
            type="button"
            role="tab"
            aria-selected={adminTab === "tickets"}
            className={`sr-tab ${adminTab === "tickets" ? "active" : ""}`}
            onClick={() => setAdminTab("tickets")}
          >
            <ClipboardList size={15} /> Tickets & Triage
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={adminTab === "reports"}
            className={`sr-tab ${adminTab === "reports" ? "active" : ""}`}
            onClick={() => setAdminTab("reports")}
          >
            <BarChart3 size={15} /> Reports & Analytics
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={adminTab === "history"}
            className={`sr-tab ${adminTab === "history" ? "active" : ""}`}
            onClick={() => setAdminTab("history")}
          >
            <History size={15} /> Maintenance History
          </button>
        </div>
      )}

      {/* ADMIN DASHBOARD CARDS & QUICK ACTIONS */}
      {isAdmin && adminTab === "tickets" && adminStats && (
        <div className="sr-section-stack">
          <div className="sr-kpi-grid">
            <article className="panel sr-kpi-card">
              <span>Total issues</span>
              <strong>{adminStats.total}</strong>
              <small>All recorded tickets</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Open / Reopened</span>
              <strong>{adminStats.open}</strong>
              <small>Awaiting triage</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>In progress</span>
              <strong>{adminStats.inProgress}</strong>
              <small>Active work</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Resolved / Closed</span>
              <strong>{adminStats.resolved}</strong>
              <small>Completed</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Critical issues</span>
              <strong>{adminStats.critical}</strong>
              <small>Unresolved critical</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>PCs needing check / maint.</span>
              <strong>{adminStats.pcUnderMaint}</strong>
              <small>From Lab Inventory</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Infra under maintenance</span>
              <strong>{adminStats.infraUnderMaint}</strong>
              <small>Servers & network devices</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Labs affected by tickets</span>
              <strong>{adminStats.affectedLabsCount}</strong>
              <small>With unresolved issues</small>
            </article>
          </div>

          <section className="panel">
            <div className="sr-quick-buttons">
              <button
                type="button"
                className="primary-button"
                onClick={() => setReportModalOpen(true)}
              >
                <Plus size={14} /> Create maintenance ticket
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => {
                  setStatusFilter("PENDING");
                  setPriorityFilter("All");
                }}
              >
                View pending issues
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => {
                  setStatusFilter("PENDING");
                  setPriorityFilter("Critical");
                }}
              >
                View critical issues
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => onNavigate("labs")}
              >
                View affected laboratories <ArrowRight size={13} />
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => setAdminTab("history")}
              >
                View maintenance history
              </button>
            </div>
          </section>
        </div>
      )}

      {/* FACULTY / STUDENT SUMMARY */}
      {!isAdmin && (
        <div className="summary-strip lab-summary">
          <div>
            <span>My submitted issues</span>
            <strong>{visibleBaseTickets.length}</strong>
          </div>
          <div>
            <span>Open / Pending</span>
            <strong>
              {visibleBaseTickets.filter((t) => isTicketUnresolved(t)).length}
            </strong>
          </div>
          <div>
            <span>Resolved / Closed</span>
            <strong>
              {
                visibleBaseTickets.filter(
                  (t) => t.status === "Resolved" || t.status === "Closed",
                ).length
              }
            </strong>
          </div>
          <div>
            <span>Profile ID</span>
            <strong>{currentUser.id}</strong>
          </div>
        </div>
      )}

      {/* TICKETS LIST & FILTER TOOLBAR */}
      {(!isAdmin || adminTab === "tickets") && (
        <section className="panel sr-section-stack" style={{ marginTop: "13px" }}>
          <div className="pc-toolbar">
            <label className="pc-search-box">
              <Search size={14} />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAdmin
                    ? "Search ID, title, lab, PC hostname/seat, device, reporter..."
                    : "Search ticket ID, title, lab, seat..."
                }
                aria-label="Search tickets"
              />
            </label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="All">All statuses</option>
              <option value="PENDING">Unresolved / Pending</option>
              {TICKET_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            {isAdmin && (
              <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
                <option value="All">All priorities</option>
                {PRIORITY_LEVELS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            )}
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="All">All categories</option>
              {allCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select value={labFilter} onChange={(e) => setLabFilter(e.target.value)}>
              <option value="All">All laboratories</option>
              {labs.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            {isAdmin && (
              <>
                <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
                  <option value="All">All departments</option>
                  {allDepartments.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                  <option value="All">All reporter roles</option>
                  <option value="admin">Administrator</option>
                  <option value="faculty">Faculty</option>
                  <option value="student">Student</option>
                  <option value="legacy">Legacy</option>
                </select>
                <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
                  <option value="All">All assignees</option>
                  {allAssignees.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  title="Created from date"
                />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  title="Created to date"
                />
              </>
            )}
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="newest">Sort: Newest first</option>
              <option value="oldest">Sort: Oldest first</option>
              <option value="updated">Sort: Recently updated</option>
              {isAdmin && <option value="priority">Sort: Highest priority</option>}
            </select>
          </div>

          <div className="table-scroll">
            <table className="pc-inventory-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Category</th>
                  <th>Location / Asset</th>
                  {isAdmin && <th>Reporter</th>}
                  {isAdmin && <th>Priority</th>}
                  <th>Status</th>
                  <th>Updated</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredTickets.map((t) => {
                  const lab = labs.find((l) => l.id === t.labId);
                  const pc = lab?.workstations?.find((w) => w.id === t.computerId);
                  return (
                    <tr key={t.id}>
                      <td>
                        <strong>{t.title}</strong>
                        <small>{t.id}</small>
                      </td>
                      <td>{t.category}</td>
                      <td>
                        {isAdmin
                          ? [
                              lab?.name,
                              pc ? `${pc.hostname} (Seat ${pc.seat})` : "",
                              t.serverId || t.networkDeviceId || t.rackId,
                              t.roomRef,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Campus"
                          : t.publicAssetLabel}
                      </td>
                      {isAdmin && (
                        <td>
                          {t.reportedByName}
                          <small>{t.reporterRole}</small>
                        </td>
                      )}
                      {isAdmin && (
                        <td>
                          <span className={priorityBadgeClass(t.priority)}>
                            {t.priority}
                          </span>
                        </td>
                      )}
                      <td>
                        <span className={statusBadgeClass(t.status)}>{t.status}</span>
                      </td>
                      <td>{new Date(t.updatedAt).toLocaleDateString("en-IN")}</td>
                      <td>
                        <button
                          type="button"
                          className="row-button"
                          onClick={() => setActiveTicketId(t.id)}
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!filteredTickets.length && (
              <div className="empty-state">
                <Wrench size={20} />
                <strong>No maintenance tickets found</strong>
                <span>
                  {isAdmin
                    ? "Adjust filters or create a new maintenance ticket."
                    : "You have no matching reported issues. Click 'Report an Issue' to submit one."}
                </span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ADMIN REPORTS & ANALYTICS */}
      {isAdmin && adminTab === "reports" && reportData && (
        <div className="sr-section-stack">
          <section className="panel">
            <div className="panel-heading pc-inventory-head">
              <div>
                <span className="eyebrow">Operational metrics</span>
                <h2>Maintenance reports</h2>
              </div>
              <button
                type="button"
                className="outline-button"
                disabled={tickets.length === 0}
                onClick={() => {
                  downloadCsv(
                    `i2it-maintenance-tickets-${getLocalDateString()}.csv`,
                    generateTicketsCsv(tickets, { labs }),
                  );
                  onNotify?.(`Exported ${tickets.length} maintenance ticket(s).`);
                }}
              >
                <Download size={14} /> Export Tickets CSV
              </button>
            </div>
            <div className="sr-kpi-grid">
              <article className="panel sr-kpi-card">
                <span>Total reported</span>
                <strong>{reportData.total}</strong>
              </article>
              <article className="panel sr-kpi-card">
                <span>Resolved / Closed</span>
                <strong>{reportData.resolved}</strong>
              </article>
              <article className="panel sr-kpi-card">
                <span>Unresolved</span>
                <strong>{reportData.unresolved}</strong>
              </article>
              <article className="panel sr-kpi-card">
                <span>Avg resolution time</span>
                <strong>
                  {reportData.avgResolutionHours !== null
                    ? `${reportData.avgResolutionHours} hrs`
                    : "Insufficient data"}
                </strong>
                <small>
                  Based on {reportData.resolvedTimestampCount} resolved ticket(s)
                </small>
              </article>
            </div>
          </section>

          <div className="sr-two-col">
            <section className="panel">
              <h3>Issues by category</h3>
              {reportData.byCategory.length ? (
                <ul className="report-breakdown-list">
                  {reportData.byCategory.map(([cat, count]) => (
                    <li key={cat}>
                      <span>{cat}</span>
                      <strong>{count}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="empty-inline">No category data yet.</div>
              )}
            </section>
            <section className="panel">
              <h3>Issues by laboratory & priority</h3>
              {reportData.byLab.length ? (
                <ul className="report-breakdown-list">
                  {reportData.byLab.map(([labName, count]) => (
                    <li key={labName}>
                      <span>{labName}</span>
                      <strong>{count}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="empty-inline">No laboratory-linked tickets yet.</div>
              )}
              <div className="report-priority-row">
                {reportData.byPriority.map(([p, c]) => (
                  <span key={p} className={priorityBadgeClass(p)}>
                    {p}: {c}
                  </span>
                ))}
              </div>
              {reportData.frequentAssets.length > 0 && (
                <div className="report-frequent-box">
                  <strong>Frequently reported assets</strong>
                  {reportData.frequentAssets.map((a) => (
                    <small key={a.asset}>
                      {a.asset} — {a.count} ticket(s)
                    </small>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ADMIN MAINTENANCE HISTORY */}
      {isAdmin && adminTab === "history" && (
        <section className="panel sr-section-stack">
          <div className="panel-heading pc-inventory-head">
            <div>
              <span className="eyebrow">Unified local history</span>
              <h2>Asset & ticket maintenance history</h2>
            </div>
            <select
              value={historyAssetFilter}
              onChange={(e) => setHistoryAssetFilter(e.target.value)}
            >
              <option value="All">All maintenance & asset history</option>
              <option value="tickets">Maintenance tickets only</option>
              <option value="pcs">Individual computers</option>
              <option value="labs">Laboratories</option>
              <option value="infra">Servers, network devices & racks</option>
            </select>
          </div>
          <div className="history-banner-note">
            <ShieldAlert size={14} />
            <span>
              Database-backed operational history stored in SQL Server AuditHistoryEntries.
            </span>
          </div>
          <div className="history-list-scroll">
            {inventoryHistory
              .filter((entry) => {
                if (historyAssetFilter === "tickets") return entry.scope === "maintenance";
                if (historyAssetFilter === "pcs") return Boolean(entry.pcId) && entry.labId !== "SERVER-ROOM";
                if (historyAssetFilter === "labs") return Boolean(entry.labId) && entry.labId !== "SERVER-ROOM";
                if (historyAssetFilter === "infra") return entry.labId === "SERVER-ROOM";
                return true;
              })
              .map((entry) => (
                <div className="history-item-row" key={entry.id}>
                  <div className="history-item-top">
                    <strong>{entry.action}</strong>
                    <time>{new Date(entry.timestamp).toLocaleString("en-IN")}</time>
                  </div>
                  <div className="history-item-meta">
                    <span>{entry.labName}</span>
                    {entry.pcHostname && <span> · {entry.pcHostname}</span>}
                    <span> · By {entry.actor}</span>
                  </div>
                  {(entry.previousStatus || entry.newStatus) && (
                    <div className="history-status-diff">
                      {entry.previousStatus || "—"} → <strong>{entry.newStatus}</strong>
                    </div>
                  )}
                  {entry.remarks && <p>Remarks: {entry.remarks}</p>}
                  {entry.details && <p>{entry.details}</p>}
                </div>
              ))}
          </div>
        </section>
      )}

      {reportModalOpen && (
        <ReportIssueModal
          currentUser={currentUser}
          labs={labs}
          allocations={allocations}
          infraState={infraState}
          tickets={tickets}
          initialAsset={initialAsset}
          onClose={() => {
            setReportModalOpen(false);
            onClearInitialSelection?.();
          }}
          onCreateTicket={async (draft) => {
            const res = await onCreateTicket(draft);
            if (res?.ok) {
              setReportModalOpen(false);
              onClearInitialSelection?.();
            }
            return res;
          }}
        />
      )}

      {activeTicket && (
        <TicketDetailModal
          key={`${activeTicket.id}-${activeTicket.assignedToUserId || ""}`}
          ticket={activeTicket}
          currentUser={currentUser}
          labs={labs}
          allocations={allocations}
          infraState={infraState}
          allTickets={tickets}
          inventoryHistory={inventoryHistory}
          onClose={() => {
            setActiveTicketId(null);
            onClearInitialSelection?.();
          }}
          onTransitionStatus={onTransitionStatus}
          onAssignTicket={onAssignTicket}
          onUpdateTicketMeta={onUpdateTicketMeta}
          onAddComment={onAddComment}
          onAddInternalNote={onAddInternalNote}
          onRequestReopen={onRequestReopen}
          onDecideReopen={onDecideReopen}
          onUpdatePcStatusFromTicket={onUpdatePcStatusFromTicket}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}
