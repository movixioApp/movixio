using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shared.Services;
using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.IO;

namespace UserAccount;

public class SqlContext : DbContext
{
    public static readonly string semaphoreKey = "UserAccount";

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
        {
            SharedDb.EnsureCreated(sqlDb);

            // schema evolution for DBs created before the Telegram columns existed
            SharedDb.EnsurePgColumns(sqlDb, "users",
                ("telegram_id", "text"),
                ("telegram_username", "text"));
        }
    }

    public DbSet<UserSqlModel> users { get; set; }

    public static void ConfiguringDbBuilder(DbContextOptionsBuilder optionsBuilder)
    {
        SharedDb.Configure(optionsBuilder, "database/UserAccount.sql");
    }

    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
    {
        ConfiguringDbBuilder(optionsBuilder);
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<UserSqlModel>()
                    .HasIndex(t => t.email)
                    .IsUnique();

        modelBuilder.Entity<UserSqlModel>()
                    .HasIndex(t => t.token)
                    .IsUnique();
    }
}


[Table("users")]
public class UserSqlModel
{
    [Key]
    public long Id { get; set; }

    /// <summary>Login e-mail, stored lower-cased. Unique.</summary>
    [Required]
    public string email { get; set; }

    /// <summary>PBKDF2 hash in "base64(salt):base64(hash)" form.</summary>
    [Required]
    public string password { get; set; }

    /// <summary>Opaque account token; becomes the client's user_uid. Unique.</summary>
    [Required]
    public string token { get; set; }

    /// <summary>Display name.</summary>
    public string name { get; set; }

    /// <summary>Telegram user id this account is linked to (null for email/password-only accounts).</summary>
    public string telegram_id { get; set; }

    /// <summary>Telegram @username at last login (informational).</summary>
    public string telegram_username { get; set; }

    /// <summary>Profiles as a JSON array (reserved for multi-profile support).</summary>
    public string profiles { get; set; }

    public DateTime created { get; set; }

    public DateTime updated { get; set; }
}
