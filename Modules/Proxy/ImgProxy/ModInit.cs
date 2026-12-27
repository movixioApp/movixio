using Shared;
using Shared.Models.AppConf;
using Shared.Models.Events;
using Shared.Models.Module;
using Shared.Models.Module.Interfaces;
using Shared.Services;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace ImgProxy;

/// <summary>
/// ImgProxy — server-side image proxy + disk cache. All poster/backdrop requests go through
/// /imgproxy/... on our server; the server downloads each image once from imagetmdb.com (which it can reach,
/// unlike blocked TMDB / an unreliable client network), stores it in cache/imgproxy/ and serves it from there.
/// Uses the framework's CacheFileWatcher (bucketed disk cache) with a sweeper of its own (<see cref="Sweep"/>).
/// </summary>
public class ModInit : IModuleLoaded
{
    public static string modpath;
    public static ModuleConf conf;
    public static CacheFileWatcher cache;
    static Timer sweeper;
    static int sweeping;

    public void Loaded(InitspaceModel baseconf)
    {
        modpath = baseconf.path;
        updateConf();
        EventListener.UpdateInitFile += updateConf;

        foreach (var m in conf.limit_map)
            CoreInit.conf.WAF.limit_map.Insert(0, m);

        // Disk cache under cache/imgproxy/<bucket>/<key>. The watcher takes a term only once, at the start, and knows no
        // limit of size, so it is told to keep everything and Sweep() follows the settings.
        CacheFileWatcher.Configure("imgproxy", -1);
        cache = new CacheFileWatcher("imgproxy");
        sweeper = new Timer(_ => Sweep(), null, TimeSpan.FromMinutes(5), TimeSpan.FromMinutes(30));

        // Background home-feed warmer — pre-fills the /tmdb/api/ disk cache (see FeedWarmer). No-op when
        // warm_hosts is empty (e.g. local dev). Starts once even if Loaded() re-runs on init-file reload.
        FeedWarmer.Start();
    }

    public void Dispose()
    {
        EventListener.UpdateInitFile -= updateConf;
        sweeper?.Dispose();
    }

    /// <summary>Deletes what was not shown for cache_time, then the longest not shown until the rest fits in cache_max_mb.</summary>
    static void Sweep()
    {
        if (Interlocked.Exchange(ref sweeping, 1) == 1)
            return;

        try
        {
            var oldest = conf.cache_time < 0 ? DateTime.MinValue : DateTime.UtcNow.AddMinutes(-conf.cache_time);
            long most = conf.cache_max_mb > 0 ? conf.cache_max_mb * 1_000_000L : long.MaxValue, sum = 0;

            var files = new DirectoryInfo(Path.Combine("cache", "imgproxy"))
                .EnumerateFiles("*", new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true })
                .Select(f => (f.Name, f.Length, shown: f.LastWriteTimeUtc)).ToList();   // a shown picture is touched: TouchSliding

            foreach (var f in files.OrderByDescending(f => f.shown))
            {
                sum += f.Length;
                if (f.shown < oldest || sum > most)
                    cache.Remove(f.Name);
            }
        }
        catch (Exception ex) { Serilog.Log.Error(ex, "{Class} {CatchId}", "ImgProxy", "sweep"); }
        finally { Volatile.Write(ref sweeping, 0); }
    }

    void updateConf()
    {
        var was = conf;
        conf = ModuleInvoke.Init("imgproxy", new ModuleConf
        {
            origin = "https://image.tmdb.org",
            relay = "",            // "http://<relay>/fetch?url=" in init.conf: official TMDB from a network that blocks it
            relay_key = "",        // = the relay's PROXY_API_KEY (init.conf, gitignored)
            fallback = "https://imagetmdb.com",
            // 30 дней, но СКОЛЬЗЯЩИЕ: каждый показ картинки двигает её таймер (ImgProxyController.TouchSliding),
            // поэтому часто запрашиваемые постеры живут сколько угодно, а не запрашиваемые 30 дней — удаляются.
            cache_time = 60 * 24 * 30,
            timeout = 20,
            // warm_hosts stays empty here (disabled) — the live server enables it via init.conf.
            warm_key = "4ef0d7355d9ffb5151e987764708ce96",
            warm_lang = "ru",
            warm_interval = 240,
            warm_delay = 45,
            limit_map = new List<WafLimitRootMap>
            {
                new("^/imgproxy/", new WafLimitMap { limit = 200, second = 1 })
            }
        });

        // changed on a running server: at once, not in half an hour or in four
        if (was == null || cache == null)
            return;
        if (was.cache_time != conf.cache_time || was.cache_max_mb != conf.cache_max_mb)
            _ = Task.Run(Sweep);
        if (!conf.warm_hosts.SequenceEqual(was.warm_hosts))
            FeedWarmer.Now();
    }
}
