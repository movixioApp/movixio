using Shared.Models.Base;
using Shared.Models.Module;

namespace TmdbProxy;

public class ModuleConf : ModuleBaseConf
{
    public int httpversion { get; set; }

    public int cache_api { get; set; }

    public int cache_img { get; set; }

    public bool responseContentLength { get; set; }

    /// <summary>
    /// A relay that fetches OFFICIAL api.themoviedb.org for us, where it can't be reached directly. Format: a "…/fetch?url=" prefix. Empty = direct.
    /// </summary>
    public string relay { get; set; } = "";

    /// <summary>Shared secret sent as x-cors-api-key to the relay (must equal the relay's PROXY_API_KEY).</summary>
    public string relay_key { get; set; } = "";

    /// <summary>
    /// This server's own TMDB API key (v3, https://www.themoviedb.org/settings/api): sent to TMDB in place of the
    /// public one the Lampa client puts into every request. Empty = the client's key goes as it came.
    /// </summary>
    public string api_key { get; set; } = "";

    /// <summary>
    /// Host the API is fetched from (same /3/... paths). Default = official api.themoviedb.org; a TMDB mirror
    /// such as apitmdb.cub.black can be set when the official host is blocked (RU geo-DNS returns 127.0.0.1).
    /// </summary>
    public string apihost { get; set; } = "api.themoviedb.org";

    /// <summary>Host images are fetched from (same /t/p/... paths). Default image.tmdb.org; e.g. imagetmdb.com.</summary>
    public string imghost { get; set; } = "image.tmdb.org";

    /// <summary>
    /// With a mirror as apihost: ask TMDB itself (api.themoviedb.org) for what the mirror answers as blocked at a
    /// rights holder's request ({"blocked":true}), fails on (5xx) or when it is down. From a network where TMDB is
    /// blocked this needs a globalproxy whose pattern covers themoviedb.org and tmdb.org.
    /// For pictures: when imghost is down or hasn't got one, the other known sources are asked (TmdbPictures.Known).
    /// </summary>
    public bool official { get; set; } = true;


    public TmdbProxyApiConf proxyapi { get; set; }

    public TmdbProxyApiConf proxyimg { get; set; }
}


public class TmdbProxyApiConf : Iproxy
{
    public bool useproxy { get; set; }

    public bool useproxystream { get; set; }

    public string globalnameproxy { get; set; }

    public ProxySettings proxy { get; set; }
}

public class TmdbProxyImageConf : Iproxy
{
    public bool useproxy { get; set; }

    public bool useproxystream { get; set; }

    public string globalnameproxy { get; set; }

    public ProxySettings proxy { get; set; }
}
