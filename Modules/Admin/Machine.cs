using System;
using System.Diagnostics;
using System.IO;
using System.Linq;

namespace Admin;

/// <summary>Processor, memory and network of the machine, read from /proc every ten seconds. On Windows (development)
/// only this program's own share is known.</summary>
public static class Machine
{
    static readonly bool proc = File.Exists("/proc/stat");
    static readonly DateTime started = Process.GetCurrentProcess().StartTime;

    static (long busy, long all) cpuWas;
    static long sentWas = -1;
    static float cpu, memory;
    static long used, total, sentPerSecond;
    static DateTime at;

    public static void Tick()
    {
        cpu = Cpu();
        (used, total) = Memory();
        memory = total > 0 ? 100f * used / total : 0;

        long sent = Sent(), delta = sentWas < 0 || sent < sentWas ? 0 : sent - sentWas;
        double seconds = at == default ? 10 : Math.Max(1, (DateTime.UtcNow - at).TotalSeconds);
        sentPerSecond = (long)(delta / seconds);
        sentWas = sent;
        at = DateTime.UtcNow;

        Meter.Sample(cpu, memory, delta);
    }

    public static object Current()
    {
        var disk = Storage.Disk();
        var self = Process.GetCurrentProcess();
        double? load = null;
        if (proc && File.Exists("/proc/loadavg"))
            load = double.Parse(File.ReadAllText("/proc/loadavg").Split(' ')[0], System.Globalization.CultureInfo.InvariantCulture);

        return new
        {
            cpu = Math.Round(cpu, 1),
            cores = Environment.ProcessorCount,
            load,
            memory = Math.Round(memory, 1), used, total,
            own = self.WorkingSet64,
            diskFree = disk.free, diskTotal = disk.total,
            sent = sentPerSecond,
            started = new DateTimeOffset(started).ToUnixTimeSeconds()
        };
    }

    static float Cpu()
    {
        long busy, all;
        if (proc)
        {
            // cpu  user nice system idle iowait irq softirq steal …
            var f = File.ReadLines("/proc/stat").First().Split(' ', StringSplitOptions.RemoveEmptyEntries).Skip(1).Take(8).Select(long.Parse).ToArray();
            all = f.Sum();
            busy = all - f[3] - f[4];
        }
        else
        {
            busy = Process.GetCurrentProcess().TotalProcessorTime.Ticks;
            all = Stopwatch.GetTimestamp() * TimeSpan.TicksPerSecond / Stopwatch.Frequency * Environment.ProcessorCount;
        }

        var was = cpuWas;
        cpuWas = (busy, all);
        return was.all == 0 || all <= was.all ? 0 : Math.Clamp(100f * (busy - was.busy) / (all - was.all), 0, 100);
    }

    static (long used, long total) Memory()
    {
        if (!proc)
        {
            var gc = GC.GetGCMemoryInfo();
            return (gc.MemoryLoadBytes, gc.TotalAvailableMemoryBytes);
        }

        long Value(string name) => long.Parse(File.ReadLines("/proc/meminfo").First(l => l.StartsWith(name)).Split(' ', StringSplitOptions.RemoveEmptyEntries)[1]) * 1024;
        long all = Value("MemTotal:");
        return (all - Value("MemAvailable:"), all);
    }

    static long Sent()
    {
        if (!proc)
            return 0;

        // face: |bytes packets errs drop fifo frame compressed multicast| bytes … — the ninth number is what was sent
        return File.ReadLines("/proc/net/dev").Skip(2).Select(l => l.Split(':'))
            .Where(p => p.Length == 2 && p[0].Trim() != "lo")
            .Sum(p => long.Parse(p[1].Split(' ', StringSplitOptions.RemoveEmptyEntries)[8]));
    }
}
