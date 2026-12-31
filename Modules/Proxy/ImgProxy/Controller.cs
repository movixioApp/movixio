using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;
using Shared;
using Shared.Services;
using Shared.Services.Utilities;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;

namespace ImgProxy;

public class ImgProxyController : BaseController
{
    /// <summary>
    /// GET /imgproxy/&lt;tmdb image path&gt;  e.g.  /imgproxy/t/p/w300/abc.jpg
    /// HIT  -> stream the cached file (zero-copy SendFileAsync).
    /// MISS -> fetch once from the first source that gives it whole, store in the disk cache, serve.
    /// </summary>
    [HttpGet, AllowAnonymous]
    [Route("imgproxy/{*suffix}")]
    async public Task Proxy(string suffix)
    {
        var conf = ModInit.conf;
        var cache = ModInit.cache;

        if (conf == null || cache == null || string.IsNullOrWhiteSpace(suffix))
        {
            Response.StatusCode = 404;
            return;
        }

        // Normalize the path: forward slashes, collapse the "…/w300//abc.jpg" double slash proxy paths make.
        string path = suffix.Replace('\\', '/');
        while (path.Contains("//"))
            path = path.Replace("//", "/");
        path = path.TrimStart('/');

        if (path.Length == 0 || path.Contains(".."))
        {
            Response.StatusCode = 404;
            return;
        }

        string contentType =
            path.EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? "image/png" :
            path.EndsWith(".webp", StringComparison.OrdinalIgnoreCase) ? "image/webp" :
            path.EndsWith(".svg", StringComparison.OrdinalIgnoreCase) ? "image/svg+xml" :
            "image/jpeg";

        // Cache key from the normalized path (bucketed on its first char inside CacheFileWatcher).
        string fileName = Fnv1a.HashName(path);

        #region cache HIT
        if (cache.TryGetValue(fileName, out int len))
        {
            TouchSliding(fileName);   // скользящее окно: этот показ двигает 30-дневный таймер картинки

            Response.Headers["X-Cache-Status"] = "HIT";
            Response.Headers[HeaderNames.CacheControl] = "public,max-age=2592000,immutable"; // 30 дней (браузер тоже кеширует дольше)
            Response.ContentType = contentType;
            if (len > 0) Response.ContentLength = len;

            try
            {
                await Response.SendFileAsync(cache.OutFile(fileName), HttpContext.RequestAborted).ConfigureAwait(false);
                return;
            }
            catch (FileNotFoundException) { cache.Remove(fileName); lastTouch.TryRemove(fileName, out _); } // index/file drift -> fall through and refetch
            catch { return; } // the viewer went away mid-send
        }
        #endregion

        #region cache MISS -> fetch + store
        Response.Headers["X-Cache-Status"] = "MISS";

        byte[] bytes = await FetchImage(conf, path).ConfigureAwait(false);

        if (bytes == null || bytes.Length == 0)
        {
            // no source has it: the picture is missing (the viewer is never sent to an outside host)
            Response.Headers[HeaderNames.CacheControl] = "no-store";
            Response.StatusCode = 404;
            return;
        }

        if (conf.cache_time != 0)
        {
            try
            {
                using var ms = new MemoryStream(bytes, writable: false);
                await cache.TrySave(fileName, ms).ConfigureAwait(false);
            }
            catch { }
        }

        Response.Headers[HeaderNames.CacheControl] = "public,max-age=2592000,immutable"; // 30 дней
        Response.ContentType = contentType;
        Response.ContentLength = bytes.Length;
        await Response.Body.WriteAsync(bytes, HttpContext.RequestAborted).ConfigureAwait(false);
        #endregion
    }

    // ---- Скользящий 30-дневный кеш картинок ----------------------------------------------------------------
    // ModInit.Sweep удаляет файл по времени изменения на диске, поэтому каждый показ двигает это время. Так часто
    // запрашиваемые постеры живут сколько угодно, а не запрашиваемые 30 дней удаляются. На диск пишем не чаще
    // раза в сутки на файл (lastTouch).
    static readonly ConcurrentDictionary<string, long> lastTouch = new();
    static readonly long touchThrottleTicks = TimeSpan.FromDays(1).Ticks;

    static void TouchSliding(string fileName)
    {
        try
        {
            long now = DateTime.UtcNow.Ticks;
            if (lastTouch.TryGetValue(fileName, out var t) && now - t < touchThrottleTicks)
                return;   // трогали < суток назад -> лишний раз на диск не пишем

            if (lastTouch.Count > 100_000)   // защита от неограниченного роста карты троттла
                lastTouch.Clear();

            lastTouch[fileName] = now;

            System.IO.File.SetLastWriteTimeUtc(ModInit.cache.OutFile(fileName), DateTime.UtcNow);   // System.IO.: голый File == ControllerBase.File (MVC)
        }
        catch { }
    }

    /// <summary>
    /// The official image.tmdb.org through the relay, when there is one; then the chosen source; then the others
    /// (<see cref="TmdbPictures"/>): a source that is down or stops halfway leaves no hole on the page.
    /// </summary>
    static async Task<byte[]> FetchImage(ModuleConf conf, string path)
    {
        var sources = new List<TmdbPictures.Source>();

        if (!string.IsNullOrEmpty(conf.relay))
            sources.Add(new(conf.relay, conf.relay_key ?? string.Empty, conf.origin));

        sources.Add(new(conf.fallback?.TrimEnd('/')));
        foreach (string other in conf.mirrors ?? TmdbPictures.Known)
            sources.Add(new(other?.TrimEnd('/')));

        return (await TmdbPictures.Get(path, sources, timeoutSeconds: conf.timeout).ConfigureAwait(false)).bytes;
    }
}
