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
public class ServerRoomController : ControllerBase
{
    private readonly CampusDbContext _db;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly AuthorizationAndScopeService _authScope;
    private readonly AuditAndNotificationService _audit;
    private readonly OperationalValidationService _validator;

    private static readonly HashSet<string> ValidConnectionTypes = new(
        ["Fiber Uplink", "Ethernet Trunk", "Access Link", "Redundant Link", "Management Link"],
        StringComparer.Ordinal);

    public ServerRoomController(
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

    /* ---------- Server Racks ---------- */

    [HttpPost("racks")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateRack([FromBody] ServerRackEntity dto)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var id = string.IsNullOrWhiteSpace(dto.Id) ? SecurityTokenHelper.NewId("RACK") : dto.Id.Trim();
        if (string.IsNullOrWhiteSpace(dto.Name)) return BadRequest(new { error = "Rack name is required." });
        if (dto.TotalUnits < 4 || dto.TotalUnits > 60) return BadRequest(new { error = "Total rack units must be between 4U and 60U." });
        if (!OperationalValidationService.ValidRackStatuses.Contains(dto.Status)) return BadRequest(new { error = "Invalid rack status." });
        if (await _db.ServerRacks.AnyAsync(r => r.Id == id)) return Conflict(new { error = $"Rack ID {id} already exists." });

        var entity = new ServerRackEntity
        {
            Id = id,
            Name = dto.Name.Trim(),
            Location = (dto.Location ?? "").Trim(),
            TotalUnits = dto.TotalUnits,
            Description = (dto.Description ?? "").Trim(),
            Status = dto.Status,
        };
        _db.ServerRacks.Add(entity);
        _audit.AddAudit("infra", "Rack added", "ServerRack", entity.Id, entity.Name, admin, $"{entity.TotalUnits}U · {entity.Location}");
        await _db.SaveChangesAsync();
        return Ok(entity);
    }

    [HttpPut("racks/{rackId}")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateRack(string rackId, [FromBody] ServerRackEntity dto)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var rack = await _db.ServerRacks.FirstOrDefaultAsync(r => r.Id == rackId);
        if (rack == null) return NotFound(new { error = "Rack not found." });
        if (string.IsNullOrWhiteSpace(dto.Name)) return BadRequest(new { error = "Rack name is required." });
        if (dto.TotalUnits < 4 || dto.TotalUnits > 60) return BadRequest(new { error = "Total rack units must be between 4U and 60U." });
        if (!OperationalValidationService.ValidRackStatuses.Contains(dto.Status)) return BadRequest(new { error = "Invalid rack status." });

        var mountedServers = await _db.Servers.AsNoTracking()
            .Where(s => s.RackId == rackId && s.Status != "Decommissioned" && s.RackStartUnit != null)
            .Select(s => s.RackStartUnit!.Value + (s.RackHeight < 1 ? 1 : s.RackHeight) - 1)
            .ToListAsync();
        var mountedDevs = await _db.NetworkDevices.AsNoTracking()
            .Where(d => d.RackId == rackId && d.Status != "Decommissioned" && d.RackStartUnit != null)
            .Select(d => d.RackStartUnit!.Value + (d.RackHeight < 1 ? 1 : d.RackHeight) - 1)
            .ToListAsync();

        var maxUsedU = mountedServers.Concat(mountedDevs).DefaultIfEmpty(0).Max();
        if (dto.TotalUnits < maxUsedU)
        {
            return Conflict(new { error = $"Cannot shrink rack to {dto.TotalUnits}U because mounted equipment occupies up to U{maxUsedU}." });
        }
        if (dto.Status == "Inactive" && (mountedServers.Count > 0 || mountedDevs.Count > 0))
        {
            return Conflict(new { error = $"Cannot deactivate rack {rack.Name} while active equipment is mounted in it." });
        }

        rack.Name = dto.Name.Trim();
        rack.Location = (dto.Location ?? "").Trim();
        rack.TotalUnits = dto.TotalUnits;
        rack.Description = (dto.Description ?? "").Trim();
        rack.Status = dto.Status;

        _audit.AddAudit("infra", "Rack updated", "ServerRack", rack.Id, rack.Name, admin, $"{rack.TotalUnits}U · Status: {rack.Status}");
        await _db.SaveChangesAsync();
        return Ok(rack);
    }

    [HttpPatch("racks/{rackId}/status")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateRackStatus(string rackId, [FromBody] StatusUpdateDto req)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var rack = await _db.ServerRacks.FirstOrDefaultAsync(r => r.Id == rackId);
        if (rack == null) return NotFound(new { error = "Rack not found." });
        if (!OperationalValidationService.ValidRackStatuses.Contains(req.Status))
        {
            return BadRequest(new { error = $"Invalid rack status \"{req.Status}\"." });
        }

        if (req.Status == "Inactive")
        {
            var hasActiveEquipment = await _db.Servers.AnyAsync(s => s.RackId == rackId && s.Status != "Decommissioned")
                || await _db.NetworkDevices.AnyAsync(d => d.RackId == rackId && d.Status != "Decommissioned");
            if (hasActiveEquipment)
            {
                return Conflict(new { error = $"Cannot deactivate {rack.Name}: active devices or servers are still mounted." });
            }
        }

        var prev = rack.Status;
        rack.Status = req.Status;
        _audit.AddAudit("infra", req.Status == "Inactive" ? "Rack deactivated" : "Rack status updated", "ServerRack", rack.Id, rack.Name, admin, $"{prev} -> {req.Status}");
        await _db.SaveChangesAsync();
        return Ok(rack);
    }

    /* ---------- Servers ---------- */

    [HttpGet("servers/{serverId}")]
    public async Task<IActionResult> GetServer(string serverId)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (!await _authScope.CanAccessServerAsync(user, serverId, CampusPermissions.ServersView)) return Forbid();

        var srv = await _db.Servers.AsNoTracking().FirstOrDefaultAsync(s => s.Id == serverId);
        return srv == null ? NotFound() : Ok(srv);
    }

    [HttpPost("servers")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateServer([FromBody] ServerEntity dto)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (user.RoleType != CampusRoles.Admin) return Forbid();

        var err = await ValidateServerCandidateAsync(dto, isEdit: false, excludeId: null);
        if (err != null) return BadRequest(new { error = err });

        var id = string.IsNullOrWhiteSpace(dto.Id) ? SecurityTokenHelper.NewId("SRV") : dto.Id.Trim();
        if (await _db.Servers.AnyAsync(s => s.Id == id)) return Conflict(new { error = $"Server ID {id} already exists." });

        dto.Id = id;
        dto.Name = dto.Name.Trim();
        dto.Hostname = dto.Hostname.Trim();
        dto.Ip = (dto.Ip ?? "").Trim();
        dto.Mac = (dto.Mac ?? "").Trim();
        _db.Servers.Add(dto);
        _audit.AddAudit("infra", "Server added", "Server", dto.Id, dto.Name, user, $"{dto.Type} · {dto.Ip}");
        await _db.SaveChangesAsync();
        return Ok(dto);
    }

    [HttpPut("servers/{serverId}")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateServer(string serverId, [FromBody] ServerEntity dto)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (!await _authScope.CanAccessServerAsync(user, serverId, CampusPermissions.ServersManage)) return Forbid();

        var srv = await _db.Servers.FirstOrDefaultAsync(s => s.Id == serverId);
        if (srv == null) return NotFound(new { error = "Server not found." });

        var candidate = new ServerEntity
        {
            Id = srv.Id,
            Name = dto.Name,
            Hostname = user.RoleType == CampusRoles.Admin ? dto.Hostname : srv.Hostname,
            Ip = user.RoleType == CampusRoles.Admin ? dto.Ip : srv.Ip,
            Mac = user.RoleType == CampusRoles.Admin ? dto.Mac : srv.Mac,
            Type = dto.Type,
            Manufacturer = dto.Manufacturer,
            Model = dto.Model,
            Processor = dto.Processor,
            Ram = dto.Ram,
            Storage = dto.Storage,
            Os = dto.Os,
            Purpose = dto.Purpose,
            RackId = dto.RackId,
            RackStartUnit = dto.RackStartUnit,
            RackHeight = dto.RackHeight < 1 ? 1 : dto.RackHeight,
            NetworkId = user.RoleType == CampusRoles.Admin ? dto.NetworkId : srv.NetworkId,
            Status = dto.Status,
            InstallationDate = dto.InstallationDate,
            LastMaintenanceDate = dto.LastMaintenanceDate,
            Remarks = dto.Remarks,
        };

        var err = await ValidateServerCandidateAsync(candidate, isEdit: true, excludeId: srv.Id);
        if (err != null) return BadRequest(new { error = err });

        srv.Name = candidate.Name.Trim();
        srv.Hostname = candidate.Hostname.Trim();
        srv.Ip = (candidate.Ip ?? "").Trim();
        srv.Mac = (candidate.Mac ?? "").Trim();
        srv.Type = candidate.Type ?? "";
        srv.Manufacturer = candidate.Manufacturer ?? "";
        srv.Model = candidate.Model ?? "";
        srv.Processor = candidate.Processor ?? "";
        srv.Ram = candidate.Ram ?? "";
        srv.Storage = candidate.Storage ?? "";
        srv.Os = candidate.Os ?? "";
        srv.Purpose = candidate.Purpose ?? "";
        srv.RackId = candidate.RackId ?? "";
        srv.RackStartUnit = string.IsNullOrWhiteSpace(candidate.RackId) ? null : candidate.RackStartUnit;
        srv.RackHeight = candidate.RackHeight;
        srv.NetworkId = candidate.NetworkId ?? "";
        srv.Status = candidate.Status;
        srv.InstallationDate = candidate.InstallationDate ?? "";
        srv.LastMaintenanceDate = candidate.LastMaintenanceDate ?? "";
        srv.Remarks = candidate.Remarks ?? "";

        _audit.AddAudit("infra", "Server updated", "Server", srv.Id, srv.Name, user, $"Status: {srv.Status}");
        await _db.SaveChangesAsync();
        return Ok(srv);
    }

    [HttpPatch("servers/{serverId}/status")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateServerStatus(string serverId, [FromBody] StatusUpdateDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (!await _authScope.CanAccessServerAsync(user, serverId, CampusPermissions.ServersManage)) return Forbid();
        if (!OperationalValidationService.ValidInfraStatuses.Contains(req.Status))
        {
            return BadRequest(new { error = $"Invalid status \"{req.Status}\"." });
        }

        var srv = await _db.Servers.FirstOrDefaultAsync(s => s.Id == serverId);
        if (srv == null) return NotFound(new { error = "Server not found." });

        var prev = srv.Status;
        srv.Status = req.Status;
        if (!string.IsNullOrWhiteSpace(req.Remarks)) srv.Remarks = req.Remarks.Trim();
        if (req.Status == "Operational") srv.LastMaintenanceDate = DateTime.UtcNow.ToString("yyyy-MM-dd");

        _audit.AddAudit("infra", req.Status == "Decommissioned" ? "Server decommissioned" : "Server status updated", "Server", srv.Id, srv.Name, user, $"{prev} -> {req.Status}");
        await _db.SaveChangesAsync();
        return Ok(srv);
    }

    [HttpPost("servers/import")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ImportServers([FromBody] List<ServerEntity> rows)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();
        if (rows == null || rows.Count == 0) return BadRequest(new { error = "No server rows provided for import." });

        await using var tx = await _db.Database.BeginTransactionAsync();
        var imported = new List<ServerEntity>();
        var batchPlacements = new List<(string RackId, int StartUnit, int Height, string Name)>();
        var batchIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var batchHostnames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        for (int i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            var id = string.IsNullOrWhiteSpace(row.Id) ? SecurityTokenHelper.NewId("SRV") : row.Id.Trim();
            row.Id = id;
            if (!batchIds.Add(id) || await _db.Servers.AnyAsync(s => s.Id == id))
            {
                return Conflict(new { error = $"Row {i + 1}: Server ID \"{id}\" already exists or is duplicated." });
            }
            if (!batchHostnames.Add((row.Hostname ?? "").Trim()))
            {
                return Conflict(new { error = $"Row {i + 1}: Duplicate hostname \"{row.Hostname}\" in import batch." });
            }
            var err = await ValidateServerCandidateAsync(row, isEdit: false, excludeId: null, batchPlacements: batchPlacements);
            if (err != null) return BadRequest(new { error = $"Row {i + 1} ({row.Name}): {err}" });

            if (!string.IsNullOrWhiteSpace(row.RackId) && row.RackStartUnit.HasValue && row.Status != "Decommissioned")
            {
                batchPlacements.Add((row.RackId.Trim(), row.RackStartUnit.Value, Math.Max(1, row.RackHeight), row.Name));
            }
            _db.Servers.Add(row);
            imported.Add(row);
        }

        _audit.AddAudit("infra", "Servers imported", "Server", "BATCH-IMPORT", $"{imported.Count} servers", admin, $"Transactionally imported {imported.Count} server record(s)");
        await _db.SaveChangesAsync();
        await tx.CommitAsync();
        return Ok(new { ok = true, imported });
    }

    /* ---------- Network Devices ---------- */

    [HttpGet("network-devices/{deviceId}")]
    public async Task<IActionResult> GetNetworkDevice(string deviceId)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (!await _authScope.CanAccessNetworkDeviceAsync(user, deviceId, CampusPermissions.NetworkView)) return Forbid();

        var dev = await _db.NetworkDevices.AsNoTracking().FirstOrDefaultAsync(d => d.Id == deviceId);
        return dev == null ? NotFound() : Ok(dev);
    }

    [HttpPost("network-devices")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateNetworkDevice([FromBody] NetworkDeviceEntity dto)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var err = await ValidateNetworkDeviceCandidateAsync(dto, excludeId: null);
        if (err != null) return BadRequest(new { error = err });

        var id = string.IsNullOrWhiteSpace(dto.Id) ? SecurityTokenHelper.NewId("NETDEV") : dto.Id.Trim();
        if (await _db.NetworkDevices.AnyAsync(d => d.Id == id)) return Conflict(new { error = $"Device ID {id} already exists." });

        dto.Id = id;
        dto.Name = dto.Name.Trim();
        dto.Ip = (dto.Ip ?? "").Trim();
        dto.Mac = (dto.Mac ?? "").Trim();
        _db.NetworkDevices.Add(dto);
        _audit.AddAudit("infra", "Network device added", "NetworkDevice", dto.Id, dto.Name, admin, $"{dto.Type} · {dto.Ip}");
        await _db.SaveChangesAsync();
        return Ok(dto);
    }

    [HttpPut("network-devices/{deviceId}")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateNetworkDevice(string deviceId, [FromBody] NetworkDeviceEntity dto)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (!await _authScope.CanAccessNetworkDeviceAsync(user, deviceId, CampusPermissions.NetworkManage)) return Forbid();

        var dev = await _db.NetworkDevices.FirstOrDefaultAsync(d => d.Id == deviceId);
        if (dev == null) return NotFound(new { error = "Network device not found." });

        var candidate = new NetworkDeviceEntity
        {
            Id = dev.Id,
            Name = dto.Name,
            Type = dto.Type,
            Manufacturer = dto.Manufacturer,
            Model = dto.Model,
            Ip = user.RoleType == CampusRoles.Admin ? dto.Ip : dev.Ip,
            Mac = user.RoleType == CampusRoles.Admin ? dto.Mac : dev.Mac,
            TotalPorts = dto.TotalPorts,
            RackId = dto.RackId,
            RackStartUnit = dto.RackStartUnit,
            RackHeight = dto.RackHeight < 1 ? 1 : dto.RackHeight,
            NetworkId = user.RoleType == CampusRoles.Admin ? dto.NetworkId : dev.NetworkId,
            VlanRef = dto.VlanRef,
            Status = dto.Status,
            InstallationDate = dto.InstallationDate,
            LastMaintenanceDate = dto.LastMaintenanceDate,
            Remarks = dto.Remarks,
        };

        var err = await ValidateNetworkDeviceCandidateAsync(candidate, excludeId: dev.Id);
        if (err != null) return BadRequest(new { error = err });

        dev.Name = candidate.Name.Trim();
        dev.Type = candidate.Type ?? "";
        dev.Manufacturer = candidate.Manufacturer ?? "";
        dev.Model = candidate.Model ?? "";
        dev.Ip = (candidate.Ip ?? "").Trim();
        dev.Mac = (candidate.Mac ?? "").Trim();
        dev.TotalPorts = candidate.TotalPorts;
        dev.RackId = candidate.RackId ?? "";
        dev.RackStartUnit = string.IsNullOrWhiteSpace(candidate.RackId) ? null : candidate.RackStartUnit;
        dev.RackHeight = candidate.RackHeight;
        dev.NetworkId = candidate.NetworkId ?? "";
        dev.VlanRef = candidate.VlanRef ?? "";
        dev.Status = candidate.Status;
        dev.InstallationDate = candidate.InstallationDate ?? "";
        dev.LastMaintenanceDate = candidate.LastMaintenanceDate ?? "";
        dev.Remarks = candidate.Remarks ?? "";

        _audit.AddAudit("infra", "Network device updated", "NetworkDevice", dev.Id, dev.Name, user, $"Status: {dev.Status}");
        await _db.SaveChangesAsync();
        return Ok(dev);
    }

    [HttpPatch("network-devices/{deviceId}/status")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateNetworkDeviceStatus(string deviceId, [FromBody] StatusUpdateDto req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user == null) return Unauthorized();
        if (!await _authScope.CanAccessNetworkDeviceAsync(user, deviceId, CampusPermissions.NetworkManage)) return Forbid();
        if (!OperationalValidationService.ValidInfraStatuses.Contains(req.Status))
        {
            return BadRequest(new { error = $"Invalid status \"{req.Status}\"." });
        }

        var dev = await _db.NetworkDevices.FirstOrDefaultAsync(d => d.Id == deviceId);
        if (dev == null) return NotFound(new { error = "Network device not found." });

        var prev = dev.Status;
        dev.Status = req.Status;
        if (!string.IsNullOrWhiteSpace(req.Remarks)) dev.Remarks = req.Remarks.Trim();
        if (req.Status == "Operational") dev.LastMaintenanceDate = DateTime.UtcNow.ToString("yyyy-MM-dd");

        _audit.AddAudit("infra", req.Status == "Decommissioned" ? "Device decommissioned" : "Device status updated", "NetworkDevice", dev.Id, dev.Name, user, $"{prev} -> {req.Status}");
        await _db.SaveChangesAsync();
        return Ok(dev);
    }

    [HttpPost("network-devices/import")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ImportNetworkDevices([FromBody] List<NetworkDeviceEntity> rows)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();
        if (rows == null || rows.Count == 0) return BadRequest(new { error = "No network device rows provided for import." });

        await using var tx = await _db.Database.BeginTransactionAsync();
        var imported = new List<NetworkDeviceEntity>();
        var batchPlacements = new List<(string RackId, int StartUnit, int Height, string Name)>();
        var batchIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        for (int i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            var id = string.IsNullOrWhiteSpace(row.Id) ? SecurityTokenHelper.NewId("NETDEV") : row.Id.Trim();
            row.Id = id;
            if (!batchIds.Add(id) || await _db.NetworkDevices.AnyAsync(d => d.Id == id))
            {
                return Conflict(new { error = $"Row {i + 1}: Device ID \"{id}\" already exists or is duplicated." });
            }
            var err = await ValidateNetworkDeviceCandidateAsync(row, excludeId: null, batchPlacements: batchPlacements);
            if (err != null) return BadRequest(new { error = $"Row {i + 1} ({row.Name}): {err}" });

            if (!string.IsNullOrWhiteSpace(row.RackId) && row.RackStartUnit.HasValue && row.Status != "Decommissioned")
            {
                batchPlacements.Add((row.RackId.Trim(), row.RackStartUnit.Value, Math.Max(1, row.RackHeight), row.Name));
            }
            _db.NetworkDevices.Add(row);
            imported.Add(row);
        }

        _audit.AddAudit("infra", "Network devices imported", "NetworkDevice", "BATCH-IMPORT", $"{imported.Count} devices", admin, $"Transactionally imported {imported.Count} network device record(s)");
        await _db.SaveChangesAsync();
        await tx.CommitAsync();
        return Ok(new { ok = true, imported });
    }

    /* ---------- Infrastructure Networks ---------- */

    [HttpPost("networks")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateNetwork([FromBody] InfraNetworkEntity dto)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var err = ValidateNetworkCandidate(dto);
        if (err != null) return BadRequest(new { error = err });

        var id = string.IsNullOrWhiteSpace(dto.Id) ? SecurityTokenHelper.NewId("NET") : dto.Id.Trim().ToUpperInvariant();
        if (await _db.InfraNetworks.AnyAsync(n => n.Id == id)) return Conflict(new { error = $"Network ID {id} already exists." });

        dto.Id = id;
        dto.Name = dto.Name.Trim();
        dto.Subnet = dto.Subnet.Trim();
        dto.Gateway = (dto.Gateway ?? "").Trim();
        dto.Status = OperationalValidationService.ValidNetworkStatuses.Contains(dto.Status) ? dto.Status : "Active";

        _db.InfraNetworks.Add(dto);
        _audit.AddAudit("infra", "Network added", "InfraNetwork", dto.Id, dto.Name, admin, $"{dto.Subnet} · VLAN {dto.VlanId}");
        await _db.SaveChangesAsync();
        return Ok(dto);
    }

    [HttpPut("networks/{networkId}")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateNetwork(string networkId, [FromBody] InfraNetworkEntity dto)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var net = await _db.InfraNetworks.FirstOrDefaultAsync(n => n.Id == networkId);
        if (net == null) return NotFound(new { error = "Network not found." });

        var err = ValidateNetworkCandidate(dto);
        if (err != null) return BadRequest(new { error = err });

        net.Name = dto.Name.Trim();
        net.Subnet = dto.Subnet.Trim();
        net.Gateway = (dto.Gateway ?? "").Trim();
        net.VlanId = (dto.VlanId ?? "").Trim();
        net.Description = (dto.Description ?? "").Trim();
        if (OperationalValidationService.ValidNetworkStatuses.Contains(dto.Status))
        {
            net.Status = dto.Status;
        }

        _audit.AddAudit("infra", "Network updated", "InfraNetwork", net.Id, net.Name, admin, $"{net.Subnet} · Status: {net.Status}");
        await _db.SaveChangesAsync();
        return Ok(net);
    }

    [HttpPatch("networks/{networkId}/status")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateNetworkStatus(string networkId, [FromBody] StatusUpdateDto req)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();
        if (!OperationalValidationService.ValidNetworkStatuses.Contains(req.Status))
        {
            return BadRequest(new { error = "Invalid network status (expected Active or Inactive)." });
        }

        var net = await _db.InfraNetworks.FirstOrDefaultAsync(n => n.Id == networkId);
        if (net == null) return NotFound(new { error = "Network not found." });

        var prev = net.Status;
        net.Status = req.Status;
        _audit.AddAudit("infra", req.Status == "Inactive" ? "Network deactivated" : "Network reactivated", "InfraNetwork", net.Id, net.Name, admin, $"{prev} -> {req.Status}");
        await _db.SaveChangesAsync();
        return Ok(net);
    }

    /* ---------- Lab Connectivity & Network Topology ---------- */

    [HttpPost("lab-connections")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateLabConnection([FromBody] LabConnectionEntity dto)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var err = await ValidateLabConnectionCandidateAsync(dto, excludeId: null);
        if (err != null) return BadRequest(new { error = err });

        dto.Id = string.IsNullOrWhiteSpace(dto.Id) ? SecurityTokenHelper.NewId("LC") : dto.Id.Trim();
        if (await _db.LabConnections.AnyAsync(c => c.Id == dto.Id)) return Conflict(new { error = $"Lab connection ID {dto.Id} already exists." });

        _db.LabConnections.Add(dto);
        _audit.AddAudit("infra", "Laboratory connection added", "LabConnection", dto.Id, $"{dto.LabId} <-> {dto.SwitchId}", admin, $"{dto.Port} · {dto.ConnectionType}");
        await _db.SaveChangesAsync();
        return Ok(dto);
    }

    [HttpPut("lab-connections/{connId}")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateLabConnection(string connId, [FromBody] LabConnectionEntity dto)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var existing = await _db.LabConnections.FirstOrDefaultAsync(c => c.Id == connId);
        if (existing == null) return NotFound(new { error = "Laboratory connection not found." });

        var err = await ValidateLabConnectionCandidateAsync(dto, excludeId: connId);
        if (err != null) return BadRequest(new { error = err });

        existing.LabId = dto.LabId;
        existing.SwitchId = dto.SwitchId;
        existing.NetworkId = dto.NetworkId ?? "";
        existing.VlanRef = dto.VlanRef ?? "";
        existing.Port = dto.Port ?? "";
        existing.ConnectionType = dto.ConnectionType;
        existing.Status = dto.Status;
        existing.Remarks = dto.Remarks ?? "";

        _audit.AddAudit("infra", "Laboratory connection updated", "LabConnection", existing.Id, $"{existing.LabId} <-> {existing.SwitchId}", admin, $"Status: {existing.Status}");
        await _db.SaveChangesAsync();
        return Ok(existing);
    }

    [HttpDelete("lab-connections/{connId}")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DeleteLabConnection(string connId)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var existing = await _db.LabConnections.FirstOrDefaultAsync(c => c.Id == connId);
        if (existing == null) return NotFound(new { error = "Laboratory connection not found." });

        _db.LabConnections.Remove(existing);
        _audit.AddAudit("infra", "Laboratory connection removed", "LabConnection", existing.Id, $"{existing.LabId} <-> {existing.SwitchId}", admin, "Removed lab network link");
        await _db.SaveChangesAsync();
        return Ok(new { ok = true, id = connId });
    }

    [HttpPost("infra-connections")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateInfraConnection([FromBody] InfraConnectionEntity dto)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var (err, srcKind, tgtKind) = await ValidateInfraConnectionCandidateAsync(dto, excludeId: null);
        if (err != null) return BadRequest(new { error = err });

        dto.Id = string.IsNullOrWhiteSpace(dto.Id) ? SecurityTokenHelper.NewId("IC") : dto.Id.Trim();
        if (await _db.InfraConnections.AnyAsync(c => c.Id == dto.Id)) return Conflict(new { error = $"Infrastructure link ID {dto.Id} already exists." });

        dto.SourceKind = srcKind;
        dto.TargetKind = tgtKind;
        _db.InfraConnections.Add(dto);
        _audit.AddAudit("infra", "Topology connection added", "InfraConnection", dto.Id, $"{dto.SourceId} -> {dto.TargetId}", admin, dto.LinkType);
        await _db.SaveChangesAsync();
        return Ok(dto);
    }

    [HttpPut("infra-connections/{connId}")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateInfraConnection(string connId, [FromBody] InfraConnectionEntity dto)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var existing = await _db.InfraConnections.FirstOrDefaultAsync(c => c.Id == connId);
        if (existing == null) return NotFound(new { error = "Infrastructure connection not found." });

        var (err, srcKind, tgtKind) = await ValidateInfraConnectionCandidateAsync(dto, excludeId: connId);
        if (err != null) return BadRequest(new { error = err });

        existing.SourceId = dto.SourceId;
        existing.SourceKind = srcKind;
        existing.TargetId = dto.TargetId;
        existing.TargetKind = tgtKind;
        existing.SourcePort = dto.SourcePort ?? "";
        existing.TargetPort = dto.TargetPort ?? "";
        existing.LinkType = dto.LinkType;
        existing.Bandwidth = dto.Bandwidth ?? "";
        existing.Status = dto.Status;
        existing.Remarks = dto.Remarks ?? "";

        _audit.AddAudit("infra", "Topology connection updated", "InfraConnection", existing.Id, $"{existing.SourceId} -> {existing.TargetId}", admin, $"Status: {existing.Status}");
        await _db.SaveChangesAsync();
        return Ok(existing);
    }

    [HttpDelete("infra-connections/{connId}")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DeleteInfraConnection(string connId)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var existing = await _db.InfraConnections.FirstOrDefaultAsync(c => c.Id == connId);
        if (existing == null) return NotFound(new { error = "Infrastructure connection not found." });

        _db.InfraConnections.Remove(existing);
        _audit.AddAudit("infra", "Topology connection removed", "InfraConnection", existing.Id, $"{existing.SourceId} -> {existing.TargetId}", admin, "Removed logical topology link");
        await _db.SaveChangesAsync();
        return Ok(new { ok = true, id = connId });
    }

    [HttpPut("server-room-location")]
    [Authorize(Roles = CampusRoles.Admin)]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SaveServerRoomLocation([FromBody] JsonElement locationPayload)
    {
        var admin = await _userManager.GetUserAsync(User);
        if (admin == null) return Unauthorized();

        var json = locationPayload.GetRawText();
        var setting = await _db.OperationalSettings.FindAsync("server-room-location");
        if (setting == null)
        {
            _db.OperationalSettings.Add(new OperationalSettingEntity { Key = "server-room-location", JsonValue = json, UpdatedAtUtc = DateTime.UtcNow });
        }
        else
        {
            setting.JsonValue = json;
            setting.UpdatedAtUtc = DateTime.UtcNow;
        }
        _audit.AddAudit("infra", "Server room location updated", "Setting", "server-room-location", "Campus Twin Ref", admin, "Updated server room physical twin link");
        await _db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    /* ---------- Validation Helpers ---------- */

    private async Task<string?> ValidateServerCandidateAsync(
        ServerEntity candidate,
        bool isEdit,
        string? excludeId,
        IEnumerable<(string RackId, int StartUnit, int Height, string Name)>? batchPlacements = null)
    {
        if (string.IsNullOrWhiteSpace(candidate.Name)) return "Server name is required.";
        if (string.IsNullOrWhiteSpace(candidate.Hostname)) return "Server hostname is required.";
        if (!OperationalValidationService.ValidInfraStatuses.Contains(candidate.Status)) return $"Invalid server status \"{candidate.Status}\".";

        var dupHost = await _db.Servers.AsNoTracking()
            .AnyAsync(s => s.Id != excludeId && s.Hostname.ToLower() == candidate.Hostname.Trim().ToLower());
        if (dupHost) return $"Duplicate server hostname \"{candidate.Hostname}\".";

        var macErr = OperationalValidationService.ValidateMac(candidate.Mac);
        if (macErr != null) return macErr;

        string? subnet = null;
        string? gateway = null;
        if (!string.IsNullOrWhiteSpace(candidate.NetworkId))
        {
            var net = await _db.InfraNetworks.AsNoTracking().FirstOrDefaultAsync(n => n.Id == candidate.NetworkId);
            if (net == null) return $"Network \"{candidate.NetworkId}\" not found.";
            subnet = net.Subnet;
            gateway = net.Gateway;
        }

        var ipErr = await _validator.ValidateIpAssignmentAsync(candidate.Ip, subnet, gateway, networkId: candidate.NetworkId, excludeInfraId: excludeId);
        if (ipErr != null) return ipErr;

        if (!string.IsNullOrWhiteSpace(candidate.RackId) && candidate.Status != "Decommissioned")
        {
            var rackErr = await _validator.ValidateRackPlacementAsync(candidate.RackId, candidate.RackStartUnit, Math.Max(1, candidate.RackHeight), excludeEntityId: excludeId, batchPlacements: batchPlacements);
            if (rackErr != null) return rackErr;
        }

        return null;
    }

    private async Task<string?> ValidateNetworkDeviceCandidateAsync(
        NetworkDeviceEntity candidate,
        string? excludeId,
        IEnumerable<(string RackId, int StartUnit, int Height, string Name)>? batchPlacements = null)
    {
        if (string.IsNullOrWhiteSpace(candidate.Name)) return "Device name is required.";
        if (!OperationalValidationService.ValidInfraStatuses.Contains(candidate.Status)) return $"Invalid device status \"{candidate.Status}\".";

        var macErr = OperationalValidationService.ValidateMac(candidate.Mac);
        if (macErr != null) return macErr;

        string? subnet = null;
        string? gateway = null;
        if (!string.IsNullOrWhiteSpace(candidate.NetworkId))
        {
            var net = await _db.InfraNetworks.AsNoTracking().FirstOrDefaultAsync(n => n.Id == candidate.NetworkId);
            if (net == null) return $"Network \"{candidate.NetworkId}\" not found.";
            subnet = net.Subnet;
            gateway = net.Gateway;
        }

        var isRouterOrFw = candidate.Type.Contains("Router", StringComparison.OrdinalIgnoreCase) || candidate.Type.Contains("Firewall", StringComparison.OrdinalIgnoreCase);
        var ipErr = await _validator.ValidateIpAssignmentAsync(candidate.Ip, subnet, gateway, networkId: candidate.NetworkId, excludeInfraId: excludeId, allowGatewayIp: isRouterOrFw);
        if (ipErr != null) return ipErr;

        if (!string.IsNullOrWhiteSpace(candidate.RackId) && candidate.Status != "Decommissioned")
        {
            var rackErr = await _validator.ValidateRackPlacementAsync(candidate.RackId, candidate.RackStartUnit, Math.Max(1, candidate.RackHeight), excludeEntityId: excludeId, batchPlacements: batchPlacements);
            if (rackErr != null) return rackErr;
        }

        return null;
    }

    private static string? ValidateNetworkCandidate(InfraNetworkEntity dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Name)) return "Network name is required.";
        if (!OperationalValidationService.TryParseCidr(dto.Subnet, out _, out _, out _))
        {
            return "Valid CIDR subnet is required (e.g. 10.12.1.0/24).";
        }
        return OperationalValidationService.ValidateGateway(dto.Gateway, dto.Subnet);
    }

    private async Task<string?> ValidateLabConnectionCandidateAsync(LabConnectionEntity dto, string? excludeId)
    {
        if (!await _db.Laboratories.AnyAsync(l => l.Id == dto.LabId)) return $"Laboratory \"{dto.LabId}\" does not exist.";
        var sw = await _db.NetworkDevices.AsNoTracking().FirstOrDefaultAsync(d => d.Id == dto.SwitchId);
        if (sw == null || sw.Status == "Decommissioned") return $"Network device \"{dto.SwitchId}\" is unavailable.";
        if (!string.IsNullOrWhiteSpace(dto.NetworkId) && !await _db.InfraNetworks.AnyAsync(n => n.Id == dto.NetworkId))
        {
            return $"Network \"{dto.NetworkId}\" does not exist.";
        }
        if (!ValidConnectionTypes.Contains(dto.ConnectionType)) return "Invalid connection type.";
        if (!OperationalValidationService.ValidConnectionStatuses.Contains(dto.Status)) return "Invalid connection status.";

        var port = (dto.Port ?? "").Trim();
        if (!string.IsNullOrEmpty(port))
        {
            var portConflict = await _db.LabConnections.AsNoTracking()
                .AnyAsync(c => c.Id != excludeId && c.SwitchId == dto.SwitchId && c.Port.ToLower() == port.ToLower() && c.Status != "Disabled");
            if (portConflict) return $"Switch port \"{port}\" on {sw.Name} is already assigned to another laboratory link.";
        }

        var dupLink = await _db.LabConnections.AsNoTracking()
            .AnyAsync(c => c.Id != excludeId && c.LabId == dto.LabId && c.SwitchId == dto.SwitchId && c.NetworkId == (dto.NetworkId ?? "") && c.Status != "Disabled");
        if (dupLink) return "Duplicate laboratory uplink already exists between this laboratory, switch, and network.";

        return null;
    }

    private async Task<(string? Error, string SourceKind, string TargetKind)> ValidateInfraConnectionCandidateAsync(InfraConnectionEntity dto, string? excludeId)
    {
        if (string.IsNullOrWhiteSpace(dto.SourceId) || string.IsNullOrWhiteSpace(dto.TargetId))
        {
            return ("Both source and target devices must be selected.", "", "");
        }
        if (string.Equals(dto.SourceId, dto.TargetId, StringComparison.OrdinalIgnoreCase))
        {
            return ("Self-connections from a device to itself are not allowed.", "", "");
        }
        if (!ValidConnectionTypes.Contains(dto.LinkType)) return ("Invalid connection type.", "", "");
        if (!OperationalValidationService.ValidConnectionStatuses.Contains(dto.Status)) return ("Invalid connection status.", "", "");

        var srcKind = await ResolveInfraNodeKindAsync(dto.SourceId);
        var tgtKind = await ResolveInfraNodeKindAsync(dto.TargetId);
        if (srcKind == null) return ($"Source asset \"{dto.SourceId}\" does not exist or is decommissioned.", "", "");
        if (tgtKind == null) return ($"Target asset \"{dto.TargetId}\" does not exist or is decommissioned.", "", "");

        var dup = await _db.InfraConnections.AsNoTracking()
            .AnyAsync(c => c.Id != excludeId && c.Status != "Disabled" &&
                ((c.SourceId == dto.SourceId && c.TargetId == dto.TargetId) || (c.SourceId == dto.TargetId && c.TargetId == dto.SourceId)));
        if (dup) return ("An active topology connection between these two assets already exists.", "", "");

        return (null, srcKind, tgtKind);
    }

    private async Task<string?> ResolveInfraNodeKindAsync(string id)
    {
        var srv = await _db.Servers.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id && s.Status != "Decommissioned");
        if (srv != null) return "server";
        var dev = await _db.NetworkDevices.AsNoTracking().FirstOrDefaultAsync(d => d.Id == id && d.Status != "Decommissioned");
        if (dev != null) return "device";
        return null;
    }
}

public record StatusUpdateDto(string Status, string? Remarks);
