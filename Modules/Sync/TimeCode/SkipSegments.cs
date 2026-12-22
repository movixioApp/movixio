using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Shared.Models.Base;
using Shared.Services;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace TimeCode;

// Where to skip in a film or an episode: the intro, the recap, the credits and the next-episode preview.
// Several public databases know about it, each about different titles, so every one that applies is asked
// and the answers are merged:
//   TheIntroDB  api.theintrodb.org/v4/media   films + series, by TMDB (or IMDb) id
//   SkipDB      api.skipdb.tv/api/segments    films + series, by IMDb id, with a confidence
//   IntroDB     api.introdb.app/segments      series only, by IMDb id (+ where a post-credits scene starts)
//   AniSkip     api.aniskip.com/v2/skip-times anime, by MyAnimeList id (TMDB -> MAL from Fribb/anime-lists)
// The merged answer and every source's own reply are kept in the database for good: a title is fetched once,
// an empty one is asked again a day later, a found one is re-checked in the background once a month.

/// <summary>init.conf "introskip". The keys are the owner's personal ones: they stay on the server, never in a reply.</summary>
public class SkipConf
{
    public bool enable { get; set; } = true;
    public string theintrodb_key { get; set; } = "";
    public string skipdb_key { get; set; } = "";
    public bool aniskip { get; set; } = true;
    /// <summary>After an episode is asked for, fetch the next one in the background.</summary>
    public bool prefetch_next { get; set; } = true;
    public int recheck_empty_hours { get; set; } = 24;
    public int refresh_days { get; set; } = 30;
}

public class SkipContext : DbContext
{
    public static IDbContextFactory<SkipContext> Factory { get; private set; }

    public static SkipContext Create() => Factory != null ? Factory.CreateDbContext() : new SkipContext();

    public static void Initialization(IServiceProvider applicationServices)
    {
        Directory.CreateDirectory("database");
        Factory = applicationServices.GetService<IDbContextFactory<SkipContext>>();

        using (var db = new SkipContext())
            SharedDb.EnsureCreated(db);
    }

    public DbSet<SkipRow> skipsegments { get; set; }

    public static void ConfiguringDbBuilder(DbContextOptionsBuilder optionsBuilder)
    {
        SharedDb.Configure(optionsBuilder, "database/SkipSegments.sql");
    }

    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
    {
        ConfiguringDbBuilder(optionsBuilder);
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<SkipRow>().HasIndex(t => t.key).IsUnique();
    }
}

public class SkipRow
{
    [Key]
    public long Id { get; set; }

    /// <summary>"tv:tmdb1399:1:1", "movie:tmdb27205", "tv:tt0944947:1:1" when no TMDB id came.</summary>
    [Required]
    public string key { get; set; }

    /// <summary>The merged answer, as the player gets it.</summary>
    public string data { get; set; }

    /// <summary>Every source's own reply ({source: {status, body}}), kept as it came.</summary>
    public string raw { get; set; }

    public bool found { get; set; }

    /// <summary>Some source did not answer (timeout, 5xx, 429): the next look comes sooner.</summary>
    public bool partial { get; set; }

    public DateTime created { get; set; }

    /// <summary>When the marks last changed.</summary>
    public DateTime updated { get; set; }

    /// <summary>When the sources were last asked.</summary>
    public DateTime @checked { get; set; }
}

public class SkipQuery
{
    public string imdb;
    public long tmdb;
    public int season, episode;

    public bool Tv => season > 0 && episode > 0;

    public string Key => Tv
        ? $"tv:{(tmdb > 0 ? "tmdb" + tmdb : imdb)}:{season}:{episode}"
        : $"movie:{(tmdb > 0 ? "tmdb" + tmdb : imdb)}";

    public static SkipQuery Make(string imdb_id, long? tmdb_id, int? season, int? episode)
    {
        string imdb = imdb_id != null && Regex.IsMatch(imdb_id, "^tt[0-9]{5,10}$") ? imdb_id : null;
        long tmdb = tmdb_id is > 0 and < 100_000_000 ? tmdb_id.Value : 0;

        if (imdb == null && tmdb == 0)
            return null;

        int s = season ?? 0, e = episode ?? 0;
        if ((s > 0) != (e > 0) || s < 0 || s > 200 || e < 0 || e > 5000)
            return null;

        return new SkipQuery { imdb = imdb, tmdb = tmdb, season = s, episode = e };
    }

    public SkipQuery Next() => new SkipQuery { imdb = imdb, tmdb = tmdb, season = season, episode = episode + 1 };
}

public static class SkipSegments
{
    public static SkipConf conf = new SkipConf();

    static readonly string[] TYPES = { "intro", "recap", "credits", "preview" };
    static readonly ConcurrentDictionary<string, Task<string>> inflight = new();
    static readonly SemaphoreSlim fetchGate = new(8);
    static readonly SemaphoreSlim writeGate = new(1);

    const int DEADLINE_MS = 6500; // the player waits 10 s; whatever answered by then is used

    /// <summary>The merged marks of a title as JSON, null when nothing could be asked and nothing is stored.</summary>
    public static async Task<string> Get(SkipQuery q)
    {
        SkipRow row = await Load(q.Key);
        DateTime now = DateTime.UtcNow;

        if (row != null)
        {
            if (row.found)
            {
                if ((now - row.@checked).TotalDays > Math.Max(1, conf.refresh_days))
                    _ = Refresh(q); // stored marks now, fresher ones for the next play

                Prefetch(q);
                return row.data;
            }

            double hours = row.partial ? 1 : Math.Max(1, conf.recheck_empty_hours);
            if ((now - row.@checked).TotalHours < hours)
                return row.data;
        }

        string data = await Refresh(q);
        if (data != null && data.Contains("\"start_sec\""))
            Prefetch(q);

        return data ?? row?.data;
    }

    static void Prefetch(SkipQuery q)
    {
        if (!conf.prefetch_next || !q.Tv)
            return;

        var next = q.Next();
        _ = Task.Run(async () =>
        {
            try
            {
                if (await Load(next.Key) == null)
                    await Refresh(next);
            }
            catch { }
        });
    }

    static Task<string> Refresh(SkipQuery q)
    {
        var tcs = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        var task = inflight.GetOrAdd(q.Key, tcs.Task);
        if (task != tcs.Task)
            return task;

        _ = Task.Run(async () =>
        {
            string result = null;
            try
            {
                result = await RefreshCore(q);
            }
            catch (Exception ex)
            {
                Serilog.Log.Error(ex, "{Class} {CatchId}", "SkipSegments", "refresh");
            }
            finally
            {
                inflight.TryRemove(q.Key, out _);
                tcs.TrySetResult(result);
            }
        });

        return tcs.Task;
    }

    #region sources
    class Seg
    {
        public string src;
        public double start;
        public double? end;
        public double weight;
    }

    class Answer
    {
        public string src;
        public bool ok;          // the source answered (marks or a plain "don't know")
        public int status;
        public string body;
        public Dictionary<string, Seg> segs = new();
        public double? postCredits;
    }

    static async Task<Answer> Ask(string src, string url, List<HeadersModel> headers, Action<JObject, Answer> parse)
    {
        var a = new Answer { src = src };

        await fetchGate.WaitAsync();
        try
        {
            var (body, res) = await Http.BaseGet(url, timeoutSeconds: 8, headers: headers, statusCodeOK: false, weblog: false);
            a.status = res != null ? (int)res.StatusCode : 0;
            a.body = body != null && body.Length > 16000 ? body.Substring(0, 16000) : body;

            if (a.status == (int)HttpStatusCode.NotFound)
            {
                a.ok = true; // no such title / no marks there
            }
            else if (a.status == (int)HttpStatusCode.OK && body != null && body.TrimStart().StartsWith("{"))
            {
                parse(JObject.Parse(body), a);
                a.ok = true;
            }
        }
        catch (Exception ex)
        {
            Serilog.Log.Error(ex, "{Class} {CatchId} {Src}", "SkipSegments", "ask", src);
        }
        finally
        {
            fetchGate.Release();
        }

        return a;
    }

    static double? Ms(JToken t)
    {
        if (t == null || t.Type == JTokenType.Null)
            return null;

        try { return t.Value<double>() / 1000.0; } catch { return null; }
    }

    static void Put(Answer a, string type, double? start, double? end, double weight)
    {
        double s = start ?? 0;
        if (s < 0 || weight <= 0)
            return;

        // only the credits may run to the end of the video; the rest need both ends and a sane length
        if (end == null && type != "credits")
            return;

        if (end != null && (end.Value - s < 2 || (type != "credits" && end.Value - s > 600)))
            return;

        if (!a.segs.ContainsKey(type))
            a.segs[type] = new Seg { src = a.src, start = s, end = end, weight = weight };
    }

    static Task<Answer> TheIntroDb(SkipQuery q)
    {
        string url = "https://api.theintrodb.org/v4/media?" + (q.tmdb > 0 ? "tmdb_id=" + q.tmdb : "imdb_id=" + q.imdb);
        if (q.Tv)
            url += $"&season={q.season}&episode={q.episode}";

        var headers = new List<HeadersModel>();
        if (!string.IsNullOrEmpty(conf.theintrodb_key))
            headers.Add(new HeadersModel("Authorization", "Bearer " + conf.theintrodb_key));

        return Ask("theintrodb", url, headers, (j, a) =>
        {
            foreach (string type in TYPES)
            {
                // a list of versions, the best first
                if (j[type] is JArray arr && arr.Count > 0 && arr[0] is JObject s)
                    Put(a, type, Ms(s["start_ms"]), Ms(s["end_ms"]), 3);
            }
        });
    }

    static Task<Answer> SkipDb(SkipQuery q)
    {
        string url = "https://api.skipdb.tv/api/segments?imdb_id=" + q.imdb;
        if (q.Tv)
            url += $"&season={q.season}&episode={q.episode}";

        var headers = new List<HeadersModel>();
        if (!string.IsNullOrEmpty(conf.skipdb_key))
            headers.Add(new HeadersModel("Authorization", "Bearer " + conf.skipdb_key));

        return Ask("skipdb", url, headers, (j, a) =>
        {
            if (j["segments"] is not JObject segs)
                return;

            foreach (string type in TYPES)
            {
                if (segs[type == "credits" ? "outro" : type] is not JObject s)
                    continue;

                double sure = s.Value<double?>("confidence") ?? 0.75;
                if (sure >= 0.5)
                    Put(a, type, Ms(s["start_ms"]), Ms(s["end_ms"]), 2.5 * sure);
            }
        });
    }

    static Task<Answer> IntroDb(SkipQuery q)
    {
        string url = $"https://api.introdb.app/segments?imdb_id={q.imdb}&season={q.season}&episode={q.episode}";

        return Ask("introdb", url, null, (j, a) =>
        {
            foreach (string type in TYPES)
            {
                if (j[type == "credits" ? "outro" : type] is JObject s)
                    Put(a, type, Ms(s["start_ms"]), Ms(s["end_ms"]), 2);
            }

            if (j["post_credits"] is JObject pc)
                a.postCredits = Ms(pc["start_ms"]);
        });
    }

    /// <summary>AniSkip for an anime title (null for anything else); the TMDB -> MAL lookup counts toward the deadline.</summary>
    static async Task<Answer> AniSkip(SkipQuery q)
    {
        var mal = await AnimeMap.Find(q.tmdb, q.Tv, q.season, q.episode);
        return mal != null ? await AniSkip(mal.Value.mal, mal.Value.episode) : null;
    }

    static Task<Answer> AniSkip(long mal, int episode)
    {
        string url = $"https://api.aniskip.com/v2/skip-times/{mal}/{episode}" +
            "?types%5B%5D=op&types%5B%5D=ed&types%5B%5D=recap&types%5B%5D=mixed-op&types%5B%5D=mixed-ed&episodeLength=0";

        return Ask("aniskip", url, null, (j, a) =>
        {
            if (j["results"] is not JArray results)
                return;

            foreach (var r in results.OfType<JObject>())
            {
                string type = r.Value<string>("skipType") switch
                {
                    "op" or "mixed-op" => "intro",
                    "ed" or "mixed-ed" => "credits",
                    "recap" => "recap",
                    _ => null
                };

                if (type != null && r["interval"] is JObject iv)
                    Put(a, type, iv.Value<double?>("startTime"), iv.Value<double?>("endTime"), 3);
            }
        });
    }
    #endregion

    static async Task<string> RefreshCore(SkipQuery q)
    {
        var tasks = new List<Task<Answer>> { TheIntroDb(q) };

        if (q.imdb != null)
        {
            tasks.Add(SkipDb(q));
            if (q.Tv)
                tasks.Add(IntroDb(q));
        }

        if (conf.aniskip && q.tmdb > 0)
            tasks.Add(AniSkip(q));

        var all = Task.WhenAll(tasks);
        await Task.WhenAny(all, Task.Delay(DEADLINE_MS));

        // a null answer = not an anime, nothing to ask
        var answers = tasks.Where(t => t.IsCompletedSuccessfully && t.Result != null).Select(t => t.Result).ToList();
        bool partial = tasks.Any(t => !t.IsCompletedSuccessfully) || answers.Any(a => !a.ok);

        if (answers.Count == 0 || answers.All(a => !a.ok))
        {
            await Save(q.Key, null, Raw(answers), false, true);
            return null;
        }

        var merged = Merge(answers);
        bool found = merged.Properties().Any(p => p.Name != "sources" && p.Value.Type == JTokenType.Object);
        string data = merged.ToString(Formatting.None);

        return await Save(q.Key, data, Raw(answers), found, partial);
    }

    static JObject Merge(List<Answer> answers)
    {
        var res = new JObject();

        foreach (string type in TYPES)
        {
            var cands = answers.Where(a => a.segs.ContainsKey(type)).Select(a => a.segs[type]).ToList();
            Seg best = null;
            double bestScore = 0;

            foreach (var c in cands)
            {
                // a mark other sources agree on (±5 s at both ends) outweighs a lone one
                double score = c.weight + cands.Where(o => o != c && Close(c, o)).Sum(o => o.weight * 0.5);
                if (score > bestScore)
                {
                    best = c;
                    bestScore = score;
                }
            }

            if (best == null)
            {
                res[type] = JValue.CreateNull();
                continue;
            }

            double? end = best.end;

            // credits that run to the end stop where a post-credits scene begins
            if (type == "credits" && end == null)
            {
                double? pc = answers.Select(a => a.postCredits).FirstOrDefault(p => p != null && p > best.start + 10);
                if (pc != null)
                    end = pc;
            }

            res[type] = new JObject
            {
                ["start_sec"] = Math.Round(best.start, 1),
                ["end_sec"] = end != null ? new JValue(Math.Round(end.Value, 1)) : JValue.CreateNull(),
                ["source"] = best.src
            };
        }

        res["sources"] = new JArray(answers.Where(a => a.segs.Count > 0).Select(a => a.src));
        return res;
    }

    static bool Close(Seg a, Seg b)
    {
        if (Math.Abs(a.start - b.start) > 5)
            return false;

        return a.end == null || b.end == null || Math.Abs(a.end.Value - b.end.Value) <= 5;
    }

    static string Raw(List<Answer> answers)
    {
        var raw = new JObject();
        foreach (var a in answers)
        {
            JToken body;
            try { body = a.body != null && a.body.TrimStart().StartsWith("{") ? JToken.Parse(a.body) : a.body; }
            catch { body = a.body; }

            raw[a.src] = new JObject { ["status"] = a.status, ["body"] = body };
        }

        return raw.ToString(Formatting.None);
    }

    #region database
    static async Task<SkipRow> Load(string key)
    {
        try
        {
            using (var db = SkipContext.Create())
                return await db.skipsegments.AsNoTracking().FirstOrDefaultAsync(i => i.key == key);
        }
        catch (Exception ex)
        {
            Serilog.Log.Error(ex, "{Class} {CatchId}", "SkipSegments", "load");
            return null;
        }
    }

    /// <summary>Stores a fetch. Marks found before are never replaced by an empty or failed one.</summary>
    static async Task<string> Save(string key, string data, string raw, bool found, bool partial)
    {
        DateTime now = DateTime.UtcNow;

        await writeGate.WaitAsync();
        try
        {
            using (var db = SkipContext.Create())
            {
                var row = await db.skipsegments.AsNoTracking().FirstOrDefaultAsync(i => i.key == key);

                if (row == null)
                {
                    if (data == null)
                        data = "{\"intro\":null,\"recap\":null,\"credits\":null,\"preview\":null,\"sources\":[]}";

                    db.skipsegments.Add(new SkipRow
                    {
                        key = key, data = data, raw = raw, found = found, partial = partial,
                        created = now, updated = now, @checked = now
                    });

                    await db.SaveChangesAsync();
                    return data;
                }

                row.@checked = now;

                if (found || (!row.found && data != null))
                {
                    if (row.data != data)
                        row.updated = now;

                    row.data = data;
                    row.raw = raw;
                    row.found = found;
                    row.partial = partial;
                }
                else if (!row.found)
                {
                    row.partial = partial;
                }

                db.skipsegments.Update(row);
                await db.SaveChangesAsync();
                return row.data;
            }
        }
        catch (Exception ex)
        {
            Serilog.Log.Error(ex, "{Class} {CatchId}", "SkipSegments", "save");
            return data;
        }
        finally
        {
            writeGate.Release();
        }
    }
    #endregion
}

/// <summary>
/// TMDB -> MyAnimeList, from github.com/Fribb/anime-lists (anime-list-mini.json, ~6 MB, refreshed weekly).
/// A TMDB series is usually one MAL entry per season; a split season has an episode offset.
/// </summary>
public static class AnimeMap
{
    const string URL = "https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-mini.json";
    const string FILE = "cache/introskip/anime-list-mini.json";

    class Part
    {
        public int season, offset;
        public long mal;
    }

    static Dictionary<long, List<Part>> tv;
    static Dictionary<long, long> movie;
    static DateTime lastTry;
    static readonly SemaphoreSlim gate = new(1);

    public static async Task<(long mal, int episode)?> Find(long tmdb, bool isTv, int season, int episode)
    {
        await EnsureLoaded();

        if (!isTv)
            return movie != null && movie.TryGetValue(tmdb, out long m) ? (m, 1) : null;

        if (tv == null || !tv.TryGetValue(tmdb, out var parts))
            return null;

        var part = parts.Where(p => p.season == season && p.offset < episode).OrderByDescending(p => p.offset).FirstOrDefault();
        if (part != null)
            return (part.mal, episode - part.offset);

        // one entry without season info (long-running shows): only its first TMDB season is safe to map
        var bare = parts.Where(p => p.season == 0).ToList();
        if (bare.Count == 1 && season == 1)
            return (bare[0].mal, episode);

        return null;
    }

    /// <summary>At start: read (or fetch) the list so the first anime doesn't wait for it.</summary>
    public static Task Warm() => EnsureLoaded();

    static async Task EnsureLoaded()
    {
        bool fresh = File.Exists(FILE) && (DateTime.UtcNow - File.GetLastWriteTimeUtc(FILE)).TotalDays < 7;
        if (tv != null && fresh)
            return;

        if (tv != null)
        {
            _ = Task.Run(Reload); // keep using the old list meanwhile
            return;
        }

        await Reload();
    }

    static async Task Reload()
    {
        if (!await gate.WaitAsync(0))
            return;

        try
        {
            bool fresh = File.Exists(FILE) && (DateTime.UtcNow - File.GetLastWriteTimeUtc(FILE)).TotalDays < 7;

            if (!fresh && (DateTime.UtcNow - lastTry).TotalHours >= 1)
            {
                lastTry = DateTime.UtcNow;
                string json = await Http.Get(URL, timeoutSeconds: 60, MaxResponseContentBufferSize: 50_000_000, weblog: false);

                if (json != null && json.TrimStart().StartsWith("["))
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(FILE));
                    await File.WriteAllTextAsync(FILE + ".tmp", json);
                    File.Move(FILE + ".tmp", FILE, true);
                    tv = null;
                }
            }

            if (tv == null && File.Exists(FILE))
                Parse(await File.ReadAllTextAsync(FILE));
        }
        catch (Exception ex)
        {
            Serilog.Log.Error(ex, "{Class} {CatchId}", "AnimeMap", "reload");
        }
        finally
        {
            gate.Release();
        }
    }

    static void Parse(string json)
    {
        var tvMap = new Dictionary<long, List<Part>>();
        var movieMap = new Dictionary<long, long>();

        foreach (var x in JArray.Parse(json).OfType<JObject>())
        {
            long mal = x.Value<long?>("mal_id") ?? 0;
            if (mal <= 0 || x["themoviedb_id"] is not JObject ids)
                continue;

            if (ids["tv"] is JValue tvId && tvId.Type == JTokenType.Integer)
            {
                int season = x["season"] is JObject s ? s.Value<int?>("tmdb") ?? 0 : 0;
                int offset = x["episode_offset"] is JObject o ? o.Value<int?>("tmdb") ?? 0 : 0;

                long id = tvId.Value<long>();
                if (!tvMap.TryGetValue(id, out var list))
                    tvMap[id] = list = new List<Part>();

                list.Add(new Part { season = season, offset = offset, mal = mal });
            }

            if (ids["movie"] is JArray movies)
            {
                foreach (var mv in movies)
                {
                    if (mv.Type == JTokenType.Integer)
                        movieMap.TryAdd(mv.Value<long>(), mal);
                }
            }
        }

        movie = movieMap;
        tv = tvMap;
    }
}
