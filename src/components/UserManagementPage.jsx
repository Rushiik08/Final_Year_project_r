import { useEffect, useMemo, useState } from "react";
import {
  Ban,
  Check,
  Copy,
  Download,
  History,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { ACADEMIC_YEAR_LEVELS } from "../data/academicConfig.js";
import { apiRequest } from "../utils/apiClient.js";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "invitations", label: "Registration Links" },
  { id: "pending", label: "Pending Approvals" },
  { id: "all", label: "All Users" },
  { id: "faculty", label: "Faculty Management" },
  { id: "students", label: "Student Management" },
  { id: "staff", label: "Operations Staff" },
  { id: "roles", label: "Roles & Permissions" },
  { id: "suspended", label: "Suspended Accounts" },
  { id: "history", label: "Access History" },
];

export default function UserManagementPage({
  academicConfig,
  labs = [],
  infraState = null,
  initialTab = "overview",
  onMigrateLocalSnapshot,
  onNotify,
}) {
  const [activeTab, setActiveTab] = useState(initialTab || "overview");
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [permCatalog, setPermCatalog] = useState({ definitions: [], templates: [] });
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQ, setSearchQ] = useState("");
  const [deptFilter, setDeptFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  // Invite generation form
  const [invRole, setInvRole] = useState("Student");
  const [invDept, setInvDept] = useState("");
  const [invYear, setInvYear] = useState("");
  const [invDiv, setInvDiv] = useState("");
  const [invBatch, setInvBatch] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invDesignation, setInvDesignation] = useState("");
  const [invMaxUses, setInvMaxUses] = useState(1);
  const [invDays, setInvDays] = useState(14);
  const [createdTokenInfo, setCreatedTokenInfo] = useState(null);
  const [invAppsModal, setInvAppsModal] = useState(null);

  // Selected user for review / approval / permission editing / password reset
  const [selectedUserDetail, setSelectedUserDetail] = useState(null);
  const [actionModal, setActionModal] = useState(null); // { mode: 'approve'|'reject'|'correction'|'suspend'|'access'|'resetpw', user }
  const [reasonText, setReasonText] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [selectedPermCodes, setSelectedPermCodes] = useState([]);
  const [selectedResources, setSelectedResources] = useState([]); // [{ resourceType, resourceId }]
  const [assignedDesignation, setAssignedDesignation] = useState("");
  const [approvalDept, setApprovalDept] = useState("");
  const [approvalYear, setApprovalYear] = useState("");
  const [approvalDiv, setApprovalDiv] = useState("");
  const [approvalBatch, setApprovalBatch] = useState("");

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, usrList, invList, cat, logs] = await Promise.all([
        apiRequest("/api/users/overview"),
        apiRequest("/api/users"),
        apiRequest("/api/invitations"),
        apiRequest("/api/users/permissions-catalog"),
        apiRequest("/api/users/audit-history"),
      ]);
      setOverview(ov);
      setUsers(usrList);
      setInvitations(invList);
      setPermCatalog(cat);
      setAuditLogs(logs);
    } catch (err) {
      onNotify?.(err.message || "Failed to load user management data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredUsers = useMemo(() => {
    const term = searchQ.trim().toLowerCase();
    return users.filter((u) => {
      if (activeTab === "pending" && !["PendingApproval", "CorrectionRequired"].includes(u.accountStatus)) {
        return false;
      }
      if (activeTab === "faculty" && u.roleType !== "Faculty") return false;
      if (activeTab === "students" && u.roleType !== "Student") return false;
      if (activeTab === "staff" && u.roleType !== "OperationsStaff") return false;
      if (activeTab === "suspended" && !["Suspended", "Deactivated", "Rejected"].includes(u.accountStatus)) {
        return false;
      }
      if (deptFilter !== "All" && u.departmentId !== deptFilter && u.departmentName !== deptFilter) {
        return false;
      }
      if (statusFilter !== "All" && u.accountStatus !== statusFilter) return false;
      if (!term) return true;
      const hay = `${u.fullName} ${u.username} ${u.email} ${u.internalUserId} ${u.facultyProfile?.employeeId || ""} ${u.studentProfile?.studentPrn || ""} ${u.operationsStaffProfile?.employeeId || ""}`.toLowerCase();
      return hay.includes(term);
    });
  }, [users, activeTab, deptFilter, statusFilter, searchQ]);

  const handleCreateInvite = async (e) => {
    e.preventDefault();
    try {
      const created = await apiRequest("/api/invitations", {
        method: "POST",
        body: {
          roleType: invRole,
          departmentId: invDept || null,
          yearLevel: invRole === "Student" ? invYear || null : null,
          division: invRole === "Student" ? invDiv || null : null,
          batch: invRole === "Student" ? invBatch || null : null,
          intendedEmail: invEmail.trim() || null,
          requestedDesignation: invRole === "OperationsStaff" ? invDesignation || null : null,
          maxUses: Number(invMaxUses) || 1,
          expiresInDays: Number(invDays) || 14,
        },
      });
      const regUrl = `${window.location.origin}/?invite=${encodeURIComponent(created.token)}`;
      setCreatedTokenInfo({ ...created, regUrl });
      onNotify?.(`Invitation ${created.id} created.`);
      await loadAll();
    } catch (err) {
      onNotify?.(err.message);
    }
  };

  const openModalForUser = (mode, u) => {
    setActionModal({ mode, user: u });
    setReasonText("");
    setTempPassword("");
    setSelectedPermCodes(u.permissions || []);
    setSelectedResources(u.resourceAssignments || []);
    setAssignedDesignation(
      u.operationsStaffProfile?.assignedDesignation ||
        u.operationsStaffProfile?.requestedDesignation ||
        "",
    );
    setApprovalDept(u.departmentId || "");
    setApprovalYear(u.studentProfile?.yearLevel || "");
    setApprovalDiv(u.studentProfile?.division || "");
    setApprovalBatch(u.studentProfile?.batch || "");
  };

  const applyTemplateToSelection = (designation) => {
    setAssignedDesignation(designation);
    const tpl = permCatalog.templates.find((t) => t.designation === designation);
    if (tpl) {
      setSelectedPermCodes(tpl.permissionCodesCsv.split(",").filter(Boolean));
    }
  };

  const toggleResource = (resourceType, resourceId) => {
    setSelectedResources((prev) => {
      const exists = prev.some((r) => r.resourceType === resourceType && r.resourceId === resourceId);
      if (exists) {
        return prev.filter((r) => !(r.resourceType === resourceType && r.resourceId === resourceId));
      }
      return [...prev, { resourceType, resourceId }];
    });
  };

  const submitUserAction = async (e) => {
    e.preventDefault();
    if (!actionModal) return;
    const { mode, user: u } = actionModal;
    try {
      if (mode === "approve") {
        const deptName = academicConfig.departments.find((d) => d.id === approvalDept)?.name;
        await apiRequest(`/api/users/${u.id}/approve`, {
          method: "POST",
          body: {
            departmentId: approvalDept || undefined,
            departmentName: deptName || undefined,
            yearLevel: u.roleType === "Student" ? approvalYear || undefined : undefined,
            division: u.roleType === "Student" ? approvalDiv || undefined : undefined,
            batch: u.roleType === "Student" ? approvalBatch || undefined : undefined,
            assignedDesignation: u.roleType === "OperationsStaff" ? assignedDesignation : undefined,
            permissionCodes: u.roleType === "OperationsStaff" ? selectedPermCodes : undefined,
            resourceAssignments: u.roleType === "OperationsStaff" ? selectedResources : undefined,
            note: reasonText.trim() || "Verified by Administrator",
          },
        });
        onNotify?.(`${u.fullName} approved and activated.`);
      } else if (mode === "access") {
        const deptName = academicConfig.departments.find((d) => d.id === approvalDept)?.name;
        await apiRequest(`/api/users/${u.id}/access`, {
          method: "PUT",
          body: {
            departmentId: approvalDept || undefined,
            departmentName: deptName || undefined,
            assignedDesignation: u.roleType === "OperationsStaff" ? assignedDesignation : undefined,
            yearLevel: u.roleType === "Student" ? approvalYear || undefined : undefined,
            division: u.roleType === "Student" ? approvalDiv || undefined : undefined,
            batch: u.roleType === "Student" ? approvalBatch || undefined : undefined,
            permissionCodes: u.roleType === "OperationsStaff" ? selectedPermCodes : undefined,
            resourceAssignments: u.roleType === "OperationsStaff" ? selectedResources : undefined,
          },
        });
        onNotify?.(`Updated permissions and assignments for ${u.fullName}.`);
      } else if (mode === "reject" || mode === "correction" || mode === "suspend" || mode === "deactivate") {
        const endpointMap = {
          reject: "reject",
          correction: "request-correction",
          suspend: "suspend",
          deactivate: "deactivate",
        };
        await apiRequest(`/api/users/${u.id}/${endpointMap[mode]}`, {
          method: "POST",
          body: { reason: reasonText.trim() },
        });
        onNotify?.(`Account status updated (${mode}).`);
      } else if (mode === "resetpw") {
        await apiRequest(`/api/users/${u.id}/reset-password`, {
          method: "POST",
          body: { temporaryPassword: tempPassword, mustChangeOnLogin: true },
        });
        onNotify?.(`Temporary password updated and prior sessions revoked for ${u.username}.`);
      }
      setActionModal(null);
      await loadAll();
    } catch (err) {
      onNotify?.(err.message);
    }
  };

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Identity & Access Governance</span>
          <h1>User & Access Management</h1>
          <p>
            Manage invitation-only onboarding, registration verification, Operations Staff permissions, and session controls.
          </p>
        </div>
        <div className="pc-header-actions">
          <button type="button" className="outline-button" onClick={loadAll}>
            <RefreshCw size={14} /> Refresh
          </button>
          <a className="outline-button" href="/api/users/export" download>
            <Download size={14} /> Export Permitted CSV
          </a>
        </div>
      </div>

      <div className="sr-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={`sr-tab ${activeTab === t.id ? "active" : ""}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
            {t.id === "pending" && overview?.pendingApprovals > 0 && (
              <span className="tab-badge">{overview.pendingApprovals}</span>
            )}
          </button>
        ))}
      </div>

      {/* OVERVIEW TAB */}
      {activeTab === "overview" && overview && (
        <div className="sr-section-stack">
          <div className="sr-kpi-grid">
            <article className="panel sr-kpi-card">
              <span>Pending Approvals</span>
              <strong>{overview.pendingApprovals}</strong>
              <small>{overview.correctionRequired} waiting for applicant correction</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Active Campus Accounts</span>
              <strong>{overview.activeUsers}</strong>
              <small>
                {overview.facultyCount} Faculty · {overview.studentCount} Students · {overview.staffCount} Staff
              </small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Active Invitations</span>
              <strong>{overview.activeInvitations}</strong>
              <small>Hashed token links currently redeemable</small>
            </article>
            <article className="panel sr-kpi-card">
              <span>Suspended / Rejected</span>
              <strong>{overview.suspendedOrDeactivated} / {overview.rejectedUsers}</strong>
              <small>Revoked sessions cannot call APIs</small>
            </article>
          </div>

          <section className="panel sr-section-stack">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">Phased DB migration</span>
                <h2>Legacy LocalStorage Backup & Explicit Import</h2>
              </div>
              {onMigrateLocalSnapshot && (
                <button
                  type="button"
                  className="outline-button"
                  onClick={onMigrateLocalSnapshot}
                >
                  Backup Local Browser Data & Import to SQL Server
                </button>
              )}
            </div>
            <p className="muted-text">
              Downloads a local JSON backup first and imports unverified legacy timetable/ticket records flagged for Administrator review without assigning them to newly registered users.
            </p>
          </section>
        </div>
      )}

      {/* REGISTRATION LINKS TAB */}
      {activeTab === "invitations" && (
        <div className="sr-section-stack">
          <section className="panel sr-section-stack">
            <div>
              <span className="eyebrow">Secure token generator</span>
              <h2>Generate Role-Restricted Invitation Link</h2>
            </div>
            <form className="inventory-form-grid" onSubmit={handleCreateInvite}>
              <label>
                Assigned role *
                <select value={invRole} onChange={(e) => setInvRole(e.target.value)}>
                  <option value="Student">Student</option>
                  <option value="Faculty">Faculty</option>
                  <option value="OperationsStaff">Operations Staff</option>
                </select>
              </label>
              <label>
                Department restriction (optional)
                <select value={invDept} onChange={(e) => setInvDept(e.target.value)}>
                  <option value="">Any Department</option>
                  {(academicConfig.departments || []).map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </label>
              {invRole === "Student" && (
                <>
                  <label>
                    Academic year restriction
                    <select value={invYear} onChange={(e) => setInvYear(e.target.value)}>
                      <option value="">Any Year</option>
                      {ACADEMIC_YEAR_LEVELS.map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Division restriction
                    <input value={invDiv} onChange={(e) => setInvDiv(e.target.value)} placeholder="e.g. A" />
                  </label>
                  <label>
                    Batch restriction
                    <input value={invBatch} onChange={(e) => setInvBatch(e.target.value)} placeholder="e.g. Batch 1" />
                  </label>
                </>
              )}
              {invRole === "OperationsStaff" && (
                <label>
                  Requested designation lock
                  <input value={invDesignation} onChange={(e) => setInvDesignation(e.target.value)} placeholder="e.g. Lab Technician" />
                </label>
              )}
              <label>
                Intended institutional email (optional)
                <input type="email" value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder="Leave blank for group link" />
              </label>
              <label>
                Maximum uses (1 = individual, &gt;1 = group)
                <input type="number" min="1" max="500" value={invMaxUses} onChange={(e) => setInvMaxUses(e.target.value)} />
              </label>
              <label>
                Valid for (days)
                <input type="number" min="1" max="365" value={invDays} onChange={(e) => setInvDays(e.target.value)} />
              </label>
              <div className="inventory-full-span">
                <button type="submit" className="primary-button">
                  <Plus size={14} /> Generate Invitation Link
                </button>
              </div>
            </form>

            {createdTokenInfo && (
              <div className="auth-success-box" style={{ display: "grid", gap: "6px" }}>
                <strong>
                  <Link2 size={14} /> One-time secret registration link generated (only token hash is stored in SQL Server):
                </strong>
                <code>{createdTokenInfo.regUrl}</code>
                <div>
                  <button
                    type="button"
                    className="outline-button"
                    onClick={() => {
                      navigator.clipboard?.writeText(createdTokenInfo.regUrl);
                      onNotify?.("Copied registration URL to clipboard.");
                    }}
                  >
                    <Copy size={13} /> Copy Registration Link
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="panel">
            <h3>Issued Invitations ({invitations.length})</h3>
            <div className="table-scroll">
              <table className="pc-inventory-table">
                <thead>
                  <tr>
                    <th>ID / Prefix</th>
                    <th>Role & Scope</th>
                    <th>Usage</th>
                    <th>Expires</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invitations.map((inv) => (
                    <tr key={inv.id}>
                      <td>
                        <strong>{inv.id}</strong>
                        <small>Prefix: {inv.tokenPrefix}…</small>
                      </td>
                      <td>
                        <strong>{inv.roleType}</strong>
                        <small>
                          {[inv.departmentId, inv.yearLevel, inv.division, inv.batch, inv.requestedDesignation]
                            .filter(Boolean)
                            .join(" · ") || "Open scope"}
                        </small>
                      </td>
                      <td>
                        {inv.currentUses} / {inv.maxUses}
                        <small>{inv.applicationCount} application(s)</small>
                      </td>
                      <td>{new Date(inv.expiresAtUtc).toLocaleDateString("en-IN")}</td>
                      <td>
                        <span className="tt-pill tt-pill-completed">{inv.effectiveStatus}</span>
                      </td>
                      <td>
                        <div className="table-row-actions">
                          <button
                            type="button"
                            className="row-button"
                            onClick={async () => {
                              const apps = await apiRequest(`/api/invitations/${inv.id}/applications`);
                              setInvAppsModal({ inv, apps });
                            }}
                          >
                            Registrations
                          </button>
                          {inv.effectiveStatus === "Active" && (
                            <>
                              <button
                                type="button"
                                className="row-button"
                                onClick={async () => {
                                  await apiRequest(`/api/invitations/${inv.id}/expire`, { method: "POST" });
                                  onNotify?.(`Expired ${inv.id}.`);
                                  loadAll();
                                }}
                              >
                                Expire
                              </button>
                              <button
                                type="button"
                                className="row-button cancel-action"
                                onClick={async () => {
                                  await apiRequest(`/api/invitations/${inv.id}/revoke`, { method: "POST" });
                                  onNotify?.(`Revoked ${inv.id}.`);
                                  loadAll();
                                }}
                              >
                                Revoke
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            className="row-button"
                            onClick={async () => {
                              const rep = await apiRequest(`/api/invitations/${inv.id}/replace`, { method: "POST" });
                              setCreatedTokenInfo({
                                ...rep,
                                regUrl: `${window.location.origin}/?invite=${encodeURIComponent(rep.token)}`,
                              });
                              onNotify?.(`Replacement invitation ${rep.id} generated.`);
                              loadAll();
                            }}
                          >
                            Replace
                          </button>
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

      {/* USER LIST / APPROVALS / ROLE TABS */}
      {["pending", "all", "faculty", "students", "staff", "suspended"].includes(activeTab) && (
        <section className="panel sr-section-stack">
          <div className="pc-toolbar">
            <label className="pc-search-box">
              <Search size={14} />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search name, username, email, ID/PRN..."
              />
            </label>
            <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
              <option value="All">All departments</option>
              {(academicConfig.departments || []).map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="All">All account statuses</option>
              <option value="PendingApproval">PendingApproval</option>
              <option value="CorrectionRequired">CorrectionRequired</option>
              <option value="Active">Active</option>
              <option value="Rejected">Rejected</option>
              <option value="Suspended">Suspended</option>
              <option value="Deactivated">Deactivated</option>
            </select>
          </div>

          <div className="table-scroll">
            <table className="pc-inventory-table">
              <thead>
                <tr>
                  <th>User & Institutional ID</th>
                  <th>Role & Department</th>
                  <th>Status</th>
                  <th>Scope / Permissions</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.fullName}</strong>
                      <small>
                        @{u.username} · {u.internalUserId}
                        {u.studentProfile ? ` · PRN ${u.studentProfile.studentPrn}` : ""}
                        {u.facultyProfile ? ` · Emp ${u.facultyProfile.employeeId}` : ""}
                        {u.operationsStaffProfile ? ` · Emp ${u.operationsStaffProfile.employeeId}` : ""}
                      </small>
                    </td>
                    <td>
                      <strong>{u.roleType}</strong>
                      <small>
                        {u.departmentName}
                        {u.studentProfile ? ` · ${u.studentProfile.yearLevel} Div ${u.studentProfile.division} (${u.studentProfile.batch})` : ""}
                        {u.operationsStaffProfile ? ` · ${u.operationsStaffProfile.assignedDesignation || u.operationsStaffProfile.requestedDesignation}` : ""}
                      </small>
                    </td>
                    <td>
                      <span className="tt-pill tt-pill-draft">{u.accountStatus}</span>
                    </td>
                    <td>
                      {u.roleType === "OperationsStaff"
                        ? `${u.permissions?.length || 0} perms · ${u.resourceAssignments?.length || 0} assets`
                        : u.roleType}
                    </td>
                    <td>
                      <div className="table-row-actions">
                        <button
                          type="button"
                          className="row-button"
                          onClick={async () => {
                            const detail = await apiRequest(`/api/users/${u.id}`);
                            setSelectedUserDetail(detail);
                          }}
                        >
                          Profile
                        </button>
                        {["PendingApproval", "CorrectionRequired"].includes(u.accountStatus) && (
                          <>
                            <button
                              type="button"
                              className="row-button"
                              onClick={() => openModalForUser("approve", u)}
                            >
                              <UserCheck size={12} /> Approve
                            </button>
                            <button
                              type="button"
                              className="row-button"
                              onClick={() => openModalForUser("correction", u)}
                            >
                              Correction
                            </button>
                            <button
                              type="button"
                              className="row-button cancel-action"
                              onClick={() => openModalForUser("reject", u)}
                            >
                              <UserX size={12} /> Reject
                            </button>
                          </>
                        )}
                        {u.accountStatus === "Active" && u.roleType !== "Admin" && (
                          <>
                            <button
                              type="button"
                              className="row-button"
                              onClick={() => openModalForUser("access", u)}
                            >
                              <ShieldCheck size={12} /> Access & Scope
                            </button>
                            <button
                              type="button"
                              className="row-button"
                              onClick={() => openModalForUser("resetpw", u)}
                            >
                              <KeyRound size={12} /> Reset PW
                            </button>
                            <button
                              type="button"
                              className="row-button cancel-action"
                              onClick={() => openModalForUser("suspend", u)}
                            >
                              <Ban size={12} /> Suspend
                            </button>
                          </>
                        )}
                        {["Suspended", "Deactivated", "Rejected"].includes(u.accountStatus) && (
                          <button
                            type="button"
                            className="row-button"
                            onClick={async () => {
                              await apiRequest(`/api/users/${u.id}/reactivate`, { method: "POST" });
                              onNotify?.(`${u.fullName} reactivated.`);
                              loadAll();
                            }}
                          >
                            Reactivate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && filteredUsers.length === 0 && (
              <div className="empty-state">
                <Users size={20} />
                <strong>No accounts match current filters</strong>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ROLES & PERMISSION TEMPLATES TAB */}
      {activeTab === "roles" && (
        <div className="sr-two-col">
          <section className="panel sr-section-stack">
            <h3>Operations Staff Permission Templates</h3>
            {permCatalog.templates.map((tpl) => (
              <div className="config-row" key={tpl.id}>
                <div>
                  <strong>{tpl.name} ({tpl.designation})</strong>
                  <small>{tpl.description}</small>
                  <code>{tpl.permissionCodesCsv}</code>
                </div>
              </div>
            ))}
          </section>
          <section className="panel sr-section-stack">
            <h3>Granular Permission Definitions ({permCatalog.definitions.length})</h3>
            <div className="config-list">
              {permCatalog.definitions.map((p) => (
                <div className="config-row" key={p.code}>
                  <div>
                    <strong>{p.name}</strong>
                    <small>{p.category} · <code>{p.code}</code></small>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ACCESS HISTORY TAB */}
      {activeTab === "history" && (
        <section className="panel sr-section-stack">
          <div>
            <span className="eyebrow">Database audit trail</span>
            <h2><History size={15} /> Authentication, Approval & Operational Audit Log</h2>
          </div>
          <div className="history-list-scroll">
            {auditLogs.map((entry) => (
              <div className="history-item-row" key={entry.id}>
                <div className="history-item-top">
                  <strong>[{entry.scope}] {entry.action}</strong>
                  <time>{new Date(entry.createdAtUtc).toLocaleString("en-IN")}</time>
                </div>
                <div className="history-item-meta">
                  <span>{entry.entityLabel || entry.entityId}</span>
                  <span> · By {entry.actorLabel}</span>
                </div>
                {entry.details && <small className="muted-text">{entry.details}</small>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ACTION MODAL (APPROVE / REJECT / CORRECTION / SUSPEND / ACCESS & SCOPE / RESET PW) */}
      {actionModal && (
        <div className="modal-backdrop" role="presentation" onClick={() => setActionModal(null)}>
          <form
            className="modal-dialog inventory-modal timetable-form-modal"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            onSubmit={submitUserAction}
          >
            <div className="modal-head">
              <div>
                <span className="eyebrow">{actionModal.user.internalUserId}</span>
                <h2>
                  {actionModal.mode.toUpperCase()} — {actionModal.user.fullName}
                </h2>
              </div>
              <button type="button" className="icon-button" onClick={() => setActionModal(null)}>×</button>
            </div>

            {["approve", "access"].includes(actionModal.mode) && (
              <div className="sr-section-stack">
                <div className="inventory-form-grid">
                  <label>
                    Department
                    <select value={approvalDept} onChange={(e) => setApprovalDept(e.target.value)}>
                      <option value="">Keep current</option>
                      {(academicConfig.departments || []).map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </label>

                  {actionModal.user.roleType === "Student" && (
                    <>
                      <label>
                        Year Level
                        <select value={approvalYear} onChange={(e) => setApprovalYear(e.target.value)}>
                          {ACADEMIC_YEAR_LEVELS.map((y) => (
                            <option key={y} value={y}>{y}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Division
                        <input value={approvalDiv} onChange={(e) => setApprovalDiv(e.target.value)} />
                      </label>
                      <label>
                        Batch
                        <input value={approvalBatch} onChange={(e) => setApprovalBatch(e.target.value)} />
                      </label>
                    </>
                  )}

                  {actionModal.user.roleType === "OperationsStaff" && (
                    <label className="inventory-full-span">
                      Assigned Staff Designation & Permission Template
                      <select
                        value={assignedDesignation}
                        onChange={(e) => applyTemplateToSelection(e.target.value)}
                      >
                        <option value="">Custom permissions (no template)</option>
                        {permCatalog.templates.map((t) => (
                          <option key={t.id} value={t.designation}>
                            {t.designation} ({t.name})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                {actionModal.user.roleType === "OperationsStaff" && (
                  <>
                    <div>
                      <span className="eyebrow">Granular Permissions (Deny-by-default unless checked)</span>
                      <div className="perm-check-grid">
                        {permCatalog.definitions.map((p) => {
                          const checked = selectedPermCodes.includes(p.code);
                          return (
                            <label key={p.code} className="history-toggle">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedPermCodes((prev) =>
                                    checked ? prev.filter((c) => c !== p.code) : [...prev, p.code],
                                  )
                                }
                              />
                              <span>{p.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <span className="eyebrow">Assigned Laboratories & Infrastructure Scope</span>
                      <div className="perm-check-grid">
                        {labs.map((lab) => {
                          const checked = selectedResources.some(
                            (r) => r.resourceType === "Laboratory" && r.resourceId === lab.id,
                          );
                          return (
                            <label key={lab.id} className="history-toggle">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleResource("Laboratory", lab.id)}
                              />
                              <span>Lab: {lab.name}</span>
                            </label>
                          );
                        })}
                        {(infraState?.servers || []).map((srv) => {
                          const checked = selectedResources.some(
                            (r) => r.resourceType === "Server" && r.resourceId === srv.id,
                          );
                          return (
                            <label key={srv.id} className="history-toggle">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleResource("Server", srv.id)}
                              />
                              <span>Server: {srv.name}</span>
                            </label>
                          );
                        })}
                        {(infraState?.networkDevices || []).map((dev) => {
                          const checked = selectedResources.some(
                            (r) => r.resourceType === "NetworkDevice" && r.resourceId === dev.id,
                          );
                          return (
                            <label key={dev.id} className="history-toggle">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleResource("NetworkDevice", dev.id)}
                              />
                              <span>Net Device: {dev.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                {actionModal.mode === "approve" && (
                  <label>
                    Approval verification note
                    <input value={reasonText} onChange={(e) => setReasonText(e.target.value)} placeholder="Verified against institutional records" />
                  </label>
                )}
              </div>
            )}

            {["reject", "correction", "suspend", "deactivate"].includes(actionModal.mode) && (
              <label>
                Required reason / instructions *
                <textarea
                  required
                  rows={3}
                  value={reasonText}
                  onChange={(e) => setReasonText(e.target.value)}
                  placeholder="Provide clear verification / suspension reason"
                />
              </label>
            )}

            {actionModal.mode === "resetpw" && (
              <label>
                New temporary password (user will be prompted to change it) *
                <input
                  required
                  type="password"
                  minLength={8}
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  placeholder="Min 8 chars, upper/lower/digit"
                />
              </label>
            )}

            <div className="modal-actions">
              <button type="button" className="outline-button" onClick={() => setActionModal(null)}>
                Cancel
              </button>
              <button type="submit" className="primary-button">
                <Check size={14} /> Confirm Action
              </button>
            </div>
          </form>
        </div>
      )}

      {/* INVITATION APPLICATIONS MODAL */}
      {invAppsModal && (
        <div className="modal-backdrop" role="presentation" onClick={() => setInvAppsModal(null)}>
          <div className="modal-dialog inventory-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Applications via {invAppsModal.inv.id}</h2>
              <button type="button" className="icon-button" onClick={() => setInvAppsModal(null)}>×</button>
            </div>
            {invAppsModal.apps.length ? (
              <div className="config-list">
                {invAppsModal.apps.map((a) => (
                  <div className="config-row" key={a.id}>
                    <div>
                      <strong>{a.fullName} (@{a.username})</strong>
                      <small>{a.email} · Status: {a.applicantStatus}</small>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-inline">No registrations submitted using this invitation yet.</div>
            )}
          </div>
        </div>
      )}

      {/* USER PROFILE & AUDIT DETAIL MODAL */}
      {selectedUserDetail && (
        <div className="modal-backdrop" role="presentation" onClick={() => setSelectedUserDetail(null)}>
          <div className="modal-dialog inventory-modal ticket-detail-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="eyebrow">{selectedUserDetail.user.internalUserId}</span>
                <h2>{selectedUserDetail.user.fullName}</h2>
              </div>
              <button type="button" className="icon-button" onClick={() => setSelectedUserDetail(null)}>×</button>
            </div>
            <div className="sr-two-col">
              <section className="ticket-box">
                <h3>Account Summary</h3>
                <small>Username: @{selectedUserDetail.user.username}</small>
                <small>Role: {selectedUserDetail.user.roleType} · Status: {selectedUserDetail.user.accountStatus}</small>
                <small>Department: {selectedUserDetail.user.departmentName}</small>
                <small>Permissions: {(selectedUserDetail.user.permissions || []).join(", ") || "Role default"}</small>
              </section>
              <section className="ticket-box">
                <h3>Approval & Security History</h3>
                <ol className="status-timeline">
                  {selectedUserDetail.approvalHistory.map((h) => (
                    <li key={h.id}>
                      <strong>{h.action} ({h.fromStatus || "New"} → {h.toStatus})</strong>
                      <span>{new Date(h.createdAtUtc).toLocaleString("en-IN")} · By {h.actorName}</span>
                      {h.note && <p>{h.note}</p>}
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
