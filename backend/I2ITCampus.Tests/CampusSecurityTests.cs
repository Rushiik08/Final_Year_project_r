using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace I2ITCampus.Tests;

public class CampusApiFactory : WebApplicationFactory<Program>, IDisposable
{
    public string DbPath { get; } = Path.Combine(Path.GetTempPath(), $"i2it_test_{Guid.NewGuid():N}.db");
    public const string TestBootstrapToken = "TestBootstrapToken-I2IT-2026!";

    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder builder)
    {
        builder.ConfigureAppConfiguration((_, cfg) =>
        {
            cfg.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["DatabaseProvider"] = "Sqlite",
                ["ConnectionStrings:DefaultConnection"] = $"Data Source={DbPath}",
                ["BootstrapAdmin:SetupToken"] = TestBootstrapToken,
                ["RateLimiting:AuthPermitLimit"] = "500",
            });
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && File.Exists(DbPath))
        {
            try { File.Delete(DbPath); } catch { /* best-effort temp cleanup */ }
        }
    }
}

public class CampusSecurityTests : IClassFixture<CampusApiFactory>
{
    private readonly CampusApiFactory _factory;
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    public CampusSecurityTests(CampusApiFactory factory)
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

    private static async Task<HttpResponseMessage> PostCsrfAsync(HttpClient client, string url, object body)
    {
        var token = await FetchCsrfAsync(client);
        using var req = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = JsonContent.Create(body),
        };
        req.Headers.Add("X-CSRF-TOKEN", token);
        return await client.SendAsync(req);
    }

    private static async Task<HttpResponseMessage> PutCsrfAsync(HttpClient client, string url, object body)
    {
        var token = await FetchCsrfAsync(client);
        using var req = new HttpRequestMessage(HttpMethod.Put, url)
        {
            Content = JsonContent.Create(body),
        };
        req.Headers.Add("X-CSRF-TOKEN", token);
        return await client.SendAsync(req);
    }

    private static async Task<HttpResponseMessage> PatchCsrfAsync(HttpClient client, string url, object body)
    {
        var token = await FetchCsrfAsync(client);
        using var req = new HttpRequestMessage(HttpMethod.Patch, url)
        {
            Content = JsonContent.Create(body),
        };
        req.Headers.Add("X-CSRF-TOKEN", token);
        return await client.SendAsync(req);
    }

    private async Task EnsureAdminExistsAsync(HttpClient adminClient, string adminUser = "sysadmin", string adminPass = "AdminPass123!")
    {
        var status = await adminClient.GetFromJsonAsync<JsonElement>("/api/bootstrap/status");
        if (!status.GetProperty("initialized").GetBoolean())
        {
            var badBootstrap = await PostCsrfAsync(adminClient, "/api/bootstrap/admin", new
            {
                setupToken = "wrong-token",
                fullName = "Chief Admin",
                username = adminUser,
                email = "admin@i2it.edu.in",
                password = adminPass,
            });
            Assert.Equal(HttpStatusCode.Unauthorized, badBootstrap.StatusCode);

            var okBootstrap = await PostCsrfAsync(adminClient, "/api/bootstrap/admin", new
            {
                setupToken = CampusApiFactory.TestBootstrapToken,
                fullName = "Chief Admin",
                username = adminUser,
                email = "admin@i2it.edu.in",
                password = adminPass,
            });
            Assert.Equal(HttpStatusCode.OK, okBootstrap.StatusCode);

            // Verify second bootstrap attempt is permanently disabled (409 Conflict)
            var secondBootstrap = await PostCsrfAsync(adminClient, "/api/bootstrap/admin", new
            {
                setupToken = CampusApiFactory.TestBootstrapToken,
                fullName = "Rogue Admin",
                username = "rogueadmin",
                email = "rogue@i2it.edu.in",
                password = adminPass,
            });
            Assert.Equal(HttpStatusCode.Conflict, secondBootstrap.StatusCode);
        }

        var loginResp = await PostCsrfAsync(adminClient, "/api/auth/login", new
        {
            identifier = adminUser,
            password = adminPass,
            expectedPortalRole = "Admin",
        });
        Assert.Equal(HttpStatusCode.OK, loginResp.StatusCode);
    }

    [Fact]
    public async Task EndToEnd_Security_Invitation_Approval_StaffScope_And_SessionRevocation()
    {
        using var adminClient = CreateCookieClient();
        using var userClient = CreateCookieClient();
        using var staffClient = CreateCookieClient();
        using var anonClient = CreateCookieClient();

        // 1. Direct protected API access must reject unauthenticated calls (401)
        var unauthUsers = await userClient.GetAsync("/api/users");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthUsers.StatusCode);
        var unauthOps = await userClient.GetAsync("/api/ops/bootstrap-state");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthOps.StatusCode);

        // 2. Secure initial Admin bootstrap + disable after first admin + login
        await EnsureAdminExistsAsync(adminClient);

        // 3. Cannot create an invitation assigning Admin role
        var adminInviteTry = await PostCsrfAsync(adminClient, "/api/invitations", new
        {
            roleType = "Admin",
            maxUses = 1,
            expiresInDays = 7,
        });
        Assert.Equal(HttpStatusCode.BadRequest, adminInviteTry.StatusCode);

        // 4. Generate Student invitation locked to DEPT-COMP, First Year, Div A, Batch 1, maxUses = 1
        var stuInviteResp = await PostCsrfAsync(adminClient, "/api/invitations", new
        {
            roleType = "Student",
            departmentId = "DEPT-COMP",
            yearLevel = "First Year",
            division = "A",
            batch = "Batch 1",
            maxUses = 1,
            expiresInDays = 7,
        });
        Assert.Equal(HttpStatusCode.OK, stuInviteResp.StatusCode);
        var stuInvite = await stuInviteResp.Content.ReadFromJsonAsync<JsonElement>();
        var stuInviteToken = stuInvite.GetProperty("token").GetString()!;
        var stuInviteId = stuInvite.GetProperty("id").GetString()!;

        // 5. Reject attempting Faculty registration using a Student invitation
        var wrongRoleReg = await PostCsrfAsync(userClient, "/api/invitations/register/faculty", new
        {
            token = stuInviteToken,
            fullName = "Fake Faculty",
            employeeId = "EMP-999",
            email = "fake@i2it.edu.in",
            mobileNumber = "9999999999",
            departmentId = "DEPT-COMP",
            designation = "Professor",
            username = "fakefac",
            password = "Password123",
            confirmPassword = "Password123",
        });
        Assert.Equal(HttpStatusCode.Forbidden, wrongRoleReg.StatusCode);

        // 6. Valid Student registration succeeds -> PendingApproval
        var stuRegResp = await PostCsrfAsync(userClient, "/api/invitations/register/student", new
        {
            token = stuInviteToken,
            fullName = "Ananya Deshmukh",
            studentPrn = "PRN-2026-001",
            rollNumber = "FE-A-01",
            email = "ananya.d@i2it.edu.in",
            mobileNumber = "9876543210",
            departmentId = "DEPT-COMP",
            academicSessionId = "ACAD-2026-27",
            yearLevel = "First Year",
            semesterId = "SEM-II",
            division = "A",
            batch = "Batch 1",
            username = "ananya.d",
            password = "StudentPass123",
            confirmPassword = "StudentPass123",
        });
        Assert.Equal(HttpStatusCode.OK, stuRegResp.StatusCode);
        var stuRegJson = await stuRegResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("PendingApproval", stuRegJson.GetProperty("accountStatus").GetString());
        var trackingCode = stuRegJson.GetProperty("statusTrackingCode").GetString()!;

        // 7. Usage limit check: exhausted 1-use invitation rejects second applicant
        var secondUseResp = await PostCsrfAsync(userClient, "/api/invitations/register/student", new
        {
            token = stuInviteToken,
            fullName = "Second Student",
            studentPrn = "PRN-2026-002",
            rollNumber = "FE-A-02",
            email = "second@i2it.edu.in",
            mobileNumber = "9876543211",
            departmentId = "DEPT-COMP",
            academicSessionId = "ACAD-2026-27",
            yearLevel = "First Year",
            semesterId = "SEM-II",
            division = "A",
            batch = "Batch 1",
            username = "second.stu",
            password = "StudentPass123",
            confirmPassword = "StudentPass123",
        });
        Assert.Equal(HttpStatusCode.BadRequest, secondUseResp.StatusCode);

        // 8. Pending Student login must be denied (403) before Admin approval
        var pendingLogin = await PostCsrfAsync(userClient, "/api/auth/login", new
        {
            identifier = "ananya.d",
            password = "StudentPass123",
            expectedPortalRole = "Student",
        });
        Assert.Equal(HttpStatusCode.Forbidden, pendingLogin.StatusCode);

        // Pending applicant CAN check status using username + tracking code
        var statusCheckResp = await PostCsrfAsync(userClient, "/api/invitations/status", new
        {
            identifier = "ananya.d",
            statusCode = trackingCode,
        });
        Assert.Equal(HttpStatusCode.OK, statusCheckResp.StatusCode);

        // 9. Admin reviews pending users, approves Ananya, and verifies passwords/hashes never leak
        var pendingUsers = await adminClient.GetFromJsonAsync<JsonElement[]>("/api/users?status=PendingApproval");
        Assert.NotNull(pendingUsers);
        var ananyaRecord = pendingUsers!.First(u => u.GetProperty("username").GetString() == "ananya.d");
        var ananyaId = ananyaRecord.GetProperty("id").GetString()!;
        var rawJson = ananyaRecord.GetRawText();
        Assert.DoesNotContain("passwordHash", rawJson, StringComparison.OrdinalIgnoreCase);

        var approveResp = await PostCsrfAsync(adminClient, $"/api/users/{ananyaId}/approve", new
        {
            note = "Verified PRN against register",
        });
        Assert.Equal(HttpStatusCode.OK, approveResp.StatusCode);

        // 10. Approved Student logs in cleanly and accesses Student endpoint, NOT Admin endpoint
        var stuLogin = await PostCsrfAsync(userClient, "/api/auth/login", new
        {
            identifier = "ananya.d",
            password = "StudentPass123",
            expectedPortalRole = "Student",
        });
        Assert.Equal(HttpStatusCode.OK, stuLogin.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.GetAsync("/api/users")).StatusCode);

        // 11. Operations Staff invite, approval with scoped permissions (CSE-L1 ONLY), and resource isolation check
        var staffInviteResp = await PostCsrfAsync(adminClient, "/api/invitations", new
        {
            roleType = "OperationsStaff",
            departmentId = "DEPT-COMP",
            requestedDesignation = "Lab Technician",
            maxUses = 2,
            expiresInDays = 7,
        });
        var staffInvite = await staffInviteResp.Content.ReadFromJsonAsync<JsonElement>();
        var staffToken = staffInvite.GetProperty("token").GetString()!;
        var staffInviteId = staffInvite.GetProperty("id").GetString()!;

        var staffReg = await PostCsrfAsync(staffClient, "/api/invitations/register/staff", new
        {
            token = staffToken,
            fullName = "Vikram Kulkarni",
            employeeId = "TECH-101",
            email = "vikram.tech@i2it.edu.in",
            mobileNumber = "9822001122",
            departmentId = "DEPT-COMP",
            requestedDesignation = "Lab Technician",
            username = "vikram.tech",
            password = "StaffPass123",
            confirmPassword = "StaffPass123",
        });
        Assert.Equal(HttpStatusCode.OK, staffReg.StatusCode);

        // Duplicate employee ID rejected
        var dupEmpReg = await PostCsrfAsync(staffClient, "/api/invitations/register/staff", new
        {
            token = staffToken,
            fullName = "Duplicate Emp",
            employeeId = "TECH-101",
            email = "dup@i2it.edu.in",
            mobileNumber = "9822001123",
            departmentId = "DEPT-COMP",
            requestedDesignation = "Lab Technician",
            username = "dup.tech",
            password = "StaffPass123",
            confirmPassword = "StaffPass123",
        });
        Assert.Equal(HttpStatusCode.Conflict, dupEmpReg.StatusCode);

        // Revoke remaining uses on staff invitation and verify revoked invite rejects further attempts
        await PostCsrfAsync(adminClient, $"/api/invitations/{staffInviteId}/revoke", new { });
        var revokedAttempt = await anonClient.GetAsync($"/api/invitations/validate?token={Uri.EscapeDataString(staffToken)}");
        Assert.Equal(HttpStatusCode.BadRequest, revokedAttempt.StatusCode);

        var staffUsers = await adminClient.GetFromJsonAsync<JsonElement[]>("/api/users?roleType=OperationsStaff");
        var vikramId = staffUsers!.First(u => u.GetProperty("username").GetString() == "vikram.tech").GetProperty("id").GetString()!;

        // Approve Vikram with labs.view + pcs.status ONLY for CSE-L1 (no CSE-L2, no Server Room!)
        var approveStaffResp = await PostCsrfAsync(adminClient, $"/api/users/{vikramId}/approve", new
        {
            assignedDesignation = "Lab Technician",
            permissionCodes = new[] { "labs.view", "pcs.status", "tickets.view", "tickets.update", "tickets.resolve", "schedules.view" },
            resourceAssignments = new[]
            {
                new { resourceType = "Laboratory", resourceId = "CSE-L1" },
            },
            note = "Assigned CSE Lab 1 only",
        });
        Assert.Equal(HttpStatusCode.OK, approveStaffResp.StatusCode);

        var staffLogin = await PostCsrfAsync(staffClient, "/api/auth/login", new
        {
            identifier = "vikram.tech",
            password = "StaffPass123",
            expectedPortalRole = "OperationsStaff",
        });
        Assert.Equal(HttpStatusCode.OK, staffLogin.StatusCode);

        // Authorized lab CSE-L1 succeeds (200), unauthorized lab CSE-L2 & server SRV-01 return 403 Forbidden!
        Assert.Equal(HttpStatusCode.OK, (await staffClient.GetAsync("/api/ops/labs/CSE-L1")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await staffClient.GetAsync("/api/ops/labs/CSE-L2")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await staffClient.GetAsync("/api/ops/servers/SRV-01")).StatusCode);

        // Scoped staff status update on CSE-L1-PC-01 allowed (200); on CSE-L2-PC-01 denied (403)
        var okPcPatch = await PatchCsrfAsync(staffClient, "/api/ops/labs/CSE-L1/pcs/CSE-L1-PC-01/status", new { status = "Needs check", remarks = "Verified fan noise" });
        Assert.Equal(HttpStatusCode.OK, okPcPatch.StatusCode);
        var forbiddenPcPatch = await PatchCsrfAsync(staffClient, "/api/ops/labs/CSE-L2/pcs/CSE-L2-PC-01/status", new { status = "Offline", remarks = "Tamper" });
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenPcPatch.StatusCode);

        // 12. Ticket creation + Admin assignment to Vikram + resolution
        var ticketCreateResp = await PostCsrfAsync(userClient, "/api/ops/tickets", new
        {
            title = "Monitor cable loose on Seat 1",
            description = "Flickers when touched",
            category = "Monitor problem",
            labId = "CSE-L1",
            computerId = "CSE-L1-PC-01",
            computerSeat = 1,
            severity = "Medium",
        });
        Assert.Equal(HttpStatusCode.OK, ticketCreateResp.StatusCode);
        var ticketId = (await ticketCreateResp.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;

        await PostCsrfAsync(adminClient, $"/api/ops/tickets/{ticketId}/assign", new { assigneeUserId = vikramId });
        var resolveResp = await PatchCsrfAsync(staffClient, $"/api/ops/tickets/{ticketId}/status", new
        {
            toStatus = "Resolved",
            resolutionDescription = "Tightened HDMI connector",
        });
        Assert.Equal(HttpStatusCode.OK, resolveResp.StatusCode);

        // 13. Session revocation & suspended user block: Admin suspends Vikram -> Vikram's active cookie session is rejected immediately (401)!
        var suspendResp = await PostCsrfAsync(adminClient, $"/api/users/{vikramId}/suspend", new { reason = "Contract audit" });
        Assert.Equal(HttpStatusCode.OK, suspendResp.StatusCode);

        var revokedSessionProbe = await staffClient.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, revokedSessionProbe.StatusCode);

        var suspendedLogin = await PostCsrfAsync(staffClient, "/api/auth/login", new
        {
            identifier = "vikram.tech",
            password = "StaffPass123",
        });
        Assert.Equal(HttpStatusCode.Forbidden, suspendedLogin.StatusCode);
    }

    [Fact]
    public async Task Security_Checks_Expired_Invitation_And_Last_Admin_Protection()
    {
        using var adminClient = CreateCookieClient();
        using var anonClient = CreateCookieClient();

        await EnsureAdminExistsAsync(adminClient);

        // Cannot suspend the last active Administrator
        var admins = await adminClient.GetFromJsonAsync<JsonElement[]>("/api/users?roleType=Admin");
        var adminId = admins![0].GetProperty("id").GetString()!;
        var suspendLastAdmin = await PostCsrfAsync(adminClient, $"/api/users/{adminId}/suspend", new { reason = "Self suspend test" });
        Assert.Equal(HttpStatusCode.Conflict, suspendLastAdmin.StatusCode);

        // Create invite and immediately expire it -> validation & registration fail cleanly
        var invResp = await PostCsrfAsync(adminClient, "/api/invitations", new
        {
            roleType = "Faculty",
            maxUses = 1,
            expiresInDays = 7,
        });
        var inv = await invResp.Content.ReadFromJsonAsync<JsonElement>();
        var invId = inv.GetProperty("id").GetString()!;
        var token = inv.GetProperty("token").GetString()!;

        await PostCsrfAsync(adminClient, $"/api/invitations/{invId}/expire", new { });
        var validateResp = await anonClient.GetAsync($"/api/invitations/validate?token={Uri.EscapeDataString(token)}");
        Assert.Equal(HttpStatusCode.BadRequest, validateResp.StatusCode);
    }
}
