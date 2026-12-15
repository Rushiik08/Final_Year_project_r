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
[Route("api/bootstrap")]
public class BootstrapController : ControllerBase
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly CampusDbContext _db;
    private readonly IConfiguration _config;
    private readonly AuditAndNotificationService _audit;

    public BootstrapController(
        UserManager<ApplicationUser> userManager,
        CampusDbContext db,
        IConfiguration config,
        AuditAndNotificationService audit)
    {
        _userManager = userManager;
        _db = db;
        _config = config;
        _audit = audit;
    }

    [HttpGet("status")]
    [AllowAnonymous]
    public async Task<IActionResult> GetStatus()
    {
        var hasAdmin = await _db.Users.AnyAsync(u => u.RoleType == CampusRoles.Admin && u.AccountStatus == AccountStatuses.Active);
        var setupTokenConfigured = !string.IsNullOrWhiteSpace(
            Environment.GetEnvironmentVariable("I2IT_BOOTSTRAP_TOKEN") ?? _config["BootstrapAdmin:SetupToken"]);
        return Ok(new
        {
            initialized = hasAdmin,
            setupTokenConfigured,
        });
    }

    [HttpPost("admin")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> InitializeAdmin([FromBody] BootstrapAdminRequest req)
    {
        var existingAdmins = await _db.Users.AnyAsync(u => u.RoleType == CampusRoles.Admin);
        if (existingAdmins)
        {
            return Conflict(new { error = "Administrator bootstrap is permanently disabled because an Administrator account already exists." });
        }

        var expectedToken = Environment.GetEnvironmentVariable("I2IT_BOOTSTRAP_TOKEN")
            ?? _config["BootstrapAdmin:SetupToken"];

        if (string.IsNullOrWhiteSpace(expectedToken))
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new
            {
                error = "Bootstrap setup token is not configured on this server. Set I2IT_BOOTSTRAP_TOKEN or BootstrapAdmin:SetupToken via user-secrets/environment.",
            });
        }

        if (!SecurityTokenHelper.ConstantTimeEquals(req.SetupToken.Trim(), expectedToken.Trim()))
        {
            return Unauthorized(new { error = "Invalid deployment bootstrap setup token." });
        }

        var normalizedEmail = req.Email.Trim();
        var normalizedUsername = req.Username.Trim();

        if (await _userManager.FindByNameAsync(normalizedUsername) != null)
        {
            return Conflict(new { error = "Username is already taken." });
        }
        if (await _userManager.FindByEmailAsync(normalizedEmail) != null)
        {
            return Conflict(new { error = "Email is already registered." });
        }

        var internalId = SecurityTokenHelper.NewId("USR");
        var adminUser = new ApplicationUser
        {
            Id = Guid.NewGuid().ToString(),
            InternalUserId = internalId,
            UserName = normalizedUsername,
            Email = normalizedEmail,
            EmailConfirmed = true,
            FullName = req.FullName.Trim(),
            MobileNumber = req.MobileNumber.Trim(),
            RoleType = CampusRoles.Admin,
            DepartmentId = "DEPT-ADMIN",
            DepartmentName = "Campus Administration",
            AccountStatus = AccountStatuses.Active,
            InstitutionalIdVerified = true,
            ApprovedAtUtc = DateTime.UtcNow,
            ApprovedByUserId = "BOOTSTRAP",
            CreatedAtUtc = DateTime.UtcNow,
        };

        var createResult = await _userManager.CreateAsync(adminUser, req.Password);
        if (!createResult.Succeeded)
        {
            return BadRequest(new
            {
                error = string.Join(" ", createResult.Errors.Select(e => e.Description)),
            });
        }

        await _userManager.AddToRoleAsync(adminUser, CampusRoles.Admin);

        _audit.AddAudit(
            "auth",
            "Administrator initialized via deployment bootstrap",
            "User",
            adminUser.InternalUserId,
            adminUser.FullName,
            adminUser,
            "Initial Administrator account created; bootstrap disabled.");
        await _db.SaveChangesAsync();

        return Ok(new
        {
            ok = true,
            internalUserId = adminUser.InternalUserId,
            username = adminUser.UserName,
            message = "Initial Administrator created. Bootstrap is now permanently disabled.",
        });
    }
}
