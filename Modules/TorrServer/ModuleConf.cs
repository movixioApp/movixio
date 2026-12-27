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
}
