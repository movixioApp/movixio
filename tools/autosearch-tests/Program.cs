// Unit tests of the auto-search engine. Release titles are invented («Северный свет», «Тихая гавань») in the
// formats Russian and international trackers use; the search and TorrServer are stand-ins.
using AutoSearch.Engine;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

static class Program
{
    static int pass, fail;

    static void Check(string name, bool ok, object detail = null)
    {
        if (ok) pass++; else fail++;
        Console.WriteLine((ok ? "ok   " : "FAIL ") + name + (ok || detail == null ? "" : "\n     → " + JsonSerializer.Serialize(detail)));
    }

    const string H1 = "1111111111111111111111111111111111111111";
    const string H2 = "2222222222222222222222222222222222222222";
    const string H3 = "3333333333333333333333333333333333333333";
    const string H4 = "4444444444444444444444444444444444444444";
    const string H5 = "5555555555555555555555555555555555555555";
    const string H6 = "6666666666666666666666666666666666666666";

    static string M(string h) => "magnet:?xt=urn:btih:" + h.ToUpperInvariant() + "&dn=x";

    static Release R(string title, long gb10, int seeders, string hash, int peers = 10, List<string> voices = null, List<int> seasons = null) =>
        new() { Title = title, Size = gb10 * 1024L * 1024 * 1024 / 10, Seeders = seeders, Peers = peers, Magnet = M(hash), Tracker = "rutracker", Voices = voices ?? new(), Seasons = seasons ?? new() };

    static readonly Want Film = new() { Title = "Северный свет", OriginalTitle = "Northern Light", Year = 2024, Runtime = 118 };
    static readonly Want Show = new() { Title = "Тихая гавань", OriginalTitle = "Quiet Harbor", Year = 2023, Serial = true, Season = 1, Episode = 1, Runtime = 50 };

    static async Task<int> Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "serve")
            return await Serve.Run(args);
        FactsTests();
        RankerTests();
        VoiceTests();
        FilesTests();
        await StudioTests();
        await PairTests();
        await PlannerTests();
        PluginTests();
        Console.WriteLine($"\n{pass} passed, {fail} failed");
        return fail == 0 ? 0 : 1;
    }

    // ------------------------------------------------------------------ plugin.js

    /// <summary>JavaScript takes a second function of the same name in silence and the first one is gone: that once left
    /// «Смотреть» without the server's answers.</summary>
    static void PluginTests()
    {
        string modules = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "Modules"));
        foreach (string file in new[] { "AutoSearch/plugin.js", "GStreamer/plugins/gst.js" })
        {
            var twice = Regex.Matches(File.ReadAllText(Path.Combine(modules, file)), @"^  function ([\w$]+)", RegexOptions.Multiline)
                .GroupBy(m => m.Groups[1].Value).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
            Check($"{file}: no function is there twice", twice.Count == 0, twice);
        }
    }

    // ------------------------------------------------------------------ titles

    static void FactsTests()
    {
        var a = Facts.Parse(R("Северный свет / Northern Light (2024) WEB-DL 1080p | D, P | Лицензия", 80, 300, H1));
        Check("facts: 1080p WEB-DL, D + P marks, the year and both names",
            a.Height == 1080 && a.Source == Source.WebDL && a.Dub && a.Mvo && a.Year == 2024 && a.Names.Length == 2 && a.Names[1] == "Northern Light", a);

        var b = Facts.Parse(R("Северный свет / Northern Light (2024) UHD BDRemux 2160p | 4K | HDR10, Dolby Vision | D", 600, 50, H2));
        Check("facts: 2160p remux with HDR10 and DV is HDR, not DV-only", b.Height == 2160 && b.Source == Source.Remux && b.Hdr && b.DolbyVision && !b.DvOnly, b);

        var c = Facts.Parse(R("Северный свет (2024) WEB-DL 2160p | DV | P", 200, 40, H3));
        Check("facts: DV with no HDR10 is DV-only", c.DvOnly && c.Height == 2160, c);

        Check("facts: CAMRip is a cam copy", Facts.Parse(R("Северный свет (2024) CAMRip | звук с TS", 15, 900, H4)).Source == Source.Cam);
        Check("facts: a lone TS with WEB-DL is not a cam copy", Facts.Parse(R("Северный свет (2024) WEB-DL 1080p TS", 80, 9, H4)).Source == Source.WebDL);
        var d = Facts.Parse(R("Северный свет (2024) BDRip 720p | AVC | A", 30, 120, H4));
        Check("facts: 720p BDRip AVC, the A mark is an author's voice-over", d.Height == 720 && d.Source == Source.BDRip && d.Codec == Codec.Avc && d.Avo && !d.Dub, d);
        Check("facts: Blu-ray Disc / BDMV is a disc image", Facts.Parse(R("Северный свет (2024) Blu-ray Disc 1080p | BDMV", 400, 20, H4)).Source == Source.Disc);
        Check("facts: Half-SBS is 3D", Facts.Parse(R("Северный свет 3D (2024) BDRip 1080p Half-SBS", 80, 20, H4)).ThreeD);
        var e = Facts.Parse(R("Северный свет (2024) HDRip | P", 15, 20, H4));
        Check("facts: HDRip is not HDR", !e.Hdr && !e.AnyHdr && e.Source == Source.BDRip, e);
        Check("facts: «1080р» with a Cyrillic р", Facts.Parse(R("Северный свет (2024) WEB-DLRip 1080р", 40, 20, H4)).Height == 1080);
        Check("facts: WEB-DLRip is a rip", Facts.Parse(R("Северный свет (2024) WEB-DLRip 1080p", 40, 20, H4)).Source == Source.WebRip);
        Check("facts: «Сумерки. Сага» is not a collection", !Facts.Parse(R("Сумерки. Сага. Затмение (2010) BDRip 1080p", 80, 20, H4)).Collection);
        Check("facts: a year range is a collection", Facts.Parse(R("Северный свет: Трилогия (2024-2026) BDRip 1080p", 240, 20, H4)).Collection);

        var s = Facts.Parse(R("Тихая гавань / Quiet Harbor [S01] (2023) WEB-DL 1080p | Сезон 1, Серии 1-8 из 8", 160, 200, H5, voices: new() { "LostFilm" }));
        Check("facts: season 1, episodes 1-8 of 8 (whole), a studio's voice-over",
            s.Seasons.SequenceEqual(new[] { 1 }) && s.EpFrom == 1 && s.EpTo == 8 && s.EpOf == 8 && s.CompleteSeason && s.Mvo, s);
        var s2 = Facts.Parse(R("Тихая гавань / Quiet Harbor (2023-2025) WEB-DL 1080p | Сезон 1-3 | Серии 1-24 из 24", 480, 90, H6));
        Check("facts: seasons 1-3", s2.Seasons.SequenceEqual(new[] { 1, 2, 3 }), s2.Seasons);
        var s3 = Facts.Parse(R("Quiet Harbor S02E01-05 1080p WEB-DL", 50, 30, H6));
        Check("facts: S02E01-05", s3.Seasons.SequenceEqual(new[] { 2 }) && s3.EpFrom == 1 && s3.EpTo == 5 && !s3.CompleteSeason, s3);
        var s4 = Facts.Parse(R("Тихая гавань (2023) WEB-DL 1080p | Сезон 1 | Серии 1-5 из 8", 100, 30, H6));
        Check("facts: 1-5 of 8 is not the whole season", !s4.CompleteSeason && s4.EpOf == 8, s4);

        // Kinozal's form: what is in brackets stands before the original name, and Lampa's own name is another one
        var k = R("Гавань тишины (Тихая бухта и море) (1-3 сезоны: 1-24 серии из 24) / Quiet Harbor / 2023-2025 / ДБ / WEB-DL (1080p) | Дубляж", 480, 90, H6);
        var k1 = Facts.Parse(k);
        Check("facts: names after brackets, «1-24 серии из 24»", k1.Names.Contains("Quiet Harbor") && k1.EpFrom == 1 && k1.EpTo == 24 && k1.EpOf == 24 && k1.CompleteSeason && k1.Dub
            && k1.Seasons.SequenceEqual(new[] { 1, 2, 3 }), k1);
        Want Q(int s0, int e) => new() { Title = "Тихая гавань", OriginalTitle = "Quiet Harbor", Year = 2023, Serial = true, Season = s0, Episode = e, Runtime = 45 };
        Check("rank: it is the title (the original name says so), any of its seasons", Ranker.Reject(k, k1, Q(3, 2)) == "" && Ranker.Reject(k, k1, Q(4, 1)) == "another season",
            new { a = Ranker.Reject(k, k1, Q(3, 2)), b = Ranker.Reject(k, k1, Q(4, 1)) });
        Check("rank: its bitrate is of 24 episodes, not of 24 in each season", Math.Abs(Ranker.Mbps(k, k1, Q(1, 1)) - k.Size * 8.0 / (45 * 60 * 24) / 1e6) < 0.01, Ranker.Mbps(k, k1, Q(1, 1)));
        var k2 = R("Гавань тишины (3 сезон: 5-8 серии из 8) / Quiet Harbor / 2025 / ДБ / WEB-DL (1080p)", 80, 9, H5);
        Check("facts: «5-8 серии из 8» has no first episode", Ranker.Reject(k2, Facts.Parse(k2), Q(3, 1)) == "no such episode" && Ranker.Reject(k2, Facts.Parse(k2), Q(3, 6)) == "", Facts.Parse(k2));
        var k3 = Facts.Parse(R("Гавань тишины / Quiet Harbor / Сезон: 1,2,3 / Серии: 24 из 24 (Иван Петров / Ivan Petrov) [2023, драма, WEB-DL 1080p] Dub", 480, 9, H5));
        Check("facts: «24 из 24» is all of them", k3.EpFrom == 1 && k3.EpTo == 24 && k3.Names.Contains("Quiet Harbor"), k3);
        var k4 = Facts.Parse(R("Quiet Harbor | Тихая гавань [2023, TV, 12 из 12] BDRip 1080p", 48, 9, H5));
        Check("facts: names divided by «|»", k4.Names.SequenceEqual(new[] { "Quiet Harbor", "Тихая гавань" }), k4.Names);

        Check("hash: from a magnet, lower case", Facts.HashOf("magnet:?xt=urn:btih:ABCDEF0123456789ABCDEF0123456789ABCDEF01&tr=x") == "abcdef0123456789abcdef0123456789abcdef01");
        // the base32 form of 20 zero bytes is 32 «A»
        Check("hash: base32 → hex", Facts.HashOf("magnet:?xt=urn:btih:" + new string('A', 32)) == new string('0', 40));
        Check("norm: ё, punctuation, case", Facts.Norm("Ёлки: Последние!") == "елки последние");
    }

    // ------------------------------------------------------------------ scores

    static void RankerTests()
    {
        var results = new List<Release>
        {
            R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | D", 80, 300, H1, peers: 20),
            R("Северный свет / Northern Light (2024) UHD BDRemux 2160p | HDR10 | HEVC | D", 600, 500, H2),
            R("Северный свет / Northern Light (2024) BDRip 720p | AVC | P", 30, 1000, H3),
            R("Северный свет / Northern Light (2024) CAMRip", 15, 2000, H4),
            R("Северный свет / Northern Light (2019) WEB-DL 1080p | D", 80, 400, H5),
            R("Южный ветер / Southern Wind (2024) WEB-DL 1080p | D", 80, 400, H6),
        };
        var rejected = new Dictionary<string, string>();
        var ranked = Ranker.Rank(results, Film, (r, why) => rejected[r.Hash] = why);
        Check("rank: the cam copy, another year and another title are out",
            rejected.GetValueOrDefault(H4) == "cam" && rejected.GetValueOrDefault(H5) == "another year" && rejected.GetValueOrDefault(H6) == "another title", rejected);
        Check("rank: the first stream is 1080p WEB-DL with a dub (not the 4K remux, not 720p)", ranked[0].R.Hash == H1, ranked.Select(c => new { c.R.Hash, c.Score, c.Why }));
        Check("rank: 4K remux last for the first stream", ranked.Last().R.Hash == H2, ranked.Select(c => c.R.Hash));

        var weak = Ranker.Rank(new List<Release>
        {
            R("Северный свет (2024) WEB-DL 1080p | D", 80, 2, H1),
            R("Северный свет (2024) BDRip 720p | D", 30, 500, H3),
        }, Film);
        Check("rank: 720p with 500 seeders over 1080p with 2", weak[0].R.Hash == H3, weak.Select(c => new { c.R.Hash, c.Score }));

        var orig = Ranker.Rank(new List<Release>
        {
            R("Northern Light (2024) WEB-DL 1080p | Original | Sub", 80, 300, H1),
            R("Северный свет / Northern Light (2024) WEB-DL 1080p | P", 80, 120, H3),
        }, Film);
        Check("rank: a Russian voice-over before the original only", orig[0].R.Hash == H3, orig.Select(c => new { c.R.Hash, c.Score }));
        var origWant = new Want { Title = Film.Title, OriginalTitle = Film.OriginalTitle, Year = 2024, Runtime = 118, Voice = "orig" };
        Check("rank: «original first» picks the original", Ranker.Rank(new List<Release>
        {
            R("Northern Light (2024) WEB-DL 1080p | Original | Sub", 80, 300, H1),
            R("Северный свет / Northern Light (2024) WEB-DL 1080p | P", 80, 120, H3),
        }, origWant)[0].R.Hash == H1);

        Check("rank: a series release is not a film", Ranker.Reject(R("Северный свет (2024) WEB-DL 1080p | Сезон 1 | Серии 1-8 из 8", 80, 9, H1), Facts.Parse(R("Северный свет (2024) WEB-DL 1080p | Сезон 1 | Серии 1-8 из 8", 80, 9, H1)), Film) == "a series");
        var oneSeason = R("Тихая гавань / Quiet Harbor (2023) WEB-DL 1080p | Сезон 2 | Серии 1-8 из 8", 160, 200, H5);
        Check("rank: season 2 for season 1 is out", Ranker.Reject(oneSeason, Facts.Parse(oneSeason), Show) == "another season");
        var part = R("Тихая гавань (2023) WEB-DL 1080p | Сезон 1 | Серии 1-5 из 8", 100, 30, H6);
        Check("rank: episodes 1-5 for episode 7 are out", Ranker.Reject(part, Facts.Parse(part), new Want { Title = "Тихая гавань", Serial = true, Season = 1, Episode = 7 }) == "no such episode");

        var ladder = Ranker.Ladder(ranked);
        Check("ladder: 2160p HDR, 1080p, 720p in that order", string.Join(",", ladder.Select(t => t[0].Tier)) == "2160hdr,1080,720", ladder.Select(t => t[0].Tier));
        Check("label: 2160p HDR / 1080p", Ranker.Label("2160hdr", ranked.Last().F) == "2160p HDR" && Ranker.Label("1080", ranked[0].F) == "1080p");
        Check("voice name: Дубляж; a studio; Оригинал", Ranker.VoiceName(ranked[0]) == "Дубляж"
            && Voice(R("Тихая гавань (2023) WEB-DL 1080p", 10, 1, H1, voices: new() { "LostFilm" })) == "LostFilm"
            && Voice(R("Northern Light (2024) 1080p Original", 10, 1, H1)) == "Оригинал");
        Check("size text: 8,0 ГБ · 60 ГБ · 700 МБ", Ranker.SizeText(8L * 1024 * 1024 * 1024) == "8,0 ГБ" && Ranker.SizeText(60L * 1024 * 1024 * 1024) == "60 ГБ" && Ranker.SizeText(700L * 1024 * 1024) == "700 МБ",
            new[] { Ranker.SizeText(8L * 1024 * 1024 * 1024), Ranker.SizeText(60L * 1024 * 1024 * 1024), Ranker.SizeText(700L * 1024 * 1024) });
        Check("words: 1 раздачу, 3 раздачи, 11 раздач, 21 сид", Words.Releases(1) == "1 раздачу" && Words.Releases(3) == "3 раздачи" && Words.Releases(11) == "11 раздач" && Words.Seeders(21) == "21 сид");
    }

    // ------------------------------------------------------------------ whose voice

    /// <summary>The ways trackers write who speaks. The studios are real names, the shows are invented.</summary>
    static void VoiceTests()
    {
        string Of(string title, params Track[] tracks) => string.Join(",", Facts.Parse(new Release { Title = title, Tracks = tracks.ToList() }).Studios);
        Check("voice: «ПО (Сыендук)», one man's", Of("Тихая гавань (5 сезон: 1-10 серии из 10) / Quiet Harbor / 2021 / ПО (Сыендук), СТ / WEB-DL (1080p) | Сыендук") == "Сыендук"
            && Facts.Parse(new Release { Title = "Тихая гавань (5 сезон: 1-10 серии из 10) / Quiet Harbor / 2021 / ПО (Сыендук), СТ / WEB-DL (1080p) | Сыендук" }).Avo);
        Check("voice: «ПМ (TVShows, HDrezka Studio)»", Of("Тихая гавань (1 сезон: 1-8 серии из 8) / Quiet Harbor / 2023 / ПМ (TVShows, HDrezka Studio) / WEB-DL (1080p)") == "TVShows,HDRezka");
        Check("voice: «3 x ПМ, ПО» with the names at the end", Of("Тихая гавань (1 сезон) / Quiet Harbor / 2023 / 3 x ПМ, ПО / WEB-DL (1080p) | LostFilm | NewStudio | TVShows | Сыендук").Split(',').Length == 4);
        Check("voice: «VO (Сыендук) + Original»", Of("Тихая гавань / Quiet Harbor / Сезон: 1 / Серии: 1-8 из 8 [2023, США, WEB-DL 1080p] VO (Сыендук) + Original") == "Сыендук");
        Check("voice: named by the tracks only", Of("Тихая гавань / Quiet Harbor (2023) WEB-DL 1080p", new Track { Lang = "rus", Title = "MVO | LostFilm" }, new Track { Lang = "rus", Title = "DVO (Кубик в Кубе) AC3 192 kbps" }, new Track { Lang = "eng", Title = "Original" }) == "LostFilm,Кубик в Кубе");
        Check("voice: «Русский», «AC3 5.1» and «Дубляж» are not studios", Of("Тихая гавань (2023) WEB-DL 1080p", new Track { Lang = "rus", Title = "Русский" }, new Track { Lang = "rus", Title = "AC3 5.1 @ 640 kbps" }, new Track { Lang = "rus", Title = "Дубляж" }) == "");
        Check("voice: one studio however it is written", Studio.Same("HDrezka Studio", "HDRezka") && Studio.Same("TV Shows", "TVShows") && !Studio.Same("LostFilm", "NewStudio"));
        Check("voice: a track's own: the studio, else the dubbing", Facts.WhoSpeaks("MVO (TVShows)") == "TVShows" && Facts.WhoSpeaks("Дублированный, AC3") == "Дубляж" && Facts.WhoSpeaks("AC3 5.1") == "");

        var f = Facts.Parse(new Release { Title = "Тихая гавань / Quiet Harbor [06x01-06 из 10] (2022) WEB-DL 1080p | Сыендук" });
        Check("facts: «[06x01-06 из 10]»", string.Join(",", f.Seasons) == "6" && f.EpFrom == 1 && f.EpTo == 6 && f.EpOf == 10 && !f.CompleteSeason, new { f.Seasons, f.EpFrom, f.EpTo, f.EpOf });
        Check("facts: «[07x03 из 10]»; 1920x1080 is not an episode", Facts.Parse(new Release { Title = "Тихая гавань [07x03 из 10] (2023)" }).EpTo == 3 && Facts.Parse(new Release { Title = "Северный свет (2024) 1920x1080 WEB-DL" }).Seasons.Count == 0);
        Check("facts: «Сезон: 1, 2»; «сезон 2, 10 серий» is one season", string.Join(",", Facts.Parse(new Release { Title = "Тихая гавань / Сезон: 1, 2 / Серии: 1-21 из 21" }).Seasons) == "1,2" && string.Join(",", Facts.Parse(new Release { Title = "Тихая гавань (сезон 2, 10 серий)" }).Seasons) == "2");

        Check("voice: a person's choice, else a release with one voice", Requests.Voice("  LostFilm ") == "LostFilm" && Requests.Voice("", "Тихая гавань (1 сезон) / 2023 / ПО (Сыендук) / WEB-DL (1080p)") == "Сыендук"
            && Requests.Voice("", "Тихая гавань (1 сезон) / 2023 / ПМ (TVShows, LostFilm) / WEB-DL (1080p)") == "" && Requests.Voice("", "") == "");

        // the voice most people take is worth more than its kind
        Release S(string voice, int seeders, string hash, int season = 1) => R($"Тихая гавань ({season} сезон: 1-8 серии из 8) / Quiet Harbor / 2023 / {voice} / WEB-DL (1080p)", 160, seeders, hash);
        var one = Ranker.Rank(new List<Release> { S("ПМ (TVShows)", 60, H1), S("ПО (Сыендук)", 300, H2), S("ПО (Сыендук)", 900, H3, 2), S("ПМ (LostFilm)", 40, H4) }, Show);
        Check("rank: the show's popular voice-over before a many-voiced one", one[0].R.Hash == H2 && one.Count == 3, one.Select(c => new { c.R.Hash, c.Score, c.Why }));
        var part = Ranker.Rank(new List<Release> { R("Тихая гавань / Quiet Harbor [01x01-06 из 10] (2023) WEB-DL 1080p | Сыендук", 100, 300, H1), S("ПО (Сыендук)", 300, H2) }, Show);
        Check("rank: the whole season before a part of it", part[0].R.Hash == H2, part.Select(c => new { c.R.Hash, c.Score, c.Why }));
        Check("voice name: two studios and how many more; the person's own first", Ranker.VoiceName(new Candidate { F = new Facts(), Voices = new() { "TVShows", "LostFilm", "HDRezka" } }) == "TVShows, LostFilm +1"
            && Ranker.VoiceName(new Candidate { F = new Facts(), Voices = new() { "TVShows", "LostFilm", "HDRezka" } }, "HDrezka Studio") == "HDRezka, TVShows +1");
    }

    /// <summary>The voice a person listens to: its release comes first for them, everyone else gets the best one.</summary>
    static async Task StudioTests()
    {
        Track Rus(string title) => new() { Lang = "rus", Title = title, Codec = "ac3", Channels = 6 };
        Release S(string voice, int seeders, string hash, params Track[] tracks)
        {
            var r = R($"Тихая гавань (1 сезон: 1-8 серии из 8) / Quiet Harbor / 2023 / {voice} / WEB-DL (1080p)", 160, seeders, hash);
            r.Tracks = tracks.ToList();
            return r;
        }
        FakeTs Ts(params string[] dead)
        {
            var ts = new FakeTs();
            foreach (string h in new[] { H1, H2, H3, H4 })
                ts.T[h] = new FakeTorrent { Files = F(Enumerable.Range(1, 8).Select(i => ($"QH/Quiet.Harbor.S01E{i:00}.mkv", 1500L)).ToArray()), Dead = dead.Contains(h) };
            return ts;
        }
        Want W(string studio, int ep = 1) => new() { Title = Show.Title, OriginalTitle = Show.OriginalTitle, Year = 2023, Serial = true, Season = 1, Episode = ep, Runtime = 50, Studio = studio };
        async Task<View> For(Planner p, Job j, string studio, Func<View, bool> until)
        {
            var sw = Stopwatch.StartNew();
            View v = null;
            while (sw.ElapsedMilliseconds < 6000 && !until(v = p.Snapshot(j, 1, "", studio)))
                await Task.Delay(30);
            return v;
        }
        List<Release> Found() => new()
        {
            S("ПО (Сыендук)", 300, H1, Rus("")), S("ПМ (TVShows)", 60, H2, Rus("MVO (TVShows) AC3 384 kbps")), S("ПМ (LostFilm)", 40, H3, Rus("LostFilm")), S("ПМ (LostFilm)", 30, H4, Rus("LostFilm")),
        };

        var ts1 = Ts();
        var p1 = new Planner(new FakeSearch { Results = Found() }, ts1, Fast);
        var j1 = p1.Prepare("tv:s:1", W("LostFilm"), "", false);
        var v = await For(p1, j1, "LostFilm", x => x.state == "ready");
        Check("studio: the person's voice plays, not the popular one", v.pick?.hash == H3 && v.pick.voice == "LostFilm", v);
        v = await For(p1, j1, "", x => x.state == "ready");
        Check("studio: everyone else gets the popular one from the same job", v.pick?.hash == H1, v.pick);
        v = p1.Snapshot(j1, 1, "", "Кубик в Кубе");
        Check("studio: nobody has this voice → the best release, no waiting", v.state == "ready" && v.pick?.hash == H1, v);

        var ts2 = Ts(H3);
        var p2 = new Planner(new FakeSearch { Results = Found() }, ts2, Fast);
        var j2 = p2.Prepare("tv:s:1", W(""), "", false);
        await For(p2, j2, "", x => x.state == "ready");
        p2.Prepare("tv:s:1", W("LostFilm"), "", false);
        v = p2.Snapshot(j2, 1, "", "LostFilm");
        Check("studio: while its release is checked the person waits and is told", v.state == "probe" && v.step == "Ищем озвучку: LostFilm", v);
        v = await For(p2, j2, "LostFilm", x => x.state == "ready");
        Check("studio: its first release is dead → the next one with this voice", v.pick?.hash == H4, v);

        var ts3 = Ts(H3, H4);
        var p3 = new Planner(new FakeSearch { Results = Found() }, ts3, Fast);
        var j3 = p3.Prepare("tv:s:1", W("LostFilm"), "", false);
        v = await For(p3, j3, "LostFilm", x => x.state == "ready");
        Check("studio: none of its releases answers → the best one plays", v.pick?.hash == H1, v);

        v = p3.Snapshot(j3, 1, "", "", H2);
        Check("now: what plays, picked by hand: not in the menus, its tracks are named", v.now?.hash == H2 && v.now.audio?[0].who == "TVShows" && v.ladder.All(x => x.hash != H2) && p3.Snapshot(j3, 1, "", "", H1).now == null, v.now);

        // the sound menu: at once, from what the search knows about the tracks, beside the quality menu
        var ts4 = Ts();
        var p4 = new Planner(new FakeSearch { Results = Found() }, ts4, new Options { SearchTimeout = 2, MetaTimeout = 2, PeerWait = 1, FFProbe = false });
        var j4 = p4.Prepare("tv:s:1", W(""), "", true, true);
        v = await Settle(p4, j4, 1, x => x.voices_done);
        Check("voices: with no ffprobe at all the tracks come from the search", v.voices?.Count == 2 && v.voices.All(x => x.audio?.Count == 1) && v.pick.audio?.Count == 1, v);
        Check("voices: each track says whose voice it is; a nameless one is the release's only voice",
            v.pick.audio[0].who == "Сыендук" && string.Join(",", v.voices.Select(x => x.audio[0].who).OrderBy(x => x)) == "LostFilm,TVShows", new { v.pick, v.voices });
        Check("voices: one release per voice", !(ts4.Added.Contains(H3) && ts4.Added.Contains(H4)), ts4.Added);

        // a silent release does not hold the start
        var slow = Ts();
        slow.T[H1].MetaAfter = 1000;
        var p5 = new Planner(new FakeSearch { Results = Found() }, slow, new Options { SearchTimeout = 2, MetaTimeout = 5, PeerWait = 1, NextAfter = 0.3 });
        var sw5 = Stopwatch.StartNew();
        var j5 = p5.Prepare("tv:s:1", W(""), "", false);
        v = await Settle(p5, j5, 1);
        Check("planner: a silent release: the next one is tried beside it", v.state == "ready" && v.pick?.hash is H2 or H3 && sw5.ElapsedMilliseconds < 2500, new { v, sw5.ElapsedMilliseconds });

        // the popular release has nobody connected: checked, but last in the line
        var empty = Ts();
        empty.T[H1].Peers = empty.T[H1].Seeders = 0;
        var p6 = new Planner(new FakeSearch { Results = Found() }, empty, new Options { SearchTimeout = 2, MetaTimeout = 2, PeerWait = 1, FFProbe = false });
        var j6 = p6.Prepare("tv:s:1", W(""), "", true, true);
        await Settle(p6, j6, 1, x => x.voices_done);
        v = p6.Snapshot(j6, 1, "1080");
        Check("planner: the chosen quality plays from a release somebody gives", v.pick?.hash is H2 or H3 or H4 && v.ladder.All(x => x.hash != H1), v);
        p6.Fail("tv:s:1", v.pick.hash);
        v = p6.Snapshot(j6, 1);
        Check("planner: ...and so does the next one when it fails in the player", v.pick != null && v.pick.hash != H1, v);
    }

    // ------------------------------------------------------------------ files

    static string Voice(Release r) => Ranker.VoiceName(Ranker.Score(r, Facts.Parse(r), Film));

    static List<TFile> F(params (string path, long mb)[] files) => files.Select((f, i) => new TFile { Id = i + 1, Path = f.path, Size = f.mb * 1024 * 1024 }).ToList();

    static void FilesTests()
    {
        var film = Files.Film(F(("Northern.Light.2024.1080p/Sample/sample.mkv", 900), ("Northern.Light.2024.1080p/Northern.Light.2024.1080p.mkv", 8000), ("Northern.Light.2024.1080p/info.nfo", 1)), Film);
        Check("film: the big file, not the sample", film?.Id == 2, film);
        var coll = Files.Film(F(("Trilogy/01. Southern Wind (2020).mkv", 9000), ("Trilogy/02. Northern Light (2024).mkv", 8500), ("Trilogy/03. Western Sea (2026).mkv", 9100)), Film);
        Check("film: in a collection the one named like it", coll?.Id == 2, coll);
        Check("film: no video → none", Files.Film(F(("a.txt", 1), ("b.srt", 1)), Film) == null);

        var eps = Files.Episodes(F(("Quiet.Harbor.S01.1080p/Quiet.Harbor.S01E02.1080p.mkv", 900), ("Quiet.Harbor.S01.1080p/Quiet.Harbor.S01E01.1080p.mkv", 900), ("Quiet.Harbor.S01.1080p/Quiet.Harbor.S01E03.1080p.mkv", 900), ("Quiet.Harbor.S01.1080p/Sample/s.mkv", 50)), 1);
        Check("episodes: S01E01-03 in order, the sample left out", eps.Count == 3 && eps[0].Episode == 1 && eps[0].Id == 2 && eps[2].Episode == 3, eps);
        var ru = Files.Episodes(F(("Тихая гавань/Тихая гавань - 1 серия.avi", 700), ("Тихая гавань/Тихая гавань - 2 серия.avi", 700), ("Тихая гавань/Тихая гавань - 10 серия.avi", 700)), 1);
        Check("episodes: «- 10 серия»", ru.Count == 3 && ru[2].Episode == 10, ru);
        var dirs = Files.Episodes(F(("Quiet Harbor/Season 2/03. The Storm.mkv", 900), ("Quiet Harbor/Season 2/01. Fog.mkv", 900), ("Quiet Harbor/Season 1/01. Pilot.mkv", 900)), 1);
        Check("episodes: the season from the folder, the number from the start", dirs.Count == 3 && dirs.Any(x => x.Season == 2 && x.Episode == 3) && dirs[0].Season == 1, dirs);
        var nx = Files.Episodes(F(("Quiet Harbor 1x05 1920x1080.mkv", 900)), 1);
        Check("episodes: 1x05 (and not 1920x1080)", nx.Count == 1 && nx[0].Season == 1 && nx[0].Episode == 5, nx);
        var plain = Files.Episodes(F(("Show/Part Two.mkv", 900), ("Show/Part One.mkv", 900), ("Show/Part Three.mkv", 900)), 3);
        Check("episodes: no numbers → name order, the season asked", plain.Count == 3 && plain.All(x => x.Season == 3), plain);
        Check("episodes: find 1/3", Files.Find(eps, 1, 3)?.Id == 3);
    }

    // ------------------------------------------------------------------ the planner, with stand-ins

    sealed class FakeSearch : ISearch
    {
        public List<Release> Results = new();
        public int Calls;
        public int DelayMs = 50;

        public async Task<List<Release>> Find(Want want, CancellationToken ct)
        {
            Interlocked.Increment(ref Calls);
            await Task.Delay(DelayMs, ct);
            return Results;
        }
    }

    sealed class FakeTorrent
    {
        public List<TFile> Files = new();
        public int MetaAfter = 1;
        public int Gets;
        public bool Dead;
        public int Peers = 5;
        public int Seeders = 3;
    }

    sealed class FakeTs : ITorrServer
    {
        public bool Available { get; set; } = true;
        public readonly Dictionary<string, FakeTorrent> T = new();
        public readonly Dictionary<string, double> Minutes = new();   // how long its video is; not named: not known
        public readonly HashSet<string> SlowHead = new();             // the first reading of it takes too long
        public readonly List<string> Added = new();
        public readonly List<(string hash, int id)> Probed = new();
        public int Active, MaxActive, Reading, MaxReading, ReadMs;
        readonly object gate = new();

        public Task<string> Add(string magnet, string title, string poster, CancellationToken ct)
        {
            string h = Facts.HashOf(magnet);
            lock (gate)
            {
                Added.Add(h);
                Active++;
                MaxActive = Math.Max(MaxActive, Active);
            }
            return Task.FromResult(h);
        }

        public Task<TsInfo> Get(string hash, CancellationToken ct)
        {
            lock (gate)
            {
                var t = T[hash];
                t.Gets++;
                bool ready = !t.Dead && t.Gets >= t.MetaAfter;
                if (ready || t.Dead && t.Gets > 3)
                    Active = Math.Max(0, Active - (t.Gets == t.MetaAfter || t.Dead && t.Gets == 4 ? 1 : 0));
                return Task.FromResult(ready ? new TsInfo { Files = t.Files, ActivePeers = t.Peers, Seeders = t.Seeders } : new TsInfo());
            }
        }

        public async Task<Media> Probe(string hash, int fileId, CancellationToken ct)
        {
            lock (gate)
            {
                Probed.Add((hash, fileId));
                MaxReading = Math.Max(MaxReading, ++Reading);
            }
            if (ReadMs > 0)
                await Task.Delay(ReadMs, ct);
            lock (gate)
            {
                Reading--;
                if (SlowHead.Remove(hash))
                    return null;
            }
            return (new Media { Codec = "h264", Width = 1920, Height = 800, Duration = Minutes.GetValueOrDefault(hash) * 60, Audio = new() { new Track { Lang = "rus", Title = "Дубляж", Channels = 6 }, new Track { Lang = "eng", Title = "Original", Channels = 6 } } });
        }
    }

    static async Task<View> Settle(Planner p, Job j, int ep = 0, Func<View, bool> until = null, int ms = 8000)
    {
        var sw = Stopwatch.StartNew();
        View v = null;
        while (sw.ElapsedMilliseconds < ms)
        {
            v = p.Snapshot(j, ep);
            if (until != null ? until(v) : v.state is "ready" or "empty" or "dead" or "error")
                return v;
            await Task.Delay(50);
        }
        return v;
    }

    /// <summary>A cartoon: TMDB has 38 stories of eleven minutes in the season, a release has 21 files.</summary>
    static async Task PairTests()
    {
        int[] eps = Enumerable.Repeat(11, 38).ToArray();
        foreach (int n in new[] { 7, 24, 37, 38 })
            eps[n - 1] = 22;
        var two = Pairs.Layout(eps, 22.2);
        Check("pairs: 38 stories in 21 files, file 4 is one long story, file 11 is 20 and 21", two?.Count == 21 && two[3] == (7, 7) && two[10] == (20, 21) && two[20] == (38, 38), two);
        Check("pairs: a file of eleven minutes, a season of long episodes: a file is one episode",
            Pairs.Layout(eps, 11) == null && Pairs.Layout(Enumerable.Repeat(24, 12).ToArray(), 48) == null && Pairs.Layout(new[] { 11, 11 }, 22) == null);
        Check("pairs: three to a file", Pairs.Layout(Enumerable.Repeat(7, 12).ToArray(), 21.5) is { Count: 4 } three && three[1] == (4, 6));
        var named = Files.Episodes(F(("S/Show.S03E20-E21.1080p.mkv", 300), ("S/Show.S03E22E23.mkv", 300), ("S/Show.S03E24-25.mkv", 300), ("S/Show.S03E26-1080p.mkv", 300), ("S/Show.S03E27-720p.mkv", 300)), 3);
        Check("pairs: names with two numbers", string.Join(" ", named.Select(x => x.Episode + "-" + x.To)) == "20-21 22-23 24-25 26-0 27-0", named);
        Check("pairs: lengths as they are asked", Requests.Want("1", "tv", "x", "", 0, 3, 20, 0, "11,11,22,11", "", "", "", "", "", out _).Eps.Length == 4
            && Requests.Want("1", "tv", "x", "", 0, 3, 20, 0, "45,45,45,45", "", "", "", "", "", out _).Eps.Length == 0 && Requests.Want("1", "tv", "x", "", 0, 3, 20, 0, "11,x", "", "", "", "", "", out _).Eps.Length == 0);

        Want Of(int ep, bool known = true) => new() { Title = "Звёздная принцесса", OriginalTitle = "Star Princess", Year = 2015, Serial = true, Season = 3, Episode = ep, Eps = known ? eps : Array.Empty<int>() };
        List<TFile> Season(int n) => F(Enumerable.Range(1, n).Select(i => ($"SP/Star.Princess.S03E{i:00}.1080p.mkv", 400L)).ToArray());
        const string name = "Звёздная принцесса / Star Princess / Сезон: 3 / Серии: 1-{0} (2017) WEB-DL 1080p | AVC | D";
        async Task<(View v, FakeTs ts, Planner p, Job j)> Run(string of, int files, double min, int ep, bool known = true)
        {
            var ts = new FakeTs();
            ts.T[H1] = new FakeTorrent { Files = Season(files) };
            ts.Minutes[H1] = min;
            var p = new Planner(new FakeSearch { Results = new() { R(string.Format(name, of), 80, 50, H1) } }, ts, Fast);
            var j = p.Prepare("tv:61923:3", Of(ep, known), "", false);
            return (await Settle(p, j, ep), ts, p, j);
        }

        var (a, ta, _, _) = await Run("21 из 21", 21, 22.2, 34);
        Check("pairs: «21 из 21», episode 34: file 18, its number is kept, no file was measured for it", a.state == "ready" && a.pick.file is { id: 18, e: 33, to: 34, n: 18 }
            && a.pick.episodes.Count == 21 && a.pick.episodes[3].SequenceEqual(new[] { 3, 7, 4, 7, 4 }) && a.pick.episodes[10].SequenceEqual(new[] { 3, 20, 11, 21, 11 }), a);
        var (b, _, _, _) = await Run("38 из 38", 38, 11.1, 34);
        Check("pairs: «38 из 38»: file 34 as ever", b.state == "ready" && b.pick.file is { id: 34, e: 34, to: null, n: null } && b.pick.episodes[0].Length == 3, b);
        var (c, tc, _, _) = await Run("13 из ??", 13, 22.2, 21);
        Check("pairs: a part of the season: the length of a file tells (file 11 is 20 and 21)", c.state == "ready" && c.pick.file is { id: 11, e: 20, to: 21, n: 11 } && tc.Probed.Count == 1, new { c, tc.Probed.Count });
        var (d, _, _, _) = await Run("13 из ??", 13, 11.1, 12);
        Check("pairs: … and here a file is one episode", d.state == "ready" && d.pick.file is { id: 12, e: 12, to: null }, d);
        var (e, _, pe, je) = await Run("21 из 21", 21, 22.2, 5, false);
        pe.Prepare("tv:61923:3", Of(20), "", false);
        var e2 = pe.Snapshot(je, 20);
        Check("pairs: the lengths came with the second request: the release found by then is numbered too", e.pick.file is { id: 5, e: 5 } && e2.pick?.file is { id: 11, e: 20, to: 21 }, e2);
        var (g, _, _, _) = await Run("21 из 21", 21, 22.2, 40);
        Check("pairs: no such episode", g.state is "dead" or "empty", g.state);
    }

    /// <summary>What does not last as long as the title is not it.</summary>
    static async Task LengthTests(FakeSearch search)
    {
        var lengths = new (double min, int runtime, bool serial, bool ok)[]
        {
            (118, 118, false, true), (112, 118, false, true), (228, 179, false, true), (2.5, 118, false, false), (60, 118, false, false), (200, 118, false, false),
            (0, 118, false, true), (118, 0, false, true), (4, 6, false, true), (1, 6, false, false), (44, 60, true, true), (48, 24, true, true), (2, 50, true, false), (300, 50, true, false),
        };
        Check("length: cuts pass; a trailer, a half and another film do not; not known says nothing",
            lengths.All(x => Planner.AsLong(x.min * 60, x.runtime, x.serial) == x.ok), lengths.Where(x => Planner.AsLong(x.min * 60, x.runtime, x.serial) != x.ok).Select(x => x.ToString()));

        async Task<(View v, FakeTs ts)> Run(params (string h, double min)[] files)
        {
            var ts = new FakeTs();
            foreach (var (h, min) in files)
            {
                ts.T[h] = new FakeTorrent { Files = F(("NL/Northern.Light.2024.mkv", 8000)) };
                ts.Minutes[h] = min;
            }
            var p = new Planner(search, ts, Fast);
            var j = p.Prepare("movie:len", Film, "", true);
            return (await Settle(p, j, 0, x => x.ladder_done && x.state is "ready" or "dead"), ts);
        }

        var (a, _) = await Run((H1, 2), (H2, 119), (H3, 118));
        Check("length: the best release turns out to be a trailer: another one is chosen, the menu is without it",
            a.state == "ready" && a.pick.hash != H1 && a.ladder.Count == 2 && a.ladder.All(x => x.hash != H1 && x.video.sec > 7000), a);
        var (b, _) = await Run((H1, 200), (H2, 201), (H3, 118));
        Check("length: two releases of one length: TMDB is wrong, both stay", b.state == "ready" && b.ladder.Any(x => x.hash == H1) && b.ladder.Any(x => x.hash == H2), b);
        var (c, _) = await Run((H1, 2), (H2, 3), (H3, 5));
        Check("length: nothing is the title: said so", c.state == "dead" && c.pick == null && c.ladder.Count == 0, c);

        // a small picture plays; the 1080p release that may take its place is slow: its length is asked for once more
        var weak = new FakeSearch
        {
            Results = new()
            {
                R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | D", 80, 2, H1),
                R("Северный свет / Northern Light (2024) BDRip 720p | AVC | D", 30, 500, H3),
            }
        };
        var ts = new FakeTs();
        foreach (string h in new[] { H1, H3 })
        {
            ts.T[h] = new FakeTorrent { Files = F(("NL/Northern.Light.2024.mkv", 8000)) };
            ts.Minutes[h] = 118;
            ts.SlowHead.Add(h);
        }
        var p = new Planner(weak, ts, Fast);
        var v = await Settle(p, p.Prepare("movie:slow", Film, "", true), 0, x => x.ladder_done);
        Check("length: 720p plays, the slow 1080p release is measured at the second try",
            v.pick?.hash == H3 && v.ladder.Any(x => x.hash == H1 && x.video?.sec > 7000) && ts.Probed.Count(x => x.hash == H1) == 2 && ts.Probed.Count(x => x.hash == H3) == 1, new { v.pick, v.ladder, ts.Probed.Count });
    }

    static Options Fast => new() { SearchTimeout = 2, MetaTimeout = 2, PeerWait = 1, Probes = 2 };

    static async Task PlannerTests()
    {
        // a film: the best first stream is checked and chosen
        var search = new FakeSearch
        {
            Results = new()
            {
                R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | D", 80, 300, H1),
                R("Северный свет / Northern Light (2024) UHD BDRemux 2160p | HDR10 | HEVC | D", 600, 500, H2),
                R("Северный свет / Northern Light (2024) BDRip 720p | AVC | P", 30, 1000, H3),
            }
        };
        var ts = new FakeTs();
        ts.T[H1] = new FakeTorrent { Files = F(("NL/Northern.Light.2024.1080p.mkv", 8000), ("NL/Sample/s.mkv", 40)), MetaAfter = 2 };
        ts.T[H2] = new FakeTorrent { Files = F(("NL.2160p/Northern.Light.2024.2160p.mkv", 60000)) };
        ts.T[H3] = new FakeTorrent { Files = F(("NL.720p/Northern.Light.2024.720p.mkv", 3000)) };
        var p = new Planner(search, ts, Fast);
        string key = Planner.KeyOf("movie", "4242", Film);
        var j = p.Prepare(key, Film, "", false);
        var v = await Settle(p, j);
        Check("planner: a film is ready with 1080p, its big file, nothing else checked yet",
            v.state == "ready" && v.pick?.hash == H1 && v.pick.file?.id == 1 && v.pick.label == "1080p" && v.pick.note == "Дубляж · 8,0 ГБ" && ts.Added.Count == 1, v);
        Check("planner: the opening only searches once", p.Prepare(key, Film, "", false) == j && search.Calls == 1, search.Calls);

        // «Смотреть»: the other qualities are checked and read by ffprobe
        p.Prepare(key, Film, "", true);
        v = await Settle(p, j, 0, x => x.ladder_done);
        Check("planner: «Смотреть» checks the other tiers: the menu has 2160p HDR, 1080p, 720p",
            v.ladder_done && string.Join(",", v.ladder.Select(x => x.label)) == "2160p HDR,1080p,720p" && v.ladder.Count(x => x.pick) == 1, v.ladder?.Select(x => new { x.label, x.state, x.pick }));
        Check("planner: ffprobe gave the picture and the sound", v.pick.video?.w == 1920 && v.pick.audio?.Count == 2 && v.pick.audio[0].title == "Дубляж", v.pick);

        // the player could not open it: the next stream takes its place
        p.Fail(key, H1);
        v = await Settle(p, j, 0, x => x.pick != null && x.pick.hash != H1);
        Check("planner: a stream the player could not open is replaced", v.pick != null && v.pick.hash != H1 && v.ladder.All(x => x.hash != H1), v.pick);

        await LengthTests(search);

        // the player's sound menu: releases with voices the checked ones don't have
        string[] H = Enumerable.Range(0, 8).Select(i => new string("6789abcd"[i], 40)).ToArray();
        var sv = new FakeSearch
        {
            Results = new()
            {
                R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | D", 80, 300, H[0], voices: new() { "Дубляж" }),
                R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | D | лучше", 90, 200, H[1], voices: new() { "Дубляж" }),
                R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | P", 85, 90, H[2], voices: new() { "LostFilm" }),
                R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | P", 84, 80, H[3], voices: new() { "LostFilm" }),
                R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | P2", 83, 40, H[4], voices: new() { "Кубик в Кубе" }),
                R("Северный свет / Northern Light (2024) BDRip 720p | AVC | P", 30, 70, H[5], voices: new() { "Кубик в Кубе", "HDRezka" }),
                R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | P", 82, 0, H[6], voices: new() { "Никто не раздаёт" }),
            }
        };
        var tsv = new FakeTs();
        foreach (string h in H)
            tsv.T[h] = new FakeTorrent { Files = F(("x/Northern.Light.2024.mkv", 8000)), Dead = h == H[2] };
        var pv = new Planner(sv, tsv, Fast);
        var jv = pv.Prepare("movie:v", Film, "", true);
        v = await Settle(pv, jv, 0, x => x.ladder_done);
        int before = tsv.Added.Count;
        Check("voices: not looked for until the sound menu asks", v.voices == null && !v.voices_done && !tsv.Added.Contains(H[4]), tsv.Added);
        string shown = string.Join(",", v.ladder.Select(x => x.hash)), first = v.pick.hash;
        pv.Prepare("movie:v", Film, "", false, true);
        v = await Settle(pv, jv, 0, x => x.voices_done);
        Check("voices: LostFilm (its dead release gave way to the next), «Кубик в Кубе»; nobody seeds the last one",
            v.voices_done && string.Join(",", v.voices.Select(x => x.hash).Concat(v.ladder.Select(x => x.hash)).Distinct().OrderBy(x => x)) == string.Join(",", new[] { H[0], H[3], H[4], H[5] }.OrderBy(x => x)),
            new { v.voices, v.ladder, tsv.Added });
        Check("voices: with their tracks", v.voices.All(x => x.audio?.Count == 2 && x.file != null), v.voices);
        Check("voices: the quality menu and the pick stay as they were", string.Join(",", v.ladder.Select(x => x.hash)) == shown && v.pick.hash == first && tsv.Added.Count > before, v.ladder);

        // a tier whose own release is slow, and a lively one there checked only for its voice: the tier stays in the menu
        var se = new FakeSearch
        {
            Results = new()
            {
                R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | D", 80, 300, H[0], voices: new() { "Дубляж" }),
                R("Северный свет / Northern Light (2024) WEB-DL 720p | AVC | D", 40, 200, H[1], voices: new() { "Дубляж" }),
                R("Северный свет / Northern Light (2024) BDRip 720p | AVC | P", 30, 70, H[2], voices: new() { "Кубик в Кубе" }),
            }
        };
        var tse = new FakeTs();
        for (int i = 0; i < 3; i++)
            tse.T[H[i]] = new FakeTorrent { Files = F(("x/Northern.Light.2024.mkv", 8000)), Peers = i == 1 ? 0 : 5, Seeders = i == 1 ? 0 : 3 };
        var pe = new Planner(se, tse, Fast);
        var je = pe.Prepare("movie:e", Film, "", true);
        await Settle(pe, je, 0, x => x.ladder_done);
        pe.Prepare("movie:e", Film, "", false, true);
        v = await Settle(pe, je, 0, x => x.voices_done);
        Check("voices: a slow quality is not pushed out of the menu by another voice of it",
            je.Streams.Any(s => s.Hash == H[1] && s.State == "slow") && je.Streams.Any(s => s.Hash == H[2] && s.Extra && s.State == "ok") && v.ladder.Any(x => x.tier == "720" && x.hash == H[1]), new { v.ladder, v.voices });

        // a dead torrent: the next one is tried
        var s2 = new FakeSearch { Results = new() { R("Северный свет (2024) WEB-DL 1080p | D", 80, 300, H4), R("Северный свет (2024) WEB-DL 1080p | P", 80, 200, H5) } };
        var ts2 = new FakeTs();
        ts2.T[H4] = new FakeTorrent { Dead = true };
        ts2.T[H5] = new FakeTorrent { Files = F(("x/Northern.Light.2024.mkv", 7000)) };
        var p2 = new Planner(s2, ts2, Fast);
        var j2 = p2.Prepare("movie:1", Film, "", false);
        v = await Settle(p2, j2);
        Check("planner: a torrent with no file list → the next one", v.state == "ready" && v.pick?.hash == H5, v);

        // nothing found / nothing fits
        var p3 = new Planner(new FakeSearch(), new FakeTs(), Fast);
        v = await Settle(p3, p3.Prepare("movie:2", Film, "", false));
        Check("planner: nothing found → empty, «Раздач не нашлось»", v.state == "empty" && v.step == "Раздач не нашлось", v);
        var p4 = new Planner(new FakeSearch { Results = new() { R("Северный свет (2024) CAMRip", 15, 900, H1) } }, new FakeTs(), Fast);
        v = await Settle(p4, p4.Prepare("movie:3", Film, "", false));
        Check("planner: only a cam copy → empty, «Подходящих раздач нет»", v.state == "empty" && v.step == "Подходящих раздач нет" && v.found == 1, v);

        // a series: the season pack; an episode it does not hold is looked for in another release
        var s5 = new FakeSearch
        {
            Results = new()
            {
                R("Тихая гавань / Quiet Harbor (2023) WEB-DL 1080p | Сезон 1 | Серии 1-5 из 8 | D", 100, 400, H1),
                R("Тихая гавань / Quiet Harbor (2023) WEB-DL 720p | Сезон 1 | Серии 1-8 из 8 | P", 60, 90, H2),
            }
        };
        var ts5 = new FakeTs();
        ts5.T[H1] = new FakeTorrent { Files = F(Enumerable.Range(1, 5).Select(i => ($"QH.S01/Quiet.Harbor.S01E{i:00}.1080p.mkv", 1200L)).ToArray()) };
        ts5.T[H2] = new FakeTorrent { Files = F(Enumerable.Range(1, 8).Select(i => ($"QH.S01.720p/Quiet.Harbor.S01E{i:00}.720p.mkv", 700L)).ToArray()) };
        var p5 = new Planner(s5, ts5, Fast);
        string skey = Planner.KeyOf("tv", "77", Show);
        var j5 = p5.Prepare(skey, Show, "", false);
        v = await Settle(p5, j5, 1);
        Check("planner: series episode 1 from the 1080p pack, with its episode list",
            v.state == "ready" && v.pick?.hash == H1 && v.pick.file?.e == 1 && v.pick.episodes?.Count == 5 && skey == "tv:77:1", v.pick);
        var w7 = new Want { Title = Show.Title, OriginalTitle = Show.OriginalTitle, Year = Show.Year, Serial = true, Season = 1, Episode = 7, Runtime = 50 };
        p5.Prepare(skey, w7, "", false);
        v = await Settle(p5, j5, 7, x => x.pick != null);
        Check("planner: episode 7 is not in it → the full 720p season is checked and plays it", v.pick?.hash == H2 && v.pick.file?.e == 7, v);
        v = p5.Snapshot(j5, 3);
        Check("planner: episode 3 still comes from the 1080p pack", v.pick?.hash == H1 && v.pick.file?.e == 3, v.pick);

        // two cards at once with one check at a time
        var s6 = new FakeSearch { Results = new() { R("Северный свет (2024) WEB-DL 1080p | D", 80, 300, H1) } };
        var s6b = new FakeSearch { Results = new() { R("Тихая гавань (2023) WEB-DL 1080p | Сезон 1 | Серии 1-8 из 8", 80, 300, H2) } };
        var ts6 = new FakeTs();
        ts6.T[H1] = new FakeTorrent { Files = F(("a/Northern.Light.mkv", 8000)), MetaAfter = 3 };
        ts6.T[H2] = new FakeTorrent { Files = F(Enumerable.Range(1, 8).Select(i => ($"b/Quiet.Harbor.S01E{i:00}.mkv", 900L)).ToArray()), MetaAfter = 3 };
        var o6 = Fast;
        o6.Probes = 1;
        var p6 = new Planner(new MultiSearch(s6, s6b), ts6, o6);
        var ja = p6.Prepare("movie:5", Film, "", false);
        var jb = p6.Prepare("tv:6:1", Show, "", false);
        var va = await Settle(p6, ja);
        var vb = await Settle(p6, jb, 1);
        Check("planner: one torrent checked at a time across cards", va.state == "ready" && vb.state == "ready" && ts6.MaxActive == 1, new { va.state, b = vb.state, ts6.MaxActive });

        // every quality of two cards: the tracks are read from two torrents at a time, whoever asks
        List<Release> All(string a, string b, string c) => new()
        {
            R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | D", 80, 300, a),
            R("Северный свет / Northern Light (2024) UHD BDRemux 2160p | HDR10 | HEVC | D", 600, 500, b),
            R("Северный свет / Northern Light (2024) BDRip 720p | AVC | P", 30, 1000, c),
        };
        var ts10 = new FakeTs { ReadMs = 150 };
        foreach (string h in new[] { H1, H2, H3, H4 })
            ts10.T[h] = new FakeTorrent { Files = F(("NL/Northern.Light.2024.mkv", 8000)) };
        var p10 = new Planner(new FakeSearch { Results = All(H1, H2, H3) }, ts10, new Options { SearchTimeout = 2, MetaTimeout = 2, PeerWait = 1 });
        var j10 = p10.Prepare("movie:10", Film, "", true);
        var j11 = p10.Prepare("movie:11", Film, "", true);
        v = await Settle(p10, j10, 0, x => x.ladder_done);
        var v11 = await Settle(p10, j11, 0, x => x.ladder_done);
        Check("planner: the tracks of two files at a time, for all cards", ts10.MaxReading == 2 && ts10.Probed.Count >= 6 && v.ladder.Count == 3 && v11.ladder.Count == 3, new { ts10.MaxReading, ts10.Probed.Count, v.ladder });

        // the sound menu was asked for at once and its releases answered before the first one: the qualities are all there
        var s12 = new FakeSearch
        {
            Results = new()
            {
                R("Северный свет / Northern Light (2024) WEB-DL 1080p | AVC | Дубляж", 80, 900, H1),
                R("Северный свет / Northern Light (2024) UHD BDRemux 2160p | HDR10 | HEVC | TVShows", 600, 200, H2),
                R("Северный свет / Northern Light (2024) BDRip 720p | AVC | LostFilm", 30, 200, H3),
            }
        };
        var ts12 = new FakeTs();
        ts12.T[H1] = new FakeTorrent { Files = F(("NL/Northern.Light.2024.1080p.mkv", 8000)), MetaAfter = 3 };
        ts12.T[H2] = new FakeTorrent { Files = F(("NL.2160p/Northern.Light.2024.2160p.mkv", 60000)) };
        ts12.T[H3] = new FakeTorrent { Files = F(("NL.720p/Northern.Light.2024.720p.mkv", 3000)) };
        var p12 = new Planner(s12, ts12, Fast);
        var j12 = p12.Prepare("movie:12", Film, "", true, true);
        v = await Settle(p12, j12, 0, x => x.ladder_done && x.voices_done);
        Check("planner: a release checked for its voice does not take its quality out of the menu", v.ladder.Select(x => x.tier).OrderBy(x => x).SequenceEqual(new[] { "1080", "2160hdr", "720" }), v.ladder.Select(x => x.tier));

        // a card that waits for its turn is not a silent release: its other releases do not join the queue
        var ts13 = new FakeTs();
        ts13.T[H4] = new FakeTorrent { Dead = true };
        foreach (string h in new[] { H1, H2, H3 })
            ts13.T[h] = new FakeTorrent { Files = F(("NL/Northern.Light.2024.mkv", 8000)) };
        var o13 = Fast;
        o13.Probes = 1;
        o13.NextAfter = 0.2;
        var p13 = new Planner(new MultiSearch(new FakeSearch { Results = All(H1, H2, H3) }, new FakeSearch { Results = new() { R("Тихая гавань (2023) WEB-DL 1080p | Сезон 1 | Серии 1-8 из 8", 80, 300, H4) } }), ts13, o13);
        p13.Prepare("tv:13:1", Show, "", false);
        await Task.Delay(300);
        var j13 = p13.Prepare("movie:13", Film, "", false);
        await Task.Delay(1000);
        int queued = p13.Snapshot(j13, 0).checking;
        v = await Settle(p13, j13);
        Check("planner: waiting for a turn is not silence", queued == 1 && v.state == "ready" && ts13.Added.Count == 2, new { queued, v.state, ts13.Added });

        // the person chose 2160p HDR last time: once it streams it is the one to play
        var s8 = new FakeSearch
        {
            Results = new()
            {
                R("Северный свет (2024) WEB-DL 1080p | D", 80, 300, H1),
                R("Северный свет (2024) UHD BDRemux 2160p | HDR10 | D", 600, 200, H2),
            }
        };
        var ts8 = new FakeTs();
        ts8.T[H1] = new FakeTorrent { Files = F(("a/Northern.Light.1080p.mkv", 8000)) };
        ts8.T[H2] = new FakeTorrent { Files = F(("b/Northern.Light.2160p.mkv", 60000)) };
        var p8 = new Planner(s8, ts8, Fast);
        var w8 = new Want { Title = Film.Title, OriginalTitle = Film.OriginalTitle, Year = 2024, Runtime = 118, Tier = "2160hdr" };
        var j8 = p8.Prepare("movie:8", w8, "", false);
        v = await Settle(p8, j8);
        Check("planner: the tier chosen last time starts first", v.pick?.hash == H2 && v.pick.tier == "2160hdr", v.pick);
        v = p8.Snapshot(j8, 0, "1080");
        Check("planner: a tier asked for that is not checked yet → the chosen stream", v.pick?.hash == H2, v.pick);

        // no TorrServer here: the best release by its words, unchecked; the player's list finds the file
        var s9 = new FakeSearch { Results = new() { R("Тихая гавань (2023) WEB-DL 1080p | Сезон 1 | Серии 1-8 из 8 | D", 80, 300, H1), R("Тихая гавань (2023) WEB-DL 2160p | HDR10 | Сезон 1 | Серии 1-8 из 8", 400, 60, H2) } };
        var p9 = new Planner(s9, new FakeTs { Available = false }, Fast);
        var j9 = p9.Prepare("tv:9:1", Show, "", true);
        v = await Settle(p9, j9, 4, x => x.ladder_done);
        Check("planner: no TorrServer → unchecked 1080p for episode 4, no file id, both tiers in the menu",
            v.state == "ready" && v.pick?.hash == H1 && v.pick.state == "unchecked" && v.pick.file == null && v.ladder.Count == 2, v);

        // an old answer is not kept forever
        DateTime clock = DateTime.UtcNow;
        var s7 = new FakeSearch { Results = new() { R("Северный свет (2024) WEB-DL 1080p | D", 80, 300, H1) } };
        var ts7 = new FakeTs();
        ts7.T[H1] = new FakeTorrent { Files = F(("a/Northern.Light.mkv", 8000)) };
        var p7 = new Planner(s7, ts7, Fast, () => clock);
        var j7 = p7.Prepare("movie:7", Film, "", false);
        await Settle(p7, j7);
        clock = clock.AddHours(4);
        var j7b = p7.Prepare("movie:7", Film, "", false);
        await Settle(p7, j7b);
        Check("planner: after 3 hours the search runs again", j7b != j7 && s7.Calls == 2, s7.Calls);
    }

    /// <summary>A film's results for a film, a series' for a series.</summary>
    sealed class MultiSearch : ISearch
    {
        readonly ISearch film, show;
        public MultiSearch(ISearch film, ISearch show) { this.film = film; this.show = show; }
        public Task<List<Release>> Find(Want want, CancellationToken ct) => want.Serial ? show.Find(want, ct) : film.Find(want, ct);
    }
}
