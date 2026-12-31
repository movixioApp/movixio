using Shared.Models.Module;
using System.Collections.Generic;

namespace ImgProxy;

public class ModuleConf : ModuleBaseConf
{
    /// <summary>
    /// OFFICIAL TMDB image origin. A server that can't reach it directly goes through <see cref="relay"/>.
    /// </summary>
    public string origin { get; set; } = "https://image.tmdb.org";

    /// <summary>
    /// A relay that fetches the official origin for us, where it is blocked. Format: a "…/fetch?url=" prefix — we append the URL-encoded official image URL.
    /// Empty = no relay.
    /// </summary>
    public string relay { get; set; } = "";

    /// <summary>Shared secret sent as x-cors-api-key to the relay (must equal the relay's PROXY_API_KEY).</summary>
    public string relay_key { get; set; } = "";

    /// <summary>
    /// The chosen source of pictures: asked first (after the relay, when there is one).
    /// "https://image.tmdb.org" = the official host directly.
    /// </summary>
    public string fallback { get; set; } = "https://imagetmdb.com";

    /// <summary>
    /// The sources asked when the chosen one is down, cuts pictures or hasn't got this one.
    /// null = the known ones (TmdbPictures.Known), [] = nobody else is asked.
    /// </summary>
    public List<string> mirrors { get; set; }

    /// <summary>Disk cache TTL in MINUTES, counted from the last time a picture was shown. -1 = never expire, 0 = keep nothing.</summary>
    public int cache_time { get; set; } = 60 * 24 * 2;

    /// <summary>The most the pictures may take on the disk, MB: the ones not shown for the longest go first. 0 = no limit.</summary>
    public int cache_max_mb { get; set; }

    /// <summary>Upstream fetch timeout, seconds.</summary>
    public int timeout { get; set; } = 20;

    // ---- Feed warming (pre-fill the /tmdb/api/ disk cache so cold-start after a restart/24h expiry is instant) ----

    /// <summary>
    /// Base URLs the CLIENT actually uses — each is a distinct Staticache key (key = scheme+Host+path+params).
    /// The warmer replays the home-feed lists through EACH host (hairpin) so the first viewer after a restart
    /// gets warm rows. Empty = warmer disabled. Set in init.conf, e.g.
    /// ["https://example.com", "http://192.0.2.10:9118"].
    /// </summary>
    public List<string> warm_hosts { get; set; } = new List<string>();

    /// <summary>TMDB api_key the Lampa client hardcodes into every /tmdb/api/ URL (it is part of the cache key).</summary>
    public string warm_key { get; set; } = "4ef0d7355d9ffb5151e987764708ce96";

    /// <summary>Interface language the client requests (Storage tmdb_lang, default ru).</summary>
    public string warm_lang { get; set; } = "ru";

    /// <summary>Re-warm period, minutes. Default 4h. &lt;= 0 = warm once at startup only.</summary>
    public int warm_interval { get; set; } = 240;

    /// <summary>Startup delay before the first warm pass, seconds (let the app finish binding + modules load).</summary>
    public int warm_delay { get; set; } = 45;
}
