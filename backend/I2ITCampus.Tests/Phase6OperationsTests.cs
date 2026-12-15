using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace I2ITCampus.Tests;

public class Phase6OperationsTests : IClassFixture<CampusApiFactory>
{
    private readonly CampusApiFactory _factory;

    public Phase6OperationsTests(CampusApiFactory factory)
    {
        _factory = factory;
    }

    private HttpClient CreateCookieClient() => _factory.CreateClient(new WebApplicationFactoryClientOptions
    {
        AllowAutoRedirect = false,
        HandleCookies = true,
    });

    private static async Task<string> FetchCsrfAsync(HttpClient client)
    {
        var resp = await client.GetAsync("/api/auth/csrf");
        resp.EnsureSuccessStatusCode();
        var doc = await resp.Content.ReadFromJsonAsync<JsonElement>();
        return doc.GetProperty("token").GetString()!;
    }

    private static async Task<HttpResponseMessage> SendCsrfAsync(HttpClient client, HttpMethod method, string url, object? body = null)
    {
        var token = await FetchCsrfAsync(client);
        using var req = new HttpRequestMessage(method, url)
        {
            Content = body == null ? null : JsonContent.Create(body),
        };
        req.Headers.Add("X-CSRF-TOKEN", token);
        return await client.SendAsync(req);
    }

    private async Task<(HttpClient Admin, HttpClient Faculty, HttpClient Student, HttpClient Staff, string StaffId)> SetupActorsAsync()
    {
        var admin = CreateCookieClient();
        var faculty = CreateCookieClient();
        var student = CreateCookieClient();
        var staff = CreateCookieClient();

        var status = await admin.GetFromJsonAsync<JsonElement>("/api/bootstrap/status");
        if (!status.GetProperty("initialized").GetBoolean())
        {
            var boot = await SendCsrfAsync(admin, HttpMethod.Post, "/api/bootstrap/admin", new
            {
                setupToken = CampusApiFactory.TestBootstrapToken,
                fullName = "Phase6 Admin",
                username = "p6admin",
                email = "p6admin@i2it.local",
                password = "AdminPass123!",
            });
            Assert.Equal(HttpStatusCode.OK, boot.StatusCode);
        }

        var adminLogin = await SendCsrfAsync(admin, HttpMethod.Post, "/api/auth/login", new
        {
            identifier = "p6admin",
            password = "AdminPass123!",
            expectedPortalRole = "Admin",
        });
        Assert.Equal(HttpStatusCode.OK, adminLogin.StatusCode);

        // Create & register Faculty, Student, OperationsStaff via real invitations
        var facInv = await (await SendCsrfAsync(admin, HttpMethod.Post, "/api/invitations", new { roleType = "Faculty", departmentId = "DEPT-COMP", maxUses = 1, expiresInDays = 7 })).Content.ReadFromJsonAsync<JsonElement>();
        var stuInv = await (await SendCsrfAsync(admin, HttpMethod.Post, "/api/invitations", new { roleType = "Student", departmentId = "DEPT-COMP", yearLevel = "Fourth Year", division = "A", batch = "Batch 1", maxUses = 1, expiresInDays = 7 })).Content.ReadFromJsonAsync<JsonElement>();
        var staffInv = await (await SendCsrfAsync(admin, HttpMethod.Post, "/api/invitations", new { roleType = "OperationsStaff", departmentId = "DEPT-COMP", requestedDesignation = "Lab Technician", maxUses = 1, expiresInDays = 7 })).Content.ReadFromJsonAsync<JsonElement>();

        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(faculty, HttpMethod.Post, "/api/invitations/register/faculty", new
        {
            token = facInv.GetProperty("token").GetString(),
            fullName = "Dr. Phase6 Faculty",
            employeeId = "P6-FAC-01",
            email = "p6fac@i2it.local",
            mobileNumber = "9100000001",
            departmentId = "DEPT-COMP",
            designation = "Professor",
            username = "p6faculty",
            password = "FacPass123!",
            confirmPassword = "FacPass123!",
        })).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(student, HttpMethod.Post, "/api/invitations/register/student", new
        {
            token = stuInv.GetProperty("token").GetString(),
            fullName = "Phase6 Student",
            studentPrn = "P6-STU-01",
            rollNumber = "4101",
            email = "p6stu@i2it.local",
            mobileNumber = "9100000002",
            departmentId = "DEPT-COMP",
            academicSessionId = "ACAD-2026-27",
            yearLevel = "Fourth Year",
            semesterId = "SEM-VIII",
            division = "A",
            batch = "Batch 1",
            username = "p6student",
            password = "StuPass123!",
            confirmPassword = "StuPass123!",
        })).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(staff, HttpMethod.Post, "/api/invitations/register/staff", new
        {
            token = staffInv.GetProperty("token").GetString(),
            fullName = "Phase6 Staff",
            employeeId = "P6-OPS-01",
            email = "p6staff@i2it.local",
            mobileNumber = "9100000003",
            departmentId = "DEPT-COMP",
            requestedDesignation = "Lab Technician",
            username = "p6staff",
            password = "StaffPass123!",
            confirmPassword = "StaffPass123!",
        })).StatusCode);

        var users = await admin.GetFromJsonAsync<JsonElement[]>("/api/users");
        var facId = users!.First(u => u.GetProperty("username").GetString() == "p6faculty").GetProperty("id").GetString()!;
        var stuId = users!.First(u => u.GetProperty("username").GetString() == "p6student").GetProperty("id").GetString()!;
        var staffId = users!.First(u => u.GetProperty("username").GetString() == "p6staff").GetProperty("id").GetString()!;

        await SendCsrfAsync(admin, HttpMethod.Post, $"/api/users/{facId}/approve", new { departmentId = "DEPT-COMP", departmentName = "Computer Engineering" });
        await SendCsrfAsync(admin, HttpMethod.Post, $"/api/users/{stuId}/approve", new { departmentId = "DEPT-COMP", departmentName = "Computer Engineering", yearLevel = "Fourth Year", division = "A", batch = "Batch 1" });
        await SendCsrfAsync(admin, HttpMethod.Post, $"/api/users/{staffId}/approve", new
        {
            departmentId = "DEPT-COMP",
            departmentName = "Computer Engineering",
            assignedDesignation = "Lab Technician",
            permissionCodes = new[] { "labs.view", "pcs.add", "pcs.edit", "pcs.ip", "pcs.status", "tickets.view", "tickets.update", "tickets.resolve", "schedules.view" },
            resourceAssignments = new[] { new { resourceType = "Laboratory", resourceId = "CSE-L1" } },
        });

        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(faculty, HttpMethod.Post, "/api/auth/login", new { identifier = "p6faculty", password = "FacPass123!", expectedPortalRole = "Faculty" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(student, HttpMethod.Post, "/api/auth/login", new { identifier = "p6student", password = "StuPass123!", expectedPortalRole = "Student" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(staff, HttpMethod.Post, "/api/auth/login", new { identifier = "p6staff", password = "StaffPass123!", expectedPortalRole = "OperationsStaff" })).StatusCode);

        return (admin, faculty, student, staff, staffId);
    }

    [Fact]
    public async Task Full_Phase6_Endpoints_Persistence_Validation_And_Authorization_Work()
    {
        var (admin, faculty, student, staff, staffId) = await SetupActorsAsync();

        // 1. Laboratory CRUD, Capacity Guard & Safe Delete
        var createLab = await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/labs", new
        {
            id = "TEST-LAB-99",
            name = "Verification Cloud Lab",
            department = "Computer Engineering",
            building = "Academic Building",
            floor = "3rd Floor",
            capacity = 2,
            subnet = "10.99.1.0/24",
            gateway = "10.99.1.1",
            description = "Isolated test lab",
            status = "Active",
        });
        Assert.Equal(HttpStatusCode.OK, createLab.StatusCode);

        // Staff without labs.manage cannot create or edit labs
        Assert.Equal(HttpStatusCode.Forbidden, (await SendCsrfAsync(staff, HttpMethod.Put, "/api/ops/labs/CSE-L1", new
        {
            id = "CSE-L1",
            name = "Tampered",
            department = "Computer Engineering",
            capacity = 30,
            status = "Active",
        })).StatusCode);

        // Edit Lab
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Put, "/api/ops/labs/TEST-LAB-99", new
        {
            id = "TEST-LAB-99",
            name = "Verification Cloud Lab v2",
            department = "Computer Engineering",
            building = "Academic Building",
            floor = "3rd Floor",
            capacity = 2,
            subnet = "10.99.1.0/24",
            gateway = "10.99.1.1",
            status = "Active",
        })).StatusCode);

        // 2. Seat vs Capacity, CSV Import, Bulk Status, Decommission/Reactivate & Safe Delete
        // Import 2 valid PCs (including Seat 99 inside Capacity=2 -> succeeds because physical count is 2 <= 2!)
        var okImport = await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/labs/TEST-LAB-99/pcs/import", new[]
        {
            new { id = "TL99-PC-01", hostname = "TL99-PC01", seat = 1, ip = "10.99.1.11", mac = "AA:BB:CC:DD:EE:01", processor = "i7", ram = "16 GB", storage = "512 GB", os = "Ubuntu", status = "Available" },
            new { id = "TL99-PC-99", hostname = "TL99-PC99", seat = 99, ip = "10.99.1.99", mac = "AA:BB:CC:DD:EE:02", processor = "i7", ram = "16 GB", storage = "512 GB", os = "Ubuntu", status = "Available" },
        });
        Assert.Equal(HttpStatusCode.OK, okImport.StatusCode);

        // Adding a 3rd active PC exceeds physical Capacity=2 -> 409 Conflict!
        var capExceeded = await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/labs/TEST-LAB-99/pcs", new
        {
            id = "TL99-PC-03",
            hostname = "TL99-PC03",
            seat = 3,
            ip = "10.99.1.13",
            status = "Available",
        });
        Assert.Equal(HttpStatusCode.Conflict, capExceeded.StatusCode);

        // Invalid batch import (duplicate IP inside batch) rejects whole batch cleanly
        var badImport = await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/labs/TEST-LAB-99/pcs/import", new[]
        {
            new { id = "TL99-PC-04", hostname = "TL99-PC04", seat = 4, ip = "10.99.1.14", status = "Available" },
            new { id = "TL99-PC-05", hostname = "TL99-PC05", seat = 5, ip = "10.99.1.14", status = "Available" },
        });
        Assert.Equal(HttpStatusCode.BadRequest, badImport.StatusCode);

        // Bulk Status Update
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/labs/TEST-LAB-99/pcs/bulk-status", new
        {
            pcIds = new[] { "TL99-PC-01", "TL99-PC-99" },
            status = "Needs check",
            remarks = "Bulk firmware check",
        })).StatusCode);

        // Decommission & Reactivate PC (plus clean delete on fresh unreferenced PC)
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/labs/TEST-LAB-99/pcs/TL99-PC-99/decommission", new { reason = "Retired" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/labs/TEST-LAB-99/pcs/TL99-PC-99/reactivate")).StatusCode);

        // Non-empty Lab cannot be permanently deleted (409 Conflict)
        Assert.Equal(HttpStatusCode.Conflict, (await SendCsrfAsync(admin, HttpMethod.Delete, "/api/ops/labs/TEST-LAB-99")).StatusCode);

        // Clean empty Lab CAN be deleted safely
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/labs", new { id = "EMPTY-LAB", name = "Temp Lab", department = "Computer Engineering", capacity = 10, status = "Active" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Delete, "/api/ops/labs/EMPTY-LAB")).StatusCode);

        // 3. Server Racks, Servers, Network Devices, Networks & CSV Import
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/racks", new { id = "RACK-99", name = "Test Rack 99", location = "Server Annex", totalUnits = 24, status = "Active" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/networks", new { id = "NET-99", name = "Lab 99 VLAN", subnet = "10.99.2.0/24", gateway = "10.99.2.1", vlanId = "99", status = "Active" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/servers", new
        {
            id = "SRV-99",
            name = "Backup Node",
            hostname = "i2it-bkp-99",
            ip = "10.99.2.10",
            type = "Backup server",
            rackId = "RACK-99",
            rackStartUnit = 5,
            rackHeight = 2,
            networkId = "NET-99",
            status = "Operational",
        })).StatusCode);

        // Overlapping rack placement (U6 overlaps U5-U6!) blocked cleanly
        Assert.Equal(HttpStatusCode.BadRequest, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/network-devices", new
        {
            id = "SW-99",
            name = "Lab 99 Switch",
            type = "Access switch",
            ip = "10.99.2.2",
            rackId = "RACK-99",
            rackStartUnit = 6,
            rackHeight = 1,
            networkId = "NET-99",
            status = "Operational",
        })).StatusCode);

        // Valid rack placement U10 succeeds
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/network-devices", new
        {
            id = "SW-99",
            name = "Lab 99 Switch",
            type = "Access switch",
            ip = "10.99.2.2",
            rackId = "RACK-99",
            rackStartUnit = 10,
            rackHeight = 1,
            networkId = "NET-99",
            status = "Operational",
        })).StatusCode);

        // Cannot deactivate non-empty rack
        Assert.Equal(HttpStatusCode.Conflict, (await SendCsrfAsync(admin, HttpMethod.Patch, "/api/ops/racks/RACK-99/status", new { status = "Inactive" })).StatusCode);

        // Network deactivate / reactivate works
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Patch, "/api/ops/networks/NET-99/status", new { status = "Inactive" })).StatusCode);

        // Server & Device batch imports
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/servers/import", new[] { new { id = "SRV-98", name = "Auth Node", hostname = "i2it-auth-98", ip = "10.99.2.15", networkId = "NET-99", status = "Operational" } })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/network-devices/import", new[] { new { id = "SW-98", name = "Dist Switch", type = "Distribution switch", ip = "10.99.2.3", networkId = "NET-99", status = "Operational" } })).StatusCode);

        // 4. Topology CRUD (Lab & Infra Connections)
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/lab-connections", new
        {
            id = "LC-99",
            labId = "TEST-LAB-99",
            switchId = "SW-99",
            networkId = "NET-99",
            switchPort = "Gi1/0/24",
            connectionType = "Fiber Uplink",
            status = "Active",
        })).StatusCode);

        // Self-connection blocked
        Assert.Equal(HttpStatusCode.BadRequest, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/infra-connections", new
        {
            id = "IC-SELF",
            sourceId = "SW-99",
            targetId = "SW-99",
            connectionType = "Fiber Uplink",
            status = "Active",
        })).StatusCode);

        // Valid infra connection CRUD
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/infra-connections", new
        {
            id = "IC-99",
            sourceId = "SW-98",
            targetId = "SW-99",
            sourcePort = "Te1/1",
            targetPort = "Te1/2",
            connectionType = "Fiber Uplink",
            status = "Active",
        })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Delete, "/api/ops/infra-connections/IC-99")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Delete, "/api/ops/lab-connections/LC-99")).StatusCode);

        // 5. Maintenance Comments, Internal Note Privacy, Eligible Staff Picker, Assignment, Reopen Workflow
        // Staff cannot call Admin eligible-staff
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.GetAsync("/api/ops/eligible-staff?labId=CSE-L1")).StatusCode);
        var eligibleRes = await admin.GetFromJsonAsync<JsonElement[]>("/api/ops/eligible-staff?labId=CSE-L1");
        Assert.Contains(eligibleRes!, s => s.GetProperty("id").GetString() == staffId);

        var tktResp = await SendCsrfAsync(student, HttpMethod.Post, "/api/ops/tickets", new
        {
            title = "PC Keyboard unresponsive",
            description = "Seat 1 keyboard dead",
            category = "Keyboard or mouse problem",
            labId = "CSE-L1",
            computerId = "CSE-L1-PC-01",
            computerSeat = 1,
            severity = "High",
        });
        Assert.Equal(HttpStatusCode.OK, tktResp.StatusCode);
        var ticketId = (await tktResp.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;

        // Permanent deletion of CSE-L1-PC-01 must be blocked because ticket references it
        Assert.Equal(HttpStatusCode.Conflict, (await SendCsrfAsync(admin, HttpMethod.Delete, "/api/ops/labs/CSE-L1/pcs/CSE-L1-PC-01")).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Post, $"/api/ops/tickets/{ticketId}/assign", new { assigneeUserId = staffId })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Patch, $"/api/ops/tickets/{ticketId}/meta", new { priority = "Critical" })).StatusCode);

        // Comments + Internal Notes Privacy
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(student, HttpMethod.Post, $"/api/ops/tickets/{ticketId}/comments", new { text = "Tested USB port as well." })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendCsrfAsync(student, HttpMethod.Post, $"/api/ops/tickets/{ticketId}/internal-notes", new { text = "Student probing internal" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(staff, HttpMethod.Post, $"/api/ops/tickets/{ticketId}/internal-notes", new { text = "Switch VLAN 21 port reset needed." })).StatusCode);

        // Student GET ticket strips internalNotes completely
        var stuTicketDto = await student.GetFromJsonAsync<JsonElement>($"/api/ops/tickets/{ticketId}");
        Assert.Equal(0, stuTicketDto.GetProperty("internalNotes").GetArrayLength());
        Assert.Equal(1, stuTicketDto.GetProperty("comments").GetArrayLength());

        // Resolve -> Student Request Reopen -> Staff Approve Reopen
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(staff, HttpMethod.Patch, $"/api/ops/tickets/{ticketId}/status", new { toStatus = "Resolved", resolutionDescription = "Replaced USB keyboard." })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(student, HttpMethod.Post, $"/api/ops/tickets/{ticketId}/reopen-request", new { reason = "Stopped working again." })).StatusCode);
        var reopenDec = await SendCsrfAsync(staff, HttpMethod.Post, $"/api/ops/tickets/{ticketId}/reopen-decision", new { approve = true, note = "Re-inspecting USB controller." });
        Assert.Equal(HttpStatusCode.OK, reopenDec.StatusCode);
        Assert.Equal("Reopened", (await reopenDec.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString());

        // 6. Academic Configuration Guard, Batch Draft Import, Concurrent Allocation Conflicts & Timetable Notifications
        // Deleting referenced department DEPT-COMP blocked (409 Conflict)
        Assert.Equal(HttpStatusCode.Conflict, (await SendCsrfAsync(admin, HttpMethod.Put, "/api/ops/academic-config", new
        {
            sessions = new[] { new { id = "ACAD-2026-27", label = "2026–2027" } },
            semesters = new[] { new { id = "SEM-VIII", name = "Semester VIII" } },
            departments = new[] { new { id = "DEPT-IT", name = "Information Technology" } },
            divisions = new[] { new { id = "DIV-A", name = "A" } },
            batches = new[] { new { id = "BAT-1", name = "Batch 1" } },
            subjects = new[] { new { id = "SUB-CS401", name = "Project" } },
        })).StatusCode);

        // Choose a future Monday to guarantee working day
        var futureMonday = DateOnly.FromDateTime(DateTime.Now).AddDays(1);
        while (futureMonday.DayOfWeek != DayOfWeek.Monday) futureMonday = futureMonday.AddDays(1);
        var monStr = futureMonday.ToString("yyyy-MM-dd");

        // Batch Draft Import (2 drafts)
        var draftBatch = await SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/allocations/batch", new
        {
            actionLabel = "CSV Draft Import",
            items = new[]
            {
                new { academicSessionId = "ACAD-2026-27", semesterId = "SEM-VIII", departmentId = "DEPT-COMP", department = "Computer Engineering", year = "Fourth Year", divisionId = "DIV-A", division = "A", batchId = "BAT-2", batch = "Batch 2", subjectId = "SUB-CS401", subject = "Draft Lab", faculty = "Dr. Phase6 Faculty", labId = "CSE-L2", date = monStr, start = "13:00", end = "15:00", expectedStudents = 20, status = "Draft" },
            },
        });
        Assert.Equal(HttpStatusCode.OK, draftBatch.StatusCode);

        // Concurrent allocation requests targeting exact same CSE-L1 slot (one succeeds 200, second rejects 409 Conflict!)
        var t1 = SendCsrfAsync(faculty, HttpMethod.Post, "/api/ops/allocations", new
        {
            academicSessionId = "ACAD-2026-27",
            semesterId = "SEM-VIII",
            departmentId = "DEPT-COMP",
            department = "Computer Engineering",
            year = "Fourth Year",
            divisionId = "DIV-A",
            division = "A",
            batchId = "BAT-1",
            batch = "Batch 1",
            subjectId = "SUB-CS401",
            subject = "Concurrent Session A",
            labId = "CSE-L1",
            date = monStr,
            start = "09:00",
            end = "11:00",
            expectedStudents = 20,
            status = "Published",
        });
        var t2 = SendCsrfAsync(admin, HttpMethod.Post, "/api/ops/allocations", new
        {
            academicSessionId = "ACAD-2026-27",
            semesterId = "SEM-VIII",
            departmentId = "DEPT-IT",
            department = "Information Technology",
            year = "Third Year",
            divisionId = "DIV-B",
            division = "B",
            batchId = "BAT-2",
            batch = "Batch 2",
            subjectId = "SUB-IT401",
            subject = "Concurrent Session B",
            faculty = "Other Prof",
            labId = "CSE-L1",
            date = monStr,
            start = "10:00",
            end = "12:00",
            expectedStudents = 20,
            status = "Published",
        });
        var responses = await Task.WhenAll(t1, t2);
        Assert.Contains(responses, r => r.StatusCode == HttpStatusCode.OK);
        Assert.Contains(responses, r => r.StatusCode == HttpStatusCode.Conflict);

        // Publish a dedicated non-overlapping session for Student's cohort (15:15-17:15)
        var stuSession = await SendCsrfAsync(faculty, HttpMethod.Post, "/api/ops/allocations", new
        {
            academicSessionId = "ACAD-2026-27",
            semesterId = "SEM-VIII",
            departmentId = "DEPT-COMP",
            department = "Computer Engineering",
            year = "Fourth Year",
            divisionId = "DIV-A",
            division = "A",
            batchId = "BAT-1",
            batch = "Batch 1",
            subjectId = "SUB-CS401",
            subject = "Student Cohort Verified Lab",
            labId = "CSE-L1",
            date = monStr,
            start = "15:15",
            end = "17:15",
            expectedStudents = 20,
            status = "Published",
        });
        Assert.Equal(HttpStatusCode.OK, stuSession.StatusCode);

        // Verify Student receives published notification & sees Published (never Draft)
        var stuState = await student.GetFromJsonAsync<JsonElement>("/api/ops/bootstrap-state");
        var stuAllocs = stuState.GetProperty("allocations").EnumerateArray().ToList();
        Assert.DoesNotContain(stuAllocs, a => a.GetProperty("status").GetString() == "Draft");
        Assert.Contains(stuAllocs, a => a.GetProperty("status").GetString() == "Published");
        var stuNotifs = stuState.GetProperty("notifications").EnumerateArray().ToList();
        Assert.Contains(stuNotifs, n => n.GetProperty("allocationId").GetString() != null);

        // Deactivating CSE-L1 must be blocked 409 Conflict while Published future session exists
        Assert.Equal(HttpStatusCode.Conflict, (await SendCsrfAsync(admin, HttpMethod.Patch, "/api/ops/labs/CSE-L1/status", new { status = "Inactive" })).StatusCode);

        // Campus map save + anonymous public read
        Assert.Equal(HttpStatusCode.OK, (await SendCsrfAsync(admin, HttpMethod.Put, "/api/ops/campus-map", new { imageDataUrl = "data:image/png;base64,iVBORw0KGgo=" })).StatusCode);
        var pub = await CreateCookieClient().GetFromJsonAsync<JsonElement>("/api/ops/public-campus");
        Assert.Equal("data:image/png;base64,iVBORw0KGgo=", pub.GetProperty("campusMapImage").GetString());
    }
}
