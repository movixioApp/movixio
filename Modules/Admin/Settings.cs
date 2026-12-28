using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Shared;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace Admin;

/// <summary>
/// The settings the installer asks about, the cache terms and the online sources. Only what is listed here can be
/// changed; everything else in init.conf stays as it was. Keys and passwords are written but never shown again.
/// The server re-reads init.conf by itself within a second; what needs a restart is marked.
/// </summary>
public static class Settings
{
    const string InitFile = "init.conf";
    static readonly SemaphoreSlim gate = new(1, 1);

    #region the list
    enum Kind { Flag, Number, Text, Secret }

    /// <param name="off">Zero is allowed below the lowest number: «not at all», or «no limit».</param>
    sealed record Option(string id, string path, Kind kind, Regex shape = null, int min = 0, int max = 0, bool off = false, bool restart = false);

    static readonly Regex host = new(@"^[a-z0-9.-]+(:\d{2,5})?$", RegexOptions.IgnoreCase);
    static readonly Regex url = new(@"^https?://[a-z0-9.-]+(:\d{2,5})?(/[a-z0-9._/-]*)?$", RegexOptions.IgnoreCase);
    static readonly Regex proxy = new(@"^(socks5|http)://[a-z0-9.-]+:\d{2,5}$", RegexOptions.IgnoreCase);

    static readonly Option[] options =
    [
        new("tmdbKey", "tmdb.api_key", Kind.Secret, new Regex("^[0-9a-f]{32}$")),
        new("tmdbHost", "tmdb.apihost", Kind.Text, host),
        new("images", "imgproxy.fallback", Kind.Text, url),
        new("telegram", "UserAccount.telegram.enable", Kind.Flag, restart: true),
        new("telegramToken", "UserAccount.telegram.token", Kind.Secret, new Regex("^[0-9]{6,12}:[A-Za-z0-9_-]{30,}$"), restart: true),
        new("telegramProxy", "UserAccount.telegram.proxy", Kind.Text, proxy, restart: true),
        new("requireLogin", "UserAccount.require_login", Kind.Flag),
        new("adult", "LampaWeb.initPlugins.sisi", Kind.Flag, restart: true),
        new("respectBlocked", "LampaWeb.respect_blocked", Kind.Flag),
        new("transcoding", "Abr.enable", Kind.Flag),
        new("diagnostics", "Diagnostics.enable", Kind.Flag),
        // minutes
        new("cacheCatalog", "tmdb.cache_api", Kind.Number, min: 10, max: 60 * 24 * 30, off: true),
        new("cacheLists", "cub.cache_api", Kind.Number, min: 10, max: 60 * 24 * 30, off: true),
        new("cacheImages", "imgproxy.cache_time", Kind.Number, min: 60 * 24, max: 60 * 24 * 365, off: true),
        // megabytes
        new("cacheImagesMax", "imgproxy.cache_max_mb", Kind.Number, min: 100, max: 10_000_000, off: true),
        // gigabytes
        new("resumeSpace", "TorrServer.resume.gb", Kind.Number, min: 1, max: 10_000, off: true),
        new("resumeDays", "TorrServer.resume.days", Kind.Number, min: 1, max: 365),
        new("marks", "introskip.enable", Kind.Flag),
        new("marksRefresh", "introskip.refresh_days", Kind.Number, min: 1, max: 3650),
        new("marksEmpty", "introskip.recheck_empty_hours", Kind.Number, min: 1, max: 24 * 90),
        new("keepPositions", "Admin.keep_positions", Kind.Number, min: 30, max: 3650, off: true),
        new("keepStatistics", "Admin.keep_days", Kind.Number, min: 7, max: 400)
    ];

    static readonly string[] adultModules = ["SISI", "Adult", "NextHUB"];
    #endregion

    #region reading
    static Dictionary<string, string> atStart = new();

    public static void Start() => atStart = RestartValues();

    /// <summary>What init.conf says about the settings that are read only at the start.</summary>
    static Dictionary<string, string> RestartValues()
    {
        JObject root;
        try { root = Read(); } catch { root = new JObject(); }
        var now = options.Where(i => i.restart).ToDictionary(i => i.id, i => Find(root, i.path)?.ToString() ?? "");
        now["modules"] = string.Join(',', Skip(root).OrderBy(i => i, StringComparer.Ordinal));
        return now;
    }

    public static bool NeedsRestart => RestartValues().Any(i => atStart.GetValueOrDefault(i.Key) != i.Value);

    static JObject Effective => CoreInit.CurrentConf ?? new JObject();

    static JToken Find(JObject root, string path)
    {
        JToken at = root;
        foreach (string name in path.Split('.'))
            at = (at as JObject)?.GetValue(name, StringComparison.OrdinalIgnoreCase);
        return at;
    }

    static IEnumerable<string> Skip(JObject root)
        => (Find(root, "BaseModule.SkipModules") as JArray)?.Select(i => i.ToString()) ?? [];

    static object Hidden(string value)
        => new { set = !string.IsNullOrEmpty(value), tail = value?.Length >= 12 ? value[^4..] : null };

    public static object State()
    {
        var values = new Dictionary<string, object>();
        foreach (var o in options)
        {
            var v = Find(Effective, o.path);
            values[o.id] = o.kind switch
            {
                Kind.Flag => v?.Type == JTokenType.Boolean && v.Value<bool>(),
                Kind.Number => v?.Type == JTokenType.Integer ? v.Value<int>() : 0,
                Kind.Secret => Hidden(v?.ToString()),
                _ => v?.ToString() ?? ""
            };
        }

        bool Has(string module) => CoreInit.modules.Any(i => i.name == module);
        if ((bool)values["adult"] && CoreInit.conf.BaseModule.SkipModules?.Contains("SISI") == true)
            values["adult"] = false;

        values["warm"] = (Find(Effective, "imgproxy.warm_hosts") as JArray)?.FirstOrDefault()?.ToString() ?? "";

        return new
        {
            values,
            bot = Find(Effective, "UserAccount.telegram.bot")?.ToString(),
            // switching on needs a part that only the installer can add
            can = new { transcoding = Has("Abr"), telegram = Has("UserAccount"), diagnostics = Has("Diagnostics"), images = Has("ImgProxy"), marks = Has("TimeCode"), resume = Has("TorrServer"), adult = Directory.Exists("module/SISI") },
            port = CoreInit.conf.listen.port,
            restart = NeedsRestart
        };
    }
    #endregion

    #region writing
    static JObject Read()
    {
        if (!File.Exists(InitFile))
            return new JObject();

        string text = File.ReadAllText(InitFile);
        if (!text.TrimStart().StartsWith('{'))   // the server accepts it without the outer braces too
            text = "{" + text + "}";
        return JObject.Parse(text);
    }

    /// <summary>Empty is «as it was by default». Without the cast a string of null would be written as null.</summary>
    static JToken OrDefault(string text) => text == "" ? (JToken)null : text;

    static void Put(JObject root, string path, JToken value)
    {
        string[] names = path.Split('.');
        var at = root;
        foreach (string name in names[..^1])
        {
            var p = at.Property(name, StringComparison.OrdinalIgnoreCase);
            if (p?.Value is JObject inner) { at = inner; continue; }
            p?.Remove();
            at[name] = inner = new JObject();
            at = inner;
        }

        at.Property(names[^1], StringComparison.OrdinalIgnoreCase)?.Remove();
        if (value != null)   // null: back to the default
            at[names[^1]] = value;
    }

    /// <summary>In place: in Docker init.conf is a single mounted file and cannot be replaced by another one.</summary>
    static async Task Write(Action<JObject> change)
    {
        var root = Read();
        change(root);

        const string folder = "database/backup/init";
        Directory.CreateDirectory(folder);
        if (File.Exists(InitFile))
            File.Copy(InitFile, Path.Combine(folder, $"panel-{DateTime.UtcNow:yyyyMMdd-HHmmss-fff}.conf"), true);
        foreach (string old in Directory.GetFiles(folder, "panel-*.conf").OrderDescending().Skip(20))
            File.Delete(old);

        string was = CoreInit.conf.guid;
        File.WriteAllText(InitFile, root.ToString(Formatting.Indented), new UTF8Encoding(false));

        // answer with what the server really took
        for (int i = 0; i < 40 && CoreInit.conf.guid == was; i++)
            await Task.Delay(100);
        await Task.Delay(200);   // the modules re-read their parts right after
    }

    /// <summary>Errors by the id of the setting; nothing is written while there is at least one.</summary>
    public static async Task<Dictionary<string, string>> Save(JObject given)
    {
        var errors = new Dictionary<string, string>();
        var changes = new List<(string path, JToken value)>();
        await gate.WaitAsync();
        try
        {
            // the main page is prepared for one address: the one the panel was opened at; «» stops it
            if (given.GetValue("warm") is JToken warm)
            {
                given.Remove("warm");
                string at = warm.ToString().TrimEnd('/');
                if (at != "" && !(url.IsMatch(at) && await Reaches(at)))
                    errors["warm"] = "unreachable";
                changes.Add(("imgproxy.warm_hosts", at == "" ? new JArray() : new JArray(at)));
            }

            foreach (var p in given.Properties())
            {
                var o = options.FirstOrDefault(i => i.id == p.Name);
                if (o == null) { errors[p.Name] = "unknown"; continue; }

                string text = p.Value.Type == JTokenType.String ? p.Value.ToString().Trim() : null;
                switch (o.kind)
                {
                    case Kind.Flag when p.Value.Type == JTokenType.Boolean:
                        changes.Add((o.path, p.Value));
                        break;
                    case Kind.Number when p.Value.Type == JTokenType.Integer && (((long)p.Value >= o.min && (long)p.Value <= o.max) || (o.off && (long)p.Value == 0)):
                        changes.Add((o.path, p.Value));
                        break;
                    case Kind.Text or Kind.Secret when text != null && (text == "" || o.shape.IsMatch(text)):
                        // an empty key is a decision («use the shared one»), an empty address is «as it was by default»
                        changes.Add((o.path, o.kind == Kind.Secret ? text : OrDefault(text.TrimEnd('/'))));
                        break;
                    default:
                        errors[o.id] = "format";
                        break;
                }
            }
            if (errors.Count > 0)
                return errors;

            JToken Next(string id) => given.GetValue(id);
            string Text(string id) => Next(id)?.ToString().Trim() is { Length: > 0 } v ? v : null;

            #region what goes together with a change
            if (Text("images") is string picture)
                changes.Add(("tmdb.imghost", Regex.Replace(picture.TrimEnd('/'), "^https?://", "")));

            bool telegram = Next("telegram")?.Value<bool>() ?? (Find(Effective, "UserAccount.telegram.enable")?.Value<bool>() ?? false);
            if (telegram && (Next("telegram") != null || Next("telegramToken") != null || Next("telegramProxy") != null))
            {
                string token = Next("telegramToken") != null ? Text("telegramToken") : Find(Effective, "UserAccount.telegram.token")?.ToString();
                string through = Next("telegramProxy") != null ? Text("telegramProxy") : Find(Effective, "UserAccount.telegram.proxy")?.ToString();
                if (string.IsNullOrEmpty(token))
                {
                    errors["telegramToken"] = "empty";
                    return errors;
                }

                var (bot, problem) = await Bot(token, through);
                if (bot == null)
                {
                    errors[problem == "token" ? "telegramToken" : "telegramProxy"] = problem;
                    return errors;
                }
                changes.Add(("UserAccount.telegram.bot", bot));
            }
            if (Next("telegram") != null)
                changes.Add(("LampaWeb.initPlugins.useraccount", telegram));

            if (Next("diagnostics")?.Value<bool>() == true && string.IsNullOrEmpty(Find(Effective, "Diagnostics.install_id")?.ToString()))
                changes.Add(("Diagnostics.install_id", Guid.NewGuid().ToString()));
            #endregion

            await Write(root =>
            {
                foreach (var (path, value) in changes)
                    Put(root, path, value);

                if (Next("adult") is JToken adult)
                {
                    var skip = Skip(root).Except(adultModules);
                    if (!adult.Value<bool>())
                        skip = skip.Concat(adultModules);
                    Put(root, "BaseModule.SkipModules", new JArray(skip.Distinct()));
                }
            });
            return errors;
        }
        finally { gate.Release(); }
    }
    #endregion

    #region sources
    static readonly Dictionary<string, string> places = new()
    {
        ["OnlineRUS"] = "ru", ["OnlineUKR"] = "ua", ["OnlineAnime"] = "anime", ["OnlineENG"] = "en", ["OnlineGEO"] = "ge", ["OnlinePaid"] = "paid"
    };

    static JObject seen;
    static Dictionary<string, string> keys = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>The name in the address («remux») → the name in init.conf («iRemux»), or null for an unknown one.</summary>
    public static string SourceKey(string name)
    {
        var conf = CoreInit.CurrentConf;
        if (conf != null && !ReferenceEquals(conf, seen))
        {
            var fresh = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var (key, s) in All())
            {
                fresh[key] = key;
                fresh[s["plugin"].ToString()] = key;
            }
            if (fresh.Count > 0) { keys = fresh; seen = conf; }
        }
        return keys.GetValueOrDefault(name);
    }

    static IEnumerable<(string key, JObject conf)> All()
        => Effective.Properties().ToList()
            .Where(p => p.Value is JObject s && s["plugin"]?.Type == JTokenType.String && s["enable"] != null)
            .Select(p => (p.Name, (JObject)p.Value));

    static string Place(string key)
    {
        string path = CoreInit.modules.FirstOrDefault(i => key.StartsWith(i.name, StringComparison.OrdinalIgnoreCase))?.path;   // FilmixTV is in Filmix
        return path == null ? "other" : places.GetValueOrDefault(Path.GetFileName(Path.GetDirectoryName(path.TrimEnd('/', '\\')) ?? ""), "other");
    }

    public static object Sources(string range)
    {
        var stats = Meter.Sources(range);
        return All().Select(i =>
        {
            string place = Place(i.key);
            string Value(string name) => i.conf[name]?.ToString();
            return new
            {
                id = i.key,
                name = Value("displayname") is { Length: > 0 } title ? title : i.key,
                place,
                enable = i.conf["enable"].Value<bool>(),
                host = Value("host") ?? "",
                proxy = i.conf["streamproxy"]?.Value<bool>() ?? false,
                account = place == "paid" ? new { login = Value("login") ?? "", passwd = Hidden(Value("passwd")), token = Hidden(Value("token")) } : null,
                stats = stats.GetValueOrDefault(i.key)
            };
        }).OrderBy(i => i.name, StringComparer.OrdinalIgnoreCase).ToList();
    }

    /// <summary>null when saved, otherwise the field that is wrong.</summary>
    public static async Task<string> SaveSource(JObject given)
    {
        string id = given["id"]?.ToString();
        if (id == null || !All().Any(i => i.key == id))
            return "id";

        var changes = new List<(string, JToken)>();
        foreach (var p in given.Properties())
        {
            string text = p.Value.Type == JTokenType.String ? p.Value.ToString().Trim() : null;
            switch (p.Name)
            {
                case "id": break;
                case "enable" when p.Value.Type == JTokenType.Boolean:
                    changes.Add(($"{id}.enable", p.Value));
                    if (CoreInit.conf.defaultOn == "enabled")   // this server reads the other word
                        changes.Add(($"{id}.enabled", p.Value));
                    break;
                case "proxy" when p.Value.Type == JTokenType.Boolean:
                    changes.Add(($"{id}.streamproxy", p.Value));
                    break;
                case "host" when text != null && (text == "" || url.IsMatch(text)):
                    changes.Add(($"{id}.host", OrDefault(text.TrimEnd('/'))));
                    break;
                case "login" or "passwd" or "token" when text != null && text.Length <= 500 && !text.Any(char.IsControl):
                    changes.Add(($"{id}.{p.Name}", OrDefault(text)));
                    break;
                default:
                    return p.Name;
            }
        }

        await gate.WaitAsync();
        try
        {
            await Write(root => { foreach (var (path, value) in changes) Put(root, path, value); });
            return null;
        }
        finally { gate.Release(); }
    }
    #endregion

    #region checks
    static HttpClient Client(string through, int seconds)
    {
        var handler = new SocketsHttpHandler { ConnectTimeout = TimeSpan.FromSeconds(seconds) };
        if (!string.IsNullOrEmpty(through))
            handler.Proxy = new WebProxy(through);
        return new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(seconds) };
    }

    /// <summary>This server can open itself at that address: behind some routers it cannot.</summary>
    static async Task<bool> Reaches(string at)
    {
        try
        {
            using var client = Client(null, 8);
            return (await client.GetStringAsync($"{at}/version?type=hash")).Length < 200;
        }
        catch { return false; }
    }

    static async Task<(string bot, string problem)> Bot(string token, string through)
    {
        try
        {
            using var client = Client(through, 12);
            using var answer = await client.GetAsync($"https://api.telegram.org/bot{token}/getMe");
            string name = answer.IsSuccessStatusCode ? JObject.Parse(await answer.Content.ReadAsStringAsync())["result"]?["username"]?.ToString() : null;
            return name == null ? (null, "token") : (name, null);
        }
        catch { return (null, "unreachable"); }
    }

    static async Task<object> Tmdb(string at, string key)
    {
        var clock = Stopwatch.StartNew();
        try
        {
            using var client = Client(null, 10);
            using var answer = await client.GetAsync($"https://{at}/3/configuration?api_key={key}");
            // 401 without a key of our own still means the address opens
            string state = answer.IsSuccessStatusCode || (answer.StatusCode == HttpStatusCode.Unauthorized && string.IsNullOrEmpty(key)) ? "ok"
                : answer.StatusCode == HttpStatusCode.Unauthorized ? "key" : "bad";
            return new { id = at, state, ms = clock.ElapsedMilliseconds };
        }
        catch { return new { id = at, state = "none", ms = 0L }; }
    }

    /// <summary>Some providers freeze a connection after the first 20 KB: small posters arrive and big pictures do not,
    /// so the test picture is a big one (94 KB) and has to arrive whole.</summary>
    static async Task<object> Picture(string at)
    {
        var clock = Stopwatch.StartNew();
        bool began = false;
        try
        {
            using var client = Client(null, 15);
            using var answer = await client.GetAsync($"{at}/t/p/w500/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg", HttpCompletionOption.ResponseHeadersRead);
            if (!answer.IsSuccessStatusCode)
                return new { id = at, state = "none", ms = 0L };
            began = true;
            using var body = await answer.Content.ReadAsStreamAsync();
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(15));
            var buffer = new byte[16384];
            while (await body.ReadAsync(buffer, limit.Token) > 0) { }
            return new { id = at, state = "ok", ms = clock.ElapsedMilliseconds };
        }
        catch { return new { id = at, state = began ? "cut" : "none", ms = 0L }; }
    }

    public static async Task<object> Check(JObject given)
    {
        string value = given["value"]?.ToString().Trim();
        switch (given["what"]?.ToString())
        {
            case "tmdb":
                string key = string.IsNullOrEmpty(value) ? Find(Effective, "tmdb.api_key")?.ToString() : value;
                var hosts = new[] { "api.themoviedb.org", "apitmdb.cub.black", Find(Effective, "tmdb.apihost")?.ToString() };
                return await Task.WhenAll(hosts.Where(i => !string.IsNullOrEmpty(i)).Distinct().Select(i => Tmdb(i, key)));

            case "images":
                var places = new List<string> { "https://image.tmdb.org", "https://imagetmdb.com", "https://imagetmdb.cub.black" };
                if (!string.IsNullOrEmpty(value) && url.IsMatch(value))
                    places.Add(value.TrimEnd('/'));
                return await Task.WhenAll(places.Distinct().Select(Picture));

            default:
                return null;
        }
    }
    #endregion
}
