using Shared;
using Shared.Models.AppConf;
using Shared.Models.Events;
using Shared.Models.Module;
using Shared.Models.Module.Interfaces;
using Shared.Services;
using System.Collections.Generic;

namespace Abr;

/// <summary>init.conf "Abr": the transcoder container (tools/abr) behind this server's own port.</summary>
public class AbrConf : ModuleBaseConf
{
    public bool enable { get; set; }

    /// <summary>Address of the transcoder, reachable from this server only.</summary>
    public string url { get; set; } = "http://abr:9120";
}

public class ModInit : IModuleLoaded
{
    public static AbrConf conf = new();

    public void Loaded(InitspaceModel baseconf)
    {
        updateConf();
        EventListener.UpdateInitFile += updateConf;

        foreach (var m in conf.limit_map)
            CoreInit.conf.WAF.limit_map.Insert(0, m);
    }

    public void Dispose()
    {
        EventListener.UpdateInitFile -= updateConf;
    }

    void updateConf()
    {
        conf = ModuleInvoke.Init("Abr", new AbrConf()
        {
            limit_map = new List<WafLimitRootMap>()
            {
                new("^/abr/", new WafLimitMap { limit = 50, second = 1 })
            }
        });
    }
}
