using I2ITCampus.Api.Data;
using I2ITCampus.Api.Entities;

namespace I2ITCampus.Api.Services;

public class AuditAndNotificationService
{
    private readonly CampusDbContext _db;

    public AuditAndNotificationService(CampusDbContext db)
    {
        _db = db;
    }

    public void AddAudit(
        string scope,
        string action,
        string entityType,
        string entityId,
        string entityLabel,
        ApplicationUser? actor,
        string details)
    {
        _db.AuditHistoryEntries.Add(new AuditHistoryEntry
        {
            Id = SecurityTokenHelper.NewId("AUD"),
            Scope = scope,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            EntityLabel = entityLabel,
            ActorUserId = actor?.InternalUserId ?? "SYSTEM",
            ActorLabel = actor != null ? $"{actor.InternalUserId} ({actor.FullName})" : "System",
            Details = details.Length > 590 ? details[..590] : details,
            CreatedAtUtc = DateTime.UtcNow,
        });
    }

    public void AddNotification(
        string targetUserId,
        string targetRole,
        string title,
        string message,
        string severity = "info",
        string? ticketId = null,
        string? allocationId = null)
    {
        _db.AppNotifications.Add(new AppNotification
        {
            Id = SecurityTokenHelper.NewId("NTF"),
            TargetUserId = targetUserId,
            TargetRole = targetRole,
            TicketId = ticketId,
            AllocationId = allocationId,
            Title = title.Length > 155 ? title[..155] : title,
            Message = message.Length > 495 ? message[..495] : message,
            Severity = severity,
            IsRead = false,
            CreatedAtUtc = DateTime.UtcNow,
        });
    }
}
