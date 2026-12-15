import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  KeyRound,
  Lock,
  Server,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Users,
  Wrench,
} from "lucide-react";
import {
  ACADEMIC_YEAR_LEVELS,
  createDefaultAcademicConfig,
} from "../data/academicConfig.js";
import { apiRequest } from "../utils/apiClient.js";

const STAFF_DESIGNATIONS = [
  "Lab Assistant",
  "Lab Technician",
  "Server Room Operator",
  "Network Engineer",
  "Maintenance Staff",
  "Technical Support",
];

const ROLE_META = {
  Admin: {
    title: "Administrator Login",
    subtitle: "System governance, approvals, lab & server room operations",
    icon: Server,
  },
  Faculty: {
    title: "Faculty Login",
    subtitle: "Teaching schedule, practical bookings & issue reporting",
    icon: Users,
  },
  Student: {
    title: "Student Login",
    subtitle: "Personalized timetable, Campus Twin navigation & issue tickets",
    icon: CalendarDays,
  },
  OperationsStaff: {
    title: "Operations Staff Login",
    subtitle: "Assigned labs, PC maintenance, servers & technical support",
    icon: Wrench,
  },
};

export default function AuthPortal({
  initialInviteToken = "",
  onAuthenticated,
  onEnterPublicVisitor,
}) {
  const [view, setView] = useState(initialInviteToken ? "register" : "landing"); // landing | login | bootstrap | register | status
  const [loginRole, setLoginRole] = useState("Admin");
  const [bootstrapStatus, setBootstrapStatus] = useState({
    loaded: false,
    initialized: true,
    setupTokenConfigured: false,
  });

  // Login state
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [busy, setBusy] = useState(false);

  // Bootstrap admin setup state
  const [bootToken, setBootToken] = useState("");
  const [bootName, setBootName] = useState("");
  const [bootUsername, setBootUsername] = useState("");
  const [bootEmail, setBootEmail] = useState("");
  const [bootMobile, setBootMobile] = useState("");
  const [bootPassword, setBootPassword] = useState("");
  const [bootConfirm, setBootConfirm] = useState("");
  const [bootMsg, setBootMsg] = useState("");

  // Invitation state
  const [inviteToken, setInviteToken] = useState(initialInviteToken);
  const [inviteInfo, setInviteInfo] = useState(null);
  const [inviteError, setInviteError] = useState("");
  const [regSubmitted, setRegSubmitted] = useState(null);

  // Shared registration form fields
  const [regForm, setRegForm] = useState({
    fullName: "",
    employeeId: "",
    studentPrn: "",
    rollNumber: "",
    email: "",
    mobileNumber: "",
    departmentId: "DEPT-COMP",
    designation: "Assistant Professor",
    requestedDesignation: "Lab Technician",
    academicSessionId: "ACAD-2026-27",
    yearLevel: ACADEMIC_YEAR_LEVELS[0],
    semesterId: "SEM-II",
    division: "A",
    batch: "Batch 1",
    username: "",
    password: "",
    confirmPassword: "",
  });

  // Status check & correction state
  const [statusIdentifier, setStatusIdentifier] = useState("");
  const [statusCode, setStatusCode] = useState("");
  const [statusResult, setStatusResult] = useState(null);
  const [statusError, setStatusError] = useState("");
  const [corrForm, setCorrForm] = useState({
    fullName: "",
    mobileNumber: "",
    rollNumber: "",
    designation: "",
  });

  useEffect(() => {
    let active = true;
    apiRequest("/api/bootstrap/status")
      .then((res) => {
        if (!active) return;
        setBootstrapStatus({
          loaded: true,
          initialized: Boolean(res.initialized),
          setupTokenConfigured: Boolean(res.setupTokenConfigured),
        });
      })
      .catch(() => {
        if (!active) return;
        setBootstrapStatus((cur) => ({ ...cur, loaded: true }));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (view !== "register" || !inviteToken.trim()) return;
    let active = true;
    apiRequest(`/api/invitations/validate?token=${encodeURIComponent(inviteToken.trim())}`)
      .then((info) => {
        if (!active) return;
        setInviteError("");
        setInviteInfo(info);
        setRegForm((cur) => ({
          ...cur,
          departmentId: info.departmentId || cur.departmentId,
          yearLevel: info.yearLevel || cur.yearLevel,
          division: info.division || cur.division,
          batch: info.batch || cur.batch,
          requestedDesignation: info.requestedDesignation || cur.requestedDesignation,
        }));
      })
      .catch((err) => {
        if (!active) return;
        setInviteInfo(null);
        setInviteError(err.message || "Invalid or expired registration link.");
      });
    return () => {
      active = false;
    };
  }, [view, inviteToken]);

  const academicConfig = useMemo(() => {
    if (inviteInfo?.academicConfigJson) {
      try {
        return JSON.parse(inviteInfo.academicConfigJson);
      } catch {
        return createDefaultAcademicConfig();
      }
    }
    return createDefaultAcademicConfig();
  }, [inviteInfo]);

  const filteredSemesters = useMemo(
    () =>
      (academicConfig.semesters || []).filter(
        (s) =>
          s.status !== "Inactive" &&
          (!regForm.academicSessionId || s.academicSessionId === regForm.academicSessionId),
      ),
    [academicConfig.semesters, regForm.academicSessionId],
  );

  const openRoleLogin = (roleKey) => {
    setLoginError("");
    setIdentifier("");
    setPassword("");
    setLoginRole(roleKey);
    if (roleKey === "Admin" && bootstrapStatus.loaded && !bootstrapStatus.initialized) {
      setView("bootstrap");
      return;
    }
    setView("login");
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError("");
    setBusy(true);
    try {
      const res = await apiRequest("/api/auth/login", {
        method: "POST",
        body: {
          identifier: identifier.trim(),
          password,
          expectedPortalRole: loginRole,
        },
      });
      onAuthenticated(res.user);
    } catch (err) {
      setLoginError(err.message || "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleBootstrapSubmit = async (e) => {
    e.preventDefault();
    setLoginError("");
    setBootMsg("");
    if (bootPassword !== bootConfirm) {
      setLoginError("Password and confirmation do not match.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest("/api/bootstrap/admin", {
        method: "POST",
        body: {
          setupToken: bootToken,
          fullName: bootName,
          username: bootUsername,
          email: bootEmail,
          mobileNumber: bootMobile,
          password: bootPassword,
        },
      });
      setBootstrapStatus({ loaded: true, initialized: true, setupTokenConfigured: true });
      setBootMsg(`${res.message} Sign in with username "${res.username}".`);
      setLoginRole("Admin");
      setIdentifier(res.username);
      setView("login");
    } catch (err) {
      setLoginError(err.message || "Bootstrap initialization failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRegistrationSubmit = async (e) => {
    e.preventDefault();
    if (!inviteInfo) return;
    setInviteError("");
    if (regForm.password !== regForm.confirmPassword) {
      setInviteError("Password and confirm password do not match.");
      return;
    }
    setBusy(true);
    try {
      let endpoint = "/api/invitations/register/faculty";
      let body = {
        token: inviteToken.trim(),
        fullName: regForm.fullName,
        employeeId: regForm.employeeId,
        email: regForm.email,
        mobileNumber: regForm.mobileNumber,
        departmentId: regForm.departmentId,
        designation: regForm.designation,
        username: regForm.username,
        password: regForm.password,
        confirmPassword: regForm.confirmPassword,
      };
      if (inviteInfo.roleType === "Student") {
        endpoint = "/api/invitations/register/student";
        body = {
          token: inviteToken.trim(),
          fullName: regForm.fullName,
          studentPrn: regForm.studentPrn,
          rollNumber: regForm.rollNumber,
          email: regForm.email,
          mobileNumber: regForm.mobileNumber,
          departmentId: regForm.departmentId,
          academicSessionId: regForm.academicSessionId,
          yearLevel: regForm.yearLevel,
          semesterId:
            filteredSemesters.find((s) => s.id === regForm.semesterId)?.id ||
            filteredSemesters[0]?.id ||
            regForm.semesterId,
          division: regForm.division,
          batch: regForm.batch,
          username: regForm.username,
          password: regForm.password,
          confirmPassword: regForm.confirmPassword,
        };
      } else if (inviteInfo.roleType === "OperationsStaff") {
        endpoint = "/api/invitations/register/staff";
        body = {
          token: inviteToken.trim(),
          fullName: regForm.fullName,
          employeeId: regForm.employeeId,
          email: regForm.email,
          mobileNumber: regForm.mobileNumber,
          departmentId: regForm.departmentId,
          requestedDesignation: regForm.requestedDesignation,
          username: regForm.username,
          password: regForm.password,
          confirmPassword: regForm.confirmPassword,
        };
      }
      const res = await apiRequest(endpoint, { method: "POST", body });
      setRegSubmitted(res);
    } catch (err) {
      setInviteError(err.message || "Registration could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  const handleStatusLookup = async (e) => {
    e.preventDefault();
    setStatusError("");
    setStatusResult(null);
    setBusy(true);
    try {
      const res = await apiRequest("/api/invitations/status", {
        method: "POST",
        body: { identifier: statusIdentifier.trim(), statusCode: statusCode.trim() },
      });
      setStatusResult(res);
      setCorrForm((c) => ({ ...c, fullName: res.fullName || "" }));
    } catch (err) {
      setStatusError(err.message || "Unable to verify status tracking details.");
    } finally {
      setBusy(false);
    }
  };

  const handleCorrectionSubmit = async (e) => {
    e.preventDefault();
    setStatusError("");
    setBusy(true);
    try {
      const res = await apiRequest("/api/invitations/correction", {
        method: "POST",
        body: {
          identifier: statusIdentifier.trim(),
          statusCode: statusCode.trim(),
          fullName: corrForm.fullName || undefined,
          mobileNumber: corrForm.mobileNumber || undefined,
          rollNumber: corrForm.rollNumber || undefined,
          designation: corrForm.designation || undefined,
        },
      });
      setStatusResult((prev) =>
        prev ? { ...prev, accountStatus: res.accountStatus, correctionNotes: null } : prev,
      );
    } catch (err) {
      setStatusError(err.message || "Correction update failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="access-portal">
      <header className="access-header">
        <span className="brand-mark">I</span>
        <span>
          <strong>I²IT Pune</strong>
          <small>Campus Digital Twin & Operations Portal</small>
        </span>
        <div className="access-header-actions">
          <button
            type="button"
            className="outline-button"
            onClick={() => {
              setStatusError("");
              setStatusResult(null);
              setView("status");
            }}
          >
            <ClipboardCheck size={14} /> Check Registration Status
          </button>
          <span className="access-local">INSTITUTIONAL AUTH</span>
        </div>
      </header>

      {/* LANDING VIEW: CLEAN PORTALS WITHOUT HARDCODED NAMES */}
      {view === "landing" && (
        <section className="access-content">
          <div className="access-intro">
            <span className="eyebrow">I²IT DIGITAL CAMPUS</span>
            <h1>Institutional access</h1>
            <p>
              Select your institutional role portal to sign in with verified credentials.
              New campus accounts require an Administrator invitation link and approval.
            </p>
          </div>
          <div className="access-groups">
            <section className="access-staff">
              <span className="access-group-label">AUTHENTICATED ROLE PORTALS</span>
              <div className="access-options">
                {Object.entries(ROLE_META).map(([roleKey, meta]) => {
                  const IconComp = meta.icon;
                  return (
                    <button key={roleKey} type="button" onClick={() => openRoleLogin(roleKey)}>
                      <span className="access-icon">
                        <IconComp size={19} />
                      </span>
                      <span>
                        <strong>{meta.title}</strong>
                        <small>{meta.subtitle}</small>
                      </span>
                      <ArrowRight size={16} />
                    </button>
                  );
                })}
              </div>
              <div className="access-invite-row">
                <span>Received a registration invitation link or token?</span>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    setRegSubmitted(null);
                    setInviteError("");
                    setView("register");
                  }}
                >
                  Open Invitation Registration →
                </button>
              </div>
            </section>

            <section className="access-visitor">
              <span className="access-group-label">PUBLIC CAMPUS ACCESS</span>
              <div className="visitor-option">
                <div>
                  <strong>Visiting I²IT Pune?</strong>
                  <p>
                    Explore the public 2D & 3D Campus Twin, academic block wayfinding,
                    and facility finder. No institutional account required.
                  </p>
                </div>
                <button type="button" onClick={onEnterPublicVisitor}>
                  <Sparkles size={15} /> Open Campus Twin Studio <ArrowRight size={15} />
                </button>
              </div>
            </section>
          </div>
          <footer className="access-footer">
            ASP.NET Core Identity & HttpOnly session security · No public account directory exposed
          </footer>
        </section>
      )}

      {/* ROLE-SPECIFIC LOGIN VIEW */}
      {view === "login" && (
        <section className="auth-card-wrap">
          <div className="panel auth-card">
            <button type="button" className="text-link" onClick={() => setView("landing")}>
              <ArrowLeft size={14} /> Back to access portals
            </button>
            <div className="auth-card-head">
              <span className="eyebrow">Secure sign in</span>
              <h2>{ROLE_META[loginRole]?.title}</h2>
              <p>{ROLE_META[loginRole]?.subtitle}</p>
            </div>
            {bootMsg && (
              <div className="auth-success-box">
                <CheckCircle2 size={16} /> {bootMsg}
              </div>
            )}
            <form className="auth-form" onSubmit={handleLoginSubmit}>
              <label>
                Username or Institutional Email *
                <input
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter username or registered email"
                />
              </label>
              <label>
                Password *
                <input
                  required
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                />
              </label>
              {loginError && (
                <div className="form-error" role="alert">
                  <ShieldAlert size={14} /> {loginError}
                </div>
              )}
              <button type="submit" className="primary-button" disabled={busy}>
                <Lock size={14} /> {busy ? "Signing in..." : "Sign in"}
              </button>
            </form>
            <div className="auth-foot-links">
              {loginRole !== "Admin" && (
                <button type="button" className="text-link" onClick={() => setView("status")}>
                  Pending approval? Check status
                </button>
              )}
              {loginRole === "Admin" && !bootstrapStatus.initialized && (
                <button type="button" className="text-link" onClick={() => setView("bootstrap")}>
                  Initialize first Administrator
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* SECURE INITIAL ADMIN BOOTSTRAP VIEW (ONLY WHEN 0 ADMINS EXIST) */}
      {view === "bootstrap" && (
        <section className="auth-card-wrap">
          <div className="panel auth-card">
            <button type="button" className="text-link" onClick={() => setView("landing")}>
              <ArrowLeft size={14} /> Back
            </button>
            <div className="auth-card-head">
              <span className="eyebrow">One-time deployment setup</span>
              <h2>Initialize Campus Administrator</h2>
              <p>
                No Administrator exists in the database. Enter the deployment bootstrap token
                configured via environment / user secrets to create the first Administrator.
              </p>
            </div>
            {!bootstrapStatus.setupTokenConfigured && (
              <div className="alloc-maint-advisory">
                <ShieldAlert size={15} />
                <div>
                  <strong>Bootstrap token not detected:</strong> Set environment variable{" "}
                  <code>I2IT_BOOTSTRAP_TOKEN</code> or <code>BootstrapAdmin:SetupToken</code> on the ASP.NET Core server.
                </div>
              </div>
            )}
            <form className="auth-form" onSubmit={handleBootstrapSubmit}>
              <label>
                Deployment Setup Token *
                <input
                  required
                  type="password"
                  value={bootToken}
                  onChange={(e) => setBootToken(e.target.value)}
                  placeholder="Server-configured setup token"
                />
              </label>
              <label>
                Administrator Full Name *
                <input required value={bootName} onChange={(e) => setBootName(e.target.value)} placeholder="e.g. Dr. Campus Admin" />
              </label>
              <label>
                Username *
                <input required value={bootUsername} onChange={(e) => setBootUsername(e.target.value)} placeholder="admin.i2it" />
              </label>
              <label>
                Institutional Email *
                <input required type="email" value={bootEmail} onChange={(e) => setBootEmail(e.target.value)} placeholder="admin@isquareit.edu.in" />
              </label>
              <label>
                Mobile Number
                <input value={bootMobile} onChange={(e) => setBootMobile(e.target.value)} placeholder="+91 ..." />
              </label>
              <label>
                Password (min 8 chars, upper, lower, digit) *
                <input required type="password" value={bootPassword} onChange={(e) => setBootPassword(e.target.value)} />
              </label>
              <label>
                Confirm Password *
                <input required type="password" value={bootConfirm} onChange={(e) => setBootConfirm(e.target.value)} />
              </label>
              {loginError && <div className="form-error" role="alert">{loginError}</div>}
              <button type="submit" className="primary-button" disabled={busy}>
                <KeyRound size={14} /> {busy ? "Initializing..." : "Create Administrator Account"}
              </button>
            </form>
          </div>
        </section>
      )}

      {/* INVITATION-BASED REGISTRATION VIEW */}
      {view === "register" && (
        <section className="auth-card-wrap">
          <div className="panel auth-card auth-card-wide">
            <button type="button" className="text-link" onClick={() => setView("landing")}>
              <ArrowLeft size={14} /> Back to access portals
            </button>

            {regSubmitted ? (
              <div className="auth-submitted-box">
                <CheckCircle2 size={28} />
                <h2>Registration Submitted — Pending Approval</h2>
                <p>{regSubmitted.message}</p>
                <div className="tracking-code-card">
                  <span>Save your registration tracking code to check status or submit corrections:</span>
                  <strong>{regSubmitted.statusTrackingCode}</strong>
                  <small>Username: {regSubmitted.username}</small>
                </div>
                <div className="pc-header-actions">
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => {
                      setStatusIdentifier(regSubmitted.username);
                      setStatusCode(regSubmitted.statusTrackingCode);
                      setView("status");
                    }}
                  >
                    Check Registration Status
                  </button>
                  <button type="button" className="outline-button" onClick={() => setView("landing")}>
                    Return Home
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="auth-card-head">
                  <span className="eyebrow">Invitation-only onboarding</span>
                  <h2>
                    {inviteInfo
                      ? `${inviteInfo.roleType === "OperationsStaff" ? "Operations Staff" : inviteInfo.roleType} Registration`
                      : "Verify Registration Invitation"}
                  </h2>
                </div>

                {!initialInviteToken && (
                  <div className="config-inline-form" style={{ marginBottom: "12px" }}>
                    <input
                      value={inviteToken}
                      onChange={(e) => setInviteToken(e.target.value)}
                      placeholder="Paste invitation token from registration link"
                    />
                  </div>
                )}

                {inviteError && <div className="form-error" role="alert">{inviteError}</div>}

                {inviteInfo && (
                  <form className="inventory-form-grid" onSubmit={handleRegistrationSubmit}>
                    <div className="reporter-identity-strip inventory-full-span">
                      <UserCheck size={14} />
                      <span>
                        Assigned role: <strong>{inviteInfo.roleType}</strong> (locked by invitation
                        {inviteInfo.intendedEmailHint ? ` · Restricted email: ${inviteInfo.intendedEmailHint}` : ""})
                      </span>
                    </div>

                    <label>
                      Full Name *
                      <input required value={regForm.fullName} onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })} />
                    </label>
                    <label>
                      Institutional Email *
                      <input required type="email" value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} />
                    </label>
                    <label>
                      Mobile Number *
                      <input required value={regForm.mobileNumber} onChange={(e) => setRegForm({ ...regForm, mobileNumber: e.target.value })} />
                    </label>
                    <label>
                      Department *
                      <select
                        value={regForm.departmentId}
                        disabled={Boolean(inviteInfo.departmentId)}
                        onChange={(e) => setRegForm({ ...regForm, departmentId: e.target.value })}
                      >
                        {(academicConfig.departments || []).map((d) => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                      </select>
                    </label>

                    {inviteInfo.roleType === "Faculty" && (
                      <>
                        <label>
                          Employee ID *
                          <input required value={regForm.employeeId} onChange={(e) => setRegForm({ ...regForm, employeeId: e.target.value })} />
                        </label>
                        <label>
                          Designation *
                          <input required value={regForm.designation} onChange={(e) => setRegForm({ ...regForm, designation: e.target.value })} />
                        </label>
                      </>
                    )}

                    {inviteInfo.roleType === "Student" && (
                      <>
                        <label>
                          Student ID / PRN *
                          <input required value={regForm.studentPrn} onChange={(e) => setRegForm({ ...regForm, studentPrn: e.target.value })} />
                        </label>
                        <label>
                          Roll Number *
                          <input required value={regForm.rollNumber} onChange={(e) => setRegForm({ ...regForm, rollNumber: e.target.value })} />
                        </label>
                        <label>
                          Academic Session *
                          <select value={regForm.academicSessionId} onChange={(e) => setRegForm({ ...regForm, academicSessionId: e.target.value })}>
                            {(academicConfig.sessions || []).filter((s) => s.status !== "Inactive").map((s) => (
                              <option key={s.id} value={s.id}>{s.label}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Academic Year Level *
                          <select
                            value={regForm.yearLevel}
                            disabled={Boolean(inviteInfo.yearLevel)}
                            onChange={(e) => setRegForm({ ...regForm, yearLevel: e.target.value })}
                          >
                            {ACADEMIC_YEAR_LEVELS.map((y) => (
                              <option key={y} value={y}>{y}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Semester *
                          <select value={regForm.semesterId} onChange={(e) => setRegForm({ ...regForm, semesterId: e.target.value })}>
                            {filteredSemesters.map((s) => (
                              <option key={s.id} value={s.id}>{s.name} ({s.yearLevel})</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Division *
                          <select
                            value={regForm.division}
                            disabled={Boolean(inviteInfo.division)}
                            onChange={(e) => setRegForm({ ...regForm, division: e.target.value })}
                          >
                            {(academicConfig.divisions || []).map((d) => (
                              <option key={d.id} value={d.name}>{d.name}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Practical Batch *
                          <select
                            value={regForm.batch}
                            disabled={Boolean(inviteInfo.batch)}
                            onChange={(e) => setRegForm({ ...regForm, batch: e.target.value })}
                          >
                            {(academicConfig.batches || []).map((b) => (
                              <option key={b.id} value={b.name}>{b.name}</option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}

                    {inviteInfo.roleType === "OperationsStaff" && (
                      <>
                        <label>
                          Employee ID *
                          <input required value={regForm.employeeId} onChange={(e) => setRegForm({ ...regForm, employeeId: e.target.value })} />
                        </label>
                        <label>
                          Requested Designation *
                          <select
                            value={regForm.requestedDesignation}
                            disabled={Boolean(inviteInfo.requestedDesignation)}
                            onChange={(e) => setRegForm({ ...regForm, requestedDesignation: e.target.value })}
                          >
                            {STAFF_DESIGNATIONS.map((d) => (
                              <option key={d} value={d}>{d}</option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}

                    <label>
                      Create Username *
                      <input required minLength={3} value={regForm.username} onChange={(e) => setRegForm({ ...regForm, username: e.target.value })} />
                    </label>
                    <label>
                      Create Password (min 8 chars, upper/lower/digit) *
                      <input required type="password" minLength={8} value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })} />
                    </label>
                    <label>
                      Confirm Password *
                      <input required type="password" value={regForm.confirmPassword} onChange={(e) => setRegForm({ ...regForm, confirmPassword: e.target.value })} />
                    </label>

                    <div className="inventory-full-span modal-actions">
                      <button type="submit" className="primary-button" disabled={busy}>
                        {busy ? "Submitting..." : "Submit Registration for Approval"}
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* REGISTRATION STATUS & CORRECTION SUBMISSION VIEW */}
      {view === "status" && (
        <section className="auth-card-wrap">
          <div className="panel auth-card">
            <button type="button" className="text-link" onClick={() => setView("landing")}>
              <ArrowLeft size={14} /> Back to access portals
            </button>
            <div className="auth-card-head">
              <span className="eyebrow">Restricted application tracker</span>
              <h2>Check Registration Status</h2>
              <p>Enter your username/email and the tracking code provided at registration.</p>
            </div>
            <form className="auth-form" onSubmit={handleStatusLookup}>
              <label>
                Username or Institutional Email *
                <input required value={statusIdentifier} onChange={(e) => setStatusIdentifier(e.target.value)} />
              </label>
              <label>
                Tracking Code *
                <input required value={statusCode} onChange={(e) => setStatusCode(e.target.value)} />
              </label>
              {statusError && <div className="form-error" role="alert">{statusError}</div>}
              <button type="submit" className="primary-button" disabled={busy}>
                Check Status
              </button>
            </form>

            {statusResult && (
              <div className="series-preview-box" style={{ marginTop: "14px" }}>
                <strong>
                  Status: {statusResult.accountStatus} ({statusResult.roleType})
                </strong>
                <small>Applicant: {statusResult.fullName} ({statusResult.internalUserId})</small>
                {statusResult.correctionNotes && (
                  <div className="alloc-maint-advisory">
                    <ShieldAlert size={14} />
                    <div>
                      <strong>Administrator correction note:</strong> {statusResult.correctionNotes}
                    </div>
                  </div>
                )}
                {statusResult.rejectionReason && (
                  <p className="form-error">Rejection reason: {statusResult.rejectionReason}</p>
                )}

                {statusResult.accountStatus === "CorrectionRequired" && (
                  <form className="auth-form" onSubmit={handleCorrectionSubmit}>
                    <label>
                      Corrected Full Name
                      <input value={corrForm.fullName} onChange={(e) => setCorrForm({ ...corrForm, fullName: e.target.value })} />
                    </label>
                    <label>
                      Corrected Mobile Number
                      <input value={corrForm.mobileNumber} onChange={(e) => setCorrForm({ ...corrForm, mobileNumber: e.target.value })} />
                    </label>
                    {statusResult.roleType === "Student" && (
                      <label>
                        Corrected Roll Number
                        <input value={corrForm.rollNumber} onChange={(e) => setCorrForm({ ...corrForm, rollNumber: e.target.value })} />
                      </label>
                    )}
                    <button type="submit" className="primary-button" disabled={busy}>
                      Resubmit Corrections
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
