using System.Security.Claims;
using I2ITCampus.Api.Data;
using I2ITCampus.Api.DTOs;
using I2ITCampus.Api.Entities;
using I2ITCampus.Api.Security;
using I2ITCampus.Api.Services;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace I2ITCampus.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly SignInManager<ApplicationUser> _signInManager;
    private readonly CampusDbContext _db;
    private readonly IAntiforgery _antiforgery;
    private readonly AuthorizationAndScopeService _authScope;
    private readonly AuditAndNotificationService _audit;

    public AuthController(
        UserManager<ApplicationUser> userManager,
        SignInManager<ApplicationUser> signInManager,
        CampusDbContext db,
        IAntiforgery antiforgery,
        AuthorizationAndScopeService authScope,
        AuditAndNotificationService audit)
    {
        _userManager = userManager;
        _signInManager = signInManager;
        _db = db;
        _antiforgery = antiforgery;
        _authScope = authScope;
        _audit = audit;
    }

    [HttpGet("csrf")]
    [AllowAnonymous]
    public IActionResult GetCsrfToken()
    {
        var tokens = _antiforgery.GetAndStoreTokens(HttpContext);
        return Ok(new { token = tokens.RequestToken });
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Login([FromBody] LoginRequest req)
    {
        var identifier = req.Identifier.Trim();
        var user = await _userManager.FindByNameAsync(identifier)
            ?? await _userManager.FindByEmailAsync(identifier);

        if (user == null)
        {
            return Unauthorized(new { error = "Invalid username/email or password." });
        }

        // Verify password before exposing specific status (except lockout)
        var passwordCheck = await _signInManager.CheckPasswordSignInAsync(
            user,
            req.Password,
            lockoutOnFailure: true);

        if (passwordCheck.IsLockedOut)
        {
            _audit.AddAudit("auth", "Login locked out", "User", user.InternalUserId, user.FullName, user, "Account temporarily locked due to repeated failed attempts.");
            await _db.SaveChangesAsync();
            return StatusCode(StatusCodes.Status423Locked, new { error = "Account temporarily locked due to multiple failed login attempts. Try again later." });
        }

        if (!passwordCheck.Succeeded)
        {
            return Unauthorized(new { error = "Invalid username/email or password." });
        }

        if (user.AccountStatus != AccountStatuses.Active)
        {
            var reasonMsg = user.AccountStatus switch
            {
                AccountStatuses.PendingApproval => "Your registration is pending Administrator approval.",
                AccountStatuses.CorrectionRequired => $"Corrections required before approval: {user.CorrectionNotes ?? "Check your registration status."}",
                AccountStatuses.Rejected => $"Your registration application was rejected. {user.RejectionOrSuspensionReason ?? ""}",
                AccountStatuses.Suspended => $"Your account has been suspended. {user.RejectionOrSuspensionReason ?? "Contact Administrator."}",
                AccountStatuses.Deactivated => "Your account has been deactivated. Contact Administrator.",
                _ => "Your account is not active.",
            };
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                error = reasonMsg.Trim(),
                accountStatus = user.AccountStatus,
            });
        }

        var roles = await _userManager.GetRolesAsync(user);
        if (!roles.Contains(user.RoleType))
        {
            return Forbid();
        }

        if (!string.IsNullOrWhiteSpace(req.ExpectedPortalRole) &&
            !string.Equals(req.ExpectedPortalRole.Trim(), user.RoleType, StringComparison.OrdinalIgnoreCase))
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                error = $"This login portal is restricted to {req.ExpectedPortalRole} accounts.",
            });
        }

        var claims = new List<Claim>
        {
            new("internal_user_id", user.InternalUserId),
            new("role_type", user.RoleType),
            new("session_version", user.SecuritySessionVersion.ToString()),
        };

        await _signInManager.SignInWithClaimsAsync(user, isPersistent: false, claims);

        // Refresh CSRF token bound to newly authenticated principal
        var csrf = _antiforgery.GetAndStoreTokens(HttpContext);

        _audit.AddAudit("auth", "User signed in", "User", user.InternalUserId, user.FullName, user, $"Role: {user.RoleType}");
        await _db.SaveChangesAsync();

        var profilePayload = await BuildSafeCurrentUserPayload(user);
        return Ok(new
        {
            user = profilePayload,
            csrfToken = csrf.RequestToken,
        });
    }

    [HttpPost("logout")]
    [Authorize]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Logout()
    {
        var user = await _userManager.GetUserAsync(User);
        if (user != null)
        {
            _audit.AddAudit("auth", "User signed out", "User", user.InternalUserId, user.FullName, user, "Explicit session sign out");
            await _db.SaveChangesAsync();
        }
        await HttpContext.SignOutAsync(IdentityConstants.ApplicationScheme);
        return Ok(new { ok = true });
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> GetCurrentUser()
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null || user.AccountStatus != AccountStatuses.Active)
        {
            await HttpContext.SignOutAsync(IdentityConstants.ApplicationScheme);
            return Unauthorized(new { error = "Active authenticated session required." });
        }

        var payload = await BuildSafeCurrentUserPayload(user);
        return Ok(payload);
    }

    [HttpPut("me/profile")]
    [Authorize]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateMyProfile([FromBody] UpdateProfileRequest req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null || user.AccountStatus != AccountStatuses.Active)
        {
            return Unauthorized();
        }

        user.FullName = req.FullName.Trim();
        user.MobileNumber = (req.MobileNumber ?? string.Empty).Trim();

        _audit.AddAudit("auth", "Profile personal info updated", "User", user.InternalUserId, user.FullName, user, "Updated full name / mobile number");
        await _userManager.UpdateAsync(user);
        await _db.SaveChangesAsync();

        return Ok(await BuildSafeCurrentUserPayload(user));
    }

    [HttpPost("me/change-password")]
    [Authorize]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest req)
    {
        if (req.NewPassword != req.ConfirmPassword)
        {
            return BadRequest(new { error = "New password and confirmation do not match." });
        }

        var user = await _userManager.GetUserAsync(User);
        if (user == null || user.AccountStatus != AccountStatuses.Active)
        {
            return Unauthorized();
        }

        var result = await _userManager.ChangePasswordAsync(user, req.CurrentPassword, req.NewPassword);
        if (!result.Succeeded)
        {
            return BadRequest(new { error = string.Join(" ", result.Errors.Select(e => e.Description)) });
        }

        user.MustChangePasswordOnLogin = false;
        user.SecuritySessionVersion += 1;
        await _userManager.UpdateAsync(user);

        _audit.AddAudit("auth", "Password changed", "User", user.InternalUserId, user.FullName, user, "User changed own password; session version rotated.");
        await _db.SaveChangesAsync();

        var claims = new List<Claim>
        {
            new("internal_user_id", user.InternalUserId),
            new("role_type", user.RoleType),
            new("session_version", user.SecuritySessionVersion.ToString()),
        };
        await _signInManager.SignInWithClaimsAsync(user, isPersistent: false, claims);

        return Ok(new { ok = true, message = "Password updated cleanly." });
    }

    private async Task<object> BuildSafeCurrentUserPayload(ApplicationUser user)
    {
        var perms = await _authScope.GetEffectivePermissionsAsync(user);
        var resources = await _db.UserResourceAssignments
            .AsNoTracking()
            .Where(r => r.UserId == user.Id)
            .Select(r => new { r.ResourceType, r.ResourceId })
            .ToListAsync();

        var facultyProfile = user.RoleType == CampusRoles.Faculty
            ? await _db.FacultyProfiles.AsNoTracking()
                .Where(f => f.UserId == user.Id)
                .Select(f => new { f.EmployeeId, f.Designation, f.DepartmentId, f.DepartmentName })
                .FirstOrDefaultAsync()
            : null;

        var studentProfile = user.RoleType == CampusRoles.Student
            ? await _db.StudentProfiles.AsNoTracking()
                .Where(s => s.UserId == user.Id)
                .Select(s => new
                {
                    s.StudentPrn,
                    s.RollNumber,
                    s.DepartmentId,
                    s.DepartmentName,
                    s.AcademicSessionId,
                    s.SemesterId,
                    s.YearLevel,
                    s.Division,
                    s.Batch,
                })
                .FirstOrDefaultAsync()
            : null;

        var staffProfile = user.RoleType == CampusRoles.OperationsStaff
            ? await _db.OperationsStaffProfiles.AsNoTracking()
                .Where(s => s.UserId == user.Id)
                .Select(s => new
                {
                    s.EmployeeId,
                    s.RequestedDesignation,
                    s.AssignedDesignation,
                    s.DepartmentId,
                    s.DepartmentName,
                })
                .FirstOrDefaultAsync()
            : null;

        var initialsParts = user.FullName.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var initials = initialsParts.Length >= 2
            ? $"{char.ToUpperInvariant(initialsParts[0][0])}{char.ToUpperInvariant(initialsParts[^1][0])}"
            : user.FullName.Length >= 2
                ? user.FullName[..2].ToUpperInvariant()
                : "US";

        return new
        {
            id = user.Id,
            internalUserId = user.InternalUserId,
            username = user.UserName,
            fullName = user.FullName,
            name = user.FullName,
            email = user.Email,
            mobileNumber = user.MobileNumber,
            roleType = user.RoleType,
            role = MapFrontendRoleKey(user.RoleType),
            departmentId = user.DepartmentId,
            department = user.DepartmentName,
            accountStatus = user.AccountStatus,
            institutionalIdVerified = user.InstitutionalIdVerified,
            mustChangePasswordOnLogin = user.MustChangePasswordOnLogin,
            initials,
            permissions = perms.ToArray(),
            resourceAssignments = resources,
            facultyProfile,
            studentProfile,
            operationsStaffProfile = staffProfile,
            // Mirror student academic fields directly for timetable matching convenience
            studentId = studentProfile?.StudentPrn,
            academicSessionId = studentProfile?.AcademicSessionId,
            semesterId = studentProfile?.SemesterId,
            year = studentProfile?.YearLevel,
            division = studentProfile?.Division,
            batch = studentProfile?.Batch,
        };
    }

    public static string MapFrontendRoleKey(string roleType) => roleType switch
    {
        CampusRoles.Admin => "admin",
        CampusRoles.Faculty => "faculty",
        CampusRoles.Student => "student",
        CampusRoles.OperationsStaff => "staff",
        _ => "visitor",
    };
}
