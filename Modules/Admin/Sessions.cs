using Microsoft.AspNetCore.Http;
using Newtonsoft.Json;
using Shared;
using Shared.Models.Base;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Admin;

/// <summary>
/// Who is signed in. The password is the server's own one (the file «passwd»). The browser gets a random token, and only
/// its hash is stored here, together with a mark of the password it was given for: a new password ends every session.
/// </summary>
public static class Sessions
{
    public const string Cookie = "mx_admin";
    const int maxFailures = 5;
    static readonly TimeSpan pause = TimeSpan.FromMinutes(15);

    public sealed class Session
    {
        public string token, password, agent;
        public long created, seen;
    }

    static readonly object sync = new();
    static readonly ConcurrentDictionary<string, (int count, DateTime last)> failures = new();
    static List<Session> list;
    static DateTime passwordRead;

    static string FilePath => Path.Combine(ModInit.Folder, "sessions.json");
    static long Now => DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    static string Sha(string s) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(s ?? ""))).ToLowerInvariant();
    static string PasswordMark => Sha("mx-admin:" + CoreInit.rootPasswd)[..16];

    #region password
    /// <summary>«install.sh --new-password» rewrites the file while the server is running.</summary>
    static void RefreshPassword()
    {
        try
        {
            var changed = File.GetLastWriteTimeUtc("passwd");
            if (changed == passwordRead)
                return;

            string fresh = Regex.Replace(File.ReadAllText("passwd"), @"\s+", "");
            if (fresh.Length > 0)
                CoreInit.rootPasswd = fresh;
            passwordRead = changed;
        }
        catch { }
    }

    static bool IsPassword(string given)
        => !string.IsNullOrEmpty(CoreInit.rootPasswd)
            && CryptographicOperations.FixedTimeEquals(
                SHA256.HashData(Encoding.UTF8.GetBytes(given ?? "")),
                SHA256.HashData(Encoding.UTF8.GetBytes(CoreInit.rootPasswd)));

    /// <summary>null when changed, otherwise what is wrong.</summary>
    public static string ChangePassword(HttpContext ctx, string current, string next)
    {
        string wait = Blocked(ctx);
        if (wait != null)
            return wait;
        if (!IsPassword(current))
        {
            Failed(ctx);
            return "wrong";
        }
        // the start of the server drops every space from the file; the header it is sent in takes ASCII only
        if (next == null || next.Length < 12 || next.Length > 128 || next.Any(c => c <= ' ' || c > '~'))
            return "weak";

        lock (sync)
        {
            var mine = Find(ctx);   // by the old password
            File.WriteAllText("passwd", next);
            CoreInit.rootPasswd = next;
            passwordRead = File.GetLastWriteTimeUtc("passwd");

            list.RemoveAll(i => i != mine);
            if (mine != null)
                mine.password = PasswordMark;
            Save();
        }
        return null;
    }
    #endregion

    #region sign-in
    static string Ip(HttpContext ctx) => ctx.Features.Get<RequestModel>()?.IP ?? ctx.Connection.RemoteIpAddress?.ToString() ?? "";

    static string Blocked(HttpContext ctx)
        => failures.TryGetValue(Ip(ctx), out var f) && f.count >= maxFailures && DateTime.UtcNow - f.last < pause ? "wait" : null;

    static void Failed(HttpContext ctx)
    {
        foreach (var old in failures.Where(i => DateTime.UtcNow - i.Value.last > pause))
            failures.TryRemove(old.Key, out _);
        failures.AddOrUpdate(Ip(ctx), (1, DateTime.UtcNow), (_, f) => (f.count + 1, DateTime.UtcNow));
    }

    /// <summary>What went wrong, or null and the key of the page.</summary>
    public static (string problem, string key) SignIn(HttpContext ctx, string password)
    {
        RefreshPassword();

        string wait = Blocked(ctx);
        if (wait != null)
            return (wait, null);
        if (!IsPassword(password))
        {
            Failed(ctx);
            return ("wrong", null);
        }

        failures.TryRemove(Ip(ctx), out _);
        string token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        lock (sync)
        {
            Read();
            list.Add(new Session { token = Sha(token), password = PasswordMark, agent = Agent(ctx.Request.Headers.UserAgent), created = Now, seen = Now });
            while (list.Count > 50)
                list.RemoveAt(0);
            Save();
        }
        Give(ctx, token);
        return (null, KeyOf(token));
    }

    public static void SignOut(HttpContext ctx)
    {
        lock (sync)
        {
            var mine = Find(ctx);
            if (mine != null) { list.Remove(mine); Save(); }
        }
        ctx.Response.Cookies.Delete(Cookie, Options(ctx, TimeSpan.Zero));
    }

    public static void SignOutOthers(HttpContext ctx)
    {
        lock (sync)
        {
            var mine = Find(ctx);
            list.RemoveAll(i => i != mine);
            Save();
        }
    }

    public static bool IsIn(HttpContext ctx)
    {
        RefreshPassword();
        lock (sync)
        {
            var mine = Find(ctx);
            if (mine == null)
                return false;

            // the term slides, but the file is not rewritten on every request
            if (Now - mine.seen > 3600)
            {
                mine.seen = Now;
                Save();
                Give(ctx, ctx.Request.Cookies[Cookie]);
            }
            return true;
        }
    }

    public static object List(HttpContext ctx)
    {
        lock (sync)
        {
            var mine = Find(ctx);
            return list.OrderByDescending(i => i.seen).Select(i => new { i.agent, i.created, i.seen, current = i == mine }).ToList();
        }
    }

    /// <summary>
    /// The second half of the sign-in. Lampa's plugins are other people's scripts, and they run on this very address, so
    /// the cookie alone would let any of them use the panel in the admin's browser. This key is made from the cookie
    /// (which scripts cannot read) and is written only into the panel's own page when a person opens it.
    /// </summary>
    public static string PageKey(HttpContext ctx) => KeyOf(ctx.Request.Cookies[Cookie]);
    static string KeyOf(string token) => string.IsNullOrEmpty(token) ? null : Sha("mx-page:" + token)[..32];

    public static bool HasPageKey(HttpContext ctx)
    {
        string key = PageKey(ctx), given = ctx.Request.Headers["X-Admin"].ToString();
        return key != null && CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(given), Encoding.ASCII.GetBytes(key));
    }

    static Session Find(HttpContext ctx)
    {
        Read();
        string token = ctx.Request.Cookies[Cookie];
        if (string.IsNullOrEmpty(token) || token.Length != 64)
            return null;

        long oldest = Now - Math.Clamp(ModInit.conf.session_days, 1, 365) * 86400L;
        string hash = Sha(token), mark = PasswordMark;
        return list.FirstOrDefault(i => i.token == hash && i.password == mark && i.seen > oldest);
    }

    static void Give(HttpContext ctx, string token)
        => ctx.Response.Cookies.Append(Cookie, token, Options(ctx, TimeSpan.FromDays(Math.Clamp(ModInit.conf.session_days, 1, 365))));

    static CookieOptions Options(HttpContext ctx, TimeSpan age) => new()
    {
        HttpOnly = true,
        SameSite = SameSiteMode.Strict,
        Path = "/admin",
        MaxAge = age,
        IsEssential = true,
        // nginx in front of us speaks https to the browser and http to us
        Secure = ctx.Request.IsHttps || ctx.Request.Headers["X-Forwarded-Proto"].ToString() == "https"
    };

    static string Agent(string ua)
    {
        ua ??= "";
        string Pick(params (string mark, string name)[] all) => all.FirstOrDefault(i => ua.Contains(i.mark, StringComparison.OrdinalIgnoreCase)).name;
        string browser = Pick(("YaBrowser", "Яндекс Браузер"), ("Edg", "Edge"), ("OPR", "Opera"), ("Firefox", "Firefox"), ("Chrome", "Chrome"), ("Safari", "Safari")) ?? "Браузер";
        string system = Pick(("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"), ("Windows", "Windows"), ("Mac OS", "macOS"), ("Linux", "Linux"));
        return system == null ? browser : $"{browser}, {system}";
    }
    #endregion

    #region the file
    static void Read()
    {
        if (list != null)
            return;
        try { list = JsonConvert.DeserializeObject<List<Session>>(File.ReadAllText(FilePath)); } catch { }
        list ??= new List<Session>();
    }

    static void Save()
    {
        string tmp = FilePath + ".tmp";
        File.WriteAllText(tmp, JsonConvert.SerializeObject(list));
        if (!OperatingSystem.IsWindows())
            File.SetUnixFileMode(tmp, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        File.Move(tmp, FilePath, true);
    }
    #endregion
}
