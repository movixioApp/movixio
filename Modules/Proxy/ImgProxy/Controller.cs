using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;
using Shared;
using Shared.Models.Base;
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
    // Old UA to steer TMDB toward image/jpeg rather than webp (matches TmdbProxy's headersImg intent).
    static readonly IReadOnlyList<HeadersModel> headersImg = HeadersModel.Init(
        ("Accept", "image/jpeg,image/png,image/webp,image/*;q=0.8,*/*;q=0.5"),
        ("User-Agent", "Mozilla/5.0 (Windows NT 6.2; WOW64) AppleWebKit/534.57.2 (KHTML, like Gecko) Version/5.1.7 Safari/534.57.2")
    );

    /// <summary>
    /// GET /imgproxy/&lt;tmdb image path&gt;  e.g.  /imgproxy/t/p/w300/abc.jpg
    /// HIT  -> stream the cached file (zero-copy SendFileAsync).
    /// MISS -> fetch once (official image.tmdb.org via the clean-IP relay, else the imagetmdb.com mirror),
    ///         store in the 2-day disk cache, serve.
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
            TouchSliding(fileName, len);   // скользящее окно: этот показ двигает 30-дневный таймер картинки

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

        #region cache MISS -> fetch (official via relay, else mirror) + store
        Response.Headers["X-Cache-Status"] = "MISS";

        byte[] bytes = await FetchImage(conf, path).ConfigureAwait(false);

        if (bytes == null || bytes.Length == 0)
        {
            // every route failed: the picture is missing (the viewer is never sent to an outside host)
            Response.StatusCode = 404;
            return;
        }

        try
        {
            using var ms = new MemoryStream(bytes, writable: false);
            await cache.TrySave(fileName, ms).ConfigureAwait(false);
        }
        catch { }

        Response.Headers[HeaderNames.CacheControl] = "public,max-age=2592000,immutable"; // 30 дней
        Response.ContentType = contentType;
        Response.ContentLength = bytes.Length;
        await Response.Body.WriteAsync(bytes, HttpContext.RequestAborted).ConfigureAwait(false);
        #endregion
    }

    // ---- Скользящий 30-дневный кеш картинок ----------------------------------------------------------------
    // CacheFileWatcher (Shared, sweeper раз в минуту) удаляет файл по in-memory Ticks = времени сохранения и НЕ
    // обновляет Ticks при чтении -> без этого кеш был бы фиксированным по возрасту. Менять сам CacheFileWatcher
    // нельзя (он в образе, не docker-cp), поэтому двигаем таймер ИЗ МОДУЛЯ: на каждый показ обновляем mtime файла
    // на диске + cache.Add() перечитывает свежий mtime -> двигает Ticks в sweeper'е (и переживает рестарт —
    // Configure перечитывает mtime с диска). Так часто запрашиваемые постеры живут сколько угодно, а не
    // запрашиваемые 30 дней — удаляются. Запись на диск троттлим до раза в сутки на файл (lastTouch).
    static readonly ConcurrentDictionary<string, long> lastTouch = new();
    static readonly long touchThrottleTicks = TimeSpan.FromDays(1).Ticks;

    static void TouchSliding(string fileName, int len)
    {
        try
        {
            long now = DateTime.UtcNow.Ticks;
            if (lastTouch.TryGetValue(fileName, out var t) && now - t < touchThrottleTicks)
                return;   // трогали < суток назад -> лишний раз на диск не пишем

            if (lastTouch.Count > 100_000)   // защита от неограниченного роста карты троттла
                lastTouch.Clear();

            lastTouch[fileName] = now;

            string outFile = ModInit.cache.OutFile(fileName);
            System.IO.File.SetLastWriteTimeUtc(outFile, DateTime.UtcNow);   // System.IO.: голый File == ControllerBase.File (MVC)
            ModInit.cache.Add(fileName, len);                               // перечитать mtime -> сдвинуть Ticks (sweeper)
        }
        catch { }
    }

    /// <summary>
    /// Prefer the OFFICIAL image.tmdb.org through the clean-IP relay (TMDB ToS + our own credentials); fall
    /// back to the imagetmdb.com mirror fetched directly (works before the relay is set up, or if it's down).
    /// Http.Download returns null on any non-200, so a relay 403/502 cleanly triggers the fallback.
    /// </summary>
    async Task<byte[]> FetchImage(ModuleConf conf, string path)
    {
        // 1) OFFICIAL image.tmdb.org via the relay.
        if (!string.IsNullOrEmpty(conf.relay))
        {
            string relayUrl = conf.relay + Uri.EscapeDataString($"{conf.origin}/{path}");
            var relayHeaders = HeadersModel.Init(
                ("x-cors-api-key", conf.relay_key ?? string.Empty),
                ("Accept", "image/jpeg,image/png,image/webp,image/*;q=0.8,*/*;q=0.5")
            );
            try
            {
                var b = await Http.Download(relayUrl, timeoutSeconds: conf.timeout, headers: relayHeaders).ConfigureAwait(false);
                if (b != null && b.Length > 0) return b;
            }
            catch { }
        }

        // 2) Fallback: imagetmdb.com mirror, direct.
        try
        {
            var b = await Http.Download($"{conf.fallback}/{path}", timeoutSeconds: conf.timeout, headers: headersImg).ConfigureAwait(false);
            if (b != null && b.Length > 0) return b;
        }
        catch { }

        // 3) The mirror hasn't got it: the official origin itself. From a network where it is blocked this goes
        //    through the init's globalproxy whose pattern covers tmdb.org.
        if (!string.IsNullOrEmpty(conf.origin) && !conf.origin.Equals(conf.fallback, StringComparison.OrdinalIgnoreCase))
        {
            try
            {
                var b = await Http.Download($"{conf.origin}/{path}", timeoutSeconds: conf.timeout, headers: headersImg).ConfigureAwait(false);
                if (b != null && b.Length > 0) return b;
            }
            catch { }
        }

        return null;
    }
}
