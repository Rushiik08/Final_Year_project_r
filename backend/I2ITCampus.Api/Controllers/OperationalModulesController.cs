using System.Data;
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
public class OperationalModulesController : ControllerBase
{
    private readonly CampusDbContext _db;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly AuthorizationAndScopeService _authScope;
    private readonly AuditAndNotificationService _audit;
    private readonly OperationalValidationService _validator;

    public OperationalModulesController(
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

    [HttpGet("public-campus")]
    [AllowAnonymous]
    public async Task<IActionResult> GetPublicCampusSettings()
    {
        var mapSetting = await _db.OperationalSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == "campus-map-image");
        return Ok(new
        {
            campusMapImage = ParseNullableString(mapSetting?.JsonValue),
        });
    }

    [HttpPut("campus-map")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SaveCampusMap([FromBody] CampusMapDto req)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var val = string.IsNullOrWhiteSpace(req.ImageDataUrl) ? "null" : JsonSerializer.Serialize(req.ImageDataUrl);
        var existing = await _db.OperationalSettings.FindAsync("campus-map-image");
        if (existing == null)
        {
            _db.OperationalSettings.Add(new OperationalSettingEntity { Key = "campus-map-image", JsonValue = val, UpdatedAtUtc = DateTime.UtcNow });
        }
        else
        {
            existing.JsonValue = val;
            existing.UpdatedAtUtc = DateTime.UtcNow;
        }
        _audit.AddAudit("campus", string.IsNullOrWhiteSpace(req.ImageDataUrl) ? "Campus map reset" : "Campus map updated", "Setting", "campus-map-image", "Campus Map", admin, "Updated official campus map layer");
        await _db.SaveChangesAsync();
        return Ok(new { ok = true, campusMapImage = string.IsNullOrWhiteSpace(req.ImageDataUrl) ? null : req.ImageDataUrl });
    }

    [HttpGet("bootstrap-state")]
    public async Task<IActionResult> GetOperationalState()
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null || user.AccountStatus != AccountStatuses.Active)
        {
            return Unauthorized();
        }

        var isAdmin = user.RoleType == CampusRoles.Admin;
        var isStaff = user.RoleType == CampusRoles.OperationsStaff;
        var perms = await _authScope.GetEffectivePermissionsAsync(user);
        var assignments = isStaff ? await _authScope.GetResourceAssignmentsAsync(user.Id) : new();

        var assignedLabIds = assignments.Where(a => a.ResourceType == ResourceTypes.Laboratory).Select(a => a.ResourceId).ToHashSet();
        var assignedDepts = assignments.Where(a => a.ResourceType == ResourceTypes.Department).Select(a => a.ResourceId).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var assignedPcIds = assignments.Where(a => a.ResourceType == ResourceTypes.Computer).Select(a => a.ResourceId).ToHashSet();
        var assignedServerIds = assignments.Where(a => a.ResourceType == ResourceTypes.Server).Select(a => a.ResourceId).ToHashSet();
        var assignedDeviceIds = assignments.Where(a => a.ResourceType == ResourceTypes.NetworkDevice).Select(a => a.ResourceId).ToHashSet();
        var assignedTicketIds = assignments.Where(a => a.ResourceType == ResourceTypes.MaintenanceTicket).Select(a => a.ResourceId).ToHashSet();

        // 1. Laboratories & Workstations (strictly scoped)
        var allLabs = await _db.Laboratories.AsNoTracking().Include(l => l.Workstations).OrderBy(l => l.Name).ToListAsync();
        var canSeeLabPcs = isAdmin || (isStaff && perms.Contains(CampusPermissions.LabsView));
        var canSeePrivateIp = isAdmin || (isStaff && (perms.Contains(CampusPermissions.PcsIpChange) || perms.Contains(CampusPermissions.NetworkManage)));

        var labsDto = allLabs
            .Where(l =>
            {
                if (!isStaff) return true;
                if (!perms.Contains(CampusPermissions.LabsView) && !perms.Contains(CampusPermissions.SchedulesView)) return false;
                return assignedLabIds.Contains(l.Id) || assignedDepts.Contains(l.Department);
            })
            .Select(l =>
            {
                var pcs = canSeeLabPcs
                    ? l.Workstations
                        .Where(w => isAdmin || assignedLabIds.Contains(l.Id) || assignedDepts.Contains(l.Department) || assignedPcIds.Contains(w.Id))
                        .OrderBy(w => w.Seat)
                        .Select(w => new
                        {
                            w.Id,
                            w.LabId,
                            hostname = w.Hostname,
                            seat = w.Seat,
                            ip = canSeePrivateIp ? w.Ip : "",
                            mac = canSeePrivateIp ? w.Mac : "",
                            processor = w.Processor,
                            ram = w.Ram,
                            storage = w.Storage,
                            os = w.Os,
                            status = w.Status,
                            lastMaintenanceDate = w.LastMaintenanceDate,
                            remarks = w.Remarks,
                        })
                        .ToList<object>()
                    : l.Workstations.OrderBy(w => w.Seat)
                        .Select(w => new { id = w.Id, seat = w.Seat, status = w.Status })
                        .ToList<object>();

                return new
                {
                    id = l.Id,
                    name = l.Name,
                    department = l.Department,
                    building = l.Building,
                    floor = l.Floor,
                    capacity = l.Capacity,
                    subnet = isAdmin || canSeePrivateIp ? l.Subnet : "",
                    gateway = isAdmin || canSeePrivateIp ? l.Gateway : "",
                    roomRef = l.RoomRef,
                    mapPlaceId = l.MapPlaceId,
                    description = l.Description,
                    status = l.Status,
                    workstations = pcs,
                };
            })
            .ToList();

        // 2. Server Room Infrastructure (Admin OR scoped Operations Staff only)
        object? infraDto = null;
        if (isAdmin || (isStaff && (perms.Contains(CampusPermissions.ServersView) || perms.Contains(CampusPermissions.NetworkView) || perms.Contains(CampusPermissions.TopologyView))))
        {
            var allServers = await _db.Servers.AsNoTracking().ToListAsync();
            var allDevices = await _db.NetworkDevices.AsNoTracking().ToListAsync();
            var racks = await _db.ServerRacks.AsNoTracking().ToListAsync();
            var networks = await _db.InfraNetworks.AsNoTracking().ToListAsync();
            var labLinks = await _db.LabConnections.AsNoTracking().ToListAsync();
            var infraLinks = await _db.InfraConnections.AsNoTracking().ToListAsync();
            var locSetting = await _db.OperationalSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == "server-room-location");

            var scopedServers = isAdmin
                ? allServers
                : perms.Contains(CampusPermissions.ServersView)
                    ? allServers.Where(s => assignedServerIds.Contains(s.Id)).ToList()
                    : new();

            var scopedDevices = isAdmin
                ? allDevices
                : perms.Contains(CampusPermissions.NetworkView)
                    ? allDevices.Where(d => assignedDeviceIds.Contains(d.Id)).ToList()
                    : new();

            var allowedNodeIds = scopedServers.Select(s => s.Id).Concat(scopedDevices.Select(d => d.Id)).ToHashSet();

            infraDto = new
            {
                servers = scopedServers,
                networkDevices = scopedDevices,
                racks = isAdmin ? racks : racks.Where(r => scopedServers.Any(s => s.RackId == r.Id) || scopedDevices.Any(d => d.RackId == r.Id)).ToList(),
                networks = isAdmin ? networks : new(),
                labConnections = isAdmin ? labLinks : labLinks.Where(lc => assignedLabIds.Contains(lc.LabId) || assignedDeviceIds.Contains(lc.SwitchId)).ToList(),
                infraConnections = isAdmin ? infraLinks : infraLinks.Where(ic => allowedNodeIds.Contains(ic.SourceId) && allowedNodeIds.Contains(ic.TargetId)).ToList(),
                serverRoomLocationJson = locSetting?.JsonValue,
            };
        }

        // 3. Maintenance Tickets (Ownership & Staff scope enforced)
        var allTickets = await _db.MaintenanceTickets.AsNoTracking().OrderByDescending(t => t.CreatedAtUtc).ToListAsync();
        var visibleTickets = new List<object>();
        foreach (var t in allTickets)
        {
            if (isAdmin)
            {
                visibleTickets.Add(MaintenanceController.ToTicketDto(t, includeInternal: true));
                continue;
            }
            if (user.RoleType is CampusRoles.Faculty or CampusRoles.Student)
            {
                if (t.ReportedByUserId == user.Id)
                {
                    visibleTickets.Add(MaintenanceController.ToTicketDto(t, includeInternal: false, stripInfra: true));
                }
                continue;
            }
            if (isStaff && perms.Contains(CampusPermissions.TicketsView))
            {
                var scoped = t.AssignedToUserId == user.Id ||
                    t.ReportedByUserId == user.Id ||
                    assignedTicketIds.Contains(t.Id) ||
                    (!string.IsNullOrEmpty(t.LabId) && assignedLabIds.Contains(t.LabId)) ||
                    (!string.IsNullOrEmpty(t.ServerId) && assignedServerIds.Contains(t.ServerId)) ||
                    (!string.IsNullOrEmpty(t.NetworkDeviceId) && assignedDeviceIds.Contains(t.NetworkDeviceId));
                if (scoped)
                {
                    var canSeeInternal = perms.Contains(CampusPermissions.TicketsUpdate) || perms.Contains(CampusPermissions.TicketsResolve);
                    visibleTickets.Add(MaintenanceController.ToTicketDto(t, includeInternal: canSeeInternal));
                }
            }
        }

        // 4. Timetable Allocations & Academic Config
        var academicSetting = await _db.OperationalSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == "academic-config");
        var mapSetting = await _db.OperationalSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == "campus-map-image");
        var allAllocs = await _db.TimetableAllocations.AsNoTracking().OrderBy(a => a.Date).ThenBy(a => a.Start).ToListAsync();
        StudentProfile? stuProfile = user.RoleType == CampusRoles.Student
            ? await _db.StudentProfiles.AsNoTracking().FirstOrDefaultAsync(s => s.UserId == user.Id)
            : null;

        var visibleAllocs = allAllocs.Where(a =>
        {
            if (isAdmin) return true;
            if (user.RoleType == CampusRoles.Faculty)
            {
                return a.FacultyUserId == user.Id || OperationalValidationService.StudentVisibleAllocationStatuses.Contains(a.Status);
            }
            if (user.RoleType == CampusRoles.Student && stuProfile != null)
            {
                if (!OperationalValidationService.StudentVisibleAllocationStatuses.Contains(a.Status)) return false;
                var deptMatch = (!string.IsNullOrEmpty(a.DepartmentId) && a.DepartmentId == stuProfile.DepartmentId)
                    || string.Equals(a.Department, stuProfile.DepartmentName, StringComparison.OrdinalIgnoreCase);
                var batchMatch = string.Equals(a.Batch, "All batches", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(a.Batch, stuProfile.Batch, StringComparison.OrdinalIgnoreCase);
                return deptMatch &&
                       string.Equals(a.Year, stuProfile.YearLevel, StringComparison.OrdinalIgnoreCase) &&
                       string.Equals(a.Division, stuProfile.Division, StringComparison.OrdinalIgnoreCase) &&
                       batchMatch;
            }
            if (isStaff && perms.Contains(CampusPermissions.SchedulesView))
            {
                return OperationalValidationService.StudentVisibleAllocationStatuses.Contains(a.Status)
                    && (assignedLabIds.Contains(a.LabId) || assignedDepts.Contains(a.Department));
            }
            return false;
        }).ToList();

        // 5. Notifications & Audit History
        var notifs = await _db.AppNotifications.AsNoTracking()
            .Where(n => n.TargetUserId == user.Id || (isAdmin && n.TargetRole == CampusRoles.Admin && string.IsNullOrEmpty(n.TargetUserId)))
            .OrderByDescending(n => n.CreatedAtUtc)
            .Take(80)
            .ToListAsync();

        var history = isAdmin
            ? await _db.AuditHistoryEntries.AsNoTracking().OrderByDescending(h => h.CreatedAtUtc).Take(200).ToListAsync()
            : isStaff
                ? await _db.AuditHistoryEntries.AsNoTracking()
                    .Where(h => h.ActorUserId == user.InternalUserId || assignedLabIds.Contains(h.EntityId) || assignedServerIds.Contains(h.EntityId) || assignedDeviceIds.Contains(h.EntityId))
                    .OrderByDescending(h => h.CreatedAtUtc)
                    .Take(80)
                    .ToListAsync()
                : new();

        // 6. Role-Scoped Directory & Governance Counts (Never exposed to Students/Visitors)
        object? userCountsDto = null;
        if (isAdmin)
        {
            var allUserMeta = await _db.Users.AsNoTracking()
                .Select(u => new { u.RoleType, u.AccountStatus })
                .ToListAsync();
            userCountsDto = new
            {
                totalUsers = allUserMeta.Count,
                pendingApprovals = allUserMeta.Count(u => u.AccountStatus == AccountStatuses.PendingApproval || u.AccountStatus == AccountStatuses.CorrectionRequired),
                activeUsers = allUserMeta.Count(u => u.AccountStatus == AccountStatuses.Active),
                activeFaculty = allUserMeta.Count(u => u.RoleType == CampusRoles.Faculty && u.AccountStatus == AccountStatuses.Active),
                activeStudents = allUserMeta.Count(u => u.RoleType == CampusRoles.Student && u.AccountStatus == AccountStatuses.Active),
                activeStaff = allUserMeta.Count(u => u.RoleType == CampusRoles.OperationsStaff && u.AccountStatus == AccountStatuses.Active),
            };
        }

        var facultyUsersDto = (isAdmin || user.RoleType == CampusRoles.Faculty)
            ? await _db.Users.AsNoTracking()
                .Where(u => u.RoleType == CampusRoles.Faculty && u.AccountStatus == AccountStatuses.Active)
                .Include(u => u.FacultyProfile)
                .OrderBy(u => u.FullName)
                .Select(u => new
                {
                    id = u.Id,
                    internalUserId = u.InternalUserId,
                    fullName = u.FullName,
                    name = u.FullName,
                    employeeId = u.FacultyProfile != null ? u.FacultyProfile.EmployeeId : "",
                    departmentId = u.DepartmentId,
                    department = u.DepartmentName,
                    designation = u.FacultyProfile != null ? u.FacultyProfile.Designation : "",
                })
                .ToListAsync<object>()
            : new List<object>();

        return Ok(new
        {
            labs = labsDto,
            infraState = infraDto,
            tickets = visibleTickets,
            allocations = visibleAllocs,
            academicConfigJson = academicSetting?.JsonValue ?? OperationalValidationService.DefaultAcademicConfigJson,
            campusMapImage = ParseNullableString(mapSetting?.JsonValue),
            notifications = notifs,
            history,
            userCounts = userCountsDto,
            facultyUsers = facultyUsersDto,
        });
    }

    /* ---------- Resource-Protected Laboratory CRUD Endpoints ---------- */

    [HttpGet("labs/{labId}")]
    public async Task<IActionResult> GetLaboratory(string labId)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        if (!await _authScope.CanAccessLabAsync(user, labId, CampusPermissions.LabsView))
        {
            return Forbid();
        }

        var lab = await _db.Laboratories.AsNoTracking().Include(l => l.Workstations).FirstOrDefaultAsync(l => l.Id == labId);
        if (lab == null) return NotFound();
        return Ok(lab);
    }

    [HttpPost("labs")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateLaboratory([FromBody] LaboratoryEntity dto)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        if (user.RoleType != CampusRoles.Admin)
        {
            if (!await _authScope.HasPermissionAsync(user, CampusPermissions.LabsManage)) return Forbid();
            var assignments = await _authScope.GetResourceAssignmentsAsync(user.Id);
            if (!assignments.Any(a => a.ResourceType == ResourceTypes.Department &&
                (string.Equals(a.ResourceId, dto.Department, StringComparison.OrdinalIgnoreCase) || string.Equals(a.ResourceId, user.DepartmentId, StringComparison.OrdinalIgnoreCase))))
            {
                return Forbid();
            }
        }

        var err = await ValidateLaboratoryCandidateAsync(dto, isEdit: false, existingLab: null);
        if (err != null) return BadRequest(new { error = err });

        var id = dto.Id.Trim().ToUpperInvariant();
        if (await _db.Laboratories.AnyAsync(l => l.Id == id))
        {
            return Conflict(new { error = $"Laboratory ID \"{id}\" already exists." });
        }

        var entity = new LaboratoryEntity
        {
            Id = id,
            Name = dto.Name.Trim(),
            Department = dto.Department.Trim(),
            Building = (dto.Building ?? "").Trim(),
            Floor = (dto.Floor ?? "").Trim(),
            Capacity = dto.Capacity,
            Subnet = (dto.Subnet ?? "").Trim(),
            Gateway = (dto.Gateway ?? "").Trim(),
            RoomRef = string.IsNullOrWhiteSpace(dto.RoomRef) ? null : dto.RoomRef.Trim(),
            MapPlaceId = string.IsNullOrWhiteSpace(dto.MapPlaceId) ? null : dto.MapPlaceId.Trim(),
            Description = (dto.Description ?? "").Trim(),
            Status = dto.Status,
        };

        _db.Laboratories.Add(entity);
        _audit.AddAudit("inventory", "Laboratory added", "Laboratory", entity.Id, entity.Name, user, $"{entity.Department} · {entity.Building} · {entity.Capacity} seats");
        await _db.SaveChangesAsync();
        return Ok(entity);
    }

    [HttpPut("labs/{labId}")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateLaboratory(string labId, [FromBody] LaboratoryEntity dto)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        if (!await _authScope.CanAccessLabAsync(user, labId, CampusPermissions.LabsManage))
        {
            return Forbid();
        }

        var lab = await _db.Laboratories.Include(l => l.Workstations).FirstOrDefaultAsync(l => l.Id == labId);
        if (lab == null) return NotFound(new { error = "Laboratory not found." });

        var err = await ValidateLaboratoryCandidateAsync(dto, isEdit: true, existingLab: lab);
        if (err != null)
        {
            return err.Contains("conflict", StringComparison.OrdinalIgnoreCase) || err.Contains("allocations", StringComparison.OrdinalIgnoreCase) || err.Contains("active PC", StringComparison.OrdinalIgnoreCase)
                ? Conflict(new { error = err })
                : BadRequest(new { error = err });
        }

        var prevStatus = lab.Status;
        lab.Name = dto.Name.Trim();
        lab.Department = dto.Department.Trim();
        lab.Building = (dto.Building ?? "").Trim();
        lab.Floor = (dto.Floor ?? "").Trim();
        lab.Capacity = dto.Capacity;
        lab.Subnet = (dto.Subnet ?? "").Trim();
        lab.Gateway = (dto.Gateway ?? "").Trim();
        lab.RoomRef = string.IsNullOrWhiteSpace(dto.RoomRef) ? null : dto.RoomRef.Trim();
        lab.MapPlaceId = string.IsNullOrWhiteSpace(dto.MapPlaceId) ? null : dto.MapPlaceId.Trim();
        lab.Description = (dto.Description ?? "").Trim();
        lab.Status = dto.Status;

        _audit.AddAudit("inventory", prevStatus != lab.Status && lab.Status != "Active" ? "Laboratory deactivated" : "Laboratory updated", "Laboratory", lab.Id, lab.Name, user, $"Capacity {lab.Capacity} · Status: {lab.Status}");
        await _db.SaveChangesAsync();
        return Ok(lab);
    }

    [HttpPatch("labs/{labId}/status")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateLaboratoryStatus(string labId, [FromBody] StatusUpdateDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        if (!await _authScope.CanAccessLabAsync(user, labId, CampusPermissions.LabsManage))
        {
            return Forbid();
        }
        if (!OperationalValidationService.ValidLabStatuses.Contains(req.Status))
        {
            return BadRequest(new { error = "Invalid laboratory status (Active, Under maintenance, Inactive)." });
        }

        var lab = await _db.Laboratories.FirstOrDefaultAsync(l => l.Id == labId);
        if (lab == null) return NotFound(new { error = "Laboratory not found." });

        if (req.Status == "Inactive")
        {
            var todayStr = DateTime.Now.ToString("yyyy-MM-dd");
            var activeFutureCount = await _db.TimetableAllocations.CountAsync(a => a.LabId == labId && a.Status == "Published" && string.Compare(a.Date, todayStr) >= 0);
            if (activeFutureCount > 0)
            {
                return Conflict(new { error = $"Cannot deactivate {lab.Name}: {activeFutureCount} upcoming Published practical allocation(s) still exist. Cancel or reschedule them first." });
            }
        }

        var prev = lab.Status;
        lab.Status = req.Status;
        _audit.AddAudit("inventory", req.Status == "Active" ? "Laboratory reactivated" : "Laboratory deactivated", "Laboratory", lab.Id, lab.Name, user, $"{prev} -> {req.Status}");
        await _db.SaveChangesAsync();
        return Ok(lab);
    }

    [HttpDelete("labs/{labId}")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DeleteLaboratory(string labId)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var lab = await _db.Laboratories.Include(l => l.Workstations).FirstOrDefaultAsync(l => l.Id == labId);
        if (lab == null) return NotFound(new { error = "Laboratory not found." });

        if (lab.Workstations.Count > 0 ||
            await _db.TimetableAllocations.AnyAsync(a => a.LabId == labId) ||
            await _db.MaintenanceTickets.AnyAsync(t => t.LabId == labId) ||
            await _db.LabConnections.AnyAsync(c => c.LabId == labId))
        {
            return Conflict(new { error = $"Cannot permanently delete {lab.Name}: it is referenced by computers, timetable allocations, maintenance tickets, or network connections. Deactivate it instead." });
        }

        _db.Laboratories.Remove(lab);
        _audit.AddAudit("inventory", "Laboratory deleted", "Laboratory", lab.Id, lab.Name, admin, "Removed empty unreferenced laboratory");
        await _db.SaveChangesAsync();
        return Ok(new { ok = true, id = labId });
    }

    /* ---------- Resource-Protected Workstation Endpoints ---------- */

    [HttpPost("labs/{labId}/pcs")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> AddWorkstation(string labId, [FromBody] WorkstationEntity pc)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        if (!await _authScope.CanAccessLabAsync(user, labId, CampusPermissions.PcsAdd))
        {
            return Forbid();
        }
        if (!string.IsNullOrWhiteSpace(pc.Ip) && !await _authScope.HasPermissionAsync(user, CampusPermissions.PcsIpChange) && user.RoleType != CampusRoles.Admin)
        {
            return StatusCode(StatusCodes.Status403Forbidden, new { error = "Permission pcs.ip required to assign IP addresses." });
        }

        var lab = await _db.Laboratories.Include(l => l.Workstations).FirstOrDefaultAsync(l => l.Id == labId);
        if (lab == null) return NotFound(new { error = "Laboratory not found." });

        pc.LabId = labId;
        pc.Id = string.IsNullOrWhiteSpace(pc.Id) ? SecurityTokenHelper.NewId($"{labId}-PC") : pc.Id.Trim();
        pc.Hostname = (pc.Hostname ?? "").Trim();
        pc.Ip = (pc.Ip ?? "").Trim();
        pc.Mac = (pc.Mac ?? "").Trim();
        pc.Status = string.IsNullOrWhiteSpace(pc.Status) ? "Available" : pc.Status.Trim();

        if (await _db.Workstations.AnyAsync(w => w.Id == pc.Id))
        {
            return Conflict(new { error = $"Workstation ID {pc.Id} already exists." });
        }

        var valErr = await _validator.ValidateWorkstationAsync(lab, pc, isNewOrReactivatingActive: pc.Status != "Decommissioned");
        if (valErr != null)
        {
            return valErr.Contains("Duplicate", StringComparison.OrdinalIgnoreCase) || valErr.Contains("Seat", StringComparison.OrdinalIgnoreCase) || valErr.Contains("capacity", StringComparison.OrdinalIgnoreCase)
                ? Conflict(new { error = valErr })
                : BadRequest(new { error = valErr });
        }

        _db.Workstations.Add(pc);
        _audit.AddAudit("inventory", "Computer added", "Workstation", pc.Id, pc.Hostname, user, $"Added Seat {pc.Seat} in {lab.Name}");
        await _db.SaveChangesAsync();
        return Ok(pc);
    }

    [HttpPut("labs/{labId}/pcs/{pcId}")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateWorkstation(string labId, string pcId, [FromBody] WorkstationEntity dto)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        if (!await _authScope.CanAccessComputerAsync(user, labId, pcId, CampusPermissions.PcsEdit))
        {
            return Forbid();
        }

        var lab = await _db.Laboratories.AsNoTracking().FirstOrDefaultAsync(l => l.Id == labId);
        var pc = await _db.Workstations.FirstOrDefaultAsync(w => w.Id == pcId && w.LabId == labId);
        if (lab == null || pc == null) return NotFound();

        if (!string.Equals(pc.Ip, dto.Ip ?? "", StringComparison.Ordinal) &&
            !await _authScope.HasPermissionAsync(user, CampusPermissions.PcsIpChange))
        {
            return StatusCode(StatusCodes.Status403Forbidden, new { error = "Permission pcs.ip is required to change IP addresses." });
        }

        var candidate = new WorkstationEntity
        {
            Id = pc.Id,
            LabId = labId,
            Hostname = (dto.Hostname ?? "").Trim(),
            Seat = dto.Seat,
            Ip = (dto.Ip ?? "").Trim(),
            Mac = (dto.Mac ?? "").Trim(),
            Processor = dto.Processor ?? "",
            Ram = dto.Ram ?? "",
            Storage = dto.Storage ?? "",
            Os = dto.Os ?? "",
            Status = string.IsNullOrWhiteSpace(dto.Status) ? pc.Status : dto.Status.Trim(),
            LastMaintenanceDate = dto.LastMaintenanceDate ?? pc.LastMaintenanceDate,
            Remarks = dto.Remarks ?? "",
        };

        var reactivating = pc.Status == "Decommissioned" && candidate.Status != "Decommissioned";
        var valErr = await _validator.ValidateWorkstationAsync(lab, candidate, isNewOrReactivatingActive: reactivating, excludePcId: pc.Id);
        if (valErr != null)
        {
            return valErr.Contains("Duplicate", StringComparison.OrdinalIgnoreCase) || valErr.Contains("Seat", StringComparison.OrdinalIgnoreCase) || valErr.Contains("capacity", StringComparison.OrdinalIgnoreCase)
                ? Conflict(new { error = valErr })
                : BadRequest(new { error = valErr });
        }

        pc.Hostname = candidate.Hostname;
        pc.Seat = candidate.Seat;
        pc.Ip = candidate.Ip;
        pc.Mac = candidate.Mac;
        pc.Processor = candidate.Processor;
        pc.Ram = candidate.Ram;
        pc.Storage = candidate.Storage;
        pc.Os = candidate.Os;
        pc.Status = candidate.Status;
        pc.LastMaintenanceDate = candidate.LastMaintenanceDate;
        pc.Remarks = candidate.Remarks;

        _audit.AddAudit("inventory", "Computer edited", "Workstation", pc.Id, pc.Hostname, user, $"Seat {pc.Seat} · {pc.Ip} · {pc.Status}");
        await _db.SaveChangesAsync();
        return Ok(pc);
    }

    [HttpPatch("labs/{labId}/pcs/{pcId}/status")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateWorkstationStatus(string labId, string pcId, [FromBody] PcStatusUpdateDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        if (!await _authScope.CanAccessComputerAsync(user, labId, pcId, CampusPermissions.PcsStatusChange))
        {
            return Forbid();
        }
        if (!OperationalValidationService.ValidPcStatuses.Contains(req.Status))
        {
            return BadRequest(new { error = $"Invalid workstation status \"{req.Status}\"." });
        }

        var lab = await _db.Laboratories.AsNoTracking().FirstOrDefaultAsync(l => l.Id == labId);
        var pc = await _db.Workstations.FirstOrDefaultAsync(w => w.Id == pcId && w.LabId == labId);
        if (lab == null || pc == null) return NotFound();

        if (pc.Status == "Decommissioned" && req.Status != "Decommissioned")
        {
            var err = await _validator.ValidateWorkstationAsync(lab, new WorkstationEntity
            {
                Id = pc.Id,
                LabId = pc.LabId,
                Hostname = pc.Hostname,
                Seat = pc.Seat,
                Ip = pc.Ip,
                Mac = pc.Mac,
                Status = req.Status,
            }, isNewOrReactivatingActive: true, excludePcId: pc.Id);
            if (err != null) return Conflict(new { error = err });
        }

        var prev = pc.Status;
        pc.Status = req.Status;
        if (!string.IsNullOrWhiteSpace(req.Remarks)) pc.Remarks = req.Remarks.Trim();
        if (req.Status == "Available") pc.LastMaintenanceDate = DateTime.UtcNow.ToString("yyyy-MM-dd");

        _audit.AddAudit("inventory", "PC status updated", "Workstation", pc.Id, pc.Hostname, user, $"{prev} -> {req.Status}. {req.Remarks}");
        await _db.SaveChangesAsync();
        return Ok(pc);
    }

    [HttpPost("labs/{labId}/pcs/bulk-status")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> BulkUpdateWorkstationStatus(string labId, [FromBody] BulkPcStatusDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (!await _authScope.CanAccessLabAsync(user, labId, CampusPermissions.PcsStatusChange)) return Forbid();
        if (!OperationalValidationService.ValidPcStatuses.Contains(req.Status)) return BadRequest(new { error = "Invalid status." });
        if (req.PcIds == null || req.PcIds.Count == 0) return BadRequest(new { error = "Select at least one computer." });

        var lab = await _db.Laboratories.AsNoTracking().FirstOrDefaultAsync(l => l.Id == labId);
        if (lab == null) return NotFound(new { error = "Laboratory not found." });

        await using var tx = await _db.Database.BeginTransactionAsync();
        var targets = await _db.Workstations.Where(w => w.LabId == labId && req.PcIds.Contains(w.Id)).ToListAsync();
        if (targets.Count == 0) return NotFound(new { error = "No matching computers found." });

        var reactivatingCount = targets.Count(t => t.Status == "Decommissioned" && req.Status != "Decommissioned");
        if (reactivatingCount > 0 && lab.Capacity > 0)
        {
            var currentActive = await _db.Workstations.CountAsync(w => w.LabId == labId && w.Status != "Decommissioned");
            if (currentActive + reactivatingCount > lab.Capacity)
            {
                return Conflict(new { error = $"Reactivating {reactivatingCount} PC(s) would exceed {lab.Name} capacity ({lab.Capacity})." });
            }
        }

        foreach (var pc in targets)
        {
            pc.Status = req.Status;
            if (!string.IsNullOrWhiteSpace(req.Remarks)) pc.Remarks = req.Remarks.Trim();
            if (req.Status == "Available") pc.LastMaintenanceDate = DateTime.UtcNow.ToString("yyyy-MM-dd");
        }

        _audit.AddAudit("inventory", "Bulk status updated", "Laboratory", labId, $"{targets.Count} PC(s)", user, $"Marked {targets.Count} PC(s) as {req.Status}");
        await _db.SaveChangesAsync();
        await tx.CommitAsync();
        return Ok(new { ok = true, updatedCount = targets.Count, workstations = targets });
    }

    [HttpPost("labs/{labId}/pcs/{pcId}/decommission")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DecommissionWorkstation(string labId, string pcId, [FromBody] DecommissionDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (!await _authScope.CanAccessComputerAsync(user, labId, pcId, CampusPermissions.PcsEdit) &&
            !await _authScope.CanAccessComputerAsync(user, labId, pcId, CampusPermissions.PcsStatusChange))
        {
            return Forbid();
        }

        var pc = await _db.Workstations.FirstOrDefaultAsync(w => w.Id == pcId && w.LabId == labId);
        if (pc == null) return NotFound(new { error = "Workstation not found." });

        var prev = pc.Status;
        pc.Status = "Decommissioned";
        if (!string.IsNullOrWhiteSpace(req.Reason)) pc.Remarks = req.Reason.Trim();

        _audit.AddAudit("inventory", "Computer decommissioned", "Workstation", pc.Id, pc.Hostname, user, $"{prev} -> Decommissioned. {req.Reason}");
        await _db.SaveChangesAsync();
        return Ok(pc);
    }

    [HttpPost("labs/{labId}/pcs/{pcId}/reactivate")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ReactivateWorkstation(string labId, string pcId)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (!await _authScope.CanAccessComputerAsync(user, labId, pcId, CampusPermissions.PcsEdit) &&
            !await _authScope.CanAccessComputerAsync(user, labId, pcId, CampusPermissions.PcsStatusChange))
        {
            return Forbid();
        }

        var lab = await _db.Laboratories.AsNoTracking().FirstOrDefaultAsync(l => l.Id == labId);
        var pc = await _db.Workstations.FirstOrDefaultAsync(w => w.Id == pcId && w.LabId == labId);
        if (lab == null || pc == null) return NotFound(new { error = "Workstation not found." });

        var err = await _validator.ValidateWorkstationAsync(lab, new WorkstationEntity
        {
            Id = pc.Id,
            LabId = pc.LabId,
            Hostname = pc.Hostname,
            Seat = pc.Seat,
            Ip = pc.Ip,
            Mac = pc.Mac,
            Status = "Available",
        }, isNewOrReactivatingActive: pc.Status == "Decommissioned", excludePcId: pc.Id);

        if (err != null) return Conflict(new { error = err });

        pc.Status = "Available";
        pc.LastMaintenanceDate = DateTime.UtcNow.ToString("yyyy-MM-dd");
        _audit.AddAudit("inventory", "Computer reactivated", "Workstation", pc.Id, pc.Hostname, user, "Returned to Available inventory");
        await _db.SaveChangesAsync();
        return Ok(pc);
    }

    [HttpDelete("labs/{labId}/pcs/{pcId}")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DeleteWorkstationPermanently(string labId, string pcId)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (user.RoleType != CampusRoles.Admin && !await _authScope.CanAccessLabAsync(user, labId, CampusPermissions.LabsManage))
        {
            return Forbid();
        }

        var pc = await _db.Workstations.FirstOrDefaultAsync(w => w.Id == pcId && w.LabId == labId);
        if (pc == null) return NotFound(new { error = "Workstation not found." });

        var hasTickets = await _db.MaintenanceTickets.AnyAsync(t => t.ComputerId == pcId);
        var hasOperationalHistory = await _db.AuditHistoryEntries.AnyAsync(h => h.EntityId == pcId && (h.Scope == "maintenance" || h.Action != "Computer added"));
        if (hasTickets || hasOperationalHistory)
        {
            return Conflict(new { error = $"Cannot permanently delete {pc.Hostname}: it is referenced by maintenance tickets or activity history. Decommission it instead to preserve audit trails." });
        }

        _db.Workstations.Remove(pc);
        _audit.AddAudit("inventory", "Computer permanently deleted", "Workstation", pc.Id, pc.Hostname, user, $"Removed from {labId}");
        await _db.SaveChangesAsync();
        return Ok(new { ok = true, id = pcId });
    }

    [HttpPost("labs/{labId}/pcs/import")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ImportWorkstations(string labId, [FromBody] List<WorkstationEntity> rows)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (!await _authScope.CanAccessLabAsync(user, labId, CampusPermissions.PcsAdd)) return Forbid();
        if (rows == null || rows.Count == 0) return BadRequest(new { error = "No workstation rows provided for import." });

        var requiresIpPerm = rows.Any(r => !string.IsNullOrWhiteSpace(r.Ip));
        if (requiresIpPerm && !await _authScope.HasPermissionAsync(user, CampusPermissions.PcsIpChange) && user.RoleType != CampusRoles.Admin)
        {
            return StatusCode(StatusCodes.Status403Forbidden, new { error = "Permission pcs.ip is required to import computers with IP addresses." });
        }

        var lab = await _db.Laboratories.AsNoTracking().FirstOrDefaultAsync(l => l.Id == labId);
        if (lab == null) return NotFound(new { error = "Laboratory not found." });

        await using var tx = await _db.Database.BeginTransactionAsync();
        var pendingBatch = new List<WorkstationEntity>();

        for (int i = 0; i < rows.Count; i++)
        {
            var r = rows[i];
            var candidate = new WorkstationEntity
            {
                Id = string.IsNullOrWhiteSpace(r.Id) ? SecurityTokenHelper.NewId($"{labId}-PC") : r.Id.Trim(),
                LabId = labId,
                Hostname = (r.Hostname ?? "").Trim(),
                Seat = r.Seat,
                Ip = (r.Ip ?? "").Trim(),
                Mac = (r.Mac ?? "").Trim(),
                Processor = (r.Processor ?? "").Trim(),
                Ram = (r.Ram ?? "").Trim(),
                Storage = (r.Storage ?? "").Trim(),
                Os = (r.Os ?? "").Trim(),
                Status = string.IsNullOrWhiteSpace(r.Status) ? "Available" : r.Status.Trim(),
                LastMaintenanceDate = (r.LastMaintenanceDate ?? "").Trim(),
                Remarks = (r.Remarks ?? "").Trim(),
            };

            if (pendingBatch.Any(p => p.Id == candidate.Id) || await _db.Workstations.AnyAsync(w => w.Id == candidate.Id))
            {
                return Conflict(new { error = $"Row {i + 1}: Workstation ID \"{candidate.Id}\" already exists." });
            }

            var err = await _validator.ValidateWorkstationAsync(lab, candidate, isNewOrReactivatingActive: candidate.Status != "Decommissioned", pendingBatchPcs: pendingBatch);
            if (err != null)
            {
                return BadRequest(new { error = $"Row {i + 1} ({candidate.Hostname}): {err}" });
            }

            pendingBatch.Add(candidate);
            _db.Workstations.Add(candidate);
        }

        _audit.AddAudit("inventory", "Inventory imported", "Laboratory", labId, $"{pendingBatch.Count} PC(s)", user, $"Transactionally imported {pendingBatch.Count} computer(s) into {lab.Name}");
        await _db.SaveChangesAsync();
        await tx.CommitAsync();
        return Ok(new { ok = true, imported = pendingBatch });
    }

    /* ---------- Notifications Endpoints ---------- */

    [HttpPost("notifications/{id}/read")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> MarkNotificationRead(string id)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();

        var n = await _db.AppNotifications.FirstOrDefaultAsync(x => x.Id == id);
        if (n == null) return NotFound();
        if (n.TargetUserId != user.Id && !(user.RoleType == CampusRoles.Admin && n.TargetRole == CampusRoles.Admin && string.IsNullOrEmpty(n.TargetUserId)))
        {
            return Forbid();
        }
        n.IsRead = true;
        await _db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    [HttpPost("notifications/read-all")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> MarkAllNotificationsRead()
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        var isAdmin = user.RoleType == CampusRoles.Admin;

        await _db.AppNotifications
            .Where(n => !n.IsRead && (n.TargetUserId == user.Id || (isAdmin && n.TargetRole == CampusRoles.Admin && string.IsNullOrEmpty(n.TargetUserId))))
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true));

        return Ok(new { ok = true });
    }

    /* ---------- Timetable & Academic Config Endpoints ---------- */

    [HttpPut("academic-config")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SaveAcademicConfig([FromBody] JsonElement configPayload)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var guardErr = await _validator.ValidateAcademicConfigChangesAsync(configPayload);
        if (guardErr != null)
        {
            return Conflict(new { error = guardErr });
        }

        var existing = await _db.OperationalSettings.FindAsync("academic-config");
        var json = configPayload.GetRawText();
        if (existing == null)
        {
            _db.OperationalSettings.Add(new OperationalSettingEntity { Key = "academic-config", JsonValue = json, UpdatedAtUtc = DateTime.UtcNow });
        }
        else
        {
            existing.JsonValue = json;
            existing.UpdatedAtUtc = DateTime.UtcNow;
        }
        _audit.AddAudit("timetable", "Academic configuration updated", "Setting", "academic-config", "Master Data", admin, "Saved academic master configuration");
        await _db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    [HttpPost("allocations")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SaveAllocation([FromBody] TimetableAllocationEntity dto)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (user.RoleType != CampusRoles.Admin && user.RoleType != CampusRoles.Faculty) return Forbid();

        var isolation = _db.Database.IsSqlServer() ? IsolationLevel.Serializable : IsolationLevel.ReadCommitted;
        await using var tx = await _db.Database.BeginTransactionAsync(isolation);

        var existing = !string.IsNullOrWhiteSpace(dto.Id)
            ? await _db.TimetableAllocations.FirstOrDefaultAsync(a => a.Id == dto.Id)
            : null;

        if (existing != null && user.RoleType == CampusRoles.Faculty && existing.FacultyUserId != user.Id)
        {
            return Forbid();
        }

        if (user.RoleType == CampusRoles.Faculty)
        {
            dto.FacultyUserId = user.Id;
            dto.Faculty = user.FullName;
        }
        else if (!string.IsNullOrWhiteSpace(dto.FacultyUserId) && string.IsNullOrWhiteSpace(dto.Faculty))
        {
            var facUser = await _userManager.FindByIdAsync(dto.FacultyUserId);
            if (facUser != null) dto.Faculty = facUser.FullName;
        }

        var (err, statusCode) = await _validator.ValidateAllocationAsync(dto, user);
        if (err != null) return StatusCode(statusCode, new { error = err });

        var now = DateTime.UtcNow;
        var eventType = "published";
        TimetableAllocationEntity target;

        if (existing == null)
        {
            dto.Id = string.IsNullOrWhiteSpace(dto.Id) ? SecurityTokenHelper.NewId("LA") : dto.Id.Trim();
            dto.CreatedByUserId = user.Id;
            dto.CreatedAtUtc = now;
            dto.UpdatedAtUtc = now;
            dto.MappingStatus = "Verified";
            _db.TimetableAllocations.Add(dto);
            target = dto;
            _audit.AddAudit("timetable", dto.Status == "Draft" ? "Draft saved" : "Allocation created", "Allocation", dto.Id, dto.Subject, user, $"{dto.Date} {dto.Start}-{dto.End}");
        }
        else
        {
            eventType = dto.Status == "Cancelled"
                ? "cancelled"
                : existing.Date != dto.Date || existing.Start != dto.Start || existing.End != dto.End || existing.LabId != dto.LabId
                    ? "rescheduled"
                    : "published";

            existing.AcademicSessionId = dto.AcademicSessionId;
            existing.SemesterId = dto.SemesterId;
            existing.DepartmentId = dto.DepartmentId;
            existing.Department = dto.Department;
            existing.Year = dto.Year;
            existing.DivisionId = dto.DivisionId;
            existing.Division = dto.Division;
            existing.BatchId = dto.BatchId;
            existing.Batch = dto.Batch;
            existing.SubjectId = dto.SubjectId;
            existing.Subject = dto.Subject;
            existing.FacultyUserId = dto.FacultyUserId;
            existing.Faculty = dto.Faculty;
            existing.LabId = dto.LabId;
            existing.Date = dto.Date;
            existing.Start = dto.Start;
            existing.End = dto.End;
            existing.ExpectedStudents = dto.ExpectedStudents;
            existing.SessionType = dto.SessionType;
            existing.RequiresComputers = dto.RequiresComputers;
            existing.Status = dto.Status;
            existing.RecurrenceSeriesId = dto.RecurrenceSeriesId;
            existing.CancellationReason = dto.CancellationReason;
            existing.ReschedulingReason = dto.ReschedulingReason;
            existing.Remarks = dto.Remarks;
            existing.UpdatedAtUtc = now;
            target = existing;
            _audit.AddAudit("timetable", $"Allocation {eventType}", "Allocation", existing.Id, existing.Subject, user, $"{existing.Date} {existing.Start}-{existing.End} · Status: {existing.Status}");
        }

        await _validator.EmitTimetableNotificationsAsync(target, eventType, user);
        await _db.SaveChangesAsync();
        await tx.CommitAsync();
        return Ok(target);
    }

    [HttpPost("allocations/batch")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SaveAllocationBatch([FromBody] AllocationBatchDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (user.RoleType != CampusRoles.Admin && user.RoleType != CampusRoles.Faculty) return Forbid();
        if (req.Items == null || req.Items.Count == 0) return BadRequest(new { error = "No timetable allocation records supplied." });

        var isolation = _db.Database.IsSqlServer() ? IsolationLevel.Serializable : IsolationLevel.ReadCommitted;
        await using var tx = await _db.Database.BeginTransactionAsync(isolation);

        var excludeIds = req.Items.Select(i => i.Id).Where(id => !string.IsNullOrWhiteSpace(id)).ToHashSet();
        var validatedSiblings = new List<TimetableAllocationEntity>();
        var savedItems = new List<TimetableAllocationEntity>();
        var now = DateTime.UtcNow;

        foreach (var item in req.Items)
        {
            if (user.RoleType == CampusRoles.Faculty)
            {
                if (!string.IsNullOrWhiteSpace(item.Id))
                {
                    var prevCheck = await _db.TimetableAllocations.AsNoTracking().FirstOrDefaultAsync(x => x.Id == item.Id);
                    if (prevCheck != null && prevCheck.FacultyUserId != user.Id) return Forbid();
                }
                item.FacultyUserId = user.Id;
                item.Faculty = user.FullName;
            }

            if (string.IsNullOrWhiteSpace(item.Id)) item.Id = SecurityTokenHelper.NewId("LA");

            var (err, statusCode) = await _validator.ValidateAllocationAsync(item, user, batchSiblings: validatedSiblings, excludeIds: excludeIds);
            if (err != null) return StatusCode(statusCode, new { error = err });

            validatedSiblings.Add(item);

            var existing = await _db.TimetableAllocations.FirstOrDefaultAsync(a => a.Id == item.Id);
            if (existing == null)
            {
                item.CreatedByUserId = user.Id;
                item.CreatedAtUtc = now;
                item.UpdatedAtUtc = now;
                item.MappingStatus = "Verified";
                _db.TimetableAllocations.Add(item);
                savedItems.Add(item);
            }
            else
            {
                existing.AcademicSessionId = item.AcademicSessionId;
                existing.SemesterId = item.SemesterId;
                existing.DepartmentId = item.DepartmentId;
                existing.Department = item.Department;
                existing.Year = item.Year;
                existing.DivisionId = item.DivisionId;
                existing.Division = item.Division;
                existing.BatchId = item.BatchId;
                existing.Batch = item.Batch;
                existing.SubjectId = item.SubjectId;
                existing.Subject = item.Subject;
                existing.FacultyUserId = item.FacultyUserId;
                existing.Faculty = item.Faculty;
                existing.LabId = item.LabId;
                existing.Date = item.Date;
                existing.Start = item.Start;
                existing.End = item.End;
                existing.ExpectedStudents = item.ExpectedStudents;
                existing.SessionType = item.SessionType;
                existing.RequiresComputers = item.RequiresComputers;
                existing.Status = item.Status;
                existing.RecurrenceSeriesId = item.RecurrenceSeriesId;
                existing.CancellationReason = item.CancellationReason;
                existing.ReschedulingReason = item.ReschedulingReason;
                existing.Remarks = item.Remarks;
                existing.UpdatedAtUtc = now;
                savedItems.Add(existing);
            }

            if (item.Status is "Published" or "Cancelled")
            {
                await _validator.EmitTimetableNotificationsAsync(existing ?? item, item.Status == "Cancelled" ? "cancelled" : "published", user);
            }
        }

        _audit.AddAudit("timetable", req.ActionLabel ?? "Batch timetable operation", "AllocationBatch", savedItems[0].RecurrenceSeriesId is { Length: > 0 } sr ? sr : "BATCH", $"{savedItems.Count} session(s)", user, $"Processed {savedItems.Count} allocation(s)");
        await _db.SaveChangesAsync();
        await tx.CommitAsync();
        return Ok(new { ok = true, items = savedItems });
    }

    /* ---------- Admin-Only Phased LocalStorage Migration Endpoint ---------- */

    [HttpPost("migrate-local")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ImportLocalSnapshot([FromBody] LocalMigrationDto req)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        int migratedAllocs = 0;
        int migratedTickets = 0;

        if (!string.IsNullOrWhiteSpace(req.AcademicConfigJson))
        {
            var setting = await _db.OperationalSettings.FindAsync("academic-config");
            if (setting == null)
            {
                _db.OperationalSettings.Add(new OperationalSettingEntity { Key = "academic-config", JsonValue = req.AcademicConfigJson });
            }
            else
            {
                setting.JsonValue = req.AcademicConfigJson;
                setting.UpdatedAtUtc = DateTime.UtcNow;
            }
        }

        if (req.Allocations != null)
        {
            foreach (var a in req.Allocations)
            {
                if (string.IsNullOrWhiteSpace(a.Id) || await _db.TimetableAllocations.AnyAsync(x => x.Id == a.Id)) continue;
                a.MappingStatus = "Needs review";
                a.FacultyUserId = string.Empty;
                a.CreatedByUserId = admin.InternalUserId;
                _db.TimetableAllocations.Add(a);
                migratedAllocs++;
            }
        }

        if (req.Tickets != null)
        {
            foreach (var t in req.Tickets)
            {
                if (string.IsNullOrWhiteSpace(t.Id) || await _db.MaintenanceTickets.AnyAsync(x => x.Id == t.Id)) continue;
                t.OwnershipVerified = false;
                t.ReporterRole = "legacy";
                t.ReportedByUserId = "LEGACY-UNVERIFIED";
                _db.MaintenanceTickets.Add(t);
                migratedTickets++;
            }
        }

        _audit.AddAudit("auth", "Admin imported legacy LocalStorage backup", "Migration", "LOCAL-IMPORT", "Legacy Snapshot", admin, $"Imported {migratedAllocs} allocations, {migratedTickets} unverified legacy tickets.");
        await _db.SaveChangesAsync();

        return Ok(new { ok = true, migratedAllocs, migratedTickets });
    }

    private async Task<string?> ValidateLaboratoryCandidateAsync(LaboratoryEntity dto, bool isEdit, LaboratoryEntity? existingLab)
    {
        if (string.IsNullOrWhiteSpace(dto.Id) && !isEdit) return "Laboratory ID is required.";
        if (string.IsNullOrWhiteSpace(dto.Name)) return "Laboratory name is required.";
        if (string.IsNullOrWhiteSpace(dto.Department)) return "Department is required.";
        if (dto.Capacity < 1 || dto.Capacity > 300) return "Seating capacity must be between 1 and 300.";
        if (!OperationalValidationService.ValidLabStatuses.Contains(dto.Status)) return "Invalid laboratory status.";

        if (!string.IsNullOrWhiteSpace(dto.Subnet) && !OperationalValidationService.TryParseCidr(dto.Subnet, out _, out _, out _))
        {
            return "Invalid CIDR subnet format (e.g. 10.10.21.0/24).";
        }
        var gwErr = OperationalValidationService.ValidateGateway(dto.Gateway, dto.Subnet);
        if (gwErr != null) return gwErr;

        if (isEdit && existingLab != null)
        {
            var activePcs = existingLab.Workstations.Where(w => w.Status != "Decommissioned").ToList();
            if (dto.Capacity < activePcs.Count && dto.Capacity < existingLab.Capacity)
            {
                return $"Cannot reduce capacity to {dto.Capacity}: {activePcs.Count} active PC(s) are currently registered in {existingLab.Name}.";
            }

            if (!string.IsNullOrWhiteSpace(dto.Subnet) && !string.Equals(dto.Subnet.Trim(), existingLab.Subnet.Trim(), StringComparison.OrdinalIgnoreCase))
            {
                foreach (var pc in activePcs.Where(w => !string.IsNullOrWhiteSpace(w.Ip)))
                {
                    if (OperationalValidationService.TryParseCidr(dto.Subnet, out var n, out var b, out var p) &&
                        OperationalValidationService.TryParseIpv4(pc.Ip, out var pcAddr))
                    {
                        if (pcAddr < n || pcAddr > b || (p <= 30 && (pcAddr == n || pcAddr == b)) ||
                            (!string.IsNullOrWhiteSpace(dto.Gateway) && pc.Ip == dto.Gateway.Trim()))
                        {
                            return $"Subnet change conflict: active PC {pc.Hostname} ({pc.Ip}) would fall outside or conflict with {dto.Subnet}.";
                        }
                    }
                }
            }

            if (existingLab.Status == "Active" && dto.Status == "Inactive")
            {
                var todayStr = DateTime.Now.ToString("yyyy-MM-dd");
                var activeFuture = await _db.TimetableAllocations.CountAsync(a => a.LabId == existingLab.Id && a.Status == "Published" && string.Compare(a.Date, todayStr) >= 0);
                if (activeFuture > 0)
                {
                    return $"Cannot deactivate {existingLab.Name}: {activeFuture} upcoming Published allocation(s) still reference this laboratory.";
                }
            }
        }

        return null;
    }

    private static string? ParseNullableString(string? json)
    {
        if (string.IsNullOrWhiteSpace(json) || json == "null") return null;
        try
        {
            return JsonSerializer.Deserialize<string>(json);
        }
        catch
        {
            return null;
        }
    }
}

public record PcStatusUpdateDto(string Status, string? Remarks);
public record BulkPcStatusDto(List<string> PcIds, string Status, string? Remarks);
public record DecommissionDto(string? Reason);
public record CampusMapDto(string? ImageDataUrl);
public record AllocationBatchDto(List<TimetableAllocationEntity> Items, string? ActionLabel);

public record CreateTicketDto(
    string Title,
    string Description,
    string Category,
    string? LabId,
    string? ComputerId,
    int? ComputerSeat,
    string? ServerId,
    string? NetworkDeviceId,
    string? RackId,
    string? RoomRef,
    string? AllocationId,
    string? Severity,
    string? Priority);
public record TicketStatusDto(string ToStatus, string? ResolutionDescription, string? RejectionReason, string? Note);
public record AssignTicketDto(string AssigneeUserId);
public record LocalMigrationDto(
    string? AcademicConfigJson,
    List<TimetableAllocationEntity>? Allocations,
    List<MaintenanceTicketEntity>? Tickets);
