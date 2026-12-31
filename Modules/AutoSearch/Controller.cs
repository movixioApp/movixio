using AutoSearch.Engine;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Shared;
using Shared.Attributes;
using Shared.Services;
using System;
using System.Collections.Concurrent;
using System.Web;

namespace AutoSearch;

/// <summary>«Автопоиск»: the card's page asks the server to find and check the best torrent while the person
/// reads it; «Смотреть» plays it at once and the player's quality menu gets the other checked releases.</summary>
public class AutoSearchController : BaseController
{
    static readonly ConcurrentDictionary<string, (long minute, int count)> perIp = new();

    #region autosearch.js
    [HttpGet, AllowAnonymous]
    [Staticache(cacheMinutes: 10, always: true, setHeadersNoCache: true)]
    [Route("autosearch.js")]
    [Route("autosearch/js/{token}")]
    public ActionResult Plugin(string token)
    {
        string plugin = FileCache.ReadAllText($"{ModInit.modpath}/plugin.js", "autosearch.js")
            .Replace("{localhost}", host)
            .Replace("{token}", HttpUtility.UrlEncode(token));

        return ContentTo(plugin, "application/javascript; charset=utf-8");
    }
    #endregion

    /// <summary>The card is open (or «Смотреть» was pressed: ladder=1): its auto-search starts or is joined. Answers
    /// at once with what is known; the client asks /autosearch/state for the rest. voices=1: the player's sound menu is
    /// open, releases with other voices are looked for too.</summary>
    [HttpGet]
    [Route("autosearch/prepare")]
    public ActionResult Prepare(string id, string type, string title, string original_title, int year, int s, int e,
        int runtime, string eps, string lang, string voice, string tier, string studio, string like, string have, string poster, int ladder, int voices)
    {
        if (!ModInit.conf.enable || ModInit.planner == null)
            return Out(new { state = "off" });
        var want = Requests.Want(id, type, title, original_title, year, s, e, runtime, eps, lang, voice, tier, studio, like, out string error);
        if (want == null)
            return Out(new { state = "error", step = error });
        if (!Allowed(requestInfo?.IP ?? ""))
            return Out(new { state = "busy", step = "Слишком часто" });

        string key = Planner.KeyOf(type, id, want);
        var job = ModInit.planner.Prepare(key, want, Requests.Poster(poster), ladder == 1, voices == 1);
        return Out(ModInit.planner.Snapshot(job, want.Episode, want.Tier, want.Studio, Requests.Hash(have)));
    }

    /// <summary>What is known now: the client asks while «Смотреть» waits and while the player plays.</summary>
    [HttpGet]
    [Route("autosearch/state")]
    public ActionResult State(string key, int e, string tier, string studio, string like, string have)
    {
        var job = ModInit.planner != null && Requests.ValidKey(key) ? ModInit.planner.Find(key) : null;
        if (job == null)
            return Out(new { state = "none" });
        return Out(ModInit.planner.Snapshot(job, Requests.Episode(e), Requests.Tier(tier), Requests.Voice(studio, like), Requests.Hash(have)));
    }

    /// <summary>The player could not open a stream: the next one takes its place.</summary>
    [HttpGet]
    [Route("autosearch/fail")]
    public ActionResult Fail(string key, string hash, int e)
    {
        if (ModInit.planner == null || !Requests.ValidKey(key) || !Requests.ValidHash(hash))
            return Out(new { state = "none" });
        ModInit.planner.Fail(key, hash.ToLowerInvariant());
        var job = ModInit.planner.Find(key);
        return job == null ? Out(new { state = "none" }) : Out(ModInit.planner.Snapshot(job, Requests.Episode(e)));
    }

    ActionResult Out(object o) => ContentTo(Requests.Write(o), "application/json; charset=utf-8");

    static bool Allowed(string ip)
    {
        long minute = DateTime.UtcNow.Ticks / TimeSpan.TicksPerMinute;
        var now = perIp.AddOrUpdate(ip, _ => (minute, 1), (_, old) => old.minute == minute ? (minute, old.count + 1) : (minute, 1));
        if (perIp.Count > 20000)
            foreach (var kv in perIp)
                if (kv.Value.minute != minute)
                    perIp.TryRemove(kv);
        return now.count <= Math.Max(1, ModInit.conf.per_ip_minute);
    }
}
