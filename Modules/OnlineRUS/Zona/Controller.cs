using Microsoft.AspNetCore.Mvc;
using Microsoft.Playwright;
using Shared;
using Shared.Attributes;
using Shared.Models.Base;
using Shared.Models.Templates;
using Shared.PlaywrightCore;
using Shared.Services;
using Shared.Services.Utilities;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web;

namespace Zona;

public class ZonaController : BaseOnlineController<ModuleConf>
{
    public ZonaController() : base(ModInit.conf) { }

    // host cdnsqu.com | werkecdn.me, ends .mp4, trailers excluded
    static readonly Regex rxZonaMp4 = new Regex(
        @"^https?://[^/]*(cdnsqu\.com|werkecdn\.me)/.+\.mp4(\?|$)",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    static bool IsZonaStream(string url)
        => !string.IsNullOrEmpty(url)
           && url.IndexOf("/trailer/", StringComparison.OrdinalIgnoreCase) < 0
           && rxZonaMp4.IsMatch(url);

    // the HLS manifest the player loads for HLS-only movies (e.g. …vibio.tv/…/index-v1-a1.m3u8)
    static bool IsZonaM3u8(string url)
        => !string.IsNullOrEmpty(url)
           && url.IndexOf(".m3u8", StringComparison.OrdinalIgnoreCase) >= 0
           && url.IndexOf("/trailer/", StringComparison.OrdinalIgnoreCase) < 0;

    // ─────────────────────────── main entry ───────────────────────────
    [HttpGet, Staticache(manually: true)]
    [Route("lite/zona")]
    async public Task<ActionResult> Index(string title, string original_title, int year, string slug,
        int serial = 0, short s = -1, bool rjson = false, bool similar = false)
    {
        if (PlaywrightBrowser.Status == PlaywrightStatus.disabled)
            return OnError();

        // zona has no external id -> resolve by title+year until a slug is chosen
        if (similar || string.IsNullOrWhiteSpace(slug))
            return await RouteSearch(title, original_title, year);

        if (await IsRequestBlocked())
            return badInitMsg;

        // MOVIES FIRST. Series need an episode-select PoC (see TODO at bottom).
        if (serial == 1)
            return OnError("zona: сериалы пока не поддержаны");

        string moviePageUrl = $"{init.host}/movies/{slug}";

        // session-hash URL is per-playback -> SHORT TTL (cacheTime is in MINUTES!). 1 min = re-resolve
        // often enough that a fresh session URL is served, but caches rapid re-opens / dub switching.
        var cache = await InvokeCacheResult<List<StreamModel>>($"zona:hls:{slug}", 1, textJson: true, onget: async e =>
        {
            var streams = await CaptureZonaMovie(moviePageUrl);
            if (streams == null || streams.Count == 0)
                return e.Fail("stream");

            return e.Success(streams);
        });

        return ContentTpl(cache, () =>
        {
            var mtpl = new MovieTpl(title, original_title, cache.Value.Count);

            foreach (var st in cache.Value)
            {
                if (st.qualities == null || st.qualities.Count == 0)
                    continue;

                // qualities are already probe-VERIFIED (real, not 10.8MB placeholders), highest-first.
                // one озвучка = one button; quality is picked inside the player.
                var sq = new StreamQualityTpl();
                foreach (var ql in st.qualities)
                {
                    string link = HostStreamProxy(ql.url);   // streamproxy injects Referer/Origin for the CDN
                    if (!string.IsNullOrEmpty(link))
                        sq.Append(link, ql.quality);
                }

                var firstQ = sq.Firts();
                if (firstQ != null)
                    mtpl.Append(st.voice, firstQ.link, streamquality: sq, vast: init.vast);
            }

            return mtpl;
        });
    }

    // ─────────────────────────── search ───────────────────────────
    [HttpGet, Staticache(manually: true)]
    [Route("lite/zona-search")]
    async public Task<ActionResult> RouteSearch(string title, string original_title = null, int year = 0)
    {
        if (string.IsNullOrWhiteSpace(title))
            return OnError();

        if (PlaywrightBrowser.Status == PlaywrightStatus.disabled)
            return OnError();

        if (await IsRequestBlocked())
            return badInitMsg;

        var cache = await InvokeCacheResult<List<SearchItem>>($"zona:search:{title}:{original_title}:{year}", 40, textJson: true, onget: async e =>
        {
            var items = await ZonaSearch(title, original_title);
            if (items == null)
                return e.Fail("search");

            return e.Success(items);
        });

        return ContentTpl(cache, () =>
        {
            string norm = SearchNameTo.Convert(title);

            // title+year matches first, then the rest
            var ordered = cache.Value
                .Where(i => !string.IsNullOrEmpty(i.slug))
                .OrderByDescending(i =>
                    (SearchNameTo.Equals(i.title ?? string.Empty, norm)
                     || SearchNameTo.Equals(i.title_original ?? string.Empty, norm))
                    && (year == 0 || i.year == year))
                .ToList();

            var stpl = new SimilarTpl(ordered.Count);

            foreach (var it in ordered)
            {
                int itSerial = it.type == "series" ? 1 : 0;

                string details = it.title_original != null && it.title_original != it.title
                    ? it.title_original : string.Empty;

                string uri = $"{host}/lite/zona?slug={HttpUtility.UrlEncode(it.slug)}&serial={itSerial}"
                           + $"&title={HttpUtility.UrlEncode(it.title ?? string.Empty)}"
                           + $"&original_title={HttpUtility.UrlEncode(it.title_original ?? string.Empty)}"
                           + $"&year={it.year}";

                stpl.Append(it.title ?? it.title_original, it.year > 0 ? it.year.ToString() : string.Empty,
                    details, uri, it.cover_url);
            }

            return stpl;
        });
    }

    // ─────────── zona search with query fallbacks ───────────
    // zona's fuzzy search is punctuation-sensitive (e.g. "Стартрек: Бесконечность" → 0, but the
    // colon-stripped form or the English original_title → exact match). So try several query forms
    // (localized title → original_title → punctuation-stripped) and MERGE results deduped by slug.
    async Task<List<SearchItem>> ZonaSearch(string title, string original_title)
    {
        var queries = new List<string>();
        void add(string s)
        {
            s = (s ?? string.Empty).Trim();
            if (s.Length > 0 && !queries.Any(x => string.Equals(x, s, StringComparison.OrdinalIgnoreCase)))
                queries.Add(s);
        }
        add(title);
        add(original_title);
        add(StripPunct(title));
        add(StripPunct(original_title));

        if (queries.Count == 0)
            return null;

        var byslug = new Dictionary<string, SearchItem>();
        bool anyHttpOk = false;

        for (int i = 0; i < queries.Count; i++)
        {
            var part = await PostSearchOnce(queries[i]);
            if (part != null)
            {
                anyHttpOk = true;
                foreach (var it in part)
                    if (!string.IsNullOrEmpty(it.slug))
                        byslug[it.slug] = it;
            }

            // после локализованного title + original_title, если что-то нашли — хватит
            if (byslug.Count > 0 && i >= 1)
                break;
        }

        if (byslug.Count > 0)
            return byslug.Values.ToList();

        // пусто, но связь была → честный «ничего не найдено»; null только если ВСЕ запросы упали
        return anyHttpOk ? new List<SearchItem>() : null;
    }

    static string StripPunct(string s)
    {
        if (string.IsNullOrWhiteSpace(s))
            return s;

        var sb = new StringBuilder(s.Length);
        foreach (var ch in s)
            sb.Append(char.IsLetterOrDigit(ch) || ch == ' ' ? ch : ' ');

        return Regex.Replace(sb.ToString(), "\\s+", " ").Trim();
    }

    // single search POST (Next.js Server Action, plain HTTP, direct). null = HTTP failure.
    async Task<List<SearchItem>> PostSearchOnce(string query)
    {
        if (string.IsNullOrWhiteSpace(query))
            return null;

        // server-action args array: [{"query":"…"}]
        string bodyJson = JsonSerializer.Serialize(new object[] { new { query } });

        // Next.js simple server-action encoding is text/plain; StringContent(UTF8) sets exactly that.
        using var body = new StringContent(bodyJson, Encoding.UTF8);

        var headers = HeadersModel.Init(
            ("user-agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"),
            ("accept", "text/x-component"),
            ("accept-language", "ru-RU,ru;q=0.9,en;q=0.8"),
            ("next-action", init.searchAction),
            ("next-router-state-tree", init.searchStateTree),
            ("origin", init.host),
            ("referer", $"{init.host}/")
        );

        // reaches zona.im DIRECTLY (no proxy)
        string rsc = await Http.Post($"{init.host}{init.searchPath}", body,
            timeoutSeconds: init.httptimeout,
            headers: headers,
            httpversion: init.httpversion,
            useDefaultHeaders: false,
            statusCodeOK: false);

        if (string.IsNullOrWhiteSpace(rsc))
            return null;

        return ParseSearchRsc(rsc);
    }

    // RSC "flight" stream: a line like  N:[{…},{…}]  whose payload is the results array
    static List<SearchItem> ParseSearchRsc(string rsc)
    {
        foreach (var raw in rsc.Split('\n'))
        {
            string line = raw.TrimEnd('\r');
            int colon = line.IndexOf(':');
            if (colon <= 0)
                continue;

            if (!Regex.IsMatch(line.Substring(0, colon), "^[0-9a-fA-F]+$"))
                continue;

            string payload = line.Substring(colon + 1).TrimStart();
            if (payload.Length == 0 || payload[0] != '[')
                continue;

            try
            {
                if (JsonNode.Parse(payload) is JsonArray arr)
                {
                    var list = ReadItems(arr);
                    if (list.Count > 0)
                        return list;
                }
            }
            catch { }
        }

        // fallback: first [...] array that mentions "slug"
        var m = Regex.Match(rsc, "\\[\\s*\\{.*?\"slug\".*?\\}\\s*\\]", RegexOptions.Singleline);
        if (m.Success)
        {
            try
            {
                if (JsonNode.Parse(m.Value) is JsonArray arr2)
                    return ReadItems(arr2);
            }
            catch { }
        }

        return new List<SearchItem>();
    }

    static List<SearchItem> ReadItems(JsonArray arr)
    {
        var list = new List<SearchItem>();

        foreach (var el in arr)
        {
            if (el is not JsonObject o || o["slug"] == null)
                continue;

            list.Add(new SearchItem
            {
                title = GetStr(o["title"]),
                title_original = GetStr(o["title_original"]),
                slug = GetStr(o["slug"]),
                id = long.TryParse(GetStr(o["id"]), out var idv) ? idv : 0,
                year = int.TryParse(GetStr(o["year"]), out var yv) ? yv : 0,
                rating = double.TryParse(GetStr(o["rating"]),
                    System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out var rv) ? rv : 0,
                type = GetStr(o["type"]),
                cover_url = GetStr(o["cover_url"])
            });
        }

        return list;
    }

    static string GetStr(JsonNode n)
    {
        if (n == null)
            return null;

        return n.GetValueKind() == JsonValueKind.String ? n.GetValue<string>() : n.ToString();
    }

    // ─────────────────────────── Playwright mp4 capture ───────────────────────────
    async Task<List<StreamModel>> CaptureZonaMovie(string moviePageUrl)
    {
        var captured = new ConcurrentDictionary<string, byte>();
        string capturedM3u8 = null;
        int resultSet = 0;

        using (var browser = new PlaywrightBrowser(init.priorityBrowser))
        {
            try
            {
                // no proxy -> server reaches zona directly. keepopen:false -> isolated context per playback.
                var page = await browser.NewPageAsync(init.plugin, keepopen: false).ConfigureAwait(false);
                if (page == null)
                    return null;

                await page.RouteAsync("**/*", async route =>
                {
                    try
                    {
                        string url = route.Request.Url;

                        // HLS-only movies (Black Adam, DC League): the player loads an .m3u8 after autoplay.
                        if (IsZonaM3u8(url))
                        {
                            capturedM3u8 ??= url;
                            if (System.Threading.Interlocked.Exchange(ref resultSet, 1) == 0)
                                browser.SetPageResult(url);
                            await route.ContinueAsync();   // let the manifest actually load
                            return;
                        }

                        if (IsZonaStream(url))
                        {
                            captured.TryAdd(url, 0);

                            // fire the completion only once
                            if (System.Threading.Interlocked.Exchange(ref resultSet, 1) == 0)
                                browser.SetPageResult(url);

                            // fake-fulfill (don't download the 500MB+ body) BUT keep the player happy so it
                            // continues probing the OTHER dubs — aborting here makes it stop after the first dub.
                            try
                            {
                                await route.FulfillAsync(new RouteFulfillOptions
                                {
                                    Status = 206,
                                    Headers = new Dictionary<string, string>
                                    {
                                        ["Content-Type"] = "video/mp4",
                                        ["Content-Range"] = "bytes 0-0/1000000000",
                                        ["Accept-Ranges"] = "bytes"
                                    },
                                    BodyBytes = new byte[] { 0 }
                                });
                            }
                            catch { try { await route.AbortAsync(); } catch { } }
                            return;
                        }

                        await route.ContinueAsync();    // let the player JS run to emit the mp4
                    }
                    catch
                    {
                        try { await route.ContinueAsync(); } catch { }
                    }
                }).ConfigureAwait(false);

                PlaywrightBase.GotoAsync(page, moviePageUrl);   // fire-and-forget nav

                // trigger playback: click + force muted video.play() in every frame (the player is in a
                // nested iframe). Needs chromium arg --autoplay-policy=no-user-gesture-required (init.conf).
                _ = TryStartPlayback(page);
                _ = ForcePlay(page);

                string first = await browser.WaitPageResult(init.captureTimeout).ConfigureAwait(false);
                if (string.IsNullOrEmpty(first))
                    return null;

                if (!string.IsNullOrEmpty(capturedM3u8))
                {
                    // HLS found -> brief settle, no need to wait for progressive-mp4 dubs
                    await Task.Delay(1500).ConfigureAwait(false);
                }
                else
                {
                    // window for ALL dubs (RU/UKR/…) to probe — the player probes each available dub
                    // SEQUENTIALLY, so they trickle in over several seconds. Wait until captures go quiet.
                    int stableMs = 0, waited = 0, lastCount = captured.Count;
                    while (stableMs < 2500 && waited < 9000)
                    {
                        await Task.Delay(500).ConfigureAwait(false);
                        waited += 500;
                        int c = captured.Count;
                        if (c > lastCount) { lastCount = c; stableMs = 0; }
                        else if (!string.IsNullOrEmpty(capturedM3u8)) break;   // HLS appeared meanwhile
                        else stableMs += 500;
                    }
                }
            }
            catch
            {
                return null;
            }
        }   // Dispose() closes page + context

        // prefer progressive mp4 (gives per-dub selection). Only if there's NO mp4 (HLS-only movie),
        // return the captured .m3u8 as a single HLS stream so it at least plays.
        if (captured.IsEmpty)
        {
            if (!string.IsNullOrEmpty(capturedM3u8))
                return new List<StreamModel>
                {
                    new StreamModel
                    {
                        voice = "По умолчанию",
                        qualities = new List<QualityLink> { new QualityLink { quality = "Auto", url = capturedM3u8 } }
                    }
                };
            return null;
        }

        // group by dub, then probe-VERIFY real qualities for each (zona's _<res> suffix is unreliable:
        // some resolutions are 10.8MB placeholders). Dubs probed in parallel.
        var dubs = captured.Keys
            .GroupBy(VoiceOf)
            .Select(g => (voice: g.Key, baseUrl: g.First()))
            .ToList();

        var built = await Task.WhenAll(dubs.Select(async d =>
        {
            var quals = await ProbeQualities(d.baseUrl).ConfigureAwait(false);
            return quals.Count > 0 ? new StreamModel { voice = d.voice, qualities = quals } : null;
        })).ConfigureAwait(false);

        return built.Where(x => x != null).ToList();
    }

    // probe each _<res>.mp4 variant of a dub; keep only the ones that really exist (highest-first)
    async Task<List<QualityLink>> ProbeQualities(string baseUrl)
    {
        if (!Regex.IsMatch(baseUrl, "_\\d{3,4}\\.mp4", RegexOptions.IgnoreCase))
        {
            return await ProbeReal(baseUrl).ConfigureAwait(false)
                ? new List<QualityLink> { new QualityLink { quality = QualityOf(baseUrl), url = baseUrl } }
                : new List<QualityLink>();
        }

        var candidates = new[] { 2160, 1440, 1080, 720, 480 };   // highest first
        var probed = await Task.WhenAll(candidates.Select(async q =>
        {
            string url = Regex.Replace(baseUrl, "_\\d{3,4}\\.mp4", $"_{q}.mp4", RegexOptions.IgnoreCase);
            return (q, url, real: await ProbeReal(url).ConfigureAwait(false));
        })).ConfigureAwait(false);

        var quals = probed
            .Where(x => x.real)
            .Select(x => new QualityLink { quality = $"{x.q}p", url = x.url })
            .ToList();

        // nothing verified but the captured base itself works -> offer it as a single quality
        if (quals.Count == 0 && await ProbeReal(baseUrl).ConfigureAwait(false))
            quals.Add(new QualityLink { quality = QualityOf(baseUrl), url = baseUrl });

        return quals;
    }

    // a real video (>50MB) answers a range past 50MB with 206; the 10.8MB placeholder answers 416
    async Task<bool> ProbeReal(string url)
    {
        try
        {
            var headers = HeadersModel.Init(
                ("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"),
                ("Referer", $"{init.host}/"),
                ("Origin", init.host),
                ("Range", "bytes=52428800-52429000")
            );

            using var resp = await Http.ResponseHeaders(url, timeoutSeconds: 8, headers: headers).ConfigureAwait(false);
            if (resp == null)
                return false;

            int code = (int)resp.StatusCode;
            return code == 206 || code == 200;
        }
        catch { return false; }
    }

    // force muted playback in EVERY frame (player runs in a nested iframe) to trigger the HLS manifest load
    static async Task ForcePlay(IPage page)
    {
        try
        {
            for (int i = 0; i < 12; i++)
            {
                await Task.Delay(2500).ConfigureAwait(false);
                foreach (var fr in page.Frames)
                {
                    try
                    {
                        await fr.EvaluateAsync("() => { document.querySelectorAll('video').forEach(function(v){ try { v.muted = true; v.play(); } catch(e){} }); }").ConfigureAwait(false);
                    }
                    catch { }

                    foreach (var sel in new[] { ".vjs-big-play-button", ".vjs-play-control", "video" })
                    {
                        try
                        {
                            var el = await fr.QuerySelectorAsync(sel).ConfigureAwait(false);
                            if (el != null)
                                await el.ClickAsync(new ElementHandleClickOptions { Timeout = 1000 }).ConfigureAwait(false);
                        }
                        catch { }
                    }
                }
            }
        }
        catch { }
    }

    static async Task TryStartPlayback(IPage page)
    {
        try
        {
            await page.WaitForTimeoutAsync(2500).ConfigureAwait(false);

            foreach (var sel in new[] { ".vjs-big-play-button", "[class*=\"play\" i]", "video", "button" })
            {
                try
                {
                    var el = await page.QuerySelectorAsync(sel).ConfigureAwait(false);
                    if (el != null)
                    {
                        await el.ClickAsync().ConfigureAwait(false);
                        return;
                    }
                }
                catch { }
            }
        }
        catch { }
    }

    // source/quality/junk tags to IGNORE when deriving the dub label
    static readonly HashSet<string> rxSkipTag = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "BDRip","BDRemux","BRRip","WEBRip","WEB","WEBDL","WEBDLRip","HDRip","DVDRip","DVDScr","CAMRip","TS","TC",
        "HDTV","BluRay","Remux","DCPRip","DCP","TVRip","SATRip","Rip","FixColor","Official","MA","AVC","HEVC",
        "x264","x265","H264","H265","HDR","HDR10","SDR","DV","Dolby","Atmos","UHD","4K","DL"
    };

    // dub-TYPE tags -> readable prefix (D=дубляж, MVO=многоголосый, DVO=двухголосый, …)
    static readonly Dictionary<string, string> rxTypeTag = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        {"D","Дубляж"}, {"Dub","Дубляж"}, {"MVO","MVO"}, {"P","MVO"}, {"DVO","DVO"}, {"2VO","DVO"},
        {"AVO","AVO"}, {"VO","VO"}, {"L","Любит."}, {"Sub","Субтитры"}
    };

    // Human dub label from the mp4 filename (release-tag aware). Examples:
    //  "…2022.D.ru.MovieDubbing.Official.BDRip.1080pp_480.mp4" -> "MovieDubbing"
    //  "…2022.1080p.Red.Head.Sound_480.mp4"                    -> "Red Head Sound"
    //  "…2022.D.Ukr.Postmodern.BDRip…"                          -> "Postmodern (укр)"
    //  "…2022.MVO.ru.TVShows.BDRip…"                            -> "MVO TVShows"
    //  "…2022.BDRip.1080p_480.mp4" | "…-2022_480.mp4?vs4-origin" -> "Оригинал"
    static string VoiceOf(string url)
    {
        string name = url;
        int slash = name.LastIndexOf('/');
        if (slash >= 0) name = name.Substring(slash + 1);
        int qm = name.IndexOf('?');
        if (qm >= 0) name = name.Substring(0, qm);
        name = Regex.Replace(name, "_\\d{3,4}\\.mp4$|\\.mp4$", "", RegexOptions.IgnoreCase);

        // dub tags live AFTER the year
        var ym = Regex.Match(name, "(19|20)\\d{2}");
        string tail = ym.Success ? name.Substring(ym.Index + ym.Length) : name;

        var tokens = tail.Split(new[] { '.', '-', '_', ' ' }, StringSplitOptions.RemoveEmptyEntries);
        string type = null, lang = null;
        var studio = new List<string>();

        foreach (var tk in tokens)
        {
            if (Regex.IsMatch(tk, "^\\d{2,4}p{0,2}$", RegexOptions.IgnoreCase)) continue;   // 1080 / 1080p / 1080pp / 480
            if (rxSkipTag.Contains(tk)) continue;
            if (rxTypeTag.TryGetValue(tk, out var tl)) { type ??= tl; continue; }

            string low = tk.ToLowerInvariant();
            if (low == "ru" || low == "rus") { lang ??= "ru"; continue; }
            if (low == "ukr" || low == "ua") { lang ??= "UKR"; continue; }
            if (low == "eng" || low == "en") { lang ??= "ENG"; continue; }

            studio.Add(tk);
        }

        string st = string.Join(" ", studio).Trim();
        string label = st.Length > 0 ? st : (type ?? "Оригинал");

        if (st.Length > 0 && type != null && type != "Дубляж")
            label = type + " " + label;

        if (lang == "UKR") label += " (укр)";
        else if (lang == "ENG") label += " (eng)";

        return label;
    }

    static string QualityOf(string url)
    {
        var q = Regex.Match(url, "(2160|1440|1080|720|480|360)p", RegexOptions.IgnoreCase);
        return q.Success ? q.Groups[1].Value + "p" : "auto";
    }
}
