using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Shared;
using Shared.Models.AppConf;
using Shared.Models.Events;
using Shared.Models.Module;
using Shared.Models.Module.Interfaces;
using Shared.Services;
using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace Admin;

/// <summary>init.conf "Admin".</summary>
public class AdminConf : ModuleBaseConf
{
    public bool enable { get; set; } = true;

    /// <summary>Days of statistics kept.</summary>
    public int keep_days { get; set; } = 90;

    /// <summary>Days the places people stopped at are kept after the last time; under 30, and by default, for good.</summary>
    public int keep_positions { get; set; }

    /// <summary>Days a sign-in lasts without use.</summary>
    public int session_days { get; set; } = 14;

    /// <summary>Where a new version is looked for, only when the admin asks.</summary>
    public string image { get; set; } = "movixioapp/movixio-server:alpha";
    public string repo { get; set; } = "movixioApp/movixio";
}

public class ModInit : IModuleLoaded
{
    /// <summary>Everything the panel keeps. In Docker «database» is on the server's disk, so it outlives an update.</summary>
    public const string Folder = "database/admin";

    // The request pipeline is built once, while this module is recompiled whenever its files change: the pipeline
    // calls what is stored under this name, and every new copy of the module puts itself there.
    const string Slot = "movixio.admin.meter";

    public static AdminConf conf = new();
    static IHostApplicationLifetime lifetime;
    static Timer tick, save, keep;

    public void Loaded(InitspaceModel baseconf)
    {
        updateConf();
        EventListener.UpdateInitFile += updateConf;

        foreach (var m in conf.limit_map)
            CoreInit.conf.WAF.limit_map.Insert(0, m);

        Directory.CreateDirectory(Folder);
        lifetime = baseconf.app.ApplicationServices.GetService<IHostApplicationLifetime>();

        Settings.Start();
        Meter.Load();
        tick = new Timer(_ => { try { Machine.Tick(); } catch { } }, null, TimeSpan.Zero, TimeSpan.FromSeconds(10));
        save = new Timer(_ => { try { Meter.Save(); } catch { } }, null, TimeSpan.FromMinutes(5), TimeSpan.FromMinutes(5));

        keep = new Timer(_ => Base.Keep().ContinueWith(t => _ = t.Exception), null, TimeSpan.FromMinutes(10), TimeSpan.FromHours(1));

        bool first = AppDomain.CurrentDomain.GetData(Slot) == null;
        AppDomain.CurrentDomain.SetData(Slot, (Func<HttpContext, RequestDelegate, Task>)Meter.Handle);

        // modules are loaded before the rest of the pipeline is put together, so this one sees every answer
        if (first)
            baseconf.app.Use(next => ctx => ((Func<HttpContext, RequestDelegate, Task>)AppDomain.CurrentDomain.GetData(Slot))(ctx, next));
    }

    public void Dispose()
    {
        EventListener.UpdateInitFile -= updateConf;
        AppDomain.CurrentDomain.SetData(Slot, (Func<HttpContext, RequestDelegate, Task>)((ctx, next) => next(ctx)));
        tick?.Dispose();
        save?.Dispose();
        keep?.Dispose();
        try { Meter.Save(); } catch { }
    }

    void updateConf()
    {
        conf = ModuleInvoke.Init("Admin", new AdminConf()
        {
            limit_map = new List<WafLimitRootMap>()
            {
                new("^/admin/api/login", new WafLimitMap { limit = 5, second = 10 }),
                new("^/admin/", new WafLimitMap { limit = 30, second = 1 })
            }
        });
    }

    /// <summary>Docker (restart: unless-stopped) or systemd starts the server again after it stops.</summary>
    public static bool CanRestart => lifetime != null
        && (File.Exists("isdocker") || File.Exists("/.dockerenv") || Environment.GetEnvironmentVariable("INVOCATION_ID") != null);

    public static void Restart() => _ = Task.Run(async () =>
    {
        await Task.Delay(700);   // the answer has to leave first
        lifetime.StopApplication();
    });
}
