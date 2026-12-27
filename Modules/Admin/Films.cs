using Microsoft.EntityFrameworkCore;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Shared;
using Shared.Models.Base;
using Shared.Services;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace Admin;

/// <summary>
/// What is being watched. Nothing new is collected: these are the places people stopped at, which the server keeps for
/// «Продолжить просмотр» (module TimeCode), added up by title. Who watched is not in the answers.
/// </summary>
public static class Films
{
    #region positions
    sealed class Row
    {
        public string card { get; set; }
        public string user { get; set; }
        public string data { get; set; }
        public DateTime updated { get; set; }
    }

    sealed class Position
    {
        public double percent { get; set; }
        public double time { get; set; }
        public double duration { get; set; }
    }

    static readonly ConcurrentDictionary<string, (DateTime at, object answer)> ready = new();

    /// <summary>range: day, week, month or all. A person counts for a title from its first minute.</summary>
    public static async Task<object> Top(string range)
    {
        if (ready.TryGetValue(range, out var was) && DateTime.UtcNow - was.at < TimeSpan.FromSeconds(15))
            return was.answer;

        var now = DateTime.UtcNow;
        var since = range switch { "day" => now.AddDays(-1), "week" => now.AddDays(-7), "month" => now.AddDays(-30), _ => DateTime.UnixEpoch };

        List<Row> rows;
        try
        {
            using var db = Base.Open("timecodes");
            rows = db == null ? null : await db.Database.SqlQueryRaw<Row>("SELECT card, \"user\", data, updated FROM timecodes WHERE updated >= {0}", since).ToListAsync();
        }
        catch { rows = null; }
        if (rows == null)
            return new { enabled = false };

        int unknown = 0;
        var watched = new List<(string card, string user, Position at, DateTime updated, bool live)>();
        foreach (var r in rows)
        {
            Position p;
            try { p = JsonConvert.DeserializeObject<Position>(r.data ?? ""); } catch { continue; }

            bool live = now - DateTime.SpecifyKind(r.updated, DateTimeKind.Utc) < TimeSpan.FromMinutes(3);
            // a clip of a few seconds is what a broken source plays instead of the film
            if (p == null || (p.duration > 0 && p.duration < 180) || (p.time < 60 && !live))
                continue;

            // «969681_movie», «1399_tv»; without a number the player did not know what it plays
            string[] id = r.card.Split('_');
            if (id.Length != 2 || !long.TryParse(id[0], out long number) || number <= 0 || id[1] is not ("movie" or "tv")) { unknown++; continue; }
            watched.Add((r.card, r.user, p, r.updated, live));
        }

        var list = watched.GroupBy(i => i.card).Select(g => new
        {
            card = g.Key,
            viewers = g.Select(i => i.user).Distinct().Count(),
            episodes = g.Key.EndsWith("_tv") ? g.Count() : 0,                 // episodes seen, by everybody together
            finished = g.Count(i => i.at.percent >= 90),
            hours = Math.Round(g.Sum(i => i.at.time) / 3600, 1),
            now = g.Where(i => i.live).Select(i => i.user).Distinct().Count(),
            last = new DateTimeOffset(DateTime.SpecifyKind(g.Max(i => i.updated), DateTimeKind.Utc)).ToUnixTimeSeconds()
        }).OrderByDescending(i => i.viewers).ThenByDescending(i => i.hours).ToList();

        var shown = list.Take(100).Concat(list.Where(i => i.now > 0)).Distinct().ToList();
        await Names(shown.Select(i => i.card));

        object answer = new
        {
            enabled = true,
            now = watched.Where(i => i.live).Select(i => i.user).Distinct().Count(),
            viewers = watched.Select(i => i.user).Distinct().Count(),
            films = list.Count(i => i.card.EndsWith("_movie")),
            series = list.Count(i => i.card.EndsWith("_tv")),
            hours = Math.Round(list.Sum(i => i.hours)),
            unknown,
            list = shown.Select(i =>
            {
                var t = titles.GetValueOrDefault(i.card);
                return new { i.card, name = t?.name, year = t?.year, poster = t?.poster, i.viewers, i.episodes, i.finished, i.hours, i.now, i.last };
            })
        };
        ready[range] = (DateTime.UtcNow, answer);
        return answer;
    }

    public static void Forget() => ready.Clear();
    #endregion

    #region names
    sealed class Title { public string name, year, poster; public DateTime at; }

    static readonly string file = Path.Combine(ModInit.Folder, "titles.json");
    static readonly SemaphoreSlim gate = new(6);
    static ConcurrentDictionary<string, Title> titles = Load();

    static ConcurrentDictionary<string, Title> Load()
    {
        try { return JsonConvert.DeserializeObject<ConcurrentDictionary<string, Title>>(File.ReadAllText(file)) ?? new(); }
        catch { return new(); }
    }

    /// <summary>From TMDB through this server's own /tmdb/: with its key, mirror and cache. What does not come in six
    /// seconds is on the page the next time.</summary>
    static async Task Names(IEnumerable<string> cards)
    {
        // a title that TMDB does not give (removed, blocked) is asked for again the next day
        var missing = cards.Where(c => !titles.TryGetValue(c, out var t) || DateTime.UtcNow - t.at > TimeSpan.FromDays(t.name == null ? 1 : 30)).ToList();
        if (missing.Count == 0)
            return;

        var all = Task.WhenAll(missing.Select(async card =>
        {
            await gate.WaitAsync();
            try
            {
                string[] id = card.Split('_');
                var j = await Http.Get<JObject>($"http://{CoreInit.conf.listen.localhost}:{CoreInit.conf.listen.port}/tmdb/api/3/{id[1]}/{id[0]}?api_key={CoreInit.conf.cub.api_key}&language=ru",
                    timeoutSeconds: 15, headers: HeadersModel.Init(("lcrqpasswd", CoreInit.rootPasswd)));
                if (j == null)
                    return;   // no answer at all: again on the next look

                string date = (j["release_date"] ?? j["first_air_date"])?.ToString() ?? "";
                titles[card] = new Title
                {
                    name = (j["title"] ?? j["name"])?.ToString(),
                    year = date.Length >= 4 ? date[..4] : null,
                    poster = j["poster_path"]?.ToString() is { Length: > 0 } p ? p : null,
                    at = DateTime.UtcNow
                };
            }
            catch { }
            finally { gate.Release(); }
        }));
        await Task.WhenAny(all, Task.Delay(6000));

        foreach (string old in titles.OrderByDescending(i => i.Value.at).Skip(3000).Select(i => i.Key).ToList())
            titles.TryRemove(old, out _);
        try { File.WriteAllText(file, JsonConvert.SerializeObject(titles)); } catch { }
    }
    #endregion
}
