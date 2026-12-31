using System;
using System.Collections.Generic;
using System.Linq;

namespace AutoSearch.Engine;

/// <summary>Several episodes in a file. A cartoon's season in TMDB is a list of stories of eleven minutes; a release has
/// them the way they were on air, two (or three) to a file, and numbers the files. «Star vs. the Forces of Evil», season 3:
/// 38 episodes, 21 files, file 11 is episodes 20 and 21. Everything here speaks TMDB's numbers; the release's own number
/// stays in <see cref="EpisodeFile.Own"/>. (The interface lays the files out the same way: tools/movixio-ui,
/// src/watch-core.js.) eps: the season's lengths by TMDB, minutes, in order, 0 — not known.</summary>
public static class Pairs
{
    /// <summary>The usual length of a season of short episodes; 0: they are not short, a file is one episode.</summary>
    public static int Brief(IReadOnlyList<int> eps)
    {
        var known = (eps ?? Array.Empty<int>()).Where(x => x > 0).OrderBy(x => x).ToList();
        if (known.Count < 4)
            return 0;
        int m = known[(known.Count - 1) / 2];
        return m is >= 3 and <= 15 ? m : 0;
    }

    /// <summary>The season laid out in files of so many minutes, or null when a file is one episode.</summary>
    public static List<(int From, int To)> Layout(IReadOnlyList<int> eps, double minutes)
    {
        int m = Brief(eps);
        if (m == 0 || minutes < 1.6 * m || minutes > 3.4 * m)
            return null;
        var files = new List<(int, int)>();
        int from = 1;
        double sum = 0;
        for (int k = 0; k < eps.Count; k++)
        {
            int r = eps[k] > 0 ? eps[k] : m;
            if (sum > 0 && sum + r > 1.25 * minutes)
            {
                files.Add((from, k));
                from = k + 1;
                sum = 0;
            }
            sum += r;
            if (sum < 0.75 * minutes)
                continue;
            files.Add((from, k + 1));
            from = k + 2;
            sum = 0;
        }
        if (sum > 0)
            files.Add((from, eps.Count));
        return files.Count < eps.Count ? files : null;
    }

    /// <summary>What the number of the season's episodes a release speaks of («из 21») tells: how it is laid out (null: a
    /// file is one episode). sure = false: it tells nothing, the length of a file will. max: the highest number seen.</summary>
    public static List<(int From, int To)> ByCount(IReadOnlyList<int> eps, int of, int max, out bool sure)
    {
        sure = true;
        int m = Brief(eps);
        if (m == 0 || of == eps.Count)
            return null;
        var two = Layout(eps, 2 * m);
        var three = Layout(eps, 3 * m);
        if (two == null || max > two.Count)
            return null;
        if (of == two.Count)
            return two;
        if (three != null && of == three.Count && max <= three.Count)
            return three;
        sure = false;
        return null;
    }

    /// <summary>The files of a season get the numbers of their episodes.</summary>
    public static void Number(IEnumerable<EpisodeFile> files, int season, List<(int From, int To)> layout)
    {
        foreach (var f in files.Where(x => x.Season == season && x.Own == 0))
        {
            int n = f.Episode;
            f.Own = n;
            (f.Episode, f.To) = n <= layout.Count ? layout[n - 1] : (layout[^1].To + n - layout.Count, 0);
        }
    }

    /// <summary>The files' names say themselves which episodes they have («S03E20-E21»): each gets the number a release that
    /// counts files would give it, positions are kept under that one.</summary>
    public static void Named(List<EpisodeFile> files, IReadOnlyList<int> eps)
    {
        var layout = Layout(eps, 2 * Brief(eps));
        foreach (var f in files)
            f.Own = Math.Max(0, layout?.FindIndex(x => x.From <= f.Episode && f.Episode <= x.To) + 1 ?? 0);
    }

    /// <summary>A release that names its episodes «1–21 из 21» has this one.</summary>
    public static bool Covers(Facts f, Want w)
    {
        if (f.Seasons.Count > 1)
            return true; // the numbers run through all its seasons: its files will tell
        bool own = w.Episode >= f.EpFrom && w.Episode <= f.EpTo;
        int m = Brief(w.Eps);
        if (m == 0)
            return own;
        var known = ByCount(w.Eps, f.EpOf, f.EpTo, out bool sure);
        if (known == null && (sure || own))
            return own;
        known ??= Layout(w.Eps, 2 * m);
        int n = known.FindIndex(x => x.From <= w.Episode && w.Episode <= x.To) + 1;
        return n >= f.EpFrom && n <= f.EpTo;
    }

    /// <summary>Minutes in a file of such a release; 0: the season's episodes are not short.</summary>
    public static double Minutes(Facts f, Want w)
    {
        int m = Brief(w.Eps);
        var layout = m == 0 ? null : ByCount(w.Eps, f.EpOf, f.EpTo, out _);
        return layout == null ? m : w.Eps.Sum(x => x > 0 ? x : m) / (double)layout.Count;
    }
}
