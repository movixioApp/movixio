using Shared.Services;
using Shared.Services.Hybrid;
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Threading.Tasks;

namespace Admin;

/// <summary>What lies on the disk: the caches and the free space.</summary>
public static class Storage
{
    public sealed class Part
    {
        public string id { get; set; }
        public long bytes { get; set; }
        public int files { get; set; }
    }

    // folder in cache/ → the row of the panel it belongs to; whatever is not here is «other»
    static readonly Dictionary<string, string> rows = new()
    {
        ["static"] = "answers", ["fdb"] = "sources", ["imgproxy"] = "images", ["img"] = "images", ["tmdb"] = "images", ["cub"] = "images",
        ["resume"] = "resume"
    };

    static readonly object sync = new();
    static List<Part> parts;
    static DateTime measured;
    static Task<List<Part>> running;

    public static Task<List<Part>> Cache()
    {
        lock (sync)
        {
            if (parts != null && DateTime.UtcNow - measured < TimeSpan.FromMinutes(2))
                return Task.FromResult(parts);

            // tens of thousands of files: one count at a time, however many tabs ask
            return running ??= Task.Run(() =>
            {
                try
                {
                    var fresh = Measure();
                    lock (sync) { parts = fresh; measured = DateTime.UtcNow; }
                    return fresh;
                }
                finally { lock (sync) running = null; }
            });
        }
    }

    static List<Part> Measure()
    {
        var sum = new Dictionary<string, Part>();
        foreach (string id in new[] { "answers", "images", "sources", "resume", "other" })
            sum[id] = new Part { id = id };

        if (Directory.Exists("cache"))
        {
            foreach (string dir in Directory.GetDirectories("cache"))
            {
                var part = sum[rows.GetValueOrDefault(Path.GetFileName(dir), "other")];
                foreach (var f in Files(dir))
                {
                    try { part.bytes += f.Length; if (part.id != "resume" || f.Extension == ".bin") part.files++; } catch { }   // deleted while we count
                }
            }
        }

        return sum.Values.ToList();
    }

    static IEnumerable<FileInfo> Files(string dir) => new DirectoryInfo(dir).EnumerateFiles("*", new EnumerationOptions
    {
        RecurseSubdirectories = true,
        IgnoreInaccessible = true,
        AttributesToSkip = FileAttributes.ReparsePoint
    });

    /// <summary>Only «answers», «images», «sources» and «resume»: they are downloaded again by themselves. The rest of the folder
    /// belongs to modules that are using it right now.</summary>
    public static int Clear(string id)
    {
        int removed = 0;

        if (id == "answers")
        {
            // The files are named first: an answer saved again meanwhile gets a new name and is not touched. Then the
            // server's own list (it is in Core, which modules do not reference), so that it never opens a deleted file.
            var old = Directory.Exists("cache/static") ? Files("cache/static").ToList() : [];
            var list = AppDomain.CurrentDomain.GetAssemblies().FirstOrDefault(a => a.GetName().Name == "Core")
                ?.GetType("Core.Middlewares.Staticache")?.GetField("cacheFiles")?.GetValue(null) as IDictionary;
            list?.Clear();
            foreach (var f in old)
                try { f.Delete(); removed++; } catch { }
        }
        else if (id == "sources")
        {
            // the same order; its two lists are private in Shared
            var old = Directory.Exists("cache/fdb") ? Files("cache/fdb").ToList() : [];
            foreach (string name in new[] { "tempDb", "cacheFiles" })
                (typeof(HybridFileCache).GetField(name, BindingFlags.NonPublic | BindingFlags.Static)?.GetValue(null) as IDictionary)?.Clear();
            foreach (var f in old)
                try { f.Delete(); removed++; } catch { }
        }
        else if (id == "images")
        {
            foreach (var row in rows.Where(r => r.Value == "images"))
            {
                string dir = Path.Combine("cache", row.Key);
                if (!Directory.Exists(dir))
                    continue;

                var watcher = new CacheFileWatcher(row.Key);
                foreach (var f in Files(dir))
                {
                    watcher.Remove(f.Name);   // from its list too; deletes the file when it lies where the list says
                    try { f.Delete(); removed++; } catch { }
                }
            }
        }

        else if (id == "resume" && Directory.Exists("cache/resume"))
        {
            // TorrServer/Resume.cs notices it by itself; what is being recorded now (.part) is left alone
            foreach (var f in Files("cache/resume").Where(f => f.Extension is ".bin" or ".json").ToList())
                try { f.Delete(); removed++; } catch { }
        }

        lock (sync) parts = null;
        return removed;
    }

    public static (long free, long total) Disk()
    {
        try
        {
            var d = new DriveInfo(Path.GetFullPath("database"));
            return (d.AvailableFreeSpace, d.TotalSize);
        }
        catch { return default; }
    }
}
