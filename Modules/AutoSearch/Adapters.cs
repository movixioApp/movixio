using AutoSearch.Engine;
using Shared;
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace AutoSearch;

/// <summary>Lampac's own address for calls to itself: a local request (the root password header) passes the
/// access checks, and TorrServer's password (new on every start) stays Lampac's business.</summary>
static class Loopback
{
    public static readonly HttpClient Http = new(new SocketsHttpHandler
    {
        AllowAutoRedirect = false,
        AutomaticDecompression = DecompressionMethods.All,
        PooledConnectionLifetime = TimeSpan.FromMinutes(5),
        MaxConnectionsPerServer = 32
    })
    { Timeout = Timeout.InfiniteTimeSpan };

    public static string Base => $"http://{CoreInit.conf.listen.localhost}:{CoreInit.conf.listen.port}";

    public static HttpRequestMessage Request(HttpMethod method, string path, string json = null)
    {
        var req = new HttpRequestMessage(method, Base + path);
        req.Headers.TryAddWithoutValidation("lcrqpasswd", CoreInit.rootPasswd);
        if (json != null)
            req.Content = new StringContent(json, Encoding.UTF8, "application/json");
        return req;
    }

    /// <summary>The answer's JSON, or null for a failed call. The call ends at the token or after its seconds.</summary>
    public static async Task<JsonDocument> Json(HttpRequestMessage req, int seconds, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(seconds));
        using (req)
        using (var resp = await Http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, cts.Token))
        {
            if (!resp.IsSuccessStatusCode)
                return null;
            await using var body = await resp.Content.ReadAsStreamAsync(cts.Token);
            return await JsonDocument.ParseAsync(body, default, cts.Token);
        }
    }

    public static string Str(this JsonElement e, string name)
    {
        if (e.ValueKind != JsonValueKind.Object || !e.TryGetProperty(name, out var v))
            return null;
        return v.ValueKind == JsonValueKind.String ? v.GetString() : v.ValueKind is JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False ? v.GetRawText() : null;
    }

    public static long Num(this JsonElement e, string name)
    {
        if (e.ValueKind != JsonValueKind.Object || !e.TryGetProperty(name, out var v))
            return 0;
        if (v.ValueKind == JsonValueKind.Number)
            return v.TryGetInt64(out long l) ? l : (long)v.GetDouble();
        return v.ValueKind == JsonValueKind.String && double.TryParse(v.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out double d) ? (long)d : 0;
    }

    public static JsonElement Obj(this JsonElement e, params string[] names)
    {
        if (e.ValueKind == JsonValueKind.Object)
            foreach (string n in names)
                if (e.TryGetProperty(n, out var v) && v.ValueKind != JsonValueKind.Null)
                    return v;
        return default;
    }
}

/// <summary>The search Lampa's torrents tab uses (JacRed, its Jackett-like answer), asked by Lampac itself.</summary>
sealed class JacRedSearch : ISearch
{
    public async Task<List<Release>> Find(Want w, CancellationToken ct)
    {
        string apikey = "";
        try
        {
            if (CoreInit.CurrentConf != null && CoreInit.CurrentConf.TryGetValue("JacRed", out var jac))
                apikey = jac?["apikey"]?.ToString() ?? "";
        }
        catch { }

        // Lampa's numbers: 1 a film, 2 a series, 5 anime (Japanese)
        int serial = w.OriginalLanguage == "ja" ? 5 : w.Serial ? 2 : 1;
        string query = !string.IsNullOrEmpty(w.Title) ? w.Title : w.OriginalTitle;
        string path = "/api/v2.0/indexers/all/results"
            + "?apikey=" + Uri.EscapeDataString(apikey)
            + "&query=" + Uri.EscapeDataString(query ?? "")
            + "&title=" + Uri.EscapeDataString(w.Title ?? "")
            + "&title_original=" + Uri.EscapeDataString(w.OriginalTitle ?? "")
            + "&year=" + w.Year.ToString(CultureInfo.InvariantCulture)
            + "&is_serial=" + serial.ToString(CultureInfo.InvariantCulture);

        using var doc = await Loopback.Json(Loopback.Request(HttpMethod.Get, path), ModInit.conf.search_timeout + 2, ct);
        var list = new List<Release>();
        if (doc == null || !doc.RootElement.TryGetProperty("Results", out var results) || results.ValueKind != JsonValueKind.Array)
            return list;

        foreach (var x in results.EnumerateArray())
        {
            var r = new Release
            {
                Title = x.Str("Title") ?? "",
                Tracker = x.Str("Tracker") ?? "",
                Size = x.Num("Size"),
                Seeders = (int)x.Num("Seeders"),
                Peers = (int)x.Num("Peers"),
                Magnet = x.Str("MagnetUri") ?? ""
            };
            if (string.IsNullOrEmpty(r.Magnet) || string.IsNullOrEmpty(r.Title))
                continue; // a .torrent link only: TorrServer cannot take it here
            if (DateTime.TryParse(x.Str("PublishDate"), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var pd))
                r.Published = pd;

            var info = x.Obj("Info", "info");
            if (info.ValueKind == JsonValueKind.Object)
            {
                r.Name = info.Str("name");
                r.OriginalName = info.Str("originalname");
                r.Year = (int)info.Num("relased");
                r.Quality = (int)info.Num("quality");
                r.VideoType = info.Str("videotype");
                if (info.TryGetProperty("voices", out var vs) && vs.ValueKind == JsonValueKind.Array)
                    r.Voices = vs.EnumerateArray().Where(v => v.ValueKind == JsonValueKind.String).Select(v => v.GetString()).ToList();
                if (info.TryGetProperty("seasons", out var ss) && ss.ValueKind == JsonValueKind.Array)
                    r.Seasons = ss.EnumerateArray().Where(v => v.ValueKind == JsonValueKind.Number).Select(v => v.GetInt32()).ToList();
            }

            var ff = x.Obj("ffprobe");
            if (ff.ValueKind == JsonValueKind.Array)
                foreach (var st in ff.EnumerateArray())
                {
                    string type = st.Str("codec_type");
                    if (type == "video" && r.ProbeHeight == 0)
                    {
                        r.ProbeHeight = ClassOf((int)st.Num("width"), (int)st.Num("height"));
                        r.ProbeCodec = st.Str("codec_name");
                    }
                    else if (type == "audio")
                    {
                        var tags = st.Obj("tags");
                        r.Tracks.Add(new Track
                        {
                            Lang = (tags.Str("language") ?? "").ToLowerInvariant(),
                            Title = tags.Str("title") ?? "",
                            Codec = st.Str("codec_name") ?? "",
                            Channels = (int)st.Num("channels")
                        });
                    }
                }
            list.Add(r);
        }
        return list;
    }

    /// <summary>1920×800 is a 1080p film in a wide frame: the class comes from the larger of height and width·9/16.</summary>
    public static int ClassOf(int width, int height)
    {
        int h = Math.Max(height, width * 9 / 16);
        return h >= 2000 ? 2160 : h >= 1300 ? 1440 : h >= 1000 ? 1080 : h >= 650 ? 720 : h >= 540 ? 576 : h > 0 ? 480 : 0;
    }
}

/// <summary>Lampac's own TorrServer (the one the players use), through its /ts/ as a local request.</summary>
sealed class LocalTorrServer : ITorrServer
{
    readonly object gate = new();
    DateTime checkedAt;
    bool available;

    /// <summary>/ts/echo answers when the TorrServer module runs: a yes is kept 5 minutes, a no 15 seconds (TorrServer may
    /// still be starting). Cards opened together wait for the one check: none reads «no» before it has answered.</summary>
    public bool Available
    {
        get
        {
            lock (gate)
            {
                if (DateTime.UtcNow - checkedAt < (available ? TimeSpan.FromMinutes(5) : TimeSpan.FromSeconds(15)))
                    return available;
                try
                {
                    using var req = Loopback.Request(HttpMethod.Get, "/ts/echo");
                    using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(3));
                    using var resp = Loopback.Http.Send(req, cts.Token);
                    available = resp.IsSuccessStatusCode;
                }
                catch
                {
                    available = false;
                }
                checkedAt = DateTime.UtcNow;
                return available;
            }
        }
    }

    public async Task<string> Add(string magnet, string title, string poster, CancellationToken ct)
    {
        string body = JsonSerializer.Serialize(new { action = "add", link = magnet, title = title ?? "", poster = poster ?? "", save_to_db = false });
        using var doc = await Loopback.Json(Loopback.Request(HttpMethod.Post, "/ts/torrents", body), 15, ct);
        return doc?.RootElement.Str("hash") ?? Facts.HashOf(magnet);
    }

    public async Task<TsInfo> Get(string hash, CancellationToken ct)
    {
        string body = JsonSerializer.Serialize(new { action = "get", hash });
        using var doc = await Loopback.Json(Loopback.Request(HttpMethod.Post, "/ts/torrents", body), 10, ct);
        if (doc == null)
            return null;
        var r = doc.RootElement;
        var info = new TsInfo
        {
            ActivePeers = (int)r.Num("active_peers"),
            TotalPeers = (int)r.Num("total_peers"),
            Seeders = (int)r.Num("connected_seeders"),
            Speed = r.Num("download_speed")
        };
        if (r.TryGetProperty("file_stats", out var fs) && fs.ValueKind == JsonValueKind.Array)
            foreach (var f in fs.EnumerateArray())
                info.Files.Add(new TFile { Id = (int)f.Num("id"), Path = f.Str("path") ?? "", Size = f.Num("length") });
        return info;
    }

    public async Task<Media> Probe(string hash, int fileId, CancellationToken ct)
    {
        using var doc = await Loopback.Json(Loopback.Request(HttpMethod.Get, $"/ts/ffp/{hash}/{fileId.ToString(CultureInfo.InvariantCulture)}"), 30, ct);
        if (doc == null || !doc.RootElement.TryGetProperty("streams", out var streams) || streams.ValueKind != JsonValueKind.Array)
            return null;
        var m = new Media();
        foreach (var st in streams.EnumerateArray())
        {
            string type = st.Str("codec_type");
            if (type == "video" && string.IsNullOrEmpty(m.Codec))
            {
                m.Codec = st.Str("codec_name") ?? "";
                m.Width = (int)st.Num("width");
                m.Height = (int)st.Num("height");
                string transfer = st.Str("color_transfer") ?? "";
                bool dv = false;
                if (st.TryGetProperty("side_data_list", out var sd) && sd.ValueKind == JsonValueKind.Array)
                    dv = sd.EnumerateArray().Any(s => (s.Str("side_data_type") ?? "").Contains("DOVI", StringComparison.OrdinalIgnoreCase));
                m.Hdr = transfer == "smpte2084" ? (dv ? "DV" : "HDR10") : transfer == "arib-std-b67" ? "HLG" : dv ? "DV" : "";
            }
            else if (type == "audio")
            {
                var tags = st.Obj("tags");
                m.Audio.Add(new Track
                {
                    Lang = (tags.Str("language") ?? "").ToLowerInvariant(),
                    Title = tags.Str("title") ?? "",
                    Codec = st.Str("codec_name") ?? "",
                    Channels = (int)st.Num("channels")
                });
            }
        }
        var format = doc.RootElement.Obj("format");
        if (double.TryParse(format.Str("duration"), NumberStyles.Float, CultureInfo.InvariantCulture, out double dur))
            m.Duration = dur;
        return m;
    }
}
