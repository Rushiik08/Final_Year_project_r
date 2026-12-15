using System.ComponentModel.DataAnnotations;

namespace I2ITCampus.Api.DTOs;

public record BootstrapAdminRequest(
    [Required] string SetupToken,
    [Required, MinLength(3), MaxLength(120)] string FullName,
    [Required, MinLength(3), MaxLength(50)] string Username,
    [Required, EmailAddress] string Email,
    [Required, MinLength(8), MaxLength(100)] string Password,
    [MaxLength(24)] string MobileNumber = ""
);

public record LoginRequest(
    [Required] string Identifier, // Username or Email
    [Required] string Password,
    string ExpectedPortalRole = ""
);

public record CreateInvitationRequest(
    [Required] string RoleType,
    string? DepartmentId,
    string? YearLevel,
    string? Division,
    string? Batch,
    string? IntendedEmail,
    string? RequestedDesignation,
    [Range(1, 500)] int MaxUses = 1,
    [Range(1, 365)] int ExpiresInDays = 14
);

public record RegisterFacultyRequest(
    [Required] string Token,
    [Required, MaxLength(120)] string FullName,
    [Required, MaxLength(40)] string EmployeeId,
    [Required, EmailAddress] string Email,
    [Required, MaxLength(24)] string MobileNumber,
    [Required, MaxLength(40)] string DepartmentId,
    [Required, MaxLength(80)] string Designation,
    [Required, MinLength(3), MaxLength(50)] string Username,
    [Required, MinLength(8), MaxLength(100)] string Password,
    [Required] string ConfirmPassword
);

public record RegisterStudentRequest(
    [Required] string Token,
    [Required, MaxLength(120)] string FullName,
    [Required, MaxLength(40)] string StudentPrn,
    [Required, MaxLength(32)] string RollNumber,
    [Required, EmailAddress] string Email,
    [Required, MaxLength(24)] string MobileNumber,
    [Required, MaxLength(40)] string DepartmentId,
    [Required, MaxLength(40)] string AcademicSessionId,
    [Required, MaxLength(40)] string YearLevel,
    [Required, MaxLength(40)] string SemesterId,
    [Required, MaxLength(20)] string Division,
    [Required, MaxLength(40)] string Batch,
    [Required, MinLength(3), MaxLength(50)] string Username,
    [Required, MinLength(8), MaxLength(100)] string Password,
    [Required] string ConfirmPassword
);

public record RegisterOperationsStaffRequest(
    [Required] string Token,
    [Required, MaxLength(120)] string FullName,
    [Required, MaxLength(40)] string EmployeeId,
    [Required, EmailAddress] string Email,
    [Required, MaxLength(24)] string MobileNumber,
    [Required, MaxLength(40)] string DepartmentId,
    [Required, MaxLength(80)] string RequestedDesignation,
    [Required, MinLength(3), MaxLength(50)] string Username,
    [Required, MinLength(8), MaxLength(100)] string Password,
    [Required] string ConfirmPassword
);

public record CheckRegistrationStatusRequest(
    [Required] string Identifier,
    [Required] string StatusCode
);

public record SubmitCorrectionRequest(
    [Required] string Identifier,
    [Required] string StatusCode,
    string? FullName,
    string? MobileNumber,
    string? DepartmentId,
    string? RollNumber,
    string? YearLevel,
    string? Division,
    string? Batch,
    string? Designation
);

public record ApproveUserRequest(
    string? DepartmentId,
    string? DepartmentName,
    // Student academic verification fields
    string? AcademicSessionId,
    string? SemesterId,
    string? YearLevel,
    string? Division,
    string? Batch,
    string? RollNumber,
    // Staff / Faculty fields
    string? AssignedDesignation,
    string[]? PermissionCodes,
    ResourceAssignmentDto[]? ResourceAssignments,
    string? Note
);

public record ResourceAssignmentDto(
    [Required] string ResourceType,
    [Required] string ResourceId
);

public record ReasonRequest([Required, MaxLength(500)] string Reason);

public record UpdateUserAccessRequest(
    string? DepartmentId,
    string? DepartmentName,
    string? AssignedDesignation,
    string? AcademicSessionId,
    string? SemesterId,
    string? YearLevel,
    string? Division,
    string? Batch,
    string? RollNumber,
    string[]? PermissionCodes,
    ResourceAssignmentDto[]? ResourceAssignments
);

public record UpdateProfileRequest(
    [Required, MaxLength(120)] string FullName,
    [MaxLength(24)] string MobileNumber
);

public record ChangePasswordRequest(
    [Required] string CurrentPassword,
    [Required, MinLength(8), MaxLength(100)] string NewPassword,
    [Required] string ConfirmPassword
);

public record AdminResetPasswordRequest(
    [Required, MinLength(8), MaxLength(100)] string TemporaryPassword,
    bool MustChangeOnLogin = true
);
