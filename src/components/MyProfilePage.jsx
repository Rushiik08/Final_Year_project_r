import { useState } from "react";
import { CheckCircle2, KeyRound, ShieldCheck, UserCheck } from "lucide-react";
import { apiRequest } from "../utils/apiClient.js";

export default function MyProfilePage({
  currentUser,
  onProfileUpdated,
  onNotify,
}) {
  const [fullName, setFullName] = useState(currentUser.fullName || "");
  const [mobileNumber, setMobileNumber] = useState(currentUser.mobileNumber || "");
  const [profileMsg, setProfileMsg] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [pwError, setPwError] = useState("");

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileMsg("");
    try {
      const updated = await apiRequest("/api/auth/me/profile", {
        method: "PUT",
        body: { fullName: fullName.trim(), mobileNumber: mobileNumber.trim() },
      });
      onProfileUpdated?.(updated);
      setProfileMsg("Personal contact details saved.");
      onNotify?.("Profile updated.");
    } catch (err) {
      onNotify?.(err.message);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwMsg("");
    setPwError("");
    if (newPassword !== confirmPassword) {
      setPwError("New password and confirmation do not match.");
      return;
    }
    try {
      const res = await apiRequest("/api/auth/me/change-password", {
        method: "POST",
        body: { currentPassword, newPassword, confirmPassword },
      });
      setPwMsg(res.message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      onNotify?.("Password changed successfully.");
    } catch (err) {
      setPwError(err.message || "Failed to update password.");
    }
  };

  const instId =
    currentUser.facultyProfile?.employeeId ||
    currentUser.studentProfile?.studentPrn ||
    currentUser.operationsStaffProfile?.employeeId ||
    "Administrator";

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Authenticated Identity · {currentUser.internalUserId}</span>
          <h1>My Profile & Security Settings</h1>
          <p>
            View verified institutional details and update permitted contact fields or password. Role, status, and resource assignments require Administrator approval.
          </p>
        </div>
      </div>

      <div className="sr-two-col">
        <section className="panel sr-section-stack">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Institutional record (read-only governance fields)</span>
              <h2><UserCheck size={16} /> Identity & Academic / Staff Details</h2>
            </div>
            <span className="tt-pill tt-pill-published">{currentUser.accountStatus}</span>
          </div>

          <div className="ticket-meta-grid">
            <div>
              <span>Username</span>
              <strong>@{currentUser.username}</strong>
            </div>
            <div>
              <span>Institutional ID / PRN</span>
              <strong>{instId}</strong>
            </div>
            <div>
              <span>Email</span>
              <strong>{currentUser.email}</strong>
            </div>
            <div>
              <span>Role & Department</span>
              <strong>{currentUser.roleType} · {currentUser.department}</strong>
            </div>
            {currentUser.studentProfile && (
              <>
                <div>
                  <span>Year / Division / Batch</span>
                  <strong>
                    {currentUser.studentProfile.yearLevel} · Div {currentUser.studentProfile.division} · {currentUser.studentProfile.batch}
                  </strong>
                </div>
                <div>
                  <span>Roll Number / Session</span>
                  <strong>
                    {currentUser.studentProfile.rollNumber} · {currentUser.studentProfile.semesterId}
                  </strong>
                </div>
              </>
            )}
            {currentUser.operationsStaffProfile && (
              <div>
                <span>Assigned Staff Designation</span>
                <strong>
                  {currentUser.operationsStaffProfile.assignedDesignation ||
                    currentUser.operationsStaffProfile.requestedDesignation}
                </strong>
              </div>
            )}
          </div>

          <form className="auth-form" onSubmit={handleSaveProfile}>
            <label>
              Full Name (editable)
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </label>
            <label>
              Mobile Number (editable)
              <input value={mobileNumber} onChange={(e) => setMobileNumber(e.target.value)} />
            </label>
            {profileMsg && (
              <small className="auth-success-box">
                <CheckCircle2 size={14} /> {profileMsg}
              </small>
            )}
            <button type="submit" className="primary-button">Save Contact Details</button>
          </form>
        </section>

        <section className="panel sr-section-stack">
          <div>
            <span className="eyebrow">Account credentials & permissions</span>
            <h2><KeyRound size={16} /> Change Password</h2>
          </div>

          {currentUser.mustChangePasswordOnLogin && (
            <div className="alloc-maint-advisory">
              <span>Administrator set a temporary password for your account. Please change your password now.</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleChangePassword}>
            <label>
              Current Password *
              <input required type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            </label>
            <label>
              New Password (min 8 chars, upper/lower/digit) *
              <input required type="password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </label>
            <label>
              Confirm New Password *
              <input required type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </label>
            {pwError && <div className="form-error">{pwError}</div>}
            {pwMsg && <div className="auth-success-box"><CheckCircle2 size={14} /> {pwMsg}</div>}
            <button type="submit" className="primary-button">Update Password</button>
          </form>

          {currentUser.roleType === "OperationsStaff" && (
            <div className="ticket-box" style={{ marginTop: "8px" }}>
              <h3><ShieldCheck size={14} /> Assigned Permissions & Scope</h3>
              <small>
                Permissions: {(currentUser.permissions || []).join(", ") || "None assigned"}
              </small>
              <small>
                Resources:{" "}
                {(currentUser.resourceAssignments || [])
                  .map((r) => `${r.resourceType}:${r.resourceId}`)
                  .join(", ") || "None assigned"}
              </small>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
