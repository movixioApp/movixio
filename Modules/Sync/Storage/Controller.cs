using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Shared;
using Shared.Attributes;
using Shared.Services;
using Shared.Services.Pools;
using Shared.Services.Pools.Json;
using SyncEvents;
using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web;

namespace Storage;

public class StorageController : BaseController
{
    const long maxRequestSize = 10 * 1024 * 1024;

    #region backup.js
    [HttpGet, AllowAnonymous]
    [Staticache(cacheMinutes: 10, always: true, setHeadersNoCache: true)]
    [Route("backup.js")]
    [Route("backup/js/{token}")]
    public ActionResult Backup(string token)
    {
        string plugin = FileCache.ReadAllText($"{ModInit.modpath}/backup.js", "backup.js")
            .Replace("{localhost}", host)
            .Replace("{token}", HttpUtility.UrlEncode(token));

        return ContentTo(plugin, "application/javascript; charset=utf-8");
    }
    #endregion


    #region Get
    [HttpGet]
    [Route("/storage/get")]
    async public Task<ActionResult> Get(string path, string pathfile, bool responseInfo)
    {
        var key = getStorageKey(path, pathfile);
        if (key == null)
            return ContentTo("{\"success\": false, \"msg\": \"outFile\"}");

        using (var sqlDb = SqlContext.Create())
        {
            var row = await sqlDb.storages.AsNoTracking().FirstOrDefaultAsync(i =>
                i.user == key.Value.user && i.path == key.Value.path && i.pathfile == key.Value.pathfile);

            if (row == null)
                return ContentTo("{\"success\": false, \"msg\": \"outFile\"}");

            var fileInfo = FileInfoOf(key.Value, row.data, row.updated);

            if (responseInfo)
                return Json(new { success = true, uid = requestInfo.user_uid, fileInfo });

            return Json(new { success = true, uid = requestInfo.user_uid, fileInfo, data = row.data });
        }
    }
    #endregion


    #region Set
    [HttpPost]
    [Route("/storage/set")]
    [RequestSizeLimit(maxRequestSize)]
    async public Task<ActionResult> Set([FromQuery] string path, [FromQuery] string pathfile, [FromQuery] string connectionId)
    {
        if (HttpContext.Request.ContentLength > maxRequestSize)
            return ContentTo("{\"success\": false, \"msg\": \"max_size\"}");

        var key = getStorageKey(path, pathfile);
        if (key == null)
            return ContentTo("{\"success\": false, \"msg\": \"outFile\"}");

        string data = await ReadBodyAsync();
        if (data == null)
            return ContentTo("{\"success\": false, \"msg\": \"max_size\"}");

        DateTime updated;
        var semaphore = new SemaphorManager(SqlContext.semaphoreKey, TimeSpan.FromSeconds(20));

        try
        {
            bool acquired = await semaphore.WaitAsync().ConfigureAwait(false);
            if (!acquired)
            {
                HttpContext.Response.StatusCode = 502;
                return ContentTo("{\"success\": false, \"msg\": \"semaphore\"}");
            }

            updated = await Upsert(key.Value, data);
        }
        catch
        {
            HttpContext.Response.StatusCode = 503;
            return ContentTo("{\"success\": false, \"msg\": \"fileLock\"}");
        }
        finally
        {
            semaphore.Release();
        }

        if (!string.IsNullOrEmpty(requestInfo.user_uid))
        {
            string edata = JsonConvertPool.SerializeObject(new { path, pathfile });
            _ = NwsEvents.SendAsync(connectionId, requestInfo.user_uid, "storage", edata).ConfigureAwait(false);
        }

        return Json(new { success = true, uid = requestInfo.user_uid, fileInfo = FileInfoOf(key.Value, data, updated) });
    }
    #endregion


    #region TempGet
    [HttpGet]
    [Route("/storage/temp/{key}")]
    async public Task<ActionResult> TempGet(string key, bool responseInfo)
    {
        if (!ModInit.conf.enableTemp || string.IsNullOrEmpty(key))
            return ContentTo("{\"success\": false, \"msg\": \"403\"}");

        var skey = getStorageKey("temp", null, user_uid: key);
        if (skey == null)
            return ContentTo("{\"success\": false, \"msg\": \"outFile\"}");

        using (var sqlDb = SqlContext.Create())
        {
            var row = await sqlDb.storages.AsNoTracking().FirstOrDefaultAsync(i =>
                i.user == skey.Value.user && i.path == skey.Value.path && i.pathfile == skey.Value.pathfile);

            if (row == null)
                return ContentTo("{\"success\": false, \"msg\": \"outFile\"}");

            var fileInfo = FileInfoOf(skey.Value, row.data, row.updated);

            if (responseInfo)
                return Json(new { success = true, uid = requestInfo.user_uid, fileInfo });

            return Json(new { success = true, uid = requestInfo.user_uid, fileInfo, data = row.data });
        }
    }
    #endregion


    #region TempSet
    [HttpPost]
    [Route("/storage/temp/{key}")]
    [RequestSizeLimit(maxRequestSize)]
    async public Task<ActionResult> TempSet(string key)
    {
        if (!ModInit.conf.enableTemp || string.IsNullOrEmpty(key))
            return ContentTo("{\"success\": false, \"msg\": \"403\"}");

        if (HttpContext.Request.ContentLength > maxRequestSize)
            return ContentTo("{\"success\": false, \"msg\": \"max_size\"}");

        var skey = getStorageKey("temp", null, user_uid: key);
        if (skey == null)
            return ContentTo("{\"success\": false, \"msg\": \"outFile\"}");

        string data = await ReadBodyAsync();
        if (data == null)
            return ContentTo("{\"success\": false, \"msg\": \"max_size\"}");

        DateTime updated;
        var semaphore = new SemaphorManager(SqlContext.semaphoreKey, TimeSpan.FromSeconds(20));

        try
        {
            bool acquired = await semaphore.WaitAsync().ConfigureAwait(false);
            if (!acquired)
            {
                HttpContext.Response.StatusCode = 502;
                return ContentTo("{\"success\": false, \"msg\": \"semaphore\"}");
            }

            updated = await Upsert(skey.Value, data);
        }
        catch
        {
            HttpContext.Response.StatusCode = 503;
            return ContentTo("{\"success\": false, \"msg\": \"fileLock\"}");
        }
        finally
        {
            semaphore.Release();
        }

        return Json(new { success = true, uid = requestInfo.user_uid, fileInfo = FileInfoOf(skey.Value, data, updated) });
    }
    #endregion


    #region helpers
    async Task<DateTime> Upsert((string user, string path, string pathfile) key, string data)
    {
        using (var sqlDb = SqlContext.Create())
        {
            var row = await sqlDb.storages.FirstOrDefaultAsync(i =>
                i.user == key.user && i.path == key.path && i.pathfile == key.pathfile);

            var updated = DateTime.UtcNow;

            if (row == null)
            {
                sqlDb.storages.Add(new StorageSqlModel
                {
                    user = key.user,
                    path = key.path,
                    pathfile = key.pathfile,
                    data = data,
                    updated = updated
                });
            }
            else
            {
                row.data = data;
                row.updated = updated;
                sqlDb.storages.Update(row);
            }

            await sqlDb.SaveChangesAsync();
            return updated;
        }
    }

    /// <summary>
    /// Reads the body bounded by bytes actually received (upstream #286, GHSA-j667-r5gj-hv22): a check on
    /// Content-Length alone is bypassed by chunked transfer. Returns null when the body is missing a length
    /// or exceeds maxRequestSize.
    /// </summary>
    async Task<string> ReadBodyAsync()
    {
        if (HttpContext.Request.ContentLength is null or > maxRequestSize)
            return null;

        using (var msm = new MemoryStream())
        {
            var buf = new byte[PoolInvk.bufferSizeStreamReader];
            long total = 0;
            int bytesRead;

            while ((bytesRead = await Request.Body.ReadAsync(buf, 0, buf.Length, HttpContext.RequestAborted).ConfigureAwait(false)) > 0)
            {
                total += bytesRead;
                if (total > maxRequestSize)
                    return null;

                msm.Write(buf, 0, bytesRead);
            }

            return Encoding.UTF8.GetString(msm.GetBuffer(), 0, (int)msm.Length);
        }
    }

    (string user, string path, string pathfile)? getStorageKey(string path, string pathfile, string user_uid = null)
    {
        path = Regex.Replace(path ?? string.Empty, "[^a-z0-9\\-]", "", RegexOptions.IgnoreCase);

        string user = user_uid ?? requestInfo.user_uid;
        if (string.IsNullOrEmpty(user) || string.IsNullOrEmpty(path))
            return null;

        return (user, path, pathfile ?? string.Empty);
    }

    static object FileInfoOf((string user, string path, string pathfile) key, string data, DateTime updated)
    {
        long changeTime = new DateTimeOffset(DateTime.SpecifyKind(updated, DateTimeKind.Utc)).ToUnixTimeMilliseconds();

        return new
        {
            Name = key.path,
            path = $"{key.user}/{key.path}/{key.pathfile}",
            Length = (data ?? string.Empty).Length,
            changeTime
        };
    }
    #endregion
}
