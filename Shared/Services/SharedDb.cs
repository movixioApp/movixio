using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using System;

namespace Shared.Services;

/// <summary>
/// Central DB-provider selection for the local-CUB modules (Sync bookmarks, TimeCode, Storage, Users).
///
/// All Npgsql-specific code lives here in Shared so that the dynamically-compiled modules stay
/// provider-agnostic — they only touch Microsoft.EntityFrameworkCore + this helper.
///
/// When PostgreSQL is enabled (CoreInit.conf.pgsql.enable or the LAMPAC_PGSQL env var) every module
/// context points at the same Postgres database; each context owns distinct tables (bookmarks,
/// timecodes, storage, users, …). Otherwise modules keep their per-file SQLite databases.
/// </summary>
public static class SharedDb
{
    public static string Connection
    {
        get
        {
            string env = Environment.GetEnvironmentVariable("LAMPAC_PGSQL");
            if (!string.IsNullOrWhiteSpace(env))
                return env;

            return CoreInit.conf?.pgsql?.connection;
        }
    }

    public static bool PgEnabled
    {
        get
        {
            var pg = CoreInit.conf?.pgsql;
            bool envSet = !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("LAMPAC_PGSQL"));
            bool flag = envSet || (pg != null && pg.enable);
            return flag && !string.IsNullOrWhiteSpace(Connection);
        }
    }

    /// <summary>
    /// Configure a module's DbContext options. Postgres when enabled, otherwise the module's SQLite file.
    /// </summary>
    /// <param name="sqliteDataSource">Relative SQLite file path used only in the fallback (SQLite) mode.</param>
    public static void Configure(DbContextOptionsBuilder optionsBuilder, string sqliteDataSource)
    {
        if (optionsBuilder.IsConfigured)
            return;

        if (PgEnabled)
        {
            optionsBuilder.UseNpgsql(Connection);
        }
        else
        {
            string conn = new SqliteConnectionStringBuilder
            {
                DataSource = sqliteDataSource,
                Cache = SqliteCacheMode.Shared,
                DefaultTimeout = 10,
                Pooling = true
            }.ToString();

            optionsBuilder.UseSqlite(conn);
        }

        optionsBuilder.UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking);
    }

    /// <summary>
    /// Idempotently create the tables for this context.
    /// SQLite: EnsureCreated (creates the file + schema).
    /// Postgres: the database is pre-provisioned by the server, so EnsureCreated would no-op; instead we
    /// create only this context's tables and swallow "table already exists" so multiple single-table
    /// contexts can share one database and restarts stay clean.
    /// </summary>
    public static void EnsureCreated(DbContext db)
    {
        if (!PgEnabled)
        {
            db.Database.EnsureCreated();
            return;
        }

        var creator = db.Database.GetService<IRelationalDatabaseCreator>();

        if (!creator.Exists())
        {
            // Server-side database missing — create database + this context's tables outright.
            db.Database.EnsureCreated();
            return;
        }

        try
        {
            creator.CreateTables();
        }
        catch (Exception ex) when (IsDuplicateTable(ex))
        {
            // Tables already present — nothing to do.
        }
    }

    /// <summary>
    /// Idempotently add columns to an existing table (schema evolution) on PostgreSQL.
    /// No-op on SQLite (fresh dev DBs get the columns from the model via EnsureCreated).
    /// Identifiers/types are hard-coded constants, never user input.
    /// </summary>
    public static void EnsurePgColumns(DbContext db, string table, params (string name, string typeSql)[] columns)
    {
        if (!PgEnabled)
            return;

        foreach (var (name, typeSql) in columns)
        {
            try
            {
                db.Database.ExecuteSqlRaw($"ALTER TABLE \"{table}\" ADD COLUMN IF NOT EXISTS \"{name}\" {typeSql};");
            }
            catch (Exception ex)
            {
                Serilog.Log.Error(ex, "{Class} {CatchId}", "SharedDb", "EnsurePgColumns");
            }
        }
    }

    static bool IsDuplicateTable(Exception ex)
    {
        for (var e = ex; e != null; e = e.InnerException)
        {
            if (e is PostgresException pg && pg.SqlState == PostgresErrorCodes.DuplicateTable)
                return true;
        }

        return false;
    }
}
