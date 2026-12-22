using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace AutoSearch.Engine;

public enum Source { Unknown = 0, WebDL, WebRip, BDRip, Remux, HDTV, DVDRip, Cam, Disc }

public enum Codec { Unknown = 0, Avc, Hevc, Av1, Xvid, Mpeg2 }

/// <summary>One search result as the torrent search gives it: the Jackett-like answer, with JacRed's own parsed
/// fields (name, year, quality, video type, voices, seasons) where it has them.</summary>
public sealed class Release
{
    public string Title { get; set; } = "";
    public string Tracker { get; set; } = "";
    public long Size { get; set; }
    public int Seeders { get; set; }
    public int Peers { get; set; }
    public string Magnet { get; set; } = "";
    public DateTime? Published { get; set; }
    public string Name { get; set; }
    public string OriginalName { get; set; }
    public int Year { get; set; }
    public int Quality { get; set; }
    public string VideoType { get; set; }
    public List<string> Voices { get; set; } = new();
    public List<int> Seasons { get; set; } = new();
    /// <summary>The search's own ffprobe, where it has one: the picture's class (2160/1080/720…) and codec, the sound
    /// tracks' languages and names.</summary>
    public int ProbeHeight { get; set; }
    public string ProbeCodec { get; set; }
    public List<string> AudioLangs { get; set; } = new();
    public List<string> AudioTitles { get; set; } = new();

    string hash;

    /// <summary>The info hash (40 hex, lower case) from the magnet link; "" when the link has none.</summary>
    public string Hash => hash ??= Facts.HashOf(Magnet);
}

/// <summary>What a release title says about the video: resolution, HDR, codec, where it came from, the voices,
/// the seasons and episodes it holds. Read from Russian and international tracker titles; JacRed's own fields win
/// where it parsed them.</summary>
public sealed class Facts
{
    public int Height;
    public bool Hdr, Hlg, DolbyVision;
    public Codec Codec;
    public Source Source;
    public bool ThreeD, Junk, Collection;
    public bool Dub, Mvo, Dvo, Avo, Ukr, Original;
    public int Year;
    public List<int> Seasons = new();
    public int EpFrom, EpTo, EpOf;
    public string[] Names = Array.Empty<string>();

    /// <summary>Dolby Vision with no HDR10 base: wrong colours on anything that is not a DV player.</summary>
    public bool DvOnly => DolbyVision && !Hdr && !Hlg;

    /// <summary>Some Russian voice-over is known to be in the release.</summary>
    public bool Rus => Dub || Mvo || Dvo || Avo;

    /// <summary>No Russian voice-over, only the original (and maybe subtitles).</summary>
    public bool OriginalOnly => Original && !Rus && !Ukr;

    /// <summary>The release holds the whole season: «из N» reached, or no episode marks at all.</summary>
    public bool CompleteSeason => EpOf > 0 ? EpTo >= EpOf : EpTo == 0;

    public bool AnyHdr => Hdr || Hlg || DolbyVision;

    const RegexOptions O = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.Compiled;

    // the resolution: «1080p», «1080р» (a Cyrillic р), «1080i», «4K», «UHD»
    static readonly Regex Res = new(@"(?<![\d])(2160|1440|1080|720|576|480|360)[pрi](?![a-zа-я])", O);
    static readonly Regex Res4k = new(@"\b(4K|UHD)\b", O);

    static readonly Regex HdrRx = new(@"\bHDR(10)?\+?(?![a-z])|\bHDR10\b", O);
    static readonly Regex HlgRx = new(@"\bHLG\b", O);
    static readonly Regex DvRx = new(@"Dolby\s*Vision|\bDoVi\b|(?<![a-zа-я0-9])DV(?![a-zа-я0-9])", O);

    static readonly Regex Hevc = new(@"\b(HEVC|H\.?265|x265)\b", O);
    static readonly Regex Avc = new(@"\b(AVC|H\.?264|x264)\b", O);
    static readonly Regex Av1 = new(@"\bAV1\b", O);
    static readonly Regex Xvid = new(@"\b(XviD|DivX)\b", O);
    static readonly Regex Mpeg2 = new(@"\bMPEG-?2\b", O);

    static readonly Regex Cam = new(@"\b(CAM|CAMRip|HDCAM|TSRip|TS-Rip|HDTS|TeleSync|HDTC|Telecine)\b|экранк|звук\s+с\s+(TS|экрана|CAM)", O);
    // «TS» / «TC» alone are a cam copy only when nothing else names the source
    static readonly Regex CamWeak = new(@"\b(TS|TC)\b", O);
    static readonly Regex Remux = new(@"Remux", O);
    static readonly Regex Disc = new(@"\b(BDMV|ISO|DVD-?5|DVD-?9|BD-?25|BD-?50|BD-?66|BD-?100|AVCHD|VIDEO_TS)\b|Blu-?ray\s*(Disc|CEE|EUR|USA)\b|\bDVD\b(?![-\s]?Rip)", O);
    static readonly Regex WebRip = new(@"\bWEB-?(DL-?)?Rip\b", O);
    static readonly Regex WebDl = new(@"\bWEB-?DL\b|\bWEB\b", O);
    static readonly Regex BdRip = new(@"\b(BDRip|BRRip|BD-Rip|HDRip|Blu-?Ray|BluRay)\b", O);
    static readonly Regex Hdtv = new(@"\b(HDTV|HDTVRip|SATRip|IPTVRip|DVB|TVRip)\b", O);
    static readonly Regex DvdRip = new(@"\b(DVDRip|DVD-Rip|VHSRip)\b", O);

    static readonly Regex ThreeDRx = new(@"\b3D\b|\bHalf[\s.-]?(SBS|OU|TAB)\b|\bH-?SBS\b|\bH-?OU\b", O);
    static readonly Regex JunkRx = new(@"\b(OST|Soundtrack|Саундтрек|Аудиокнига|FLAC|MP3|Трейлер|Trailer|Тизер|Teaser)\b", O);
    // («Сага» is left out: «Сумерки. Сага. Затмение» is one film)
    static readonly Regex CollectionRx = new(@"\b(Коллекция|Collection|Трилогия|Trilogy|Дилогия|Duology|Квадрилогия|Quadrilogy|Пенталогия|Гексалогия|Антология|Anthology)\b|\(\s*(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}\s*\)", O);

    // voices: words, and the trackers' one-letter marks «| D, P, A |» (D дубляж, P многоголосый, L2 двухголосый, A/L1 авторский)
    static readonly Regex DubRx = new(@"Дубляж|Дублированн|\bDub\b|(?<=^|[\s|,(\[/])D(?=$|[\s|,)\]/])", O);
    static readonly Regex MvoRx = new(@"\bMVO\b|Многоголос|(?<=^|[\s|,(\[/])P\d?(?=$|[\s|,)\]/])", O);
    static readonly Regex DvoRx = new(@"\bDVO\b|Двухголос|(?<=^|[\s|,(\[/])L2(?=$|[\s|,)\]/])", O);
    static readonly Regex AvoRx = new(@"\bAVO\b|Авторск|Одноголос|(?<=^|[\s|,(\[/])(A|L1)(?=$|[\s|,)\]/])", O);
    static readonly Regex UkrRx = new(@"\bUkr\b|Украин", O);
    static readonly Regex OrigRx = new(@"\b(Original|Оригинал|Eng|Sub|Subs|Субтитры)\b", O);

    static readonly Regex YearRx = new(@"(?<![\d])(19[2-9]\d|20[0-4]\d)(?![\d])", O);

    static readonly Regex SeasonRange = new(@"Сезон[ыа]?\s*[:№]?\s*(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?|(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s*(?:-?й\s*)?сезон|\bSeasons?\s*(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?|\bS(\d{1,2})(?:\s*[-–]\s*S?(\d{1,2}))?(?=E\d|\b)", O);
    static readonly Regex EpisodesOf = new(@"(?:Сери[яий]|Эпизод[ыа]?|Episodes?)\s*:?\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?(?:\s*\(?\s*из\s*(\d{1,3}))?", O);
    static readonly Regex BracketOf = new(@"\[\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*из\s*(\d{1,3})\s*\]", O);
    static readonly Regex SxEy = new(@"\bS\d{1,2}E(\d{1,3})(?:\s*[-–]\s*(?:E|S\d{1,2}E)?(\d{1,3}))?\b", O);

    public static Facts Parse(Release r)
    {
        string t = r.Title ?? "";
        var f = new Facts();

        int res = 0;
        foreach (Match m in Res.Matches(t))
            res = Math.Max(res, int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture));
        if (res == 0 && Res4k.IsMatch(t))
            res = 2160;
        f.Height = r.Quality > 0 ? r.Quality : res > 0 ? res : r.ProbeHeight;

        f.Hdr = HdrRx.IsMatch(t);
        f.Hlg = HlgRx.IsMatch(t);
        f.DolbyVision = DvRx.IsMatch(t);
        if (!f.AnyHdr && string.Equals(r.VideoType, "hdr", StringComparison.OrdinalIgnoreCase))
            f.Hdr = true;

        f.Codec = Hevc.IsMatch(t) ? Codec.Hevc : Avc.IsMatch(t) ? Codec.Avc : Av1.IsMatch(t) ? Codec.Av1
            : Xvid.IsMatch(t) ? Codec.Xvid : Mpeg2.IsMatch(t) ? Codec.Mpeg2 : Codec.Unknown;
        if (f.Codec == Codec.Unknown && !string.IsNullOrEmpty(r.ProbeCodec))
            f.Codec = r.ProbeCodec.ToLowerInvariant() switch
            {
                "hevc" or "h265" => Codec.Hevc,
                "h264" or "avc" => Codec.Avc,
                "av1" => Codec.Av1,
                "mpeg4" or "msmpeg4v3" => Codec.Xvid,
                "mpeg2video" => Codec.Mpeg2,
                _ => Codec.Unknown
            };

        f.Source = Cam.IsMatch(t) ? Source.Cam
            : Remux.IsMatch(t) ? Source.Remux
            : Disc.IsMatch(t) ? Source.Disc
            : WebRip.IsMatch(t) ? Source.WebRip
            : WebDl.IsMatch(t) ? Source.WebDL
            : BdRip.IsMatch(t) ? Source.BDRip
            : Hdtv.IsMatch(t) ? Source.HDTV
            : DvdRip.IsMatch(t) ? Source.DVDRip
            : CamWeak.IsMatch(t) ? Source.Cam
            : Source.Unknown;

        f.ThreeD = ThreeDRx.IsMatch(t);
        f.Junk = JunkRx.IsMatch(t);
        f.Collection = CollectionRx.IsMatch(t);

        // the part after the names carries the marks; the names themselves may hold a lone «D» or «A»
        string tail = Tail(t);
        string voices = string.Join(" | ", r.Voices ?? new List<string>());
        f.Dub = DubRx.IsMatch(tail) || DubRx.IsMatch(voices);
        f.Mvo = MvoRx.IsMatch(tail) || MvoRx.IsMatch(voices);
        f.Dvo = DvoRx.IsMatch(tail) || DvoRx.IsMatch(voices);
        f.Avo = AvoRx.IsMatch(tail) || AvoRx.IsMatch(voices);
        f.Ukr = UkrRx.IsMatch(tail) || UkrRx.IsMatch(voices) || string.Equals(r.Tracker, "toloka", StringComparison.OrdinalIgnoreCase);
        f.Original = OrigRx.IsMatch(tail);
        // a studio JacRed named (LostFilm, HDrezka…) is a Russian voice-over even with no mark in the title
        if (!f.Rus && r.Voices != null && r.Voices.Any(v => !string.IsNullOrWhiteSpace(v) && !UkrRx.IsMatch(v) && !OrigRx.IsMatch(v)))
            f.Mvo = true;
        // the search's ffprobe heard the tracks themselves
        if (r.AudioLangs != null && r.AudioLangs.Count > 0)
        {
            bool rus = r.AudioLangs.Any(l => l is "rus" or "ru");
            if (rus && !f.Rus)
            {
                if (r.AudioTitles != null && r.AudioTitles.Any(x => DubRx.IsMatch(x)))
                    f.Dub = true;
                else
                    f.Mvo = true;
            }
            // a track with no language («und») may be the voice-over: only tracks all named say «no Russian»
            bool allNamed = r.AudioLangs.All(l => !string.IsNullOrEmpty(l) && l != "und");
            if (!rus && !f.Rus && allNamed)
            {
                if (r.AudioLangs.Any(l => l is "ukr" or "uk"))
                    f.Ukr = true;
                else
                    f.Original = true;
            }
        }

        f.Year = r.Year > 0 ? r.Year : FirstYear(t);
        f.Names = NamesOf(r, t);

        if (r.Seasons != null && r.Seasons.Count > 0)
            f.Seasons.AddRange(r.Seasons.Where(s => s > 0).Distinct());
        foreach (Match m in SeasonRange.Matches(t))
        {
            int a = 0, b = 0;
            for (int g = 1; g < m.Groups.Count; g += 2)
            {
                if (!m.Groups[g].Success)
                    continue;
                a = int.Parse(m.Groups[g].Value, CultureInfo.InvariantCulture);
                b = m.Groups[g + 1].Success ? int.Parse(m.Groups[g + 1].Value, CultureInfo.InvariantCulture) : a;
                break;
            }
            if (a <= 0 || b < a || b - a > 40)
                continue;
            for (int s = a; s <= b; s++)
                if (!f.Seasons.Contains(s))
                    f.Seasons.Add(s);
        }
        f.Seasons.Sort();

        Match ep = BracketOf.Match(t);
        if (!ep.Success)
            ep = EpisodesOf.Match(t);
        if (ep.Success)
        {
            f.EpFrom = int.Parse(ep.Groups[1].Value, CultureInfo.InvariantCulture);
            f.EpTo = ep.Groups[2].Success ? int.Parse(ep.Groups[2].Value, CultureInfo.InvariantCulture) : f.EpFrom;
            f.EpOf = ep.Groups[3].Success ? int.Parse(ep.Groups[3].Value, CultureInfo.InvariantCulture) : 0;
        }
        else
        {
            Match sx = SxEy.Match(t);
            if (sx.Success)
            {
                f.EpFrom = int.Parse(sx.Groups[1].Value, CultureInfo.InvariantCulture);
                f.EpTo = sx.Groups[2].Success ? int.Parse(sx.Groups[2].Value, CultureInfo.InvariantCulture) : f.EpFrom;
            }
        }

        return f;
    }

    /// <summary>The title after its names: from the year «(2024)» or the first «[» / «|» on.</summary>
    static string Tail(string t)
    {
        int cut = t.Length;
        Match y = Regex.Match(t, @"[(\[]\s*(19|20)\d{2}");
        if (y.Success)
            cut = y.Index;
        int b = t.IndexOfAny(new[] { '[', '|' });
        if (b >= 0 && b < cut)
            cut = b;
        return cut < t.Length ? t.Substring(cut) : "";
    }

    static int FirstYear(string t)
    {
        Match m = Regex.Match(t, @"[(\[]\s*((19|20)\d{2})");
        if (m.Success)
            return int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
        m = YearRx.Match(t);
        return m.Success ? int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : 0;
    }

    static string[] NamesOf(Release r, string t)
    {
        var names = new List<string>();
        if (!string.IsNullOrWhiteSpace(r.Name))
            names.Add(r.Name);
        if (!string.IsNullOrWhiteSpace(r.OriginalName))
            names.Add(r.OriginalName);
        if (names.Count == 0)
        {
            string head = t;
            int cut = head.IndexOfAny(new[] { '(', '[', '|' });
            if (cut > 0)
                head = head.Substring(0, cut);
            foreach (string part in head.Split('/'))
                if (!string.IsNullOrWhiteSpace(part))
                    names.Add(part.Trim());
        }
        return names.ToArray();
    }

    /// <summary>A name to compare: lower case, ё → е, «&» → «and», letters and digits only, single spaces.</summary>
    public static string Norm(string s)
    {
        if (string.IsNullOrEmpty(s))
            return "";
        var sb = new StringBuilder(s.Length);
        bool space = false;
        foreach (char c0 in s.ToLowerInvariant().Replace('ё', 'е').Replace("&", " and "))
        {
            if (char.IsLetterOrDigit(c0))
            {
                if (space && sb.Length > 0)
                    sb.Append(' ');
                sb.Append(c0);
                space = false;
            }
            else
                space = true;
        }
        return sb.ToString();
    }

    static readonly Regex HexHash = new(@"xt=urn:btih:([0-9a-f]{40})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    static readonly Regex B32Hash = new(@"xt=urn:btih:([a-z2-7]{32})(?![a-z2-7])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    public static string HashOf(string magnet)
    {
        if (string.IsNullOrEmpty(magnet))
            return "";
        Match m = HexHash.Match(magnet);
        if (m.Success)
            return m.Groups[1].Value.ToLowerInvariant();
        m = B32Hash.Match(magnet);
        if (!m.Success)
            return "";
        // base32 → 20 bytes → hex
        string b32 = m.Groups[1].Value.ToUpperInvariant();
        var bytes = new byte[20];
        int buffer = 0, bits = 0, n = 0;
        foreach (char c in b32)
        {
            int v = c >= 'A' && c <= 'Z' ? c - 'A' : c - '2' + 26;
            buffer = (buffer << 5) | v;
            bits += 5;
            if (bits >= 8)
            {
                bits -= 8;
                if (n < 20)
                    bytes[n++] = (byte)((buffer >> bits) & 0xff);
            }
        }
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
