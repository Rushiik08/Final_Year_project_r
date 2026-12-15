using System.Text.Json;
using I2ITCampus.Api.Data;
using I2ITCampus.Api.Entities;
using I2ITCampus.Api.Security;
using I2ITCampus.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace I2ITCampus.Api.Controllers;

[ApiController]
[Route("api/ops")]
[Authorize]
public class MaintenanceController : ControllerBase
{
    private readonly CampusDbContext _db;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly AuthorizationAndScopeService _authScope;
    private readonly AuditAndNotificationService _audit;
    private readonly OperationalValidationService _validator;

    private static readonly Dictionary<string, string[]> AllowedTransitions = new(StringComparer.Ordinal)
    {
        ["Open"] = ["Acknowledged", "In progress", "On hold", "Resolved", "Rejected"],
        ["Acknowledged"] = ["In progress", "On hold", "Resolved", "Rejected"],
        ["In progress"] = ["On hold", "Resolved", "Rejected"],
        ["On hold"] = ["In progress", "Resolved", "Rejected"],
        ["Resolved"] = ["Closed", "Reopened"],
        ["Closed"] = ["Reopened"],
        ["Rejected"] = ["Reopened"],
        ["Reopened"] = ["Acknowledged", "In progress", "On hold", "Resolved", "Rejected"],
    };

    private static readonly HashSet<string> ValidPriorities = new(["Low", "Medium", "High", "Critical"], StringComparer.Ordinal);

    public MaintenanceController(
        CampusDbContext db,
        UserManager<ApplicationUser> userManager,
        AuthorizationAndScopeService authScope,
        AuditAndNotificationService audit,
        OperationalValidationService validator)
    {
        _db = db;
        _userManager = userManager;
        _authScope = authScope;
        _audit = audit;
        _validator = validator;
    }

    [HttpGet("eligible-staff")]
    [Authorize(Roles = CampusRoles.Admin)]
    public async Task<IActionResult> GetEligibleMaintenanceStaff(
        [FromQuery] string? labId,
        [FromQuery] string? serverId,
        [FromQuery] string? deviceId,
        [FromQuery] string? department)
    {
        var staffList = await _db.Users.AsNoTracking()
            .Include(u => u.OperationsStaffProfile)
            .Include(u => u.PermissionAssignments)
            .Include(u => u.ResourceAssignments)
            .Where(u => u.RoleType == CampusRoles.OperationsStaff && u.AccountStatus == AccountStatuses.Active)
            .OrderBy(u => u.FullName)
            .ToListAsync();

        var eligible = new List<object>();
        foreach (var s in staffList)
        {
            var perms = s.PermissionAssignments.Select(p => p.PermissionCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var hasTicketPerm = perms.Contains(CampusPermissions.TicketsView) &&
                (perms.Contains(CampusPermissions.TicketsUpdate) || perms.Contains(CampusPermissions.TicketsResolve));
            if (!hasTicketPerm) continue;

            var assignments = s.ResourceAssignments;
            bool scopeMatch = assignments.Count > 0;
            if (!string.IsNullOrWhiteSpace(labId))
            {
                scopeMatch = assignments.Any(a =>
                    (a.ResourceType == ResourceTypes.Laboratory && a.ResourceId == labId) ||
                    (a.ResourceType == ResourceTypes.Department && (string.Equals(a.ResourceId, department, StringComparison.OrdinalIgnoreCase) || string.Equals(a.ResourceId, s.DepartmentId, StringComparison.OrdinalIgnoreCase))));
            }
            else if (!string.IsNullOrWhiteSpace(serverId))
            {
                scopeMatch = assignments.Any(a => a.ResourceType == ResourceTypes.Server && a.ResourceId == serverId);
            }
            else if (!string.IsNullOrWhiteSpace(deviceId))
            {
                scopeMatch = assignments.Any(a => a.ResourceType == ResourceTypes.NetworkDevice && a.ResourceId == deviceId);
            }

            if (!scopeMatch) continue;

            eligible.Add(new
            {
                id = s.Id,
                internalUserId = s.InternalUserId,
                fullName = s.FullName,
                employeeId = s.OperationsStaffProfile?.EmployeeId ?? "",
                designation = s.OperationsStaffProfile?.AssignedDesignation ?? s.OperationsStaffProfile?.RequestedDesignation ?? "Operations Staff",
                department = s.DepartmentName,
                departmentId = s.DepartmentId,
                assignedResources = assignments.Select(a => $"{a.ResourceType}: {a.ResourceId}").ToList(),
                permissions = perms.OrderBy(p => p).ToList(),
            });
        }

        return Ok(eligible);
    }

    [HttpPost("tickets")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateTicket([FromBody] CreateTicketDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        var isAdmin = user.RoleType == CampusRoles.Admin;
        var isStaff = user.RoleType == CampusRoles.OperationsStaff;
        if (!isAdmin && (!string.IsNullOrWhiteSpace(req.ServerId) || !string.IsNullOrWhiteSpace(req.NetworkDeviceId) || !string.IsNullOrWhiteSpace(req.RackId)))
        {
            if (!isStaff)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { error = "Only Administrator or authorized Operations Staff can reference private infrastructure IDs." });
            }
        }

        var now = DateTime.UtcNow;
        var ticket = new MaintenanceTicketEntity
        {
            Id = SecurityTokenHelper.NewId("MT"),
            Title = req.Title.Trim(),
            Description = req.Description.Trim(),
            Category = req.Category.Trim(),
            ReportedByUserId = user.Id,
            ReportedByName = user.FullName,
            ReporterRole = user.RoleType,
            Department = user.DepartmentName,
            LabId = req.LabId ?? "",
            ComputerId = req.ComputerId ?? "",
            ComputerSeat = req.ComputerSeat,
            ServerId = (isAdmin || isStaff) ? req.ServerId ?? "" : "",
            NetworkDeviceId = (isAdmin || isStaff) ? req.NetworkDeviceId ?? "" : "",
            RackId = (isAdmin || isStaff) ? req.RackId ?? "" : "",
            RoomRef = req.RoomRef ?? "",
            AllocationId = req.AllocationId ?? "",
            Severity = string.IsNullOrWhiteSpace(req.Severity) ? "Medium" : req.Severity,
            Priority = isAdmin && !string.IsNullOrWhiteSpace(req.Priority) ? req.Priority : (req.Severity ?? "Medium"),
            SuggestedPriority = req.Severity ?? "Medium",
            Status = "Open",
            OwnershipVerified = true,
            CreatedAtUtc = now,
            UpdatedAtUtc = now,
            StatusHistoryJson = JsonSerializer.Serialize(new[]
            {
                new
                {
                    id = SecurityTokenHelper.NewId("SH"),
                    fromStatus = "",
                    toStatus = "Open",
                    timestamp = now.ToString("O"),
                    changedByUserId = user.InternalUserId,
                    changedByName = user.FullName,
                    note = $"Reported by {user.FullName} ({user.RoleType})",
                }
            }),
        };

        _db.MaintenanceTickets.Add(ticket);
        await _validator.AddUniqueNotificationAsync("", CampusRoles.Admin, $"New ticket {ticket.Id}", $"{user.FullName} reported: {ticket.Title}", "info", ticketId: ticket.Id);
        _audit.AddAudit("maintenance", "Maintenance ticket created", "Ticket", ticket.Id, ticket.Title, user, ticket.Category);
        await _db.SaveChangesAsync();

        return Ok(ToTicketDto(ticket, includeInternal: isAdmin || isStaff, stripInfra: !(isAdmin || isStaff)));
    }

    [HttpGet("tickets/{id}")]
    public async Task<IActionResult> GetTicket(string id)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        var ticket = await _db.MaintenanceTickets.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id);
        if (ticket == null) return NotFound();
        if (!await _authScope.CanAccessMaintenanceTicketAsync(user, ticket, CampusPermissions.TicketsView)) return Forbid();

        var canSeeInternal = await CanSeeInternalNotesAsync(user, ticket);
        var stripInfra = user.RoleType is CampusRoles.Faculty or CampusRoles.Student;
        return Ok(ToTicketDto(ticket, includeInternal: canSeeInternal, stripInfra: stripInfra));
    }

    [HttpPatch("tickets/{id}/status")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> TransitionTicketStatus(string id, [FromBody] TicketStatusDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        var ticket = await _db.MaintenanceTickets.FirstOrDefaultAsync(t => t.Id == id);
        if (ticket == null) return NotFound();

        var requiredPerm = req.ToStatus == "Resolved"
            ? CampusPermissions.TicketsResolve
            : CampusPermissions.TicketsUpdate;

        if (!await _authScope.CanAccessMaintenanceTicketAsync(user, ticket, requiredPerm)) return Forbid();
        if (user.RoleType != CampusRoles.Admin && user.RoleType != CampusRoles.OperationsStaff) return Forbid();

        if (!AllowedTransitions.TryGetValue(ticket.Status, out var allowedNext) || !allowedNext.Contains(req.ToStatus))
        {
            return BadRequest(new { error = $"Cannot transition directly from \"{ticket.Status}\" to \"{req.ToStatus}\"." });
        }

        if (req.ToStatus == "Resolved" && string.IsNullOrWhiteSpace(req.ResolutionDescription))
        {
            return BadRequest(new { error = "Resolution description is required before marking Resolved." });
        }
        if (req.ToStatus == "Rejected" && string.IsNullOrWhiteSpace(req.RejectionReason))
        {
            return BadRequest(new { error = "Rejection reason is required." });
        }

        var prev = ticket.Status;
        var now = DateTime.UtcNow;
        ticket.Status = req.ToStatus;
        ticket.UpdatedAtUtc = now;
        if (req.ToStatus == "Resolved")
        {
            ticket.ResolutionDescription = req.ResolutionDescription!.Trim();
            ticket.ResolvedAtUtc = now;
            ticket.ReopenRequested = false;
        }
        if (req.ToStatus == "Closed" || req.ToStatus == "Rejected")
        {
            ticket.ReopenRequested = false;
        }
        if (req.ToStatus == "Rejected")
        {
            ticket.RejectionReason = req.RejectionReason!.Trim();
        }

        var timeline = JsonSerializer.Deserialize<List<object>>(ticket.StatusHistoryJson) ?? [];
        timeline.Add(new
        {
            id = SecurityTokenHelper.NewId("SH"),
            fromStatus = prev,
            toStatus = req.ToStatus,
            timestamp = now.ToString("O"),
            changedByUserId = user.InternalUserId,
            changedByName = user.FullName,
            note = req.ResolutionDescription ?? req.RejectionReason ?? req.Note ?? "",
        });
        ticket.StatusHistoryJson = JsonSerializer.Serialize(timeline);

        if (!string.IsNullOrEmpty(ticket.ReportedByUserId))
        {
            await _validator.AddUniqueNotificationAsync(
                ticket.ReportedByUserId,
                ticket.ReporterRole,
                $"Ticket {ticket.Id} updated to {req.ToStatus}",
                req.ToStatus == "Resolved" ? $"{ticket.Title} — {ticket.ResolutionDescription}" : ticket.Title,
                req.ToStatus == "Resolved" ? "success" : "info",
                ticketId: ticket.Id);
        }

        _audit.AddAudit("maintenance", $"Ticket {req.ToStatus}", "Ticket", ticket.Id, ticket.Title, user, $"{prev} -> {req.ToStatus}");
        await _db.SaveChangesAsync();

        var canSeeInternal = await CanSeeInternalNotesAsync(user, ticket);
        return Ok(ToTicketDto(ticket, includeInternal: canSeeInternal, stripInfra: false));
    }

    [HttpPost("tickets/{id}/assign")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> AssignTicket(string id, [FromBody] AssignTicketDto req)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var ticket = await _db.MaintenanceTickets.FirstOrDefaultAsync(t => t.Id == id);
        if (ticket == null) return NotFound();

        if (string.IsNullOrWhiteSpace(req.AssigneeUserId))
        {
            return BadRequest(new { error = "Select an eligible Operations Staff member." });
        }

        var assignee = await _userManager.FindByIdAsync(req.AssigneeUserId);
        if (assignee == null || assignee.AccountStatus != AccountStatuses.Active || assignee.RoleType != CampusRoles.OperationsStaff)
        {
            return BadRequest(new { error = "Assignee must be an active Operations Staff account." });
        }

        if (!await _authScope.HasPermissionAsync(assignee, CampusPermissions.TicketsView) ||
            (!await _authScope.HasPermissionAsync(assignee, CampusPermissions.TicketsUpdate) &&
             !await _authScope.HasPermissionAsync(assignee, CampusPermissions.TicketsResolve)))
        {
            return BadRequest(new { error = $"{assignee.FullName} does not hold ticket update/resolve permissions." });
        }

        var prevName = ticket.AssignedToName;
        var isReassign = !string.IsNullOrWhiteSpace(ticket.AssignedToUserId) && ticket.AssignedToUserId != assignee.Id;

        ticket.AssignedToUserId = assignee.Id;
        ticket.AssignedToName = assignee.FullName;
        ticket.UpdatedAtUtc = DateTime.UtcNow;

        var now = DateTime.UtcNow;
        var timeline = JsonSerializer.Deserialize<List<object>>(ticket.StatusHistoryJson) ?? [];
        timeline.Add(new
        {
            id = SecurityTokenHelper.NewId("SH"),
            fromStatus = ticket.Status,
            toStatus = ticket.Status,
            timestamp = now.ToString("O"),
            changedByUserId = admin.InternalUserId,
            changedByName = admin.FullName,
            note = isReassign ? $"Reassigned from {prevName} to {assignee.FullName}" : $"Assigned to {assignee.FullName}",
        });
        ticket.StatusHistoryJson = JsonSerializer.Serialize(timeline);

        await _validator.AddUniqueNotificationAsync(
            assignee.Id,
            assignee.RoleType,
            isReassign ? $"Maintenance ticket reassigned · {ticket.Id}" : $"Maintenance ticket assigned · {ticket.Id}",
            $"{ticket.Title} ({ticket.Priority} priority)",
            "info",
            ticketId: ticket.Id);

        _audit.AddAudit("maintenance", isReassign ? "Ticket reassigned" : "Ticket assigned", "Ticket", ticket.Id, ticket.Title, admin, $"Assigned to {assignee.FullName} ({assignee.InternalUserId})");
        await _db.SaveChangesAsync();

        return Ok(ToTicketDto(ticket, includeInternal: true, stripInfra: false));
    }

    [HttpPatch("tickets/{id}/meta")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateTicketMeta(string id, [FromBody] TicketMetaDto req)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var ticket = await _db.MaintenanceTickets.FirstOrDefaultAsync(t => t.Id == id);
        if (ticket == null) return NotFound();

        if (!string.IsNullOrWhiteSpace(req.Priority))
        {
            if (!ValidPriorities.Contains(req.Priority)) return BadRequest(new { error = "Invalid ticket priority." });
            ticket.Priority = req.Priority;
        }
        if (req.LinkedTicketIds != null)
        {
            ticket.LinkedTicketIdsJson = JsonSerializer.Serialize(req.LinkedTicketIds.Where(x => x != id).Distinct().ToList());
        }
        ticket.UpdatedAtUtc = DateTime.UtcNow;

        _audit.AddAudit("maintenance", "Ticket metadata updated", "Ticket", ticket.Id, ticket.Title, admin, $"Priority: {ticket.Priority}");
        await _db.SaveChangesAsync();

        return Ok(ToTicketDto(ticket, includeInternal: true, stripInfra: false));
    }

    [HttpPost("tickets/{id}/comments")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> AddComment(string id, [FromBody] TicketCommentDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        var content = (req.Text ?? req.Content ?? "").Trim();
        if (string.IsNullOrWhiteSpace(content)) return BadRequest(new { error = "Comment content cannot be empty." });

        var ticket = await _db.MaintenanceTickets.FirstOrDefaultAsync(t => t.Id == id);
        if (ticket == null) return NotFound();

        if (!await _authScope.CanAccessMaintenanceTicketAsync(user, ticket, CampusPermissions.TicketsView))
        {
            return Forbid();
        }

        var now = DateTime.UtcNow;
        var entry = new
        {
            id = SecurityTokenHelper.NewId("CMT"),
            ticketId = ticket.Id,
            authorUserId = user.Id,
            authorInternalId = user.InternalUserId,
            authorName = user.FullName,
            authorRole = user.RoleType,
            content,
            text = content,
            createdAtUtc = now.ToString("O"),
            timestamp = now.ToString("O"),
            visibility = "public",
        };

        var comments = JsonSerializer.Deserialize<List<object>>(ticket.CommentsJson) ?? [];
        comments.Add(entry);
        ticket.CommentsJson = JsonSerializer.Serialize(comments);
        ticket.UpdatedAtUtc = now;

        if (user.RoleType == CampusRoles.Faculty || user.RoleType == CampusRoles.Student)
        {
            await _validator.AddUniqueNotificationAsync("", CampusRoles.Admin, $"New comment on {ticket.Id}", $"{user.FullName}: {content}", "info", ticketId: ticket.Id);
            if (!string.IsNullOrWhiteSpace(ticket.AssignedToUserId))
            {
                await _validator.AddUniqueNotificationAsync(ticket.AssignedToUserId, CampusRoles.OperationsStaff, $"Reporter comment on {ticket.Id}", $"{user.FullName}: {content}", "info", ticketId: ticket.Id);
            }
        }
        else if (!string.IsNullOrWhiteSpace(ticket.ReportedByUserId) && ticket.ReportedByUserId != user.Id)
        {
            await _validator.AddUniqueNotificationAsync(ticket.ReportedByUserId, ticket.ReporterRole, $"Reply on {ticket.Id}", $"{user.FullName}: {content}", "info", ticketId: ticket.Id);
        }

        _audit.AddAudit("maintenance", "Ticket comment added", "Ticket", ticket.Id, ticket.Title, user, content);
        await _db.SaveChangesAsync();

        return Ok(ToTicketDto(ticket, includeInternal: await CanSeeInternalNotesAsync(user, ticket), stripInfra: user.RoleType is CampusRoles.Faculty or CampusRoles.Student));
    }

    [HttpPost("tickets/{id}/internal-notes")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> AddInternalNote(string id, [FromBody] TicketCommentDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        if (user.RoleType != CampusRoles.Admin && user.RoleType != CampusRoles.OperationsStaff) return Forbid();

        var content = (req.Text ?? req.Content ?? "").Trim();
        if (string.IsNullOrWhiteSpace(content)) return BadRequest(new { error = "Internal note cannot be empty." });

        var ticket = await _db.MaintenanceTickets.FirstOrDefaultAsync(t => t.Id == id);
        if (ticket == null) return NotFound();

        if (!await CanSeeInternalNotesAsync(user, ticket)) return Forbid();

        var now = DateTime.UtcNow;
        var entry = new
        {
            id = SecurityTokenHelper.NewId("INT"),
            ticketId = ticket.Id,
            authorUserId = user.Id,
            authorInternalId = user.InternalUserId,
            authorName = user.FullName,
            authorRole = user.RoleType,
            content,
            text = content,
            createdAtUtc = now.ToString("O"),
            timestamp = now.ToString("O"),
            visibility = "internal",
        };

        var notes = JsonSerializer.Deserialize<List<object>>(ticket.InternalNotesJson) ?? [];
        notes.Add(entry);
        ticket.InternalNotesJson = JsonSerializer.Serialize(notes);
        ticket.UpdatedAtUtc = now;

        _audit.AddAudit("maintenance", "Internal technical note added", "Ticket", ticket.Id, ticket.Title, user, "Internal note added");
        await _db.SaveChangesAsync();

        return Ok(ToTicketDto(ticket, includeInternal: true, stripInfra: false));
    }

    [HttpPost("tickets/{id}/reopen-request")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> RequestReopen(string id, [FromBody] ReasonRequestDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        var ticket = await _db.MaintenanceTickets.FirstOrDefaultAsync(t => t.Id == id);
        if (ticket == null) return NotFound();
        if (ticket.ReportedByUserId != user.Id) return Forbid();

        if (ticket.Status is not ("Resolved" or "Closed" or "Rejected"))
        {
            return BadRequest(new { error = $"Only Resolved, Closed, or Rejected tickets can request reopening (current: {ticket.Status})." });
        }
        if (string.IsNullOrWhiteSpace(req.Reason)) return BadRequest(new { error = "Reopen reason is required." });

        var now = DateTime.UtcNow;
        ticket.ReopenRequested = true;
        ticket.ReopenReason = req.Reason.Trim();
        ticket.UpdatedAtUtc = now;

        var timeline = JsonSerializer.Deserialize<List<object>>(ticket.StatusHistoryJson) ?? [];
        timeline.Add(new
        {
            id = SecurityTokenHelper.NewId("SH"),
            fromStatus = ticket.Status,
            toStatus = ticket.Status,
            timestamp = now.ToString("O"),
            changedByUserId = user.InternalUserId,
            changedByName = user.FullName,
            note = $"Reopen requested: {ticket.ReopenReason}",
        });
        ticket.StatusHistoryJson = JsonSerializer.Serialize(timeline);

        await _validator.AddUniqueNotificationAsync("", CampusRoles.Admin, $"Reopen requested · {ticket.Id}", $"{user.FullName}: {ticket.ReopenReason}", "warning", ticketId: ticket.Id);
        if (!string.IsNullOrWhiteSpace(ticket.AssignedToUserId))
        {
            await _validator.AddUniqueNotificationAsync(ticket.AssignedToUserId, CampusRoles.OperationsStaff, $"Reopen requested · {ticket.Id}", $"{user.FullName}: {ticket.ReopenReason}", "warning", ticketId: ticket.Id);
        }

        _audit.AddAudit("maintenance", "Ticket reopen requested", "Ticket", ticket.Id, ticket.Title, user, ticket.ReopenReason);
        await _db.SaveChangesAsync();

        return Ok(ToTicketDto(ticket, includeInternal: false, stripInfra: user.RoleType is CampusRoles.Faculty or CampusRoles.Student));
    }

    [HttpPost("tickets/{id}/reopen-decision")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DecideReopen(string id, [FromBody] ReopenDecisionDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        var ticket = await _db.MaintenanceTickets.FirstOrDefaultAsync(t => t.Id == id);
        if (ticket == null) return NotFound();
        if (!await _authScope.CanAccessMaintenanceTicketAsync(user, ticket, CampusPermissions.TicketsUpdate)) return Forbid();
        if (user.RoleType != CampusRoles.Admin && user.RoleType != CampusRoles.OperationsStaff) return Forbid();
        if (!ticket.ReopenRequested) return BadRequest(new { error = "No pending reopen request exists on this ticket." });

        var now = DateTime.UtcNow;
        var prev = ticket.Status;
        ticket.ReopenRequested = false;
        ticket.UpdatedAtUtc = now;

        if (req.Approve)
        {
            ticket.Status = "Reopened";
            ticket.ResolvedAtUtc = null;
        }

        var timeline = JsonSerializer.Deserialize<List<object>>(ticket.StatusHistoryJson) ?? [];
        timeline.Add(new
        {
            id = SecurityTokenHelper.NewId("SH"),
            fromStatus = prev,
            toStatus = ticket.Status,
            timestamp = now.ToString("O"),
            changedByUserId = user.InternalUserId,
            changedByName = user.FullName,
            note = req.Approve
                ? $"Reopen approved{(string.IsNullOrWhiteSpace(req.Note) ? "" : $": {req.Note.Trim()}")}"
                : $"Reopen request declined{(string.IsNullOrWhiteSpace(req.Note) ? "" : $": {req.Note.Trim()}")}",
        });
        ticket.StatusHistoryJson = JsonSerializer.Serialize(timeline);

        if (!string.IsNullOrEmpty(ticket.ReportedByUserId))
        {
            await _validator.AddUniqueNotificationAsync(
                ticket.ReportedByUserId,
                ticket.ReporterRole,
                req.Approve ? $"Ticket {ticket.Id} reopened" : $"Reopen request declined · {ticket.Id}",
                req.Approve ? $"{ticket.Title} has been reopened for follow-up." : (req.Note ?? "Reopen request was declined."),
                req.Approve ? "info" : "warning",
                ticketId: ticket.Id);
        }

        _audit.AddAudit("maintenance", req.Approve ? "Reopen approved" : "Reopen declined", "Ticket", ticket.Id, ticket.Title, user, req.Note ?? "");
        await _db.SaveChangesAsync();

        return Ok(ToTicketDto(ticket, includeInternal: await CanSeeInternalNotesAsync(user, ticket), stripInfra: false));
    }

    private async Task<bool> CanSeeInternalNotesAsync(ApplicationUser user, MaintenanceTicketEntity ticket)
    {
        if (user.RoleType == CampusRoles.Admin) return true;
        if (user.RoleType != CampusRoles.OperationsStaff) return false;
        return await _authScope.CanAccessMaintenanceTicketAsync(user, ticket, CampusPermissions.TicketsUpdate)
            || await _authScope.CanAccessMaintenanceTicketAsync(user, ticket, CampusPermissions.TicketsResolve);
    }

    public static object ToTicketDto(MaintenanceTicketEntity t, bool includeInternal, bool stripInfra = false) => new
    {
        id = t.Id,
        title = t.Title,
        description = t.Description,
        category = t.Category,
        reportedByUserId = t.ReportedByUserId,
        reportedByName = t.ReportedByName,
        reporterRole = t.ReporterRole,
        department = t.Department,
        labId = t.LabId,
        computerId = stripInfra ? "" : t.ComputerId,
        computerSeat = t.ComputerSeat,
        serverId = stripInfra ? "" : t.ServerId,
        networkDeviceId = stripInfra ? "" : t.NetworkDeviceId,
        rackId = stripInfra ? "" : t.RackId,
        roomRef = t.RoomRef,
        allocationId = t.AllocationId,
        severity = t.Severity,
        priority = stripInfra ? "" : t.Priority,
        status = t.Status,
        assignedToUserId = stripInfra ? "" : t.AssignedToUserId,
        assignedTo = stripInfra ? "" : t.AssignedToName,
        resolutionDescription = t.ResolutionDescription,
        rejectionReason = t.RejectionReason,
        reopenRequested = t.ReopenRequested,
        reopenReason = t.ReopenReason,
        linkedTicketIds = JsonSerializer.Deserialize<string[]>(t.LinkedTicketIdsJson) ?? Array.Empty<string>(),
        comments = JsonSerializer.Deserialize<object[]>(t.CommentsJson) ?? Array.Empty<object>(),
        internalNotes = includeInternal ? (JsonSerializer.Deserialize<object[]>(t.InternalNotesJson) ?? Array.Empty<object>()) : Array.Empty<object>(),
        statusHistory = JsonSerializer.Deserialize<object[]>(t.StatusHistoryJson) ?? Array.Empty<object>(),
        createdAt = t.CreatedAtUtc.ToString("O"),
        updatedAt = t.UpdatedAtUtc.ToString("O"),
        resolvedAt = t.ResolvedAtUtc?.ToString("O") ?? "",
    };
}

public record TicketMetaDto(string? Priority, List<string>? LinkedTicketIds);
public record TicketCommentDto(string? Text, string? Content);
public record ReasonRequestDto(string Reason);
public record ReopenDecisionDto(bool Approve, string? Note);
