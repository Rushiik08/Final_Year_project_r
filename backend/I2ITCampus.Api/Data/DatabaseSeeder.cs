using I2ITCampus.Api.Entities;
using I2ITCampus.Api.Security;
using I2ITCampus.Api.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace I2ITCampus.Api.Data;

public static class DatabaseSeeder
{
    public static async Task SeedStructuralMetadataAsync(IServiceProvider services)
    {
        var roleManager = services.GetRequiredService<RoleManager<IdentityRole>>();
        var db = services.GetRequiredService<CampusDbContext>();

        foreach (var role in CampusRoles.All)
        {
            if (!await roleManager.RoleExistsAsync(role))
            {
                await roleManager.CreateAsync(new IdentityRole(role));
            }
        }

        // Seed granular permissions catalog
        var existingPermCodes = await db.PermissionDefinitions
            .Select(p => p.Code)
            .ToListAsync();
        var permSet = existingPermCodes.ToHashSet(StringComparer.OrdinalIgnoreCase);

        foreach (var def in CampusPermissions.AllDefinitions)
        {
            if (!permSet.Contains(def.Code))
            {
                db.PermissionDefinitions.Add(new PermissionDefinition
                {
                    Code = def.Code,
                    Name = def.Name,
                    Category = def.Category,
                    Description = def.Description,
                });
            }
        }

        // Seed reusable Operations Staff designation templates
        if (!await db.PermissionTemplates.AnyAsync())
        {
            foreach (var tpl in CampusPermissions.DefaultTemplates)
            {
                db.PermissionTemplates.Add(new PermissionTemplate
                {
                    Name = tpl.Name,
                    Designation = tpl.Designation,
                    Description = tpl.Description,
                    PermissionCodesCsv = string.Join(",", tpl.Codes),
                });
            }
        }

        // Seed structural laboratories & workstations if empty (no fake personal user accounts)
        if (!await db.Laboratories.AnyAsync())
        {
            var labSpecs = new (string Id, string Name, string Dept, string Building, string Floor, int SubnetOctet, int Count, string? RoomRef, string MapPlace)[]
            {
                ("CSE-L1", "CSE Lab 1", "Computer Engineering", "Academic Building", "1st Floor", 1, 30, "1-cse-lab-1", "academic"),
                ("CSE-L2", "CSE Lab 2", "Computer Engineering", "Academic Building", "1st Floor", 2, 28, "1-cse-lab-2", "academic"),
                ("IT-L1", "IT Lab 1", "Information Technology", "Academic Building", "1st Floor", 3, 24, "1-it-lab-1", "academic"),
                ("ETC-L1", "E&TC Lab 1", "Electronics & Telecommunication", "Academic Building", "2nd Floor", 4, 28, "2-etc-lab-1", "academic"),
                ("ETC-L2", "E&TC Lab 2", "Electronics & Telecommunication", "Academic Building", "2nd Floor", 5, 24, "2-etc-lab-2", "academic"),
                ("PPCRC-RL", "Robotics Lab", "Research Centre", "PPCRC", "Ground Floor", 6, 20, null, "ppcrc"),
                ("PPCRC-IL", "Innovation Lab", "Research Centre", "PPCRC", "Ground Floor", 7, 18, null, "ppcrc"),
            };

            foreach (var spec in labSpecs)
            {
                var lab = new LaboratoryEntity
                {
                    Id = spec.Id,
                    Name = spec.Name,
                    Department = spec.Dept,
                    Building = spec.Building,
                    Floor = spec.Floor,
                    Capacity = spec.Count,
                    Subnet = $"10.12.{spec.SubnetOctet}.0/24",
                    Gateway = $"10.12.{spec.SubnetOctet}.1",
                    RoomRef = spec.RoomRef,
                    MapPlaceId = spec.MapPlace,
                    Description = $"{spec.Dept} laboratory ({spec.Building}, {spec.Floor}). Sample structural inventory.",
                    Status = "Active",
                };
                for (int i = 0; i < spec.Count; i++)
                {
                    lab.Workstations.Add(new WorkstationEntity
                    {
                        Id = $"{spec.Id}-PC-{i + 1:D2}",
                        LabId = spec.Id,
                        Hostname = $"I2IT-{spec.Id}-PC{i + 1:D2}",
                        Seat = i + 1,
                        Ip = $"10.12.{spec.SubnetOctet}.{101 + i}",
                        Status = i == 7 ? "Needs check" : "Available",
                        Remarks = "Structural seed record",
                    });
                }
                db.Laboratories.Add(lab);
            }
        }

        // Seed structural Server Room baseline if empty
        if (!await db.InfraNetworks.AnyAsync())
        {
            db.InfraNetworks.AddRange(
                new InfraNetworkEntity { Id = "NET-CORE", Name = "Core Backbone", Subnet = "10.12.0.0/24", Gateway = "10.12.0.1", VlanId = "VLAN 10", Description = "Core server and switch management network" },
                new InfraNetworkEntity { Id = "NET-LAB-CSE1", Name = "CSE Lab 1 LAN", Subnet = "10.12.1.0/24", Gateway = "10.12.1.1", VlanId = "VLAN 21", Description = "CSE Lab 1 segment" },
                new InfraNetworkEntity { Id = "NET-LAB-CSE2", Name = "CSE Lab 2 LAN", Subnet = "10.12.2.0/24", Gateway = "10.12.2.1", VlanId = "VLAN 22", Description = "CSE Lab 2 segment" }
            );
        }

        if (!await db.ServerRacks.AnyAsync())
        {
            db.ServerRacks.Add(new ServerRackEntity
            {
                Id = "RACK-01",
                Name = "Main Core Rack R1",
                Location = "Server Room · Ground Floor",
                TotalUnits = 42,
                Description = "Sample structural server rack",
                Status = "Active",
            });
        }

        if (!await db.Servers.AnyAsync())
        {
            db.Servers.AddRange(
                new ServerEntity
                {
                    Id = "SRV-01",
                    Name = "Campus Auth & Portal Host",
                    Hostname = "I2IT-SRV-01",
                    Ip = "10.12.0.10",
                    Type = "Authentication server",
                    RackId = "RACK-01",
                    RackStartUnit = 2,
                    RackHeight = 2,
                    NetworkId = "NET-CORE",
                    Status = "Operational",
                    Remarks = "Sample infrastructure record",
                },
                new ServerEntity
                {
                    Id = "SRV-02",
                    Name = "Academic File & DB Host",
                    Hostname = "I2IT-SRV-02",
                    Ip = "10.12.0.11",
                    Type = "Database server",
                    RackId = "RACK-01",
                    RackStartUnit = 5,
                    RackHeight = 2,
                    NetworkId = "NET-CORE",
                    Status = "Operational",
                    Remarks = "Sample infrastructure record",
                }
            );
        }

        if (!await db.NetworkDevices.AnyAsync())
        {
            db.NetworkDevices.AddRange(
                new NetworkDeviceEntity
                {
                    Id = "SW-CORE-01",
                    Name = "Core Layer-3 Switch",
                    Type = "Core switches",
                    Ip = "10.12.0.2",
                    TotalPorts = 24,
                    RackId = "RACK-01",
                    RackStartUnit = 20,
                    RackHeight = 1,
                    NetworkId = "NET-CORE",
                    VlanRef = "VLAN 10",
                    Status = "Operational",
                },
                new NetworkDeviceEntity
                {
                    Id = "SW-CSE1-01",
                    Name = "CSE Lab 1 Access Switch",
                    Type = "Access switches",
                    Ip = "10.12.0.21",
                    TotalPorts = 48,
                    RackId = "RACK-01",
                    RackStartUnit = 18,
                    RackHeight = 1,
                    NetworkId = "NET-CORE",
                    VlanRef = "VLAN 21",
                    Status = "Operational",
                }
            );
        }

        if (!await db.LabConnections.AnyAsync())
        {
            db.LabConnections.Add(new LabConnectionEntity
            {
                Id = "LC-CSE1",
                LabId = "CSE-L1",
                SwitchId = "SW-CSE1-01",
                NetworkId = "NET-LAB-CSE1",
                VlanRef = "VLAN 21",
                Port = "Gi1/0/1",
                ConnectionType = "Fiber Uplink",
                Status = "Active",
            });
        }

        if (!await db.InfraConnections.AnyAsync())
        {
            db.InfraConnections.Add(new InfraConnectionEntity
            {
                Id = "IC-01",
                SourceId = "SW-CORE-01",
                SourceKind = "device",
                TargetId = "SW-CSE1-01",
                TargetKind = "device",
                LinkType = "Fiber Uplink",
                Bandwidth = "10 Gbps",
                Status = "Active",
            });
        }

        if (!await db.OperationalSettings.AnyAsync(s => s.Key == "academic-config"))
        {
            db.OperationalSettings.Add(new OperationalSettingEntity
            {
                Key = "academic-config",
                JsonValue = OperationalValidationService.DefaultAcademicConfigJson,
                UpdatedAtUtc = DateTime.UtcNow,
            });
        }

        await db.SaveChangesAsync();
    }
}
