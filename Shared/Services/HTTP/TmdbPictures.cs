using Shared.Models.Base;
using System.Collections.Concurrent;
using System.Net;
using System.Net.Http;
using System.Threading;

namespace Shared.Services;

/// <summary>
/// A TMDB picture from the first source that gives it whole. Every source keeps the same /t/p/... paths. One that is
/// down, answers with an error or stops halfway (some providers freeze a connection after ~16 KB) rests for a while:
/// the next pictures go past it at once, and it is tried again aside, with nobody waiting for it.
/// </summary>
public static class TmdbPictures
{
    /// <summary>The official host and its public mirrors, asked when the chosen one fails.</summary>
    public static readonly IReadOnlyList<string> Known =
    [
        "https://image.tmdb.org",
        "https://imagetmdb.com",
        "https://imagetmdb.cub.black",
        "https://nl.imagetmdb.com"
    ];

    /// <param name="address">What comes before the picture's path.</param>
    /// <param name="key">For a relay: its secret. The picture's whole address is appended to the relay's, encoded.</param>
    public sealed record Source(string address, string key = null, string origin = null)
    {
        public string Url(string path) => key == null
            ? $"{address}/{path}"
            : address + Uri.EscapeDataString($"{origin}/{path}");
    }

    // an old browser, and webp not named: TMDB answers with jpeg, which every TV can show
    static readonly IReadOnlyList<HeadersModel> headers = HeadersModel.Init(
        ("Accept", "image/jpeg,image/png,image/*;q=0.8,*/*;q=0.5"),
        ("User-Agent", "Mozilla/5.0 (Windows NT 6.2; WOW64) AppleWebKit/534.57.2 (KHTML, like Gecko) Version/5.1.7 Safari/534.57.2")
    );

    /// <summary>No answer and no next piece for this long: the source is down.</summary>
    static readonly TimeSpan silence = TimeSpan.FromSeconds(4);
    const long rest = 3 * 60_000;

    /// <summary>The sources that failed, and when each is to be tried again.</summary>
    static readonly ConcurrentDictionary<string, long> resting = new(StringComparer.OrdinalIgnoreCase);

    public static Task<(byte[] bytes, string type)> Get(string path, IEnumerable<string> addresses, WebProxy proxy = null)
        => Get(path, addresses.Select(i => new Source(i?.TrimEnd('/'))), proxy);

    /// <returns>The whole picture, or null when no source has it.</returns>
    public static async Task<(byte[] bytes, string type)> Get(string path, IEnumerable<Source> sources, WebProxy proxy = null, int timeoutSeconds = 20)
    {
        path = path.TrimStart('/');
        var all = sources.Where(i => !string.IsNullOrWhiteSpace(i.address)).DistinctBy(i => i.address.ToLowerInvariant()).ToList();
        var chosen = all.Find(i => !resting.ContainsKey(i.address));

        // the ones before it rest: when the time is up, they are tried aside
        long now = Environment.TickCount64;
        foreach (var source in all.TakeWhile(i => i != chosen))
        {
            if (resting.TryGetValue(source.address, out long until) && until <= now && resting.TryUpdate(source.address, now + rest, until))
                _ = Fetch(source, path, proxy, timeoutSeconds);
        }

        int no = 0;   // how many said there is no such picture

        if (chosen != null)
        {
            var got = await Fetch(chosen, path, proxy, timeoutSeconds).ConfigureAwait(false);
            if (got.bytes?.Length > 0)
                return got;
            if (got.bytes != null)
                no++;
        }

        // it failed or hasn't got this one: all the others at once, the first whole picture is taken
        var tries = all.Where(i => i != chosen).Select(i => Fetch(i, path, proxy, timeoutSeconds)).ToList();
        while (tries.Count > 0 && no < 3)   // three are enough: the silent ones aren't waited for
        {
            var first = await Task.WhenAny(tries).ConfigureAwait(false);
            tries.Remove(first);

            var got = await first.ConfigureAwait(false);
            if (got.bytes?.Length > 0)
                return got;
            if (got.bytes != null)
                no++;
        }

        return default;
    }

    /// <returns>The picture; empty: this source has no such picture; null: it failed.</returns>
    static async Task<(byte[] bytes, string type)> Fetch(Source source, string path, WebProxy proxy, int timeoutSeconds)
    {
        string url = source.Url(path);
        long until = Environment.TickCount64 + timeoutSeconds * 1000L;

        HttpClient client = null;
        bool own = false;

        try
        {
            client = FriendlyHttp.MessageClient("base", Http.HandlerOrNull(url, proxy), out own, 50_000_000);

            using var limit = new CancellationTokenSource(silence);
            using var req = new HttpRequestMessage(HttpMethod.Get, url) { Version = HttpVersion.Version11 };
            Http.DefaultRequestHeaders(url, req, null, null, headers);
            if (source.key != null)
                req.Headers.TryAddWithoutValidation("x-cors-api-key", source.key);

            using var res = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, limit.Token).ConfigureAwait(false);

            // it works, but has no such picture (403 is another thing: some of TMDB's addresses refuse whole countries)
            if (res.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone)
                return ([], null);

            string type = res.Content.Headers.ContentType?.MediaType;
            if (res.StatusCode != HttpStatusCode.OK || type?.StartsWith("text/", StringComparison.OrdinalIgnoreCase) == true)
                return Failed(source, $"{(int)res.StatusCode} {type}");

            using var body = await res.Content.ReadAsStreamAsync(limit.Token).ConfigureAwait(false);
            using var ms = new MemoryStream();
            var buffer = new byte[32 * 1024];
            int read;

            while (true)
            {
                limit.CancelAfter(silence);   // the time counts from the last piece
                if ((read = await body.ReadAsync(buffer, limit.Token).ConfigureAwait(false)) == 0)
                    break;

                ms.Write(buffer, 0, read);
                if (Environment.TickCount64 > until)
                    return Failed(source, "too slow");
            }

            if (ms.Length == 0 || ms.Length < (res.Content.Headers.ContentLength ?? 0))
                return Failed(source, "cut");

            if (resting.TryRemove(source.address, out _))
                Serilog.Log.Warning("Pictures: {Source} answers again", source.address);

            return (ms.ToArray(), type);
        }
        catch (Exception ex)
        {
            return Failed(source, ex is OperationCanceledException ? "silent" : ex.GetBaseException().Message);
        }
        finally
        {
            if (own)
                client?.Dispose();
        }
    }

    static (byte[] bytes, string type) Failed(Source source, string why)
    {
        if (resting.TryAdd(source.address, Environment.TickCount64 + rest))
            Serilog.Log.Warning("Pictures: {Source} rests, {Why}", source.address, why);

        return default;
    }
}
