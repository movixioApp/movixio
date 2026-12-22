using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Shared;
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Abr;

public class AbrController : BaseController
{
    static readonly HttpClient httpClient = new(new SocketsHttpHandler
    {
        AllowAutoRedirect = false,
        UseProxy = false,
        UseCookies = false
    })
    {
        // covers the wait for headers only: the first request probes the source, which takes up to a minute
        Timeout = TimeSpan.FromSeconds(100)
    };

    static readonly Regex known = new(@"^(abr\.js|health|info|master\.m3u8|s/[0-9a-f]{20}/[va][0-9]{1,4}(\.m3u8|/[0-9]{1,6}\.ts))$");

    static readonly string[] passed = { "Accept-Ranges", "Cache-Control", "Content-Length", "Content-Range", "Content-Type", "Last-Modified" };

    [HttpGet, HttpHead, AllowAnonymous]
    [Route("abr/{**path}")]
    async public Task Index(string path)
    {
        if (!ModInit.conf.enable || path == null || !known.IsMatch(path))
        {
            Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        var site = new Uri(host);
        using var request = new HttpRequestMessage(new HttpMethod(Request.Method), $"{ModInit.conf.url.TrimEnd('/')}/abr/{path}{Request.QueryString.Value}");

        // the transcoder tells this server's own links from foreign ones by the address the viewer opened
        request.Headers.TryAddWithoutValidation("X-Forwarded-Proto", site.Scheme);
        request.Headers.TryAddWithoutValidation("X-Forwarded-Host", site.Authority);
        if (Request.Headers.TryGetValue("Range", out var range))
            request.Headers.TryAddWithoutValidation("Range", range.ToString());

        var aborted = HttpContext.RequestAborted;

        try
        {
            using var answer = await httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, aborted);

            Response.StatusCode = (int)answer.StatusCode;
            foreach (string name in passed)
            {
                if (answer.Headers.NonValidated.TryGetValues(name, out var value) || answer.Content.Headers.NonValidated.TryGetValues(name, out value))
                    Response.Headers[name] = value.ToString();
            }

            // a segment still being encoded has only headers for now: they must reach the player at once
            HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
            await Response.Body.FlushAsync(aborted);

            if (!HttpMethods.IsHead(Request.Method))
                await answer.Content.CopyToAsync(Response.Body, aborted);
        }
        catch (OperationCanceledException) when (aborted.IsCancellationRequested)
        {
            // the player went on (seek, another quality); disposing the answer tells the transcoder
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException or OperationCanceledException)
        {
            if (Response.HasStarted)
                HttpContext.Abort(); // a cut segment must look like a network error, then the player retries
            else
                Response.StatusCode = ex is OperationCanceledException ? StatusCodes.Status504GatewayTimeout : StatusCodes.Status502BadGateway;
        }
    }
}
