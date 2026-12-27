using Microsoft.EntityFrameworkCore;
using Shared.Services;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;

namespace Admin;

/// <summary>
/// The database: PostgreSQL, or a SQLite file for every module. The tables belong to their modules; here they are only
/// counted, and two of them are cleaned: the marks, which are a cache, and the places people stopped at, when the admin
/// has chosen a term for them.
/// </summary>
public static class Base
{
    // table → the module's SQLite file, for a server without PostgreSQL
    static readonly Dictionary<string, string> tables = new()
    {
        ["users"] = "UserAccount", ["bookmarks"] = "Sync", ["storage"] = "Storage", ["timecodes"] = "TimeCode", ["skipsegments"] = "SkipSegments"
    };

    public sealed class Db(string file) : DbContext
    {
        protected override void OnConfiguring(DbContextOptionsBuilder o) => SharedDb.Configure(o, file);
    }

    static string FileOf(string table) => $"database/{tables[table]}.sql";

    /// <summary>null when the module has not made its table: SQLite would create an empty file otherwise.</summary>
    public static Db Open(string table) => SharedDb.PgEnabled || File.Exists(FileOf(table)) ? new Db(FileOf(table)) : null;

    // names and conditions come from this file only; values are parameters
    static async Task<long> Number(DbContext db, string sql, params object[] values)
        => await db.Database.SqlQueryRaw<long>($"SELECT CAST(({sql}) AS BIGINT) AS \"Value\"", values).SingleAsync();

    static readonly int[] terms = [90, 180, 365];
    static object state;
    static DateTime counted;

    public static async Task<object> State()
    {
        if (state != null && DateTime.UtcNow - counted < TimeSpan.FromSeconds(30))
            return state;

        var list = new List<object>();
        long marks = 0, empty = 0;
        var older = new Dictionary<int, long>();

        foreach (string table in tables.Keys)
        {
            try
            {
                using var db = Open(table);
                if (db == null)
                    continue;

                long rows = await Number(db, $"SELECT COUNT(*) FROM {table}");
                long bytes = SharedDb.PgEnabled ? await Number(db, $"SELECT pg_total_relation_size('{table}')") : new FileInfo(FileOf(table)).Length;
                list.Add(new { id = table, rows, bytes });

                if (table == "skipsegments")
                    (marks, empty) = (rows, await Number(db, "SELECT COUNT(*) FROM skipsegments WHERE NOT found"));
                if (table == "timecodes")
                    foreach (int days in terms)
                        older[days] = await Number(db, "SELECT COUNT(*) FROM timecodes WHERE updated < {0}", DateTime.UtcNow.AddDays(-days));
            }
            catch { }   // the module is off, or its table has not been made yet
        }

        long size = 0;
        double? memory = null;
        if (SharedDb.PgEnabled)
        {
            try
            {
                using var db = new Db(null);
                size = await Number(db, "SELECT pg_database_size(current_database())");
                long hit = await Number(db, "SELECT COALESCE(SUM(heap_blks_hit), 0) FROM pg_statio_user_tables"), read = await Number(db, "SELECT COALESCE(SUM(heap_blks_read), 0) FROM pg_statio_user_tables");
                if (hit + read > 0)
                    memory = Math.Round(100d * hit / (hit + read), 2);
            }
            catch { }
        }

        counted = DateTime.UtcNow;
        return state = new { kind = SharedDb.PgEnabled ? "postgres" : "sqlite", size, memory, tables = list, marks = new { all = marks, empty }, older };
    }

    /// <summary>Where the intro and the credits are: asked for again when somebody plays the title.</summary>
    public static async Task<int> ClearMarks()
    {
        using var db = Open("skipsegments");
        int removed = db == null ? 0 : await db.Database.ExecuteSqlRawAsync("DELETE FROM skipsegments");
        state = null;
        return removed;
    }

    /// <summary>Every hour and right after the term was changed. 0 days: kept for good.</summary>
    public static async Task Keep()
    {
        int days = ModInit.conf.keep_positions;
        if (days < 30)
            return;

        using var db = Open("timecodes");
        if (db != null && await db.Database.ExecuteSqlRawAsync("DELETE FROM timecodes WHERE updated < {0}", DateTime.UtcNow.AddDays(-days)) > 0)
        {
            state = null;
            Films.Forget();
        }
    }

    /// <summary>Registered accounts, or null when this server has none (sign-in is off).</summary>
    public static async Task<int?> Accounts()
    {
        try
        {
            using var db = Open("users");
            return db == null ? null : (int)await Number(db, "SELECT COUNT(*) FROM users");
        }
        catch { return null; }
    }
}
