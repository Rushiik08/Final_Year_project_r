using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace I2ITCampus.Api.Data;

public class CampusDbContextFactory : IDesignTimeDbContextFactory<CampusDbContext>
{
    public CampusDbContext CreateDbContext(string[] args)
    {
        var optsBuilder = new DbContextOptionsBuilder<CampusDbContext>();
        var conn = Environment.GetEnvironmentVariable("I2IT_DB_CONNECTION")
            ?? "Server=.\\SQLEXPRESS;Database=I2ITCampusDb;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=true";
        optsBuilder.UseSqlServer(conn);
        return new CampusDbContext(optsBuilder.Options);
    }
}
