using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Identity;

namespace I2ITCampus.Api.Entities;

public class ApplicationUser : IdentityUser
{
    [Required, MaxLength(40)]
    public string InternalUserId { get; set; } = string.Empty;

    [Required, MaxLength(120)]
    public string FullName { get; set; } = string.Empty;

    [Required, MaxLength(32)]
    public string RoleType { get; set; } = string.Empty; // Admin | Faculty | Student | OperationsStaff

    [MaxLength(40)]
    public string DepartmentId { get; set; } = string.Empty;

    [MaxLength(120)]
    public string DepartmentName { get; set; } = string.Empty;

    [MaxLength(24)]
    public string MobileNumber { get; set; } = string.Empty;

    [Required, MaxLength(32)]
    public string AccountStatus { get; set; } = "PendingApproval";

    public bool InstitutionalIdVerified { get; set; }

    public bool MustChangePasswordOnLogin { get; set; }

    public int SecuritySessionVersion { get; set; } = 1;

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public DateTime? ApprovedAtUtc { get; set; }

    [MaxLength(40)]
    public string? ApprovedByUserId { get; set; }

    [MaxLength(400)]
    public string? RejectionOrSuspensionReason { get; set; }

    [MaxLength(500)]
    public string? CorrectionNotes { get; set; }

    public FacultyProfile? FacultyProfile { get; set; }
    public StudentProfile? StudentProfile { get; set; }
    public OperationsStaffProfile? OperationsStaffProfile { get; set; }

    public ICollection<UserPermissionAssignment> PermissionAssignments { get; set; } = new List<UserPermissionAssignment>();
    public ICollection<UserResourceAssignment> ResourceAssignments { get; set; } = new List<UserResourceAssignment>();
}

public class FacultyProfile
{
    [Key]
    public string UserId { get; set; } = string.Empty;
    public ApplicationUser User { get; set; } = null!;

    [Required, MaxLength(40)]
    public string EmployeeId { get; set; } = string.Empty;

    [Required, MaxLength(40)]
    public string NormalizedEmployeeId { get; set; } = string.Empty;

    [Required, MaxLength(80)]
    public string Designation { get; set; } = string.Empty;

    [MaxLength(40)]
    public string DepartmentId { get; set; } = string.Empty;

    [MaxLength(120)]
    public string DepartmentName { get; set; } = string.Empty;
}

public class StudentProfile
{
    [Key]
    public string UserId { get; set; } = string.Empty;
    public ApplicationUser User { get; set; } = null!;

    [Required, MaxLength(40)]
    public string StudentPrn { get; set; } = string.Empty;

    [Required, MaxLength(40)]
    public string NormalizedStudentPrn { get; set; } = string.Empty;

    [Required, MaxLength(32)]
    public string RollNumber { get; set; } = string.Empty;

    [MaxLength(40)]
    public string DepartmentId { get; set; } = string.Empty;

    [MaxLength(120)]
    public string DepartmentName { get; set; } = string.Empty;

    [MaxLength(40)]
    public string AcademicSessionId { get; set; } = string.Empty;

    [MaxLength(40)]
    public string SemesterId { get; set; } = string.Empty;

    [MaxLength(40)]
    public string YearLevel { get; set; } = string.Empty;

    [MaxLength(20)]
    public string Division { get; set; } = string.Empty;

    [MaxLength(40)]
    public string Batch { get; set; } = string.Empty;
}

public class OperationsStaffProfile
{
    [Key]
    public string UserId { get; set; } = string.Empty;
    public ApplicationUser User { get; set; } = null!;

    [Required, MaxLength(40)]
    public string EmployeeId { get; set; } = string.Empty;

    [Required, MaxLength(40)]
    public string NormalizedEmployeeId { get; set; } = string.Empty;

    [Required, MaxLength(80)]
    public string RequestedDesignation { get; set; } = string.Empty;

    [MaxLength(80)]
    public string AssignedDesignation { get; set; } = string.Empty;

    [MaxLength(40)]
    public string DepartmentId { get; set; } = string.Empty;

    [MaxLength(120)]
    public string DepartmentName { get; set; } = string.Empty;
}

public class PermissionDefinition
{
    public int Id { get; set; }

    [Required, MaxLength(64)]
    public string Code { get; set; } = string.Empty;

    [Required, MaxLength(100)]
    public string Name { get; set; } = string.Empty;

    [Required, MaxLength(60)]
    public string Category { get; set; } = string.Empty;

    [MaxLength(300)]
    public string Description { get; set; } = string.Empty;
}

public class RolePermissionMapping
{
    public int Id { get; set; }

    [Required, MaxLength(32)]
    public string RoleName { get; set; } = string.Empty;

    [Required, MaxLength(64)]
    public string PermissionCode { get; set; } = string.Empty;
}

public class PermissionTemplate
{
    public int Id { get; set; }

    [Required, MaxLength(80)]
    public string Name { get; set; } = string.Empty;

    [Required, MaxLength(80)]
    public string Designation { get; set; } = string.Empty;

    [MaxLength(300)]
    public string Description { get; set; } = string.Empty;

    [Required, MaxLength(1000)]
    public string PermissionCodesCsv { get; set; } = string.Empty;
}

public class UserPermissionAssignment
{
    public int Id { get; set; }

    [Required, MaxLength(450)]
    public string UserId { get; set; } = string.Empty;
    public ApplicationUser User { get; set; } = null!;

    [Required, MaxLength(64)]
    public string PermissionCode { get; set; } = string.Empty;

    [MaxLength(40)]
    public string AssignedByUserId { get; set; } = string.Empty;

    public DateTime AssignedAtUtc { get; set; } = DateTime.UtcNow;
}

public class UserResourceAssignment
{
    public int Id { get; set; }

    [Required, MaxLength(450)]
    public string UserId { get; set; } = string.Empty;
    public ApplicationUser User { get; set; } = null!;

    [Required, MaxLength(40)]
    public string ResourceType { get; set; } = string.Empty;

    [Required, MaxLength(80)]
    public string ResourceId { get; set; } = string.Empty;

    [MaxLength(40)]
    public string AssignedByUserId { get; set; } = string.Empty;

    public DateTime AssignedAtUtc { get; set; } = DateTime.UtcNow;
}

public class RegistrationInvitation
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [Required, MaxLength(128)]
    public string TokenHash { get; set; } = string.Empty;

    [Required, MaxLength(16)]
    public string TokenPrefix { get; set; } = string.Empty;

    [Required, MaxLength(32)]
    public string RoleType { get; set; } = string.Empty; // Faculty | Student | OperationsStaff

    [MaxLength(40)]
    public string? DepartmentId { get; set; }

    [MaxLength(40)]
    public string? YearLevel { get; set; }

    [MaxLength(20)]
    public string? Division { get; set; }

    [MaxLength(40)]
    public string? Batch { get; set; }

    [MaxLength(160)]
    public string? IntendedEmailNormalized { get; set; }

    [MaxLength(80)]
    public string? RequestedDesignation { get; set; }

    public int MaxUses { get; set; } = 1;

    public int CurrentUses { get; set; }

    [ConcurrencyCheck]
    public int ConcurrencyVersion { get; set; } = 1;

    [Required, MaxLength(40)]
    public string CreatedByUserId { get; set; } = string.Empty;

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public DateTime ExpiresAtUtc { get; set; }

    [Required, MaxLength(24)]
    public string Status { get; set; } = "Active"; // Active | Revoked | Expired | Exhausted | Replaced

    [MaxLength(40)]
    public string? ReplacedByInvitationId { get; set; }
}

public class RegistrationApplication
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [Required, MaxLength(40)]
    public string InvitationId { get; set; } = string.Empty;
    public RegistrationInvitation Invitation { get; set; } = null!;

    [Required, MaxLength(450)]
    public string UserId { get; set; } = string.Empty;
    public ApplicationUser User { get; set; } = null!;

    [Required, MaxLength(32)]
    public string RoleType { get; set; } = string.Empty;

    [Required]
    public string SubmittedSnapshotJson { get; set; } = "{}";

    [Required, MaxLength(32)]
    public string ApplicantStatus { get; set; } = "PendingApproval";

    [MaxLength(128)]
    public string? StatusCheckTokenHash { get; set; }

    [MaxLength(500)]
    public string? CorrectionRequestedMessage { get; set; }

    [MaxLength(40)]
    public string? ReviewedByUserId { get; set; }

    public DateTime? ReviewedAtUtc { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public class ApprovalHistoryEntry
{
    public int Id { get; set; }

    [Required, MaxLength(450)]
    public string TargetUserId { get; set; } = string.Empty;

    [Required, MaxLength(60)]
    public string Action { get; set; } = string.Empty;

    [MaxLength(32)]
    public string FromStatus { get; set; } = string.Empty;

    [MaxLength(32)]
    public string ToStatus { get; set; } = string.Empty;

    [Required, MaxLength(40)]
    public string ActorUserId { get; set; } = string.Empty;

    [MaxLength(120)]
    public string ActorName { get; set; } = string.Empty;

    [MaxLength(500)]
    public string? Note { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public class AppNotification
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [MaxLength(450)]
    public string TargetUserId { get; set; } = string.Empty;

    [MaxLength(32)]
    public string TargetRole { get; set; } = string.Empty;

    [MaxLength(40)]
    public string? TicketId { get; set; }

    [MaxLength(40)]
    public string? AllocationId { get; set; }

    [Required, MaxLength(160)]
    public string Title { get; set; } = string.Empty;

    [Required, MaxLength(500)]
    public string Message { get; set; } = string.Empty;

    [MaxLength(20)]
    public string Severity { get; set; } = "info";

    public bool IsRead { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public class AuditHistoryEntry
{
    [Key, MaxLength(40)]
    public string Id { get; set; } = string.Empty;

    [Required, MaxLength(32)]
    public string Scope { get; set; } = "auth"; // auth | inventory | infra | maintenance | timetable

    [Required, MaxLength(80)]
    public string Action { get; set; } = string.Empty;

    [MaxLength(40)]
    public string EntityType { get; set; } = string.Empty;

    [MaxLength(80)]
    public string EntityId { get; set; } = string.Empty;

    [MaxLength(80)]
    public string EntityLabel { get; set; } = string.Empty;

    [MaxLength(40)]
    public string ActorUserId { get; set; } = string.Empty;

    [MaxLength(140)]
    public string ActorLabel { get; set; } = string.Empty;

    [MaxLength(600)]
    public string Details { get; set; } = string.Empty;

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
