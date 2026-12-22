using Shared;
using Shared.Services;
using Shared.Models.AppConf;
using Shared.Models.Events;
using Shared.Models.Module;
using Shared.Models.Module.Interfaces;
using System.Collections.Generic;
using Microsoft.Extensions.DependencyInjection;

namespace UserAccount;

public class ModInit : IModuleLoaded, IModuleConfigure
{
    public static string modpath;
    public static ModuleConf conf;

    public void Configure(ConfigureModel app)
    {
        app.services.AddDbContextFactory<SqlContext>(SqlContext.ConfiguringDbBuilder);
    }

    public void Loaded(InitspaceModel baseconf)
    {
        modpath = baseconf.path;

        updateConf();
        EventListener.UpdateInitFile += updateConf;

        foreach (var m in conf.limit_map)
            CoreInit.conf.WAF.limit_map.Insert(0, m);

        SqlContext.Initialization(baseconf.app.ApplicationServices);

        if (conf.telegram != null && conf.telegram.enable && !string.IsNullOrEmpty(conf.telegram.token))
            TelegramBot.Start(conf.telegram.token, conf.telegram.bot, conf.telegram.proxy);
    }

    public void Dispose()
    {
        EventListener.UpdateInitFile -= updateConf;
        TelegramBot.Stop();
    }

    void updateConf()
    {
        conf = ModuleInvoke.Init("UserAccount", new ModuleConf()
        {
            limit_map = new List<WafLimitRootMap>()
            {
                new("^/users/", new WafLimitMap { limit = 10, second = 1 })
            }
        });
    }
}
