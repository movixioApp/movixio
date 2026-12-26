using Shared.Models.Module;
using System.Collections.Generic;

namespace LampaWeb;

public class ModuleConf : ModuleBaseConf
{
    public bool autoupdate { get; set; }

    public string git { get; set; }

    public string tree { get; set; }

    public int intervalupdate { get; set; }

    public string index { get; set; }

    public string path { get; set; }

    public bool basetag { get; set; }

    public InitPlugins initPlugins { get; set; } = new();

    public List<LampaPlugin> customPlugins { get; set; }

    public WidgetsConf widgets { get; set; } = new();

    public TelegramAuthGateConf telegramAuthGate { get; set; } = new();

    /// <summary>
    /// Titles blocked at a rights holder's request (CUB's list) are neither shown nor played: Lampa's own screen
    /// «Контент заблокирован», and the server refuses their cards, online sources and auto-search.
    /// </summary>
    public bool respect_blocked { get; set; }

    public Dictionary<string, string> appReplace { get; set; }

    public Dictionary<string, string> cssReplace { get; set; }
}
