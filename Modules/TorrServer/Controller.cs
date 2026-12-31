using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Newtonsoft.Json.Linq;
using Shared;
using Shared.Attributes;
using Shared.Models.Base;
using Shared.Services;
using Shared.Services.Pools;
using Shared.Services.Utilities;
using System;
using System.Buffers;
using System.Collections.Frozen;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace TorrServer;

public class TorrServerController : BaseController
{
    #region HttpClient
    internal static readonly HttpClient httpClient = new HttpClient(new SocketsHttpHandler
    {
        // HttpClient drops the Authorization header on redirect, so TorrServer answers 401.
        // Redirects are passed to the client instead, see CopyProxyHttpResponse.
        AllowAutoRedirect = false,
        AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate,
        SslOptions = { RemoteCertificateValidationCallback = (sender, cert, chain, sslPolicyErrors) => true },
        MaxConnectionsPerServer = 100
    })
    {
        BaseAddress = new Uri($"http://{CoreInit.conf.listen.localhost}:{ModInit.conf.tsport}"),
        DefaultRequestHeaders =
        {
            Authorization = new AuthenticationHeaderValue("Basic", CrypTo.Base64($"ts:{ModInit.tspass}")),
        },
        Timeout = TimeSpan.FromSeconds(30)
    };
    #endregion

    #region ts.js
    [HttpGet, AllowAnonymous]
    [Staticache(cacheMinutes: 10, always: true, setHeadersNoCache: true)]
    [Route("ts.js")]
    [Route("ts/js/{token}")]
    public ActionResult Plugin(string token)
    {
        string plugins = FileCache.ReadAllText($"{ModInit.modpath}/plugins.js", "ts.js")
            .Replace("{localhost}", host)
            .Replace("{token}", token ?? string.Empty)
            .Replace("{tshost}", Regex.Replace(host, "^https?://", ""))
            .Replace("{defaultPasswd}", ModInit.conf.defaultPasswd)
            .Replace("{resume}", Resume.On ? "true" : "false")
            .Replace("{accsdb}", CoreInit.conf.accsdb.enable ? "true" : "false");

        return ContentTo(plugins, "application/javascript; charset=utf-8");
    }
    #endregion


    #region admin password
    // TorrServer's own web UI and the endpoints only it uses sit behind TorrServer.adminPasswd (HTTP Basic, any
    // login). Lampa's calls (echo, torrents, stream, cache, viewed, settings "get", search, ffp, gst, download)
    // stay as they were: playback inside Lampa never needs this password.
    static readonly Regex adminPaths = new("^/(ssl|waf|gst/settings|tmdb/settings|torznab/test)(/|$)",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    static bool AdminConfigured => !string.IsNullOrEmpty(ModInit.conf.adminPasswd);

    /// <summary>The admin password was given (or Lampac itself asks).</summary>
    bool AdminAuthorized()
    {
        if (requestInfo.IsLocalRequest)
            return true;

        if (!AdminConfigured || !AuthenticationHeaderValue.TryParse(Request.Headers.Authorization, out var auth)
            || !auth.Scheme.Equals("Basic", StringComparison.OrdinalIgnoreCase) || auth.Parameter == null)
            return false;

        try
        {
            string credentials = Encoding.UTF8.GetString(Convert.FromBase64String(auth.Parameter));
            int separator = credentials.IndexOf(':');
            return separator >= 0 && System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(credentials[(separator + 1)..]), Encoding.UTF8.GetBytes(ModInit.conf.adminPasswd));
        }
        catch (FormatException)
        {
            return false;
        }
    }

    /// <summary>A management request may pass: no password configured, or it was given.</summary>
    bool AdminGate() => !AdminConfigured || AdminAuthorized();

    void AdminChallenge()
    {
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        Response.Headers.WWWAuthenticate = "Basic realm=\"TorrServer\", charset=\"UTF-8\"";
    }

    /// <summary>
    /// A browser opening the page, as opposed to Lampa checking the address in the background: Lampa loads the
    /// TorrServer URL whenever it is set, and plugins.js sets it on every start, so a 401 there showed every user
    /// "не удалось пройти авторизацию". Old browsers without Sec-Fetch-Dest are told apart by what they accept.
    /// </summary>
    bool PageLoad()
    {
        string dest = Request.Headers["Sec-Fetch-Dest"].ToString();
        if (dest.Length > 0)
            return dest == "document" || dest == "iframe";

        return Request.Headers.Accept.ToString().Contains("text/html", StringComparison.OrdinalIgnoreCase);
    }
    #endregion

    #region Main
    [HttpGet, AllowAnonymous]
    [Route("ts")]
    [Route("ts/static/js/{suffix}")]
    async public Task<ActionResult> Main()
    {
        string html = null;
        string pathRequest = Regex.Replace(HttpContext.Request.Path.Value, "^/ts", "");

        // the page itself; its bundle is not secret (and a reverse proxy may cache *.js), what it calls is checked in TorAPI
        if (!pathRequest.Contains(".js") && !AdminGate())
        {
            // Lampa's background check only needs an answer: an empty one, so nothing of the UI is given away
            if (!PageLoad())
            {
                Response.Headers.CacheControl = "no-store";
                return Content(string.Empty, "text/plain; charset=utf-8");
            }

            AdminChallenge();
            return new EmptyResult();
        }

        try
        {
            using (var ctsHttp = CancellationTokenSource.CreateLinkedTokenSource(HttpContext.RequestAborted))
            {
                ctsHttp.CancelAfter(TimeSpan.FromSeconds(5));

                var responseMessage = await httpClient.GetAsync(pathRequest + HttpContext.Request.QueryString.Value, ctsHttp.Token).ConfigureAwait(false);
                html = await responseMessage.Content.ReadAsStringAsync(ctsHttp.Token).ConfigureAwait(false);
            }
        }
        catch (System.Exception ex)
        {
            Serilog.Log.Error(ex, "{Class} {CatchId}", "TorrServerController", "id_gqd64vu0");
        }

        if (html == null)
            return StatusCode(500);

        if (pathRequest.Contains(".js"))
        {
            // The web UI builds every API URL from one base (protocol//host:port); put it under /ts/.
            // Up to MatriX.14x the bundle writes .concat(base,"/echo"), since MatriX.15x `${base}/echo`.
            string key = Regex.Match(html, "\\.concat\\(([^,]+),\"/echo\"").Groups[1].Value;
            if (key.Length > 0)
                html = html.Replace($".concat({key},\"/", $".concat({key},\"/ts/");

            string tkey = Regex.Match(html, "`\\$\\{([A-Za-z_$][\\w$]*)\\}/echo`").Groups[1].Value;
            if (tkey.Length > 0)
                html = html.Replace("`${" + tkey + "}/", "`${" + tkey + "}/ts/");

            return Content(html, "application/javascript; charset=utf-8");
        }
        else
        {
            html = html.Replace("href=\"/", "href=\"/ts/").Replace("src=\"/", "src=\"/ts/");
            html = html.Replace("src=\"./", "src=\"/ts/");
            // MatriX.15x links its icons and manifest relatively (href="site.webmanifest"): from /ts they hit the root
            html = Regex.Replace(html, "(href|src)=\"(?![a-zA-Z][a-zA-Z0-9+.-]*:|/|#)", "$1=\"/ts/");
            return Content(html, "text/html; charset=utf-8");
        }
    }
    #endregion

    #region Bypass
    [AllowAnonymous]
    [HttpGet, HttpPost, HttpHead]
    [Route("ts/echo")]
    [Route("ts/gst/echo")]
    [Route("ts/site.webmanifest")]
    [Route("ts/msx/{suffix}")]
    [Route("ts/search/{suffix}")]
    [Route("ts/torznab/{suffix}")]
    [Route("ts/ffp/{suffix}")]
    public Task Bypass()
    {
        string path = HttpContext.Request.Path.Value;
        return path == "/ts/echo" || path == "/ts/gst/echo" || path == "/ts/site.webmanifest"
            ? TorAPI() : Index();
    }
    #endregion

    #region resume
    /// <summary>ts.js says where the viewer is, see Resume.cs.</summary>
    [AllowAnonymous]
    [HttpGet, Route("ts/resume")]
    public ActionResult ResumeReport(string link, int index, double time, double duration, string card, int next = -1, bool stop = false)
    {
        Response.Headers.CacheControl = "no-store";
        if (CoreInit.conf.accsdb.enable && !requestInfo.IsLocalRequest && MediaAccess.User(HttpContext) == null)
            return Unauthorized();

        if (link?.Length == 40)
            Resume.Report(requestInfo.user_uid ?? requestInfo.IP, card, link, index, time, duration, next, stop);
        return Ok();
    }

    /// <summary>The source of one recording: ffmpeg reads the file through here.</summary>
    [AllowAnonymous]
    [HttpGet, Route("ts/resume/source/{ticket}")]
    public async Task ResumeSource(string ticket)
    {
        var recording = Resume.Source(ticket);
        if (recording == null)
        {
            Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        using var gone = CancellationTokenSource.CreateLinkedTokenSource(HttpContext.RequestAborted, recording.stop.Token);
        var ask = Request.GetTypedHeaders().Range?.Ranges is { Count: 1 } ranges ? ranges.First() : null;
        long from = ask?.From ?? 0;
        using var answer = await Resume.Rest(recording.entry.hash, new Uri(httpClient.BaseAddress, recording.uri), from, ask?.To, gone.Token).ConfigureAwait(false);
        if (answer == null)
        {
            Response.StatusCode = StatusCodes.Status504GatewayTimeout;
            return;
        }

        recording.entry.size = answer.Content.Headers.ContentRange.Length ?? 0;
        recording.entry.type = answer.Content.Headers.ContentType?.ToString();
        Response.StatusCode = StatusCodes.Status206PartialContent;
        Response.ContentType = recording.entry.type;
        Response.ContentLength = answer.Content.Headers.ContentLength;
        Response.Headers.AcceptRanges = "bytes";
        Response.Headers.ContentRange = answer.Content.Headers.ContentRange.ToString();

        await using var body = await answer.Content.ReadAsStreamAsync(gone.Token).ConfigureAwait(false);
        using var nbuf = new BufferPool();
        for (int read; (read = await body.ReadAsync(nbuf.Memory, gone.Token).ConfigureAwait(false)) > 0; from += read)
        {
            // enough is saved: the file ends here for ffmpeg
            if (!recording.Save(from, nbuf.Memory.Span[..read]))
            {
                HttpContext.Abort();
                return;
            }
            await Response.Body.WriteAsync(nbuf.Memory[..read], gone.Token).ConfigureAwait(false);
        }
    }

    /// <summary>A stream that starts in what is saved: from the disk, then on from TorrServer, which is asked for the
    /// rest at once and finds its peers meanwhile.</summary>
    async Task<bool> FromDisk(string hash, int index, Uri uri, AccsUser user)
    {
        var ranges = Request.GetTypedHeaders().Range?.Ranges;
        var ask = ranges?.FirstOrDefault();
        if (ranges?.Count > 1 || (ask != null && ask.From == null))
            return false;

        long from = ask?.From ?? 0;
        var saved = Resume.Find(hash, index, from);
        if (saved == null)
            return false;

        long to = Math.Min(ask?.To ?? long.MaxValue, saved.size - 1), have = Math.Min(saved.RunEnd(from), to);
        FileStream file;
        try { file = Resume.Open(saved); }
        catch (IOException) { return false; }   // deleted this very moment

        await using (file)
        {
            var gone = HttpContext.RequestAborted;
            Response.StatusCode = ask == null ? StatusCodes.Status200OK : StatusCodes.Status206PartialContent;
            Response.ContentType = saved.type;
            Response.ContentLength = to - from + 1;
            Response.Headers.AcceptRanges = "bytes";
            if (ask != null)
                Response.Headers.ContentRange = $"bytes {from}-{to}/{saved.size}";
            if (user != null)
                Response.Headers.CacheControl = "private, no-store";
            if (HttpMethods.IsHead(Request.Method))
                return true;

            // the player is starting: the release goes to TorrServer now. The head and the index of the file are
            // short and the player leaves them soon, what follows them is not asked for until it reads that far
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(gone);
            _ = Releases.Ensure(hash, httpClient, CancellationToken.None);
            Task<HttpResponseMessage> rest = have < to && have - from > 16 << 20 ? Resume.Rest(hash, uri, have + 1, to, stop.Token) : null;
            try
            {
                using var nbuf = new BufferPool();
                while (from <= have)
                {
                    var part = saved.At(from);
                    file.Position = part.at + from - part.from;
                    int read = await file.ReadAsync(nbuf.Memory[..(int)Math.Min(nbuf.Memory.Length, Math.Min(part.to, have) - from + 1)], gone).ConfigureAwait(false);
                    if (read == 0)
                        break;
                    await Response.Body.WriteAsync(nbuf.Memory[..read], gone).ConfigureAwait(false);
                    from += read;
                }

                if (from <= to)
                {
                    rest ??= Resume.Rest(hash, uri, from, to, stop.Token);
                    var answer = from == have + 1 ? await rest.ConfigureAwait(false) : null;
                    if (answer == null)
                    {
                        HttpContext.Abort();   // the player asks again from here
                        return true;
                    }

                    await using var body = await answer.Content.ReadAsStreamAsync(gone).ConfigureAwait(false);
                    for (int read; (read = await body.ReadAsync(nbuf.Memory, gone).ConfigureAwait(false)) > 0;)
                        await Response.Body.WriteAsync(nbuf.Memory[..read], gone).ConfigureAwait(false);
                }
            }
            finally
            {
                stop.Cancel();
                rest?.ContinueWith(static t => t.Result?.Dispose(), CancellationToken.None, TaskContinuationOptions.OnlyOnRanToCompletion, TaskScheduler.Default);
            }
        }
        return true;
    }
    #endregion

    #region TorAPI
    [AllowAnonymous]
    [HttpGet, HttpPost, HttpHead, HttpOptions]
    [Route("ts/{*suffix}")]
    async public Task Index()
    {
        // Preflight carries no user data and never reaches TorrServer.
        if (HttpMethods.IsOptions(Request.Method))
        {
            Response.StatusCode = StatusCodes.Status204NoContent;
            return;
        }

        if (!CoreInit.conf.accsdb.enable || requestInfo.IsLocalRequest || AdminAuthorized())
        {
            await TorAPI().ConfigureAwait(false);
            return;
        }

        var user = MediaAccess.User(HttpContext);
        if (user == null)
        {
            Response.StatusCode = StatusCodes.Status401Unauthorized;
            Response.Headers.WWWAuthenticate = "Basic realm=\"Authorization Required\"";
            return;
        }

        await TorAPI(user).ConfigureAwait(false);
    }

    [NonAction]
    async public Task TorAPI(AccsUser user = null)
    {
        string rawPath = HttpContext.Request.Path.Value ?? "";
        // '-' and '_' are kept: the web UI's lord-icon-2.0.2.js and favicon-32x32.png 404'ed without them
        string pathRequest = Regex.Replace(Regex.Replace(rawPath, "^/ts", "", RegexOptions.IgnoreCase), "[^a-zA-Z0-9\\./_-]", "");

        foreach (string segment in pathRequest.Split('/', StringSplitOptions.RemoveEmptyEntries))
        {
            if (segment.Trim('.').Length == 0)
            {
                HttpContext.Response.StatusCode = 404;
                return;
            }
        }

        string servUri = $"http://{CoreInit.conf.listen.localhost}:{ModInit.conf.tsport}{pathRequest}{HttpContext.Request.QueryString.Value}";
        string absPath = Regex.Replace(new Uri(servUri).AbsolutePath, "/{2,}", "/").TrimEnd('/', '.');
        if (absPath.Length == 0)
            absPath = "/";

        if (absPath.Equals("/shutdown", StringComparison.OrdinalIgnoreCase)
            || absPath.StartsWith("/shutdown/", StringComparison.OrdinalIgnoreCase))
        {
            HttpContext.Response.StatusCode = 404;
            return;
        }

        if (adminPaths.IsMatch(absPath) && !AdminGate())
        {
            AdminChallenge();
            return;
        }

        // "wipe" removes every torrent; the other /torrents actions are Lampa's (add, get, list, rem, drop)
        if (HttpMethods.IsPost(Request.Method) && absPath.Equals("/torrents", StringComparison.OrdinalIgnoreCase))
        {
            Request.EnableBuffering();
            string torrentsJson;
            using (var reader = new StreamReader(Request.Body, Encoding.UTF8, false, leaveOpen: true))
                torrentsJson = await reader.ReadToEndAsync(HttpContext.RequestAborted).ConfigureAwait(false);
            Request.Body.Position = 0;
            Releases.Remember(torrentsJson);

            if (AdminConfigured && Regex.IsMatch(torrentsJson, "\"action\"\\s*:\\s*\"wipe\"", RegexOptions.IgnoreCase) && !AdminAuthorized())
            {
                AdminChallenge();
                return;
            }
        }

        using (var ctsHttp = CancellationTokenSource.CreateLinkedTokenSource(HttpContext.RequestAborted))
        {
            ctsHttp.CancelAfter(TimeSpan.FromSeconds(5));

            #region settings
            if (absPath.StartsWith("/settings", StringComparison.OrdinalIgnoreCase))
            {
                if (HttpContext.Request.Method != "POST")
                {
                    HttpContext.Response.StatusCode = StatusCodes.Status403Forbidden;
                    return;
                }

                using (var reader = new StreamReader(HttpContext.Request.Body, Encoding.UTF8, false, leaveOpen: true))
                {
                    string requestJson = await reader.ReadToEndAsync(ctsHttp.Token).ConfigureAwait(false);

                    if (requestJson.Contains("\"get\""))
                    {
                        var data = new StringContent("{\"action\":\"get\"}", Encoding.UTF8, "application/json");
                        var rs = await httpClient.PostAsync("/settings", data, ctsHttp.Token).ConfigureAwait(false);
                        await rs.Content.CopyToAsync(HttpContext.Response.Body, HttpContext.RequestAborted).ConfigureAwait(false);
                        return;
                    }
                    else if (Shared.Services.Utilities.IPNetwork.IsLocalIp(requestInfo.IP, forced: true) || AdminAuthorized())
                    {
                        var data = new StringContent(requestJson, Encoding.UTF8, "application/json");
                        await httpClient.PostAsync("/settings", data, ctsHttp.Token).ConfigureAwait(false);
                    }
                    else
                    {
                        HttpContext.Response.StatusCode = StatusCodes.Status403Forbidden;
                        return;
                    }

                    await HttpContext.Response.WriteAsync(string.Empty, ctsHttp.Token).ConfigureAwait(false);
                    return;
                }
            }
            #endregion

            #region playlist
            if (absPath.StartsWith("/stream/", StringComparison.OrdinalIgnoreCase) && HttpContext.Request.Query.ContainsKey("m3u"))
            {
                using var playlistResponse = await httpClient.GetAsync(servUri, ctsHttp.Token).ConfigureAwait(false);
                if (playlistResponse.IsSuccessStatusCode)
                {
                    string m3u = await playlistResponse.Content.ReadAsStringAsync(ctsHttp.Token).ConfigureAwait(false);
                    playlistResponse.Content = new StringContent(
                        MediaAccess.Playlist(m3u, playlistResponse.RequestMessage.RequestUri, new Uri(host + "/ts/"), user),
                        Encoding.UTF8, "audio/x-mpegurl");
                }
                await CopyProxyHttpResponse(HttpContext, playlistResponse, user).ConfigureAwait(false);
                return;
            }
            #endregion

            #region gst-playlist
            if (HttpContext.Request.Method == "GET"
                && absPath.StartsWith("/gst/", StringComparison.OrdinalIgnoreCase)
                && absPath.EndsWith(".m3u8", StringComparison.OrdinalIgnoreCase))
            {
                using (var ctsGst = CancellationTokenSource.CreateLinkedTokenSource(HttpContext.RequestAborted))
                {
                    ctsGst.CancelAfter(TimeSpan.FromSeconds(30));

                    try
                    {
                        var gstResponse = await httpClient.GetAsync(servUri, ctsGst.Token).ConfigureAwait(false);

                        if (gstResponse.IsSuccessStatusCode)
                        {
                            string body = await gstResponse.Content.ReadAsStringAsync(ctsGst.Token).ConfigureAwait(false);
                            gstResponse.Content = new StringContent(
                                MediaAccess.Playlist(body, gstResponse.RequestMessage.RequestUri, new Uri(host + "/ts/"), user),
                                Encoding.UTF8,
                                "application/vnd.apple.mpegurl"
                            );
                        }

                        await CopyProxyHttpResponse(HttpContext, gstResponse, user).ConfigureAwait(false);
                    }
                    catch (System.Exception ex)
                    {
                        Serilog.Log.Error(ex, "{Class} {CatchId}", "TorrServerController", "id_gst_playlist");
                        HttpContext.Response.StatusCode = StatusCodes.Status502BadGateway;
                    }
                }
                return;
            }
            #endregion
        }

        if (Resume.On && absPath.StartsWith("/stream", StringComparison.OrdinalIgnoreCase) && Request.Query.ContainsKey("play")
            && !Request.Query.ContainsKey("preload") && !HttpMethods.IsPost(Request.Method)
            && int.TryParse(Request.Query["index"], out int index) && Releases.HashOf(absPath, Request.Query["link"].ToString()) is { } hash)
        {
            Resume.Streamed(hash, index);
            if (await FromDisk(hash, index, new Uri(servUri), user).ConfigureAwait(false))
                return;
        }

        // every /ffp is an ffprobe that reads the torrent: a few at a time, the rest wait for their turn (auto-search,
        // which asks from this very server, has a limit of its own)
        bool probe = !requestInfo.IsLocalRequest && absPath.StartsWith("/ffp/", StringComparison.OrdinalIgnoreCase);
        if (probe)
            await probes.WaitAsync(HttpContext.RequestAborted).ConfigureAwait(false);
        HttpResponseMessage response;
        try { response = await Forward(new Uri(servUri), absPath).ConfigureAwait(false); }
        finally
        {
            if (probe)
                probes.Release();
        }
        if (response == null)
            return;

        string mediaType = response.Content?.Headers.ContentType?.MediaType;
        if (HttpMethods.IsGet(Request.Method) && response.StatusCode == HttpStatusCode.OK
            && (mediaType == "application/vnd.apple.mpegurl" || mediaType == "application/x-mpegurl"
                || mediaType == "audio/mpegurl" || mediaType == "audio/x-mpegurl"))
        {
            string body = await response.Content.ReadAsStringAsync(HttpContext.RequestAborted).ConfigureAwait(false);
            response.Content = new StringContent(
                MediaAccess.Playlist(body, response.RequestMessage.RequestUri, new Uri(host + "/ts/"), user),
                Encoding.UTF8, mediaType);
        }
        await CopyProxyHttpResponse(HttpContext, response, user).ConfigureAwait(false);
    }
    #endregion


    static readonly SemaphoreSlim probes = new(4);

    #region Forward
    /// <summary>
    /// The answer of TorrServer, or null when it gave none and the viewer has been told (502, 504). A stream does not
    /// break because TorrServer let its release go or is starting again (ModInit starts it 10 seconds after it fell):
    /// the release is added again, the request waits. So does a request to open a release.
    /// </summary>
    async Task<HttpResponseMessage> Forward(Uri uri, string absPath)
    {
        string release = HttpMethods.IsGet(Request.Method) || HttpMethods.IsHead(Request.Method)
            ? Releases.HashOf(absPath, Request.Query["link"].ToString())
            : null;
        bool torrents = Request.Body.CanSeek && absPath.Equals("/torrents", StringComparison.OrdinalIgnoreCase);

        for (int attempt = 0; ; attempt++)
        {
            if (torrents)
                Request.Body.Position = 0;

            try
            {
                await Releases.Ensure(release, httpClient, HttpContext.RequestAborted).ConfigureAwait(false);
                return await httpClient.SendAsync(CreateProxyHttpRequest(HttpContext, uri), HttpCompletionOption.ResponseHeadersRead, HttpContext.RequestAborted).ConfigureAwait(false);
            }
            catch (HttpRequestException) when (!HttpContext.RequestAborted.IsCancellationRequested)
            {
                Releases.Forgotten();
                if ((release == null && !torrents) || attempt >= 7)
                {
                    Response.StatusCode = StatusCodes.Status502BadGateway;
                    return null;
                }
            }
            catch (OperationCanceledException) when (!HttpContext.RequestAborted.IsCancellationRequested)
            {
                // no answer within the client's 30 seconds: the release has nobody to give it, or its piece is large and slow
                if (release != null && attempt == 0 && await Loads(release).ConfigureAwait(false))
                    continue;
                Response.StatusCode = StatusCodes.Status504GatewayTimeout;
                return null;
            }

            await Task.Delay(TimeSpan.FromSeconds(2), HttpContext.RequestAborted).ConfigureAwait(false);
        }
    }

    /// <summary>TorrServer is getting this release's bytes right now.</summary>
    async Task<bool> Loads(string hash)
    {
        try
        {
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(HttpContext.RequestAborted);
            limit.CancelAfter(TimeSpan.FromSeconds(5));
            using var ask = new StringContent($"{{\"action\":\"get\",\"hash\":\"{hash}\"}}", Encoding.UTF8, "application/json");
            using var answer = await httpClient.PostAsync("/torrents", ask, limit.Token).ConfigureAwait(false);
            return answer.IsSuccessStatusCode
                && JObject.Parse(await answer.Content.ReadAsStringAsync(limit.Token).ConfigureAwait(false)).Value<double?>("download_speed") > 65536;
        }
        catch { return false; }
    }
    #endregion

    #region CreateProxyHttpRequest
    HttpRequestMessage CreateProxyHttpRequest(HttpContext context, Uri uri)
    {
        var request = context.Request;

        var requestMessage = new HttpRequestMessage();
        var requestMethod = request.Method;
        if (HttpMethods.IsPost(requestMethod))
        {
            var streamContent = new StreamContent(request.Body);
            requestMessage.Content = streamContent;
        }

        foreach (var header in request.Headers)
        {
            if (header.Key.Equals("authorization", StringComparison.OrdinalIgnoreCase))
                continue;

            if (!requestMessage.Headers.TryAddWithoutValidation(header.Key, header.Value.ToArray()) && requestMessage.Content != null)
                requestMessage.Content?.Headers.TryAddWithoutValidation(header.Key, header.Value.ToArray());
        }

        requestMessage.Headers.Host = string.IsNullOrEmpty(CoreInit.conf.listen.host) ? context.Request.Host.Value : CoreInit.conf.listen.host;
        requestMessage.RequestUri = uri;

        requestMessage.Method = HttpMethods.IsGet(request.Method)
            ? HttpMethod.Get
            : HttpMethods.IsHead(request.Method)
                ? HttpMethod.Head
                : HttpMethods.IsPost(request.Method)
                    ? HttpMethod.Post
                    : new HttpMethod(request.Method);

        return requestMessage;
    }
    #endregion

    #region CopyProxyHttpResponse
    static readonly FrozenSet<string> excludedResponseHeaders = new[]
    {
        "transfer-encoding",
        "etag",
        "connection",
        "content-security-policy",
        "content-disposition"
    }.ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    async Task CopyProxyHttpResponse(HttpContext context, HttpResponseMessage responseMessage, AccsUser user = null)
    {
        var response = context.Response;
        response.StatusCode = (int)responseMessage.StatusCode;

        #region UpdateHeaders
        void UpdateHeaders(HttpHeaders headers)
        {
            if (headers == null)
                return;

            foreach (var header in headers)
            {
                string key = header.Key;

                if (excludedResponseHeaders.Contains(key))
                    continue;

                var values = header.Value;

                using (var e = values.GetEnumerator())
                {
                    if (!e.MoveNext())
                        continue;

                    var first = e.Current;

                    response.Headers[key] = e.MoveNext()
                        ? string.Join("; ", values)
                        : first;
                }
            }
        }
        #endregion

        UpdateHeaders(responseMessage.Headers);
        UpdateHeaders(responseMessage.Content?.Headers);

        if (responseMessage.Headers.NonValidated.TryGetValues("Location", out var location))
        {
            string path = location.ToString();
            string media = MediaAccess.Url(path, responseMessage.RequestMessage.RequestUri, new Uri(host + "/ts/"), user);
            if (media != path)
                response.Headers.Location = media;
            else if (path.StartsWith('/') && !path.StartsWith("//") && !path.StartsWith("/ts/", StringComparison.OrdinalIgnoreCase))
                response.Headers.Location = "/ts" + path;
        }

        if (user != null)
            response.Headers.CacheControl = "private, no-store";

        if (responseMessage.StatusCode == HttpStatusCode.PartialContent && !response.Headers.ContainsKey("accept-ranges"))
            response.Headers["accept-ranges"] = "bytes";

        if (HttpMethods.IsHead(context.Request.Method))
            return;

        await using (var responseStream = await responseMessage.Content.ReadAsStreamAsync(context.RequestAborted).ConfigureAwait(false))
        {
            using (var nbuf = new BufferPool())
            {
                int bytesRead;
                var memBuf = nbuf.Memory;

                while ((bytesRead = await responseStream.ReadAsync(memBuf, context.RequestAborted).ConfigureAwait(false)) > 0)
                {
                    if (context.RequestAborted.IsCancellationRequested)
                        break;

                    await response.Body.WriteAsync(memBuf.Slice(0, bytesRead), context.RequestAborted).ConfigureAwait(false);
                }
            }
        }
    }
    #endregion
}
