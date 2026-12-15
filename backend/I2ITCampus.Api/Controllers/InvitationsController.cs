using System.Text.Json;
using I2ITCampus.Api.Data;
using I2ITCampus.Api.DTOs;
using I2ITCampus.Api.Entities;
using I2ITCampus.Api.Security;
using I2ITCampus.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace I2ITCampus.Api.Controllers;

[ApiController]
[Route("api/invitations")]
public class InvitationsController : ControllerBase
{
    private readonly CampusDbContext _db;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly AuditAndNotificationService _audit;

    private static readonly string[] InviteAllowedRoles =
    [
        CampusRoles.Faculty,
        CampusRoles.Student,
        CampusRoles.OperationsStaff,
    ];

    public InvitationsController(
        CampusDbContext db,
        UserManager<ApplicationUser> userManager,
        AuditAndNotificationService audit)
    {
        _db = db;
        _userManager = userManager;
        _audit = audit;
    }

    /* ---------- Admin Invitation Management ---------- */

    [HttpGet]
    [Authorize(Roles = CampusRoles.Admin)]
    public async Task<IActionResult> ListInvitations()
    {
        var now = DateTime.UtcNow;
        var list = await _db.RegistrationInvitations
            .AsNoTracking()
            .OrderByDescending(i => i.CreatedAtUtc)
            .Select(i => new
            {
                i.Id,
                i.TokenPrefix,
                i.RoleType,
                i.DepartmentId,
                i.YearLevel,
                i.Division,
                i.Batch,
                i.IntendedEmailNormalized,
                i.RequestedDesignation,
                i.MaxUses,
                i.CurrentUses,
                i.CreatedByUserId,
                i.CreatedAtUtc,
                i.ExpiresAtUtc,
                EffectiveStatus = i.Status == InvitationStatuses.Active && i.ExpiresAtUtc <= now
                    ? InvitationStatuses.Expired
                    : i.Status,
                i.ReplacedByInvitationId,
                ApplicationCount = _db.RegistrationApplications.Count(a => a.InvitationId == i.Id),
            })
            .ToListAsync();

        return Ok(list);
    }

    [HttpPost]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateInvitation([FromBody] CreateInvitationRequest req)
    {
        if (!InviteAllowedRoles.Contains(req.RoleType))
        {
            return BadRequest(new { error = "Invitations can only assign Faculty, Student, or OperationsStaff roles. Administrator registration via invitation is prohibited." });
        }

        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var plainToken = SecurityTokenHelper.GenerateSecureToken(32);
        var invite = new RegistrationInvitation
        {
            Id = SecurityTokenHelper.NewId("INV"),
            TokenHash = SecurityTokenHelper.Sha256Hex(plainToken),
            TokenPrefix = plainToken[..8],
            RoleType = req.RoleType,
            DepartmentId = NormalizeNullable(req.DepartmentId),
            YearLevel = NormalizeNullable(req.YearLevel),
            Division = NormalizeNullable(req.Division),
            Batch = NormalizeNullable(req.Batch),
            IntendedEmailNormalized = string.IsNullOrWhiteSpace(req.IntendedEmail)
                ? null
                : req.IntendedEmail.Trim().ToUpperInvariant(),
            RequestedDesignation = NormalizeNullable(req.RequestedDesignation),
            MaxUses = req.MaxUses,
            CurrentUses = 0,
            CreatedByUserId = admin.InternalUserId,
            CreatedAtUtc = DateTime.UtcNow,
            ExpiresAtUtc = DateTime.UtcNow.AddDays(req.ExpiresInDays),
            Status = InvitationStatuses.Active,
        };

        _db.RegistrationInvitations.Add(invite);
        _audit.AddAudit(
            "auth",
            "Registration invitation created",
            "Invitation",
            invite.Id,
            $"{invite.RoleType} ({invite.TokenPrefix}...)",
            admin,
            $"MaxUses={invite.MaxUses}, Expires={invite.ExpiresAtUtc:u}");
        await _db.SaveChangesAsync();

        // Raw token is returned ONLY once upon generation; DB stores only SHA-256 hash.
        return Ok(new
        {
            id = invite.Id,
            token = plainToken,
            tokenPrefix = invite.TokenPrefix,
            roleType = invite.RoleType,
            departmentId = invite.DepartmentId,
            yearLevel = invite.YearLevel,
            division = invite.Division,
            batch = invite.Batch,
            intendedEmail = req.IntendedEmail?.Trim(),
            requestedDesignation = invite.RequestedDesignation,
            maxUses = invite.MaxUses,
            expiresAtUtc = invite.ExpiresAtUtc,
            status = invite.Status,
        });
    }

    [HttpPost("{id}/revoke")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> RevokeInvitation(string id)
    {
        var inv = await _db.RegistrationInvitations.FindAsync(id);
        if (inv == null) return NotFound(new { error = "Invitation not found." });

        var admin = await _userManager.GetUserAsync(User);
        inv.Status = InvitationStatuses.Revoked;
        inv.ConcurrencyVersion += 1;

        _audit.AddAudit("auth", "Invitation revoked", "Invitation", inv.Id, inv.RoleType, admin, $"Revoked prefix {inv.TokenPrefix}");
        await _db.SaveChangesAsync();

        return Ok(new { ok = true, status = inv.Status });
    }

    [HttpPost("{id}/expire")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ExpireInvitation(string id)
    {
        var inv = await _db.RegistrationInvitations.FindAsync(id);
        if (inv == null) return NotFound(new { error = "Invitation not found." });

        var admin = await _userManager.GetUserAsync(User);
        inv.ExpiresAtUtc = DateTime.UtcNow.AddSeconds(-1);
        inv.Status = InvitationStatuses.Expired;
        inv.ConcurrencyVersion += 1;

        _audit.AddAudit("auth", "Invitation expired immediately", "Invitation", inv.Id, inv.RoleType, admin, $"Expired prefix {inv.TokenPrefix}");
        await _db.SaveChangesAsync();

        return Ok(new { ok = true, status = inv.Status });
    }

    [HttpPost("{id}/replace")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ReplaceInvitation(string id)
    {
        var oldInv = await _db.RegistrationInvitations.FindAsync(id);
        if (oldInv == null) return NotFound(new { error = "Invitation not found." });

        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var plainToken = SecurityTokenHelper.GenerateSecureToken(32);
        var newInv = new RegistrationInvitation
        {
            Id = SecurityTokenHelper.NewId("INV"),
            TokenHash = SecurityTokenHelper.Sha256Hex(plainToken),
            TokenPrefix = plainToken[..8],
            RoleType = oldInv.RoleType,
            DepartmentId = oldInv.DepartmentId,
            YearLevel = oldInv.YearLevel,
            Division = oldInv.Division,
            Batch = oldInv.Batch,
            IntendedEmailNormalized = oldInv.IntendedEmailNormalized,
            RequestedDesignation = oldInv.RequestedDesignation,
            MaxUses = Math.Max(1, oldInv.MaxUses - oldInv.CurrentUses),
            CurrentUses = 0,
            CreatedByUserId = admin.InternalUserId,
            CreatedAtUtc = DateTime.UtcNow,
            ExpiresAtUtc = DateTime.UtcNow.AddDays(14),
            Status = InvitationStatuses.Active,
        };

        oldInv.Status = InvitationStatuses.Replaced;
        oldInv.ReplacedByInvitationId = newInv.Id;
        oldInv.ConcurrencyVersion += 1;

        _db.RegistrationInvitations.Add(newInv);
        _audit.AddAudit("auth", "Replacement invitation issued", "Invitation", newInv.Id, newInv.RoleType, admin, $"Replaced {oldInv.Id}");
        await _db.SaveChangesAsync();

        return Ok(new
        {
            id = newInv.Id,
            token = plainToken,
            tokenPrefix = newInv.TokenPrefix,
            roleType = newInv.RoleType,
            maxUses = newInv.MaxUses,
            expiresAtUtc = newInv.ExpiresAtUtc,
        });
    }

    [HttpGet("{id}/applications")]
    [Authorize(Roles = CampusRoles.Admin)]
    public async Task<IActionResult> GetInvitationApplications(string id)
    {
        var apps = await _db.RegistrationApplications
            .AsNoTracking()
            .Include(a => a.User)
            .Where(a => a.InvitationId == id)
            .OrderByDescending(a => a.CreatedAtUtc)
            .Select(a => new
            {
                a.Id,
                a.ApplicantStatus,
                a.CreatedAtUtc,
                a.ReviewedAtUtc,
                UserId = a.User.Id,
                InternalUserId = a.User.InternalUserId,
                FullName = a.User.FullName,
                Username = a.User.UserName,
                Email = a.User.Email,
                a.RoleType,
            })
            .ToListAsync();

        return Ok(apps);
    }

    /* ---------- Public Invitation Validation & Role-Specific Registration ---------- */

    [HttpGet("validate")]
    [AllowAnonymous]
    public async Task<IActionResult> ValidateToken([FromQuery] string token)
    {
        if (string.IsNullOrWhiteSpace(token))
        {
            return BadRequest(new { valid = false, error = "Registration invitation token is missing." });
        }

        var hash = SecurityTokenHelper.Sha256Hex(token.Trim());
        var inv = await _db.RegistrationInvitations.AsNoTracking()
            .FirstOrDefaultAsync(i => i.TokenHash == hash);

        var err = CheckInvitationUsable(inv);
        if (err != null)
        {
            return BadRequest(new { valid = false, error = err });
        }

        var academicSetting = await _db.OperationalSettings.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Key == "academic-config");

        return Ok(new
        {
            valid = true,
            roleType = inv!.RoleType,
            departmentId = inv.DepartmentId,
            yearLevel = inv.YearLevel,
            division = inv.Division,
            batch = inv.Batch,
            hasIntendedEmail = !string.IsNullOrWhiteSpace(inv.IntendedEmailNormalized),
            intendedEmailHint = inv.IntendedEmailNormalized != null
                ? MaskEmail(inv.IntendedEmailNormalized)
                : null,
            requestedDesignation = inv.RequestedDesignation,
            expiresAtUtc = inv.ExpiresAtUtc,
            remainingUses = inv.MaxUses - inv.CurrentUses,
            academicConfigJson = academicSetting?.JsonValue,
        });
    }

    [HttpPost("register/faculty")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> RegisterFaculty([FromBody] RegisterFacultyRequest req)
    {
        if (req.Password != req.ConfirmPassword)
        {
            return BadRequest(new { error = "Password and confirmation password do not match." });
        }

        var normEmpId = SecurityTokenHelper.NormalizeId(req.EmployeeId);
        if (await _db.FacultyProfiles.AnyAsync(f => f.NormalizedEmployeeId == normEmpId) ||
            await _db.OperationsStaffProfiles.AnyAsync(s => s.NormalizedEmployeeId == normEmpId))
        {
            return Conflict(new { error = "Employee ID is already registered." });
        }

        return await ExecuteInviteRegistrationAsync(
            req.Token,
            CampusRoles.Faculty,
            req.FullName,
            req.Username,
            req.Email,
            req.MobileNumber,
            req.DepartmentId,
            req.Password,
            null,
            null,
            async (user, deptName) =>
            {
                _db.FacultyProfiles.Add(new FacultyProfile
                {
                    UserId = user.Id,
                    EmployeeId = req.EmployeeId.Trim(),
                    NormalizedEmployeeId = normEmpId,
                    Designation = req.Designation.Trim(),
                    DepartmentId = user.DepartmentId,
                    DepartmentName = deptName,
                });
                await Task.CompletedTask;
            },
            new { req.EmployeeId, req.Designation, req.DepartmentId });
    }

    [HttpPost("register/student")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> RegisterStudent([FromBody] RegisterStudentRequest req)
    {
        if (req.Password != req.ConfirmPassword)
        {
            return BadRequest(new { error = "Password and confirmation password do not match." });
        }

        var normPrn = SecurityTokenHelper.NormalizeId(req.StudentPrn);
        if (await _db.StudentProfiles.AnyAsync(s => s.NormalizedStudentPrn == normPrn))
        {
            return Conflict(new { error = "Student ID / PRN is already registered." });
        }

        return await ExecuteInviteRegistrationAsync(
            req.Token,
            CampusRoles.Student,
            req.FullName,
            req.Username,
            req.Email,
            req.MobileNumber,
            req.DepartmentId,
            req.Password,
            (inv) =>
            {
                if (!string.IsNullOrWhiteSpace(inv.YearLevel) &&
                    !string.Equals(inv.YearLevel, req.YearLevel.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    return $"Academic year level is locked by invitation to {inv.YearLevel}.";
                }
                if (!string.IsNullOrWhiteSpace(inv.Division) &&
                    !string.Equals(inv.Division, req.Division.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    return $"Division is locked by invitation to {inv.Division}.";
                }
                if (!string.IsNullOrWhiteSpace(inv.Batch) &&
                    !string.Equals(inv.Batch, req.Batch.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    return $"Batch is locked by invitation to {inv.Batch}.";
                }
                return null;
            },
            null,
            async (user, deptName) =>
            {
                _db.StudentProfiles.Add(new StudentProfile
                {
                    UserId = user.Id,
                    StudentPrn = req.StudentPrn.Trim(),
                    NormalizedStudentPrn = normPrn,
                    RollNumber = req.RollNumber.Trim(),
                    DepartmentId = user.DepartmentId,
                    DepartmentName = deptName,
                    AcademicSessionId = req.AcademicSessionId.Trim(),
                    SemesterId = req.SemesterId.Trim(),
                    YearLevel = req.YearLevel.Trim(),
                    Division = req.Division.Trim(),
                    Batch = req.Batch.Trim(),
                });
                await Task.CompletedTask;
            },
            new { req.StudentPrn, req.RollNumber, req.YearLevel, req.SemesterId, req.Division, req.Batch, req.DepartmentId });
    }

    [HttpPost("register/staff")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> RegisterOperationsStaff([FromBody] RegisterOperationsStaffRequest req)
    {
        if (req.Password != req.ConfirmPassword)
        {
            return BadRequest(new { error = "Password and confirmation password do not match." });
        }

        var normEmpId = SecurityTokenHelper.NormalizeId(req.EmployeeId);
        if (await _db.OperationsStaffProfiles.AnyAsync(s => s.NormalizedEmployeeId == normEmpId) ||
            await _db.FacultyProfiles.AnyAsync(f => f.NormalizedEmployeeId == normEmpId))
        {
            return Conflict(new { error = "Employee ID is already registered." });
        }

        return await ExecuteInviteRegistrationAsync(
            req.Token,
            CampusRoles.OperationsStaff,
            req.FullName,
            req.Username,
            req.Email,
            req.MobileNumber,
            req.DepartmentId,
            req.Password,
            (inv) =>
            {
                if (!string.IsNullOrWhiteSpace(inv.RequestedDesignation) &&
                    !string.Equals(inv.RequestedDesignation, req.RequestedDesignation.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    return $"Requested designation is restricted by invitation to {inv.RequestedDesignation}.";
                }
                return null;
            },
            null,
            async (user, deptName) =>
            {
                _db.OperationsStaffProfiles.Add(new OperationsStaffProfile
                {
                    UserId = user.Id,
                    EmployeeId = req.EmployeeId.Trim(),
                    NormalizedEmployeeId = normEmpId,
                    RequestedDesignation = req.RequestedDesignation.Trim(),
                    AssignedDesignation = string.Empty, // Administrator assigns actual designation & permissions during approval
                    DepartmentId = user.DepartmentId,
                    DepartmentName = deptName,
                });
                await Task.CompletedTask;
            },
            new { req.EmployeeId, req.RequestedDesignation, req.DepartmentId });
    }

    /* ---------- Restricted Pending Status & Correction Submission ---------- */

    [HttpPost("status")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CheckApplicationStatus([FromBody] CheckRegistrationStatusRequest req)
    {
        var user = await FindUserByIdentifier(req.Identifier);
        if (user == null)
        {
            return NotFound(new { error = "Registration application not found." });
        }

        var app = await _db.RegistrationApplications
            .AsNoTracking()
            .Where(a => a.UserId == user.Id)
            .OrderByDescending(a => a.CreatedAtUtc)
            .FirstOrDefaultAsync();

        var codeHash = SecurityTokenHelper.Sha256Hex(req.StatusCode.Trim());
        if (app == null || !SecurityTokenHelper.ConstantTimeEquals(app.StatusCheckTokenHash, codeHash))
        {
            return Unauthorized(new { error = "Invalid username/email or registration tracking code." });
        }

        return Ok(new
        {
            internalUserId = user.InternalUserId,
            username = user.UserName,
            fullName = user.FullName,
            roleType = user.RoleType,
            accountStatus = user.AccountStatus,
            correctionNotes = user.CorrectionNotes,
            rejectionReason = user.RejectionOrSuspensionReason,
            submittedAtUtc = app.CreatedAtUtc,
            reviewedAtUtc = app.ReviewedAtUtc,
        });
    }

    [HttpPost("correction")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SubmitCorrection([FromBody] SubmitCorrectionRequest req)
    {
        var user = await FindUserByIdentifier(req.Identifier);
        if (user == null) return NotFound(new { error = "Application not found." });

        var app = await _db.RegistrationApplications
            .Where(a => a.UserId == user.Id)
            .OrderByDescending(a => a.CreatedAtUtc)
            .FirstOrDefaultAsync();

        var codeHash = SecurityTokenHelper.Sha256Hex(req.StatusCode.Trim());
        if (app == null || !SecurityTokenHelper.ConstantTimeEquals(app.StatusCheckTokenHash, codeHash))
        {
            return Unauthorized(new { error = "Invalid registration tracking code." });
        }

        if (user.AccountStatus != AccountStatuses.CorrectionRequired)
        {
            return BadRequest(new { error = $"Corrections cannot be submitted while status is {user.AccountStatus}." });
        }

        if (!string.IsNullOrWhiteSpace(req.FullName)) user.FullName = req.FullName.Trim();
        if (!string.IsNullOrWhiteSpace(req.MobileNumber)) user.MobileNumber = req.MobileNumber.Trim();
        if (!string.IsNullOrWhiteSpace(req.DepartmentId))
        {
            user.DepartmentId = req.DepartmentId.Trim();
            user.DepartmentName = ResolveDepartmentName(req.DepartmentId.Trim());
        }

        if (user.RoleType == CampusRoles.Student)
        {
            var sp = await _db.StudentProfiles.FirstOrDefaultAsync(s => s.UserId == user.Id);
            if (sp != null)
            {
                if (!string.IsNullOrWhiteSpace(req.RollNumber)) sp.RollNumber = req.RollNumber.Trim();
                if (!string.IsNullOrWhiteSpace(req.YearLevel)) sp.YearLevel = req.YearLevel.Trim();
                if (!string.IsNullOrWhiteSpace(req.Division)) sp.Division = req.Division.Trim();
                if (!string.IsNullOrWhiteSpace(req.Batch)) sp.Batch = req.Batch.Trim();
                sp.DepartmentId = user.DepartmentId;
                sp.DepartmentName = user.DepartmentName;
            }
        }
        else if (user.RoleType == CampusRoles.Faculty && !string.IsNullOrWhiteSpace(req.Designation))
        {
            var fp = await _db.FacultyProfiles.FirstOrDefaultAsync(f => f.UserId == user.Id);
            if (fp != null) fp.Designation = req.Designation.Trim();
        }
        else if (user.RoleType == CampusRoles.OperationsStaff && !string.IsNullOrWhiteSpace(req.Designation))
        {
            var op = await _db.OperationsStaffProfiles.FirstOrDefaultAsync(o => o.UserId == user.Id);
            if (op != null) op.RequestedDesignation = req.Designation.Trim();
        }

        user.AccountStatus = AccountStatuses.PendingApproval;
        app.ApplicantStatus = AccountStatuses.PendingApproval;

        _db.ApprovalHistoryEntries.Add(new ApprovalHistoryEntry
        {
            TargetUserId = user.Id,
            Action = "Correction resubmitted",
            FromStatus = AccountStatuses.CorrectionRequired,
            ToStatus = AccountStatuses.PendingApproval,
            ActorUserId = user.InternalUserId,
            ActorName = user.FullName,
            Note = "Applicant resubmitted corrected registration details.",
        });

        _audit.AddNotification(
            "",
            CampusRoles.Admin,
            $"Registration correction submitted · {user.FullName}",
            $"{user.RoleType} applicant {user.FullName} resubmitted corrected details for review.",
            "info");

        await _db.SaveChangesAsync();

        return Ok(new
        {
            ok = true,
            accountStatus = user.AccountStatus,
            message = "Updated registration submitted cleanly for Administrator review.",
        });
    }

    /* ---------- Shared Transactional Registration Helper ---------- */

    private async Task<IActionResult> ExecuteInviteRegistrationAsync(
        string token,
        string expectedRole,
        string fullName,
        string username,
        string email,
        string mobileNumber,
        string departmentId,
        string password,
        Func<RegistrationInvitation, string?>? extraConstraintCheck,
        Func<string, Task>? _,
        Func<ApplicationUser, string, Task> createRoleProfile,
        object summarySnapshot)
    {
        var tokenHash = SecurityTokenHelper.Sha256Hex(token.Trim());
        var inv = await _db.RegistrationInvitations.FirstOrDefaultAsync(i => i.TokenHash == tokenHash);
        var invErr = CheckInvitationUsable(inv);
        if (invErr != null)
        {
            return BadRequest(new { error = invErr });
        }

        if (!string.Equals(inv!.RoleType, expectedRole, StringComparison.Ordinal))
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                error = $"This invitation is restricted to {inv.RoleType} registration.",
            });
        }

        if (!string.IsNullOrWhiteSpace(inv.DepartmentId) &&
            !string.Equals(inv.DepartmentId, departmentId.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { error = $"Department is restricted by invitation to {inv.DepartmentId}." });
        }

        if (!string.IsNullOrWhiteSpace(inv.IntendedEmailNormalized) &&
            !string.Equals(inv.IntendedEmailNormalized, email.Trim().ToUpperInvariant(), StringComparison.Ordinal))
        {
            return BadRequest(new { error = "Registration email does not match the email restricted on this invitation." });
        }

        var extraErr = extraConstraintCheck?.Invoke(inv);
        if (extraErr != null)
        {
            return BadRequest(new { error = extraErr });
        }

        var cleanUsername = username.Trim();
        var cleanEmail = email.Trim();
        if (await _userManager.FindByNameAsync(cleanUsername) != null)
        {
            return Conflict(new { error = "Username is already taken." });
        }
        if (await _userManager.FindByEmailAsync(cleanEmail) != null)
        {
            return Conflict(new { error = "Institutional email is already registered." });
        }

        await using var tx = await _db.Database.BeginTransactionAsync();

        // Atomic conditional increment on MaxUses guarantees concurrent usage limits cannot be exceeded
        var now = DateTime.UtcNow;
        var rowsAffected = await _db.RegistrationInvitations
            .Where(i =>
                i.Id == inv.Id &&
                i.Status == InvitationStatuses.Active &&
                i.ExpiresAtUtc > now &&
                i.CurrentUses < i.MaxUses)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(i => i.CurrentUses, i => i.CurrentUses + 1)
                .SetProperty(i => i.Status, i => i.CurrentUses + 1 >= i.MaxUses ? InvitationStatuses.Exhausted : InvitationStatuses.Active)
                .SetProperty(i => i.ConcurrencyVersion, i => i.ConcurrencyVersion + 1));

        if (rowsAffected == 0)
        {
            await tx.RollbackAsync();
            return BadRequest(new { error = "Invitation usage limit reached, expired, or revoked concurrently." });
        }

        var deptName = ResolveDepartmentName(departmentId.Trim());
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid().ToString(),
            InternalUserId = SecurityTokenHelper.NewId("USR"),
            UserName = cleanUsername,
            Email = cleanEmail,
            EmailConfirmed = false,
            FullName = fullName.Trim(),
            MobileNumber = mobileNumber.Trim(),
            RoleType = inv.RoleType, // Strictly derived from validated DB invitation, never client role input
            DepartmentId = departmentId.Trim(),
            DepartmentName = deptName,
            AccountStatus = AccountStatuses.PendingApproval,
            InstitutionalIdVerified = false,
            CreatedAtUtc = now,
        };

        var createUserResult = await _userManager.CreateAsync(user, password);
        if (!createUserResult.Succeeded)
        {
            await tx.RollbackAsync();
            return BadRequest(new { error = string.Join(" ", createUserResult.Errors.Select(e => e.Description)) });
        }

        await _userManager.AddToRoleAsync(user, inv.RoleType);
        await createRoleProfile(user, deptName);

        var statusTrackingCode = SecurityTokenHelper.GenerateSecureToken(9).ToUpperInvariant();
        _db.RegistrationApplications.Add(new RegistrationApplication
        {
            Id = SecurityTokenHelper.NewId("APP"),
            InvitationId = inv.Id,
            UserId = user.Id,
            RoleType = inv.RoleType,
            SubmittedSnapshotJson = JsonSerializer.Serialize(summarySnapshot),
            ApplicantStatus = AccountStatuses.PendingApproval,
            StatusCheckTokenHash = SecurityTokenHelper.Sha256Hex(statusTrackingCode),
            CreatedAtUtc = now,
        });

        _db.ApprovalHistoryEntries.Add(new ApprovalHistoryEntry
        {
            TargetUserId = user.Id,
            Action = "Registration submitted",
            FromStatus = "",
            ToStatus = AccountStatuses.PendingApproval,
            ActorUserId = user.InternalUserId,
            ActorName = user.FullName,
            Note = $"Registered via invitation {inv.Id}",
        });

        _audit.AddNotification(
            "",
            CampusRoles.Admin,
            $"New registration awaiting approval · {user.FullName}",
            $"{user.RoleType} applicant ({user.UserName}) requires verification and approval.",
            "info");

        _audit.AddAudit(
            "auth",
            "User registered via invitation",
            "Registration",
            user.InternalUserId,
            user.FullName,
            user,
            $"Role: {inv.RoleType}, Status: PendingApproval");

        await _db.SaveChangesAsync();
        await tx.CommitAsync();

        return Ok(new
        {
            ok = true,
            accountStatus = AccountStatuses.PendingApproval,
            username = user.UserName,
            statusTrackingCode,
            message = "Registration received. Your account remains Pending Approval until verified by the Campus Administrator.",
        });
    }

    private async Task<ApplicationUser?> FindUserByIdentifier(string identifier)
    {
        var clean = identifier.Trim();
        return await _userManager.FindByNameAsync(clean)
            ?? await _userManager.FindByEmailAsync(clean);
    }

    private static string? CheckInvitationUsable(RegistrationInvitation? inv)
    {
        if (inv == null) return "Invalid registration invitation token.";
        if (inv.Status == InvitationStatuses.Revoked) return "This registration invitation has been revoked.";
        if (inv.Status == InvitationStatuses.Replaced) return "This invitation has been replaced by a newer invitation.";
        if (inv.Status == InvitationStatuses.Exhausted || inv.CurrentUses >= inv.MaxUses)
        {
            return "This registration invitation has reached its maximum usage limit.";
        }
        if (inv.Status == InvitationStatuses.Expired || inv.ExpiresAtUtc <= DateTime.UtcNow)
        {
            return "This registration invitation has expired.";
        }
        return null;
    }

    private static string? NormalizeNullable(string? v) =>
        string.IsNullOrWhiteSpace(v) ? null : v.Trim();

    private static string MaskEmail(string upperEmail)
    {
        var at = upperEmail.IndexOf('@');
        if (at <= 1) return "***";
        return $"{upperEmail[0]}***{upperEmail[(at - 1)..].ToLowerInvariant()}";
    }

    private string ResolveDepartmentName(string deptId)
    {
        // Map known department codes cleanly; custom IDs preserve ID as fallback
        return deptId switch
        {
            "DEPT-COMP" => "Computer Engineering",
            "DEPT-IT" => "Information Technology",
            "DEPT-ETC" => "Electronics & Telecommunication",
            "DEPT-RC" => "Research Centre",
            _ => deptId,
        };
    }
}
