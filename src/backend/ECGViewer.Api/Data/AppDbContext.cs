using Microsoft.EntityFrameworkCore;

namespace ECGViewer.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Study> Studies => Set<Study>();
}
