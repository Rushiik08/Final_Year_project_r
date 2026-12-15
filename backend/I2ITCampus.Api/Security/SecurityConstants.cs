namespace I2ITCampus.Api.Security;

public static class CampusRoles
{
    public const string Admin = "Admin";
    public const string Faculty = "Faculty";
    public const string Student = "Student";
    public const string OperationsStaff = "OperationsStaff";

    public static readonly string[] All = [Admin, Faculty, Student, OperationsStaff];
}

public static class AccountStatuses
{
    public const string PendingApproval = "PendingApproval";
    public const string CorrectionRequired = "CorrectionRequired";
    public const string Active = "Active";
    public const string Rejected = "Rejected";
    public const string Suspended = "Suspended";
    public const string Deactivated = "Deactivated";

    public static readonly string[] All =
    [
        PendingApproval,
        CorrectionRequired,
        Active,
        Rejected,
        Suspended,
        Deactivated,
    ];
}

public static class InvitationStatuses
{
    public const string Active = "Active";
    public const string Revoked = "Revoked";
    public const string Expired = "Expired";
    public const string Exhausted = "Exhausted";
    public const string Replaced = "Replaced";
}

public static class ResourceTypes
{
    public const string Department = "Department";
    public const string Laboratory = "Laboratory";
    public const string Computer = "Computer";
    public const string Server = "Server";
    public const string NetworkDevice = "NetworkDevice";
    public const string MaintenanceTicket = "MaintenanceTicket";

    public static readonly string[] All =
    [
        Department,
        Laboratory,
        Computer,
        Server,
        NetworkDevice,
        MaintenanceTicket,
    ];
}

public static class CampusPermissions
{
    public const string LabsView = "labs.view";
    public const string PcsAdd = "pcs.add";
    public const string PcsEdit = "pcs.edit";
    public const string PcsIpChange = "pcs.ip";
    public const string PcsStatusChange = "pcs.status";
    public const string LabsManage = "labs.manage";
    public const string ServersView = "servers.view";
    public const string ServersManage = "servers.manage";
    public const string NetworkView = "network.view";
    public const string NetworkManage = "network.manage";
    public const string TopologyView = "topology.view";
    public const string TicketsView = "tickets.view";
    public const string TicketsUpdate = "tickets.update";
    public const string TicketsResolve = "tickets.resolve";
    public const string SchedulesView = "schedules.view";
    public const string ReportsExport = "reports.export";

    public sealed record PermissionMeta(string Code, string Name, string Category, string Description);

    public static readonly PermissionMeta[] AllDefinitions =
    [
        new(LabsView, "View laboratory inventory", "Laboratories & PCs", "View assigned laboratories and safe computer lists"),
        new(PcsAdd, "Add computers", "Laboratories & PCs", "Register new computers inside assigned laboratories"),
        new(PcsEdit, "Edit computers", "Laboratories & PCs", "Edit hardware specs and metadata on assigned computers"),
        new(PcsIpChange, "Change IP addresses", "Laboratories & PCs", "Assign or change private IPv4 addresses"),
        new(PcsStatusChange, "Change computer status", "Laboratories & PCs", "Update workstation operational statuses"),
        new(LabsManage, "Manage laboratories", "Laboratories & PCs", "Update laboratory capacity, network details, and status"),
        new(ServersView, "View server inventory", "Server Room", "View assigned server inventory records"),
        new(ServersManage, "Manage servers", "Server Room", "Create, edit, or change statuses of assigned servers"),
        new(NetworkView, "View network devices", "Network Infrastructure", "View assigned switches, routers, and firewalls"),
        new(NetworkManage, "Manage network devices", "Network Infrastructure", "Edit or update statuses of assigned network devices"),
        new(TopologyView, "View network topology", "Network Infrastructure", "View logical topology and impact warnings for assigned scope"),
        new(TicketsView, "View maintenance tickets", "Maintenance", "View assigned or scoped maintenance tickets"),
        new(TicketsUpdate, "Update maintenance tickets", "Maintenance", "Acknowledge, progress, and add work remarks on assigned tickets"),
        new(TicketsResolve, "Resolve maintenance tickets", "Maintenance", "Mark assigned maintenance tickets Resolved with resolution remarks"),
        new(SchedulesView, "View laboratory schedules", "Timetable", "View published schedules for assigned laboratories"),
        new(ReportsExport, "Export inventory reports", "Reporting", "Export permitted scoped CSV reports"),
    ];

    public static readonly string[] StaffDesignations =
    [
        "Lab Assistant",
        "Lab Technician",
        "Server Room Operator",
        "Network Engineer",
        "Maintenance Staff",
        "Technical Support",
    ];

    public static readonly (string Name, string Designation, string Description, string[] Codes)[] DefaultTemplates =
    [
        ("Lab Assistant Template", "Lab Assistant", "Status updates and schedule view for assigned labs",
            [LabsView, PcsStatusChange, TicketsView, TicketsUpdate, SchedulesView]),
        ("Lab Technician Template", "Lab Technician", "Full PC CRUD (non-IP), status updates, and ticket resolution for assigned labs",
            [LabsView, PcsAdd, PcsEdit, PcsStatusChange, TicketsView, TicketsUpdate, TicketsResolve, SchedulesView, ReportsExport]),
        ("Server Room Operator Template", "Server Room Operator", "Manage assigned servers, inspect switches/topology, update infra tickets",
            [ServersView, ServersManage, NetworkView, TopologyView, TicketsView, TicketsUpdate]),
        ("Network Engineer Template", "Network Engineer", "Manage network devices, IP assignments, topology, and resolve network tickets",
            [NetworkView, NetworkManage, TopologyView, ServersView, PcsIpChange, TicketsView, TicketsUpdate, TicketsResolve]),
        ("Maintenance Staff Template", "Maintenance Staff", "View/update/resolve assigned maintenance tickets and check schedules",
            [LabsView, PcsStatusChange, TicketsView, TicketsUpdate, TicketsResolve, SchedulesView]),
        ("Technical Support Template", "Technical Support", "Troubleshoot assigned lab workstations and resolve maintenance issues",
            [LabsView, PcsEdit, PcsStatusChange, TicketsView, TicketsUpdate, TicketsResolve, SchedulesView]),
    ];
}
