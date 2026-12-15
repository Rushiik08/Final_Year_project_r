using I2ITCampus.Api.Entities;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace I2ITCampus.Api.Data;

public class CampusDbContext : IdentityDbContext<ApplicationUser>
{
    public CampusDbContext(DbContextOptions<CampusDbContext> options) : base(options)
    {
    }

    public DbSet<FacultyProfile> FacultyProfiles => Set<FacultyProfile>();
    public DbSet<StudentProfile> StudentProfiles => Set<StudentProfile>();
    public DbSet<OperationsStaffProfile> OperationsStaffProfiles => Set<OperationsStaffProfile>();

    public DbSet<PermissionDefinition> PermissionDefinitions => Set<PermissionDefinition>();
    public DbSet<RolePermissionMapping> RolePermissionMappings => Set<RolePermissionMapping>();
    public DbSet<PermissionTemplate> PermissionTemplates => Set<PermissionTemplate>();
    public DbSet<UserPermissionAssignment> UserPermissionAssignments => Set<UserPermissionAssignment>();
    public DbSet<UserResourceAssignment> UserResourceAssignments => Set<UserResourceAssignment>();

    public DbSet<RegistrationInvitation> RegistrationInvitations => Set<RegistrationInvitation>();
    public DbSet<RegistrationApplication> RegistrationApplications => Set<RegistrationApplication>();
    public DbSet<ApprovalHistoryEntry> ApprovalHistoryEntries => Set<ApprovalHistoryEntry>();
    public DbSet<AppNotification> AppNotifications => Set<AppNotification>();
    public DbSet<AuditHistoryEntry> AuditHistoryEntries => Set<AuditHistoryEntry>();

    public DbSet<LaboratoryEntity> Laboratories => Set<LaboratoryEntity>();
    public DbSet<WorkstationEntity> Workstations => Set<WorkstationEntity>();
    public DbSet<InfraNetworkEntity> InfraNetworks => Set<InfraNetworkEntity>();
    public DbSet<ServerRackEntity> ServerRacks => Set<ServerRackEntity>();
    public DbSet<ServerEntity> Servers => Set<ServerEntity>();
    public DbSet<NetworkDeviceEntity> NetworkDevices => Set<NetworkDeviceEntity>();
    public DbSet<LabConnectionEntity> LabConnections => Set<LabConnectionEntity>();
    public DbSet<InfraConnectionEntity> InfraConnections => Set<InfraConnectionEntity>();
    public DbSet<MaintenanceTicketEntity> MaintenanceTickets => Set<MaintenanceTicketEntity>();
    public DbSet<TimetableAllocationEntity> TimetableAllocations => Set<TimetableAllocationEntity>();
    public DbSet<OperationalSettingEntity> OperationalSettings => Set<OperationalSettingEntity>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<ApplicationUser>(e =>
        {
            e.HasIndex(u => u.InternalUserId).IsUnique();
            e.HasIndex(u => u.RoleType);
            e.HasIndex(u => u.AccountStatus);
        });

        builder.Entity<FacultyProfile>(e =>
        {
            e.HasOne(p => p.User)
                .WithOne(u => u.FacultyProfile)
                .HasForeignKey<FacultyProfile>(p => p.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(p => p.NormalizedEmployeeId).IsUnique();
        });

        builder.Entity<StudentProfile>(e =>
        {
            e.HasOne(p => p.User)
                .WithOne(u => u.StudentProfile)
                .HasForeignKey<StudentProfile>(p => p.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(p => p.NormalizedStudentPrn).IsUnique();
        });

        builder.Entity<OperationsStaffProfile>(e =>
        {
            e.HasOne(p => p.User)
                .WithOne(u => u.OperationsStaffProfile)
                .HasForeignKey<OperationsStaffProfile>(p => p.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(p => p.NormalizedEmployeeId).IsUnique();
        });

        builder.Entity<PermissionDefinition>(e =>
        {
            e.HasIndex(p => p.Code).IsUnique();
        });

        builder.Entity<RolePermissionMapping>(e =>
        {
            e.HasIndex(r => new { r.RoleName, r.PermissionCode }).IsUnique();
        });

        builder.Entity<UserPermissionAssignment>(e =>
        {
            e.HasIndex(a => new { a.UserId, a.PermissionCode }).IsUnique();
            e.HasOne(a => a.User)
                .WithMany(u => u.PermissionAssignments)
                .HasForeignKey(a => a.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<UserResourceAssignment>(e =>
        {
            e.HasIndex(a => new { a.UserId, a.ResourceType, a.ResourceId }).IsUnique();
            e.HasOne(a => a.User)
                .WithMany(u => u.ResourceAssignments)
                .HasForeignKey(a => a.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<RegistrationInvitation>(e =>
        {
            e.HasIndex(i => i.TokenHash).IsUnique();
            e.HasIndex(i => i.Status);
        });

        builder.Entity<RegistrationApplication>(e =>
        {
            e.HasOne(a => a.Invitation)
                .WithMany()
                .HasForeignKey(a => a.InvitationId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne(a => a.User)
                .WithMany()
                .HasForeignKey(a => a.UserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<WorkstationEntity>(e =>
        {
            e.HasOne(w => w.Laboratory)
                .WithMany(l => l.Workstations)
                .HasForeignKey(w => w.LabId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(w => new { w.LabId, w.Seat });
        });

        builder.Entity<TimetableAllocationEntity>(e =>
        {
            e.HasIndex(t => new { t.Date, t.LabId });
            e.HasIndex(t => t.FacultyUserId);
            e.HasIndex(t => t.Status);
        });

        builder.Entity<MaintenanceTicketEntity>(e =>
        {
            e.HasIndex(t => t.Status);
            e.HasIndex(t => t.ReportedByUserId);
            e.HasIndex(t => t.AssignedToUserId);
        });

        builder.Entity<AppNotification>(e =>
        {
            e.HasIndex(n => new { n.TargetUserId, n.IsRead });
            e.HasIndex(n => n.TargetRole);
        });
    }
}
