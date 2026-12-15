using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace I2ITCampus.Api.Entities;

public class LaboratoryEntity
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [Required, MaxLength(120)]
    public string Name { get; set; } = string.Empty;

    [Required, MaxLength(120)]
    public string Department { get; set; } = string.Empty;

    [MaxLength(80)]
    public string Building { get; set; } = string.Empty;

    [MaxLength(40)]
    public string Floor { get; set; } = string.Empty;

    public int Capacity { get; set; } = 30;

    [MaxLength(32)]
    public string Subnet { get; set; } = string.Empty;

    [MaxLength(32)]
    public string Gateway { get; set; } = string.Empty;

    [MaxLength(60)]
    public string? RoomRef { get; set; }

    [MaxLength(40)]
    public string? MapPlaceId { get; set; }

    [MaxLength(400)]
    public string Description { get; set; } = string.Empty;

    [MaxLength(32)]
    public string Status { get; set; } = "Active";

    public ICollection<WorkstationEntity> Workstations { get; set; } = new List<WorkstationEntity>();
}

public class WorkstationEntity
{
    [Key, MaxLength(50)]
    public string Id { get; set; } = string.Empty;

    [MaxLength(40)]
    public string LabId { get; set; } = string.Empty;
    [JsonIgnore]
    public LaboratoryEntity? Laboratory { get; set; }

    [Required, MaxLength(64)]
    public string Hostname { get; set; } = string.Empty;

    public int Seat { get; set; }

    [MaxLength(32)]
    public string Ip { get; set; } = string.Empty;

    [MaxLength(32)]
    public string Mac { get; set; } = string.Empty;

    [MaxLength(80)]
    public string Processor { get; set; } = string.Empty;

    [MaxLength(40)]
    public string Ram { get; set; } = string.Empty;

    [MaxLength(40)]
    public string Storage { get; set; } = string.Empty;

    [MaxLength(60)]
    public string Os { get; set; } = string.Empty;

    [Required, MaxLength(32)]
    public string Status { get; set; } = "Available";

    [MaxLength(20)]
    public string LastMaintenanceDate { get; set; } = string.Empty;

    [MaxLength(300)]
    public string Remarks { get; set; } = string.Empty;
}

public class InfraNetworkEntity
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [Required, MaxLength(100)]
    public string Name { get; set; } = string.Empty;

    [Required, MaxLength(32)]
    public string Subnet { get; set; } = string.Empty;

    [MaxLength(32)]
    public string Gateway { get; set; } = string.Empty;

    [MaxLength(24)]
    public string VlanId { get; set; } = string.Empty;

    [MaxLength(300)]
    public string Description { get; set; } = string.Empty;

    [MaxLength(24)]
    public string Status { get; set; } = "Active";
}

public class ServerRackEntity
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [Required, MaxLength(100)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(100)]
    public string Location { get; set; } = string.Empty;

    public int TotalUnits { get; set; } = 42;

    [MaxLength(300)]
    public string Description { get; set; } = string.Empty;

    [MaxLength(24)]
    public string Status { get; set; } = "Active";
}

public class ServerEntity
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [Required, MaxLength(100)]
    public string Name { get; set; } = string.Empty;

    [Required, MaxLength(80)]
    public string Hostname { get; set; } = string.Empty;

    [MaxLength(32)]
    public string Ip { get; set; } = string.Empty;

    [MaxLength(32)]
    public string Mac { get; set; } = string.Empty;

    [MaxLength(60)]
    public string Type { get; set; } = string.Empty;

    [MaxLength(60)]
    public string Manufacturer { get; set; } = string.Empty;

    [MaxLength(60)]
    public string Model { get; set; } = string.Empty;

    [MaxLength(80)]
    public string Processor { get; set; } = string.Empty;

    [MaxLength(40)]
    public string Ram { get; set; } = string.Empty;

    [MaxLength(60)]
    public string Storage { get; set; } = string.Empty;

    [MaxLength(60)]
    public string Os { get; set; } = string.Empty;

    [MaxLength(160)]
    public string Purpose { get; set; } = string.Empty;

    [MaxLength(40)]
    public string RackId { get; set; } = string.Empty;

    public int? RackStartUnit { get; set; }
    public int RackHeight { get; set; } = 1;

    [MaxLength(40)]
    public string NetworkId { get; set; } = string.Empty;

    [MaxLength(32)]
    public string Status { get; set; } = "Operational";

    [MaxLength(20)]
    public string InstallationDate { get; set; } = string.Empty;

    [MaxLength(20)]
    public string LastMaintenanceDate { get; set; } = string.Empty;

    [MaxLength(300)]
    public string Remarks { get; set; } = string.Empty;
}

public class NetworkDeviceEntity
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [Required, MaxLength(100)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(60)]
    public string Type { get; set; } = string.Empty;

    [MaxLength(60)]
    public string Manufacturer { get; set; } = string.Empty;

    [MaxLength(60)]
    public string Model { get; set; } = string.Empty;

    [MaxLength(32)]
    public string Ip { get; set; } = string.Empty;

    [MaxLength(32)]
    public string Mac { get; set; } = string.Empty;

    public int TotalPorts { get; set; }

    [MaxLength(40)]
    public string RackId { get; set; } = string.Empty;

    public int? RackStartUnit { get; set; }
    public int RackHeight { get; set; } = 1;

    [MaxLength(40)]
    public string NetworkId { get; set; } = string.Empty;

    [MaxLength(60)]
    public string VlanRef { get; set; } = string.Empty;

    [MaxLength(32)]
    public string Status { get; set; } = "Operational";

    [MaxLength(20)]
    public string InstallationDate { get; set; } = string.Empty;

    [MaxLength(20)]
    public string LastMaintenanceDate { get; set; } = string.Empty;

    [MaxLength(300)]
    public string Remarks { get; set; } = string.Empty;
}

public class LabConnectionEntity
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [MaxLength(40)]
    public string LabId { get; set; } = string.Empty;

    [Required, MaxLength(40)]
    public string SwitchId { get; set; } = string.Empty;

    [MaxLength(40)]
    public string NetworkId { get; set; } = string.Empty;

    [MaxLength(40)]
    public string VlanRef { get; set; } = string.Empty;

    [MaxLength(40)]
    [JsonPropertyName("switchPort")]
    public string Port { get; set; } = string.Empty;

    [MaxLength(40)]
    public string ConnectionType { get; set; } = "Uplink";

    [MaxLength(32)]
    public string Status { get; set; } = "Active";

    [MaxLength(300)]
    public string Remarks { get; set; } = string.Empty;
}

public class InfraConnectionEntity
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [Required, MaxLength(40)]
    public string SourceId { get; set; } = string.Empty;

    [Required, MaxLength(20)]
    public string SourceKind { get; set; } = "device";

    [Required, MaxLength(40)]
    public string TargetId { get; set; } = string.Empty;

    [Required, MaxLength(20)]
    public string TargetKind { get; set; } = "device";

    [MaxLength(40)]
    public string SourcePort { get; set; } = string.Empty;

    [MaxLength(40)]
    public string TargetPort { get; set; } = string.Empty;

    [MaxLength(40)]
    [JsonPropertyName("connectionType")]
    public string LinkType { get; set; } = "Fiber";

    [MaxLength(32)]
    public string Bandwidth { get; set; } = string.Empty;

    [MaxLength(32)]
    public string Status { get; set; } = "Active";

    [MaxLength(300)]
    public string Remarks { get; set; } = string.Empty;
}

public class MaintenanceTicketEntity
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [Required, MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    [Required, MaxLength(2000)]
    public string Description { get; set; } = string.Empty;

    [Required, MaxLength(80)]
    public string Category { get; set; } = string.Empty;

    [Required, MaxLength(450)]
    public string ReportedByUserId { get; set; } = string.Empty;

    [MaxLength(120)]
    public string ReportedByName { get; set; } = string.Empty;

    [MaxLength(32)]
    public string ReporterRole { get; set; } = string.Empty;

    [MaxLength(120)]
    public string Department { get; set; } = string.Empty;

    [MaxLength(40)]
    public string LabId { get; set; } = string.Empty;

    [MaxLength(50)]
    public string ComputerId { get; set; } = string.Empty;

    public int? ComputerSeat { get; set; }

    [MaxLength(40)]
    public string ServerId { get; set; } = string.Empty;

    [MaxLength(40)]
    public string NetworkDeviceId { get; set; } = string.Empty;

    [MaxLength(40)]
    public string RackId { get; set; } = string.Empty;

    [MaxLength(120)]
    public string RoomRef { get; set; } = string.Empty;

    [MaxLength(40)]
    public string AllocationId { get; set; } = string.Empty;

    [MaxLength(20)]
    public string Severity { get; set; } = "Medium";

    [MaxLength(20)]
    public string Priority { get; set; } = "Medium";

    [MaxLength(20)]
    public string SuggestedPriority { get; set; } = "Medium";

    [Required, MaxLength(24)]
    public string Status { get; set; } = "Open";

    [MaxLength(450)]
    public string AssignedToUserId { get; set; } = string.Empty;

    [MaxLength(120)]
    public string AssignedToName { get; set; } = string.Empty;

    [MaxLength(1000)]
    public string ResolutionDescription { get; set; } = string.Empty;

    [MaxLength(500)]
    public string RejectionReason { get; set; } = string.Empty;

    public bool ReopenRequested { get; set; }

    [MaxLength(500)]
    public string ReopenReason { get; set; } = string.Empty;

    public string LinkedTicketIdsJson { get; set; } = "[]";

    public string CommentsJson { get; set; } = "[]";

    public string InternalNotesJson { get; set; } = "[]";

    public string StatusHistoryJson { get; set; } = "[]";

    public bool OwnershipVerified { get; set; } = true;

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;

    public DateTime? ResolvedAtUtc { get; set; }
}

public class TimetableAllocationEntity
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [MaxLength(40)]
    public string AcademicSessionId { get; set; } = string.Empty;

    [MaxLength(40)]
    public string SemesterId { get; set; } = string.Empty;

    [MaxLength(40)]
    public string DepartmentId { get; set; } = string.Empty;

    [MaxLength(120)]
    public string Department { get; set; } = string.Empty;

    [MaxLength(40)]
    public string Year { get; set; } = string.Empty;

    [MaxLength(40)]
    public string DivisionId { get; set; } = string.Empty;

    [MaxLength(20)]
    public string Division { get; set; } = string.Empty;

    [MaxLength(40)]
    public string BatchId { get; set; } = string.Empty;

    [MaxLength(40)]
    public string Batch { get; set; } = string.Empty;

    [MaxLength(40)]
    public string SubjectId { get; set; } = string.Empty;

    [Required, MaxLength(120)]
    public string Subject { get; set; } = string.Empty;

    [MaxLength(450)]
    public string FacultyUserId { get; set; } = string.Empty;

    [MaxLength(120)]
    public string Faculty { get; set; } = string.Empty;

    [MaxLength(40)]
    public string LabId { get; set; } = string.Empty;

    [Required, MaxLength(16)]
    public string Date { get; set; } = string.Empty;

    [Required, MaxLength(10)]
    public string Start { get; set; } = string.Empty;

    [Required, MaxLength(10)]
    public string End { get; set; } = string.Empty;

    public int ExpectedStudents { get; set; } = 20;

    [MaxLength(40)]
    public string SessionType { get; set; } = "Practical";

    public bool RequiresComputers { get; set; } = true;

    [MaxLength(24)]
    public string Status { get; set; } = "Published";

    [MaxLength(60)]
    public string RecurrenceSeriesId { get; set; } = string.Empty;

    [MaxLength(450)]
    public string CreatedByUserId { get; set; } = string.Empty;

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;

    [MaxLength(400)]
    public string CancellationReason { get; set; } = string.Empty;

    [MaxLength(400)]
    public string ReschedulingReason { get; set; } = string.Empty;

    [MaxLength(400)]
    public string Remarks { get; set; } = string.Empty;

    [MaxLength(32)]
    public string MappingStatus { get; set; } = "Verified";

    public string ChangeHistoryJson { get; set; } = "[]";
}

public class OperationalSettingEntity
{
    [Key, MaxLength(60)]
    public string Key { get; set; } = string.Empty; // e.g., "academic-config", "server-room-location"

    [Required]
    public string JsonValue { get; set; } = "{}";

    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}
