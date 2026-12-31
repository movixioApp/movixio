using Microsoft.AspNetCore.Http;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Shared;
using Shared.Models.Events;
using Shared.Services;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;

namespace LampaWeb;

/// <summary>
/// Titles blocked at a rights holder's request (CUB's list), for LampaWeb.respect_blocked. The page gets the list with
/// lampainit.js and shows Lampa's «Контент заблокирован»; the server itself gives no card, no online source and no
/// torrent for them, whatever the page does.
/// </summary>
public static class Rightsholders
{
    sealed record Titles(HashSet<string> ids, HashSet<long> kinopoisk, HashSet<string> imdb, string page);

    // kept on the volume: a restart while CUB is down must not open the titles again
    static readonly string file = Path.Combine("database", "blocked.json");

    static readonly Regex card = new("^/(?:tmdb/api|cub/tmdb\\.)/3/(movie|tv)/([0-9]+)/?$", RegexOptions.Compiled);

    static volatile Titles titles;
    static Timer timer;
    static int asking;

    static bool On => ModInit.conf.respect_blocked;

    /// <summary>[{"id":1,"cat":"movie"},…] for the page; null: this server does not use the list.</summary>
    public static string Page => On ? titles?.page ?? "[]" : "null";

    public static void Start()
    {
        try
        {
            if (File.Exists(file))
                titles = Parse(File.ReadAllText(file));
        }
        catch (Exception ex)
        {
            Console.WriteLine($"LampaWeb blocked.json: {ex.Message}");
        }

        EventListener.Middleware += Handle;
        timer = new Timer(_ => Refresh(), null, TimeSpan.FromSeconds(5), TimeSpan.FromMinutes(1));
    }

    public static void Stop()
    {
        timer?.Dispose();
        EventListener.Middleware -= Handle;
    }

    static DateTime next;

    static async void Refresh()
    {
        if (!On || DateTime.UtcNow < next || Interlocked.Exchange(ref asking, 1) == 1)
            return;

        try
        {
            // through this server's own CubProxy: the mirror and the proxy it is set to
            string json = await Http.Get($"http://{CoreInit.conf.listen.localhost}:{CoreInit.conf.listen.port}/cub/tmdb./blocked", timeoutSeconds: 20).ConfigureAwait(false);
            var fresh = Parse(json);
            if (fresh == null)
                return; // asked again in a minute, the old list stays

            titles = fresh;
            next = DateTime.UtcNow.AddHours(1);
            File.WriteAllText(file, json);
        }
        catch (Exception ex)
        {
            Console.WriteLine($"LampaWeb blocked titles: {ex.Message}");
        }
        finally
        {
            asking = 0;
        }
    }

    /// <summary>null: not the list (an error page, an empty answer).</summary>
    static Titles Parse(string json)
    {
        if (string.IsNullOrWhiteSpace(json) || !json.TrimStart().StartsWith('['))
            return null;

        var ids = new HashSet<string>();
        var kinopoisk = new HashSet<long>();
        var imdb = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var page = new List<object>();

        foreach (var t in JArray.Parse(json).OfType<JObject>())
        {
            long id = (long?)t["id"] ?? 0;
            string cat = (string)t["cat"];
            if (id > 0 && cat is "movie" or "tv" && ids.Add($"{cat}/{id}"))
                page.Add(new { id, cat });

            if (((long?)t["kpid"] ?? 0) > 0)
                kinopoisk.Add((long)t["kpid"]);

            if (!string.IsNullOrEmpty((string)t["imdb"]))
                imdb.Add((string)t["imdb"]);
        }

        return ids.Count == 0 ? null : new Titles(ids, kinopoisk, imdb, JsonConvert.SerializeObject(page));
    }

    static bool Handle(bool first, EventMiddleware e)
    {
        var list = titles;
        if (!first || !On || list == null)
            return true;

        var request = e.httpContext.Request;
        string path = request.Path.Value;

        if (path.StartsWith("/tmdb/api/", StringComparison.Ordinal) || path.StartsWith("/cub/", StringComparison.Ordinal))
        {
            // the proxies: what the mirror calls blocked is not asked from TMDB itself
            e.httpContext.Items["respect_blocked"] = true;

            var m = card.Match(path);
            return !m.Success || !list.ids.Contains($"{m.Groups[1].Value}/{m.Groups[2].Value}") || Answer(e.httpContext, 200, "{\"blocked\":true}");
        }

        if (path.Equals("/autosearch/prepare", StringComparison.OrdinalIgnoreCase))
        {
            string type = request.Query["type"] == "movie" ? "movie" : "tv";
            return !list.ids.Contains($"{type}/{request.Query["id"]}")
                || Answer(e.httpContext, 200, "{\"state\":\"error\",\"blocked\":true,\"step\":\"Заблокировано по просьбе правообладателя\"}");
        }

        if (path.StartsWith("/lite/", StringComparison.OrdinalIgnoreCase))
        {
            var q = request.Query;
            string source = q["source"];
            bool tmdb = string.IsNullOrEmpty(source) || source == "tmdb" || source == "cub";

            bool blocked = (tmdb && list.ids.Contains($"{(q["serial"] == "1" ? "tv" : "movie")}/{q["id"]}"))
                || (long.TryParse(q["kinopoisk_id"], out long kp) && list.kinopoisk.Contains(kp))
                || (!string.IsNullOrEmpty(q["imdb_id"]) && list.imdb.Contains(q["imdb_id"]));

            return !blocked || Answer(e.httpContext, StatusCodes.Status451UnavailableForLegalReasons, "{\"blocked\":true}");
        }

        return true;
    }

    /// <summary>false: the request ends here.</summary>
    static bool Answer(HttpContext context, int status, string json)
    {
        context.Response.StatusCode = status;
        context.Response.ContentType = "application/json; charset=utf-8";
        context.Response.Headers.CacheControl = "no-store";
        context.Response.WriteAsync(json).GetAwaiter().GetResult();
        return false;
    }
}
