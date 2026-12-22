namespace Shared.Models.AppConf;

public class PgsqlConf
{
    /// <summary>
    /// Use PostgreSQL as the backing store for the local account / bookmarks / timecode / storage data.
    /// When false, modules fall back to their per-module SQLite files (database/*.sql).
    /// </summary>
    public bool enable { get; set; }

    /// <summary>
    /// Npgsql connection string, e.g. "Host=postgres;Port=5432;Database=lampac;Username=lampac;Password=&lt;password&gt;".
    /// Can also be supplied via the LAMPAC_PGSQL environment variable (env wins when set).
    /// </summary>
    public string connection { get; set; }
}
