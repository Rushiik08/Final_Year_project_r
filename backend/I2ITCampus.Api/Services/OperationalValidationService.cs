using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using I2ITCampus.Api.Data;
using I2ITCampus.Api.Entities;
using I2ITCampus.Api.Security;
using Microsoft.EntityFrameworkCore;

namespace I2ITCampus.Api.Services;

public class OperationalValidationService
{
    private readonly CampusDbContext _db;
    private static readonly Regex MacRegex = new(@"^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$", RegexOptions.Compiled);

    public static readonly HashSet<string> ValidLabStatuses = new(["Active", "Under maintenance", "Inactive"], StringComparer.Ordinal);
    public static readonly HashSet<string> ValidPcStatuses = new(["Available", "In use", "Needs check", "Under maintenance", "Offline", "Decommissioned"], StringComparer.Ordinal);
    public static readonly HashSet<string> ValidInfraStatuses = new(["Operational", "Offline", "Needs check", "Under maintenance", "Decommissioned"], StringComparer.Ordinal);
    public static readonly HashSet<string> ValidRackStatuses = new(["Active", "Under maintenance", "Inactive"], StringComparer.Ordinal);
    public static readonly HashSet<string> ValidNetworkStatuses = new(["Active", "Inactive"], StringComparer.Ordinal);
    public static readonly HashSet<string> ValidConnectionStatuses = new(["Active", "Configured", "Maintenance", "Disabled"], StringComparer.Ordinal);
    public static readonly HashSet<string> ValidAllocationStatuses = new(["Draft", "Published", "Completed", "Cancelled"], StringComparer.Ordinal);
    public static readonly HashSet<string> StudentVisibleAllocationStatuses = new(["Published", "Completed", "Cancelled"], StringComparer.Ordinal);

    public const string DefaultAcademicConfigJson = """
    {
      "sessions": [
        { "id": "ACAD-2026-27", "label": "2026–2027", "startDate": "2026-01-01", "endDate": "2027-06-30", "status": "Active" },
        { "id": "ACAD-2025-26", "label": "2025–2026", "startDate": "2025-07-01", "endDate": "2026-05-31", "status": "Inactive" }
      ],
      "semesters": [
        { "id": "SEM-II", "name": "Semester II", "academicSessionId": "ACAD-2026-27", "yearLevel": "First Year", "startDate": "2026-01-01", "endDate": "2027-06-30", "status": "Active" },
        { "id": "SEM-IV", "name": "Semester IV", "academicSessionId": "ACAD-2026-27", "yearLevel": "Second Year", "startDate": "2026-01-01", "endDate": "2027-06-30", "status": "Active" },
        { "id": "SEM-VI", "name": "Semester VI", "academicSessionId": "ACAD-2026-27", "yearLevel": "Third Year", "startDate": "2026-01-01", "endDate": "2027-06-30", "status": "Active" },
        { "id": "SEM-VIII", "name": "Semester VIII", "academicSessionId": "ACAD-2026-27", "yearLevel": "Fourth Year", "startDate": "2026-01-01", "endDate": "2027-06-30", "status": "Active" }
      ],
      "departments": [
        { "id": "DEPT-COMP", "code": "COMP", "name": "Computer Engineering", "programme": "B.E. Computer Engineering", "status": "Active" },
        { "id": "DEPT-IT", "code": "IT", "name": "Information Technology", "programme": "B.E. Information Technology", "status": "Active" },
        { "id": "DEPT-ETC", "code": "E&TC", "name": "Electronics & Telecommunication", "programme": "B.E. E&TC Engineering", "status": "Active" },
        { "id": "DEPT-RC", "code": "PPCRC", "name": "Research Centre", "programme": "R&D and Project Innovation", "status": "Active" }
      ],
      "divisions": [
        { "id": "DIV-A", "name": "A", "status": "Active" },
        { "id": "DIV-B", "name": "B", "status": "Active" }
      ],
      "batches": [
        { "id": "BAT-1", "name": "Batch 1", "status": "Active" },
        { "id": "BAT-2", "name": "Batch 2", "status": "Active" },
        { "id": "BAT-3", "name": "Batch 3", "status": "Active" },
        { "id": "BAT-A1", "name": "A1", "status": "Active" },
        { "id": "BAT-A2", "name": "A2", "status": "Active" }
      ],
      "subjects": [
        { "id": "SUB-CS101", "code": "CSL101", "name": "Programming Fundamentals", "departmentId": "DEPT-COMP", "year": "First Year", "semesterId": "SEM-II", "requiresComputers": true, "assignedFacultyIds": ["USR-FAC-01"], "status": "Active" },
        { "id": "SUB-CS102", "code": "CSL102", "name": "C Programming", "departmentId": "DEPT-COMP", "year": "First Year", "semesterId": "SEM-II", "requiresComputers": true, "assignedFacultyIds": ["USR-FAC-01"], "status": "Active" },
        { "id": "SUB-CS201", "code": "CSL201", "name": "Data Structures", "departmentId": "DEPT-COMP", "year": "Second Year", "semesterId": "SEM-IV", "requiresComputers": true, "assignedFacultyIds": ["USR-FAC-01"], "status": "Active" },
        { "id": "SUB-CS301", "code": "CSL301", "name": "Operating Systems", "departmentId": "DEPT-COMP", "year": "Third Year", "semesterId": "SEM-VI", "requiresComputers": true, "assignedFacultyIds": ["USR-FAC-01"], "status": "Active" },
        { "id": "SUB-CS401", "code": "CSL401", "name": "Project", "departmentId": "DEPT-COMP", "year": "Fourth Year", "semesterId": "SEM-VIII", "requiresComputers": true, "assignedFacultyIds": ["USR-FAC-01"], "status": "Active" },
        { "id": "SUB-IT401", "code": "ITL401", "name": "Cloud Computing Project", "departmentId": "DEPT-IT", "year": "Fourth Year", "semesterId": "SEM-VIII", "requiresComputers": true, "assignedFacultyIds": [], "status": "Active" },
        { "id": "SUB-ET201", "code": "ETL201", "name": "Digital Electronics", "departmentId": "DEPT-ETC", "year": "Second Year", "semesterId": "SEM-IV", "requiresComputers": true, "assignedFacultyIds": ["USR-FAC-02"], "status": "Active" },
        { "id": "SUB-ET301", "code": "ETL301", "name": "Embedded Systems", "departmentId": "DEPT-ETC", "year": "Third Year", "semesterId": "SEM-VI", "requiresComputers": true, "assignedFacultyIds": ["USR-FAC-02"], "status": "Active" },
        { "id": "SUB-RC401", "code": "RCL401", "name": "Robotics Project", "departmentId": "DEPT-RC", "year": "Fourth Year", "semesterId": "SEM-VIII", "requiresComputers": false, "assignedFacultyIds": [], "status": "Active" }
      ],
      "workingDays": [1, 2, 3, 4, 5, 6],
      "workingHours": { "start": "08:00", "end": "19:00" },
      "holidays": [
        { "id": "HOL-IND", "date": "2026-08-15", "name": "Independence Day", "status": "Active" },
        { "id": "HOL-REP", "date": "2027-01-26", "name": "Republic Day", "status": "Active" }
      ],
      "timeSlots": [
        { "id": "SLT-1", "label": "Slot 1 (08:00–10:00)", "start": "08:00", "end": "10:00", "status": "Active" },
        { "id": "SLT-2", "label": "Slot 2 (10:15–12:15)", "start": "10:15", "end": "12:15", "status": "Active" },
        { "id": "SLT-3", "label": "Slot 3 (13:00–15:00)", "start": "13:00", "end": "15:00", "status": "Active" },
        { "id": "SLT-4", "label": "Slot 4 (15:15–17:15)", "start": "15:15", "end": "17:15", "status": "Active" },
        { "id": "SLT-5", "label": "Slot 5 (17:15–19:00)", "start": "17:15", "end": "19:00", "status": "Active" }
      ]
    }
    """;

    public OperationalValidationService(CampusDbContext db)
    {
        _db = db;
    }

    /* ---------- Network / IPv4 / MAC Validation ---------- */

    public static bool TryParseIpv4(string? raw, out uint address)
    {
        address = 0;
        var s = (raw ?? string.Empty).Trim();
        var parts = s.Split('.');
        if (parts.Length != 4) return false;
        uint acc = 0;
        foreach (var part in parts)
        {
            if (part.Length == 0 || (part.Length > 1 && part[0] == '0')) return false;
            if (!byte.TryParse(part, NumberStyles.None, CultureInfo.InvariantCulture, out var octet)) return false;
            acc = (acc << 8) | octet;
        }
        address = acc;
        return true;
    }

    public static bool TryParseCidr(string? raw, out uint networkAddress, out uint broadcastAddress, out int prefixLength)
    {
        networkAddress = 0;
        broadcastAddress = 0;
        prefixLength = 0;
        var s = (raw ?? string.Empty).Trim();
        var slashIdx = s.IndexOf('/');
        if (slashIdx <= 0) return false;
        var ipPart = s[..slashIdx];
        var prefixPart = s[(slashIdx + 1)..];
        if (!TryParseIpv4(ipPart, out var baseIp)) return false;
        if (!int.TryParse(prefixPart, NumberStyles.None, CultureInfo.InvariantCulture, out prefixLength)) return false;
        if (prefixLength < 8 || prefixLength > 32) return false;

        uint mask = prefixLength == 0 ? 0 : uint.MaxValue << (32 - prefixLength);
        networkAddress = baseIp & mask;
        broadcastAddress = networkAddress | ~mask;
        return true;
    }

    public static string? ValidateMac(string? mac)
    {
        var clean = (mac ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(clean)) return null;
        return MacRegex.IsMatch(clean) ? null : "Invalid MAC address format (expected XX:XX:XX:XX:XX:XX or XX-XX-XX-XX-XX-XX).";
    }

    public static string? ValidateGateway(string? gateway, string? subnet)
    {
        var gw = (gateway ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(gw)) return null;
        if (!TryParseIpv4(gw, out var gwAddr))
        {
            return "Invalid gateway IPv4 address.";
        }
        if (!string.IsNullOrWhiteSpace(subnet))
        {
            if (!TryParseCidr(subnet, out var netAddr, out var bcastAddr, out var prefix))
            {
                return "Invalid CIDR subnet format (e.g. 10.10.21.0/24).";
            }
            if (gwAddr < netAddr || gwAddr > bcastAddr)
            {
                return $"Gateway {gw} does not belong to configured subnet {subnet}.";
            }
            if (prefix <= 30 && (gwAddr == netAddr || gwAddr == bcastAddr))
            {
                return $"Gateway {gw} cannot be the subnet network or broadcast address.";
            }
        }
        return null;
    }

    public async Task<string?> ValidateIpAssignmentAsync(
        string? rawIp,
        string? subnet,
        string? gateway,
        string? networkId = null,
        string? excludePcId = null,
        string? excludeInfraId = null,
        bool allowGatewayIp = false)
    {
        var ip = (rawIp ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(ip) || string.Equals(ip, "Unassigned", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        if (!TryParseIpv4(ip, out var ipInt))
        {
            return $"Invalid IPv4 address \"{ip}\". Each octet must be between 0 and 255.";
        }

        if (!string.IsNullOrWhiteSpace(subnet))
        {
            if (!TryParseCidr(subnet, out var netAddr, out var bcastAddr, out var prefix))
            {
                return $"Configured subnet \"{subnet}\" is not valid CIDR notation.";
            }
            if (ipInt < netAddr || ipInt > bcastAddr)
            {
                return $"IP address {ip} is outside configured subnet {subnet}.";
            }
            if (prefix <= 30 && (ipInt == netAddr || ipInt == bcastAddr))
            {
                return $"IP address {ip} is a reserved network or broadcast address for {subnet}.";
            }
        }

        if (!allowGatewayIp && !string.IsNullOrWhiteSpace(gateway) && string.Equals(ip, gateway.Trim(), StringComparison.Ordinal))
        {
            return $"IP address {ip} is reserved as the subnet gateway.";
        }

        // Duplicate IP check across active workstations
        var conflictingPc = await _db.Workstations
            .AsNoTracking()
            .Where(w => w.Status != "Decommissioned" && w.Ip == ip && (excludePcId == null || w.Id != excludePcId))
            .Select(w => new { w.Id, w.Hostname, w.LabId })
            .FirstOrDefaultAsync();
        if (conflictingPc != null)
        {
            return $"Duplicate IP conflict: {ip} is already assigned to workstation {conflictingPc.Hostname} ({conflictingPc.LabId}).";
        }

        // Duplicate IP check across active servers & network devices within same network (or when network unspecified)
        var conflictingSrv = await _db.Servers
            .AsNoTracking()
            .Where(s => s.Status != "Decommissioned" && s.Ip == ip && (excludeInfraId == null || s.Id != excludeInfraId))
            .FirstOrDefaultAsync();
        if (conflictingSrv != null && (string.IsNullOrWhiteSpace(networkId) || string.IsNullOrWhiteSpace(conflictingSrv.NetworkId) || conflictingSrv.NetworkId == networkId))
        {
            return $"Duplicate IP conflict: {ip} is already assigned to server {conflictingSrv.Name} ({conflictingSrv.Id}).";
        }

        var conflictingDev = await _db.NetworkDevices
            .AsNoTracking()
            .Where(d => d.Status != "Decommissioned" && d.Ip == ip && (excludeInfraId == null || d.Id != excludeInfraId))
            .FirstOrDefaultAsync();
        if (conflictingDev != null && (string.IsNullOrWhiteSpace(networkId) || string.IsNullOrWhiteSpace(conflictingDev.NetworkId) || conflictingDev.NetworkId == networkId))
        {
            return $"Duplicate IP conflict: {ip} is already assigned to network device {conflictingDev.Name} ({conflictingDev.Id}).";
        }

        return null;
    }

    /* ---------- Workstation Validation (Seat Identity vs Physical Capacity) ---------- */

    public async Task<string?> ValidateWorkstationAsync(
        LaboratoryEntity lab,
        WorkstationEntity candidate,
        bool isNewOrReactivatingActive,
        string? excludePcId = null,
        IEnumerable<WorkstationEntity>? pendingBatchPcs = null)
    {
        var hostname = (candidate.Hostname ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(hostname)) return "Computer hostname is required.";
        if (candidate.Seat < 1) return "Seat number must be a positive whole number.";
        if (!ValidPcStatuses.Contains(candidate.Status)) return $"Invalid computer status \"{candidate.Status}\".";

        var batchList = pendingBatchPcs?.ToList() ?? [];

        var dupHostname = await _db.Workstations
            .AsNoTracking()
            .Where(w => w.Id != excludePcId && w.Hostname.ToLower() == hostname.ToLower())
            .FirstOrDefaultAsync();
        if (dupHostname != null || batchList.Any(b => string.Equals(b.Hostname, hostname, StringComparison.OrdinalIgnoreCase)))
        {
            return $"Duplicate hostname: \"{hostname}\" is already assigned to another workstation.";
        }

        var macErr = ValidateMac(candidate.Mac);
        if (macErr != null) return macErr;

        if (candidate.Status != "Decommissioned")
        {
            var dupSeat = await _db.Workstations
                .AsNoTracking()
                .FirstOrDefaultAsync(w => w.LabId == lab.Id && w.Id != excludePcId && w.Status != "Decommissioned" && w.Seat == candidate.Seat);
            if (dupSeat != null || batchList.Any(b => b.Status != "Decommissioned" && b.Seat == candidate.Seat))
            {
                return $"Seat {candidate.Seat} in {lab.Name} is already assigned to another active computer.";
            }

            if (isNewOrReactivatingActive && lab.Capacity > 0)
            {
                var currentActiveCount = await _db.Workstations
                    .CountAsync(w => w.LabId == lab.Id && w.Id != excludePcId && w.Status != "Decommissioned");
                var batchActiveCount = batchList.Count(b => b.Status != "Decommissioned");
                if (currentActiveCount + batchActiveCount + 1 > lab.Capacity)
                {
                    return $"Laboratory seating capacity ({lab.Capacity}) reached for {lab.Name} (currently {currentActiveCount + batchActiveCount} active computers). Increase capacity or decommission an existing computer first.";
                }
            }
        }

        if (batchList.Any(b => !string.IsNullOrWhiteSpace(candidate.Ip) && string.Equals(b.Ip, candidate.Ip, StringComparison.Ordinal)))
        {
            return $"Duplicate IP conflict in batch import: {candidate.Ip} appears multiple times.";
        }

        return await ValidateIpAssignmentAsync(candidate.Ip, lab.Subnet, lab.Gateway, excludePcId: excludePcId);
    }

    /* ---------- Rack Validation ---------- */

    public async Task<string?> ValidateRackPlacementAsync(
        string? rackId,
        int? startUnit,
        int height,
        string? excludeEntityId = null,
        IEnumerable<(string RackId, int StartUnit, int Height, string Name)>? batchPlacements = null)
    {
        if (string.IsNullOrWhiteSpace(rackId)) return null;
        var rack = await _db.ServerRacks.AsNoTracking().FirstOrDefaultAsync(r => r.Id == rackId.Trim());
        if (rack == null) return $"Rack \"{rackId}\" does not exist.";
        if (rack.Status == "Inactive") return $"Rack \"{rack.Name}\" is Inactive and cannot mount equipment.";

        if (!startUnit.HasValue || startUnit.Value < 1) return "Starting rack unit (U) must be a positive whole number.";
        if (height < 1 || height > 20) return "Device height (U) must be between 1 and 20.";
        var end = startUnit.Value + height - 1;
        if (end > rack.TotalUnits)
        {
            return $"Rack capacity exceeded: U{startUnit.Value}–U{end} exceeds {rack.Name}'s {rack.TotalUnits}U capacity.";
        }

        var serversInRack = await _db.Servers.AsNoTracking()
            .Where(s => s.RackId == rack.Id && s.Status != "Decommissioned" && s.RackStartUnit != null && s.Id != excludeEntityId)
            .Select(s => new { s.Name, Start = s.RackStartUnit!.Value, Height = s.RackHeight < 1 ? 1 : s.RackHeight })
            .ToListAsync();

        foreach (var s in serversInRack)
        {
            var sEnd = s.Start + s.Height - 1;
            if (startUnit.Value <= sEnd && end >= s.Start)
            {
                return $"Rack unit conflict in {rack.Name}: U{startUnit.Value}–U{end} overlaps server {s.Name} (U{s.Start}–U{sEnd}).";
            }
        }

        var devsInRack = await _db.NetworkDevices.AsNoTracking()
            .Where(d => d.RackId == rack.Id && d.Status != "Decommissioned" && d.RackStartUnit != null && d.Id != excludeEntityId)
            .Select(d => new { d.Name, Start = d.RackStartUnit!.Value, Height = d.RackHeight < 1 ? 1 : d.RackHeight })
            .ToListAsync();

        foreach (var d in devsInRack)
        {
            var dEnd = d.Start + d.Height - 1;
            if (startUnit.Value <= dEnd && end >= d.Start)
            {
                return $"Rack unit conflict in {rack.Name}: U{startUnit.Value}–U{end} overlaps network device {d.Name} (U{d.Start}–U{dEnd}).";
            }
        }

        if (batchPlacements != null)
        {
            foreach (var bp in batchPlacements.Where(x => x.RackId == rack.Id))
            {
                var bEnd = bp.StartUnit + bp.Height - 1;
                if (startUnit.Value <= bEnd && end >= bp.StartUnit)
                {
                    return $"Batch rack unit conflict in {rack.Name}: U{startUnit.Value}–U{end} overlaps {bp.Name} (U{bp.StartUnit}–U{bEnd}).";
                }
            }
        }

        return null;
    }

    /* ---------- Academic Configuration & Reference Guards ---------- */

    public async Task<JsonDocument> GetAcademicConfigAsync()
    {
        var setting = await _db.OperationalSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == "academic-config");
        var json = setting?.JsonValue;
        if (string.IsNullOrWhiteSpace(json)) json = DefaultAcademicConfigJson;
        try
        {
            return JsonDocument.Parse(json);
        }
        catch
        {
            return JsonDocument.Parse(DefaultAcademicConfigJson);
        }
    }

    public async Task<string?> ValidateAcademicConfigChangesAsync(JsonElement nextConfig)
    {
        using var prevDoc = await GetAcademicConfigAsync();
        var prev = prevDoc.RootElement;

        var removedDepts = RemovedSet(ExtractIds(prev, "departments"), ExtractIds(nextConfig, "departments"));
        var removedSessions = RemovedSet(ExtractIds(prev, "sessions"), ExtractIds(nextConfig, "sessions"));
        var removedSemesters = RemovedSet(ExtractIds(prev, "semesters"), ExtractIds(nextConfig, "semesters"));
        var removedDivs = RemovedSet(ExtractNames(prev, "divisions"), ExtractNames(nextConfig, "divisions"));
        var removedBatches = RemovedSet(ExtractNames(prev, "batches"), ExtractNames(nextConfig, "batches"));
        var removedSubjects = RemovedSet(ExtractIds(prev, "subjects"), ExtractIds(nextConfig, "subjects"));

        var usedDepts = await _db.Users.AsNoTracking()
            .Where(u => !string.IsNullOrEmpty(u.DepartmentId))
            .Select(u => u.DepartmentId)
            .Distinct()
            .ToListAsync();
        foreach (var d in usedDepts)
        {
            if (removedDepts.Contains(d))
            {
                return $"Cannot delete department \"{d}\" because existing user accounts reference it. Set its status to Inactive instead.";
            }
        }

        var allocRefs = await _db.TimetableAllocations.AsNoTracking()
            .Where(a => a.Status != "Cancelled")
            .Select(a => new { a.DepartmentId, a.AcademicSessionId, a.SemesterId, a.Division, a.Batch, a.SubjectId })
            .ToListAsync();

        foreach (var a in allocRefs)
        {
            if (!string.IsNullOrEmpty(a.DepartmentId) && removedDepts.Contains(a.DepartmentId))
                return $"Cannot remove department \"{a.DepartmentId}\" referenced by active/historical timetable allocations.";
            if (!string.IsNullOrEmpty(a.AcademicSessionId) && removedSessions.Contains(a.AcademicSessionId))
                return $"Cannot remove academic session \"{a.AcademicSessionId}\" referenced by timetable allocations.";
            if (!string.IsNullOrEmpty(a.SemesterId) && removedSemesters.Contains(a.SemesterId))
                return $"Cannot remove semester \"{a.SemesterId}\" referenced by timetable allocations.";
            if (!string.IsNullOrEmpty(a.Division) && removedDivs.Contains(a.Division))
                return $"Cannot remove division \"{a.Division}\" referenced by timetable allocations.";
            if (!string.IsNullOrEmpty(a.Batch) && !string.Equals(a.Batch, "All batches", StringComparison.OrdinalIgnoreCase) && removedBatches.Contains(a.Batch))
                return $"Cannot remove batch \"{a.Batch}\" referenced by timetable allocations.";
            if (!string.IsNullOrEmpty(a.SubjectId) && removedSubjects.Contains(a.SubjectId))
                return $"Cannot remove subject \"{a.SubjectId}\" referenced by timetable allocations.";
        }

        var stuRefs = await _db.StudentProfiles.AsNoTracking()
            .Select(s => new { s.AcademicSessionId, s.SemesterId, s.Division, s.Batch })
            .ToListAsync();
        foreach (var s in stuRefs)
        {
            if (!string.IsNullOrEmpty(s.AcademicSessionId) && removedSessions.Contains(s.AcademicSessionId))
                return $"Cannot remove academic session \"{s.AcademicSessionId}\" referenced by registered students.";
            if (!string.IsNullOrEmpty(s.SemesterId) && removedSemesters.Contains(s.SemesterId))
                return $"Cannot remove semester \"{s.SemesterId}\" referenced by registered students.";
            if (!string.IsNullOrEmpty(s.Division) && removedDivs.Contains(s.Division))
                return $"Cannot remove division \"{s.Division}\" referenced by registered students.";
            if (!string.IsNullOrEmpty(s.Batch) && removedBatches.Contains(s.Batch))
                return $"Cannot remove batch \"{s.Batch}\" referenced by registered students.";
        }

        return null;
    }

    private static HashSet<string> RemovedSet(HashSet<string> prevSet, HashSet<string> nextSet)
    {
        return prevSet.Where(x => !nextSet.Contains(x)).ToHashSet(StringComparer.OrdinalIgnoreCase);
    }

    private static HashSet<string> ExtractIds(JsonElement root, string prop)
    {
        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (root.TryGetProperty(prop, out var arr) && arr.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in arr.EnumerateArray())
            {
                if (item.TryGetProperty("id", out var idProp) && idProp.ValueKind == JsonValueKind.String)
                {
                    var v = idProp.GetString()?.Trim();
                    if (!string.IsNullOrEmpty(v)) set.Add(v);
                }
            }
        }
        return set;
    }

    private static HashSet<string> ExtractNames(JsonElement root, string prop)
    {
        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (root.TryGetProperty(prop, out var arr) && arr.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in arr.EnumerateArray())
            {
                if (item.TryGetProperty("name", out var nameProp) && nameProp.ValueKind == JsonValueKind.String)
                {
                    var v = nameProp.GetString()?.Trim();
                    if (!string.IsNullOrEmpty(v)) set.Add(v);
                }
            }
        }
        return set;
    }

    /* ---------- Server-Side Timetable Conflict Engine ---------- */

    public static bool TryParseTimeMinutes(string? timeStr, out int minutes)
    {
        minutes = 0;
        var clean = (timeStr ?? string.Empty).Trim();
        var parts = clean.Split(':');
        if (parts.Length != 2) return false;
        if (!int.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out var hh)) return false;
        if (!int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var mm)) return false;
        if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return false;
        minutes = hh * 60 + mm;
        return true;
    }

    public async Task<(string? Error, int StatusCode)> ValidateAllocationAsync(
        TimetableAllocationEntity candidate,
        ApplicationUser actor,
        IEnumerable<TimetableAllocationEntity>? batchSiblings = null,
        IEnumerable<string>? excludeIds = null)
    {
        if (string.IsNullOrWhiteSpace(candidate.LabId)) return ("Laboratory is required.", 400);
        if (string.IsNullOrWhiteSpace(candidate.Subject)) return ("Subject is required.", 400);
        if (!ValidAllocationStatuses.Contains(candidate.Status)) return ($"Invalid allocation status \"{candidate.Status}\".", 400);

        if (!DateOnly.TryParseExact(candidate.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsedDate))
        {
            return ("Session date must use YYYY-MM-DD format.", 400);
        }
        if (!TryParseTimeMinutes(candidate.Start, out var startMin) || !TryParseTimeMinutes(candidate.End, out var endMin))
        {
            return ("Start and end times must use HH:mm format.", 400);
        }
        if (startMin >= endMin)
        {
            return ("Start time must be strictly before end time.", 400);
        }

        if (candidate.Status != "Cancelled" && actor.RoleType != CampusRoles.Admin)
        {
            var localToday = DateOnly.FromDateTime(DateTime.Now);
            if (parsedDate < localToday)
            {
                return ("Cannot schedule or publish practical allocations on a past date.", 400);
            }
        }

        var lab = await _db.Laboratories.AsNoTracking().Include(l => l.Workstations).FirstOrDefaultAsync(l => l.Id == candidate.LabId);
        if (lab == null) return ($"Laboratory \"{candidate.LabId}\" not found.", 404);
        if (candidate.Status == "Published" && !string.Equals(lab.Status, "Active", StringComparison.Ordinal))
        {
            return ($"Laboratory \"{lab.Name}\" is currently \"{lab.Status}\" and cannot accept published sessions.", 409);
        }
        if (candidate.ExpectedStudents < 1)
        {
            return ("Expected student count must be at least 1.", 400);
        }
        if (lab.Capacity > 0 && candidate.ExpectedStudents > lab.Capacity)
        {
            return ($"Expected student count ({candidate.ExpectedStudents}) exceeds {lab.Name} physical capacity ({lab.Capacity} seats).", 409);
        }

        // Academic master references validation
        using var cfgDoc = await GetAcademicConfigAsync();
        var root = cfgDoc.RootElement;
        if (candidate.Status != "Cancelled")
        {
            if (root.TryGetProperty("holidays", out var hols) && hols.ValueKind == JsonValueKind.Array)
            {
                foreach (var h in hols.EnumerateArray())
                {
                    var hDate = h.TryGetProperty("date", out var hd) ? hd.GetString() : "";
                    var hStatus = h.TryGetProperty("status", out var hs) ? hs.GetString() : "Active";
                    var hName = h.TryGetProperty("name", out var hn) ? hn.GetString() : "Holiday";
                    if (hDate == candidate.Date && hStatus != "Inactive")
                    {
                        return ($"{candidate.Date} is marked as institutional holiday \"{hName}\".", 409);
                    }
                }
            }
            if (root.TryGetProperty("workingDays", out var wdays) && wdays.ValueKind == JsonValueKind.Array && wdays.GetArrayLength() > 0)
            {
                var dayNum = (int)parsedDate.DayOfWeek;
                var allowedDays = wdays.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.Number).Select(x => x.GetInt32()).ToHashSet();
                if (allowedDays.Count > 0 && !allowedDays.Contains(dayNum))
                {
                    return ($"{parsedDate.DayOfWeek} ({candidate.Date}) is configured as a non-working day.", 409);
                }
            }
        }

        if (!string.IsNullOrWhiteSpace(candidate.DepartmentId))
        {
            var depts = ExtractIds(root, "departments");
            if (depts.Count > 0 && !depts.Contains(candidate.DepartmentId))
            {
                return ($"Invalid department reference \"{candidate.DepartmentId}\".", 400);
            }
        }
        if (!string.IsNullOrWhiteSpace(candidate.AcademicSessionId))
        {
            var sessions = ExtractIds(root, "sessions");
            if (sessions.Count > 0 && !sessions.Contains(candidate.AcademicSessionId))
            {
                return ($"Invalid academic session reference \"{candidate.AcademicSessionId}\".", 400);
            }
        }

        // Draft and Cancelled records do not create active reservations
        if (candidate.Status != "Published")
        {
            return (null, 200);
        }

        var excluded = new HashSet<string>(excludeIds ?? [], StringComparer.Ordinal);
        if (!string.IsNullOrWhiteSpace(candidate.Id)) excluded.Add(candidate.Id);

        var sameDayPublished = await _db.TimetableAllocations
            .AsNoTracking()
            .Where(a => a.Date == candidate.Date && a.Status == "Published")
            .ToListAsync();

        var combined = sameDayPublished
            .Where(a => !excluded.Contains(a.Id))
            .Concat((batchSiblings ?? []).Where(b => b.Date == candidate.Date && b.Status == "Published" && b.Id != candidate.Id));

        foreach (var existing in combined)
        {
            if (!TryParseTimeMinutes(existing.Start, out var exStart) || !TryParseTimeMinutes(existing.End, out var exEnd)) continue;
            // Overlap exists strictly when startA < endB && startB < endA (back-to-back allowed)
            if (!(startMin < exEnd && exStart < endMin)) continue;

            if (string.Equals(existing.LabId, candidate.LabId, StringComparison.OrdinalIgnoreCase))
            {
                return ($"Laboratory conflict: {lab.Name} is already booked on {candidate.Date} ({existing.Start}–{existing.End}) for {existing.Subject} [{existing.Id}].", 409);
            }

            var sameFacultyById = !string.IsNullOrWhiteSpace(candidate.FacultyUserId) &&
                string.Equals(existing.FacultyUserId, candidate.FacultyUserId, StringComparison.Ordinal);
            var sameFacultyByName = !string.IsNullOrWhiteSpace(candidate.Faculty) &&
                string.Equals(existing.Faculty.Trim(), candidate.Faculty.Trim(), StringComparison.OrdinalIgnoreCase);
            if (sameFacultyById || sameFacultyByName)
            {
                return ($"Faculty conflict: {candidate.Faculty} already has an overlapping session in {existing.LabId} ({existing.Start}–{existing.End}) [{existing.Id}].", 409);
            }

            var sameDept = (!string.IsNullOrWhiteSpace(candidate.DepartmentId) && !string.IsNullOrWhiteSpace(existing.DepartmentId))
                ? string.Equals(candidate.DepartmentId, existing.DepartmentId, StringComparison.OrdinalIgnoreCase)
                : string.Equals(candidate.Department.Trim(), existing.Department.Trim(), StringComparison.OrdinalIgnoreCase);

            var sameCohort = sameDept &&
                string.Equals(candidate.Year.Trim(), existing.Year.Trim(), StringComparison.OrdinalIgnoreCase) &&
                string.Equals(candidate.Division.Trim(), existing.Division.Trim(), StringComparison.OrdinalIgnoreCase);

            if (sameCohort)
            {
                var candAll = string.Equals(candidate.Batch.Trim(), "All batches", StringComparison.OrdinalIgnoreCase);
                var exAll = string.Equals(existing.Batch.Trim(), "All batches", StringComparison.OrdinalIgnoreCase);
                var sameBatch = candAll || exAll || string.Equals(candidate.Batch.Trim(), existing.Batch.Trim(), StringComparison.OrdinalIgnoreCase);
                if (sameBatch)
                {
                    return ($"Student batch conflict: {candidate.Year} Div {candidate.Division} ({candidate.Batch}) already has {existing.Subject} in {existing.LabId} ({existing.Start}–{existing.End}) [{existing.Id}].", 409);
                }
            }
        }

        return (null, 200);
    }

    /* ---------- Deduplicated Notification Emission ---------- */

    public async Task AddUniqueNotificationAsync(
        string targetUserId,
        string targetRole,
        string title,
        string message,
        string severity = "info",
        string? ticketId = null,
        string? allocationId = null)
    {
        var cleanTitle = title.Length > 155 ? title[..155] : title;
        var cleanMsg = message.Length > 495 ? message[..495] : message;

        var exists = await _db.AppNotifications.AnyAsync(n =>
            n.TargetUserId == targetUserId &&
            n.TargetRole == targetRole &&
            n.TicketId == ticketId &&
            n.AllocationId == allocationId &&
            n.Title == cleanTitle &&
            n.Message == cleanMsg);

        if (exists) return;

        _db.AppNotifications.Add(new AppNotification
        {
            Id = SecurityTokenHelper.NewId("NTF"),
            TargetUserId = targetUserId,
            TargetRole = targetRole,
            TicketId = ticketId,
            AllocationId = allocationId,
            Title = cleanTitle,
            Message = cleanMsg,
            Severity = severity,
            IsRead = false,
            CreatedAtUtc = DateTime.UtcNow,
        });
    }

    public async Task EmitTimetableNotificationsAsync(TimetableAllocationEntity alloc, string eventType, ApplicationUser actor)
    {
        if (alloc.Status == "Draft") return;

        var title = eventType switch
        {
            "cancelled" => $"Cancelled · {alloc.Subject}",
            "rescheduled" => $"Rescheduled · {alloc.Subject}",
            _ => $"Published · {alloc.Subject}",
        };
        var msg = $"{alloc.LabId} on {alloc.Date} ({alloc.Start}–{alloc.End}) · {alloc.Year} Div {alloc.Division} ({alloc.Batch})";
        var severity = eventType == "cancelled" ? "warning" : "info";

        // 1. Notify Faculty owner if created/modified by someone else (e.g. Admin)
        if (!string.IsNullOrWhiteSpace(alloc.FacultyUserId) && alloc.FacultyUserId != actor.Id)
        {
            await AddUniqueNotificationAsync(alloc.FacultyUserId, CampusRoles.Faculty, title, msg, severity, allocationId: alloc.Id);
        }

        // 2. Notify matching Active Students
        var matchingStudents = await _db.StudentProfiles
            .AsNoTracking()
            .Include(s => s.User)
            .Where(s => s.User != null && s.User.AccountStatus == AccountStatuses.Active)
            .ToListAsync();

        var isAllBatches = string.Equals(alloc.Batch.Trim(), "All batches", StringComparison.OrdinalIgnoreCase);
        foreach (var sp in matchingStudents)
        {
            var deptOk = (!string.IsNullOrEmpty(alloc.DepartmentId) && string.Equals(sp.DepartmentId, alloc.DepartmentId, StringComparison.OrdinalIgnoreCase)) ||
                string.Equals(sp.DepartmentName, alloc.Department, StringComparison.OrdinalIgnoreCase);
            var yearOk = string.Equals(sp.YearLevel, alloc.Year, StringComparison.OrdinalIgnoreCase);
            var divOk = string.Equals(sp.Division, alloc.Division, StringComparison.OrdinalIgnoreCase);
            var batchOk = isAllBatches || string.Equals(sp.Batch, alloc.Batch, StringComparison.OrdinalIgnoreCase);
            if (deptOk && yearOk && divOk && batchOk)
            {
                await AddUniqueNotificationAsync(sp.UserId, CampusRoles.Student, title, msg, severity, allocationId: alloc.Id);
            }
        }

        // 3. Notify Operations Staff assigned to this lab/department with schedules.view
        var staffUsers = await _db.Users
            .AsNoTracking()
            .Include(u => u.PermissionAssignments)
            .Include(u => u.ResourceAssignments)
            .Where(u => u.RoleType == CampusRoles.OperationsStaff && u.AccountStatus == AccountStatuses.Active)
            .ToListAsync();

        foreach (var st in staffUsers)
        {
            if (!st.PermissionAssignments.Any(p => p.PermissionCode == CampusPermissions.SchedulesView)) continue;
            var scoped = st.ResourceAssignments.Any(r =>
                (r.ResourceType == ResourceTypes.Laboratory && r.ResourceId == alloc.LabId) ||
                (r.ResourceType == ResourceTypes.Department && (r.ResourceId == alloc.DepartmentId || r.ResourceId == alloc.Department)));
            if (scoped && st.Id != actor.Id)
            {
                await AddUniqueNotificationAsync(st.Id, CampusRoles.OperationsStaff, title, msg, severity, allocationId: alloc.Id);
            }
        }
    }
}
