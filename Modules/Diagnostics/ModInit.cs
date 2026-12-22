using Shared;
using Shared.Models.AppConf;
using Shared.Models.Events;
using Shared.Models.Module;
using Shared.Models.Module.Interfaces;
using Shared.Services;
using System.Collections.Generic;

namespace Diagnostics;

/// <summary>init.conf "Diagnostics". Both parts are off until init.conf turns them on.</summary>
public class DiagConf : ModuleBaseConf
{
    /// <summary>Send error reports. The installer sets it only after a separate «yes» (PRIVACY.md).</summary>
    public bool enable { get; set; }

    /// <summary>Where the reports go.</summary>
    public string endpoint { get; set; } = "https://movixio.ru/diag/report";

    /// <summary>A random id of this installation (made by the installer). It tells one broken server from many.</summary>
    public string install_id { get; set; } = "";

    /// <summary>Minutes between reports; nothing is sent when there were no errors.</summary>
    public int interval { get; set; } = 60;

    /// <summary>Accept other servers' reports at /diag/report (the project's own server only).</summary>
    public bool receiver { get; set; }

    /// <summary>Days an accepted report is kept.</summary>
    public int keep_days { get; set; } = 90;
}

public class ModInit : IModuleLoaded
{
    public static DiagConf conf = new();

    public void Loaded(InitspaceModel baseconf)
    {
        updateConf();
        EventListener.UpdateInitFile += updateConf;

        foreach (var m in conf.limit_map)
            CoreInit.conf.WAF.limit_map.Insert(0, m);

        Collector.Start();
        Inbox.Start();
    }

    public void Dispose()
    {
        EventListener.UpdateInitFile -= updateConf;
        Collector.Stop();
        Inbox.Stop();
    }

    void updateConf()
    {
        conf = ModuleInvoke.Init("Diagnostics", new DiagConf()
        {
            limit_map = new List<WafLimitRootMap>()
            {
                new("^/diag/", new WafLimitMap { limit = 5, second = 60 })
            }
        });
    }
}
