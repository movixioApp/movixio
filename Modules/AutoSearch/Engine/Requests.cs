using System;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Text.Unicode;

namespace AutoSearch.Engine;

/// <summary>The HTTP side of the planner without ASP.NET: what a /autosearch request may ask and how the answer is
/// written. Controller.cs serves it in Lampac; tools/autosearch-tests serves the same thing for the browser tests.</summary>
public static class Requests
{
    public static readonly JsonSerializerOptions Json = new()
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        // Cyrillic stays as it is (the answers are mostly Russian words); <, >, & and quotes are still escaped
        Encoder = JavaScriptEncoder.Create(UnicodeRanges.BasicLatin, UnicodeRanges.Latin1Supplement, UnicodeRanges.Cyrillic, UnicodeRanges.GeneralPunctuation)
    };

    static readonly Regex IdRx = new(@"^\d{1,12}$", RegexOptions.Compiled);
    static readonly Regex KeyRx = new(@"^(movie:\d{1,12}|tv:\d{1,12}:\d{1,3})$", RegexOptions.Compiled);
    static readonly Regex HashRx = new(@"^[0-9a-f]{40}$", RegexOptions.Compiled);
    static readonly Regex LengthsRx = new(@"^\d{1,3}(,\d{1,3})*$", RegexOptions.Compiled);
    static readonly Regex PosterRx = new(@"^https?://", RegexOptions.Compiled);

    public static string Write(object o) => JsonSerializer.Serialize(o, o.GetType(), Json);

    public static bool ValidKey(string key) => !string.IsNullOrEmpty(key) && KeyRx.IsMatch(key);

    public static bool ValidHash(string hash) => !string.IsNullOrEmpty(hash) && HashRx.IsMatch(hash.ToLowerInvariant());

    public static string Tier(string tier) => tier != null && Array.IndexOf(Ranker.Tiers, tier) >= 0 ? tier : "";

    public static int Episode(int e) => Math.Clamp(e, 0, 5000);

    public static string Poster(string poster) => poster != null && poster.Length < 400 && PosterRx.IsMatch(poster) ? poster : "";

    /// <summary>The card a /autosearch/prepare names → what to look for, or the reason it cannot be looked for.</summary>
    public static Want Want(string id, string type, string title, string original_title, int year, int s, int e,
        int runtime, string eps, string lang, string voice, string tier, string studio, string like, out string error)
    {
        error = null;
        if (string.IsNullOrEmpty(id) || !IdRx.IsMatch(id) || (type != "movie" && type != "tv"))
        {
            error = "Нет карточки";
            return null;
        }
        if (string.IsNullOrWhiteSpace(title) && string.IsNullOrWhiteSpace(original_title))
        {
            error = "Нет названия";
            return null;
        }
        return new Want
        {
            Title = Cut(title),
            OriginalTitle = Cut(original_title),
            Year = year is > 1880 and < 2200 ? year : 0,
            Serial = type == "tv",
            Season = type == "tv" ? Math.Clamp(s, 1, 200) : 0,
            Episode = type == "tv" ? Math.Clamp(e, 1, 5000) : 0,
            Runtime = Math.Clamp(runtime, 0, 600),
            Eps = type == "tv" ? Lengths(eps) : Array.Empty<int>(),
            Voice = voice is "orig" or "any" ? voice : "rus",
            Tier = Tier(tier),
            Studio = Voice(studio, like),
            OriginalLanguage = Cut(lang, 8)
        };
    }

    /// <summary>«11,11,22»: the lengths of a season of short episodes; of any other season they change nothing.</summary>
    static int[] Lengths(string eps)
    {
        if (string.IsNullOrEmpty(eps) || eps.Length > 2000 || !LengthsRx.IsMatch(eps))
            return Array.Empty<int>();
        var all = Array.ConvertAll(eps.Split(','), int.Parse);
        return Pairs.Brief(all) > 0 ? all : Array.Empty<int>();
    }

    /// <summary>The voice a person listens to in this title. like: the name of a release they picked by hand, it counts when
    /// it has one voice.</summary>
    public static string Voice(string studio, string like = null)
    {
        studio = Cut(studio, 40);
        if (studio.Length > 0 || string.IsNullOrWhiteSpace(like))
            return studio;
        var f = Facts.Parse(new Release { Title = Cut(like, 400) });
        return f.Dub ? Studio.Dubbing : f.Studios.Count == 1 ? f.Studios[0] : "";
    }

    public static string Hash(string hash) => ValidHash(hash) ? hash.ToLowerInvariant() : "";

    static string Cut(string s, int max = 200)
    {
        s = (s ?? "").Trim();
        return s.Length > max ? s.Substring(0, max) : s;
    }
}
