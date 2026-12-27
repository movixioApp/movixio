using Newtonsoft.Json.Linq;
using System;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading.Tasks;

namespace Admin;

/// <summary>
/// A newer version and how it gets here. A container cannot replace itself, and giving it Docker would give the whole
/// server to anyone who breaks into the panel. So the panel only leaves a note, and a small service of the installer
/// (movixio-control) runs «install.sh --update» on the host. The note carries nothing but one known word.
/// </summary>
public static class Updates
{
    static string Control => Environment.GetEnvironmentVariable("MOVIXIO_CONTROL");
    static string Note => Path.Combine(Control, "ask", "request");
    static string StateFile => Path.Combine(Control, "state", "state.json");

    public static bool Automatic => !string.IsNullOrEmpty(Control) && Directory.Exists(Path.Combine(Control, "ask"));

    /// <summary>The commit this copy was built from; Core shows the same at /version.</summary>
    public static string Current { get; } = AppDomain.CurrentDomain.GetAssemblies().FirstOrDefault(a => a.GetName().Name == "Core")
        ?.GetType("Core.VersionInfo")?.GetProperty("GitSha")?.GetValue(null) as string ?? "";

    /// <summary>What the service has written: running, done or failed.</summary>
    static (string now, string step, long at) Read()
    {
        try
        {
            if (Automatic && File.Exists(StateFile))
            {
                var j = JObject.Parse(File.ReadAllText(StateFile));
                string now = j["state"]?.ToString(), step = j["step"]?.ToString();
                long at = j["at"]?.Value<long>() ?? 0;
                // the server was switched off in the middle: the page must not wait for ever
                return now == "running" && DateTimeOffset.UtcNow.ToUnixTimeSeconds() - at > 2 * 3600 ? ("failed", "обновление прервалось", at) : (now, step, at);
            }
        }
        catch { }
        return default;
    }

    public static object State()
    {
        var (now, step, at) = Read();
        bool waiting = Automatic && File.Exists(Note);

        // nobody has taken the note
        if (waiting && DateTime.UtcNow - File.GetLastWriteTimeUtc(Note) > TimeSpan.FromMinutes(3))
        {
            try { File.Delete(Note); } catch { }
            (waiting, silent) = (false, DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        }
        if (silent > at)
            (now, step, at) = ("failed", "служба обновления на сервере не отвечает", silent);

        return new { current = Current, automatic = Automatic, waiting, state = now, step, at, command = ByHand };
    }

    static long silent;

    /// <summary>The installer is downloaded again: an old one does not know what a new version needs.</summary>
    static string ByHand => $"curl -fsSL https://raw.githubusercontent.com/{ModInit.conf.repo}/main/install.sh -o install.sh && sudo bash install.sh --update";

    public static bool Ask()
    {
        if (!Automatic || File.Exists(Note) || Read().now == "running")
            return false;
        silent = 0;
        File.WriteAllText(Note, "update");
        return true;
    }

    /// <summary>Asked only when the admin presses the button: the server tells nobody about itself on its own.</summary>
    public static async Task<object> Check()
    {
        try
        {
            using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
            client.DefaultRequestHeaders.UserAgent.ParseAdd("movixio-server");

            string[] image = ModInit.conf.image.Split(':');
            string registry = $"https://ghcr.io/v2/{image[0]}";
            string token = JObject.Parse(await client.GetStringAsync($"https://ghcr.io/token?scope=repository:{image[0]}:pull"))["token"].ToString();

            async Task<JObject> Get(string address)
            {
                var ask = new HttpRequestMessage(HttpMethod.Get, address);
                ask.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                foreach (string type in new[] { "application/vnd.oci.image.index.v1+json", "application/vnd.oci.image.manifest.v1+json",
                    "application/vnd.docker.distribution.manifest.list.v2+json", "application/vnd.docker.distribution.manifest.v2+json" })
                    ask.Headers.Accept.ParseAdd(type);
                using var answer = await client.SendAsync(ask);
                answer.EnsureSuccessStatusCode();
                return JObject.Parse(await answer.Content.ReadAsStringAsync());
            }

            var manifest = await Get($"{registry}/manifests/{image[1]}");
            if (manifest["manifests"] is JArray list)
                manifest = await Get($"{registry}/manifests/{list.First(i => i["platform"]?["architecture"]?.ToString() is "amd64" or "arm64")["digest"]}");
            var about = await Get($"{registry}/blobs/{manifest["config"]["digest"]}");

            string latest = about["config"]?["Labels"]?["org.opencontainers.image.revision"]?.ToString() ?? "";
            // our own mark is short, and a private build has none that the repository knows
            bool same = Current.Length >= 7 && latest.StartsWith(Current, StringComparison.OrdinalIgnoreCase);

            return new
            {
                ok = true,
                latest = latest.Length > 7 ? latest[..7] : latest,
                same,
                built = about["created"]?.ToObject<DateTime>().ToString("o"),
                changes = same ? [] : await Changes(client, latest)
            };
        }
        catch (Exception ex)
        {
            return new { ok = false, error = ex is HttpRequestException or TaskCanceledException ? "unreachable" : "format" };
        }
    }

    /// <summary>Lines of CHANGELOG.md that were not there in the version we run.</summary>
    static async Task<string[]> Changes(HttpClient client, string latest)
    {
        async Task<string[]> Lines(string commit)
        {
            try
            {
                string text = await client.GetStringAsync($"https://raw.githubusercontent.com/{ModInit.conf.repo}/{commit}/CHANGELOG.md");
                return text.Split('\n').Select(i => i.Trim()).Where(i => i.StartsWith("- ")).Select(i => i[2..]).ToArray();
            }
            catch { return null; }
        }

        var fresh = await Lines(latest);
        var known = Current.Length >= 7 ? await Lines(Current) : null;
        if (fresh == null)
            return [];
        return (known == null ? fresh.Take(15) : fresh.Except(known).Take(60)).ToArray();
    }
}
