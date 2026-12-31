using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace AutoSearch.Engine;

/// <summary>The torrent search (JacRed / Jackett-like).</summary>
public interface ISearch
{
    Task<List<Release>> Find(Want want, CancellationToken ct);
}

/// <summary>What TorrServer says about a torrent.</summary>
public sealed class TsInfo
{
    public List<TFile> Files { get; set; } = new();
    public int ActivePeers { get; set; }
    public int TotalPeers { get; set; }
    public int Seeders { get; set; }
    public long Speed { get; set; }
}

/// <summary>ffprobe of a file: the picture and the sound tracks.</summary>
public sealed class Media
{
    public string Codec { get; set; } = "";
    public int Width { get; set; }
    public int Height { get; set; }
    /// <summary>"" | HDR10 | HLG | DV</summary>
    public string Hdr { get; set; } = "";
    public double Duration { get; set; }
    public List<Track> Audio { get; set; } = new();
}

public sealed class Track
{
    public string Lang { get; set; } = "";
    public string Title { get; set; } = "";
    public string Codec { get; set; } = "";
    public int Channels { get; set; }

    /// <summary>Russian, or with no language of its own (trackers' releases often have none).</summary>
    public bool Russian => Lang is "rus" or "ru" or "und" or "";
}

/// <summary>The TorrServer the people's players use (the server's own).</summary>
public interface ITorrServer
{
    /// <summary>false: no TorrServer here to check with — the best release is chosen by its words alone.</summary>
    bool Available { get; }

    /// <summary>Adds the torrent (not kept in TorrServer's list) and gives its info hash.</summary>
    Task<string> Add(string magnet, string title, string poster, CancellationToken ct);

    Task<TsInfo> Get(string hash, CancellationToken ct);

    Task<Media> Probe(string hash, int fileId, CancellationToken ct);
}

public sealed class Options
{
    /// <summary>Seconds the search may take.</summary>
    public int SearchTimeout { get; set; } = 12;
    /// <summary>Seconds a torrent has to give its file list.</summary>
    public int MetaTimeout { get; set; } = 15;
    /// <summary>Seconds after the file list for someone to be there.</summary>
    public int PeerWait { get; set; } = 4;
    /// <summary>Candidates tried for the first stream.</summary>
    public int FirstTries { get; set; } = 4;
    /// <summary>Seconds a candidate may be silent before the next one is tried beside it.</summary>
    public double NextAfter { get; set; } = 4;
    /// <summary>Torrents checked at a time, all cards together (as many again for the first streams, which do not wait
    /// for the other cards' menus).</summary>
    public int Probes { get; set; } = 4;
    /// <summary>Releases kept per tier of the quality menu (the main one and its stand-in).</summary>
    public int PerTier { get; set; } = 2;
    /// <summary>Releases with other voices checked for the player's sound menu.</summary>
    public int Voices { get; set; } = 6;
    /// <summary>ffprobe the quality menu's streams (the picture and the sound of the file).</summary>
    public bool FFProbe { get; set; } = true;
    /// <summary>Minutes a found stream is kept.</summary>
    public int ReadyTtl { get; set; } = 180;
    /// <summary>Minutes a «nothing found» is kept.</summary>
    public int EmptyTtl { get; set; } = 20;
    public int MaxJobs { get; set; } = 3000;
}

/// <summary>One checked release: an entry of the quality menu.</summary>
public sealed class Stream
{
    public Candidate C { get; init; }
    /// <summary>check | ok | slow (no one there yet) | dead | noep (no such episode) | unchecked (no TorrServer
    /// to check with: chosen by its words; the player's file list finds the file)</summary>
    public string State { get; set; } = "check";
    public string Hash { get; set; } = "";
    public int MetaMs { get; set; }
    public int Peers { get; set; }
    public int Seeders { get; set; }
    public TFile Film { get; set; }
    public List<EpisodeFile> Episodes { get; set; }
    public Media Media { get; set; }
    /// <summary>Media is of this very file, not what the search knows about the release.</summary>
    public bool Own { get; set; }
    public string Error { get; set; } = "";
    /// <summary>Checked for its voice (the player's sound menu): not an entry of the quality menu.</summary>
    public bool Extra { get; set; }
    /// <summary>Its turn has come: until then it is not silent, it waits.</summary>
    internal readonly TaskCompletionSource Began = new(TaskCreationOptions.RunContinuationsAsynchronously);
    internal readonly TaskCompletionSource Ended = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public bool Usable => State is "ok" or "slow" or "unchecked";

    /// <summary>The stream has this episode (an unchecked one: its file list is not known, it may).</summary>
    public bool Has(int season, int episode) => State == "unchecked" || Files.Find(Episodes, season, episode) != null;
}

/// <summary>A card's auto-search: found releases, checked streams, the chosen one.</summary>
public sealed class Job
{
    public string Key { get; init; } = "";
    public Want Want { get; init; }
    public string Poster { get; init; } = "";
    /// <summary>search | probe | ready | empty | dead | error</summary>
    public string State { get; internal set; } = "search";
    public string Step { get; internal set; } = "Ищем раздачи";
    public string Error { get; internal set; } = "";
    public int Found { get; internal set; }
    public List<Candidate> Ranked { get; internal set; } = new();
    public List<Stream> Streams { get; } = new();
    public Stream Pick { get; internal set; }
    public DateTime Created { get; } = DateTime.UtcNow;
    public DateTime Touched { get; internal set; } = DateTime.UtcNow;
    public long SearchMs { get; internal set; }
    public long ReadyMs { get; internal set; }

    internal readonly object Gate = new();
    internal readonly CancellationTokenSource Cts = new();
    internal bool Working, Side, Searched, FirstDone, LadderAsked, LadderDone, VoicesAsked, VoicesDone;
    internal string VoicesTier = "";
    internal readonly HashSet<int> VoicesOf = new();   // the episodes the sound menu was open for
    internal int VoicesEpisode;
    internal readonly Dictionary<string, Wish> Wishes = new();
    internal readonly HashSet<int> Asked = new();
    internal readonly HashSet<int> Tried = new();
    internal readonly HashSet<string> Failed = new();
}

/// <summary>Someone listens to this studio: its releases are tried beside the best one of the title.</summary>
sealed class Wish
{
    public string Studio, Tier;
    public int Episode;
    public bool Done;

    public static string Key(string studio, int episode) => Engine.Studio.Key(studio) + ":" + episode;
}

/// <summary>Runs the auto-searches: one worker per card, a few torrent checks at a time for all of them.</summary>
public sealed class Planner
{
    readonly ISearch search;
    readonly ITorrServer ts;
    readonly Options opt;
    readonly ConcurrentDictionary<string, Job> jobs = new();
    readonly SemaphoreSlim probes, urgent;
    // a file's tracks are read from its torrent, and every torrent read takes TorrServer's memory: for all cards together
    readonly SemaphoreSlim reads = new(2);
    readonly Func<DateTime> now;

    public Planner(ISearch search, ITorrServer ts, Options opt, Func<DateTime> now = null)
    {
        this.search = search;
        this.ts = ts;
        this.opt = opt ?? new Options();
        probes = new SemaphoreSlim(Math.Max(1, this.opt.Probes));
        urgent = new SemaphoreSlim(Math.Max(1, this.opt.Probes));
        this.now = now ?? (() => DateTime.UtcNow);
    }

    public int Count => jobs.Count;

    public static string KeyOf(string type, string id, Want w) =>
        w.Serial ? $"tv:{id}:{(w.Season > 0 ? w.Season : 1)}" : $"{type}:{id}";

    public Job Find(string key) => jobs.TryGetValue(key, out var j) ? j : null;

    /// <summary>Starts (or joins) the card's auto-search. ladder: the person pressed «Смотреть» — check the other
    /// qualities too. voices: the player's sound menu is open — look for releases with other voices as well. Series: the
    /// episode asked is made sure of.</summary>
    public Job Prepare(string key, Want w, string poster, bool ladder, bool voices = false)
    {
        Job j = jobs.AddOrUpdate(key,
            _ => new Job { Key = key, Want = w, Poster = poster ?? "" },
            (_, old) => Expired(old) ? Replace(old, key, w, poster) : old);
        lock (j.Gate)
        {
            j.Touched = now();
            if (w.Eps.Length > 0 && j.Want.Eps.Length == 0)
            {
                // the first one to ask did not know the season's lengths
                j.Want.Eps = w.Eps;
                foreach (var s in j.Streams.Where(s => s.Episodes != null))
                    Counted(j, s, out _);
            }
            if (ladder || voices)
                j.LadderAsked = true;
            if (voices && j.VoicesOf.Add(w.Serial ? w.Episode : 0))
            {
                j.VoicesAsked = true;
                j.VoicesDone = false;
                j.VoicesTier = w.Tier ?? "";
                j.VoicesEpisode = w.Episode;
            }
            if (!string.IsNullOrEmpty(w.Studio))
            {
                int ep = w.Serial ? (w.Episode > 0 ? w.Episode : 1) : 0;
                j.Wishes.TryAdd(Wish.Key(w.Studio, ep), new Wish { Studio = w.Studio, Tier = w.Tier ?? "", Episode = ep });
            }
            if (w.Serial)
                j.Asked.Add(w.Episode > 0 ? w.Episode : 1);
        }
        Kick(j);
        if (jobs.Count > opt.MaxJobs)
            Sweep();
        return j;
    }

    Job Replace(Job old, string key, Want w, string poster)
    {
        try { old.Cts.Cancel(); } catch { }
        return new Job { Key = key, Want = w, Poster = poster ?? "" };
    }

    bool Expired(Job j)
    {
        var age = now() - j.Touched;
        return j.State switch
        {
            "ready" => age > TimeSpan.FromMinutes(opt.ReadyTtl),
            "empty" or "dead" => age > TimeSpan.FromMinutes(opt.EmptyTtl),
            "error" => age > TimeSpan.FromMinutes(2),
            _ => age > TimeSpan.FromMinutes(10)
        };
    }

    /// <summary>The player could not play a stream: the next one takes its place.</summary>
    public void Fail(string key, string hash)
    {
        var j = Find(key);
        if (j == null || string.IsNullOrEmpty(hash))
            return;
        lock (j.Gate)
        {
            j.Failed.Add(hash.ToLowerInvariant());
            foreach (var s in j.Streams.Where(s => s.Hash == hash.ToLowerInvariant()))
            {
                s.State = "dead";
                s.Error = "не открылась в плеере";
            }
            if (j.Pick != null && j.Pick.Hash == hash.ToLowerInvariant())
                Repick(j);
        }
        Kick(j);
    }

    /// <summary>The chosen stream is no good: another checked one, else the next releases are tried.</summary>
    static void Repick(Job j)
    {
        j.Pick = j.Streams.Where(s => s.Usable).OrderByDescending(s => s.State == "ok").ThenByDescending(s => s.C.Score).FirstOrDefault();
        if (j.Pick != null || j.State != "ready")
            return;
        j.FirstDone = false;
        j.State = "probe";
        j.Step = "Ищем другую раздачу";
    }

    /// <summary>Drops what nobody asked for in a while.</summary>
    public void Sweep()
    {
        foreach (var kv in jobs)
            if (Expired(kv.Value) && jobs.TryRemove(kv))
                try { kv.Value.Cts.Cancel(); } catch { }
        if (jobs.Count <= opt.MaxJobs)
            return;
        foreach (var kv in jobs.OrderBy(kv => kv.Value.Touched).Take(jobs.Count - opt.MaxJobs).ToList())
            if (jobs.TryRemove(kv))
                try { kv.Value.Cts.Cancel(); } catch { }
    }

    void Kick(Job j)
    {
        bool main, side;
        lock (j.Gate)
        {
            main = !j.Working;
            side = !j.Side && j.Searched;
            j.Working = true;
            j.Side |= side;
        }
        if (main)
            _ = Task.Run(() => Work(j));
        if (side)
            _ = Task.Run(() => Beside(j));
    }

    /// <summary>What must not wait for the quality menu: the voice a person listens to and the sound menu.</summary>
    async Task Beside(Job j)
    {
        var ct = j.Cts.Token;
        while (true)
        {
            Wish wish;
            lock (j.Gate)
            {
                wish = j.Wishes.Values.FirstOrDefault(w => !w.Done);
                if (ct.IsCancellationRequested || j.State is "empty" or "error" || (wish == null && (!j.VoicesAsked || j.VoicesDone)))
                {
                    j.Side = false;
                    return;
                }
            }
            try
            {
                if (wish != null)
                    await Wished(j, wish, ct);
                else
                    await Voices(j, ct);
            }
            catch
            {
                // the card's own stream does not depend on it
            }
            lock (j.Gate)
                if (wish != null)
                    wish.Done = true;
                else
                    j.VoicesDone = true;
        }
    }

    /// <summary>The releases with the wished voice: in the tier the person takes first, then the best ones.</summary>
    async Task Wished(Job j, Wish wish, CancellationToken ct)
    {
        List<Candidate> order;
        lock (j.Gate)
        {
            if (j.Streams.Any(s => s.State == "ok" && s.C.Speaks(wish.Studio) && (!j.Want.Serial || s.Has(j.Want.Season, wish.Episode))))
                return;
            var want = At(j, wish.Episode);
            order = j.Ranked.Where(c => c.Speaks(wish.Studio) && c.R.Seeders > 0 && !j.Failed.Contains(c.R.Hash)
                    && !j.Streams.Any(s => s.C == c && s.State != "check") && Ranker.Reject(c.R, c.F, want).Length == 0)
                .OrderByDescending(c => c.Tier == wish.Tier).ThenByDescending(c => c.Score).Take(2).ToList();
        }
        if (ts.Available)
            await Race(j, order, wish.Episode, ct, true);
        else
            Unchecked(j, order.Take(1));
    }

    /// <summary>The first of these that streams. The next one starts when the one before it is dead or silent for a while;
    /// those still being checked then go on by themselves.</summary>
    async Task<Stream> Race(Job j, List<Candidate> order, int ep, CancellationToken ct, bool extra = false)
    {
        var running = new List<Task<Stream>>();
        for (int i = 0; i < order.Count || running.Count > 0;)
        {
            var last = i < order.Count ? order[i++] : null;
            if (last != null)
                running.Add(Check(j, last, ep, ct, extra, true));
            var wait = i < order.Count ? Silent(j, last, ct) : null;
            while (running.Count > 0)
            {
                var first = await Task.WhenAny(wait == null ? running : running.Append(wait));
                if (first == wait)
                    break;
                running.Remove((Task<Stream>)first);
                var s = await (Task<Stream>)first;
                if (s.State == "ok")
                    return s;
                if (wait != null)
                    break;
            }
        }
        return null;
    }

    async Task Silent(Job j, Candidate c, CancellationToken ct)
    {
        Stream s;
        lock (j.Gate)
            s = j.Streams.Find(x => x.C.R.Hash == c.R.Hash);
        await s.Began.Task.WaitAsync(ct);
        await Task.Delay(TimeSpan.FromSeconds(opt.NextAfter), ct);
    }

    /// <summary>What the job looks for, at another episode.</summary>
    static Want At(Job j, int episode) => new()
    {
        Title = j.Want.Title, OriginalTitle = j.Want.OriginalTitle, Year = j.Want.Year, Serial = j.Want.Serial,
        Season = j.Want.Season, Episode = episode, Runtime = j.Want.Runtime, Eps = j.Want.Eps, Voice = j.Want.Voice
    };

    async Task Work(Job j)
    {
        var ct = j.Cts.Token;
        try
        {
            while (true)
            {
                string step;
                int ep = 0;
                lock (j.Gate)
                {
                    if (ct.IsCancellationRequested)
                        step = null;
                    else if (!j.Searched)
                        step = "search";
                    else if (j.State is "empty" or "error" || (j.State == "dead" && j.FirstDone))
                        step = null;
                    else if (!j.FirstDone)
                        step = "first";
                    else if ((ep = Missing(j)) > 0)
                        step = "episode";
                    else if (j.LadderAsked && !j.LadderDone)
                        step = "ladder";
                    else
                        step = null;
                    if (step == null)
                    {
                        j.Working = false;
                        return;
                    }
                }
                switch (step)
                {
                    case "search":
                        await Search(j, ct);
                        Kick(j);
                        break;
                    case "first": await First(j, ct); break;
                    case "episode": await Episode(j, ep, ct); break;
                    case "ladder": await Ladder(j, ct); break;
                }
            }
        }
        catch (Exception ex)
        {
            lock (j.Gate)
            {
                if (!ct.IsCancellationRequested)
                {
                    j.State = "error";
                    j.Step = "Автопоиск не удался";
                    j.Error = ex.Message;
                }
                j.Working = false;
            }
        }
    }

    /// <summary>An episode a person asked for that no usable stream has and that was not looked for yet.</summary>
    static int Missing(Job j)
    {
        if (!j.Want.Serial)
            return 0;
        foreach (int e in j.Asked.OrderBy(e => e))
        {
            if (j.Tried.Contains(e))
                continue;
            if (j.Streams.Any(s => s.Usable && s.Has(j.Want.Season, e)))
                continue;
            return e;
        }
        return 0;
    }

    async Task Search(Job j, CancellationToken ct)
    {
        var sw = Stopwatch.StartNew();
        List<Release> found;
        using (var cts = CancellationTokenSource.CreateLinkedTokenSource(ct))
        {
            cts.CancelAfter(TimeSpan.FromSeconds(opt.SearchTimeout));
            try
            {
                found = await search.Find(j.Want, cts.Token) ?? new List<Release>();
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                found = new List<Release>();
            }
        }
        var want = j.Want;
        var ranked = Ranker.Rank(found, want);
        lock (j.Gate)
        {
            j.Searched = true;
            j.SearchMs = sw.ElapsedMilliseconds;
            j.Found = found.Count;
            j.Ranked = ranked;
            if (ranked.Count == 0)
            {
                j.State = "empty";
                j.Step = found.Count > 0 ? "Подходящих раздач нет" : "Раздач не нашлось";
            }
            else
            {
                j.State = "probe";
                j.Step = $"Нашли {Words.Releases(found.Count)} · проверяем лучшую";
            }
        }
    }

    async Task First(Job j, CancellationToken ct)
    {
        var sw = Stopwatch.StartNew();
        int ep = j.Want.Serial ? (j.Want.Episode > 0 ? j.Want.Episode : 1) : 0;
        List<Candidate> order;
        lock (j.Gate)
            order = j.Ranked.Where(c => !Dead(j, c)).Take(opt.FirstTries).ToList();
        if (!ts.Available)
        {
            Unchecked(j, order.Take(1));
            order.Clear();
        }
        var got = await Race(j, order, ep, ct);
        lock (j.Gate)
        {
            j.FirstDone = true;
            got ??= j.Streams.Where(s => s.Usable).OrderByDescending(s => s.C.Score).FirstOrDefault();
            if (ep > 0)
                j.Tried.Add(ep);
            if (got == null)
            {
                j.State = "dead";
                j.Step = "Раздачи не отвечают";
                return;
            }
            j.Pick = got;
            j.State = "ready";
            j.Step = "Готово";
            j.ReadyMs = (long)(now() - j.Created).TotalMilliseconds;
        }
    }

    async Task Episode(Job j, int ep, CancellationToken ct)
    {
        List<Candidate> order;
        var want = At(j, ep);
        lock (j.Gate)
        {
            j.Tried.Add(ep);
            order = j.Ranked.Where(c => !Checked(j, c) && Ranker.Reject(c.R, c.F, want).Length == 0).Take(opt.FirstTries).ToList();
            j.Step = $"Ищем {ep} серию";
        }
        await Race(j, order, ep, ct);
        lock (j.Gate)
            j.Step = "Готово";
    }

    /// <summary>No TorrServer to check with: the releases are offered as they are.</summary>
    static void Unchecked(Job j, IEnumerable<Candidate> list)
    {
        lock (j.Gate)
            foreach (var c in list)
                if (!j.Streams.Any(s => s.C.R.Hash == c.R.Hash))
                    j.Streams.Add(new Stream { C = c, Hash = c.R.Hash, State = "unchecked" });
    }

    async Task Ladder(Job j, CancellationToken ct)
    {
        List<List<Candidate>> ladder;
        lock (j.Gate)
            ladder = Ranker.Ladder(j.Ranked, opt.PerTier);
        if (!ts.Available)
        {
            Unchecked(j, ladder.Select(t => t[0]));
            lock (j.Gate)
            {
                j.LadderDone = true;
                j.Step = "Готово";
            }
            return;
        }
        int ep = j.Want.Serial ? (j.Want.Episode > 0 ? j.Want.Episode : 1) : 0;
        async Task Tier(List<Candidate> tier)
        {
            lock (j.Gate)
                if (j.Streams.Any(s => s.Usable && !s.Extra && s.C.Tier == tier[0].Tier))   // (one checked for its voice is not in the menu)
                    return;
            foreach (var c in tier)
            {
                lock (j.Gate)
                    if (Dead(j, c))
                        continue;
                var s = await Check(j, c, ep, ct);
                if (!s.Usable)
                    continue;
                // a small picture plays: this one may take its place, its length is compared first (the plugin's improve)
                bool weigh = c.Tier == "1080" && j.Pick?.C.Tier is "720" or "sd";
                await Media(j, s, ep, ct, weigh);
                if (weigh && s.Usable && !s.Own)
                    await Media(j, s, ep, ct, true); // a slow release: what was read of it is in TorrServer's cache now
                if (!s.Usable)
                    continue;
                return;
            }
        }
        // the chosen stream's own picture and sound are read beside: the player shows them
        await Task.WhenAll(ladder.Select(Tier).Append(j.Pick == null ? Task.CompletedTask : Media(j, j.Pick, ep, ct, true)));
        lock (j.Gate)
        {
            j.LadderDone = true;
            j.Step = "Готово";
        }
    }

    /// <summary>The sound menu: releases with voices the checked ones don't have, two at a time. A dead one gives its
    /// place to the next with the same voice.</summary>
    async Task Voices(Job j, CancellationToken ct)
    {
        int ep = j.Want.Serial ? (j.VoicesEpisode > 0 ? j.VoicesEpisode : j.Want.Episode > 0 ? j.Want.Episode : 1) : 0;
        var want = At(j, ep);
        var taken = new HashSet<Candidate>();
        int good;
        lock (j.Gate)
            good = j.Streams.Count(s => s.Extra && s.State == "ok" && s.Media != null && (!want.Serial || s.Has(want.Season, ep)));
        async Task Lane()
        {
            while (!ct.IsCancellationRequested)
            {
                Candidate c;
                lock (j.Gate)
                {
                    if (good >= opt.Voices || taken.Count >= opt.Voices * 2)
                        return;
                    string tier = !string.IsNullOrEmpty(j.VoicesTier) ? j.VoicesTier : j.Pick?.C.Tier ?? "";
                    var known = j.Streams.Where(s => s.State == "check" || (s.Usable && (!want.Serial || s.Has(want.Season, ep)))).Select(s => s.C).Concat(taken.Where(t => !j.Streams.Any(s => s.C == t && !s.Usable && s.State != "check"))).ToList();
                    c = Ranker.OtherVoice(j.Ranked.Where(x => !taken.Contains(x) && !Checked(j, x) && Ranker.Reject(x.R, x.F, want).Length == 0), known, tier);
                    if (c == null)
                        return;
                    taken.Add(c);
                }
                var s = await Check(j, c, ep, ct, true);
                if (s.State != "ok")
                    continue;
                await Media(j, s, ep, ct);
                lock (j.Gate)
                    if (s.Media != null)
                        good++;
            }
        }
        if (ts.Available)
            await Task.WhenAll(Lane(), Lane(), Lane());
    }

    static bool Checked(Job j, Candidate c) => j.Streams.Any(s => s.C.R.Hash == c.R.Hash) || j.Failed.Contains(c.R.Hash);

    static bool Dead(Job j, Candidate c) => j.Streams.Any(s => s.C.R.Hash == c.R.Hash && s.State is "dead" or "noep") || j.Failed.Contains(c.R.Hash);

    /// <summary>Adds the torrent to TorrServer, waits for its file list and someone to stream from.</summary>
    async Task<Stream> Check(Job j, Candidate c, int ep, CancellationToken ct, bool extra = false, bool now = false)
    {
        Stream s = null, same;
        lock (j.Gate)
        {
            same = j.Streams.FirstOrDefault(x => x.C.R.Hash == c.R.Hash);
            if (same == null)
                j.Streams.Add(s = new Stream { C = c, Hash = c.R.Hash, Extra = extra });
            else if (!extra)
                same.Extra = false;
        }
        if (same != null)
        {
            await same.Ended.Task.WaitAsync(ct);
            return same;
        }
        var gate = now ? urgent : probes;
        await gate.WaitAsync(ct);
        s.Began.TrySetResult();
        try
        {
            var sw = Stopwatch.StartNew();
            string hash = await ts.Add(c.R.Magnet, string.IsNullOrEmpty(j.Want.Title) ? c.R.Title : j.Want.Title, j.Poster, ct);
            if (!string.IsNullOrEmpty(hash))
                s.Hash = hash.ToLowerInvariant();
            TsInfo info = null;
            var until = TimeSpan.FromSeconds(opt.MetaTimeout);
            while (sw.Elapsed < until)
            {
                info = await ts.Get(s.Hash, ct);
                if (info != null && info.Files.Count > 0)
                    break;
                await Task.Delay(400, ct);
            }
            if (info == null || info.Files.Count == 0)
                return Done(j, s, "dead", "раздача не дала список файлов");
            s.MetaMs = (int)sw.ElapsedMilliseconds;
            if (j.Want.Serial)
            {
                s.Episodes = Files.Episodes(info.Files, j.Want.Season);
                if (s.Episodes.Count == 0)
                    return Done(j, s, "dead", "в раздаче нет серий");
                if (!Counted(j, s, out var test))
                    await Measured(j, s, test, ct);
                if (ep > 0 && Files.Find(s.Episodes, j.Want.Season, ep) == null)
                    return Done(j, s, "noep", "нет нужной серии");
            }
            else
            {
                s.Film = Files.Film(info.Files, j.Want);
                if (s.Film == null)
                    return Done(j, s, "dead", "в раздаче нет видео");
            }
            var peersBy = sw.Elapsed + TimeSpan.FromSeconds(opt.PeerWait);
            while (true)
            {
                s.Peers = info.ActivePeers;
                s.Seeders = info.Seeders;
                if (s.Peers > 0 || s.Seeders > 0 || sw.Elapsed >= peersBy)
                    break;
                await Task.Delay(500, ct);
                info = await ts.Get(s.Hash, ct) ?? info;
            }
            return Done(j, s, s.Peers > 0 || s.Seeders > 0 ? "ok" : "slow", "");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return Done(j, s, "dead", "TorrServer не ответил");
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            return Done(j, s, "dead", ex.Message);
        }
        finally
        {
            gate.Release();
            s.Ended.TrySetResult();
        }
    }

    /// <summary>A season of short episodes: which of them each file has, by how many files there are. False: that does
    /// not say it, the length of the file test does.</summary>
    static bool Counted(Job j, Stream s, out EpisodeFile test)
    {
        test = null;
        var eps = j.Want.Eps;
        int season = Math.Max(1, j.Want.Season);
        var files = s.Episodes.Where(x => x.Season == season).ToList();
        if (Pairs.Brief(eps) == 0)
        {
            files.ForEach(x => x.To = 0); // two long episodes in one file: the second is looked for by itself, as before
            return true;
        }
        if (files.Count == 0 || files.Any(x => x.Own > 0))
            return true;
        if (files.Any(x => x.To > 0))
        {
            Pairs.Named(files, eps);
            return true;
        }
        int of = s.C.F.Seasons.Count > 1 || s.C.F.EpOf == 0 ? files.Count : s.C.F.EpOf;
        var layout = Pairs.ByCount(eps, of, files.Max(x => x.Episode), out bool sure);
        if (layout != null)
            Pairs.Number(files, season, layout);
        test = files.Find(x => x.Episode <= eps.Length && eps[x.Episode - 1] <= Pairs.Brief(eps) * 1.3) ?? files[0];
        return sure;
    }

    async Task Measured(Job j, Stream s, EpisodeFile test, CancellationToken ct)
    {
        if (!opt.FFProbe)
            return;
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(12));
            var m = await ts.Probe(s.Hash, test.Id, cts.Token);
            if (m == null)
                return;
            lock (j.Gate)
            {
                s.Media = m;
                s.Own = true;
                if (Pairs.Layout(j.Want.Eps, m.Duration / 60) is { } layout)
                    Pairs.Number(s.Episodes, test.Season, layout);
            }
        }
        catch (Exception) when (!ct.IsCancellationRequested)
        {
            // the file does not say: the release's numbers are taken for TMDB's, as in any other season
        }
    }

    /// <summary>How long the stream's file for this episode should be, minutes; 0: not known.</summary>
    static int Minutes(Job j, Stream s, int ep)
    {
        var eps = j.Want.Eps;
        var f = eps.Length == 0 ? null : Files.Find(s.Episodes, j.Want.Season, ep);
        if (f == null || f.Episode > eps.Length)
            return j.Want.Runtime;
        int sum = 0;
        for (int k = f.Episode; k <= Math.Min(eps.Length, Math.Max(f.Episode, f.To)); k++)
            sum += eps[k - 1] > 0 ? eps[k - 1] : Pairs.Brief(eps);
        return sum;
    }

    static Stream Done(Job j, Stream s, string state, string error)
    {
        lock (j.Gate)
        {
            s.State = state;
            s.Error = error;
        }
        return s;
    }

    /// <summary>The file's tracks: the ones the search knows, else (own: in any case) ffprobe of the file itself.</summary>
    async Task Media(Job j, Stream s, int ep, CancellationToken ct, bool own = false)
    {
        if (s.Media == null && s.C.R.Tracks.Count > 0)
            lock (j.Gate)
                s.Media = new Media { Audio = s.C.R.Tracks };
        if (!opt.FFProbe || !ts.Available || (s.Media != null && (!own || s.Own)))
            return;
        int id = s.Film?.Id ?? Files.Find(s.Episodes, j.Want.Season, ep)?.Id ?? -1;
        if (id < 0)
            return;
        await reads.WaitAsync(ct);
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(own ? 29 : 20));   // (others wait for the place)
            var m = await ts.Probe(s.Hash, id, cts.Token);
            if (m != null)
                lock (j.Gate)
                {
                    s.Media = m;
                    s.Own = true;
                    int minutes = Minutes(j, s, ep);
                    if (s.Usable && !AsLong(m.Duration, minutes, j.Want.Serial))
                        Odd(j, s, minutes);
                }
            Kick(j);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            // no ffprobe: the menu keeps the title's words
        }
        finally { reads.Release(); }
    }

    /// <summary>The file lasts as long as the film (the episode) does: a trailer or another film of that name does not.
    /// A longer or a shorter cut passes; an episode's length by TMDB is a rough one. Not known: no reason to refuse.
    /// (plugin.js measures what plays the same way.)</summary>
    public static bool AsLong(double seconds, int minutes, bool serial)
    {
        if (seconds <= 0 || minutes <= 0)
            return true;
        double m = seconds / 60;
        return Math.Abs(m - minutes) <= Math.Min(5, minutes / 3.0)
            || (serial ? m > minutes * 0.5 && m < minutes * 2.2 : m > minutes * 0.75 && m < minutes * 1.45);
    }

    /// <summary>A release of another length is put aside, unless a second one has the same: then TMDB is wrong.</summary>
    static void Odd(Job j, Stream s, int minutes)
    {
        const string why = "другая длительность";
        double sec = s.Media.Duration;
        var twin = sec < minutes * 30 ? null : j.Streams.Find(x => x != s && x.Media != null && Math.Abs(x.Media.Duration - sec) < sec * 0.02);
        if (twin != null)
        {
            if (twin.Error == why)
                (twin.State, twin.Error) = ("ok", "");
            return;
        }
        s.State = "dead";
        s.Error = why;
        if (j.Pick == s)
            Repick(j);
    }

    // ------------------------------------------------------------------ what the client gets

    /// <summary>What the client gets: the stream to play (the tier the person chose, when it streams), the quality
    /// menu (one checked stream per tier), the step being done. studio: the voice the person listens to, a stream that
    /// has it comes before any other. have: the release that plays now, whoever chose it: its tracks are named too.</summary>
    public View Snapshot(Job j, int episode, string tier = "", string studio = "", string have = "")
    {
        lock (j.Gate)
        {
            j.Touched = now();
            var want = j.Want;
            int ep = want.Serial ? (episode > 0 ? episode : (want.Episode > 0 ? want.Episode : 1)) : 0;
            var has = new Func<Stream, bool>(s => s.Usable && (!want.Serial || s.Has(want.Season, ep)));
            Stream pick = string.IsNullOrEmpty(studio) ? null : j.Streams.Where(s => s.C.Speaks(studio) && has(s))
                .OrderByDescending(s => s.State == "ok").ThenByDescending(s => s.C.Tier == tier).ThenByDescending(s => s.C.Score).FirstOrDefault();
            bool wished = pick == null && !string.IsNullOrEmpty(studio) && j.State is "probe" or "ready" && j.Wishes.TryGetValue(Wish.Key(studio, ep), out var wish) && !wish.Done
                && j.Ranked.Any(c => c.Speaks(studio) && c.R.Seeders > 0 && Ranker.Reject(c.R, c.F, At(j, ep)).Length == 0);
            if (pick == null && !string.IsNullOrEmpty(tier))
                pick = j.Streams.Where(s => s.C.Tier == tier && has(s)).OrderByDescending(s => s.State == "ok").ThenBy(s => s.Extra).ThenByDescending(s => s.C.TierScore).FirstOrDefault();
            pick ??= j.Pick != null && has(j.Pick) ? j.Pick : j.Streams.Where(has).OrderByDescending(s => s.State == "ok").ThenBy(s => s.Extra).ThenByDescending(s => s.C.Score).FirstOrDefault();

            var ladder = new List<StreamView>();
            foreach (string t in Ranker.Tiers)
            {
                // one checked only for its voice stands here for who plays it or listens to that voice, else it would push
                // the tier's own release out of the menu
                var best = j.Streams.Where(s => s.C.Tier == t && has(s) && (!s.Extra || s == pick || s.C.Speaks(studio)))
                    .OrderByDescending(s => s == pick).ThenByDescending(s => s.State == "ok").ThenByDescending(s => s.C.Speaks(studio)).ThenBy(s => s.Extra).ThenByDescending(s => s.C.TierScore).FirstOrDefault();
                if (best != null)
                    ladder.Add(ViewOf(best, want, ep, best == pick, studio));
            }
            // the sound menu: every other checked release whose tracks are known
            var voices = !j.VoicesAsked ? null : j.Streams
                .Where(s => s.State == "ok" && s.Media != null && has(s) && !ladder.Any(x => x.hash == s.Hash))
                .Select(s => ViewOf(s, want, ep, false, studio)).ToList();

            View Now(View v)
            {
                var c = string.IsNullOrEmpty(have) || v.ladder.Concat(v.voices ?? new()).Any(x => x.hash == have) ? null : j.Ranked.FirstOrDefault(c => c.R.Hash == have);
                if (c != null)
                    v.now = ViewOf(new Stream { C = c, Hash = have, State = "unchecked", Media = c.R.Tracks.Count > 0 ? new Media { Audio = c.R.Tracks } : null }, want, ep, false, studio);
                return v;
            }

            string state = wished ? "probe" : j.State;
            if (state == "ready" && pick == null)
                state = want.Serial && j.Working ? "probe" : "dead";
            return Now(new View
            {
                key = j.Key,
                state = state,
                step = wished ? $"Ищем озвучку: {studio}" : state == "dead" && j.State == "ready" ? "Серии нет в найденных раздачах" : j.Step,
                found = j.Found,
                usable = j.Ranked.Count,
                checking = j.Streams.Count(s => s.State == "check"),
                search_ms = j.SearchMs,
                ready_ms = j.ReadyMs,
                ladder_done = j.LadderDone,
                voices_done = j.VoicesDone,
                pick = pick == null ? null : ViewOf(pick, want, ep, true, studio),
                ladder = ladder,
                voices = voices
            });
        }
    }

    static StreamView ViewOf(Stream s, Want want, int ep, bool isPick, string studio)
    {
        var c = s.C;
        string voice = Ranker.VoiceName(c, studio);
        var v = new StreamView
        {
            tier = c.Tier,
            label = Ranker.Label(c.Tier, c.F),
            voice = voice,
            studios = c.Voices,
            note = string.Join(" · ", new[] { voice, Ranker.SizeText(c.R.Size) }.Where(x => !string.IsNullOrEmpty(x))),
            state = s.State,
            hash = s.Hash,
            magnet = c.R.Magnet,
            title = c.R.Title,
            tracker = c.R.Tracker,
            size = c.R.Size,
            seeders = c.R.Seeders,
            peers = s.Peers,
            meta_ms = s.MetaMs,
            pick = isPick
        };
        if (want.Serial)
        {
            var e = Files.Find(s.Episodes, want.Season, ep);
            if (e != null)
                v.file = new FileView { id = e.Id, path = e.Path, size = e.Size, s = e.Season, e = e.Episode, to = e.To > e.Episode ? e.To : null, n = e.Own > 0 ? e.Own : null };
            v.episodes = s.Episodes?.Select(x => x.To > x.Episode || x.Own > 0
                ? new[] { x.Season, x.Episode, x.Id, Math.Max(x.Episode, x.To), x.Own > 0 ? x.Own : x.Episode }
                : new[] { x.Season, x.Episode, x.Id }).ToList();
        }
        else if (s.Film != null)
            v.file = new FileView { id = s.Film.Id, path = s.Film.Path, size = s.Film.Size };
        if (s.Media != null)
        {
            v.video = new MediaView { codec = s.Media.Codec, w = s.Media.Width, h = s.Media.Height, hdr = s.Media.Hdr, sec = (int)s.Media.Duration };
            // a release with one voice and one nameless Russian track: the track is that voice
            string only = c.Voices.Count == 1 && s.Media.Audio.Count(a => a.Russian) == 1 ? c.Voices[0] : "";
            v.audio = s.Media.Audio.Select(a => new TrackView { who = a.Russian ? Facts.WhoSpeaks(a.Title) is { Length: > 0 } who ? who : only : "", lang = a.Lang, title = a.Title, codec = a.Codec, ch = a.Channels }).ToList();
        }
        return v;
    }
}

#pragma warning disable IDE1006 // the JSON the client reads
public sealed class View
{
    public string key { get; set; }
    public string state { get; set; }
    public string step { get; set; }
    public int found { get; set; }
    public int usable { get; set; }
    public int checking { get; set; }
    public long search_ms { get; set; }
    public long ready_ms { get; set; }
    public bool ladder_done { get; set; }
    public bool voices_done { get; set; }
    public StreamView pick { get; set; }
    public List<StreamView> ladder { get; set; }
    /// <summary>Asked for by the sound menu (null: not asked): checked releases that are not in the quality menu.</summary>
    public List<StreamView> voices { get; set; }
    /// <summary>The release that plays (the client names it), when it is in neither list: not checked, its words and tracks
    /// as the search knows them.</summary>
    public StreamView now { get; set; }
}

public sealed class StreamView
{
    public string tier { get; set; }
    public string label { get; set; }
    public string note { get; set; }
    public string voice { get; set; }
    /// <summary>All the release's voices, the most popular first.</summary>
    public List<string> studios { get; set; }
    public string state { get; set; }
    public string hash { get; set; }
    public string magnet { get; set; }
    public string title { get; set; }
    public string tracker { get; set; }
    public long size { get; set; }
    public int seeders { get; set; }
    public int peers { get; set; }
    public int meta_ms { get; set; }
    public bool pick { get; set; }
    public FileView file { get; set; }
    /// <summary>[season, episode, file] or, of a file with several, [season, first, file, last, the release's own number].</summary>
    public List<int[]> episodes { get; set; }
    public MediaView video { get; set; }
    public List<TrackView> audio { get; set; }
}

public sealed class FileView
{
    public int id { get; set; }
    public string path { get; set; }
    public long size { get; set; }
    public int s { get; set; }
    public int e { get; set; }
    /// <summary>The last episode, when the file has several.</summary>
    public int? to { get; set; }
    /// <summary>The release's own number of the file, when it is not TMDB's: positions are kept under it.</summary>
    public int? n { get; set; }
}

public sealed class MediaView
{
    public string codec { get; set; }
    public int w { get; set; }
    public int h { get; set; }
    public string hdr { get; set; }
    /// <summary>The file's length; 0: not known.</summary>
    public int sec { get; set; }
}

public sealed class TrackView
{
    /// <summary>Whose voice it is, written one way for all the releases («Сыендук», «Дубляж»); "": not known.</summary>
    public string who { get; set; }
    public string lang { get; set; }
    public string title { get; set; }
    public string codec { get; set; }
    public int ch { get; set; }
}
#pragma warning restore IDE1006

/// <summary>Russian numerals with their nouns.</summary>
public static class Words
{
    public static string Plural(int n, string one, string few, string many)
    {
        int a = Math.Abs(n) % 100, b = a % 10;
        string w = a is >= 11 and <= 19 ? many : b == 1 ? one : b is >= 2 and <= 4 ? few : many;
        return n + " " + w;
    }

    public static string Releases(int n) => Plural(n, "раздачу", "раздачи", "раздач");

    public static string Seeders(int n) => Plural(n, "сид", "сида", "сидов");
}
