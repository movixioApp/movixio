using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace AutoSearch.Engine;

/// <summary>Who speaks in a release: the studios its title and its tracks name, each written one way.</summary>
public static class Studio
{
    public const string Dubbing = "Дубляж";

    const RegexOptions O = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.Compiled;

    // the way it is shown, how trackers write it
    static readonly (string name, Regex rx)[] known = new (string, string)[]
    {
        ("Сыендук", @"сыендук|s[iy]+enduk"), ("TVShows", @"tv\s*shows"), ("HDRezka", @"hd\s*rezka"), ("LE-Production", @"le[\s-]*production"),
        ("RedRussian1337", @"red\s*russian\s*1337"), ("1Win Studio", @"1\s*win(\s*studio)?"), ("LostFilm", @"lost\s*film"), ("NewStudio", @"new\s*studio"),
        ("Кубик в Кубе", @"кубик\s*в\s*кубе|cube\s*in\s*(the\s*)?cube"), ("Кураж-Бамбей", @"кураж[\s-]*бамбей|kuraj[\s-]*bambe[yi]"),
        ("ColdFilm", @"cold\s*film"), ("BaibaKo", @"baiba\s*ko"), ("AlexFilm", @"alex\s*film"), ("Jaskier", @"jaskier"), ("NewComers", @"new\s*comers"),
        ("Amedia", @"amedia|амедиа"), ("IdeaFilm", @"idea\s*film"), ("Gears Media", @"gears\s*media"), ("AniLibria", @"ani\s*libria"), ("AniDUB", @"ani\s*dub"),
        ("AnimeVost", @"anime\s*vost"), ("SHIZA Project", @"shiza(\s*project)?"), ("StudioBand", @"studio\s*band|студийная\s*банда"), ("Dream Cast", @"dream\s*cast"),
        ("AniStar", @"ani\s*star"), ("AniMaunt", @"ani\s*maunt"), ("AniRise", @"ani\s*rise"), ("AniFilm", @"ani\s*film"), ("JAM CLUB", @"\bjam(\s*club)?\b"),
        ("Good People", @"good\s*people"), ("Flarrow Films", @"flarrow\s*films?"), ("Red Head Sound", @"red\s*head\s*sound|\brhs\b"), ("Пифагор", @"пифагор"),
        ("Гоблин", @"гоблин|пучков"), ("Гаврилов", @"гаврилов"), ("Володарский", @"володарск"), ("Михалёв", @"михал[её]в"), ("Живов", @"живов"), ("Сербин", @"сербин"),
        ("Есарев", @"есарев|esarev"), ("Дохалов", @"дохалов"), ("Визгунов", @"визгунов"), ("Королёв", @"корол[её]в"), ("Карцев", @"карцев"), ("Кашкин", @"кашкин"),
        ("Невафильм", @"невафильм"), ("Syncmer", @"syncmer"), ("Audiodrome", @"audiodrome"), ("Gremlin Creative Studio", @"gremlin(\s*creative(\s*studio)?)?|гремлины"),
        ("Видеосервис", @"видеосервис"), ("Ultradox", @"ultradox"), ("Octopus", @"octopus"), ("Profix Media", @"profix(\s*media)?"), ("ViruseProject", @"viruse?\s*project"),
        ("GostFilm", @"gost\s*film"), ("Sunshine Studio", @"sunshine\s*studio"), ("RuDub", @"ru\s*dub"), ("KerobTV", @"kerob(\s*tv)?"), ("FOX", @"\bfox\b"), ("HBO", @"\bhbo\b"),
        ("2x2", @"2\s*[xх]\s*2"), ("РЕН ТВ", @"рен[\s-]*тв"), ("НТВ", @"\bнтв\b"), ("ТНТ", @"\bтнт\b"), ("СТС", @"\bстс\b"), ("MTV", @"\bmtv\b"), ("VSI Moscow", @"\bvsi(\s*moscow)?\b"),
        ("Кравец", @"кравец"), ("Яроцкий", @"яроцк"), ("Матвеев", @"матвеев"), ("Ozz", @"\bozz(\s*tv)?\b"), ("Omskbird", @"omsk\s*bird"), ("Zone Vision", @"zone\s*vision"),
        ("Paramount Comedy", @"paramount\s*comedy"), ("Novamedia", @"novamedia"), ("West Video", @"west\s*video"), ("Lizard Cinema", @"lizard(\s*cinema)?"), ("DubLik TV", @"dublik(\s*tv)?"),
        ("Wayland team", @"wayland"), ("Studio Films", @"студия\s*«?\s*фильмы"), ("Пятница!", @"пятница"), ("SDI Media", @"\bsdi(\s*media)?\b"), ("Selena", @"selena(\s*international)?")
    }.Select(x => (x.Item1, new Regex(x.Item2, O))).ToArray();

    // too short to be looked for in a title: only as the whole name of a track
    static readonly Dictionary<string, string> brief = new(StringComparer.OrdinalIgnoreCase)
    {
        ["TVS"] = "TVShows", ["HDr"] = "HDRezka", ["LE"] = "LE-Production", ["1337"] = "RedRussian1337", ["LF"] = "LostFilm", ["КвК"] = "Кубик в Кубе", ["WS"] = "1Win Studio"
    };

    // «ПО (Сыендук)», «MVO (TVShows, HDrezka Studio)»
    static readonly Regex named = new(@"(?<![A-Za-zА-Яа-яЁё])(?:ДБ|Дб|ПМ|ПД|ПО|ЛМ|ЛД|ЛО|АП|ПА|MVO|DVO|AVO|VO|Dub)\s*\(([^)]{2,120})\)", RegexOptions.CultureInvariant | RegexOptions.Compiled);

    // what else a track's name says: the codec, the bitrate, the language, the kind of the voice-over
    static readonly Regex noise = new(@"\b(e-?)?ac-?3\b|ас3|\bdts(-?hd)?(\s*ma)?\b|\btrue-?hd\b|\batmos\b|\b(he-?)?aac\b|\bflac\b|\bopus\b|\bmp3\b|\bl?pcm\b|\bdolby\b|\bdigital\b|\baudio\b|\bstereo\b|стерео|\bsurround\b"
        + @"|\d+([.,]\d+)?\s*(kbps|kbit/s|kb/s|кбит/с|кбіт/с|кбит|khz|кгц|hz|гц|-?bit|ch)\b|\b[1257]\.[012]\b|[@~]"
        + @"|\b(rus|russian|ukr|ukrainian|eng|english|ru|original|track)\b|русск[а-я]*|украинс[а-я]*|англ[а-я]*|оригинал[а-я]*"
        + @"|дубл[а-я]*|\bdub(bed|bing)?\b|много[а-я]*|двух[а-я]*|дво[йх][а-я]*|одного[а-я]*|авторск[а-я]*|закадр[а-я]*|проф[а-я.]*|люб[а-я.]*|озвуч[а-я]*|перевод[а-я]*|без\s+цензуры|полн[а-я]*"
        + @"|\b(mvo|dvo|avo|vo)\b|(?<![а-яё])(дб|пм|пд|по|лм|лд|ло|ап|па)(?![а-яё])", O);
    static readonly Regex edges = new(@"^[^\p{L}\d]+|[^\p{L}\d!]+$", O);

    /// <summary>One way to write a studio's name; "" when this is not a name.</summary>
    static string One(string text)
    {
        text = edges.Replace(text ?? "", "");
        if (brief.TryGetValue(text, out string full))
            return full;
        foreach (var (name, rx) in known)
            if (rx.IsMatch(text))
                return name;
        text = edges.Replace(Regex.Replace(noise.Replace(text, " "), @"\s+", " "), "");
        return text.Length is >= 3 and <= 24 && text.Any(char.IsLetter) && !Regex.IsMatch(text, @"[/\\_]|\d{4,}|\.\w{2,4}$|comment|комментар|commentary|sub|суб", O) ? text : "";
    }

    static void Add(List<string> list, string name)
    {
        if (name.Length > 0 && !list.Any(x => Same(x, name)))
            list.Add(name);
    }

    /// <summary>The studios of a title. tail: the part after the names of the film.</summary>
    public static List<string> InTitle(string title, string tail)
    {
        var list = new List<string>();
        foreach (Match m in named.Matches(title ?? ""))
            foreach (string part in m.Groups[1].Value.Split(',', '|', '/', '+', '&'))
                Add(list, One(part));
        foreach (var (name, rx) in known)
            if (rx.IsMatch(tail ?? ""))
                Add(list, name);
        return list;
    }

    /// <summary>The studio a track names; "" when it names none («Русский», «AC3 5.1», no name at all).</summary>
    public static string OfTrack(string title) => string.IsNullOrWhiteSpace(title) ? "" : One(title);

    /// <summary>The same studio, whoever writes it how: «HDrezka Studio» and «HDRezka».</summary>
    public static bool Same(string a, string b) => Key(a) == Key(b) && Key(a).Length > 0;

    public static string Key(string name)
    {
        foreach (var (full, rx) in known)
            if (name == full)
                return full.ToLowerInvariant();
        string one = One(name);
        return Facts.Norm(Regex.Replace(one.Length > 0 ? one : name ?? "", @"\b(studios?|студия)\b", " ", O));
    }
}
