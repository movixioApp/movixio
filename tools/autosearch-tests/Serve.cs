// `dotnet run -c Release -- serve [port] [base]` — the auto-search engine (Modules/AutoSearch/Engine) behind the same
// HTTP routes Controller.cs gives it in Lampac, with invented trackers and an invented TorrServer: the browser tests
// (e2e/autosearch.mcp.js) send the page's /autosearch/* here. 127.0.0.1 only. Titles, releases and files are invented.
//
//   /autosearch.js                 the plugin ({localhost} = base, default https://movixio.ru)
//   /timecode.js                   the local Modules/Sync/TimeCode plugin (continue watching: it resumes what played)
//   /autosearch/prepare|state|fail  as in Lampac
//   /test/reset?search_ms=&meta_ms=  a new engine (nothing searched yet)
//   /test/catalog                   the invented releases: hash → title, label, colour, files (the page's TorrServer
//                                   stand-in answers with the same files)
//   /test/log                       what the engine was asked and did
//   /test/video.js                  e2e/video.js (the test video maker the browser test runs in the page)
//   /test/player-ui.js              tools/player-ui/dist/player-ui.js (`npm run build` there first)
//   /test/gst.js                    Modules/GStreamer/plugins/gst.js
//   /test/online.js                 Online/plugin.js, without the server's remote-client helper
//   /test/movixio-ui.js             tools/movixio-ui/dist (`node build.mjs` there first), its other files under /test/movixio-ui/
//   /test/config                    { shots, only }: the folder the browser test keeps its screenshots in, from the
//                                   AUTOSEARCH_SHOTS environment variable ("" = none); AUTOSEARCH_ONLY=voices,
//                                   main (up to 17), again (18, 19), silent (20-23), online (O), better (Q) or pairs (P) runs that part alone
using AutoSearch.Engine;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

static class Serve
{
    public sealed class Item
    {
        public string Card;          // the original title it belongs to
        public int Season;           // 0 = a film
        public Release R;
        public string Label;         // what the test video says
        public string Color;
        public List<TFile> Files = new();
        public Media Media;
        public int[] Seconds;        // its files' lengths, when they are not all the same
        public int MetaMs;           // its files come this much later than the others'
    }

    sealed class World
    {
        public Planner Planner;
        public Catalog Search;
        public Ts Ts;
        public readonly ConcurrentQueue<string> Log = new();
    }

    static World world;
    static string e2e;
    static readonly object gate = new();
    static List<Item> catalog;

    public static async Task<int> Run(string[] args)
    {
        int port = args.Length > 1 && int.TryParse(args[1], out int p) ? p : 8790;
        string baseUrl = args.Length > 2 ? args[2].TrimEnd('/') : "https://movixio.ru";
        string plugin = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "Modules", "AutoSearch", "plugin.js"));
        e2e = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "e2e"));
        catalog = Catalog.Build();
        Reset(1500, 1200);

        var http = new HttpListener();
        http.Prefixes.Add($"http://127.0.0.1:{port}/");
        http.Start();
        Console.WriteLine($"auto-search test engine on http://127.0.0.1:{port}/ (plugin {plugin})");
        while (true)
        {
            var ctx = await http.GetContextAsync();
            _ = Task.Run(() => Handle(ctx, plugin, baseUrl));
        }
    }

    static void Reset(int searchMs, int metaMs)
    {
        lock (gate)
        {
            var search = new Catalog(catalog) { DelayMs = searchMs };
            var ts = new Ts(catalog) { MetaMs = metaMs };
            var opt = new Options { SearchTimeout = 12, MetaTimeout = 8, PeerWait = 2, FirstTries = 3, Probes = 4 };
            world = new World { Search = search, Ts = ts, Planner = new Planner(search, ts, opt) };
            search.Log = world.Log;
            ts.Log = world.Log;
        }
    }

    static void Handle(HttpListenerContext ctx, string plugin, string baseUrl)
    {
        var q = ctx.Request.QueryString;
        string path = ctx.Request.Url.AbsolutePath;
        try
        {
            if (path.StartsWith("/test/movixio-ui"))
            {
                string dist = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(plugin), "..", "..", "tools", "movixio-ui", "dist"));
                string file = Path.GetFullPath(Path.Combine(dist, path["/test/".Length..]));
                bool there = file.StartsWith(dist + Path.DirectorySeparatorChar) && File.Exists(file);
                Send(ctx, there ? 200 : 404, there ? File.ReadAllText(file) : "", (file.EndsWith(".css") ? "text/css" : "application/javascript") + "; charset=utf-8");
                return;
            }
            switch (path)
            {
                case "/autosearch.js":
                    Send(ctx, 200, File.ReadAllText(plugin).Replace("{localhost}", baseUrl).Replace("{token}", ""), "application/javascript; charset=utf-8");
                    return;
                case "/timecode.js":
                    string timecode = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(plugin), "..", "Sync", "TimeCode", "plugin.js"));
                    Send(ctx, 200, File.ReadAllText(timecode).Replace("{localhost}", baseUrl).Replace("{token}", ""), "application/javascript; charset=utf-8");
                    return;
                case "/test/gst.js":
                    string gst = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(plugin), "..", "GStreamer", "plugins", "gst.js"));
                    Send(ctx, 200, File.ReadAllText(gst).Replace("{localhost}", baseUrl).Replace("{token}", ""), "application/javascript; charset=utf-8");
                    return;
                case "/test/online.js":
                    string online = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(plugin), "..", "..", "Online", "plugin.js"));
                    Send(ctx, 200, File.ReadAllText(online).Replace("{rch_websoket}", "var hostkey = ''; function rchRun() {}").Replace("{localhost}", baseUrl).Replace("{token}", ""), "application/javascript; charset=utf-8");
                    return;
                case "/test/reset":
                    Reset(Int(q["search_ms"], 1500), Int(q["meta_ms"], 1200));
                    Send(ctx, 200, "{\"ok\":true}");
                    return;
                case "/test/catalog":
                    Send(ctx, 200, JsonSerializer.Serialize(catalog.ToDictionary(i => i.R.Hash, i => new
                    {
                        card = i.Card,
                        season = i.Season,
                        title = i.R.Title,
                        label = i.Label,
                        color = i.Color,
                        size = i.R.Size,
                        files = i.Files.Select(f => new { id = f.Id, path = f.Path, length = f.Size })
                    })));
                    return;
                case "/test/video.js":
                    Send(ctx, 200, File.ReadAllText(Path.Combine(e2e, "video.js")), "application/javascript; charset=utf-8");
                    return;
                case "/test/player-ui.js":
                    string pui = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(plugin), "..", "..", "tools", "player-ui", "dist", "player-ui.js"));
                    if (!File.Exists(pui))
                    {
                        Send(ctx, 404, "build tools/player-ui first (npm run build)", "text/plain; charset=utf-8");
                        return;
                    }
                    Send(ctx, 200, File.ReadAllText(pui), "application/javascript; charset=utf-8");
                    return;
                case "/test/config":
                    Send(ctx, 200, JsonSerializer.Serialize(new { shots = Environment.GetEnvironmentVariable("AUTOSEARCH_SHOTS") ?? "", only = Environment.GetEnvironmentVariable("AUTOSEARCH_ONLY") ?? "" }));
                    return;
                case "/test/log":
                    Send(ctx, 200, JsonSerializer.Serialize(world.Log.ToArray()));
                    return;
            }

            var w = world;
            switch (path)
            {
                case "/autosearch/prepare":
                {
                    w.Log.Enqueue($"prepare id={q["id"]} type={q["type"]} s={q["s"]} e={q["e"]} tier={q["tier"]} eps={q["eps"]} voice={q["voice"]} studio={q["studio"]} like={q["like"]} ladder={q["ladder"]} voices={q["voices"]}");
                    var want = Requests.Want(q["id"], q["type"], q["title"], q["original_title"], Int(q["year"]), Int(q["s"]), Int(q["e"]),
                        Int(q["runtime"]), q["eps"], q["lang"], q["voice"], q["tier"], q["studio"], q["like"], out string error);
                    if (want == null)
                    {
                        Send(ctx, 200, Requests.Write(new { state = "error", step = error }));
                        return;
                    }
                    string key = Planner.KeyOf(q["type"], q["id"], want);
                    var job = w.Planner.Prepare(key, want, Requests.Poster(q["poster"]), q["ladder"] == "1", q["voices"] == "1");
                    Send(ctx, 200, Requests.Write(w.Planner.Snapshot(job, want.Episode, want.Tier, want.Studio, Requests.Hash(q["have"]))));
                    return;
                }
                case "/autosearch/state":
                {
                    string key = q["key"];
                    var job = Requests.ValidKey(key) ? w.Planner.Find(key) : null;
                    Send(ctx, 200, job == null ? "{\"state\":\"none\"}" : Requests.Write(w.Planner.Snapshot(job, Requests.Episode(Int(q["e"])), Requests.Tier(q["tier"]), Requests.Voice(q["studio"], q["like"]), Requests.Hash(q["have"]))));
                    return;
                }
                case "/autosearch/fail":
                {
                    string key = q["key"], hash = q["hash"];
                    w.Log.Enqueue($"fail key={key} hash={hash}");
                    if (!Requests.ValidKey(key) || !Requests.ValidHash(hash))
                    {
                        Send(ctx, 200, "{\"state\":\"none\"}");
                        return;
                    }
                    w.Planner.Fail(key, hash.ToLowerInvariant());
                    var job = w.Planner.Find(key);
                    Send(ctx, 200, job == null ? "{\"state\":\"none\"}" : Requests.Write(w.Planner.Snapshot(job, Requests.Episode(Int(q["e"])))));
                    return;
                }
            }
            Send(ctx, 404, "{\"error\":\"not found\"}");
        }
        catch (Exception ex)
        {
            try
            {
                Send(ctx, 500, JsonSerializer.Serialize(new { error = ex.Message }));
            }
            catch { /* the client went away */ }
        }
    }

    static int Int(string s, int fallback = 0) => int.TryParse(s, out int v) ? v : fallback;

    static void Send(HttpListenerContext ctx, int code, string body, string type = "application/json; charset=utf-8")
    {
        byte[] bytes = Encoding.UTF8.GetBytes(body);
        ctx.Response.StatusCode = code;
        ctx.Response.ContentType = type;
        ctx.Response.Headers["Cache-Control"] = "no-store";
        ctx.Response.Headers["Access-Control-Allow-Origin"] = "*";
        ctx.Response.ContentLength64 = bytes.Length;
        ctx.Response.OutputStream.Write(bytes, 0, bytes.Length);
        ctx.Response.Close();
    }

    // ------------------------------------------------------------------ the invented trackers

    sealed class Catalog : ISearch
    {
        readonly List<Item> items;
        public int DelayMs;
        public ConcurrentQueue<string> Log;

        public Catalog(List<Item> items) => this.items = items;

        public async Task<List<Release>> Find(Want want, CancellationToken ct)
        {
            Log?.Enqueue($"search {want.OriginalTitle} s={want.Season}");
            await Task.Delay(DelayMs, ct);
            // a tracker answers for the title (all its seasons), as JacRed does
            return items.Where(i => i.Card == want.OriginalTitle).Select(i => Copy(i.R)).ToList();
        }

        static Release Copy(Release r) => new()
        {
            Title = r.Title, Tracker = r.Tracker, Size = r.Size, Seeders = r.Seeders, Peers = r.Peers, Magnet = r.Magnet,
            Published = r.Published, Voices = r.Voices, Seasons = r.Seasons, Tracks = r.Tracks
        };

        static string Hash(int n) => (n.ToString("x2") + "c0ffee").PadRight(40, 'a').Substring(0, 40);

        static Item Film(string card, int n, string title, double gb, int seeds, string label, string color, string file, int w, int h, string codec, string hdr = "")
        {
            string hash = Hash(n);
            long size = (long)(gb * 1024 * 1024 * 1024);
            var it = new Item
            {
                Card = card,
                Label = label,
                Color = color,
                R = new Release { Title = title, Tracker = n % 2 == 0 ? "kinozal" : "rutracker", Size = size, Seeders = seeds, Peers = seeds / 3, Magnet = "magnet:?xt=urn:btih:" + hash + "&dn=test" },
                Media = new Media { Codec = codec, Width = w, Height = h, Hdr = hdr, Duration = 7080, Audio = new() { new Track { Lang = "rus", Title = "Дубляж", Codec = "eac3", Channels = 6 }, new Track { Lang = "eng", Title = "Original", Codec = "eac3", Channels = 6 } } }
            };
            it.Files.Add(new TFile { Id = 1, Path = file + "/" + file + ".mp4", Size = size - 60L * 1024 * 1024 });
            it.Files.Add(new TFile { Id = 2, Path = file + "/Sample/" + file + ".sample.mp4", Size = 60L * 1024 * 1024 });
            return it;
        }

        static Item Minute(Item it, int metaMs)
        {
            it.Media.Duration = 75;
            it.MetaMs = metaMs;
            it.Files[1].Size = 1024 * 1024;
            it.Files[0].Size = it.R.Size - it.Files[1].Size;
            return it;
        }

        static Item Pack(string card, int season, int n, string title, double gb, int seeds, string label, string color, string stem, int eps, int w, int h, string codec, string hdr = "")
        {
            string hash = Hash(n);
            long size = (long)(gb * 1024 * 1024 * 1024);
            var it = new Item
            {
                Card = card,
                Season = season,
                Label = label,
                Color = color,
                R = new Release { Title = title, Tracker = n % 2 == 0 ? "kinozal" : "rutracker", Size = size, Seeders = seeds, Peers = seeds / 3, Magnet = "magnet:?xt=urn:btih:" + hash + "&dn=test" },
                Media = new Media { Codec = codec, Width = w, Height = h, Hdr = hdr, Duration = 3000, Audio = new() { new Track { Lang = "rus", Title = "Многоголосый", Codec = "aac", Channels = 2 } } }
            };
            for (int e = 1; e <= eps; e++)
                it.Files.Add(new TFile { Id = e, Path = $"{stem}/{stem.Replace(".S0" + season, ".S0" + season + "E0" + e)}.mp4", Size = size / eps });
            return it;
        }

        static Item Voiced(int season, int n, string voice, int seeds, string label, string color, int height, string track)
        {
            var it = Pack("Far Shore", season, n, $"Дальний берег ({season} сезон: 1-6 серии из 6) / Far Shore / 202{season} / {voice}, СТ / WEB-DL ({height}p)", 9.0, seeds, label, color, $"Far.Shore.S{season:00}.{n:x2}", 6, height * 16 / 9, height, "h264");
            it.R.Tracks = new() { new Track { Lang = "rus", Title = track, Codec = "ac3", Channels = 6 }, new Track { Lang = "eng", Title = "Original", Codec = "ac3", Channels = 6 } };
            it.Media = null;
            return it;
        }

        static Item Doubled(int n, int files, int seconds, string label, string color, double gb, int seeds, int w, int h)
        {
            var it = Pack("Double Helping", 1, n, $"Двойная порция / Double Helping [S01] (2023) WEB-DL {h}p | D | 1-{files} из {files}", gb, seeds, label, color, $"Double.Helping.S01.{h}p.WEB-DL", files, w, h, "h264");
            it.Media.Duration = seconds;
            if (files == 8)
                it.Seconds = new[] { 180, 180, 180, 180, 360, 180, 180, 360 };
            return it;
        }

        public static List<Item> Build() => new()
        {
            // a film: the 1080p release is the first stream, 2160p HDR and 720p come into the quality menu
            Film("Northern Light", 0x11, "Северный свет / Northern Light (2024) WEB-DL 1080p | D | Лицензия", 8.2, 312, "1080p · Дубляж", "#1d4ed8", "Northern.Light.2024.1080p.WEB-DL", 1920, 800, "h264"),
            Film("Northern Light", 0x12, "Северный свет / Northern Light (2024) WEB-DL 2160p | 4K | HDR10 | D", 21.5, 96, "2160p HDR · Дубляж", "#7c3aed", "Northern.Light.2024.2160p.WEB-DL.HDR", 3840, 1600, "hevc", "HDR10"),
            Film("Northern Light", 0x13, "Северный свет / Northern Light (2024) WEB-DLRip 720p | D", 2.9, 455, "720p · Дубляж", "#047857", "Northern.Light.2024.720p.WEB-DLRip", 1280, 536, "h264"),
            Film("Northern Light", 0x14, "Северный свет / Northern Light (2024) CAMRip", 1.4, 900, "CAM", "#444444", "Northern.Light.2024.CAMRip", 1280, 536, "h264"),
            Film("Northern Light", 0x15, "Северный свет 2 / Northern Light 2 (2026) WEB-DL 1080p | D", 8.0, 50, "другой фильм", "#444444", "Northern.Light.2.2026.1080p", 1920, 800, "h264"),
            // a film whose best release does not open in the page's TorrServer: the next one plays
            Film("False Alarm", 0x21, "Ложная тревога / False Alarm (2022) WEB-DL 1080p | D", 7.4, 280, "1080p · не открывается", "#b91c1c", "False.Alarm.2022.1080p.WEB-DL", 1920, 800, "h264"),
            Film("False Alarm", 0x22, "Ложная тревога / False Alarm (2022) BDRip 1080p | D | P", 9.1, 150, "1080p BDRip · Дубляж", "#1d4ed8", "False.Alarm.2022.1080p.BDRip", 1920, 800, "h264"),
            Film("False Alarm", 0x23, "Ложная тревога / False Alarm (2022) WEB-DLRip 720p | D", 2.2, 300, "720p · Дубляж", "#047857", "False.Alarm.2022.720p.WEB-DLRip", 1280, 536, "h264"),
            // a series: season packs, three qualities for season 1, two for season 2
            Pack("Quiet Harbor", 1, 0x31, "Тихая гавань / Quiet Harbor [S01] (2023) WEB-DL 1080p | P | 1-6 из 6", 9.0, 210, "S1 · 1080p", "#1d4ed8", "Quiet.Harbor.S01.1080p.WEB-DL", 6, 1920, 1080, "h264"),
            Pack("Quiet Harbor", 1, 0x32, "Тихая гавань / Quiet Harbor [S01] (2023) WEB-DL 2160p | HDR | P | 1-6 из 6", 30.0, 60, "S1 · 2160p HDR", "#7c3aed", "Quiet.Harbor.S01.2160p.WEB-DL.HDR", 6, 3840, 2160, "hevc", "HDR10"),
            Pack("Quiet Harbor", 1, 0x33, "Тихая гавань / Quiet Harbor [S01] (2023) WEBRip 720p | P | 1-6 из 6", 4.0, 300, "S1 · 720p", "#047857", "Quiet.Harbor.S01.720p.WEBRip", 6, 1280, 720, "h264"),
            Pack("Quiet Harbor", 2, 0x34, "Тихая гавань / Quiet Harbor [S02] (2025) WEB-DL 1080p | P | 1-6 из 6", 9.5, 180, "S2 · 1080p", "#1d4ed8", "Quiet.Harbor.S02.1080p.WEB-DL", 6, 1920, 1080, "h264"),
            Pack("Quiet Harbor", 2, 0x35, "Тихая гавань / Quiet Harbor [S02] (2025) WEBRip 720p | P | 1-6 из 6", 4.2, 260, "S2 · 720p", "#047857", "Quiet.Harbor.S02.720p.WEBRip", 6, 1280, 720, "h264"),
            // a film whose 1080p release answers late, and one that has only 720p; they last as long as their test videos
            Minute(Film("Low Tide", 0x51, "Отлив / Low Tide (2024) WEB-DL 1080p | D", 0.15, 300, "1080p · Дубляж", "#1d4ed8", "Low.Tide.2024.1080p.WEB-DL", 1920, 800, "h264"), 7000),
            Minute(Film("Low Tide", 0x52, "Отлив / Low Tide (2024) WEB-DLRip 720p | D", 0.11, 200, "720p · Дубляж", "#047857", "Low.Tide.2024.720p.WEB-DLRip", 1280, 536, "h264"), 0),
            Minute(Film("High Tide", 0x53, "Прилив / High Tide (2024) WEB-DLRip 720p | D", 0.11, 200, "720p · Дубляж", "#047857", "High.Tide.2024.720p.WEB-DLRip", 1280, 536, "h264"), 0),
            // a cartoon: TMDB has 8 stories of three minutes (the fifth and the last are six), a release has 5 files of six
            // minutes; another one has every story in its own file
            Doubled(0x61, 5, 360, "S1 · 1080p, по две", "#1d4ed8", 0.9, 300, 1920, 1080),
            Doubled(0x62, 8, 180, "S1 · 720p, по одной", "#047857", 0.5, 200, 1280, 720),
            // «Пустой рейс / Empty Run» has no releases at all
            // a series with one release per voice, and a TorrServer that can't read tracks (no ffprobe beside it)
            Voiced(1, 0x41, "ПО (Сыендук)", 300, "S1 · Сыендук", "#1d4ed8", 1080, ""),
            Voiced(1, 0x42, "ПМ (TVShows)", 62, "S1 · TVShows", "#7c3aed", 1080, "MVO (TVShows) AC3 384 kbps"),
            Voiced(1, 0x43, "ПМ (LostFilm)", 40, "S1 · LostFilm", "#047857", 1080, "LostFilm"),
            Voiced(1, 0x44, "ПО (Сыендук)", 90, "S1 · 720p Сыендук", "#b45309", 720, "Сыендук"),
            Voiced(2, 0x45, "ПО (Сыендук)", 280, "S2 · Сыендук", "#1d4ed8", 1080, "Сыендук"),
            Voiced(2, 0x46, "ПМ (LostFilm)", 35, "S2 · LostFilm", "#047857", 1080, "LostFilm")
        };
    }

    // ------------------------------------------------------------------ the invented TorrServer

    sealed class Ts : ITorrServer
    {
        readonly Dictionary<string, Item> byHash;
        readonly ConcurrentDictionary<string, DateTime> added = new();
        public int MetaMs;
        public ConcurrentQueue<string> Log;

        public Ts(List<Item> items) => byHash = items.ToDictionary(i => i.R.Hash);

        public bool Available => true;

        public Task<string> Add(string magnet, string title, string poster, CancellationToken ct)
        {
            string h = Facts.HashOf(magnet);
            added.TryAdd(h, DateTime.UtcNow);
            Log?.Enqueue($"ts add {h}");
            return Task.FromResult(h);
        }

        public Task<TsInfo> Get(string hash, CancellationToken ct)
        {
            if (!byHash.TryGetValue(hash, out var it) || !added.TryGetValue(hash, out var at) || (DateTime.UtcNow - at).TotalMilliseconds < MetaMs + it.MetaMs)
                return Task.FromResult(new TsInfo());
            return Task.FromResult(new TsInfo { Files = it.Files, ActivePeers = 8, TotalPeers = 20, Seeders = 6, Speed = 4_000_000 });
        }

        public Task<Media> Probe(string hash, int fileId, CancellationToken ct)
        {
            Log?.Enqueue($"ts probe {hash} {fileId}");
            if (!byHash.TryGetValue(hash, out var it) || it.Seconds == null)
                return Task.FromResult(it?.Media);
            var m = it.Media;
            return Task.FromResult(new Media { Codec = m.Codec, Width = m.Width, Height = m.Height, Hdr = m.Hdr, Duration = it.Seconds[fileId - 1], Audio = m.Audio });
        }
    }
}
