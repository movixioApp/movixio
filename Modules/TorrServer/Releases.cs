using System;
using System.Collections.Concurrent;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace TorrServer;

/// <summary>
/// The releases opened here, by hash. TorrServer lets one go while somebody still watches it: it was restarted, another
/// viewer of the same release closed the player, it stood idle on a long pause. The stream's link has only the bare
/// hash, and by that alone TorrServer finds the release again slowly or not at all: here it gets the magnet it was first
/// added with, before the stream is asked for. Kept in memory only.
/// </summary>
public static class Releases
{
    sealed class Release
    {
        /// <summary>The body of the "add" request.</summary>
        public string Add;
        public DateTime Seen;
        /// <summary>TorrServer had it then.</summary>
        public DateTime Alive;
        public readonly SemaphoreSlim Gate = new(1, 1);
    }

    const int Max = 2000;
    static readonly TimeSpan aliveFor = TimeSpan.FromSeconds(20);
    static readonly ConcurrentDictionary<string, Release> known = new(StringComparer.OrdinalIgnoreCase);
    static readonly Regex magnetHash = new("urn:btih:([0-9a-f]{40})(?![0-9a-z])", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly Regex linkHash = new("^[0-9a-f]{40}$", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly Regex pathHash = new("^/(?:gst|play)/([0-9a-f]{40})(?:/|$)", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    public static int Count => known.Count;

    /// <summary>The "add" request of a remembered release, or null.</summary>
    public static string Added(string hash) => known.TryGetValue(hash, out var release) ? release.Add : null;

    /// <summary>A POST /torrents went by: a release added with its magnet is remembered, one that is let go is asked about again.</summary>
    /// <param name="there">TorrServer has it now.</param>
    public static void Remember(string body, bool there = true)
    {
        if (string.IsNullOrEmpty(body) || body.Length > 64 * 1024)
            return;

        try
        {
            using var json = JsonDocument.Parse(body);
            var root = json.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
                return;

            string action = Text(root, "action", 16);
            if (action is "drop" or "rem" && known.TryGetValue(Text(root, "hash", 64), out var gone))
                gone.Alive = default;
            if (action != "add")
                return;

            string link = Text(root, "link", 8192);
            var hash = magnetHash.Match(link);
            if (!hash.Success)
                return;

            string key = hash.Groups[1].Value;
            // the same release by its bare hash (a card opened from «Мои торренты») does not take the trackers away
            if (known.TryGetValue(key, out var old) && !link.Contains("&tr=", StringComparison.OrdinalIgnoreCase) && old.Add.Contains("tr=", StringComparison.OrdinalIgnoreCase))
            {
                old.Seen = DateTime.UtcNow;
                return;
            }

            var add = new JsonObject
            {
                ["action"] = "add",
                ["link"] = link,
                ["title"] = Text(root, "title", 300),
                ["poster"] = Text(root, "poster", 500),
                ["category"] = Text(root, "category", 16),
                ["save_to_db"] = false
            };

            known[key] = new Release { Add = add.ToJsonString(), Seen = DateTime.UtcNow, Alive = there ? DateTime.UtcNow : default };
            if (known.Count > Max)
                foreach (var stale in known.OrderBy(i => i.Value.Seen).Take(Max / 10).ToArray())
                    known.TryRemove(stale.Key, out _);
        }
        catch (JsonException) { }
    }

    static string Text(JsonElement root, string name, int max)
    {
        string value = root.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() ?? "" : "";
        return value.Length > max ? value[..max] : value;
    }

    /// <summary>The release a stream request is about; null when it names none.</summary>
    public static string HashOf(string path, string link)
    {
        if (path.StartsWith("/stream", StringComparison.OrdinalIgnoreCase))
        {
            if (string.IsNullOrEmpty(link))
                return null;
            if (linkHash.IsMatch(link))
                return link;
            var magnet = magnetHash.Match(link);
            return magnet.Success ? magnet.Groups[1].Value : null;
        }

        var inPath = pathHash.Match(path);
        return inPath.Success ? inPath.Groups[1].Value : null;
    }

    /// <summary>TorrServer did not answer at all: it is starting again, with none of its releases.</summary>
    public static void Forgotten()
    {
        foreach (var release in known.Values)
            release.Alive = default;
    }

    /// <summary>Before a stream: a remembered release that TorrServer no longer has is added again.</summary>
    /// <returns>true: it was added again now.</returns>
    public static async Task<bool> Ensure(string hash, HttpClient torrserver, CancellationToken token)
    {
        if (hash == null || !known.TryGetValue(hash, out var release))
            return false;

        release.Seen = DateTime.UtcNow;
        if (DateTime.UtcNow - release.Alive < aliveFor)
            return false;

        await release.Gate.WaitAsync(token).ConfigureAwait(false);
        try
        {
            // the player asks for several pieces at once: the first one did this
            if (DateTime.UtcNow - release.Alive < aliveFor)
                return false;

            using var limit = CancellationTokenSource.CreateLinkedTokenSource(token);
            limit.CancelAfter(TimeSpan.FromSeconds(10));

            using (var get = Json(new JsonObject { ["action"] = "get", ["hash"] = hash.ToLowerInvariant() }.ToJsonString()))
            using (var answer = await torrserver.PostAsync("/torrents", get, limit.Token).ConfigureAwait(false))
            {
                if (answer.StatusCode != HttpStatusCode.NotFound)
                {
                    if (answer.IsSuccessStatusCode)
                        release.Alive = DateTime.UtcNow;
                    return false;
                }
            }

            using (var add = Json(release.Add))
            using (var answer = await torrserver.PostAsync("/torrents", add, limit.Token).ConfigureAwait(false))
            {
                if (!answer.IsSuccessStatusCode)
                    return false;
            }

            release.Alive = DateTime.UtcNow;
            Serilog.Log.Information("TorrServer: a release that is being watched was gone, added again");
            return true;
        }
        catch (Exception ex) when (ex is HttpRequestException || (ex is OperationCanceledException && !token.IsCancellationRequested))
        {
            return false; // the stream request says what is wrong
        }
        finally
        {
            release.Gate.Release();
        }
    }

    static StringContent Json(string body) => new(body, Encoding.UTF8, "application/json");
}
