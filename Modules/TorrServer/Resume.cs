using Newtonsoft.Json;
using Shared;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace TorrServer;

/// <summary>
/// The next minutes of what a viewer left half-watched, on the disk: «Продолжить» starts from them at once, and the
/// torrent has that time to find its peers. ts.js reports where the viewer is. After the player is closed ffmpeg reads
/// those minutes without decoding, and what it reads on the way (the head of the file, its index, the minutes
/// themselves) is what a player asks for at the start: it is saved. One per viewer and title. It goes when it has been
/// watched, when it was not needed for some days, and when the space given to it is over (the oldest first).
/// </summary>
public static class Resume
{
    #region models
    public sealed class Part
    {
        /// <summary>Bytes of the video file, both ends included.</summary>
        public long from { get; set; }
        public long to { get; set; }
        /// <summary>Where they lie in the saved file.</summary>
        public long at { get; set; }
    }

    public sealed class Entry
    {
        public string id { get; set; }
        public string file { get; set; }
        public string hash { get; set; }
        public int index { get; set; }
        /// <summary>The release as it was added: after a restart TorrServer finds it again by this.</summary>
        public string add { get; set; }
        public string type { get; set; }
        public long size { get; set; }
        /// <summary>Seconds of the video that are saved.</summary>
        public double start { get; set; }
        public double end { get; set; }
        public long bytes { get; set; }
        public DateTime used { get; set; }
        public List<Part> parts { get; set; } = [];

        public Part At(long offset) => parts.Find(p => p.from <= offset && offset <= p.to);

        /// <summary>The last byte that is saved without a gap from this one on; -1: this one is not saved.</summary>
        public long RunEnd(long offset)
        {
            long last = -1;
            while (At(last < 0 ? offset : last + 1) is { } part)
                last = part.to;
            return last;
        }
    }

    sealed class Want
    {
        public string hash;
        public int index;
        public double time;
        public DateTime due;
    }

    /// <summary>One recording: what ffmpeg reads through /ts/resume/source goes to the file.</summary>
    public sealed class Recording : IDisposable
    {
        public readonly Entry entry;
        public readonly string uri;
        public readonly CancellationTokenSource stop = new();
        readonly long max;
        readonly FileStream file;
        readonly Lock gate = new();

        internal Recording(Entry entry, long max)
        {
            this.entry = entry;
            this.max = max;
            uri = $"/stream/video?link={entry.hash}&index={entry.index}&play";
            file = new FileStream(Path.Combine(Folder, entry.file + ".part"), FileMode.Create, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete, 1 << 17);
        }

        /// <returns>false: that is enough.</returns>
        public bool Save(long offset, ReadOnlySpan<byte> data)
        {
            lock (gate)
            {
                if (stop.IsCancellationRequested)
                    return false;

                while (entry.At(offset) is { } have)   // read before
                {
                    long skip = have.to + 1 - offset;
                    if (skip >= data.Length)
                        return true;
                    offset += skip;
                    data = data[(int)skip..];
                }

                var part = entry.parts.Count > 0 ? entry.parts[^1] : null;
                if (part == null || part.to + 1 != offset)
                    entry.parts.Add(part = new Part { from = offset, to = offset - 1, at = entry.bytes });
                file.Write(data);
                part.to += data.Length;
                entry.bytes += data.Length;
                return entry.bytes < max;
            }
        }

        public void Dispose()
        {
            stop.Cancel();
            lock (gate)
                file.Dispose();
        }
    }
    #endregion

    // a little before the saved second: players step back to a key frame
    const int Before = 15;
    // less than this left of what is saved: it is saved anew
    const int Enough = 60;
    const int PerViewer = 20;
    const long KeepFree = 2L << 30;

    static readonly ConcurrentDictionary<string, Entry> entries = new();
    static readonly ConcurrentDictionary<string, Want> wants = new();
    static readonly ConcurrentDictionary<string, Recording> recordings = new();
    static readonly ConcurrentDictionary<string, DateTime> streamed = new(StringComparer.OrdinalIgnoreCase);
    static readonly SemaphoreSlim places = new(2, 2);
    static Timer timer;
    static int ticking;

    static ResumeConf conf => ModInit.conf.resume;
    public static bool On => conf?.gb > 0;
    static readonly string Folder = Path.Combine("cache", "resume");   // another disk: mount it here
    static string Ffmpeg => CoreInit.Win32NT ? "data/ffmpeg.exe" : File.Exists("data/ffmpeg") ? "data/ffmpeg" : "ffmpeg";

    #region start and stop
    public static void Start()
    {
        timer = new Timer(_ => Tick(), null, TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(3));
        try
        {
            Load();   // switched off meanwhile: Tick deletes what was saved
        }
        catch (Exception ex) { Serilog.Log.Error(ex, "CatchId={CatchId}", "id_resume_load"); }
    }

    public static void Stop()
    {
        timer?.Dispose();
        foreach (var r in recordings.Values)
            r.stop.Cancel();
    }

    static void Load()
    {
        if (!Directory.Exists(Folder))
            return;

        var known = new HashSet<string>();
        foreach (string path in Directory.GetFiles(Folder, "*.json"))
        {
            try
            {
                var e = JsonConvert.DeserializeObject<Entry>(File.ReadAllText(path));
                if (e?.id != null && e.file == Path.GetFileNameWithoutExtension(path) && File.Exists(Bin(e)) && entries.TryAdd(e.id, e))
                {
                    known.Add(e.file);
                    Releases.Remember(e.add, there: false);
                }
            }
            catch (JsonException) { }
        }

        // cut off by a restart
        foreach (string path in Directory.GetFiles(Folder))
        {
            if (Path.GetExtension(path) is ".part" or ".bin" or ".json" && !known.Contains(Path.GetFileNameWithoutExtension(path)))
                Delete(path);
        }
    }

    static string Bin(Entry e) => Path.Combine(Folder, e.file + ".bin");

    static void Delete(string path)
    {
        try { File.Delete(path); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
    }

    static void Drop(Entry e)
    {
        if (entries.TryRemove(new KeyValuePair<string, Entry>(e.id, e)))
        {
            Delete(Path.Combine(Folder, e.file + ".json"));
            Delete(Bin(e));
        }
    }

    static void Write(Entry e)
        => File.WriteAllText(Path.Combine(Folder, e.file + ".json"), JsonConvert.SerializeObject(e));
    #endregion

    #region where the viewer is
    /// <summary>The file is being read through us; only such files are saved.</summary>
    public static void Streamed(string hash, int index)
    {
        if (On)
            streamed[hash + index] = DateTime.UtcNow;
    }

    /// <param name="next">The next episode in the same release, or -1.</param>
    /// <param name="closed">The player was closed. Otherwise it is noticed by itself: the reports stop (a pause, the TV was switched off).</param>
    public static void Report(string viewer, string card, string hash, int index, double time, double duration, int next, bool closed)
    {
        // not the opening credits, not a clip
        if (!On || !streamed.ContainsKey(hash + index) || !(duration > 300) || !(time > 0) || time > duration + 5)
            return;

        string id = Id(viewer) + Id(card);
        if (time / duration >= 0.9)
        {
            index = next;
            time = 0;
        }

        if (recordings.TryGetValue(id, out var running) && (running.entry.hash != hash || running.entry.index != index || time > running.entry.start + Before + Enough))
            running.stop.Cancel();

        if (entries.TryGetValue(id, out var saved))
        {
            bool same = saved.index == index && saved.hash.Equals(hash, StringComparison.OrdinalIgnoreCase);
            if (same && time >= saved.start && saved.end - time >= Enough)
            {
                wants.TryRemove(id, out _);
                return;
            }
            // watched, or another episode by now. Earlier than that is a player that has not jumped to its place yet
            if (!same || time > saved.end)
                Drop(saved);
        }

        if (index < 0)
            wants.TryRemove(id, out _);
        else
            wants[id] = new Want { hash = hash.ToLowerInvariant(), index = index, time = time, due = DateTime.UtcNow.AddSeconds(closed ? 3 : 45) };
    }

    static string Id(string text)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text ?? "")), 0, 8).ToLowerInvariant();
    #endregion

    #region saving
    static void Tick()
    {
        if (Interlocked.Exchange(ref ticking, 1) == 1)
            return;
        try
        {
            var now = DateTime.UtcNow;
            foreach (var s in streamed)
                if (now - s.Value > TimeSpan.FromHours(6))
                    streamed.TryRemove(s);

            foreach (var e in entries.Values)
                if (!On || now - e.used > TimeSpan.FromDays(Math.Max(1, conf.days)) || !File.Exists(Bin(e)))   // cleared from the panel or by hand
                    Drop(e);
            Fit(0);

            foreach (var w in wants)
            {
                if (!On)
                    wants.TryRemove(w);
                else if (w.Value.due <= now && !recordings.ContainsKey(w.Key) && places.Wait(0))
                {
                    if (wants.TryRemove(w))
                        _ = Task.Run(() => Record(w.Key, w.Value));
                    else
                        places.Release();
                }
            }
        }
        catch (Exception ex) { Serilog.Log.Error(ex, "CatchId={CatchId}", "id_resume_tick"); }
        finally { Volatile.Write(ref ticking, 0); }
    }

    /// <summary>The oldest go until there is room for that many bytes more.</summary>
    static void Fit(long more)
    {
        long limit = (long)(conf?.gb ?? 0) << 30, sum = entries.Values.Sum(e => e.bytes) + more;
        foreach (var e in entries.Values.OrderBy(e => e.used))
        {
            if (sum <= limit)
                break;
            Drop(e);
            sum -= e.bytes;
        }
    }

    static async Task Record(string id, Want want)
    {
        Recording r = null;
        try
        {
            Directory.CreateDirectory(Folder);
            long max = (long)Math.Clamp(conf.mb, 20, 4000) << 20;
            if (new DriveInfo(Path.GetFullPath(Folder)).AvailableFreeSpace < KeepFree + max)
                return;
            Fit(max);

            string ticket = Guid.NewGuid().ToString("N");
            r = new Recording(new Entry
            {
                id = id,
                file = id + "-" + ticket[..8],
                hash = want.hash,
                index = want.index,
                add = Releases.Added(want.hash),
                start = Math.Max(0, want.time - Before),
                used = DateTime.UtcNow
            }, max);
            if (!recordings.TryAdd(id, r))
                return;
            sources[ticket] = r;

            try
            {
                await Releases.Ensure(want.hash, TorrServerController.httpClient, r.stop.Token).ConfigureAwait(false);
                double seconds = await Read(ticket, r, want.time - r.entry.start + Math.Clamp(conf.minutes, 1, 30) * 60).ConfigureAwait(false);
                r.entry.end = r.entry.start + seconds;
            }
            finally { sources.TryRemove(ticket, out _); }

            bool good = !r.stop.IsCancellationRequested && r.entry.size > 0 && r.entry.At(0) != null && r.entry.end - want.time >= 20;
            r.Dispose();
            if (!good)
                return;

            File.Move(Path.Combine(Folder, r.entry.file + ".part"), Bin(r.entry));
            Write(r.entry);
            if (entries.TryGetValue(id, out var old))
                Drop(old);
            entries[id] = r.entry;

            foreach (var e in entries.Values.Where(e => e.id.StartsWith(id[..16], StringComparison.Ordinal)).OrderByDescending(e => e.used).Skip(PerViewer))
                Drop(e);
        }
        catch (OperationCanceledException) { }
        catch (Exception ex) { Serilog.Log.Error(ex, "CatchId={CatchId}", "id_resume_record"); }
        finally
        {
            if (r != null)
            {
                r.Dispose();
                recordings.TryRemove(new KeyValuePair<string, Recording>(id, r));
                Delete(Path.Combine(Folder, r.entry.file + ".part"));
            }
            places.Release();
        }
    }

    static readonly ConcurrentDictionary<string, Recording> sources = new();

    public static Recording Source(string ticket) => ticket != null && sources.TryGetValue(ticket, out var r) ? r : null;

    /// <summary>ffmpeg goes through the wanted minutes; nothing is decoded or written by it.</summary>
    /// <returns>How many seconds it has read.</returns>
    static async Task<double> Read(string ticket, Recording r, double seconds)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(r.stop.Token);
        limit.CancelAfter(TimeSpan.FromMinutes(5));

        string Number(double value) => value.ToString("0.###", CultureInfo.InvariantCulture);
        using var ffmpeg = new Process();
        ffmpeg.StartInfo = new ProcessStartInfo(Ffmpeg,
        [
            "-hide_banner", "-nostdin", "-loglevel", "error", "-stats_period", "0.5", "-progress", "pipe:1",
            "-ss", Number(r.entry.start), "-i", $"http://{CoreInit.conf.listen.localhost}:{CoreInit.conf.listen.port}/ts/resume/source/{ticket}",
            "-t", Number(seconds), "-map", "0:v?", "-map", "0:a?", "-map", "0:s?", "-c", "copy", "-f", "null", "-"
        ])
        { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true };

        try { ffmpeg.Start(); }
        catch (System.ComponentModel.Win32Exception)
        {
            Serilog.Log.Warning("TorrServer.resume needs ffmpeg, it was not found");
            return 0;
        }

        double read = 0;
        try
        {
            ffmpeg.ErrorDataReceived += (_, _) => { };
            ffmpeg.BeginErrorReadLine();
            while (await ffmpeg.StandardOutput.ReadLineAsync(limit.Token).ConfigureAwait(false) is { } line)
            {
                if (line.StartsWith("out_time_us=", StringComparison.Ordinal) && long.TryParse(line.AsSpan(12), out long us))
                    read = Math.Max(read, us / 1e6);
            }
        }
        catch (OperationCanceledException) when (!r.stop.IsCancellationRequested) { }   // slow peers: what is there is there
        finally
        {
            try { if (!ffmpeg.HasExited) ffmpeg.Kill(true); }
            catch (InvalidOperationException) { }
        }
        return read;
    }
    #endregion

    #region giving
    /// <summary>What is saved of this file from this byte on, or null.</summary>
    public static Entry Find(string hash, int index, long offset)
    {
        if (!On || entries.IsEmpty)
            return null;

        Entry best = null;
        long far = -1;
        foreach (var e in entries.Values)
        {
            if (e.index != index || !e.hash.Equals(hash, StringComparison.OrdinalIgnoreCase))
                continue;
            long end = e.RunEnd(offset);
            if (end > far)
                (best, far) = (e, end);
        }

        return best;
    }

    public static FileStream Open(Entry e)
    {
        if (DateTime.UtcNow - e.used > TimeSpan.FromHours(1))
        {
            e.used = DateTime.UtcNow;
            try { Write(e); } catch (IOException) { }
        }
        return new FileStream(Bin(e), FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16, FileOptions.Asynchronous | FileOptions.SequentialScan);
    }

    /// <summary>The rest of the file from TorrServer. The viewer has minutes in hand, so it is asked for that long too.</summary>
    public static async Task<HttpResponseMessage> Rest(string hash, Uri uri, long from, long? to, CancellationToken token)
    {
        for (int attempt = 0; attempt < 60; attempt++)
        {
            HttpResponseMessage answer = null;
            try
            {
                await Releases.Ensure(hash, TorrServerController.httpClient, token).ConfigureAwait(false);
                using var request = new HttpRequestMessage(HttpMethod.Get, uri);
                request.Headers.Range = new RangeHeaderValue(from, to);
                answer = await TorrServerController.httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, token).ConfigureAwait(false);
                if (answer.StatusCode == System.Net.HttpStatusCode.PartialContent && answer.Content.Headers.ContentRange?.From == from)
                    return answer;
            }
            catch (HttpRequestException) { Releases.Forgotten(); }
            catch (OperationCanceledException) when (!token.IsCancellationRequested) { }   // no peers within the client's 30 seconds
            answer?.Dispose();
            await Task.Delay(TimeSpan.FromSeconds(2), token).ConfigureAwait(false);
        }
        return null;
    }
    #endregion
}
