using GStreamer.Models;
using GStreamer.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Win32.SafeHandles;
using Shared;
using Shared.Attributes;
using Shared.Services;
using Shared.Services.Pools;
using Shared.Services.Utilities;
using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Web;

namespace GStreamer;

public class GStreamerController : BaseController
{
    #region gst.js
    [AllowAnonymous]
    [Staticache(10, always: true, setHeadersNoCache: true)]
    [HttpGet("/gst.js")]
    [HttpGet("/gst/js/{token}")]
    public ActionResult GstJs(string token)
    {
        if (!ModInit.conf.enable)
            return Content(string.Empty, "application/javascript; charset=utf-8");

        var plugin = FileCache.ReadAllText($"{ModInit.modpath}/plugins/gst.js", "gst.js")
            .Replace("{localhost}", CoreInit.Host(HttpContext))
            .Replace("{token}", HttpUtility.UrlEncode(token));

        return ContentTo(plugin, "application/javascript; charset=utf-8");
    }
    #endregion

    #region tracks.js
    [HttpGet, AllowAnonymous]
    [Staticache(10, always: true, setHeadersNoCache: true)]
    [Route("gst/tracks.js")]
    [Route("gst/tracks/js/{token}")]
    public ActionResult Tracks(string token)
    {
        string plugin = FileCache.ReadAllText($"{ModInit.modpath}/plugins/tracks.js", "gstracks.js")
            .Replace("{localhost}", host)
            .Replace("{token}", HttpUtility.UrlEncode(token));

        return ContentTo(plugin, "application/javascript; charset=utf-8");
    }
    #endregion


    #region add
    [HttpGet("/gst/add")]
    public async Task<ActionResult> Add(string link, string linkencode, string uid, string token, int audio)
    {
        SetHeadersNoCache();

        if (!ModInit.conf.enable)
            return StatusCode(403);

        string user_id = uid ?? token;
        if (ModInit.conf.allowed_uids != null && !ModInit.conf.allowed_uids.Contains(user_id))
            return StatusCode(401);

        var gstask = await GService.GetOrAdd(link ?? CrypTo.DecodeBase64(linkencode), user_id, audio);
        if (gstask.task == null)
            return NoTask(gstask.error);

        var task = gstask.task;

        return Json(new
        {
            id = task.id.ToString(),
            task.user_uid,
            hls = $"{host}/gst/{task.id}/master.m3u8",
            audio = (int?)task.Audio, // a plain 0 is left out of the answer, a client must see it
            task.probe
        });
    }
    #endregion

    #region remove
    [AllowAnonymous]
    [HttpGet("/gst/remove")]
    public ActionResult Remove(ulong id)
    {
        SetHeadersNoCache();

        if (!ModInit.conf.enable)
            return StatusCode(403);

        return GService.Release(id)
            ? Json(new { success = true })
            : StatusCode(404);
    }
    #endregion

    #region heartbeat
    [AllowAnonymous]
    [HttpGet("/gst/{id}/heartbeat")]
    public ActionResult Heartbeat(ulong id)
    {
        SetHeadersNoCache();

        if (!ModInit.conf.enable)
            return StatusCode(403);

        // heartbeat остаётся Get-only (НЕ пересобирает): иначе воспроизведённый id стал бы DoS-рычагом
        // (аноним реплеит id -> заставляет сервер тянуть торрент). Пересборку делают только seg/master/video/init,
        // а их клиент шлёт лишь когда реально играет -> задача и так держится живой.
        // ВАЖНО: отдаём ВАЛИДНЫЙ JSON, а не пустой Ok(). Клиент дёргает heartbeat через Lampa net.native, который
        // ПАРСИТ тело как JSON — пустой 200 давал ошибку разбора -> armManifestRetry ложно считал живую задачу
        // «мёртвой» и пересоздавал её (петля: 5с воспроизведения -> preroll -> рестарт). {"alive":true} = живая.
        if (GService.Get(id) != null)
            return Content("{\"alive\":true}", "application/json; charset=utf-8");

        return StatusCode(404);
    }
    #endregion

    #region probe
    [HttpGet("/gst/probe")]
    public async Task<ActionResult> Probe(string link, string linkencode, string uid, string token)
    {
        SetHeadersNoCache();

        if (!ModInit.conf.enable)
            return StatusCode(403);

        string user_id = uid ?? token;
        if (ModInit.conf.allowed_uids != null && !ModInit.conf.allowed_uids.Contains(user_id))
            return StatusCode(401);

        string sourceUrl = link;
        if (string.IsNullOrEmpty(sourceUrl) && !string.IsNullOrEmpty(linkencode))
            sourceUrl = CrypTo.DecodeBase64(linkencode);

        var result = await GService.GetProbe(sourceUrl).ConfigureAwait(false);
        if (result.probe == null)
        {
            HttpContext.Response.StatusCode = StatusCodes.Status502BadGateway;
            return Content(result.error);
        }

        return Json(result.probe);
    }
    #endregion


    #region start.m3u8
    [HttpGet("/gst/start.m3u8")]
    public async Task<ActionResult> Start(string link, string linkencode, string uid, string token, int audio)
    {
        if (!ModInit.conf.enable)
            return StatusCode(403);

        string user_id = uid ?? token;
        if (ModInit.conf.allowed_uids != null && !ModInit.conf.allowed_uids.Contains(user_id))
            return StatusCode(401);

        var gstask = await GService.GetOrAdd(link ?? CrypTo.DecodeBase64(linkencode), user_id, audio);
        if (gstask.task == null)
            return NoTask(gstask.error);

        return LocalRedirect($"/gst/{gstask.task.id}/master.m3u8?audio={audio}");
    }
    #endregion

    #region master.m3u8
    [AllowAnonymous]
    [HttpGet("/gst/{id}/master.m3u8")]
    public async Task<ActionResult> MasterPlaylist(ulong id, [FromQuery(Name = "audio")] int? sound)
    {
        SetHeadersNoCache();

        var gstask = await GService.GetOrRebuild(id);
        if (gstask == null)
            return NotFound();

        // The sound belongs to the stream. An address with another track (a client that adds the file without saying
        // which track, then plays «?audio=2») used to change the stream under its id: asked for the first track later,
        // it still gave the third, and after a rebuild the language changed by itself.
        if (sound.HasValue && sound.Value != gstask.Audio && gstask.HasAudio(sound.Value))
        {
            var other = await GService.OtherAudio(gstask, sound.Value);
            if (other.task == null)
                return NoTask(other.error);

            return LocalRedirect($"/gst/{other.task.id}/master.m3u8?audio={sound.Value}");
        }

        int audio = gstask.Audio;

        if (!await gstask.EnsureInitAsync(HttpContext.RequestAborted).ConfigureAwait(false))
            return NoTask(gstask.IsDead ? "superseded" : null);

        var probe = gstask.probe;
        HlsVariantInfo variant = gstask.hlsVariantInfo;
        var playlist = StringBuilderPool.Rent();

        try
        {
            playlist.AppendLine("#EXTM3U");
            playlist.AppendLine("#EXT-X-VERSION:7");
            playlist.AppendLine();

            bool hasSubs = false;

            if (probe != null && gstask.conf.subtitles)
            {
                foreach (var track in probe.Tracks)
                {
                    if (track.Type != "subtitle")
                        continue;

                    switch (track.Codec)
                    {
                        case "text":
                        case "subrip":
                        case "utf8":
                        case "ass":
                        case "ssa":
                            break;

                        default:
                            continue;
                    }

                    hasSubs = true;

                    string lang = string.IsNullOrWhiteSpace(track.Language)
                        ? "und"
                        : HlsQuoted(track.Language);

                    string name = string.IsNullOrWhiteSpace(track.Title)
                        ? $"Subtitle {track.Index}"
                        : HlsQuoted(track.Title);

                    playlist.AppendLine($"#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID=\"subs\",NAME=\"{name}\",LANGUAGE=\"{lang}\",DEFAULT=NO,AUTOSELECT=YES,FORCED=NO,URI=\"/gst/{id}/subs/{track.Index}.m3u8\"");
                }

                if (hasSubs)
                    playlist.AppendLine();
            }

            long bandwidth = gstask.GetHlsBandwidth(
                out long? averageBandwidth
            );

            playlist
                .Append("#EXT-X-STREAM-INF:BANDWIDTH=")
                .Append(bandwidth);

            if (averageBandwidth.HasValue)
            {
                playlist
                    .Append(",AVERAGE-BANDWIDTH=")
                    .Append(averageBandwidth.Value);
            }

            int width = variant?.Width > 0 ? variant.Width : probe?.Video?.Width ?? 0;
            int height = variant?.Height > 0 ? variant.Height : probe?.Video?.Height ?? 0;
            if (width > 0 && height > 0)
                playlist.Append($",RESOLUTION={width}x{height}");
            if (variant?.FrameRate > 0)
                playlist.Append(",FRAME-RATE=").Append(variant.FrameRate.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture));
            if (!string.IsNullOrEmpty(variant?.Codecs))
                playlist.Append($",CODECS=\"{variant.Codecs}\"");
            if (variant?.VideoRange == "SDR" || variant?.VideoRange == "PQ" || variant?.VideoRange == "HLG")
                playlist.Append($",VIDEO-RANGE={variant.VideoRange}");

            if (hasSubs)
                playlist.Append(",SUBTITLES=\"subs\"");

            playlist.AppendLine();
            playlist.AppendLine($"/gst/{id}/video.m3u8?audio={audio}");

            return ContentTo(
                playlist,
                "application/vnd.apple.mpegurl; charset=utf-8"
            );
        }
        finally
        {
            StringBuilderPool.Return(playlist);
        }
    }
    #endregion


    #region video.m3u8
    [AllowAnonymous]
    [HttpGet("/gst/{id}/video.m3u8")]
    public async Task<ActionResult> VideoPlaylist(ulong id, int audio)
    {
        SetHeadersNoCache();

        var gstask = await GService.GetOrRebuild(id);
        if (gstask == null)
            return NotFound();

        const ulong secondNs = 1_000_000_000UL;

        CueTimeline cueTimeline = gstask.cueTimeline;
        ulong durationNs = gstask.probe.DurationNs > 0
            ? checked((ulong)gstask.probe.DurationNs)
            : 200UL * 60UL * secondNs; // 200 min

        int segmentSeconds = Math.Max(1, gstask.conf.segment_seconds);
        ulong segmentNs = checked((ulong)segmentSeconds * secondNs);
        int count;
        ulong targetDuration;

        if (cueTimeline != null)
        {
            count = cueTimeline.Count;
            targetDuration = checked(
                (cueTimeline.MaxDurationNs + secondNs - 1) / secondNs
            );
        }
        else
        {
            ulong count64 = durationNs / segmentNs;

            if (durationNs % segmentNs != 0)
                count64++;

            count = checked((int)count64);
            targetDuration = (ulong)segmentSeconds;
        }

        var playlist = StringBuilderPool.Rent();

        try
        {
            playlist.AppendLine("#EXTM3U");
            playlist.AppendLine("#EXT-X-PLAYLIST-TYPE:VOD");
            playlist.AppendLine("#EXT-X-VERSION:7");
            playlist.Append("#EXT-X-TARGETDURATION:")
                    .Append(targetDuration)
                    .Append('\n');
            playlist.AppendLine("#EXT-X-MEDIA-SEQUENCE:0");
            playlist.Append("#EXT-X-MAP:URI=\"init.mp4?audio=")
                    .Append(audio)
                    .AppendLine("\"");

            for (int i = 0; i < count; i++)
            {
                ulong itemDurationNs = cueTimeline != null
                    ? cueTimeline.Segments[i].DurationNs
                    : i + 1 == count
                        ? durationNs - (ulong)i * segmentNs
                        : segmentNs;

                playlist
                    .Append("#EXTINF:")
                    .Append(
                        ((double)itemDurationNs / secondNs).ToString(
                            cueTimeline != null ? "0.######" : "0.###",
                            System.Globalization.CultureInfo.InvariantCulture
                        )
                    )
                    .AppendLine(",");

                playlist
                    .Append("seg/")
                    .Append(i)
                    .AppendLine(".m4s");
            }

            playlist.AppendLine("#EXT-X-ENDLIST");

            return ContentTo(
                playlist,
                "application/vnd.apple.mpegurl; charset=utf-8"
            );
        }
        finally
        {
            StringBuilderPool.Return(playlist);
        }
    }
    #endregion

    #region init.mp4
    [AllowAnonymous]
    [HttpGet("/gst/{id}/init.mp4")]
    public async Task VideoInit(ulong id)
    {
        SetHeadersNoCache();

        var gstask = await GService.GetOrRebuild(id);
        if (gstask == null)
        {
            Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        if (!await gstask.EnsureInitAsync(HttpContext.RequestAborted).ConfigureAwait(false))
        {
            Response.StatusCode = StatusCodes.Status502BadGateway;
            return;
        }

        if (!gstask.TryOpenInitFile(out var initFile))
        {
            Response.StatusCode = StatusCodes.Status502BadGateway;
            return;
        }

        await SendMp4File(initFile, HttpContext.RequestAborted);
    }
    #endregion

    #region seg.m4s
    [AllowAnonymous]
    [HttpGet("/gst/{id}/seg/{index:int}.m4s")]
    public async Task VideoSeg(ulong id, int index)
    {
        SetHeadersNoCache();

        var gstask = await GService.GetOrRebuild(id);   // промах реестра -> пересобрать по источнику, не 404
        if (gstask == null)
        {
            Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        // warm: the player makes the next stream ready while another one is on the screen (gst.js, prepareGst)
        if (Request.Query.ContainsKey("warm"))
            gstask.UpdateLastActive();
        else
            gstask.UpdateLastSegment();

        gstask.PinSegmentFile(index);

        try
        {
            if (gstask.TryOpenSegmentFile(index, out var cachedSegment))
            {
                gstask.SetClientSegmentIndex(index, cacheHit: true);
                gstask.QueueSegmentPrefetch(index);

                await SendMp4File(
                    cachedSegment,
                    HttpContext.RequestAborted
                );
            }
            else
            {
                gstask.SetClientSegmentIndex(index, cacheHit: false);
                gstask.CancelSegmentPrefetch();

                try
                {
                    await gstask.semaphore.WaitAsync(HttpContext.RequestAborted).ConfigureAwait(false);
                }
                catch (OperationCanceledException) when (HttpContext.RequestAborted.IsCancellationRequested)
                {
                    return;
                }
                catch (ObjectDisposedException)
                {
                    Response.StatusCode = StatusCodes.Status410Gone;
                    return;
                }

                CachedSegmentFile segmentFile = default;

                try
                {
                    if (!gstask.TryOpenSegmentFile(index, out segmentFile))
                    {
                        if (!gstask.EnsureClientSegment(index, HttpContext.RequestAborted))
                        {
                            if (HttpContext.RequestAborted.IsCancellationRequested)
                                return;

                            Response.StatusCode = StatusCodes.Status502BadGateway;
                            return;
                        }

                        if (!gstask.TryOpenSegmentFile(index, out segmentFile))
                        {
                            if (HttpContext.RequestAborted.IsCancellationRequested)
                                return;

                            Response.StatusCode = StatusCodes.Status502BadGateway;
                            return;
                        }
                    }
                }
                finally
                {
                    gstask.semaphore.Release();
                }

                gstask.QueueSegmentPrefetch(index);

                await SendMp4File(
                    segmentFile,
                    HttpContext.RequestAborted
                );
            }
        }
        finally
        {
            gstask.UnpinSegmentFile(index);
        }
    }
    #endregion


    #region subs.m3u8
    [AllowAnonymous]
    [HttpGet("/gst/{id}/subs/{index}.m3u8")]
    public ActionResult SubsPlaylist(ulong id, int index)
    {
        SetHeadersNoCache();

        var gstask = GService.Get(id);
        if (gstask == null)
            return NotFound();

        const ulong secondNs = 1_000_000_000UL;

        CueTimeline cueTimeline = gstask.cueTimeline;
        ulong durationNs = gstask.probe.DurationNs > 0
            ? checked((ulong)gstask.probe.DurationNs)
            : 200UL * 60UL * secondNs; // 200 min

        int segmentSeconds = Math.Max(1, gstask.conf.segment_seconds);
        ulong segmentNs = checked((ulong)segmentSeconds * secondNs);
        int count;
        ulong targetDuration;

        if (cueTimeline != null)
        {
            count = cueTimeline.Count;
            targetDuration = checked(
                (cueTimeline.MaxDurationNs + secondNs - 1) / secondNs
            );
        }
        else
        {
            ulong count64 = durationNs / segmentNs;

            if (durationNs % segmentNs != 0)
                count64++;

            count = checked((int)count64);
            targetDuration = (ulong)segmentSeconds;
        }

        var playlist = StringBuilderPool.Rent();

        try
        {
            playlist.AppendLine("#EXTM3U");
            playlist.AppendLine("#EXT-X-PLAYLIST-TYPE:VOD");
            playlist.AppendLine("#EXT-X-VERSION:3");
            playlist.Append("#EXT-X-TARGETDURATION:")
                    .Append(targetDuration)
                    .Append('\n');
            playlist.AppendLine("#EXT-X-MEDIA-SEQUENCE:0");

            for (int i = 0; i < count; i++)
            {
                ulong itemDurationNs = cueTimeline != null
                    ? cueTimeline.Segments[i].DurationNs
                    : i + 1 == count
                        ? durationNs - (ulong)i * segmentNs
                        : segmentNs;

                playlist
                    .Append("#EXTINF:")
                    .Append(
                        ((double)itemDurationNs / secondNs).ToString(
                            cueTimeline != null ? "0.######" : "0.###",
                            System.Globalization.CultureInfo.InvariantCulture
                        )
                    )
                    .AppendLine(",");

                playlist
                    .Append(index)
                    .Append('/')
                    .Append(i)
                    .AppendLine(".vtt");
            }

            playlist.AppendLine("#EXT-X-ENDLIST");

            return ContentTo(
                playlist,
                "application/vnd.apple.mpegurl; charset=utf-8"
            );
        }
        finally
        {
            StringBuilderPool.Return(playlist);
        }
    }
    #endregion

    #region sub.vtt
    [AllowAnonymous]
    [HttpGet("/gst/{id}/subs/{index}/{seg}.vtt")]
    public async Task<ActionResult> SubVtt(ulong id, int index, int seg)
    {
        SetHeadersNoCache();

        var gstask = GService.Get(id);
        if (gstask == null)
            return NotFound();

        if (!gstask.conf.subtitles)
            return Ok();

        var sb = StringBuilderPool.Rent();

        try
        {
            // ждём, пока чтение дойдёт до сегмента; меньше 9 с, после которых hls.js считает запрос потерянным
            for (int i = 0; i < 28 && !gstask.GetSubtitleVtt(sb, index, seg) && !gstask.IsDead; i++)
            {
                await Task.Delay(250, HttpContext.RequestAborted);
                sb.Clear();
            }

            if (sb.Length == 0)
                gstask.GetSubtitleVtt(sb, index, seg);

            return ContentTo(
                sb,
                "text/vtt; charset=utf-8"
            );
        }
        catch (OperationCanceledException) when (HttpContext.RequestAborted.IsCancellationRequested)
        {
            return new EmptyResult();
        }
        finally
        {
            StringBuilderPool.Return(sb);
        }
    }
    #endregion

    #region Helpers
    /// <summary>superseded: the viewer has already asked for another stream, this answer is of no use to anyone.</summary>
    ActionResult NoTask(string error)
    {
        HttpContext.Response.StatusCode = error == "superseded"
            ? StatusCodes.Status409Conflict
            : StatusCodes.Status502BadGateway;

        return Content(error);
    }

    async Task SendMp4File(CachedSegmentFile file, CancellationToken cancellationToken)
    {
        try
        {
            using (file)
            {
                if (!file.IsValid)
                {
                    Response.StatusCode = StatusCodes.Status404NotFound;
                    return;
                }

                HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();

                Response.ContentType = "video/mp4";
                Response.Headers.AcceptRanges = "bytes";

                long totalLength = file.Length;

                var range = Request.GetTypedHeaders()?.Range;

                if (range != null &&
                    range.Ranges.Count == 1 &&
                    string.Equals(range.Unit.Value, "bytes", StringComparison.OrdinalIgnoreCase))
                {
                    var item = range.Ranges.First();

                    long start;
                    long end;

                    if (item.From.HasValue)
                    {
                        start = item.From.Value;
                        end = item.To ?? totalLength - 1;
                    }
                    else
                    {
                        long suffixLength = item.To ?? 0;

                        if (suffixLength <= 0)
                        {
                            Response.StatusCode = StatusCodes.Status416RangeNotSatisfiable;
                            Response.Headers.ContentRange = $"bytes */{totalLength}";
                            return;
                        }

                        suffixLength = Math.Min(suffixLength, totalLength);

                        start = totalLength - suffixLength;
                        end = totalLength - 1;
                    }

                    if (start >= totalLength || end < start)
                    {
                        Response.StatusCode = StatusCodes.Status416RangeNotSatisfiable;
                        Response.Headers.ContentRange = $"bytes */{totalLength}";
                    }
                    else
                    {
                        end = Math.Min(end, totalLength - 1);

                        Response.StatusCode = StatusCodes.Status206PartialContent;
                        Response.Headers.ContentRange = $"bytes {start}-{end}/{totalLength}";
                        Response.ContentLength = end - start + 1;

                        await CopyFileRange(
                            file.Handle,
                            Response.Body,
                            start,
                            Response.ContentLength.Value,
                            cancellationToken
                        );
                    }
                }
                else
                {
                    Response.StatusCode = StatusCodes.Status200OK;
                    Response.ContentLength = totalLength;

                    await CopyFileRange(
                        file.Handle,
                        Response.Body,
                        0,
                        totalLength,
                        cancellationToken
                    );
                }
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
        }
    }

    static async Task CopyFileRange(
        SafeFileHandle handle,
        Stream body,
        long offset,
        long count,
        CancellationToken cancellationToken
    )
    {
        using var buffer = new BufferPool();

        while (count > 0)
        {
            int length = (int)Math.Min(buffer.Memory.Length, count);

            int read = await RandomAccess.ReadAsync(
                handle,
                buffer.Memory.Slice(0, length),
                offset,
                cancellationToken
            );

            if (read <= 0)
                break;

            await body.WriteAsync(
                buffer.Memory.Slice(0, read),
                cancellationToken
            );

            offset += read;
            count -= read;
        }
    }

    static string HlsQuoted(string value)
    {
        return value
            .Replace('"', '\'')
            .Replace('\r', ' ')
            .Replace('\n', ' ');
    }
    #endregion
}
