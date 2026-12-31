using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

namespace AutoSearch.Engine;

/// <summary>What a person asked to watch.</summary>
public sealed class Want
{
    public string Title { get; set; } = "";
    public string OriginalTitle { get; set; } = "";
    public int Year { get; set; }
    public bool Serial { get; set; }
    /// <summary>Series: the season (1 when not said).</summary>
    public int Season { get; set; }
    /// <summary>Series: the episode (0: any).</summary>
    public int Episode { get; set; }
    /// <summary>Minutes: a film's length or one episode's; 0 when not known.</summary>
    public int Runtime { get; set; }
    /// <summary>Series of short episodes: the season's lengths by TMDB, minutes (Pairs); empty: a file is one episode.</summary>
    public int[] Eps { get; set; } = Array.Empty<int>();
    /// <summary>rus: a Russian voice-over first; orig: the original first; any: no preference.</summary>
    public string Voice { get; set; } = "rus";
    /// <summary>The tier the person chose last time for this title (2160hdr…): it starts first when it streams.</summary>
    public string Tier { get; set; } = "";
    /// <summary>Who the person listens to in this title («Сыендук», «Дубляж»): chosen in the player or with the release
    /// picked by hand. "": nobody yet.</summary>
    public string Studio { get; set; } = "";
    /// <summary>TMDB's original language: «ja» searches as anime.</summary>
    public string OriginalLanguage { get; set; } = "";
}

/// <summary>A search result that passed the filters, with its two scores.</summary>
public sealed class Candidate
{
    public Release R { get; init; }
    public Facts F { get; init; }
    /// <summary>2160hdr | 2160 | 1080 | 720 | sd</summary>
    public string Tier { get; init; } = "";
    /// <summary>For the first stream: a medium quality that many people seed.</summary>
    public double Score { get; set; }
    /// <summary>Inside its tier, for the quality menu: the best picture that still streams.</summary>
    public double TierScore { get; set; }
    public string Why { get; set; } = "";
    /// <summary>The release's voices, the ones most people take first: studios and «Дубляж».</summary>
    public List<string> Voices { get; set; } = new();

    /// <summary>This voice is in the release.</summary>
    public bool Speaks(string studio) => !string.IsNullOrEmpty(studio) && Voices.Any(v => Studio.Same(v, studio));
}

/// <summary>Filters the search results, scores them and builds the quality ladder.</summary>
public static class Ranker
{
    public static readonly string[] Tiers = { "2160hdr", "2160", "1080", "720", "sd" };

    public static string TierOf(Facts f) =>
        f.Height >= 2000 ? (f.AnyHdr ? "2160hdr" : "2160")
        : f.Height >= 1000 ? "1080"
        : f.Height >= 650 ? "720"
        : "sd";

    public static string Label(string tier, Facts f) => tier switch
    {
        "2160hdr" => f.DvOnly ? "2160p Dolby Vision" : "2160p HDR",
        "2160" => "2160p",
        "1080" => "1080p",
        "720" => "720p",
        _ => (f != null && f.Height > 0 ? f.Height : 480).ToString(CultureInfo.InvariantCulture) + "p"
    };

    /// <summary>Why a result cannot be the stream ("" when it can).</summary>
    public static string Reject(Release r, Facts f, Want w)
    {
        if (string.IsNullOrEmpty(r.Hash))
            return "no hash";
        if (f.Source == Source.Cam)
            return "cam";
        if (f.Source == Source.Disc)
            return "disc image";
        if (f.ThreeD)
            return "3D";
        if (f.Junk)
            return "not a video";
        if (r.Size > 0 && r.Size < 100L * 1024 * 1024)
            return "too small";
        if (r.Size > 160L * 1024 * 1024 * 1024)
            return "too big";
        if (NameMatch(f, w) == 0)
            return "another title";
        if (!w.Serial)
        {
            if (w.Year > 0 && f.Year > 0 && Math.Abs(w.Year - f.Year) > 1)
                return "another year";
            if (f.Seasons.Count > 0 || f.EpOf > 0)
                return "a series";
        }
        else
        {
            int season = w.Season > 0 ? w.Season : 1;
            if (f.Seasons.Count > 0 && !f.Seasons.Contains(season))
                return "another season";
            if (w.Episode > 0 && f.EpTo > 0 && !Pairs.Covers(f, w))
                return "no such episode";
        }
        return "";
    }

    /// <summary>2: one of the names is the title; 1: unknown or a longer name of it; 0: another title.</summary>
    public static int NameMatch(Facts f, Want w)
    {
        var wanted = new[] { Facts.Norm(w.Title), Facts.Norm(w.OriginalTitle) }.Where(s => s.Length > 0).Distinct().ToArray();
        var have = f.Names.Select(Facts.Norm).Where(s => s.Length > 0).ToArray();
        if (wanted.Length == 0 || have.Length == 0)
            return 1;
        if (have.Any(h => wanted.Contains(h)))
            return 2;
        // «Мстители: Финал» for «Мстители финал», «The Office (US)» for «The Office»: one name starts the other
        if (have.Any(h => wanted.Any(x => x.Length >= 3 && (h.StartsWith(x + " ", StringComparison.Ordinal) || x.StartsWith(h + " ", StringComparison.Ordinal)))))
            return 1;
        return 0;
    }

    /// <summary>Mbit/s of the video, or 0 when the length is not known well enough.</summary>
    public static double Mbps(Release r, Facts f, Want w)
    {
        if (r.Size <= 0)
            return 0;
        double minutes = Pairs.Minutes(f, w) is > 0 and var file ? file : w.Runtime > 0 ? w.Runtime : (w.Serial ? 45 : 110);
        double count = 1;
        if (w.Serial)
        {
            if (f.EpTo > 0)
                count = f.EpTo - f.EpFrom + 1;
            else if (f.EpOf > 0)
                count = f.EpOf;
            else
                count = 10;
            // «1-4 сезон: 1-77 серии из 77»: the number is of all the seasons together
            if (f.EpTo == 0 && f.EpOf == 0 || count < 5 * f.Seasons.Count)
                count *= Math.Max(1, f.Seasons.Count);
        }
        return r.Size * 8.0 / (minutes * 60.0 * count) / 1e6;
    }

    static (double lo, double hi) Ideal(int h) =>
        h >= 2000 ? (10, 50) : h >= 1300 ? (6, 25) : h >= 1000 ? (3, 16) : h >= 650 ? (1.5, 7) : (0.7, 3);

    static double Seeds(int s, double per, double cap) => s <= 0 ? -80 : Math.Min(cap, per * Math.Log2(1 + s));

    // the voice most people take for this title is worth more than its kind: «Рик и Морти» is one man's voice-over
    const double Popular = 30;

    /// <summary>The part of the title's seeders each voice has, all its seasons together.</summary>
    static Dictionary<string, double> Shares(IEnumerable<Candidate> all)
    {
        var sum = new Dictionary<string, double>();
        double total = 0;
        foreach (var c in all)
        {
            double n = Math.Max(0, c.R.Seeders);
            total += n;
            foreach (string v in c.Voices)
                sum[Studio.Key(v)] = sum.GetValueOrDefault(Studio.Key(v)) + n;
        }
        if (total > 0)
            foreach (string k in sum.Keys.ToList())
                sum[k] /= total;
        return sum;
    }

    static double VoiceScore(Facts f, Want w)
    {
        switch (w.Voice)
        {
            case "orig":
                return f.OriginalOnly ? 10 : 0;
            case "any":
                return 0;
            default:
                if (f.Dub) return 22;
                if (f.Mvo) return 14;
                if (f.Dvo) return 7;
                if (f.Avo) return 3;
                if (f.OriginalOnly) return -35;
                if (f.Ukr) return -25;
                return 0;
        }
    }

    static double RateScore(double mbps, int h, bool roomy, bool unsure)
    {
        if (mbps <= 0)
            return 0;
        var (lo, hi) = Ideal(h <= 0 ? 1080 : h);
        if (roomy)
            hi *= 1.6;
        double s;
        if (mbps < lo)
            s = -Math.Min(30, (1 - mbps / lo) * 45);
        else if (mbps > hi)
            s = -Math.Min(35, (mbps / hi - 1) * 30);
        else
            s = roomy ? 6 : 8;
        return unsure && s < 0 ? s / 2 : s;
    }

    public static Candidate Score(Release r, Facts f, Want w)
    {
        string tier = TierOf(f);
        int name = NameMatch(f, w);
        double mbps = Mbps(r, f, w);
        bool unsure = w.Serial && f.EpTo == 0 && f.EpOf == 0;
        var why = new List<string>();

        // the first stream: 1080p, then 720p; 4K only when nothing else (heavy to start), HDR after SDR
        double q = f.Height >= 2000 ? (f.DvOnly ? 10 : f.AnyHdr ? 45 : 60)
            : f.Height >= 1300 ? 70
            : f.Height >= 1000 ? 100
            : f.Height >= 650 ? 80
            : f.Height >= 400 ? 40
            : 35;
        double s1 = q;
        double seeds = Seeds(r.Seeders, 14, 60);
        double peers = Math.Min(6, 2 * Math.Log2(1 + Math.Max(0, r.Peers)));
        double src = f.Source switch
        {
            Source.WebDL => 10, Source.BDRip => 8, Source.WebRip => 4, Source.HDTV => -4,
            Source.DVDRip => -12, Source.Remux => -12, _ => 0
        };
        double codec = f.Codec switch { Codec.Avc => 6, Codec.Hevc => 2, Codec.Av1 => -10, Codec.Xvid => -15, Codec.Mpeg2 => -15, _ => 0 };
        double rate = RateScore(mbps, f.Height, false, unsure);
        double voice = VoiceScore(f, w);
        double nm = name == 2 ? 6 : -8;
        double extra = 0;
        if (!w.Serial && f.Collection)
            extra -= 45;
        // the person switched to this tier last time: it is what they want to start with (above any other score;
        // when it does not stream the next release is tried as usual)
        if (!string.IsNullOrEmpty(w.Tier) && w.Tier == tier)
            s1 += 150;
        if (w.Serial)
        {
            if (f.Seasons.Count == 0)
                extra -= 10;
            else if (f.CompleteSeason)
                extra += 8;
            else if (f.EpOf > 0)
                extra -= 8; // the next episodes would have to come from another release
            if (f.EpTo > 0 && f.EpFrom == f.EpTo)
                extra -= 4;
        }
        s1 += seeds + peers + src + codec + rate + voice + nm + extra;
        why.Add($"q{q:0} sd{seeds:0} src{src:0} c{codec:0} r{rate:0}({mbps:0.0}) v{voice:0} n{nm:0} x{extra:0}");

        // inside the tier: the best picture that still streams
        double t = Seeds(r.Seeders, 16, 70);
        t += f.Source switch
        {
            Source.Remux => f.Height >= 1000 ? 10 : 0, Source.BDRip => 8, Source.WebDL => 8, Source.WebRip => 2,
            Source.HDTV => -6, Source.DVDRip => -10, _ => 0
        };
        t += f.Height >= 2000 ? (f.Codec == Codec.Hevc ? 3 : 0) : (f.Codec == Codec.Avc ? 3 : 0);
        t += RateScore(mbps, f.Height, true, unsure);
        t += voice + nm + extra;
        if (f.DvOnly)
            t -= 40;

        var voices = f.Studios.ToList();
        if (f.Dub)
            voices.Insert(0, Studio.Dubbing);
        return new Candidate { R = r, F = f, Voices = voices, Tier = tier, Score = Math.Round(s1, 2), TierScore = Math.Round(t, 2), Why = string.Join(" ", why) };
    }

    /// <summary>The results that can be streamed, best first stream first.</summary>
    public static List<Candidate> Rank(IEnumerable<Release> results, Want w, Action<Release, string> rejected = null)
    {
        var seen = new HashSet<string>();
        var list = new List<Candidate>();
        var others = new List<Candidate>();   // of other seasons: they only say who is listened to
        foreach (var r in results ?? Enumerable.Empty<Release>())
        {
            var f = Facts.Parse(r);
            string why = Reject(r, f, w);
            if (why.Length == 0 && !seen.Add(r.Hash))
                why = "duplicate";
            if (why.Length > 0)
            {
                if (why is "another season" or "no such episode")
                    others.Add(Score(r, f, w));
                rejected?.Invoke(r, why);
                continue;
            }
            list.Add(Score(r, f, w));
        }
        if (w.Voice == "rus")
        {
            var share = Shares(list.Concat(others));
            foreach (var c in list.Where(c => c.Voices.Count > 0))
            {
                c.Voices = c.Voices.OrderByDescending(v => share[Studio.Key(v)]).ToList();
                double more = Math.Round(Popular * share[Studio.Key(c.Voices[0])], 2);
                c.Score += more;
                c.TierScore += more;
                c.Why += $" p{more:0}";
            }
        }
        return list.OrderByDescending(c => c.Score).ThenByDescending(c => c.R.Seeders).ToList();
    }

    /// <summary>The quality menu: per tier (4K HDR, 4K, 1080p, 720p, SD) its best releases, the main one first.</summary>
    public static List<List<Candidate>> Ladder(List<Candidate> ranked, int perTier = 2)
    {
        var ladder = new List<List<Candidate>>();
        foreach (string tier in Tiers)
        {
            var best = ranked.Where(c => c.Tier == tier && c.R.Seeders > 0)
                .OrderByDescending(c => c.TierScore).ThenByDescending(c => c.R.Seeders)
                .Take(perTier).ToList();
            if (best.Count > 0)
                ladder.Add(best);
        }
        return ladder;
    }

    /// <summary>The best release with a voice the known ones don't have: in the tier that plays first (a voice known only
    /// from another tier counts as missing there), then in the closest one (a tie: the lighter).</summary>
    public static Candidate OtherVoice(IEnumerable<Candidate> ranked, IEnumerable<Candidate> known, string tier)
    {
        if (Array.IndexOf(Tiers, tier) < 0)
            tier = "1080";
        int home = Array.IndexOf(Tiers, tier);
        var all = known.ToList();
        var have = new HashSet<string>(all.SelectMany(VoicesOf), StringComparer.OrdinalIgnoreCase);
        var here = new HashSet<string>(all.Where(c => c.Tier == tier).SelectMany(VoicesOf), StringComparer.OrdinalIgnoreCase);
        return ranked.Where(c => c.R.Seeders > 0 && VoicesOf(c).Any(v => !(c.Tier == tier ? here : have).Contains(v)))
            .OrderBy(c => Math.Abs(Array.IndexOf(Tiers, c.Tier) - home)).ThenByDescending(c => Array.IndexOf(Tiers, c.Tier))
            .ThenByDescending(c => c.TierScore).ThenByDescending(c => c.R.Seeders).FirstOrDefault();
    }

    /// <summary>The voices a release names: its studios, else the kind of its voice-over.</summary>
    static IEnumerable<string> VoicesOf(Candidate c)
    {
        var names = c.Voices.ToList();
        if (c.F.Ukr)
            names.Add("Украинский");
        if (names.Count == 0)
            names.Add(c.F.Mvo ? "Многоголосый" : c.F.Dvo ? "Двухголосый" : c.F.Avo ? "Авторский" : c.F.OriginalOnly ? "Оригинал" : "");
        return names.Where(v => v.Length > 0);
    }

    /// <summary>«Дубляж», «Сыендук», «LostFilm, TVShows +2», «Многоголосый», «Оригинал»… — what a person will hear.
    /// first: the voice they listen to, named before the others.</summary>
    public static string VoiceName(Candidate c, string first = "")
    {
        var f = c.F;
        if (c.Voices.Count > 0)
        {
            var names = c.Voices.OrderByDescending(v => !string.IsNullOrEmpty(first) && Studio.Same(v, first)).ToList();
            if (names[0] == Studio.Dubbing || names.Count == 1)
                return names[0];
            return names[0] + ", " + names[1] + (names.Count > 2 ? " +" + (names.Count - 2) : "");
        }
        if (f.Mvo) return "Многоголосый";
        if (f.Dvo) return "Двухголосый";
        if (f.Avo) return "Авторский";
        if (f.OriginalOnly) return "Оригинал";
        if (f.Ukr) return "Украинский";
        return "";
    }

    /// <summary>«8,1 ГБ», «700 МБ».</summary>
    public static string SizeText(long bytes)
    {
        if (bytes <= 0)
            return "";
        var ru = CultureInfo.GetCultureInfo("ru-RU");
        double gb = bytes / 1024.0 / 1024 / 1024;
        if (gb >= 10)
            return Math.Round(gb).ToString("0", ru) + " ГБ";
        if (gb >= 1)
            return gb.ToString("0.0", ru) + " ГБ";
        return Math.Round(bytes / 1024.0 / 1024).ToString("0", ru) + " МБ";
    }
}
