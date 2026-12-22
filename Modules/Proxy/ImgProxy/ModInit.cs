using Shared;
using Shared.Models.AppConf;
using Shared.Models.Events;
using Shared.Models.Module;
using Shared.Models.Module.Interfaces;
using Shared.Services;
using System.Collections.Generic;

namespace ImgProxy;

/// <summary>
/// ImgProxy — server-side image proxy + 2-day disk cache. All poster/backdrop requests go through
/// /imgproxy/... on our server; the server downloads each image once from imagetmdb.com (which it can reach,
/// unlike blocked TMDB / an unreliable client network), stores it in cache/imgproxy/ and serves it from there.
/// Uses the framework's CacheFileWatcher (bucketed disk cache with a per-minute TTL sweeper).
/// </summary>
public class ModInit : IModuleLoaded
{
    public static string modpath;
    public static ModuleConf conf;
    public static CacheFileWatcher cache;

    public void Loaded(InitspaceModel baseconf)
    {
        modpath = baseconf.path;
        updateConf();
        EventListener.UpdateInitFile += updateConf;

        foreach (var m in conf.limit_map)
            CoreInit.conf.WAF.limit_map.Insert(0, m);

        // Disk cache under cache/imgproxy/<bucket>/<key>; deletes files older than cache_time minutes.
        CacheFileWatcher.Configure("imgproxy", conf.cache_time);
        cache = new CacheFileWatcher("imgproxy");

        // Background home-feed warmer — pre-fills the /tmdb/api/ disk cache (see FeedWarmer). No-op when
        // warm_hosts is empty (e.g. local dev). Starts once even if Loaded() re-runs on init-file reload.
        FeedWarmer.Start();
    }

    public void Dispose() => EventListener.UpdateInitFile -= updateConf;

    void updateConf()
    {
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
    }
}
