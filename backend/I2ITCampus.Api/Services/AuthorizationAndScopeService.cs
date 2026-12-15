using I2ITCampus.Api.Data;
using I2ITCampus.Api.Entities;
using I2ITCampus.Api.Security;
using Microsoft.EntityFrameworkCore;

namespace I2ITCampus.Api.Services;

public class AuthorizationAndScopeService
{
    private readonly CampusDbContext _db;

    public AuthorizationAndScopeService(CampusDbContext db)
    {
        _db = db;
    }

    public async Task<HashSet<string>> GetEffectivePermissionsAsync(ApplicationUser user)
    {
        if (user.RoleType == CampusRoles.Admin)
        {
            return CampusPermissions.AllDefinitions.Select(p => p.Code).ToHashSet(StringComparer.OrdinalIgnoreCase);
        }

        var direct = await _db.UserPermissionAssignments
            .Where(p => p.UserId == user.Id)
            .Select(p => p.PermissionCode)
            .ToListAsync();

        return direct.ToHashSet(StringComparer.OrdinalIgnoreCase);
    }

    public async Task<bool> HasPermissionAsync(ApplicationUser user, string permissionCode)
    {
        if (user.AccountStatus != AccountStatuses.Active) return false;
        if (user.RoleType == CampusRoles.Admin) return true;

        return await _db.UserPermissionAssignments
            .AnyAsync(p => p.UserId == user.Id && p.PermissionCode == permissionCode);
    }

    public async Task<List<UserResourceAssignment>> GetResourceAssignmentsAsync(string userId)
    {
        return await _db.UserResourceAssignments
            .Where(r => r.UserId == userId)
            .ToListAsync();
    }

    public async Task<bool> CanAccessLabAsync(ApplicationUser user, string labId, string requiredPermission)
    {
        if (!await HasPermissionAsync(user, requiredPermission)) return false;
        if (user.RoleType == CampusRoles.Admin) return true;

        var assignments = await GetResourceAssignmentsAsync(user.Id);
        if (assignments.Any(a => a.ResourceType == ResourceTypes.Laboratory && a.ResourceId == labId))
        {
            return true;
        }

        // Department-wide assignment covers labs belonging to that department
        var deptIds = assignments
            .Where(a => a.ResourceType == ResourceTypes.Department)
            .Select(a => a.ResourceId)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        if (deptIds.Count > 0)
        {
            var lab = await _db.Laboratories.AsNoTracking().FirstOrDefaultAsync(l => l.Id == labId);
            if (lab != null && (deptIds.Contains(lab.Department) || deptIds.Contains(user.DepartmentId)))
            {
                return true;
            }
        }

        return false;
    }

    public async Task<bool> CanAccessComputerAsync(ApplicationUser user, string labId, string computerId, string requiredPermission)
    {
        if (!await HasPermissionAsync(user, requiredPermission)) return false;
        if (user.RoleType == CampusRoles.Admin) return true;

        var assignments = await GetResourceAssignmentsAsync(user.Id);
        if (assignments.Any(a => a.ResourceType == ResourceTypes.Computer && a.ResourceId == computerId))
        {
            return true;
        }
        return await CanAccessLabAsync(user, labId, requiredPermission);
    }

    public async Task<bool> CanAccessServerAsync(ApplicationUser user, string serverId, string requiredPermission)
    {
        if (!await HasPermissionAsync(user, requiredPermission)) return false;
        if (user.RoleType == CampusRoles.Admin) return true;

        return await _db.UserResourceAssignments
            .AnyAsync(a => a.UserId == user.Id && a.ResourceType == ResourceTypes.Server && a.ResourceId == serverId);
    }

    public async Task<bool> CanAccessNetworkDeviceAsync(ApplicationUser user, string deviceId, string requiredPermission)
    {
        if (!await HasPermissionAsync(user, requiredPermission)) return false;
        if (user.RoleType == CampusRoles.Admin) return true;

        return await _db.UserResourceAssignments
            .AnyAsync(a => a.UserId == user.Id && a.ResourceType == ResourceTypes.NetworkDevice && a.ResourceId == deviceId);
    }

    public async Task<bool> CanAccessMaintenanceTicketAsync(ApplicationUser user, MaintenanceTicketEntity ticket, string? requiredStaffPermission = null)
    {
        if (user.AccountStatus != AccountStatuses.Active) return false;
        if (user.RoleType == CampusRoles.Admin) return true;

        if (user.RoleType == CampusRoles.Faculty || user.RoleType == CampusRoles.Student)
        {
            return ticket.ReportedByUserId == user.Id;
        }

        if (user.RoleType == CampusRoles.OperationsStaff)
        {
            var perm = requiredStaffPermission ?? CampusPermissions.TicketsView;
            if (!await HasPermissionAsync(user, perm)) return false;

            if (ticket.AssignedToUserId == user.Id || ticket.ReportedByUserId == user.Id)
            {
                return true;
            }

            var assignments = await GetResourceAssignmentsAsync(user.Id);
            return assignments.Any(a =>
                (a.ResourceType == ResourceTypes.MaintenanceTicket && a.ResourceId == ticket.Id) ||
                (!string.IsNullOrEmpty(ticket.LabId) && a.ResourceType == ResourceTypes.Laboratory && a.ResourceId == ticket.LabId) ||
                (!string.IsNullOrEmpty(ticket.ServerId) && a.ResourceType == ResourceTypes.Server && a.ResourceId == ticket.ServerId) ||
                (!string.IsNullOrEmpty(ticket.NetworkDeviceId) && a.ResourceType == ResourceTypes.NetworkDevice && a.ResourceId == ticket.NetworkDeviceId)
            );
        }

        return false;
    }
}
