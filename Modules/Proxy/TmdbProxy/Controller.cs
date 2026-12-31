using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using Shared;
using Shared.Attributes;
using Shared.Models.Base;
using Shared.Services;
using Shared.Services.Pools;
using System;
using System.Buffers;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Web;

namespace TmdbProxy;

public class TmdbProxyController : BaseController
{
    #region static
    static readonly HttpClient http2ApiClient = FriendlyHttp.CreateHttp2Client();

    const string tmdbApiHost = "api.themoviedb.org";
    const string tmdbImgHost = "image.tmdb.org";
    #endregion

    #region tmdbproxy.js
    [HttpGet, AllowAnonymous]
    [Staticache(
        cacheMinutes: 10,
        always: true,
        setHeadersNoCache: true
    )]
    [Route("tmdbproxy.js")]
    [Route("tmdbproxy/js/{token}")]
    public ActionResult TmdbProxy(string token)
    {
        string plugin = FileCache.ReadAllText($"{ModInit.modpath}/plugin.js", "tmdbproxy.js")
            .Replace("{localhost}", host)
            .Replace("{token}", HttpUtility.UrlEncode(token));

        return ContentTo(plugin, "application/javascript; charset=utf-8");
    }
    #endregion

    #region LegacyRoutes
    [HttpGet]
    [Route("tmdb/http:/{*suffix}")]
    [Route("tmdb/https:/{*suffix}")]
    [Route("tmdb/api.themoviedb.org/{*suffix}")]
    [Route("tmdb/image.tmdb.org/{*suffix}")]
    public RedirectResult LegacyRoutes()
    {
        ReadOnlySpan<char> path = HttpContext.Request.Path.Value
            .AsSpan()
            .Slice(6);

        string prefix = "api";

        if (path.StartsWith("https:"))
            path = path.Slice(8);
        else if (path.StartsWith("http:"))
            path = path.Slice(7);

        if (path.StartsWith(tmdbImgHost))
        {
            prefix = "img";
            path = path.Slice(tmdbImgHost.Length + 1);
        }
        else
            path = path.Slice(tmdbApiHost.Length + 1);

        if (path.StartsWith("/"))
            path = path.Slice(1);

        if (path.EndsWith('/'))
            path = path[..^1];

        return Redirect($"{host}/tmdb/{prefix}/{path}{HttpContext.Request.QueryString.Value}");
    }
    #endregion

    #region API
    [HttpGet]
    [Staticache(
        always: true,
        setHeadersNoCache: true,
        skipUids: true,
        queryKeys = [".*"]
    )]
    [Route("tmdb/api/{*suffix}")]
    async public Task TmdbAPI()
    {
        HttpContext.Response.ContentType = "application/json; charset=utf-8";

        var proxyManager = ModInit.conf.proxyapi?.useproxy == true
            ? new ProxyManager("tmdb_api", ModInit.conf.proxyapi)
            : null;

        ReadOnlySpan<char> path = RequestPath(HttpContext.Request.Path.Value, "/tmdb/api/");
        string apiHost = string.IsNullOrWhiteSpace(ModInit.conf.apihost) ? tmdbApiHost : ModInit.conf.apihost;
        string apiUri = RequestUri(apiHost, path, HttpContext.Request.Query, ModInit.conf.api_key); // https://api.themoviedb.org/... (or the apihost mirror)

        // TMDB itself, for what a mirror hides or can't give (see below)
        string officialUri = ModInit.conf.official && !apiHost.Equals(tmdbApiHost, StringComparison.OrdinalIgnoreCase)
            ? RequestUri(tmdbApiHost, path, HttpContext.Request.Query, ModInit.conf.api_key)
            : null;

        // Mirror quirk (apitmdb.cubnotrip.top): list endpoints without `page` (e.g. movie/popular) are mis-routed as
        // movie details and 302 to api.themoviedb.org/3/movie/0. TMDB treats a missing page as page=1 and ignores
        // `page` where it doesn't apply, so add it for mirror hosts. The cache key is built from the incoming request.
        if (!apiHost.Equals(tmdbApiHost, StringComparison.OrdinalIgnoreCase) && !HttpContext.Request.Query.ContainsKey("page"))
            apiUri += (apiUri.Contains('?') ? "&" : "?") + "page=1";

        // Where api.themoviedb.org can't be reached directly the OFFICIAL API is fetched through a relay
        // (tmdb.relay). The relay adds the Bearer token and returns JSON; we keep [Staticache] disk-caching on top.
        string fetchUri = apiUri;
        IReadOnlyList<HeadersModel> relayHeaders = null;
        int apiTimeout = 15;
        bool viaRelay = !string.IsNullOrEmpty(ModInit.conf.relay);
        if (viaRelay)
        {
            fetchUri = ModInit.conf.relay + System.Uri.EscapeDataString(apiUri);
            relayHeaders = HeadersModel.Init(("x-cors-api-key", ModInit.conf.relay_key ?? string.Empty));
            apiTimeout = 25;
        }

        var (statusCode, body) = await FetchApi(
            fetchUri,
            relayHeaders,
            apiTimeout,
            ModInit.conf.httpversion,
            proxyManager?.Get(),
            (ModInit.conf.httpversion == 2 && !viaRelay) ? http2ApiClient : null
        ).ConfigureAwait(false);

        bool blocked = statusCode == 200 && Blocked(body);

        // A CUB mirror answers a title blocked at a rights holder's request with {"blocked":true}, and can be down:
        // TMDB itself has the title. api.themoviedb.org isn't reachable from here directly; the init's globalproxy
        // whose pattern covers themoviedb.org carries this request.
        // Not where the block is to stand (LampaWeb.respect_blocked, its middleware says so).
        bool stands = blocked && HttpContext.Items.ContainsKey("respect_blocked");
        if (officialUri != null && !stands && (blocked || statusCode == 0 || statusCode >= 500))
        {
            var official = await FetchApi(officialUri, null, 20, 1, null, null).ConfigureAwait(false);
            if (official.status == 200 && !Blocked(official.body))
            {
                (statusCode, body, blocked) = (200, official.body, false);
            }
        }

        if (statusCode == 0)
        {
            proxyManager?.Refresh();
            HttpContext.Response.StatusCode = StatusCodes.Status408RequestTimeout;
            HttpContext.Response.BodyWriter.Write("{\"status_code\":1,\"status_message\":\"408 Request Timeout\",\"success\":false}"u8);
            return;
        }

        HttpContext.Response.StatusCode = statusCode;

        if (blocked)
        {
            // never kept: the next request asks again
            HttpContext.Features.Set(new StatiCacheEntry(default, false));
        }
        else if (statusCode == 200)
        {
            proxyManager?.Success();

            if (ModInit.conf.cache_api > 0)
                HttpContext.Features.Set(new StatiCacheEntry(DateTimeOffset.Now.AddMinutes(ModInit.conf.cache_api)));
        }

        BodyWriter.Write(body);
    }

    /// <summary>The answer's status and body; status 0 when there was no answer.</summary>
    static async Task<(int status, byte[] body)> FetchApi(string url, IReadOnlyList<HeadersModel> headers, int timeoutSeconds, int httpversion, WebProxy proxy, HttpClient httpClient)
    {
        byte[] body = null;

        var result = await Http.BaseGetReaderAsync(
            async e =>
            {
                using (var ms = new MemoryStream())
                {
                    await e.stream.CopyToAsync(ms, e.ct).ConfigureAwait(false);
                    body = ms.ToArray();
                }
            },
            url: url,
            headers: headers,
            timeoutSeconds: timeoutSeconds,
            httpversion: httpversion,
            proxy: proxy,
            statusCodeOK: false,
            httpClient: httpClient
        ).ConfigureAwait(false);

        return result.success && body != null
            ? ((int)result.response.StatusCode, body)
            : (0, null);
    }

    /// <summary>{"blocked":true}: how CUB's TMDB mirrors answer for a title a rights holder had blocked.</summary>
    static bool Blocked(byte[] body)
    {
        if (body == null || body.Length == 0 || body.Length > 256)
            return false;

        ReadOnlySpan<byte> s = body;
        return s.IndexOf("\"blocked\":true"u8) >= 0 || s.IndexOf("\"blocked\": true"u8) >= 0;
    }
    #endregion

    #region IMG
    [HttpGet]
    [Staticache(always: true)]
    [Route("tmdb/img/{*suffix}")]
    async public Task TmdbIMG()
    {
        string imgHost = string.IsNullOrWhiteSpace(ModInit.conf.imghost) ? tmdbImgHost : ModInit.conf.imghost;

        var proxyManager = ModInit.conf.proxyimg?.useproxy == true
            ? new ProxyManager("tmdb_img", ModInit.conf.proxyimg)
            : null;

        var (bytes, type) = await TmdbPictures.Get(
            RequestPath(HttpContext.Request.Path.Value, "/tmdb/img/").ToString(),
            ModInit.conf.official ? TmdbPictures.Known.Prepend($"https://{imgHost}") : [$"https://{imgHost}"],
            proxyManager?.Get()
        ).ConfigureAwait(false);

        if (bytes == null)
        {
            // no sending the viewer to an outside host: the picture is just missing
            proxyManager?.Refresh();
            HttpContext.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        proxyManager?.Success();

        if (ModInit.conf.cache_img > 0)
            HttpContext.Features.Set(new StatiCacheEntry(DateTimeOffset.Now.AddMinutes(ModInit.conf.cache_img)));

        string p = HttpContext.Request.Path.Value;
        HttpContext.Response.ContentLength = bytes.Length;
        HttpContext.Response.ContentType = type
            ?? (p.EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? "image/png"
              : p.EndsWith(".svg", StringComparison.OrdinalIgnoreCase) ? "image/svg+xml" : "image/jpeg");

        BodyWriter.Write(bytes);
    }
    #endregion

    #region Helpers
    static ReadOnlySpan<char> RequestPath(string pathString, string route)
    {
        ReadOnlySpan<char> path = pathString
            .AsSpan()
            .Slice(route.Length - 1);

        if (path.StartsWith("//"))
            path = path.Slice(1);

        if (path.EndsWith('/'))
            path = path[..^1];

        return path;
    }

    static string RequestUri(ReadOnlySpan<char> host, ReadOnlySpan<char> path, IQueryCollection query, string apiKey = null)
    {
        var uri = StringBuilderPool.ThreadInstance;

        uri.Append("https://")
           .Append(host)
           .Append(path);

        var firstArg = true;

        foreach (var q in query)
        {
            if (CoreInit.SkipQueryKeys.Contains(q.Key))
                continue;

            // the server's own key instead of the client's public one (the answers' cache key stays the client's request)
            if (!string.IsNullOrEmpty(apiKey) && q.Key.Equals("api_key", StringComparison.OrdinalIgnoreCase))
                continue;

            var values = q.Value;
            if (values.Count == 0)
                continue;

            for (int i = 0; i < values.Count; i++)
            {
                var value = values[i];
                if (string.IsNullOrEmpty(value))
                    continue;

                uri.Append(firstArg ? '?' : '&');
                uri.Append(q.Key).Append('=').Append(value);
                firstArg = false;
            }
        }

        if (!string.IsNullOrEmpty(apiKey))
            uri.Append(firstArg ? '?' : '&').Append("api_key=").Append(Uri.EscapeDataString(apiKey));

        return uri.ToString();
    }
    #endregion
}
