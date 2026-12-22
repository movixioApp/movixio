using System;
using System.IO;
using System.Runtime.InteropServices;

namespace GStreamer.Services;

// Lampac's SQLite (libe_sqlite3.so from SQLitePCLRaw) and the system libsqlite3 are two builds of one API.
// souphttpsrc loads libsoup with RTLD_GLOBAL and libsoup brings the system copy along. From then on a call inside
// e_sqlite3 that is not bound yet (lazy PLT: sqlite3_changes -> sqlite3_changes64) lands in the system copy with an
// e_sqlite3 handle and jumps to NULL: Lampac died with SIGSEGV minutes after the first /gst/ playback (core dumps,
// 2026-12-16). Promoting the loaded e_sqlite3 into the global scope before any pipeline exists puts it ahead of the
// system copy, so every later lookup finds it first.
static class SqliteScope
{
    const int RTLD_LAZY = 0x1, RTLD_NOLOAD = 0x4, RTLD_GLOBAL = 0x100;

    [DllImport("libc.so.6")]
    static extern IntPtr dlopen(string file, int mode);

    public static void Pin()
    {
        if (!OperatingSystem.IsLinux())
            return;

        try
        {
            string path = LoadedPath();
            if (path == null && LoadThroughApp())
                path = LoadedPath();

            if (path != null && dlopen(path, RTLD_LAZY | RTLD_NOLOAD | RTLD_GLOBAL) != IntPtr.Zero)
                Console.WriteLine($"GStreamer: {path} pinned ahead of the system libsqlite3");
            else
                Console.WriteLine("GStreamer: libe_sqlite3 not pinned, souphttpsrc may crash SQLite");
        }
        catch (Exception ex)
        {
            Console.WriteLine($"GStreamer: libe_sqlite3 not pinned: {ex.Message}");
        }
    }

    static string LoadedPath()
    {
        foreach (string line in File.ReadLines("/proc/self/maps"))
        {
            if (line.EndsWith("/libe_sqlite3.so", StringComparison.Ordinal))
                return line.Substring(line.IndexOf('/'));
        }

        return null;
    }

    // Only the way the app itself loads it (SQLitePCLRaw): a copy opened by a path of our own would be one more SQLite.
    static bool LoadThroughApp()
    {
        var version = Type.GetType("SQLitePCL.raw, SQLitePCLRaw.core")?.GetMethod("sqlite3_libversion_number", Type.EmptyTypes);
        if (version == null)
            return false;

        try
        {
            version.Invoke(null, null);
        }
        catch
        {
            // no provider yet: the same init Microsoft.Data.Sqlite runs on its first connection
            Type.GetType("SQLitePCL.Batteries_V2, SQLitePCLRaw.batteries_v2")?.GetMethod("Init", Type.EmptyTypes)?.Invoke(null, null);
            version.Invoke(null, null);
        }

        return true;
    }
}
