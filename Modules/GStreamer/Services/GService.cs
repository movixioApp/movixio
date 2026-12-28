using GStreamer.Models;
using Shared;
using Shared.Services;
using Shared.Services.Hybrid;
using Shared.Services.Utilities;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace GStreamer.Services;

public static class GService
{
    public readonly record struct TaskResult(GStask task, string error);

    public readonly record struct ProbeResult(ProbeInfo probe, string error);

    static ConcurrentDictionary<ulong, GStask> tasks = new();
    static readonly ConcurrentDictionary<ulong, TaskCompletionSource<bool>> waiters = new();
    static readonly ConcurrentDictionary<string, Lazy<Task<ProbeResult>>> probeWaiters = new(StringComparer.Ordinal);
    static readonly object taskAddLock = new();

    // ЯДРО never-404: id задачи — необратимый хеш(source+uid+audio), а источник по id раньше НИГДЕ не хранился,
    // поэтому при исчезновении задачи из реестра (Dispose/эвикция/cleanup) сервер мог лишь отдать 404 — восстановить
    // было НЕЧЕМ. Теперь помним источник по id (переживает удаление задачи) -> на промахе ПЕРЕСОБИРАЕМ задачу.
    public readonly record struct TaskDescriptor(string source, string uid, int audio, DateTime created);
    static readonly ConcurrentDictionary<ulong, TaskDescriptor> descriptors = new();
    // негатив-бэкофф: реально мёртвый источник не пересобираем на КАЖДОМ .m4s (анти-шторм по торренту/релею)
    static readonly ConcurrentDictionary<ulong, long> rebuildBackoff = new();

    // Дескрипторы переживают РЕСТАРТ Lampac (деплой/сбой): пишем в файл (дебаунс 2с), читаем при старте.
    // Без этого после рестарта все id неизвестны -> seg 404 -> плеер висит до клиентского пересоздания;
    // с файлом первый же seg-запрос пересобирает задачу на нужной позиции.
    // Новое имя (-2, -3…) — когда меняется нарезка на части: страница, открытая до обновления, просит старые номера,
    // и её id должен получить 404 (плеер начнёт поток заново с того же места), а не чужой кусок фильма.
    const string descriptorsFile = "cache/gst-descriptors-2.json";
    static int descriptorsSaveQueued;

    static GService() => LoadDescriptors();

    static int cleanupRunning;
    static readonly Timer cleanupTimer = new(
        static _ => CleanupInactive(),
        null,
        TimeSpan.FromMinutes(1),
        TimeSpan.FromMinutes(1)
    );

    // АНТИ-ПЕТЛЯ: /ts/ (TorrServer-прокси) всегда ЛОКАЛЕН этому серверу. Если источник указывает на публичный
    // домен (https://example.com/ts/...), gst читал бы КАЖДЫЙ байт торрента через reverse-proxy обратно в lampac —
    // петля с кратным раздуванием внутреннего трафика. Переписываем на локальный адрес, чтобы чтение шло внутри
    // контейнера, минуя прокси. (Меняем только scheme+host, путь/query сохраняем.)
    static string RewriteTsToLocal(string url)
    {
        try
        {
            if (Uri.TryCreate(url, UriKind.Absolute, out var u) && !u.IsLoopback &&
                u.AbsolutePath.StartsWith("/ts/", StringComparison.OrdinalIgnoreCase))
            {
                return $"http://127.0.0.1:9118{u.PathAndQuery}";
            }
        }
        catch { }
        return url;
    }

    #region The streams of one viewer
    // A viewer (uid) watches one file at a time and changes its sound: the stream asked for LAST is the wanted one,
    // whichever of the requests is answered last. The stream still on the screen while the new one is being made stays
    // too: nothing is cut off before the new one plays, and the way back is short. Everything else of this viewer goes.
    // Before: the task that was made last threw out all the others, so an answer to an outdated choice removed the
    // stream just chosen (its parts then gave 404), and the one on the screen was cut off at the first press.
    const int StreamsPerUid = 2;

    readonly record struct Wanted(ulong id, DateTime at);
    static readonly ConcurrentDictionary<string, Wanted> wanted = new(StringComparer.Ordinal);

    static bool IsWanted(string uid, ulong id)
        => wanted.TryGetValue(uid, out var last) && last.id == id;

    /// <summary>The viewer has gone over to another stream, which lives: this one is kept only for the way back.</summary>
    static bool IsSpare(GStask task)
        => wanted.TryGetValue(task.user_uid, out var last) && last.id != task.id &&
           tasks.TryGetValue(last.id, out var other) && !other.IsDead;

    // under taskAddLock
    static void TakeExtra(string uid, List<GStask> removed)
    {
        var own = new List<GStask>();
        foreach (var item in tasks)
        {
            if (string.Equals(item.Value.user_uid, uid, StringComparison.Ordinal))
                own.Add(item.Value);
        }

        if (own.Count <= StreamsPerUid)
            return;

        // the wanted one, then the one that is watched (its parts were asked for last), then the newest
        own.Sort((a, b) =>
        {
            int order = IsWanted(uid, b.id).CompareTo(IsWanted(uid, a.id));
            if (order == 0)
                order = b.lastSegment.CompareTo(a.lastSegment);

            return order != 0 ? order : b.lastActive.CompareTo(a.lastActive);
        });

        for (int i = StreamsPerUid; i < own.Count; i++)
        {
            if (tasks.TryRemove(new KeyValuePair<ulong, GStask>(own[i].id, own[i])))
                removed.Add(own[i]);
        }
    }

    // under taskAddLock
    static void TakeOverLimit(ulong keepId, List<GStask> removed)
    {
        int maxTasks = ModInit.conf.maxTasks;

        while (maxTasks > 0 && tasks.Count > maxTasks)
        {
            GStask oldest = null;
            bool oldestSpare = false;

            foreach (var item in tasks)
            {
                if (item.Key == keepId)
                    continue;

                bool spare = IsSpare(item.Value);

                if (oldest == null || (spare && !oldestSpare) ||
                    (spare == oldestSpare && item.Value.lastActive < oldest.lastActive))
                {
                    oldest = item.Value;
                    oldestSpare = spare;
                }
            }

            if (oldest == null)
                break;

            if (tasks.TryRemove(new KeyValuePair<ulong, GStask>(oldest.id, oldest)))
                removed.Add(oldest);
        }
    }

    // stopping a pipeline may take seconds: nobody waits for it
    static void Retire(List<GStask> removed)
    {
        foreach (var task in removed)
            _ = Task.Run(task.Dispose);
    }

    /// <summary>The player was closed. This request often comes after the same stream has been opened again (the
    /// episode was started over, the stream was brought back in the open player): a stream somebody asked for in the
    /// meantime stays.</summary>
    public static bool Release(ulong id)
    {
        if (!tasks.TryGetValue(id, out var task))
            return false;

        DateTime seen = task.lastActive;
        task.CancelSegmentPrefetch();

        _ = Task.Run(async () =>
        {
            await Task.Delay(ReleaseDelay).ConfigureAwait(false);

            var removed = new List<GStask>();

            lock (taskAddLock)
            {
                if (task.lastActive > seen)
                    return;

                bool last = IsWanted(task.user_uid, id);

                if (tasks.TryRemove(new KeyValuePair<ulong, GStask>(id, task)))
                    removed.Add(task);

                if (last)
                {
                    wanted.TryRemove(task.user_uid, out _);

                    // the same file with the sound chosen before
                    foreach (var item in tasks)
                    {
                        if (item.Value.user_uid == task.user_uid && item.Value.origin == task.origin &&
                            item.Value.lastActive <= seen &&
                            tasks.TryRemove(new KeyValuePair<ulong, GStask>(item.Key, item.Value)))
                        {
                            removed.Add(item.Value);
                        }
                    }
                }
            }

            Retire(removed);
        });

        return true;
    }

    internal static TimeSpan ReleaseDelay = TimeSpan.FromSeconds(4);

    /// <summary>The same file for the same viewer with another sound track.</summary>
    public static Task<TaskResult> OtherAudio(GStask task, int audio)
        => GetOrAdd(descriptors.TryGetValue(task.id, out var d) ? d.source : task.origin, task.user_uid, audio);

    static string Origin(string sourceUrl)
        => RewriteTsToLocal(Regex.Replace(sourceUrl, "/stream/[^\\?]+", "/stream"));
    #endregion

    #region GetOrAdd
    public static async Task<TaskResult> GetOrAdd(string sourceUrl, string uid, int audio = 0, bool rebuild = false)
    {
        if (string.IsNullOrEmpty(sourceUrl) || string.IsNullOrEmpty(uid))
            return new(null, "uid");

        var hash = Fnv1a.Hash(sourceUrl);
        Fnv1a.Append(ref hash, uid);
        Fnv1a.Append(ref hash, audio);

        ulong id = hash.H1;
        RememberDescriptor(id, sourceUrl, uid, audio);   // помним источник ДО любых ранних выходов -> всегда можно пересобрать

        // what the viewer asked for last; a part of an old stream that asks for it again changes nothing
        if (!rebuild || !wanted.ContainsKey(uid))
            wanted[uid] = new(id, DateTime.UtcNow);

        if (tasks.TryGetValue(id, out var task) && !task.IsDead)
        {
            task.UpdateLastActive();
            return new(task, null);
        }

        var ownWaiter = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var waiter = waiters.GetOrAdd(id, ownWaiter);

        if (!ReferenceEquals(waiter, ownWaiter))
        {
            if (await waiter.Task.ConfigureAwait(false) &&
                tasks.TryGetValue(id, out task) &&
                !task.IsDead)
            {
                task.UpdateLastActive();
                return new(task, null);
            }

            return new(null, "probe");
        }
        else
        {
            try
            {
                if (tasks.TryGetValue(id, out task) && !task.IsDead)
                {
                    task.UpdateLastActive();
                    return new(task, null);
                }

                string origin = Origin(sourceUrl);

                // the same file already plays with another sound: its address, length and index are known,
                // a torrent need not be read for them again
                GStask sibling = null;
                foreach (var item in tasks)
                {
                    if (!item.Value.IsDead && item.Value.origin == origin && item.Value.user_uid == uid)
                    {
                        sibling = item.Value;
                        break;
                    }
                }

                if (sibling != null)
                    return AddTask(new GStask(sibling, id, audio));

                sourceUrl = origin;

                if (!TrySourceUri(sourceUrl, out var uri))
                    return new(null, "Uri");

                string probeKey = $"ProbeInfo:{uri.AbsoluteUri}";

                var httpHeaders = await Http.ResponseHeaders(sourceUrl, timeoutSeconds: 45);
                if (httpHeaders == null)
                    return new(null, "ResponseHeaders");

                #region sourceUrl
                Uri requestUri = httpHeaders.RequestMessage?.RequestUri;
                if (requestUri == null)
                    return new(null, "RequestUri");

                bool redirect =
                    (int)httpHeaders.StatusCode == 301 ||
                    (int)httpHeaders.StatusCode == 302 ||
                    (int)httpHeaders.StatusCode == 307 ||
                    (int)httpHeaders.StatusCode == 308;

                if (redirect && httpHeaders.Headers.Location != null)
                    sourceUrl = new Uri(requestUri, httpHeaders.Headers.Location).AbsoluteUri;
                else
                    sourceUrl = requestUri.AbsoluteUri;

                if (IsInternalSource(uri)
                    ? !httpHeaders.IsSuccessStatusCode || !TrySourceUri(sourceUrl, out _)
                    : !SafeHttpUrl.IsSafe(sourceUrl))
                    return new(null, "sourceUrl");
                #endregion

                var probeResult = await GetProbeInfo(probeKey, sourceUrl).ConfigureAwait(false);
                if (probeResult.probe == null)
                    return new(null, probeResult.error);

                var probe = probeResult.probe;

                if (!probe.Tracks.Exists(i => i.Type == "audio"))
                    return new(null, "audio track not found");

                var conf = ModInit.conf;
                if (ModInit.conf.conf_uids != null && ModInit.conf.conf_uids.TryGetValue(uid, out var uidconf))
                    conf = uidconf;

                if (conf.hdr_to_sdr && probe.Video?.IsHdr == true)
                {
                    if (probe.Video.VideoTransfer != VideoTransfer.Pq &&
                        probe.Video.VideoTransfer != VideoTransfer.Hlg)
                    {
                        return new(null, "HDR tone mapping requires a PQ or HLG base layer");
                    }

                    if (!HdrToneMappingBackend.IsAvailable)
                        return new(null, HdrToneMappingBackend.UnavailableError);
                }

                // VIDEO TRANSCODE DISABLED (no x264 -> no leak; box has no HW encoder). /gst/ ONLY REMUXES.
                // Accept ONLY a remuxable codec in a matroska/webm container; reject everything else (AVI,
                // VP8, MPEG-4/DivX, MJPEG, …) so the client hands it to a NATIVE external player instead of
                // the server re-encoding it.
                bool remuxableVideo =
                    probe.IsH264 ||
                    probe.IsH265 ||
                    probe.IsAV1 ||
                    probe.IsVP9;

                if (!probe.IsMatroskaOrWebM || !remuxableVideo)
                {
                    // Понятная причина для пользователя (её показывает клиент): какой кодек/контейнер и почему.
                    string codec = probe.Video?.Codec;   // человекочитаемое имя из пробы (напр. "MPEG-4", "VP8")
                    if (string.IsNullOrWhiteSpace(codec))
                        codec = (probe.VideoCapsName ?? "").Replace("video/x-", "").Replace("video/", "").ToUpperInvariant();
                    if (string.IsNullOrWhiteSpace(codec)) codec = "неизвестный";
                    string cont = probe.IsAVI ? "AVI" : (probe.ContainerCapsName ?? probe.ContainerName ?? "неизвестный").Replace("video/x-", "").Replace("video/", "").ToUpperInvariant();
                    string reason = !probe.IsMatroskaOrWebM
                        ? $"Контейнер {cont} не воспроизводится в браузере — откройте во внешнем плеере"
                        : $"Кодек {codec} не воспроизводится в браузере (транскод отключён) — откройте во внешнем плеере";
                    return new(null, reason);
                }

                // HDR ДОЛЖЕН ОТКРЫВАТЬСЯ. HEVC/HDR (HDR10 PQ, HLG, Dolby Vision) НЕ отклоняем — ремуксим и
                // отдаём в hls.js как обычный HEVC. Если устройство/браузер умеет декодировать HEVC (Safari,
                // Edge, Chrome+HEVC-extension, современный Android/TV WebView, HDR-телевизор) — файл ИГРАЕТ, и
                // на HDR-экране рендерится настоящий HDR: ремукс — это КОПИЯ, h265parse проносит VUI → mp4mux
                // пишет colr (bt2020/PQ|HLG), манифест отдаёт VIDEO-RANGE=PQ/HLG. Метаданные HDR сохраняются.
                // Если же браузер реально НЕ умеет HEVC — сработает клиентский watchdog (v.error / нет прогресса
                // 30с в gst.js) и предложит внешний/нативный плеер. Т.е. сначала ПЫТАЕМСЯ сыграть (и на HDR
                // железе — в HDR), а не отказываем заранее.

                long? contentLength = httpHeaders.Content.Headers.ContentLength;

                // Re-encode only when we must (mirrors GStask.IsVideoTranscoded): HDR tone-map, an explicit
                // per-codec transcode flag, or a codec we cannot copy into fMP4.
                bool videoTranscoded = false;   // never transcode video (x264 disabled)

                CueTimeline cueTimeline = null;

                if (probe.IsMatroskaOrWebM && !videoTranscoded)
                {
                    cueTimeline = await MatroskaCueReader.Read(
                        sourceUrl,
                        contentLength,
                        probe.DurationNs
                    ).ConfigureAwait(false);
                }

                return AddTask(new GStask(
                    probe,
                    conf,
                    sourceUrl,
                    origin,
                    id,
                    uid,
                    audio,
                    contentLength,
                    cueTimeline
                ));
            }
            finally
            {
                bool success = tasks.TryGetValue(id, out var completed) && !completed.IsDead;

                ownWaiter.TrySetResult(success);
                waiters.TryRemove(id, out _);
            }
        }
    }

    static TaskResult AddTask(GStask task)
    {
        var removed = new List<GStask>();

        lock (taskAddLock)
        {
            tasks[task.id] = task;
            TakeExtra(task.user_uid, removed);
            TakeOverLimit(task.id, removed);
        }

        Retire(removed);

        // the viewer has chosen something else twice while this one was being made
        return removed.Contains(task)
            ? new(null, "superseded")
            : new(task, null);
    }
    #endregion

    #region Get
    public static GStask Get(ulong id)
    {
        if (tasks.TryGetValue(id, out var task) && !task.IsDead)
        {
            task.UpdateLastActive();
            return task;
        }

        return null;
    }
    #endregion

    #region GetOrRebuild (never-404)
    // Помним источник по id (ограниченно по размеру). Дескриптор переживает Dispose/эвикцию/cleanup задачи.
    static void RememberDescriptor(ulong id, string source, string uid, int audio)
    {
        if (string.IsNullOrEmpty(source) || string.IsNullOrEmpty(uid))
            return;

        descriptors[id] = new TaskDescriptor(source, uid, audio, DateTime.UtcNow);
        // rebuildBackoff здесь НЕ трогаем: это rate-limit пересборки (ставится в GetOrRebuild). Сброс тут стёр бы
        // только что выставленный лимит (GetOrRebuild -> GetOrAdd -> сюда) и вернул бы петлю rebuild-шторма.

        // грубое ограничение роста: если дескрипторов много — выкидываем самые старые БЕЗ живой задачи
        if (descriptors.Count > 512)
        {
            var dead = new List<KeyValuePair<ulong, TaskDescriptor>>();
            foreach (var kv in descriptors)
                if (!tasks.ContainsKey(kv.Key))
                    dead.Add(kv);

            dead.Sort((a, b) => a.Value.created.CompareTo(b.Value.created));
            int n = Math.Min(128, dead.Count);
            for (int i = 0; i < n; i++)
            {
                descriptors.TryRemove(dead[i].Key, out _);
                rebuildBackoff.TryRemove(dead[i].Key, out _);
            }
        }

        QueueSaveDescriptors();
    }

    static void QueueSaveDescriptors()
    {
        if (Interlocked.Exchange(ref descriptorsSaveQueued, 1) == 1)
            return;

        _ = Task.Run(async () =>
        {
            await Task.Delay(2000).ConfigureAwait(false);
            Volatile.Write(ref descriptorsSaveQueued, 0);

            try
            {
                var snapshot = new Dictionary<ulong, TaskDescriptor>(descriptors);
                string tmp = descriptorsFile + ".tmp";
                System.IO.File.WriteAllText(tmp, System.Text.Json.JsonSerializer.Serialize(snapshot));
                System.IO.File.Move(tmp, descriptorsFile, overwrite: true);
            }
            catch { }
        });
    }

    static void LoadDescriptors()
    {
        try
        {
            if (!System.IO.File.Exists(descriptorsFile))
                return;

            var saved = System.Text.Json.JsonSerializer.Deserialize<Dictionary<ulong, TaskDescriptor>>(
                System.IO.File.ReadAllText(descriptorsFile)
            );

            if (saved == null)
                return;

            var since = DateTime.UtcNow.AddDays(-2);

            foreach (var kv in saved)
            {
                if (kv.Value.created > since &&
                    !string.IsNullOrEmpty(kv.Value.source) &&
                    !string.IsNullOrEmpty(kv.Value.uid))
                {
                    descriptors.TryAdd(kv.Key, kv.Value);
                }
            }
        }
        catch { }
    }

    // ГЛАВНОЕ: промах реестра -> ПЕРЕСОБРАТЬ задачу по сохранённому источнику (тот же id-хеш) и вернуть,
    // а не отдавать 404. Свежая задача сама доедет seek'ом до нужного сегмента (EnsureClientSegment).
    // Конкурентные запросы одного id дедуплицируются штатным waiter'ом внутри GetOrAdd.
    public static async Task<GStask> GetOrRebuild(ulong id)
    {
        var task = Get(id);
        if (task != null)
            return task;

        if (!descriptors.TryGetValue(id, out var d))
            return null;   // источник неизвестен -> честный 404 (чужой/протухший id)

        // P0-1 анти-пинг-понг: у зрителя уже есть все его потоки, и этот среди них лишний (клиент ушёл на другую
        // серию/озвучку). Пересобирать НЕ надо, иначе потоки по очереди выбивают друг друга. 404 здесь корректен.
        // Поток, который зритель выбрал последним, пересобирается всегда.
        if (!IsWanted(d.uid, id))
        {
            int alive = 0;
            foreach (var kv in tasks)
            {
                if (!kv.Value.IsDead && kv.Key != id &&
                    string.Equals(kv.Value.user_uid, d.uid, StringComparison.Ordinal))
                    alive++;
            }

            if (alive >= StreamsPerUid)
                return null;
        }

        // P0-2 rate-limit: один id пересобираем не чаще раза в 6с. Ломает петлю rebuild -> задача падает на
        // застрявшем регионе -> rebuild (проба кешируется сутки, поэтому GetOrAdd «успешно» строит задачу,
        // которая тут же умирает при отдаче; без лимита hls.js гонял бы это на каждом ретрае). За 6с торрент
        // догружает регион, и следующая пересборка проходит. Между попытками -> 404, hls.js повторит.
        long now = Environment.TickCount64;
        if (rebuildBackoff.TryGetValue(id, out var last) && now - last < 6000)
            return null;
        rebuildBackoff[id] = now;

        var res = await GetOrAdd(d.source, d.uid, d.audio, rebuild: true).ConfigureAwait(false);
        return res.task;   // null -> 404 (клиент повторит после кулдауна)
    }
    #endregion


    #region GetProbe
    public static async Task<ProbeResult> GetProbe(string sourceUrl)
    {
        if (string.IsNullOrEmpty(sourceUrl))
            return new(null, "Uri");

        sourceUrl = Origin(sourceUrl);

        if (!TrySourceUri(sourceUrl, out var uri))
            return new(null, "Uri");

        sourceUrl = uri.AbsoluteUri;
        if (IsInternalSource(uri))
        {
            var headers = await Http.ResponseHeaders(sourceUrl, timeoutSeconds: 45).ConfigureAwait(false);
            if (headers == null || !headers.IsSuccessStatusCode)
                return new(null, "ResponseHeaders");
        }

        string probeKey = $"ProbeInfo:{sourceUrl}";

        return await GetProbeInfo(probeKey, sourceUrl).ConfigureAwait(false);
    }

    static bool TrySourceUri(string sourceUrl, out Uri uri)
    {
        return Uri.TryCreate(sourceUrl, UriKind.Absolute, out uri) &&
            (SafeHttpUrl.IsSafe(sourceUrl) || IsInternalSource(uri));
    }

    internal static bool IsInternalSource(Uri uri)
    {
        if ((uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
            !string.IsNullOrEmpty(uri.UserInfo))
            return false;

        // External sources (e.g. a standalone TorrServer) are trusted only by exact origin from operator configuration.
        if (ModInit.conf.trusted_origins != null &&
            Array.Exists(ModInit.conf.trusted_origins, origin =>
                Uri.TryCreate(origin, UriKind.Absolute, out var trusted) &&
                uri.Scheme == trusted.Scheme &&
                uri.Authority.Equals(trusted.Authority, StringComparison.OrdinalIgnoreCase)))
            return true;

        if (uri.AbsolutePath != "/ts/stream" && uri.AbsolutePath != "/dlna/stream")
            return false;

        var listen = CoreInit.conf.listen;
        if (Uri.TryCreate($"http://{listen.localhost}:{listen.port}", UriKind.Absolute, out var local) &&
            uri.Scheme == local.Scheme && uri.Authority.Equals(local.Authority, StringComparison.OrdinalIgnoreCase))
            return true;

        // Only operator configuration can trust a private advertised origin, never Request.Host.
        return !string.IsNullOrEmpty(listen.host) &&
            Uri.TryCreate($"{(string.IsNullOrEmpty(listen.scheme) ? uri.Scheme : listen.scheme)}://{listen.host}", UriKind.Absolute, out var configured) &&
            uri.Scheme == configured.Scheme &&
            uri.Authority.Equals(configured.Authority, StringComparison.OrdinalIgnoreCase);
    }

    static async Task<ProbeResult> GetProbeCore(string sourceUrl, string probeKey)
    {
        var hybridCache = HybridCache.Get();
        if (hybridCache.TryGetValue(probeKey, out ProbeInfo cachedProbe))
            return new(cachedProbe, null);

        var probe = await GSProbe.Get(sourceUrl);
        if (probe == null)
            return new(null, "probe");

        hybridCache.Set(probeKey, probe, TimeSpan.FromDays(1));

        return new(probe, null);
    }
    #endregion

    #region GetProbeInfo
    static async Task<ProbeResult> GetProbeInfo(string probeKey, string sourceUrl)
    {
        var hybridCache = HybridCache.Get();
        if (hybridCache.TryGetValue(probeKey, out ProbeInfo cachedProbe))
            return new(cachedProbe, null);

        var ownWaiter = new Lazy<Task<ProbeResult>>(
            () => GetProbeCore(sourceUrl, probeKey),
            LazyThreadSafetyMode.ExecutionAndPublication
        );

        var waiter = probeWaiters.GetOrAdd(probeKey, ownWaiter);

        try
        {
            return await waiter.Value.ConfigureAwait(false);
        }
        finally
        {
            if (ReferenceEquals(waiter, ownWaiter))
                probeWaiters.TryRemove(probeKey, out _);
        }
    }
    #endregion


    #region Cleanup/Dispose
    static void CleanupInactive()
    {
        if (Interlocked.Exchange(ref cleanupRunning, 1) == 1)
            return;

        try
        {
            var now = DateTime.UtcNow;

            foreach (var item in tasks)
            {
                var id = item.Key;
                var task = item.Value;
                var lastActive = task.lastActive;

                if (now > lastActive.AddMinutes(60) || task.IsDead)
                {
                    // identity-checked: сносим ТОЛЬКО если по ключу всё ещё ЭТА (мёртвая/протухшая) задача.
                    // rebuild-on-miss мог перезаписать tasks[id] свежей ЖИВОЙ задачей между снимком и удалением —
                    // обычный TryRemove(id) снёс бы её (гонка P0-3). Overload по (ключ+значение) от этого защищает.
                    if (tasks.TryRemove(new KeyValuePair<ulong, GStask>(id, task)))
                        task.Dispose();
                }
                else if (!task.IsFrozen &&
                         now > lastActive.AddMinutes(IsSpare(task) ? 1 : ModInit.conf.inactiveMinutes))
                {
                    task.Frozen();
                }
            }

            foreach (var item in wanted)
            {
                if (now > item.Value.at.AddHours(3) && !tasks.ContainsKey(item.Value.id))
                    wanted.TryRemove(item);
            }
        }
        catch { }
        finally
        {
            Volatile.Write(ref cleanupRunning, 0);
        }
    }

    public static void Dispose()
    {
        foreach (var item in tasks)
            item.Value.Dispose();
    }

    internal static void Forget()
    {
        Dispose();
        tasks.Clear();
        wanted.Clear();
        rebuildBackoff.Clear();
    }
    #endregion
}
