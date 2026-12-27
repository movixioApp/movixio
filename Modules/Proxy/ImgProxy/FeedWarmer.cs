using Shared.Services;
using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;

namespace ImgProxy;

/// <summary>
/// Pre-warms the home-feed TMDB lists into the /tmdb/api/ Staticache disk cache. That cache is ephemeral
/// (wiped on every container recreate), so without warming the FIRST viewer after each deploy/restart waits
/// ~0.5s per row while Lampac cold-fetches each list through the relay. The warmer refills the cache on
/// startup (after warm_delay) and every warm_interval minutes.
///
/// Cache-key match (Core/Middlewares/Staticache, queryKeys=[".*"], skipUids): the key is
/// FNV1a(scheme + Host + path + all non-skip query params). api_key IS part of the key; email/uid/token are NOT.
/// The Lampa client (main$2, app.min.js:20710-20817) requests
///   {host}/tmdb/api/3/&lt;list&gt;?api_key=&lt;K&gt;&amp;language=ru&amp;page=1
/// (the 'main' activity carries page:1; the client hardcodes api_key). So the warmer replays the SAME URL per
/// host via hairpin — identical scheme, host, path and query — landing on the exact files the client reads.
/// </summary>
public static class FeedWarmer
{
    static int started;
    static readonly SemaphoreSlim early = new(0, 1);

    /// <summary>The hosts have changed: the next pass is now.</summary>
    public static void Now()
    {
        try { early.Release(); } catch (SemaphoreFullException) { }
    }

    // The 8 fixed home rows + person seed (main$2, app.min.js:20710-20817).
    static readonly string[] lists =
    {
        "movie/now_playing", "trending/movie/day", "trending/movie/week", "movie/upcoming",
        "movie/popular", "trending/tv/week", "movie/top_rated", "tv/top_rated", "person/popular",
    };

    // genres$1.movie discover rows (with_genres).
    static readonly int[] genres =
    { 28, 12, 16, 35, 80, 99, 18, 10751, 14, 36, 27, 10402, 9648, 10749, 878, 10770, 53, 10752, 37 };

    // partKeywords discover rows (with_keywords).
    static readonly int[] keywords =
    { 9663, 9717, 9882, 10349, 12377, 10873, 9748, 703, 14544, 3133, 9951, 6149, 5484, 470, 10617 };

    public static void Start()
    {
        // Loaded() may run again on init-file reload — only ever launch the loop once.
        if (Interlocked.Exchange(ref started, 1) == 1)
            return;

        _ = Task.Run(LoopAsync);
    }

    static async Task LoopAsync()
    {
        int delay = ModInit.conf?.warm_delay ?? 45;
        await Task.Delay(TimeSpan.FromSeconds(delay < 1 ? 1 : delay)).ConfigureAwait(false);

        while (true)
        {
            try
            {
                var conf = ModInit.conf;
                if (conf?.warm_hosts != null && conf.warm_hosts.Count > 0)
                    await WarmOnce(conf).ConfigureAwait(false);
            }
            catch { /* never let a failure kill the loop */ }

            int minutes = ModInit.conf?.warm_interval ?? 240;
            if (minutes <= 0)
                return; // periodic disabled -> warm once at startup only
            await early.WaitAsync(TimeSpan.FromMinutes(minutes)).ConfigureAwait(false);
        }
    }

    static async Task WarmOnce(ModuleConf conf)
    {
        var urls = BuildUrls(conf);

        // Modest concurrency so the hairpin burst doesn't trip the WAF per-IP limiter.
        using var gate = new SemaphoreSlim(3);
        var tasks = new List<Task>(urls.Count);

        foreach (var url in urls)
        {
            await gate.WaitAsync().ConfigureAwait(false);
            tasks.Add(Task.Run(async () =>
            {
                try { await Http.Get(url, timeoutSeconds: 30, weblog: false).ConfigureAwait(false); }
                catch { }
                finally { gate.Release(); }
            }));
        }

        await Task.WhenAll(tasks).ConfigureAwait(false);
    }

    static List<string> BuildUrls(ModuleConf conf)
    {
        string key = conf.warm_key ?? string.Empty;
        string lang = string.IsNullOrEmpty(conf.warm_lang) ? "ru" : conf.warm_lang;
        string tail = "api_key=" + key + "&language=" + lang + "&page=1";

        // path?query for every home list (query-param ORDER is irrelevant — the cache key sorts keys Ordinal).
        var suffixes = new List<string>(lists.Length + genres.Length + keywords.Length);
        foreach (var l in lists)
            suffixes.Add(l + "?" + tail);
        foreach (var g in genres)
            suffixes.Add("discover/movie?with_genres=" + g + "&" + tail);
        foreach (var k in keywords)
            suffixes.Add("discover/movie?with_keywords=" + k + "&" + tail);

        // CUB catalog sorts (client data$3.sort). Browsing a category hits /cub/tmdb./?sort=..&page=.. which
        // proxies cub.red; the response is disk-cached (Staticache, email/uid skip-listed). Warming the
        // defaults keeps the CUB catalog instant right after a restart too — the /tmdb/api/ home rows above
        // don't cover it. Only the default/no-filter sorts (first 2 pages) are warmed; filtered/genre/year
        // combinations are unbounded and stay cache-on-first-open.
        string[] cubSorts = { "now", "now_playing", "top", "airing" };

        var urls = new List<string>(suffixes.Count * conf.warm_hosts.Count);
        foreach (var host in conf.warm_hosts)
        {
            if (string.IsNullOrWhiteSpace(host))
                continue;

            string b = host.TrimEnd('/') + "/tmdb/api/3/";
            foreach (var s in suffixes)
                urls.Add(b + s);

            string cub = host.TrimEnd('/') + "/cub/tmdb./?";
            for (int page = 1; page <= 2; page++)
            {
                urls.Add(cub + "page=" + page);                 // default (no sort)
                foreach (var cs in cubSorts)
                    urls.Add(cub + "sort=" + cs + "&page=" + page);
            }
        }
        return urls;
    }
}
