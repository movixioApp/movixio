using Shared.Models.Module;

namespace TorrServer;

public class ModuleConf : ModuleBaseConf
{
    public string releases { get; set; }

    public bool rdb { get; set; }

    public string defaultPasswd { get; set; }

    /// <summary>HTTP Basic password (any login) for TorrServer's web UI and its management endpoints; empty = open.</summary>
    public string adminPasswd { get; set; }

    public int tsport { get; set; }

    public string proxyurl { get; set; }

    public string proxymode { get; set; }

    public int group { get; set; }

    public bool checkfile { get; set; }

    /// <summary>true: TorrServer's own «responsive mode» is left as it is; see ModInit.WholePieces.</summary>
    public bool responsive { get; set; }

    public ResumeConf resume { get; set; }
}

/// <summary>The next minutes of half-watched torrents, kept in cache/resume; see Resume.cs.</summary>
public class ResumeConf
{
    /// <summary>How much of the disk it may take, gigabytes; 0 = off.</summary>
    public int gb { get; set; }

    public int minutes { get; set; } = 3;

    /// <summary>The most for one title, megabytes: three minutes of 4K do not fit, one does.</summary>
    public int mb { get; set; } = 300;

    /// <summary>Not needed for so many days: deleted.</summary>
    public int days { get; set; } = 7;
}
