using System.Collections.Generic;

namespace Zona;

// one element of the Next.js server-action RSC "N:[…]" search array
public class SearchItem
{
    public string title { get; set; }
    public string title_original { get; set; }
    public string slug { get; set; }
    public long id { get; set; }
    public int year { get; set; }
    public double rating { get; set; }
    public string type { get; set; }        // "movie" | "series"
    public string cover_url { get; set; }
}

// one captured dub (озвучка) with its VERIFIED real quality variants
public class StreamModel
{
    public string voice { get; set; }               // dub label ("MovieDalen" / "Postmodern (укр)" / "Оригинал")
    public List<QualityLink> qualities { get; set; } // real qualities only, highest-first
}

public class QualityLink
{
    public string quality { get; set; }   // "2160p" / "1080p" / "720p" / "480p"
    public string url { get; set; }       // https://nlXXX.cdnsqu.com/s/<hash>/.../..._<res>.mp4
}
