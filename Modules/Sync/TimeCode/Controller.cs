using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Shared;
using Shared.Models.Base;
using Shared.Services;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web;

namespace TimeCode;

public class TimeCodeController : BaseController
{
    #region timecode.js
    [HttpGet, AllowAnonymous]
    [Route("timecode.js")]
    [Route("timecode/js/{token}")]
    public ActionResult timecode(string token)
    {
        // После появления первого пользователя в accsdb общий UID больше нельзя раздавать.
        SetHeadersNoCache();

        string plugin = FileCache.ReadAllText($"{ModInit.modpath}/plugin.js", "timecode.js")
            .Replace("{localhost}", host)
            .Replace("{token}", HttpUtility.UrlEncode(token));

        return ContentTo(plugin, "application/javascript; charset=utf-8");
    }
    #endregion

    #region introdb/segments
    // Where to skip in a film or an episode, merged from TheIntroDB, SkipDB, IntroDB and AniSkip and kept in the
    // database (SkipSegments.cs). The browser can't ask them itself (CORS, private keys). A series needs season +
    // episode; a film only its ids. Response: { intro, recap, credits, preview: {start_sec, end_sec|null, source}
    // | null, sources: [...] } — end_sec null = to the end of the video. 502 when nothing answered and nothing is stored.
    [HttpGet, AllowAnonymous]
    [Route("introdb/segments")]
    async public Task<ActionResult> introdbSegments(string imdb_id, long? tmdb_id, int? season, int? episode)
    {
        var q = SkipQuery.Make(imdb_id, tmdb_id, season, episode);
        if (q == null || !SkipSegments.conf.enable)
            return ContentTo("{}", "application/json; charset=utf-8");

        string json = await SkipSegments.Get(q);
        if (string.IsNullOrWhiteSpace(json))
            return StatusCode(502);

        return ContentTo(json, "application/json; charset=utf-8");
    }
    #endregion

    #region ai/chat
    // Thin proxy to an OpenAI-compatible LLM gateway. The client posts a standard chat body;
    // we forward it and INJECT the Bearer token here so it NEVER reaches the browser. Used by the client
    // recommender to turn the user's taste facts into title suggestions. Config comes from init.conf "ai"
    // ({url, token, model}) — token is a secret, kept only in the gitignored init.conf. WAF-limited (see ModInit).
    [HttpPost, AllowAnonymous]
    [Route("ai/chat")]
    async public Task<ActionResult> AiChat()
    {
        var ai = ModuleInvoke.Init("ai", new AiConf
        {
            url = "",      // the gateway's address, init.conf "ai"
            model = "",
            token = ""
        });

        if (string.IsNullOrEmpty(ai.url) || string.IsNullOrEmpty(ai.token))
            return StatusCode(503);

        string body;
        using (var reader = new System.IO.StreamReader(Request.Body, System.Text.Encoding.UTF8))
            body = await reader.ReadToEndAsync();

        if (string.IsNullOrWhiteSpace(body) || body.Length > 20000)
            return StatusCode(400);

        var content = new System.Net.Http.StringContent(body, System.Text.Encoding.UTF8, "application/json");
        var headers = HeadersModel.Init(("Authorization", "Bearer " + ai.token));

        // some gateways are slow — allow up to 120s.
        string resp = await Http.Post(ai.url.TrimEnd('/') + "/v1/chat/completions", content, timeoutSeconds: 120, headers: headers);

        if (string.IsNullOrWhiteSpace(resp))
            return StatusCode(502);

        return ContentTo(resp, "application/json; charset=utf-8");
    }
    #endregion

    [HttpGet]
    [Route("/timecode/all")]
    async public Task<ActionResult> Get(string card_id)
    {
        if (requestInfo.user_uid == null)
            return Json(new { });

        string userId = getUserid(requestInfo);

        var timecodes = new Dictionary<string, string>();

        using (var sqlDb = SqlContext.Create())
        {
            var query = sqlDb.timecodes.AsNoTracking().Where(i => i.user == userId);

            // card_id present → one card (player resume); absent → every position of the user
            // (used to rebuild the whole "Продолжить просмотр" list on startup)
            if (!string.IsNullOrEmpty(card_id))
                query = query.Where(i => i.card == card_id);

            var rows = await query
                .OrderByDescending(i => i.updated)
                .Select(i => new { i.item, i.data })
                .ToListAsync();

            foreach (var row in rows)
                timecodes.TryAdd(row.item, row.data); // dedupe by item, keep the latest
        }

        if (timecodes.Count == 0)
            return Json(new { });

        return Json(timecodes);
    }

    [HttpPost]
    [Route("/timecode/add")]
    async public Task<ActionResult> Set([FromQuery] string card_id, [FromForm] string id, [FromForm] string data)
    {
        if (string.IsNullOrEmpty(card_id) ||
            string.IsNullOrEmpty(id) ||
            string.IsNullOrEmpty(data) ||
            requestInfo.user_uid == null)
            return ContentTo("{\"success\": false}");

        bool success = false;
        var semaphore = new SemaphorManager(SqlContext.semaphoreKey, TimeSpan.FromSeconds(20));

        try
        {
            string userId = getUserid(requestInfo);

            bool _acquired = await semaphore.WaitAsync();
            if (!_acquired)
                return StatusCode(502, "semaphore");

            using (var sqlDb = SqlContext.Create())
            {
                sqlDb.timecodes
                    .Where(i => i.user == userId && i.card == card_id && i.item == id)
                    .ExecuteDelete();

                sqlDb.timecodes.Add(new SqlModel
                {
                    user = userId,
                    card = card_id,
                    item = id,
                    data = data,
                    updated = DateTime.UtcNow
                });

                success = await sqlDb.SaveChangesAsync() > 0;
            }
        }
        catch (System.Exception ex)
        {
            Serilog.Log.Error(ex, "{Class} {CatchId}", "ApiController", "id_oqjny2lw");
        }
        finally
        {
            semaphore.Release();
        }

        return ContentTo($"{{\"success\": {(success ? "true" : "false")}}}");
    }

    [HttpPost]
    [Route("/timecode/remove")]
    async public Task<ActionResult> Remove([FromQuery] string card_id, [FromForm] string id)
    {
        if (requestInfo.user_uid == null)
            return ContentTo("{\"success\": false}");

        bool success = false;
        var semaphore = new SemaphorManager(SqlContext.semaphoreKey, TimeSpan.FromSeconds(20));

        try
        {
            string userId = getUserid(requestInfo);

            bool _acquired = await semaphore.WaitAsync();
            if (!_acquired)
                return StatusCode(502, "semaphore");

            using (var sqlDb = SqlContext.Create())
            {
                var query = sqlDb.timecodes.Where(i => i.user == userId);

                if (!string.IsNullOrEmpty(card_id))
                    query = query.Where(i => i.card == card_id);

                if (!string.IsNullOrEmpty(id))
                    query = query.Where(i => i.item == id);

                success = await query.ExecuteDeleteAsync() > 0;
            }
        }
        catch (System.Exception ex)
        {
            Serilog.Log.Error(ex, "{Class} {CatchId}", "TimeCodeController", "id_remove");
        }
        finally
        {
            semaphore.Release();
        }

        return ContentTo($"{{\"success\": {(success ? "true" : "false")}}}");
    }


    string getUserid(RequestModel requestInfo)
    {
        string user_id = requestInfo.user_uid;

        if (HttpContext.Request.Query.TryGetValue("profile_id", out var profile_id) && !string.IsNullOrEmpty(profile_id) && profile_id != "0")
            user_id = $"{user_id}_{profile_id}";

        // Keep the same identity characters RequestInfo already validated (incl. '@' for e-mail ids)
        // so this key matches BookmarkController's user id for the same account.
        return Regex.Replace(user_id, "[^a-z0-9\\-_\\.@\\+=]+", "", RegexOptions.IgnoreCase);
    }
}

// AI/LLM gateway config, read from init.conf "ai". token is a secret (gitignored init.conf, never in the client).
public class AiConf : Shared.Models.Module.ModuleBaseConf
{
    public string url { get; set; } = "";
    public string token { get; set; } = "";
    public string model { get; set; } = "";
}
