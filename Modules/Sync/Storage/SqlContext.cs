using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shared.Services;
using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.IO;

namespace Storage;

public class SqlContext : DbContext
{
    public static readonly string semaphoreKey = "Storage";

    public static IDbContextFactory<SqlContext> Factory { get; private set; }

    public static SqlContext Create()
    {
        if (Factory != null)
            return Factory.CreateDbContext();

        return new SqlContext();
    }

    public static void Initialization(IServiceProvider applicationServices)
    {
        Directory.CreateDirectory("database");

        Factory = applicationServices.GetService<IDbContextFactory<SqlContext>>();

        using (var sqlDb = new SqlContext())
            SharedDb.EnsureCreated(sqlDb);
    }

    public DbSet<StorageSqlModel> storages { get; set; }

    public static void ConfiguringDbBuilder(DbContextOptionsBuilder optionsBuilder)
    {
        SharedDb.Configure(optionsBuilder, "database/Storage.sql");
    }

    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
    {
        ConfiguringDbBuilder(optionsBuilder);
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<StorageSqlModel>()
                    .HasIndex(t => new { t.user, t.path, t.pathfile })
                    .IsUnique();
    }
}


[Table("storage")]
public class StorageSqlModel
{
    [Key]
    public long Id { get; set; }

    /// <summary>Account identity (requestInfo.user_uid) or a temp key.</summary>
    [Required]
    public string user { get; set; }

    /// <summary>Storage bucket (e.g. sync_view, favorite, temp) — sanitized [a-z0-9-].</summary>
    [Required]
    public string path { get; set; }

    /// <summary>Profile id (empty for the default profile).</summary>
    [Required]
    public string pathfile { get; set; }

    public string data { get; set; }

    public DateTime updated { get; set; }
}
