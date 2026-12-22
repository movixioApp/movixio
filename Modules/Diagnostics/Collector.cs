using Newtonsoft.Json;
using Shared.Services;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Diagnostics;

/// <summary>What leaves this server. PRIVACY.md lists these fields: a new one goes there first.</summary>
public class Report
{
    public int v { get; set; } = 1;
    public string install { get; set; }
    public string version { get; set; }
    public string os { get; set; }
    public string arch { get; set; }
    public int cpus { get; set; }
    public long ram_mb { get; set; }
    public long uptime_min { get; set; }
    public List<ErrorItem> errors { get; set; }
}

public class ErrorItem
{
    public string type { get; set; }
    public string inner { get; set; }
    public string source { get; set; }
    public List<string> stack { get; set; }
    public int count { get; set; }
}

/// <summary>
/// Counts this server's unhandled errors and sends them once an hour when Diagnostics.enable is on. An error is its
/// type and the names of the methods it went through. Its message is never taken: messages carry addresses, titles,
/// tokens and file paths. No request, viewer, account or setting is read here.
/// </summary>
public static class Collector
{
    const int MaxErrors = 50, MaxFrames = 20;

    static readonly object sync = new();
    static readonly Dictionary<string, ErrorItem> errors = new();
    static IDisposable listeners;
    static Timer timer;
    static int sending;

    public static void Start()
    {
        AppDomain.CurrentDomain.UnhandledException += OnUnhandled;
        TaskScheduler.UnobservedTaskException += OnUnobserved;
        listeners = DiagnosticListener.AllListeners.Subscribe(new ListenerObserver());
        Schedule();
    }

    public static void Stop()
    {
        AppDomain.CurrentDomain.UnhandledException -= OnUnhandled;
        TaskScheduler.UnobservedTaskException -= OnUnobserved;
        listeners?.Dispose();
        ListenerObserver.Release();
        timer?.Dispose();
    }

    static void Schedule()
    {
        var period = TimeSpan.FromMinutes(Math.Clamp(ModInit.conf.interval, 5, 1440));
        timer = new Timer(_ => _ = Send(), null, period, period);
    }

    static void OnUnhandled(object sender, UnhandledExceptionEventArgs e) => Add(e.ExceptionObject as Exception, "process");

    static void OnUnobserved(object sender, UnobservedTaskExceptionEventArgs e) => Add(e.Exception?.GetBaseException(), "task");

    public static void Add(Exception ex, string source)
    {
        // a viewer who closed the page is not an error
        if (!ModInit.conf.enable || ex == null || ex is OperationCanceledException)
            return;

        try
        {
            var item = Describe(ex, source);
            string key = item.type + "|" + item.stack.FirstOrDefault() + "|" + source;

            lock (sync)
            {
                if (errors.TryGetValue(key, out var same))
                    same.count++;
                else if (errors.Count < MaxErrors)
                    errors[key] = item;
            }
        }
        catch { }
    }

    public static ErrorItem Describe(Exception ex, string source) => new()
    {
        type = ex.GetType().FullName,
        inner = ex.InnerException?.GetType().FullName,
        source = source,
        count = 1,
        stack = new StackTrace(ex, false).GetFrames()
            .Select(f => f?.GetMethod())
            .Where(m => m != null)
            .Select(m => (m.DeclaringType?.FullName ?? "?") + "." + m.Name)
            .Take(MaxFrames)
            .ToList()
    };

    public static Report Build(List<ErrorItem> list)
    {
        var asm = Assembly.GetEntryAssembly();
        return new Report
        {
            install = ModInit.conf.install_id,
            version = asm?.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion,
            os = RuntimeInformation.OSDescription,
            arch = RuntimeInformation.OSArchitecture.ToString(),
            cpus = Environment.ProcessorCount,
            ram_mb = GC.GetGCMemoryInfo().TotalAvailableMemoryBytes / 1048576,
            uptime_min = (long)(DateTime.Now - Process.GetCurrentProcess().StartTime).TotalMinutes,
            errors = list
        };
    }

    static async Task Send()
    {
        if (!ModInit.conf.enable || string.IsNullOrEmpty(ModInit.conf.endpoint) || Interlocked.Exchange(ref sending, 1) == 1)
            return;

        try
        {
            List<ErrorItem> list;
            lock (sync)
            {
                if (errors.Count == 0)
                    return;

                list = errors.Values.ToList();
                errors.Clear();
            }

            string json = JsonConvert.SerializeObject(Build(list), Formatting.Indented);

            // the owner can read exactly what was sent
            Directory.CreateDirectory(Inbox.Folder);
            await File.WriteAllTextAsync(Path.Combine(Inbox.Folder, "last-report.json"), json).ConfigureAwait(false);

            // not delivered = dropped: a report is not worth a queue
            using var content = new StringContent(json, Encoding.UTF8, "application/json");
            await Http.Post(ModInit.conf.endpoint, content, timeoutSeconds: 15).ConfigureAwait(false);
        }
        catch { }
        finally
        {
            Interlocked.Exchange(ref sending, 0);
        }
    }

    /// <summary>ASP.NET Core tells its DiagnosticListener about each exception a request ended with.</summary>
    class ListenerObserver : IObserver<DiagnosticListener>, IObserver<KeyValuePair<string, object>>
    {
        const string Handled = "Microsoft.AspNetCore.Diagnostics.HandledException";
        const string Unhandled = "Microsoft.AspNetCore.Diagnostics.UnhandledException";

        static readonly List<IDisposable> subscriptions = new();

        public static void Release()
        {
            lock (subscriptions)
            {
                subscriptions.ForEach(s => s.Dispose());
                subscriptions.Clear();
            }
        }

        public void OnNext(DiagnosticListener listener)
        {
            if (listener.Name != "Microsoft.AspNetCore")
                return;

            lock (subscriptions)
                subscriptions.Add(listener.Subscribe(this, name => name == Handled || name == Unhandled));
        }

        public void OnNext(KeyValuePair<string, object> e)
        {
            try
            {
                Add(e.Value?.GetType().GetProperty("exception")?.GetValue(e.Value) as Exception, "request");
            }
            catch { }
        }

        public void OnCompleted() { }
        public void OnError(Exception error) { }
    }
}
