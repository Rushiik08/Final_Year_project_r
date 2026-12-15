using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace I2ITCampus.Api.Migrations
{
    /// <inheritdoc />
    public partial class Phase6OperationalPersistence : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Workstations_LabId_Seat",
                table: "Workstations");

            migrationBuilder.AddColumn<string>(
                name: "Status",
                table: "InfraNetworks",
                type: "nvarchar(24)",
                maxLength: 24,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SourcePort",
                table: "InfraConnections",
                type: "nvarchar(40)",
                maxLength: 40,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "TargetPort",
                table: "InfraConnections",
                type: "nvarchar(40)",
                maxLength: 40,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateIndex(
                name: "IX_Workstations_LabId_Seat",
                table: "Workstations",
                columns: new[] { "LabId", "Seat" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Workstations_LabId_Seat",
                table: "Workstations");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "InfraNetworks");

            migrationBuilder.DropColumn(
                name: "SourcePort",
                table: "InfraConnections");

            migrationBuilder.DropColumn(
                name: "TargetPort",
                table: "InfraConnections");

            migrationBuilder.CreateIndex(
                name: "IX_Workstations_LabId_Seat",
                table: "Workstations",
                columns: new[] { "LabId", "Seat" },
                unique: true);
        }
    }
}
