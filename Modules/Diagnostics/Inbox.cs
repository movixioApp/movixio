using Newtonsoft.Json;
using System;
using System.IO;
using System.Threading;

namespace Diagnostics;

/// <summary>The accepted reports: one JSON line each, a file a day, gone after keep_days.</summary>
public static class Inbox
{
    const long MaxDayFile = 50 * 1024 * 1024;

    static readonly object sync = new();
    static Timer timer;

    public static string Folder => Path.Combine(AppContext.BaseDirectory, "database", "diagnostics");

    public static void Start() => timer = new Timer(_ => Cleanup(), null, TimeSpan.FromMinutes(1), TimeSpan.FromHours(12));

    public static void Stop() => timer?.Dispose();

    public static void Add(string ip, Report report)
    {
        string line = JsonConvert.SerializeObject(new { time = DateTime.UtcNow, ip, report });
        string file = Path.Combine(Folder, $"inbox-{DateTime.UtcNow:yyyy-MM-dd}.jsonl");

        lock (sync)
        {
            Directory.CreateDirectory(Folder);
            if (File.Exists(file) && new FileInfo(file).Length > MaxDayFile)
                return;

            File.AppendAllText(file, line + "\n");
        }
    }

    static void Cleanup()
    {
        try
        {
            if (!Directory.Exists(Folder))
                return;

            var old = DateTime.UtcNow.AddDays(-Math.Max(1, ModInit.conf.keep_days));
            foreach (string file in Directory.GetFiles(Folder, "inbox-*.jsonl"))
            {
                if (File.GetLastWriteTimeUtc(file) < old)
                    File.Delete(file);
            }
        }
        catch { }
    }
}
