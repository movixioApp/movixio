using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Shared;
using Shared.Attributes;
using Shared.Models.Base;
using Shared.Services;
using Shared.Services.Pools;
using System;
using System.Buffers;
using System.Collections.Frozen;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web;

namespace CubProxy;

public class CubProxyController : BaseController
{
    #region cubproxy.js
    [HttpGet, AllowAnonymous]
    [Staticache(
        cacheMinutes: 10,
        always: true,
        setHeadersNoCache: true
    )]
    [Route("cubproxy.js")]
    [Route("cubproxy/js/{token}")]
    public ActionResult Plugin(string token)
    {
        string plugin = FileCache.ReadAllText($"{ModInit.modpath}/plugin.js", "cubproxy.js")
            .Replace("{localhost}", host)
            .Replace("{token}", HttpUtility.UrlEncode(token));

        return ContentTo(plugin, "application/javascript; charset=utf-8");
    }
    #endregion

    #region HttpPost
    [HttpPost, AllowAnonymous]
    [Route("cub/{*suffix}")]
    async public Task Bypass()
    {
        using (var ctsHttp = CancellationTokenSource.CreateLinkedTokenSource(HttpContext.RequestAborted))
        {
            ctsHttp.CancelAfter(TimeSpan.FromSeconds(15));

            var init = ModInit.conf;

            string path = HttpContext.Request.Path.Value
                .Substring(5)
                .ToLowerAndTrim();

            int slashIndex = path.IndexOf('/');
            string uri = (slashIndex >= 0 ? path.Substring(slashIndex + 1) : path) + ForeignQuery(HttpContext.Request.QueryString.Value);

            #region telemetry
            if (Telemetry(path, uri))
            {
                HttpContext.Response.ContentType = "application/json; charset=utf-8";
                await HttpContext.Response.WriteAsync("{\"secuses\":true}", ctsHttp.Token);
                return;
            }
            #endregion

            #region checker
            if (path.StartsWith("api/checker") || uri.StartsWith("api/checker"))
            {
                var ct = HttpContext.Request.ContentType;
                if (ct != null && ct.StartsWith("application/x-www-form-urlencoded", StringComparison.OrdinalIgnoreCase))
                {
                    using (var reader = new StreamReader(HttpContext.Request.Body, Encoding.UTF8, false, leaveOpen: true))
                    {
                        string form = await reader.ReadToEndAsync(ctsHttp.Token);
                        await HttpContext.Response.WriteAsync(form.Split('=')[1], ctsHttp.Token);
                        return;
                    }
                }

                HttpContext.Response.ContentType = "text/plain; charset=utf-8";
                HttpContext.Response.StatusCode = StatusCodes.Status400BadRequest;
                HttpContext.Response.BodyWriter.Write("error"u8);
                return;
            }
            #endregion

            var proxyManager = init.useproxy
                ? new ProxyManager("cub_api", init)
                : null;

            var proxy = proxyManager?.Get();

            int dotIndex = path.IndexOf('.');
            string domain = GetDomain(dotIndex >= 0 ? path[..dotIndex] : string.Empty, init.domain);

            string requri = $"{init.scheme}://{domain}/{uri}";

            var client = FriendlyHttp.MessageClient(
                "proxyRedirect",
                Http.HandlerOrNull(requri, proxy),
                out bool disposeHttpClient,
                findNoRedirectClient: false
            );

            try
            {
                using (var request = CreateProxyHttpRequest(HttpContext, new Uri(requri), requestInfo))
                {
                    using (var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ctsHttp.Token).ConfigureAwait(false))
                    {
                        HttpContext.Response.Headers["X-Cache-Status"] = "bypass";
                        await CopyProxyHttpResponse(HttpContext, response, ctsHttp.Token).ConfigureAwait(false);
                    }
                }
            }
            finally
            {
                if (disposeHttpClient)
                    client.Dispose();
            }
        }
    }
    #endregion

    #region HttpGet
    [HttpGet, AllowAnonymous]
    [Staticache(
        always: true,
        setHeadersNoCache: true,
        skipUids: true,
        queryKeys = [".*"]
    )]
    [Route("cub/{*suffix}")]
    public Task Proxy()
    {
        var init = ModInit.conf;

        string path = HttpContext.Request.Path.Value
            .Substring(5)
            .ToLowerAndTrim();

        int dotIndex = path.IndexOf('.');
        string subdomain = dotIndex >= 0 ? path[..dotIndex] : string.Empty;
        string domain = GetDomain(subdomain, init.domain);

        int slashIndex = path.IndexOf('/');
        string uri = (slashIndex >= 0 ? path.Substring(slashIndex + 1) : path) + ForeignQuery(HttpContext.Request.QueryString.Value);

        #region ws
        if (subdomain.Equals("ws"))
        {
            // CUB's socket tells CUB who the viewer is: nobody is sent there
            HttpContext.Response.StatusCode = StatusCodes.Status404NotFound;
            return Task.CompletedTask;
        }
        #endregion

        #region telemetry
        if (Telemetry(path, uri))
        {
            HttpContext.Response.ContentType = "application/json; charset=utf-8";
            HttpContext.Response.StatusCode = StatusCodes.Status200OK;
            HttpContext.Response.BodyWriter.Write(uri.StartsWith("api/ad/get/") ? "{\"ad\":[]}"u8 : "{\"secuses\":true}"u8);
            return Task.CompletedTask;
        }
        #endregion

        #region checker
        if (path.StartsWith("api/checker") || uri.StartsWith("api/checker"))
        {
            HttpContext.Response.ContentType = "text/plain; charset=utf-8";
            HttpContext.Response.StatusCode = StatusCodes.Status200OK;
            HttpContext.Response.BodyWriter.Write("ok"u8);
            return Task.CompletedTask;
        }
        #endregion

        #region blacklist
        if (uri.StartsWith("api/plugins/blacklist"))
        {
            HttpContext.Response.ContentType = "application/json; charset=utf-8";
            HttpContext.Response.StatusCode = StatusCodes.Status200OK;
            HttpContext.Response.BodyWriter.Write("[]"u8);
            return Task.CompletedTask;
        }
        #endregion

        #region ads
        if (uri.StartsWith("api/ad/vast"))
        {
            return HttpContext.Response.WriteAsJsonAsync(new
            {
                secuses = true,
                ad = Array.Empty<string>(),
                day_of_month = DateTime.Now.Day,
                days_in_month = 31,
                month = DateTime.Now.Month
            }, HttpContext.RequestAborted);
        }
        #endregion

        return ProxyAsync(init, path, uri, subdomain, domain);
    }

    async Task ProxyAsync(ModuleConf init, string path, string uri, string subdomain, string domain)
    {
        using (var ctsHttp = CancellationTokenSource.CreateLinkedTokenSource(HttpContext.RequestAborted))
        {
            ctsHttp.CancelAfter(TimeSpan.FromSeconds(15));

            #region geo
            if (subdomain.Equals("geo"))
            {
                string country = requestInfo.Country;
                if (country == null)
                    country = await mylocalip();

                await HttpContext.Response.WriteAsync(country ?? string.Empty, ctsHttp.Token);
                return;
            }
            #endregion

            var proxyManager = init.useproxy
                ? new ProxyManager("cub_api", init)
                : null;

            var proxy = proxyManager?.Get();
            string requri = $"{init.scheme}://{domain}/{uri}";

            if (HttpContext.Request.Headers.ContainsKey("token") || HttpContext.Request.Headers.ContainsKey("profile"))
            {
                #region bypass
                var client = FriendlyHttp.MessageClient(
                    "proxyRedirect",
                    Http.HandlerOrNull(requri, proxy),
                    out bool disposeHttpClient,
                    findNoRedirectClient: false
                );

                try
                {
                    using (var request = CreateProxyHttpRequest(HttpContext, new Uri(requri), requestInfo))
                    {
                        using (var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ctsHttp.Token).ConfigureAwait(false))
                        {
                            HttpContext.Response.Headers["X-Cache-Status"] = "bypass";
                            await CopyProxyHttpResponse(HttpContext, response, ctsHttp.Token).ConfigureAwait(false);
                        }
                    }
                }
                finally
                {
                    if (disposeHttpClient)
                        client.Dispose();
                }
                #endregion
            }
            else
            {
                #region headers
                // only the user agent: none of the viewer's cookies go to CUB
                var headers = HeadersModel.Init();

                if (subdomain == "tmdb" && init.viewru)
                    headers.Add(new("cookie", "viewru=1"));

                headers.Add(new("user-agent", HttpContext.Request.Headers.UserAgent.ToString()));
                #endregion

                // tmdb.<domain>/3/... is CUB's copy of TMDB's API: kept back until it is known not to be a block
                if (subdomain == "tmdb" && uri.StartsWith("3/", StringComparison.Ordinal))
                {
                    await TmdbAsync(init, requri, uri, headers, proxy, proxyManager).ConfigureAwait(false);
                    return;
                }

                // the whole answer first: CUB may stop halfway, and half an answer must not go out
                using var answer = new MemoryStream();

                var result = await Http.BaseGetReaderAsync(
                    e => e.stream.CopyToAsync(answer, e.ct),
                    url: requri,
                    headers: headers,
                    timeoutSeconds: 15,
                    proxy: proxy,
                    statusCodeOK: false
                ).ConfigureAwait(false);

                if (result.success)
                {
                    CopyResponseHeaders(HttpContext, result.response);

                    BodyWriter.Write(answer.GetBuffer().AsSpan(0, (int)answer.Length));

                    if (result.response.StatusCode == HttpStatusCode.OK)
                    {
                        proxyManager?.Success();

                        if (ModInit.conf.cache_api > 0)
                            HttpContext.Features.Set(new StatiCacheEntry(DateTimeOffset.Now.AddMinutes(ModInit.conf.cache_api)));
                    }
                    else
                        proxyManager?.Refresh();

                    if (result.response.Content.Headers.TryGetValues("Content-Type", out var _contentType))
                        HttpContext.Response.ContentType = _contentType?.FirstOrDefault();
                    else
                    {
                        HttpContext.Response.ContentType = Path.GetExtension(HttpContext.Request.Path.Value) switch
                        {
                            ".jpg" or ".jpeg" => "image/jpeg",
                            ".png" => "image/png",
                            ".gif" => "image/gif",
                            ".webp" => "image/webp",
                            ".ico" => "image/x-icon",
                            ".svg" => "image/svg+xml",
                            ".mp4" => "video/mp4",
                            ".js" => "application/javascript",
                            ".css" => "text/css",
                            _ => "application/octet-stream"
                        };
                    }

                    if (result.response.Content.Headers.ContentLength.HasValue && !CoreInit.ContainsMimeTypes(HttpContext.Response.ContentType))
                        HttpContext.Response.ContentLength = result.response.Content.Headers.ContentLength.Value;
                }
                else
                {
                    // no sending the viewer to CUB instead; the failure is not kept, the next request asks again
                    proxyManager?.Refresh();
                    HttpContext.Features.Set(new StatiCacheEntry(default, false));
                    HttpContext.Response.StatusCode = StatusCodes.Status502BadGateway;
                }
            }
        }
    }

    /// <summary>
    /// CUB answers a title blocked at a rights holder's request with 500 or {"blocked":true}; TMDB itself has it.
    /// api.themoviedb.org isn't reachable from here directly: the init's globalproxy whose pattern covers
    /// themoviedb.org carries the request. Not where the block is to stand (LampaWeb.respect_blocked, its middleware
    /// says so).
    /// </summary>
    async Task TmdbAsync(ModuleConf init, string requri, string uri, IReadOnlyList<HeadersModel> headers, WebProxy proxy, ProxyManager proxyManager)
    {
        var (status, body) = await FetchJson(requri, headers, 15, proxy).ConfigureAwait(false);

        bool stands = Blocked(body) && HttpContext.Items.ContainsKey("respect_blocked");
        if (!stands && (status != 200 || Blocked(body)))
        {
            var official = await FetchJson($"https://api.themoviedb.org/{uri}", null, 20, null).ConfigureAwait(false);
            if (official.status == 200 && !Blocked(official.body))
                (status, body) = official;
        }

        if (status == 0)
        {
            proxyManager?.Refresh();
            HttpContext.Response.StatusCode = StatusCodes.Status502BadGateway;
            return;
        }

        HttpContext.Response.StatusCode = status;
        HttpContext.Response.ContentType = "application/json; charset=utf-8";

        if (status == 200 && !Blocked(body))
        {
            proxyManager?.Success();

            if (init.cache_api > 0)
                HttpContext.Features.Set(new StatiCacheEntry(DateTimeOffset.Now.AddMinutes(init.cache_api)));
        }
        else
        {
            // a block or an error is never kept: the next request asks again
            HttpContext.Features.Set(new StatiCacheEntry(default, false));
        }

        BodyWriter.Write(body);
    }

    /// <summary>The answer's status and body; status 0 when there was no answer.</summary>
    static async Task<(int status, byte[] body)> FetchJson(string url, IReadOnlyList<HeadersModel> headers, int timeoutSeconds, WebProxy proxy)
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
            proxy: proxy,
            statusCodeOK: false
        ).ConfigureAwait(false);

        return result.success && body != null
            ? ((int)result.response.StatusCode, body)
            : (0, null);
    }

    static bool Blocked(byte[] body)
    {
        if (body == null || body.Length == 0 || body.Length > 256)
            return false;

        ReadOnlySpan<byte> s = body;
        return s.IndexOf("\"blocked\":true"u8) >= 0 || s.IndexOf("\"blocked\": true"u8) >= 0;
    }
    #endregion


    #region CreateProxyHttpRequest
    static readonly FrozenSet<string> excludedRequestHeaders = new[]
    {
        "host",
        "origin",
        "referer",
        "content-disposition",
        "accept-encoding",
        // who the viewer is: cookies, an account's token and profile (the local account keeps its own token where
        // Lampa keeps CUB's), the viewer's address
        "cookie",
        "token",
        "profile",
        "forwarded",
        "via",
        "cf-connecting-ip",
        "true-client-ip",
        "cf-ipcountry",
        "cf-ray",
        "cf-visitor",
        "cdn-loop"
    }.ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// The query without the viewer's identifiers (email, uid, token…), as the client sent it otherwise.
    /// </summary>
    static string ForeignQuery(string query)
    {
        if (string.IsNullOrEmpty(query) || query == "?")
            return string.Empty;

        string kept = string.Join("&", query
            .TrimStart('?')
            .Split('&', StringSplitOptions.RemoveEmptyEntries)
            .Where(p => !CoreInit.SkipQueryKeys.Contains(Uri.UnescapeDataString(p.Split('=', 2)[0]))));

        return kept.Length > 0 ? "?" + kept : string.Empty;
    }

    /// <summary>
    /// What would only tell CUB what is watched and shown here: the history ping (tmdb./watch), metrics, ad loads and
    /// ad stats, AI view statistics. Answered here; CUB is not asked.
    /// </summary>
    static bool Telemetry(string path, string uri)
    {
        return (path.StartsWith("tmdb.") && uri.StartsWith("watch"))
            || uri.StartsWith("api/metric/")
            || uri.StartsWith("api/ad/stat")
            || uri.StartsWith("api/ad/get/")
            || uri.StartsWith("api/ai/");
    }

    static HttpRequestMessage CreateProxyHttpRequest(HttpContext context, Uri uri, RequestModel requestInfo)
    {
        var request = context.Request;

        var requestMessage = new HttpRequestMessage();

        var requestMethod = request.Method;
        if (HttpMethods.IsPost(requestMethod))
        {
            var streamContent = new StreamContent(request.Body);
            requestMessage.Content = streamContent;
        }

        #region Headers
        foreach (var header in request.Headers)
        {
            string key = header.Key;

            if (excludedRequestHeaders.Contains(key))
                continue;

            if (key.StartsWith("x-", StringComparison.OrdinalIgnoreCase))
                continue;

            if (!requestMessage.Headers.TryAddWithoutValidation(header.Key, header.Value.ToArray()))
            {
                if (requestMessage.Content?.Headers != null)
                    requestMessage.Content.Headers.TryAddWithoutValidation(header.Key, header.Value.ToArray());
            }
        }
        #endregion

        requestMessage.Headers.Host = uri.Authority;
        requestMessage.RequestUri = uri;
        requestMessage.Version = HttpVersion.Version11;

        requestMessage.Method = HttpMethods.IsGet(request.Method)
            ? HttpMethod.Get
            : HttpMethods.IsPost(request.Method)
                ? HttpMethod.Post
                : new HttpMethod(request.Method);

        return requestMessage;
    }
    #endregion

    #region CopyProxyHttpResponse
    async Task CopyProxyHttpResponse(HttpContext context, HttpResponseMessage responseMessage, CancellationToken ct)
    {
        var response = context.Response;
        CopyResponseHeaders(context, responseMessage);

        await using (var responseStream = await responseMessage.Content.ReadAsStreamAsync(ct).ConfigureAwait(false))
        {
            if (ct.IsCancellationRequested)
                return;

            using (var nbuf = new BufferPool())
            {
                int bytesRead;
                var memBuf = nbuf.Memory;

                while ((bytesRead = await responseStream.ReadAsync(memBuf, ct).ConfigureAwait(false)) > 0)
                {
                    if (ct.IsCancellationRequested)
                        break;

                    await response.Body.WriteAsync(memBuf.Slice(0, bytesRead), ct).ConfigureAwait(false);
                }
            }
        }
    }
    #endregion

    #region CopyResponseHeaders
    static readonly FrozenSet<string> excludedResponseHeaders = new[]
    {
        "server",
        "transfer-encoding",
        "etag",
        "connection",
        "content-security-policy",
        "content-disposition",
        // CUB's cookies would come back to it with the viewer's next requests
        "set-cookie"
    }.ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    static void CopyResponseHeaders(HttpContext context, HttpResponseMessage responseMessage)
    {
        var response = context.Response;
        response.StatusCode = (int)responseMessage.StatusCode;

        void UpdateHeaders(HttpHeaders headers)
        {
            if (headers == null)
                return;

            foreach (var header in headers)
            {
                string key = header.Key;

                if (excludedResponseHeaders.Contains(key))
                    continue;

                if (key.StartsWith("x-", StringComparison.OrdinalIgnoreCase) ||
                    key.StartsWith("alt-", StringComparison.OrdinalIgnoreCase))
                    continue;

                if (key.StartsWith("access-control", StringComparison.OrdinalIgnoreCase))
                    continue;

                var values = header.Value;
                response.Headers[key] = header.Value.ToArray();
            }
        }

        UpdateHeaders(responseMessage.Headers);
        UpdateHeaders(responseMessage.Content?.Headers);
    }
    #endregion


    #region Helpers
    static string GetDomain(string subdomain, string domain)
    {
        if (subdomain is "geo" or "tmdb" or "tmapi" or "apitmdb" or "imagetmdb" or "cdn" or "ad" or "ws")
        {
            var uri = StringBuilderPool.ThreadInstance;

            uri.Append(subdomain)
               .Append('.')
               .Append(domain);

            return uri.ToString();
        }

        return domain;
    }
    #endregion
}
