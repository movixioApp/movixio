using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Newtonsoft.Json;
using Shared.Models.Base;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Admin;

/// <summary>
/// Counts what the server answers and who comes. One lock and plain numbers: nothing is written to the disk on the way
/// of a request, the file is saved every five minutes.
///
/// Visitors are told apart by a keyed hash of the id their app sends (the key is made here and never leaves the
/// server). Addresses, account names and what they watch are not kept.
/// </summary>
public static class Meter
{
    #region what is kept
    /// <summary>Upper edges of the answer time classes, ms; the last class is «longer».</summary>
    static readonly int[] edges = [10, 25, 50, 100, 200, 400, 800, 1500, 3000, 6000, 12000];

    /// <summary>One minute or one hour. Short names: there are thousands of these in the file.</summary>
    public sealed class Slot
    {
        public long t;                              // start, unix seconds
        public int r, e, l;                         // answers, errors, turned away for asking too often
        public int v, w;                            // visitors, of them watching
        public int[] h = new int[edges.Length + 1]; // answer times
        public float c, m;                          // processor and memory, %
        public long n;                              // bytes sent
        [JsonIgnore] public int samples;
    }

    /// <summary>One kind of request, or one source («src:zona»), for an hour or a day.</summary>
    public sealed class Tally
    {
        public int r, e, hit, miss;
        public int[] h = new int[edges.Length + 1];

        public void Add(Tally o)
        {
            r += o.r; e += o.e; hit += o.hit; miss += o.miss;
            for (int i = 0; i < h.Length; i++) h[i] += o.h[i];
        }
    }

    public sealed class Period
    {
        public long t;
        public Dictionary<string, Tally> k = new();
    }

    public sealed class Day
    {
        public string d;                            // 2026-12-27, the server's time
        public Dictionary<string, string> v = new(); // visitor → "tv RU"
        public HashSet<string> w = new();           // of them watched something
    }

    public sealed class Fault
    {
        public string key, kind, path, text;
        public int status, count;
        public long first, last;
    }

    sealed class Book
    {
        public List<Slot> minutes = new(), hours = new();
        public List<Period> kindHours = new(), kindDays = new();
        public List<Day> days = new();
        public List<Fault> faults = new();
    }

    const int maxVisitors = 50_000, maxFaults = 200;
    static readonly object sync = new();
    static Book book = new();
    static byte[] salt;

    static readonly Dictionary<string, (long seen, string about)> online = new();
    static readonly Dictionary<string, long> watching = new();
    static readonly HashSet<string> hourVisitors = new(), hourWatchers = new();

    static string FilePath => Path.Combine(ModInit.Folder, "stats.json");
    static long Now => DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    #endregion

    #region a request
    sealed class Clock { public long start, first; }

    public static Task Handle(HttpContext ctx, RequestDelegate next)
    {
        string path = ctx.Request.Path.Value;

        // the socket lives as long as the page, /version is the health check, the panel is not a visitor
        if (!ModInit.conf.enable || Starts(path, "/nws") || Starts(path, "/version") || IsPanel(path))
            return next(ctx);

        return Measure(ctx, next, path);
    }

    static async Task Measure(HttpContext ctx, RequestDelegate next, string path)
    {
        var clock = new Clock { start = Stopwatch.GetTimestamp() };
        ctx.Response.OnStarting(static c => { ((Clock)c).first = Stopwatch.GetTimestamp(); return Task.CompletedTask; }, clock);

        Exception thrown = null;
        try { await next(ctx); }
        catch (Exception ex) { thrown = ex; throw; }
        finally
        {
            try { Record(ctx, path, clock, thrown); } catch { }
        }
    }

    static void Record(HttpContext ctx, string path, Clock clock, Exception thrown)
    {
        var who = ctx.Features.Get<RequestModel>();
        if (who?.IsLocalRequest == true)   // the server asking itself
            return;

        long end = clock.first == 0 ? Stopwatch.GetTimestamp() : clock.first;
        double ms = (end - clock.start) * 1000d / Stopwatch.Frequency;
        int status = thrown == null ? ctx.Response.StatusCode : 500;
        bool left = ctx.RequestAborted.IsCancellationRequested;   // closed the page or moved on: nobody's fault

        var failure = ctx.Features.Get<IExceptionHandlerPathFeature>();
        if (failure?.Path != null)
            path = failure.Path;

        string kind = Kind(path);
        string source = kind == "sources" ? Source(path) : null;

        // a source answers 503 when it has no such film as well as when its site is down
        bool error = status >= 500 && !left && !(kind == "sources" && status == 503);
        int hit = Hit(ctx.Response.Headers);
        int bucket = Bucket(ms);

        string visitor = who != null && !string.IsNullOrEmpty(who.user_uid) ? Hash(who.user_uid) : null;
        bool plays = visitor != null && status < 400 && Starts(path, "/timecode/add");
        string about = null;
        if (visitor != null)
        {
            bool known;
            lock (sync) known = online.ContainsKey(visitor);
            if (!known) about = $"{Device(who.UserAgent)} {who.Country}".Trim();   // the country is looked up in a file
        }

        long now = Now;
        lock (sync)
        {
            foreach (var slot in new[] { Minute(now), Hour(now) })
            {
                slot.r++;
                if (error) slot.e++;
                if (status == 429) slot.l++;
                if (!left) slot.h[bucket]++;
            }

            Count(kind);
            if (source != null)
                Count("src:" + source);

            if (error)
                Remember(kind, path, status, failure?.Error ?? thrown, failure?.Endpoint ?? ctx.GetEndpoint(), now);

            if (visitor != null)
                Visit(visitor, about, plays, now);
        }

        void Count(string key)
        {
            foreach (var p in new[] { At(book.kindHours, now / 3600 * 3600), At(book.kindDays, Today()) })
            {
                if (!p.k.TryGetValue(key, out var t))
                    p.k[key] = t = new Tally();
                t.r++;
                // for a source this is «found nothing or did not answer»
                if (key.StartsWith("src:") ? status >= 400 : error) t.e++;
                if (hit == 1) t.hit++; else if (hit == 0) t.miss++;
                if (!left) t.h[bucket]++;
            }
        }
    }

    static void Visit(string id, string about, bool plays, long now)
    {
        about ??= online.TryGetValue(id, out var was) ? was.about : "pc";
        online[id] = (now, about);
        hourVisitors.Add(id);

        var day = DayOf(DateTime.Now);
        if (day.v.Count < maxVisitors || day.v.ContainsKey(id))
            day.v[id] = about;

        if (plays)
        {
            watching[id] = now;
            hourWatchers.Add(id);
            day.w.Add(id);
        }
    }

    static void Remember(string kind, string path, int status, Exception ex, Endpoint endpoint, long now)
    {
        // the route («/lite/zona/{action}») joins equal failures; without one, the first two folders are enough
        string route = (endpoint as RouteEndpoint)?.RoutePattern.RawText;
        path = !string.IsNullOrEmpty(route) ? "/" + route.TrimStart('/') : string.Join('/', path.Split('/').Take(3));
        if (path.Length > 90)
            path = path[..90];

        string text = ex == null ? null : $"{ex.GetType().Name}: {Clean(ex.Message)}";
        string key = $"{status} {path} {ex?.GetType().Name}";

        var f = book.faults.FirstOrDefault(i => i.key == key);
        if (f == null)
        {
            if (book.faults.Count >= maxFaults)
                book.faults.Remove(book.faults.MinBy(i => i.last));
            book.faults.Add(f = new Fault { key = key, first = now });
        }

        f.kind = kind; f.path = path; f.status = status; f.text = text; f.last = now; f.count++;
    }

    /// <summary>Messages quote addresses, and those carry keys and accounts after «?».</summary>
    static string Clean(string s)
    {
        s = Regex.Replace(s ?? "", @"\?[^\s'""]+", "?…");
        s = Regex.Replace(s, @"[A-Za-z0-9_\-+/=]{24,}", "…");
        s = Regex.Replace(s, @"\s+", " ").Trim();
        return s.Length > 200 ? s[..200] + "…" : s;
    }
    #endregion

    #region what kind of request it is
    static bool Starts(string path, string with) => path.StartsWith(with, StringComparison.OrdinalIgnoreCase);
    static bool IsPanel(string path) => Starts(path, "/admin") && (path.Length == 6 || path[6] == '/');

    static readonly (string start, string kind)[] kinds =
    [
        ("/tmdb/img", "images"), ("/imgproxy", "images"), ("/proxyimg", "images"),
        ("/tmdb", "catalog"), ("/cub", "catalog"),
        ("/lite", "sources"),
        ("/ts", "torrents"), ("/jacred", "torrents"), ("/api/v2.0", "torrents"), ("/api/v1.0", "torrents"), ("/autosearch", "torrents"),
        ("/proxy", "video"), ("/gst", "video"), ("/abr", "video"), ("/dl", "video"), ("/transcoding", "video"),
        ("/timecode", "accounts"), ("/bookmark", "accounts"), ("/storage", "accounts"), ("/sync", "accounts"), ("/users", "accounts"), ("/user", "accounts"), ("/lparty", "accounts"),
        ("/lampa", "site")
    ];

    static string Kind(string path)
    {
        if (path.Length < 2)
            return "site";

        foreach (var (start, kind) in kinds)
            if (Starts(path, start))
                return kind;

        // «/online.js», «/lampainit.js», «/favicon.ico»: files of the site
        return path.LastIndexOf('/') == 0 && path.Contains('.') ? "site" : "other";
    }

    /// <summary>"/lite/zona" → "Zona"; anything deeper is a stream of an already found film. Only names the server knows:
    /// strangers try all kinds of addresses.</summary>
    static string Source(string path)
    {
        string name = path.Length > 6 ? path[6..] : "";
        return name.Length < 40 ? Settings.SourceKey(name) : null;
    }

    static int Hit(IHeaderDictionary headers)
    {
        string s = headers["X-StatiCache-Status"].ToString();
        if (s.Length == 0) s = headers["X-Cache-Status"].ToString();
        return s.Length == 0 ? -1 : s.StartsWith("HIT", StringComparison.OrdinalIgnoreCase) ? 1 : 0;
    }

    static string Device(string ua)
    {
        ua ??= "";
        bool Has(string s) => ua.Contains(s, StringComparison.OrdinalIgnoreCase);

        if (Has("SmartTV") || Has("SMART-TV") || Has("Tizen") || Has("Web0S") || Has("webOS") || Has("Android TV") || Has("AFT")
            || Has("BRAVIA") || Has("AppleTV") || Has("tvOS") || Has("NetCast") || Has("HbbTV") || Has("TV Box") || Has("MiTV") || Has("lampa_client"))
            return "tv";
        if (Has("iPad") || (Has("Android") && !Has("Mobile")))
            return "tablet";
        if (Has("iPhone") || Has("Android") || Has("Mobile"))
            return "phone";
        return "pc";
    }

    static string Hash(string uid)
        => Convert.ToHexString(HMACSHA256.HashData(salt, Encoding.UTF8.GetBytes(uid)), 0, 6).ToLowerInvariant();

    static int Bucket(double ms)
    {
        int i = 0;
        while (i < edges.Length && ms > edges[i]) i++;
        return i;
    }

    /// <summary>The time half (or 95 %) of the answers fit in, ms.</summary>
    public static int Percentile(int[] h, double share)
    {
        long all = h.Sum(i => (long)i);
        if (all == 0)
            return 0;

        double left = all * share;
        for (int i = 0; i < h.Length; i++)
        {
            if (left <= h[i])
            {
                double from = i == 0 ? 0 : edges[i - 1], to = i < edges.Length ? edges[i] : edges[^1] * 2;
                return (int)Math.Round(from + (to - from) * (left / h[i]));
            }
            left -= h[i];
        }
        return edges[^1];
    }
    #endregion

    #region time
    static Slot Minute(long now) => At(book.minutes, now / 60 * 60);

    static Slot Hour(long now)
    {
        long t = now / 3600 * 3600;
        if (book.hours.Count == 0 || book.hours[^1].t != t)
        {
            hourVisitors.Clear();
            hourWatchers.Clear();
        }
        return At(book.hours, t);
    }

    static Slot At(List<Slot> list, long t)
    {
        // the last one but for the odd request that began before midnight
        if (list.Count == 0 || list[^1].t < t)
            list.Add(new Slot { t = t });
        return list[^1];
    }

    static Period At(List<Period> list, long t)
    {
        if (list.Count == 0 || list[^1].t < t)
            list.Add(new Period { t = t });
        return list[^1];
    }

    static long Today() => new DateTimeOffset(DateTime.Today).ToUnixTimeSeconds();

    static Day DayOf(DateTime date)
    {
        string d = date.ToString("yyyy-MM-dd");
        if (book.days.Count == 0 || string.CompareOrdinal(book.days[^1].d, d) < 0)
            book.days.Add(new Day { d = d });
        return book.days[^1];
    }

    /// <summary>Every ten seconds, with the machine's numbers: quiet minutes have to be in the picture too.</summary>
    public static void Sample(float cpu, float memory, long sent)
    {
        long now = Now;
        lock (sync)
        {
            foreach (var id in online.Where(i => now - i.Value.seen > 300).Select(i => i.Key).ToList())
                online.Remove(id);
            foreach (var id in watching.Where(i => now - i.Value > 180).Select(i => i.Key).ToList())
                watching.Remove(id);

            var minute = Minute(now);
            var hour = Hour(now);

            foreach (var slot in new[] { minute, hour })
            {
                slot.samples++;
                slot.c += (cpu - slot.c) / slot.samples;
                slot.m += (memory - slot.m) / slot.samples;
                slot.n += sent;
            }

            minute.v = Math.Max(minute.v, online.Count);
            minute.w = Math.Max(minute.w, watching.Count);
            hour.v = Math.Max(hour.v, hourVisitors.Count);
            hour.w = Math.Max(hour.w, hourWatchers.Count);
            DayOf(DateTime.Now);

            int keep = Math.Clamp(ModInit.conf.keep_days, 1, 400);
            book.minutes.RemoveAll(i => i.t < now - 86400 - 300);
            book.hours.RemoveAll(i => i.t < now - keep * 86400L);
            book.kindHours.RemoveAll(i => i.t < now - 86400 - 3600);
            book.kindDays.RemoveAll(i => i.t < now - keep * 86400L);
            book.faults.RemoveAll(i => i.last < now - 30 * 86400L);
            string oldest = DateTime.Now.AddDays(-keep).ToString("yyyy-MM-dd");
            book.days.RemoveAll(i => string.CompareOrdinal(i.d, oldest) < 0);
        }
    }
    #endregion

    #region the file
    public static void Load()
    {
        string key = Path.Combine(ModInit.Folder, "salt");
        if (File.Exists(key))
            salt = File.ReadAllBytes(key);
        if (salt == null || salt.Length < 16)
            File.WriteAllBytes(key, salt = RandomNumberGenerator.GetBytes(32));

        try
        {
            if (File.Exists(FilePath))
                book = JsonConvert.DeserializeObject<Book>(File.ReadAllText(FilePath)) ?? new Book();
        }
        catch { book = new Book(); }

        // averages of a period that is still going on continue from where they were
        foreach (var s in book.minutes.TakeLast(1).Concat(book.hours.TakeLast(1)))
            s.samples = 6;
    }

    public static void Save()
    {
        string json;
        lock (sync) json = JsonConvert.SerializeObject(book);

        string tmp = FilePath + ".tmp";
        File.WriteAllText(tmp, json);
        File.Move(tmp, FilePath, true);
    }

    public static void Reset()
    {
        lock (sync)
        {
            book = new Book();
            online.Clear(); watching.Clear(); hourVisitors.Clear(); hourWatchers.Clear();
        }
        Save();
    }
    #endregion

    #region answers for the panel
    public static object Now5()
    {
        lock (sync)
        {
            return new
            {
                online = online.Count,
                watching = watching.Count,
                devices = online.Values.GroupBy(i => i.about.Split(' ')[0]).ToDictionary(g => g.Key, g => g.Count())
            };
        }
    }

    /// <summary>The last hour, for the sentence at the top: errors out of answers.</summary>
    public static (int answers, int errors, int limited, int ms) LastHour()
    {
        long from = Now - 3600;
        lock (sync)
        {
            var h = new int[edges.Length + 1];
            int r = 0, e = 0, l = 0;
            foreach (var s in book.minutes)
            {
                if (s.t < from) continue;
                r += s.r; e += s.e; l += s.l;
                for (int i = 0; i < h.Length; i++) h[i] += s.h[i];
            }
            return (r, e, l, Percentile(h, .5));
        }
    }

    /// <summary>range: day (points of 5 minutes), week (hours), month (days).</summary>
    public static object Series(string range)
    {
        int step = range switch { "week" => 3600, "month" => 86400, _ => 300 };
        long now = Now;
        long shift = range == "month" ? (long)TimeZoneInfo.Local.GetUtcOffset(DateTime.Now).TotalSeconds : 0;
        long last = (now + shift) / step * step - shift;
        int count = range switch { "week" => 168, "month" => 30, _ => 288 };
        long from = last - (count - 1L) * step;

        lock (sync)
        {
            var groups = (range == "week" || range == "month" ? book.hours : book.minutes)
                .Where(i => i.t >= from).GroupBy(i => (i.t - from) / step).ToDictionary(g => (int)g.Key, g => g.ToList());

            // visitors of a day are counted once, so they come from the day and not from its hours
            var days = book.days.ToDictionary(i => i.d);

            var points = new List<object>(count);
            for (int i = 0; i < count; i++)
            {
                long t = from + i * (long)step;
                if (!groups.TryGetValue(i, out var g))
                {
                    points.Add(new { t });   // the server was off: a gap, not a zero
                    continue;
                }

                var h = new int[edges.Length + 1];
                foreach (var s in g)
                    for (int k = 0; k < h.Length; k++) h[k] += s.h[k];

                int v = g.Max(s => s.v), w = g.Max(s => s.w);
                if (range == "month" && days.TryGetValue(DateTimeOffset.FromUnixTimeSeconds(t).ToLocalTime().ToString("yyyy-MM-dd"), out var day))
                    (v, w) = (day.v.Count, day.w.Count);

                points.Add(new
                {
                    t, v, w,
                    r = g.Sum(s => s.r), e = g.Sum(s => s.e), l = g.Sum(s => s.l),
                    c = Math.Round(g.Average(s => s.c), 1), m = Math.Round(g.Average(s => s.m), 1),
                    n = g.Sum(s => s.n), ms = Percentile(h, .5)
                });
            }

            return new { step, points };
        }
    }

    public static object Visitors(string range)
    {
        int span = range switch { "week" => 7, "month" => 30, _ => 1 };
        lock (sync)
        {
            string from = DateTime.Now.AddDays(1 - span).ToString("yyyy-MM-dd");
            string before = DateTime.Now.AddDays(1 - 2 * span).ToString("yyyy-MM-dd");
            var known = new HashSet<string>();
            var all = new Dictionary<string, string>();
            var watched = new HashSet<string>();
            var previous = new HashSet<string>();
            var days = new List<object>();
            int fresh = 0;
            string month = DateTime.Now.AddDays(-29).ToString("yyyy-MM-dd");

            foreach (var d in book.days)
            {
                bool inside = string.CompareOrdinal(d.d, from) >= 0;
                int newcomers = 0;
                foreach (var (id, about) in d.v)
                {
                    if (known.Add(id)) newcomers++;
                    if (inside) all[id] = about;
                    else if (string.CompareOrdinal(d.d, before) >= 0) previous.Add(id);
                }
                if (inside) { fresh += newcomers; watched.UnionWith(d.w); }
                if (string.CompareOrdinal(d.d, month) >= 0)
                    days.Add(new { d = d.d, v = d.v.Count, w = d.w.Count, fresh = newcomers });
            }

            return new
            {
                total = all.Count,
                fresh,
                watched = watched.Count,
                // compared only with a period that was counted from its first day
                previous = book.days.Count > 0 && string.CompareOrdinal(book.days[0].d, before) <= 0 ? previous.Count : (int?)null,
                since = book.days.Count > 0 ? book.days[0].d : null,
                devices = all.Values.GroupBy(i => i.Split(' ')[0]).ToDictionary(g => g.Key, g => g.Count()),
                countries = all.Values.GroupBy(i => i.Contains(' ') ? i.Split(' ')[1] : "").OrderByDescending(g => g.Count())
                    .Select(g => new { code = g.Key, n = g.Count() }).ToList(),
                days
            };
        }
    }

    static Dictionary<string, Tally> Kinds(string range)
    {
        var sum = new Dictionary<string, Tally>();
        long from = range switch
        {
            "week" => Today() - 6 * 86400,
            "month" => Today() - 29 * 86400,
            _ => Now - 86400
        };
        foreach (var p in range is "week" or "month" ? book.kindDays : book.kindHours)
        {
            if (p.t < from - 3600) continue;
            foreach (var (key, t) in p.k)
            {
                if (!sum.TryGetValue(key, out var s)) sum[key] = s = new Tally();
                s.Add(t);
            }
        }
        return sum;
    }

    static object Row(string id, Tally t) => new
    {
        id, t.r, t.e,
        hit = t.hit + t.miss == 0 ? (double?)null : Math.Round(100d * t.hit / (t.hit + t.miss), 1),
        ms = Percentile(t.h, .5), slow = Percentile(t.h, .95)
    };

    public static object Requests(string range)
    {
        lock (sync)
        {
            var kinds = Kinds(range);
            return new
            {
                kinds = kinds.Where(i => !i.Key.StartsWith("src:")).OrderByDescending(i => i.Value.r).Select(i => Row(i.Key, i.Value)).ToList(),
                faults = book.faults.OrderByDescending(i => i.last).Take(100)
                    .Select(i => new { i.key, i.kind, i.path, i.status, i.text, i.count, i.first, i.last }).ToList()
            };
        }
    }

    public static Dictionary<string, object> Sources(string range)
    {
        lock (sync)
            return Kinds(range).Where(i => i.Key.StartsWith("src:")).ToDictionary(i => i.Key[4..], i => Row(i.Key[4..], i.Value));
    }

    /// <summary>How many answers did not have to be fetched from outside, %.</summary>
    public static object CacheHits()
    {
        lock (sync)
        {
            var k = Kinds("week");
            double? Share(params string[] ids)
            {
                int hit = 0, all = 0;
                foreach (string id in ids)
                    if (k.TryGetValue(id, out var t)) { hit += t.hit; all += t.hit + t.miss; }
                return all == 0 ? null : Math.Round(100d * hit / all, 1);
            }
            return new { answers = Share("catalog"), images = Share("images") };
        }
    }

    public static void ForgetFaults()
    {
        lock (sync) book.faults.Clear();
    }
    #endregion
}
