using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;

namespace AutoSearch.Engine;

/// <summary>A file of a torrent as TorrServer lists it.</summary>
public sealed class TFile
{
    public int Id { get; set; }
    public string Path { get; set; } = "";
    public long Size { get; set; }
}

/// <summary>An episode found among a torrent's files.</summary>
public sealed class EpisodeFile
{
    public int Id { get; set; }
    public int Season { get; set; }
    public int Episode { get; set; }
    /// <summary>The last episode of a file that has several; 0: it has one.</summary>
    public int To { get; set; }
    /// <summary>The release's own number of the file when it is not TMDB's (Pairs); 0: the numbers are the same.</summary>
    public int Own { get; set; }
    public string Path { get; set; } = "";
    public long Size { get; set; }
}

/// <summary>Finds the film's file or the episodes in a torrent's file list.</summary>
public static class Files
{
    const RegexOptions O = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.Compiled;

    static readonly HashSet<string> VideoExt = new(StringComparer.OrdinalIgnoreCase)
    {
        ".mkv", ".mp4", ".avi", ".m4v", ".mov", ".ts", ".m2ts", ".mts", ".webm", ".wmv", ".mpg", ".mpeg", ".vob", ".flv"
    };

    static readonly Regex Extra = new(@"(^|[\\/ ._\-\[(])(sample|trailers?|трейлер\w*|extras?|bonus|бонус\w*|featurettes?|behind[ ._-]the[ ._-]scenes|deleted[ ._-]scenes|доп[ ._]*материал\w*|интервью|interviews?)($|[\\/ ._\-\])])", O);

    // «S03E20-E21», «S03E20E21», «S03E20-21»: a file with two episodes
    static readonly Regex SxE = new(@"(?<![a-z0-9])S(\d{1,2})[ ._-]?E(\d{1,3})(?!\d)(?:[ ._-]{0,3}E(\d{1,3})(?!\d)|-(\d{1,3})(?![\dpрi]))?", O);
    static readonly Regex NxM = new(@"(?<![\d])(\d{1,2})x(\d{2,3})(?![\d])", O);
    static readonly Regex EpWord = new(@"(?:сери[яи]|episode|эпизод)[ ._-]*(\d{1,3})(?!\d)|(?<!\d)(\d{1,3})[ ._-]*(?:сери[яи]|эпизод)", O);
    static readonly Regex Ep = new(@"(?<![a-z0-9])EP?[ ._-]?(\d{1,3})(?![\d])", O);
    static readonly Regex Lead = new(@"^(\d{1,3})(?![\dpрi])", O);
    static readonly Regex SeasonDir = new(@"(?<![a-z0-9])S(\d{1,2})(?![\d])|season[ ._-]*(\d{1,2})|сезон[ ._-]*(\d{1,2})|(\d{1,2})[ ._-]*сезон", O);
    static readonly Regex Part1 = new(@"\b(cd|part|disc|часть|диск)[ ._-]*0?1\b", O);

    public static bool IsVideo(string path) => VideoExt.Contains(System.IO.Path.GetExtension(path ?? ""));

    public static bool IsExtra(string path) => Extra.IsMatch(path ?? "");

    static string NameOf(string path)
    {
        string p = (path ?? "").Replace('\\', '/');
        int slash = p.LastIndexOf('/');
        string name = slash >= 0 ? p.Substring(slash + 1) : p;
        int dot = name.LastIndexOf('.');
        return dot > 0 ? name.Substring(0, dot) : name;
    }

    static string DirOf(string path)
    {
        string p = (path ?? "").Replace('\\', '/');
        int slash = p.LastIndexOf('/');
        return slash > 0 ? p.Substring(0, slash) : "";
    }

    /// <summary>The film: the largest video that is not a sample or an extra; in a collection the one named like it.</summary>
    public static TFile Film(IReadOnlyList<TFile> files, Want w)
    {
        if (files == null || files.Count == 0)
            return null;
        var videos = files.Where(f => IsVideo(f.Path) && !IsExtra(f.Path)).ToList();
        if (videos.Count == 0)
            videos = files.Where(f => IsVideo(f.Path)).ToList();
        if (videos.Count == 0)
            return null;
        long max = videos.Max(f => f.Size);
        var big = videos.Where(f => f.Size >= max * 0.4).ToList();
        if (big.Count == 1)
            return big[0];

        var titles = new[] { Facts.Norm(w.Title), Facts.Norm(w.OriginalTitle) }.Where(s => s.Length >= 2).Distinct().ToArray();
        string year = w.Year > 0 ? w.Year.ToString(CultureInfo.InvariantCulture) : null;
        return big
            .Select(f =>
            {
                string n = Facts.Norm(NameOf(f.Path)) + " " + Facts.Norm(DirOf(f.Path));
                int s = 0;
                foreach (string t in titles)
                    if (n.Contains(t, StringComparison.Ordinal))
                        s += 3;
                if (year != null && n.Contains(year, StringComparison.Ordinal))
                    s += 2;
                if (Part1.IsMatch(NameOf(f.Path)))
                    s += 1;
                return (f, s);
            })
            .OrderByDescending(x => x.s).ThenByDescending(x => x.f.Size)
            .First().f;
    }

    /// <summary>The episodes of a torrent, by season and number; files with no number are counted in name order.</summary>
    public static List<EpisodeFile> Episodes(IReadOnlyList<TFile> files, int defaultSeason)
    {
        var list = new List<EpisodeFile>();
        if (files == null)
            return list;
        foreach (var f in files.Where(f => IsVideo(f.Path) && !IsExtra(f.Path)))
        {
            string name = NameOf(f.Path);
            int s = 0, e = 0, to = 0;
            Match m = SxE.Match(name);
            if (m.Success)
            {
                s = Int(m.Groups[1]);
                e = Int(m.Groups[2]);
                var last = m.Groups[3].Success ? m.Groups[3] : m.Groups[4];
                to = last.Success && Int(last) > e && Int(last) <= e + 3 ? Int(last) : 0;
            }
            else if ((m = NxM.Match(name)).Success)
            {
                s = Int(m.Groups[1]);
                e = Int(m.Groups[2]);
            }
            else if ((m = EpWord.Match(name)).Success)
                e = m.Groups[1].Success ? Int(m.Groups[1]) : Int(m.Groups[2]);
            else if ((m = Ep.Match(name)).Success)
                e = Int(m.Groups[1]);
            else if ((m = Lead.Match(name.TrimStart())).Success)
                e = Int(m.Groups[1]);

            if (s == 0)
            {
                Match d = SeasonDir.Match(DirOf(f.Path));
                if (d.Success)
                    for (int g = 1; g < d.Groups.Count; g++)
                        if (d.Groups[g].Success)
                        {
                            s = Int(d.Groups[g]);
                            break;
                        }
            }
            if (s == 0)
                s = defaultSeason > 0 ? defaultSeason : 1;
            list.Add(new EpisodeFile { Id = f.Id, Season = s, Episode = e, To = to, Path = f.Path, Size = f.Size });
        }

        // a season with no numbers at all: its files in name order are its episodes
        foreach (var g in list.GroupBy(x => x.Season).ToList())
        {
            if (g.Any(x => x.Episode > 0))
                continue;
            int n = 1;
            foreach (var x in g.OrderBy(x => x.Path, Natural.Instance))
                x.Episode = n++;
        }

        return list.Where(x => x.Episode > 0)
            .GroupBy(x => (x.Season, x.Episode))
            .Select(g => g.OrderByDescending(x => x.Size).First())
            .OrderBy(x => x.Season).ThenBy(x => x.Episode)
            .ToList();
    }

    public static EpisodeFile Find(IReadOnlyList<EpisodeFile> episodes, int season, int episode) =>
        episodes?.FirstOrDefault(x => x.Season == (season > 0 ? season : 1) && x.Episode <= episode && episode <= Math.Max(x.Episode, x.To));

    static int Int(Group g) => int.Parse(g.Value, CultureInfo.InvariantCulture);

    /// <summary>«2» before «10»: digits compared as numbers.</summary>
    sealed class Natural : IComparer<string>
    {
        public static readonly Natural Instance = new();

        public int Compare(string a, string b)
        {
            a ??= "";
            b ??= "";
            int i = 0, j = 0;
            while (i < a.Length && j < b.Length)
            {
                if (char.IsDigit(a[i]) && char.IsDigit(b[j]))
                {
                    int si = i, sj = j;
                    while (i < a.Length && char.IsDigit(a[i])) i++;
                    while (j < b.Length && char.IsDigit(b[j])) j++;
                    string na = a.Substring(si, i - si).TrimStart('0'), nb = b.Substring(sj, j - sj).TrimStart('0');
                    int c = na.Length != nb.Length ? na.Length.CompareTo(nb.Length) : string.CompareOrdinal(na, nb);
                    if (c != 0)
                        return c;
                }
                else
                {
                    int c = char.ToLowerInvariant(a[i]).CompareTo(char.ToLowerInvariant(b[j]));
                    if (c != 0)
                        return c;
                    i++;
                    j++;
                }
            }
            return (a.Length - i).CompareTo(b.Length - j);
        }
    }
}
