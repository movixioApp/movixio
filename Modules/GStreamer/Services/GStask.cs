using Gst;
using GStreamer.Models;
using System;
using System.Collections.Concurrent;
using System.Linq;
using System.Threading;

namespace GStreamer.Services;

public partial class GStask
{
    #region GStask
    public System.DateTime lastActive { get; private set; } = System.DateTime.UtcNow;

    /// <summary>When a part of the film was last asked for: this stream is (or was) on a screen.</summary>
    public System.DateTime lastSegment { get; private set; } = System.DateTime.MinValue;

    public readonly SemaphoreSlim semaphore = new(1, 1);

    int isDead, isEos;

    // Счётчик восстановлений после bus-ошибки: если задача падает 3 раза подряд с интервалом <60с
    // (источник реально сломан) — сдаёмся (Dispose); разнесённые сбои (>60с) не копятся.
    int consecutiveRecoveries;
    System.DateTime lastRecoveryUtc = System.DateTime.MinValue;   // System.: в namespace Gst есть свой Gst.DateTime

    public bool IsDead
        => Volatile.Read(ref isDead) != 0;

    public bool IsEos
    {
        get => Volatile.Read(ref isEos) != 0;
        private set => Volatile.Write(ref isEos, value ? 1 : 0);
    }

    /// <summary>The task has played and its pipeline is taken down: the next part makes a new one. It is read from the
    /// pipeline itself, not from a mark: a seek that ended after the freeze used to wipe the mark, and the task then
    /// answered 502 for ever (no pipeline, and nobody to make one).</summary>
    public bool IsFrozen => statePlaying && Volatile.Read(ref pipeline) == null;

    readonly int audioIndex;
    readonly long? contentLength;

    /// <summary>The sound track of this stream. Another track is another stream.</summary>
    public int Audio => audioIndex;

    const ulong GstSecond = 1_000_000_000UL;

    ulong positionSeconds = 0;
    ulong positionSeekSeconds = 0;

    readonly ConcurrentDictionary<int, ulong> segmentStartNsByIndex = new();
    int lastClientSegmentIndex = -1;

    public readonly ulong id;
    public readonly string user_uid;
    public readonly ProbeInfo probe;
    public readonly string sourceUrl;
    /// <summary>The address the stream was asked for with (before redirects): the same for every sound of a file.</summary>
    public readonly string origin;
    public readonly ModuleConf conf;
    public readonly CueTimeline cueTimeline;

    bool statePlaying = false;

    static int instances;
    readonly int instance = Interlocked.Increment(ref instances);

    int pipelineGeneration;
    int pipelineStopping;
    int ensureSegmentActive;

    readonly object pipelineLock = new();

    readonly ManualResetEventSlim busWatchIdle = new(true);
    readonly ManualResetEventSlim ensureSegmentIdle = new(true);
    readonly ManualResetEventSlim seekIdle = new(true);
    readonly ManualResetEventSlim pipelineDisposeIdle = new(true);

    long initMp4Length;

    bool InitMp4Ready
        => Volatile.Read(ref initMp4Length) > 0;

    public HlsVariantInfo hlsVariantInfo { get; private set; }

    Mp4BoxReader mp4Reader;

    Pipeline pipeline;
    Bus bus;
    Gst.Bin bin;
    GstApp.AppSink sink;

    CancellationTokenSource busWatchCts;
    System.Threading.Tasks.Task busWatchTask;

    public GStask(
        ProbeInfo probe,
        ModuleConf conf,
        string sourceUrl,
        string origin,
        ulong id,
        string user_uid,
        int audio,
        long? contentLength,
        CueTimeline cueTimeline = null
    )
    {
        this.id = id;
        this.probe = probe;
        this.user_uid = user_uid;
        this.sourceUrl = sourceUrl;
        this.origin = origin;
        this.conf = conf;
        this.contentLength = contentLength;
        this.cueTimeline = cueTimeline;

        InitSegmentCache();

        if (probe.Tracks.FirstOrDefault(i => i.Type == "audio" && i.Index == audio) != null)
            audioIndex = audio;

        mp4Reader = new Mp4BoxReader(
           onInit: OnInitMp4,
           onSegment: OnSegmentReady,
           segmentSeconds: conf.segment_seconds,
           segmentDiff: IsVideoTranscoded ? 0 : conf.segment_diff,
           cueMode: cueTimeline != null
        );
    }

    /// <summary>The same file for the same viewer with another sound track.</summary>
    public GStask(GStask other, ulong id, int audio)
        : this(other.probe, other.conf, other.sourceUrl, other.origin, id, other.user_uid, audio, other.contentLength, other.cueTimeline)
    {
    }

    public bool HasAudio(int index)
        => probe.Tracks.Exists(i => i.Type == "audio" && i.Index == index);
    #endregion

    #region OnSegmentReady
    void OnSegmentReady(Segment segment)
    {
        int index = activeSegmentIndex;
        if (index < 0)
            return;

        ulong segmentPositionNs = segment.startNs;

        if (cueTimeline != null)
        {
            if (!cueTimeline.TryGetSegment(index, out CueSegment expected))
                throw new InvalidOperationException($"Cue segment {index} does not exist.");

            segmentPositionNs = expected.StartNs;
        }

        if (segmentPositionNs > 0)
            Volatile.Write(ref positionSeconds, segmentPositionNs);

        if (!StoreSegmentFile(index, segment))
        {
            activeSegmentStoreFailed = true;
        }
        else
        {
            segmentStartNsByIndex[index] = segmentPositionNs;
            Volatile.Write(ref readerSegmentIndex, index);
        }
    }
    #endregion

    #region OnInitMp4
    void OnInitMp4(ReadOnlyMemory<byte> data)
    {
        if (data.IsEmpty || InitMp4Ready)
            return;

        HlsVariantInfo parsed = Mp4InitInfoReader.Read(data.Span);
        if (parsed != null)
        {
            parsed.FrameRate = probe.Video?.FrameRate ?? 0;
            if (parsed.Width <= 0)
                parsed.Width = probe.Video?.Width ?? 0;
            if (parsed.Height <= 0)
                parsed.Height = probe.Video?.Height ?? 0;
            if (conf.hdr_to_sdr && probe.Video?.IsHdr == true)
                parsed.VideoRange = "SDR";
            else if (parsed.VideoRange == null && !IsVideoTranscoded)
            {
                parsed.VideoRange = probe.Video?.VideoTransfer switch
                {
                    VideoTransfer.Pq => "PQ",
                    VideoTransfer.Hlg => "HLG",
                    VideoTransfer.Sdr => "SDR",
                    _ => null
                };

                // HDR-robustness: если ни colr, ни явный transfer не дали range, но проба ЗНАЕТ, что это HDR
                // (напр. Dolby Vision с Unknown transfer) — не оставляем пустым: без VIDEO-RANGE HLS трактует
                // поток как SDR и HDR-экран не включит HDR. По умолчанию PQ (HLG уже покрыт switch'ем выше).
                // Ставится ТОЛЬКО когда IsHdr уже true — SDR никогда не помечается ошибочно.
                if (parsed.VideoRange == null && probe.Video?.IsHdr == true)
                    parsed.VideoRange = "PQ";
            }
        }

        StoreInitFile(data.Span);
        hlsVariantInfo = parsed;
        Volatile.Write(ref initMp4Length, data.Length);
    }
    #endregion

    #region BusWatch
    bool StartBusWatch()
    {
        lock (pipelineLock)
        {
            if (Volatile.Read(ref pipelineStopping) != 0 ||
                IsDead ||
                pipeline == null ||
                bus == null)
            {
                return false;
            }

            if (busWatchCts != null)
                return true;

            var watchBus = bus;
            int generation = Volatile.Read(ref pipelineGeneration);
            var cts = new CancellationTokenSource();

            busWatchCts = cts;
            busWatchIdle.Reset();

            try
            {
                busWatchTask = System.Threading.Tasks.Task.Factory.StartNew(
                    () => BusWatch(watchBus, generation, cts.Token),
                    CancellationToken.None,
                    System.Threading.Tasks.TaskCreationOptions.LongRunning,
                    System.Threading.Tasks.TaskScheduler.Default
                );

                return true;
            }
            catch
            {
                busWatchCts = null;
                busWatchTask = null;

                busWatchIdle.Set();
                cts.Dispose();

                throw;
            }
        }
    }

    CancellationTokenSource StopBusWatch()
    {
        var cts = busWatchCts;

        busWatchCts = null;
        busWatchTask = null;

        if (cts == null)
            return null;

        try
        {
            cts.Cancel();
        }
        catch { }

        return cts;
    }

    void BusWatch(Bus watchBus, int generation, CancellationToken ct)
    {
        bool disposeTask = false;
        bool freezeTask = false;   // ошибка/преждевременный EOS -> ВОССТАНОВИМО (Frozen), а не смерть навсегда

        try
        {
            while (!ct.IsCancellationRequested && !IsDead)
            {
                try
                {
                    if (generation != Volatile.Read(ref pipelineGeneration))
                        return;

                    using var msg = watchBus.TimedPop(50_000_000UL);

                    if (ct.IsCancellationRequested)
                        return;

                    if (generation != Volatile.Read(ref pipelineGeneration))
                        return;

                    if (msg == null)
                        continue;

                    uint type = BusReader.GetType(msg);

                    if (type == BusReader.Error)
                    {
                        BusReader.TryParseError(
                            msg,
                            out string error,
                            out string debug
                        );

                        lock (pipelineLock)
                        {
                            if (ct.IsCancellationRequested ||
                                generation != Volatile.Read(ref pipelineGeneration) ||
                                !ReferenceEquals(watchBus, bus))
                            {
                                return;
                            }

                            freezeTask = true;
                        }

                        LogTaskError(
                            "BusWatch",
                            $"GStreamer bus error. Error={error}, Debug={debug}",
                            messageType: type
                        );

                        return;
                    }

                    if (type == BusReader.Eos)
                    {
                        lock (pipelineLock)
                        {
                            if (ct.IsCancellationRequested ||
                                generation != Volatile.Read(ref pipelineGeneration) ||
                                !ReferenceEquals(watchBus, bus))
                            {
                                return;
                            }

                            int duration = probe.DurationSeconds;
                            if (duration <= 0)
                            {
                                IsEos = true;
                                return;
                            }

                            ulong durationNs = SecondsToClockTime(duration);
                            ulong eosBackoffNs = SecondsToClockTime(120);

                            ulong eosThreshold = durationNs > eosBackoffNs
                                ? durationNs - eosBackoffNs
                                : 0;

                            if (Volatile.Read(ref positionSeconds) >= eosThreshold)
                            {
                                IsEos = true;
                                return;
                            }

                            LogTaskError(
                                "BusWatch",
                                "GStreamer bus emitted EOS before the allowed end threshold.",
                                messageType: type
                            );

                            freezeTask = true;
                        }

                        return;
                    }
                }
                catch (ObjectDisposedException)
                {
                    return;
                }
                catch (Exception ex)
                {
                    if (ct.IsCancellationRequested)
                        return;

                    if (generation != Volatile.Read(ref pipelineGeneration))
                        return;

                    LogTaskError(
                        "BusWatch",
                        "Unhandled exception while polling GStreamer bus.",
                        ex
                    );

                    return;
                }
            }
        }
        finally
        {
            busWatchIdle.Set();

            if (freezeTask)
            {
                // Транзиентная bus-ошибка (медленный/недокачанный кусок торрента, reset соединения и т.п.):
                // НЕ убиваем задачу навсегда, а ЗАМОРАЖИВАЕМ (сносим пайплайн, задача остаётся живой + IsFrozen).
                // Следующий запрос сегмента (ReadClientSegment) соберёт пайплайн заново и пересикнет
                // на текущую позицию -> воспроизведение продолжится, heartbeat остаётся 200 (нет 404-шторма).
                var nowUtc = System.DateTime.UtcNow;
                if ((nowUtc - lastRecoveryUtc).TotalSeconds > 60)
                    Volatile.Write(ref consecutiveRecoveries, 0);   // разнесённые сбои (>60с) не копятся
                lastRecoveryUtc = nowUtc;

                if (Interlocked.Increment(ref consecutiveRecoveries) > 3)
                    Dispose();      // источник реально сломан: 3 падения <60с подряд -> сдаёмся чисто
                else
                    Frozen();
            }
            else if (disposeTask)
            {
                Dispose();
            }
        }
    }
    #endregion

    #region UpdateLastActive
    public void UpdateLastActive()
    {
        lastActive = System.DateTime.UtcNow;
    }

    public void UpdateLastSegment()
    {
        lastSegment = lastActive = System.DateTime.UtcNow;
    }
    #endregion

    #region GetHlsBandwidth
    public long GetHlsBandwidth(out long? averageBandwidth)
    {
        var audio = probe.Tracks.FirstOrDefault(track =>
            track.Type == "audio" &&
            track.Index == audioIndex
        );

        int channels = conf.aac_channels > 0
            ? conf.aac_channels
            : Math.Max(1, audio?.Channels ?? 2);

        long audioBitrate = Math.Max(1, conf.aac_bitrate) * 1000L;

        if (channels > 2)
            audioBitrate *= 2;

        if (IsVideoTranscoded)
        {
            averageBandwidth =
                Math.Max(1, conf.video_bitrate) * 1000L +
                audioBitrate;

            // x264 bitrate является целевым, отдельные сегменты могут быть больше
            return averageBandwidth.Value * 125 / 100;
        }

        if (contentLength is > 0 && probe.DurationNs > 0)
        {
            double durationSeconds =
                probe.DurationNs / 1_000_000_000d;

            double average =
                contentLength.Value * 8d / durationSeconds;

            if (double.IsFinite(average) &&
                average > 0 &&
                average <= long.MaxValue / 2d)
            {
                averageBandwidth = (long)Math.Ceiling(average);
                return averageBandwidth.Value * 150 / 100;
            }
        }

        averageBandwidth = null;

        long fallback =
            Math.Max(1, conf.video_bitrate) * 1000L +
            audioBitrate;

        return Math.Max(4_000_000L, fallback * 150 / 100);
    }
    #endregion

    #region Frozen
    public void Frozen()
    {
        if (pipeline == null)
            return;

        DisposePipeline(clearCache: true);
    }
    #endregion

    #region Dispose
    public void Dispose()
    {
        if (Interlocked.Exchange(ref isDead, 1) != 0)
            return;

        DisposePipeline();
        ClearSegmentCache();
        Volatile.Write(ref initMp4Length, 0);
        TryDeleteFile(initMp4Path);
        segmentStartNsByIndex.Clear();
        mp4Reader?.Dispose();
        mp4Reader = null;
        hlsVariantInfo = null;
    }
    #endregion

    #region DisposePipeline
    void DisposePipeline(bool clearCache = false)
    {
        Pipeline disposingPipeline = null;
        CancellationTokenSource watchCts = null;
        bool waitForOtherDispose;

        lock (pipelineLock)
        {
            if (Volatile.Read(ref pipelineStopping) != 0)
            {
                waitForOtherDispose = true;
            }
            else
            {
                if (pipeline == null)
                    return;

                waitForOtherDispose = false;

                Volatile.Write(ref pipelineStopping, 1);
                pipelineDisposeIdle.Reset();

                disposingPipeline = pipeline;

                Interlocked.Increment(ref pipelineGeneration);

                watchCts = StopBusWatch();
                CancelSegmentPrefetch();
            }
        }

        if (waitForOtherDispose)
        {
            pipelineDisposeIdle.Wait();
            return;
        }

        try
        {
            ensureSegmentIdle.Wait();
            busWatchIdle.Wait();
            seekIdle.Wait();   // a seek works with the pipeline outside the lock: taken away under it, it ended in a crash

            if (clearCache)
                ClearSegmentCache();   // before the task counts as frozen: the next request starts filling the cache again

            lock (pipelineLock)
            {
                if (!ReferenceEquals(pipeline, disposingPipeline))
                    return;

                RemoveVideoStartProbe();
                RemoveVideoSegmentClipProbe();
                RemoveSourceThrottleProbe();
                RemoveVideoCapsFreezeProbe();
                RemoveTrackStartProbes();

                try
                {
                    disposingPipeline.SetState(State.Null);
                }
                catch { }

                try
                {
                    disposingPipeline.Dispose();
                }
                catch { }

                foreach (var subSink in subsSinks.Values)
                {
                    try
                    {
                        subSink.Dispose();
                    }
                    catch { }
                }

                subsSinks.Clear();

                try
                {
                    sink?.Dispose();
                }
                catch { }

                sink = null;

                try
                {
                    bus?.Dispose();
                }
                catch { }

                bus = null;
                bin = null;
                pipeline = null;
            }
        }
        finally
        {
            watchCts?.Dispose();

            lock (pipelineLock)
            {
                Volatile.Write(ref pipelineStopping, 0);
                pipelineDisposeIdle.Set();
            }
        }
    }
    #endregion

    #region Helpers
    static ulong SecondsToClockTime(int seconds)
    {
        if (seconds <= 0)
            return 0;

        return checked((ulong)seconds * GstSecond);
    }

    static ulong AddClockTime(ulong left, ulong right)
    {
        return ulong.MaxValue - left < right
            ? ulong.MaxValue
            : left + right;
    }

    // Video codecs the player can decode directly => we COPY (remux) them into fMP4 (cheap, no leak),
    // regardless of container (H.264/H.265 inside an AVI is remuxed, not re-encoded).
    // SERVER-SIDE VIDEO TRANSCODE IS DISABLED. x264 re-encode was the RAM/leak source and this box has NO
    // hardware encoder (virtual Cirrus VGA, no VAAPI/render node). /gst/ ONLY REMUXES (copies) the video
    // into fMP4 — never re-encodes. Codecs that can't be copied, or that the browser can't decode
    // (HEVC/HDR/complex), are handed to the client's NATIVE external player with the direct /ts/ stream
    // (gst.js offerExternal). GService rejects non-remuxable / non-mkv up front so this pipeline only ever
    // sees a remuxable stream and no transcode branch is ever built.
    bool IsVideoTranscoded => false;

    void LogTaskError(
        string stage,
        string reason,
        Exception exception = null,
        int? segmentIndex = null,
        ulong? seekNs = null,
        uint? messageType = null
    )
    {
        // serilog на проде выключен -> без этой строки причина 502 не видна нигде; пишем одну строку в
        // консоль контейнера (docker logs), ошибки задач редкие.
        if (!global::Shared.CoreInit.conf.serilog)
        {
            System.Console.WriteLine(
                $"GStreamer task error: {stage}: {reason} task={id} seg={segmentIndex} seekNs={seekNs} " +
                $"msg={messageType} reader={Volatile.Read(ref readerSegmentIndex)} playing={statePlaying} " +
                $"frozen={IsFrozen} eos={IsEos}" +
                (exception == null ? "" : $" ex={exception.GetType().Name}: {exception.Message}")
            );
        }

        if (exception == null)
        {
            Serilog.Log.Error(
                "GStreamer task error. Stage={Stage}, Reason={Reason}, TaskId={TaskId}, User={User}, Segment={Segment}, SeekNs={SeekNs}, MessageType={MessageType}, PositionNs={PositionNs}, PositionSeekNs={PositionSeekNs}, ReaderSegment={ReaderSegment}, ActiveSegment={ActiveSegment}, IsDead={IsDead}, IsFrozen={IsFrozen}, IsEos={IsEos}, StatePlaying={StatePlaying}",
                stage,
                reason,
                id,
                user_uid,
                segmentIndex,
                seekNs,
                messageType,
                positionSeconds,
                positionSeekSeconds,
                Volatile.Read(ref readerSegmentIndex),
                Volatile.Read(ref activeSegmentIndex),
                IsDead,
                IsFrozen,
                IsEos,
                statePlaying
            );
            return;
        }

        Serilog.Log.Error(
            exception,
            "GStreamer task error. Stage={Stage}, Reason={Reason}, TaskId={TaskId}, User={User}, Segment={Segment}, SeekNs={SeekNs}, MessageType={MessageType}, PositionNs={PositionNs}, PositionSeekNs={PositionSeekNs}, ReaderSegment={ReaderSegment}, ActiveSegment={ActiveSegment}, IsDead={IsDead}, IsFrozen={IsFrozen}, IsEos={IsEos}, StatePlaying={StatePlaying}",
            stage,
            reason,
            id,
            user_uid,
            segmentIndex,
            seekNs,
            messageType,
            positionSeconds,
            positionSeekSeconds,
            Volatile.Read(ref readerSegmentIndex),
            Volatile.Read(ref activeSegmentIndex),
            IsDead,
            IsFrozen,
            IsEos,
            statePlaying
        );
    }

    #endregion
}
