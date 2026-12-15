using System.Text;
using I2ITCampus.Api.Data;
using I2ITCampus.Api.DTOs;
using I2ITCampus.Api.Entities;
using I2ITCampus.Api.Security;
using I2ITCampus.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace I2ITCampus.Api.Controllers;

[ApiController]
[Route("api/users")]
[Authorize(Roles = CampusRoles.Admin)]
public class UsersController : ControllerBase
{
    private readonly CampusDbContext _db;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly AuditAndNotificationService _audit;

    public UsersController(
        CampusDbContext db,
        UserManager<ApplicationUser> userManager,
        AuditAndNotificationService audit)
    {
        _db = db;
        _userManager = userManager;
        _audit = audit;
    }

    [HttpGet("overview")]
    public async Task<IActionResult> GetOverview()
    {
        var users = await _db.Users.AsNoTracking().ToListAsync();
        var now = DateTime.UtcNow;
        var activeInvites = await _db.RegistrationInvitations
            .CountAsync(i => i.Status == InvitationStatuses.Active && i.ExpiresAtUtc > now && i.CurrentUses < i.MaxUses);

        return Ok(new
        {
            totalUsers = users.Count,
            pendingApprovals = users.Count(u => u.AccountStatus == AccountStatuses.PendingApproval),
            correctionRequired = users.Count(u => u.AccountStatus == AccountStatuses.CorrectionRequired),
            activeUsers = users.Count(u => u.AccountStatus == AccountStatuses.Active),
            suspendedOrDeactivated = users.Count(u => u.AccountStatus == AccountStatuses.Suspended || u.AccountStatus == AccountStatuses.Deactivated),
            rejectedUsers = users.Count(u => u.AccountStatus == AccountStatuses.Rejected),
            facultyCount = users.Count(u => u.RoleType == CampusRoles.Faculty),
            studentCount = users.Count(u => u.RoleType == CampusRoles.Student),
            staffCount = users.Count(u => u.RoleType == CampusRoles.OperationsStaff),
            adminCount = users.Count(u => u.RoleType == CampusRoles.Admin),
            activeInvitations = activeInvites,
        });
    }

    [HttpGet("permissions-catalog")]
    public async Task<IActionResult> GetPermissionsCatalog()
    {
        var definitions = await _db.PermissionDefinitions.AsNoTracking().OrderBy(p => p.Category).ToListAsync();
        var templates = await _db.PermissionTemplates.AsNoTracking().OrderBy(t => t.Name).ToListAsync();
        return Ok(new { definitions, templates });
    }

    [HttpGet]
    public async Task<IActionResult> ListUsers(
        [FromQuery] string? q,
        [FromQuery] string? roleType,
        [FromQuery] string? departmentId,
        [FromQuery] string? status)
    {
        var query = _db.Users.AsNoTracking()
            .Include(u => u.FacultyProfile)
            .Include(u => u.StudentProfile)
            .Include(u => u.OperationsStaffProfile)
            .Include(u => u.PermissionAssignments)
            .Include(u => u.ResourceAssignments)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(roleType) && roleType != "All")
        {
            query = query.Where(u => u.RoleType == roleType);
        }
        if (!string.IsNullOrWhiteSpace(departmentId) && departmentId != "All")
        {
            query = query.Where(u => u.DepartmentId == departmentId || u.DepartmentName == departmentId);
        }
        if (!string.IsNullOrWhiteSpace(status) && status != "All")
        {
            query = query.Where(u => u.AccountStatus == status);
        }

        var list = await query.OrderByDescending(u => u.CreatedAtUtc).ToListAsync();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            list = list.Where(u =>
                u.FullName.ToLowerInvariant().Contains(term) ||
                (u.UserName ?? "").ToLowerInvariant().Contains(term) ||
                (u.Email ?? "").ToLowerInvariant().Contains(term) ||
                u.InternalUserId.ToLowerInvariant().Contains(term) ||
                (u.FacultyProfile?.EmployeeId ?? "").ToLowerInvariant().Contains(term) ||
                (u.StudentProfile?.StudentPrn ?? "").ToLowerInvariant().Contains(term) ||
                (u.OperationsStaffProfile?.EmployeeId ?? "").ToLowerInvariant().Contains(term)
            ).ToList();
        }

        return Ok(list.Select(ToSafeAdminUserDto));
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetUserDetail(string id)
    {
        var user = await _db.Users.AsNoTracking()
            .Include(u => u.FacultyProfile)
            .Include(u => u.StudentProfile)
            .Include(u => u.OperationsStaffProfile)
            .Include(u => u.PermissionAssignments)
            .Include(u => u.ResourceAssignments)
            .FirstOrDefaultAsync(u => u.Id == id || u.InternalUserId == id);

        if (user == null) return NotFound(new { error = "User not found." });

        var approvalHistory = await _db.ApprovalHistoryEntries
            .AsNoTracking()
            .Where(h => h.TargetUserId == user.Id)
            .OrderByDescending(h => h.CreatedAtUtc)
            .ToListAsync();

        var activityHistory = await _db.AuditHistoryEntries
            .AsNoTracking()
            .Where(a => a.ActorUserId == user.InternalUserId || a.EntityId == user.InternalUserId)
            .OrderByDescending(a => a.CreatedAtUtc)
            .Take(40)
            .ToListAsync();

        return Ok(new
        {
            user = ToSafeAdminUserDto(user),
            approvalHistory,
            activityHistory,
        });
    }

    [HttpPost("{id}/approve")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ApproveUser(string id, [FromBody] ApproveUserRequest req)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var user = await _db.Users
            .Include(u => u.FacultyProfile)
            .Include(u => u.StudentProfile)
            .Include(u => u.OperationsStaffProfile)
            .FirstOrDefaultAsync(u => u.Id == id);

        if (user == null) return NotFound(new { error = "User not found." });
        if (user.Id == admin.Id)
        {
            return StatusCode(StatusCodes.Status403Forbidden, new { error = "Administrator cannot self-approve." });
        }

        var previousStatus = user.AccountStatus;
        if (!string.IsNullOrWhiteSpace(req.DepartmentId))
        {
            user.DepartmentId = req.DepartmentId.Trim();
            user.DepartmentName = req.DepartmentName?.Trim() ?? user.DepartmentName;
        }

        if (user.StudentProfile != null)
        {
            if (!string.IsNullOrWhiteSpace(req.AcademicSessionId)) user.StudentProfile.AcademicSessionId = req.AcademicSessionId.Trim();
            if (!string.IsNullOrWhiteSpace(req.SemesterId)) user.StudentProfile.SemesterId = req.SemesterId.Trim();
            if (!string.IsNullOrWhiteSpace(req.YearLevel)) user.StudentProfile.YearLevel = req.YearLevel.Trim();
            if (!string.IsNullOrWhiteSpace(req.Division)) user.StudentProfile.Division = req.Division.Trim();
            if (!string.IsNullOrWhiteSpace(req.Batch)) user.StudentProfile.Batch = req.Batch.Trim();
            if (!string.IsNullOrWhiteSpace(req.RollNumber)) user.StudentProfile.RollNumber = req.RollNumber.Trim();
            user.StudentProfile.DepartmentId = user.DepartmentId;
            user.StudentProfile.DepartmentName = user.DepartmentName;
        }

        if (user.OperationsStaffProfile != null)
        {
            user.OperationsStaffProfile.AssignedDesignation = !string.IsNullOrWhiteSpace(req.AssignedDesignation)
                ? req.AssignedDesignation.Trim()
                : user.OperationsStaffProfile.RequestedDesignation;
            user.OperationsStaffProfile.DepartmentId = user.DepartmentId;
            user.OperationsStaffProfile.DepartmentName = user.DepartmentName;
        }

        // Assign permissions & resources explicitly (deny by default unless granted)
        if (req.PermissionCodes != null)
        {
            await ReplaceUserPermissions(user.Id, req.PermissionCodes, admin.InternalUserId);
        }
        if (req.ResourceAssignments != null)
        {
            await ReplaceUserResources(user.Id, req.ResourceAssignments, admin.InternalUserId);
        }

        user.AccountStatus = AccountStatuses.Active;
        user.InstitutionalIdVerified = true;
        user.EmailConfirmed = true;
        user.ApprovedAtUtc = DateTime.UtcNow;
        user.ApprovedByUserId = admin.InternalUserId;
        user.CorrectionNotes = null;
        user.RejectionOrSuspensionReason = null;

        var app = await _db.RegistrationApplications.FirstOrDefaultAsync(a => a.UserId == user.Id);
        if (app != null)
        {
            app.ApplicantStatus = AccountStatuses.Active;
            app.ReviewedByUserId = admin.InternalUserId;
            app.ReviewedAtUtc = DateTime.UtcNow;
        }

        _db.ApprovalHistoryEntries.Add(new ApprovalHistoryEntry
        {
            TargetUserId = user.Id,
            Action = "Registration approved",
            FromStatus = previousStatus,
            ToStatus = AccountStatuses.Active,
            ActorUserId = admin.InternalUserId,
            ActorName = admin.FullName,
            Note = req.Note ?? "Verified institutional identity & activated account.",
        });

        _audit.AddNotification(
            user.Id,
            user.RoleType,
            "Account approved & activated",
            $"Your {user.RoleType} account has been verified and activated. You may now sign in.",
            "success");

        _audit.AddAudit("auth", "Approved user registration", "User", user.InternalUserId, user.FullName, admin, $"Approved role {user.RoleType}");
        await _db.SaveChangesAsync();

        return Ok(new { ok = true, accountStatus = user.AccountStatus });
    }

    [HttpPost("{id}/reject")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> RejectUser(string id, [FromBody] ReasonRequest req)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var user = await _db.Users.FindAsync(id);
        if (user == null) return NotFound();
        if (user.RoleType == CampusRoles.Admin) return BadRequest(new { error = "Cannot reject an Administrator account." });

        var prev = user.AccountStatus;
        user.AccountStatus = AccountStatuses.Rejected;
        user.RejectionOrSuspensionReason = req.Reason.Trim();
        user.SecuritySessionVersion += 1;

        var app = await _db.RegistrationApplications.FirstOrDefaultAsync(a => a.UserId == user.Id);
        if (app != null)
        {
            app.ApplicantStatus = AccountStatuses.Rejected;
            app.ReviewedByUserId = admin.InternalUserId;
            app.ReviewedAtUtc = DateTime.UtcNow;
        }

        _db.ApprovalHistoryEntries.Add(new ApprovalHistoryEntry
        {
            TargetUserId = user.Id,
            Action = "Registration rejected",
            FromStatus = prev,
            ToStatus = AccountStatuses.Rejected,
            ActorUserId = admin.InternalUserId,
            ActorName = admin.FullName,
            Note = req.Reason.Trim(),
        });

        _audit.AddNotification(user.Id, user.RoleType, "Registration rejected", req.Reason.Trim(), "warning");
        _audit.AddAudit("auth", "Rejected user registration", "User", user.InternalUserId, user.FullName, admin, req.Reason.Trim());
        await _db.SaveChangesAsync();

        return Ok(new { ok = true, accountStatus = user.AccountStatus });
    }

    [HttpPost("{id}/request-correction")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> RequestCorrection(string id, [FromBody] ReasonRequest req)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var user = await _db.Users.FindAsync(id);
        if (user == null) return NotFound();

        var prev = user.AccountStatus;
        user.AccountStatus = AccountStatuses.CorrectionRequired;
        user.CorrectionNotes = req.Reason.Trim();

        var app = await _db.RegistrationApplications.FirstOrDefaultAsync(a => a.UserId == user.Id);
        if (app != null)
        {
            app.ApplicantStatus = AccountStatuses.CorrectionRequired;
            app.CorrectionRequestedMessage = req.Reason.Trim();
            app.ReviewedByUserId = admin.InternalUserId;
            app.ReviewedAtUtc = DateTime.UtcNow;
        }

        _db.ApprovalHistoryEntries.Add(new ApprovalHistoryEntry
        {
            TargetUserId = user.Id,
            Action = "Correction requested",
            FromStatus = prev,
            ToStatus = AccountStatuses.CorrectionRequired,
            ActorUserId = admin.InternalUserId,
            ActorName = admin.FullName,
            Note = req.Reason.Trim(),
        });

        _audit.AddNotification(user.Id, user.RoleType, "Registration correction requested", req.Reason.Trim(), "warning");
        _audit.AddAudit("auth", "Requested registration correction", "User", user.InternalUserId, user.FullName, admin, req.Reason.Trim());
        await _db.SaveChangesAsync();

        return Ok(new { ok = true, accountStatus = user.AccountStatus });
    }

    [HttpPost("{id}/suspend")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SuspendUser(string id, [FromBody] ReasonRequest req)
    {
        return await ChangeAccountState(id, AccountStatuses.Suspended, req.Reason.Trim(), "Account suspended");
    }

    [HttpPost("{id}/deactivate")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DeactivateUser(string id, [FromBody] ReasonRequest req)
    {
        return await ChangeAccountState(id, AccountStatuses.Deactivated, req.Reason.Trim(), "Account deactivated");
    }

    [HttpPost("{id}/reactivate")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ReactivateUser(string id)
    {
        return await ChangeAccountState(id, AccountStatuses.Active, "Reactivated by Administrator", "Account reactivated");
    }

    [HttpPost("{id}/revoke-sessions")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> RevokeUserSessions(string id)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();
        var user = await _db.Users.FindAsync(id);
        if (user == null) return NotFound();

        user.SecuritySessionVersion += 1;
        await _userManager.UpdateSecurityStampAsync(user);
        _audit.AddAudit("auth", "Active user sessions revoked", "User", user.InternalUserId, user.FullName, admin, $"Session version incremented to {user.SecuritySessionVersion}");
        await _db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    [HttpPut("{id}/access")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateUserAccess(string id, [FromBody] UpdateUserAccessRequest req)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var user = await _db.Users
            .Include(u => u.FacultyProfile)
            .Include(u => u.StudentProfile)
            .Include(u => u.OperationsStaffProfile)
            .FirstOrDefaultAsync(u => u.Id == id);
        if (user == null) return NotFound();

        if (!string.IsNullOrWhiteSpace(req.DepartmentId))
        {
            user.DepartmentId = req.DepartmentId.Trim();
            user.DepartmentName = req.DepartmentName?.Trim() ?? user.DepartmentName;
        }
        if (user.StudentProfile != null)
        {
            if (!string.IsNullOrWhiteSpace(req.AcademicSessionId)) user.StudentProfile.AcademicSessionId = req.AcademicSessionId.Trim();
            if (!string.IsNullOrWhiteSpace(req.SemesterId)) user.StudentProfile.SemesterId = req.SemesterId.Trim();
            if (!string.IsNullOrWhiteSpace(req.YearLevel)) user.StudentProfile.YearLevel = req.YearLevel.Trim();
            if (!string.IsNullOrWhiteSpace(req.Division)) user.StudentProfile.Division = req.Division.Trim();
            if (!string.IsNullOrWhiteSpace(req.Batch)) user.StudentProfile.Batch = req.Batch.Trim();
            if (!string.IsNullOrWhiteSpace(req.RollNumber)) user.StudentProfile.RollNumber = req.RollNumber.Trim();
            user.StudentProfile.DepartmentId = user.DepartmentId;
            user.StudentProfile.DepartmentName = user.DepartmentName;
        }
        if (user.OperationsStaffProfile != null && !string.IsNullOrWhiteSpace(req.AssignedDesignation))
        {
            user.OperationsStaffProfile.AssignedDesignation = req.AssignedDesignation.Trim();
        }
        if (req.PermissionCodes != null)
        {
            await ReplaceUserPermissions(user.Id, req.PermissionCodes, admin.InternalUserId);
        }
        if (req.ResourceAssignments != null)
        {
            await ReplaceUserResources(user.Id, req.ResourceAssignments, admin.InternalUserId);
        }

        _audit.AddNotification(user.Id, user.RoleType, "Permissions or assignments updated", "Administrator updated your campus role assignments.", "info");
        _audit.AddAudit("auth", "Updated permissions & resources", "User", user.InternalUserId, user.FullName, admin, $"Perms: {req.PermissionCodes?.Length ?? 0}, Resources: {req.ResourceAssignments?.Length ?? 0}");
        await _db.SaveChangesAsync();

        return Ok(new { ok = true });
    }

    [HttpPost("{id}/reset-password")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> AdminResetPassword(string id, [FromBody] AdminResetPasswordRequest req)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound();

        var removeRes = await _userManager.RemovePasswordAsync(user);
        if (!removeRes.Succeeded)
        {
            return BadRequest(new { error = string.Join(" ", removeRes.Errors.Select(e => e.Description)) });
        }
        var addRes = await _userManager.AddPasswordAsync(user, req.TemporaryPassword);
        if (!addRes.Succeeded)
        {
            return BadRequest(new { error = string.Join(" ", addRes.Errors.Select(e => e.Description)) });
        }

        user.MustChangePasswordOnLogin = req.MustChangeOnLogin;
        user.SecuritySessionVersion += 1;
        await _userManager.UpdateSecurityStampAsync(user);

        _audit.AddAudit("auth", "Admin assisted password reset", "User", user.InternalUserId, user.FullName, admin, "Temporary password configured cleanly; active sessions revoked.");
        await _db.SaveChangesAsync();

        return Ok(new { ok = true, message = "Temporary password configured cleanly and prior sessions revoked." });
    }

    [HttpGet("audit-history")]
    public async Task<IActionResult> GetAccessHistory([FromQuery] string? scope)
    {
        var q = _db.AuditHistoryEntries.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(scope) && scope != "All")
        {
            q = q.Where(a => a.Scope == scope);
        }
        var items = await q.OrderByDescending(a => a.CreatedAtUtc).Take(200).ToListAsync();
        return Ok(items);
    }

    [HttpGet("export")]
    public async Task<IActionResult> ExportUsersCsv()
    {
        var users = await _db.Users.AsNoTracking()
            .Include(u => u.FacultyProfile)
            .Include(u => u.StudentProfile)
            .Include(u => u.OperationsStaffProfile)
            .OrderBy(u => u.RoleType)
            .ThenBy(u => u.FullName)
            .ToListAsync();

        var sb = new StringBuilder();
        sb.AppendLine("InternalUserId,Username,FullName,Role,Department,AccountStatus,InstitutionalId,CreatedAtUtc");
        foreach (var u in users)
        {
            var instId = u.FacultyProfile?.EmployeeId
                ?? u.StudentProfile?.StudentPrn
                ?? u.OperationsStaffProfile?.EmployeeId
                ?? "";
            sb.AppendLine(string.Join(",",
                CsvEscape(u.InternalUserId),
                CsvEscape(u.UserName ?? ""),
                CsvEscape(u.FullName),
                CsvEscape(u.RoleType),
                CsvEscape(u.DepartmentName),
                CsvEscape(u.AccountStatus),
                CsvEscape(instId),
                CsvEscape(u.CreatedAtUtc.ToString("O"))
            ));
        }

        return File(Encoding.UTF8.GetBytes(sb.ToString()), "text/csv", "i2it-users-export.csv");
    }

    private async Task<IActionResult> ChangeAccountState(string id, string nextStatus, string reason, string auditAction)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var user = await _db.Users.FindAsync(id);
        if (user == null) return NotFound();

        if (user.RoleType == CampusRoles.Admin && nextStatus != AccountStatuses.Active)
        {
            var otherActiveAdmins = await _db.Users.CountAsync(u =>
                u.RoleType == CampusRoles.Admin &&
                u.AccountStatus == AccountStatuses.Active &&
                u.Id != user.Id);
            if (otherActiveAdmins == 0)
            {
                return Conflict(new { error = "Cannot suspend or deactivate the last active Administrator account." });
            }
        }

        var prev = user.AccountStatus;
        user.AccountStatus = nextStatus;
        user.RejectionOrSuspensionReason = nextStatus == AccountStatuses.Active ? null : reason;
        if (nextStatus != AccountStatuses.Active)
        {
            user.SecuritySessionVersion += 1;
            await _userManager.UpdateSecurityStampAsync(user);
        }

        _db.ApprovalHistoryEntries.Add(new ApprovalHistoryEntry
        {
            TargetUserId = user.Id,
            Action = auditAction,
            FromStatus = prev,
            ToStatus = nextStatus,
            ActorUserId = admin.InternalUserId,
            ActorName = admin.FullName,
            Note = reason,
        });

        _audit.AddNotification(
            user.Id,
            user.RoleType,
            auditAction,
            reason,
            nextStatus == AccountStatuses.Active ? "success" : "warning");

        _audit.AddAudit("auth", auditAction, "User", user.InternalUserId, user.FullName, admin, reason);
        await _db.SaveChangesAsync();

        return Ok(new { ok = true, accountStatus = user.AccountStatus });
    }

    private async Task ReplaceUserPermissions(string userId, IEnumerable<string> codes, string adminInternalId)
    {
        var validCodes = await _db.PermissionDefinitions.Select(p => p.Code).ToListAsync();
        var validSet = validCodes.ToHashSet(StringComparer.OrdinalIgnoreCase);

        var existing = await _db.UserPermissionAssignments.Where(p => p.UserId == userId).ToListAsync();
        _db.UserPermissionAssignments.RemoveRange(existing);

        foreach (var c in codes.Where(x => validSet.Contains(x)).Distinct(StringComparer.OrdinalIgnoreCase))
        {
            _db.UserPermissionAssignments.Add(new UserPermissionAssignment
            {
                UserId = userId,
                PermissionCode = c,
                AssignedByUserId = adminInternalId,
                AssignedAtUtc = DateTime.UtcNow,
            });
        }
    }

    private async Task ReplaceUserResources(string userId, IEnumerable<ResourceAssignmentDto> items, string adminInternalId)
    {
        var existing = await _db.UserResourceAssignments.Where(r => r.UserId == userId).ToListAsync();
        _db.UserResourceAssignments.RemoveRange(existing);

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in items)
        {
            if (!ResourceTypes.All.Contains(item.ResourceType)) continue;
            var key = $"{item.ResourceType}:{item.ResourceId.Trim()}";
            if (!seen.Add(key)) continue;

            _db.UserResourceAssignments.Add(new UserResourceAssignment
            {
                UserId = userId,
                ResourceType = item.ResourceType,
                ResourceId = item.ResourceId.Trim(),
                AssignedByUserId = adminInternalId,
                AssignedAtUtc = DateTime.UtcNow,
            });
        }
    }

    private static object ToSafeAdminUserDto(ApplicationUser u) => new
    {
        id = u.Id,
        internalUserId = u.InternalUserId,
        username = u.UserName,
        fullName = u.FullName,
        email = u.Email,
        mobileNumber = u.MobileNumber,
        roleType = u.RoleType,
        departmentId = u.DepartmentId,
        departmentName = u.DepartmentName,
        accountStatus = u.AccountStatus,
        institutionalIdVerified = u.InstitutionalIdVerified,
        createdAtUtc = u.CreatedAtUtc,
        approvedAtUtc = u.ApprovedAtUtc,
        approvedByUserId = u.ApprovedByUserId,
        reason = u.RejectionOrSuspensionReason,
        correctionNotes = u.CorrectionNotes,
        permissions = u.PermissionAssignments.Select(p => p.PermissionCode).ToArray(),
        resourceAssignments = u.ResourceAssignments.Select(r => new { r.ResourceType, r.ResourceId }).ToArray(),
        facultyProfile = u.FacultyProfile == null ? null : new
        {
            u.FacultyProfile.EmployeeId,
            u.FacultyProfile.Designation,
        },
        studentProfile = u.StudentProfile == null ? null : new
        {
            u.StudentProfile.StudentPrn,
            u.StudentProfile.RollNumber,
            u.StudentProfile.AcademicSessionId,
            u.StudentProfile.SemesterId,
            u.StudentProfile.YearLevel,
            u.StudentProfile.Division,
            u.StudentProfile.Batch,
        },
        operationsStaffProfile = u.OperationsStaffProfile == null ? null : new
        {
            u.OperationsStaffProfile.EmployeeId,
            u.OperationsStaffProfile.RequestedDesignation,
            u.OperationsStaffProfile.AssignedDesignation,
        },
    };

    private static string CsvEscape(string raw)
    {
        var v = raw ?? string.Empty;
        if (v.Length > 0 && "=+-@\t\r".Contains(v[0]))
        {
            v = "'" + v;
        }
        return $"\"{v.Replace("\"", "\"\"")}\"";
    }
}
