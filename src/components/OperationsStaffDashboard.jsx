import {
  Activity,
  Building2,
  CalendarDays,
  CheckCircle2,
  Computer,
  Network,
  Server,
  ShieldAlert,
  UserCheck,
  Wrench,
} from "lucide-react";

export default function OperationsStaffDashboard({
  currentUser,
  labs = [],
  infraState = null,
  tickets = [],
  allocations = [],
  onNavigate,
  onOpenTicket,
}) {
  const perms = new Set(currentUser.permissions || []);
  const staffProfile = currentUser.operationsStaffProfile || {};
  const assignments = currentUser.resourceAssignments || [];

  const canLabs = perms.has("labs.view");
  const canEditPcs =
    perms.has("pcs.edit") || perms.has("pcs.status") || perms.has("pcs.ip.change") || perms.has("pcs.add");
  const canServers = perms.has("servers.view");
  const canNetwork = perms.has("network.view") || perms.has("topology.view");
  const canTickets = perms.has("tickets.view");
  const canUpdateTickets = perms.has("tickets.update") || perms.has("tickets.resolve");
  const canSchedules = perms.has("schedules.view");

  const pendingTickets = tickets.filter((t) =>
    ["Open", "Acknowledged", "Reopened"].includes(t.status),
  );
  const inProgressTickets = tickets.filter((t) =>
    ["In progress", "On hold"].includes(t.status),
  );
  const resolvedTickets = tickets.filter((t) =>
    ["Resolved", "Closed"].includes(t.status),
  );

  const pcTotal = labs.reduce((sum, l) => sum + (l.workstations?.length || 0), 0);
  const pcsNeedingMaintenance = labs.reduce(
    (sum, l) =>
      sum +
      (l.workstations || []).filter((w) =>
        ["Needs check", "Under maintenance", "Offline"].includes(w.status),
      ).length,
    0,
  );

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Operations Staff Workspace · {currentUser.internalUserId}</span>
          <h1>{currentUser.fullName}</h1>
          <p>
            Designation: {staffProfile.assignedDesignation || staffProfile.requestedDesignation || "Assigned Technical Staff"} · Department: {currentUser.department}
          </p>
        </div>
      </div>

      <div className="sr-kpi-grid">
        {canLabs && (
          <article className="panel sr-kpi-card">
            <span>Assigned Laboratories</span>
            <strong>{labs.length}</strong>
            <small>{pcTotal} assigned workstations</small>
          </article>
        )}
        {canLabs && (
          <article className="panel sr-kpi-card">
            <span>Computers Requiring Maintenance</span>
            <strong>{pcsNeedingMaintenance}</strong>
            <small>Needs check / Under maintenance / Offline</small>
          </article>
        )}
        {canTickets && (
          <article className="panel sr-kpi-card">
            <span>Pending Maintenance Tickets</span>
            <strong>{pendingTickets.length}</strong>
            <small>Open / Acknowledged / Reopened</small>
          </article>
        )}
        {canTickets && (
          <article className="panel sr-kpi-card">
            <span>In-Progress Tickets</span>
            <strong>{inProgressTickets.length}</strong>
            <small>{resolvedTickets.length} recently resolved / closed</small>
          </article>
        )}
        {(canServers || canNetwork) && infraState && (
          <article className="panel sr-kpi-card">
            <span>Assigned Infrastructure</span>
            <strong>
              {(infraState.servers?.length || 0) + (infraState.networkDevices?.length || 0)}
            </strong>
            <small>
              {infraState.servers?.length || 0} servers · {infraState.networkDevices?.length || 0} network devices
            </small>
          </article>
        )}
        <article className="panel sr-kpi-card">
          <span>Active Permissions</span>
          <strong>{perms.size}</strong>
          <small>{assignments.length} explicit resource assignment(s)</small>
        </article>
      </div>

      {perms.size === 0 && (
        <div className="panel empty-state">
          <ShieldAlert size={22} />
          <strong>No operational permissions assigned yet</strong>
          <span>Ask the Campus Administrator to assign permissions and laboratory/infrastructure resources to your account.</span>
        </div>
      )}

      <div className="sr-two-col">
        <section className="panel sr-section-stack">
          <div>
            <span className="eyebrow">Permitted quick navigation</span>
            <h2>Technical Operations Actions</h2>
          </div>
          <div className="staff-quick-grid">
            {canLabs && (
              <button type="button" className="outline-button" onClick={() => onNavigate("labs")}>
                <Building2 size={15} /> Manage Assigned Laboratories
              </button>
            )}
            {canLabs && canEditPcs && (
              <button type="button" className="outline-button" onClick={() => onNavigate("labs")}>
                <Computer size={15} /> Update Computer Information
              </button>
            )}
            {canTickets && (
              <button type="button" className="outline-button" onClick={() => onNavigate("maintenance")}>
                <Wrench size={15} /> View Assigned Tickets ({tickets.length})
              </button>
            )}
            {canTickets && canUpdateTickets && (
              <button type="button" className="outline-button" onClick={() => onNavigate("maintenance")}>
                <CheckCircle2 size={15} /> Update Status &amp; Technical Notes
              </button>
            )}
            {(canServers || canNetwork) && (
              <button type="button" className="outline-button" onClick={() => onNavigate("serverroom")}>
                <Server size={15} /> Assigned Server &amp; Network Infra
              </button>
            )}
            {canSchedules && (
              <button type="button" className="outline-button" onClick={() => onNavigate("allocations")}>
                <CalendarDays size={15} /> Assigned Lab Schedules ({allocations.length})
              </button>
            )}
            <button type="button" className="outline-button" onClick={() => onNavigate("profile")}>
              <UserCheck size={15} /> My Profile &amp; Permissions
            </button>
          </div>
        </section>

        <section className="panel sr-section-stack">
          <div>
            <span className="eyebrow">Backend-enforced scope</span>
            <h2>Assigned Resources &amp; Permissions</h2>
          </div>
          <div className="config-list">
            {assignments.map((a, idx) => (
              <div className="config-row" key={`${a.resourceType}-${a.resourceId}-${idx}`}>
                <span>
                  {a.resourceType === "Laboratory" ? <Building2 size={13} /> : <Network size={13} />}{" "}
                  <strong>{a.resourceType}</strong>
                </span>
                <code>{a.resourceId}</code>
              </div>
            ))}
            {assignments.length === 0 && (
              <div className="empty-inline">No specific resource assignments attached.</div>
            )}
          </div>
          <div className="staff-perm-tags">
            {Array.from(perms).map((code) => (
              <span className="tt-series-tag" key={code}>
                <Activity size={10} /> {code}
              </span>
            ))}
          </div>
        </section>
      </div>

      {canTickets && (
        <div className="sr-two-col" style={{ marginTop: 14 }}>
          <section className="panel sr-section-stack">
            <div className="panel-heading" style={{ marginBottom: 0 }}>
              <div>
                <span className="eyebrow">Active technical queue</span>
                <h2>Assigned Open &amp; In-Progress Tickets</h2>
              </div>
              <button type="button" className="text-link" onClick={() => onNavigate("maintenance")}>
                Open Queue →
              </button>
            </div>
            {[...pendingTickets, ...inProgressTickets].length > 0 ? (
              <div className="config-list">
                {[...pendingTickets, ...inProgressTickets].slice(0, 5).map((t) => (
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
                        {t.id} · {t.labId || t.category} · Priority: {t.priority}
                      </small>
                    </div>
                    <span className="tt-series-tag">{t.status}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty-inline">No pending or in-progress maintenance tickets assigned.</div>
            )}
          </section>

          <section className="panel sr-section-stack">
            <div className="panel-heading" style={{ marginBottom: 0 }}>
              <div>
                <span className="eyebrow">Completed work</span>
                <h2>Recently Resolved Issues</h2>
              </div>
            </div>
            {resolvedTickets.length > 0 ? (
              <div className="config-list">
                {resolvedTickets.slice(0, 5).map((t) => (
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
              <div className="empty-inline">No resolved maintenance tickets in your scope yet.</div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
