using AutoSearch.Engine;
using Shared;
using Shared.Models.AppConf;
using Shared.Models.Events;
using Shared.Models.Module;
using Shared.Models.Module.Interfaces;
using Shared.Services;
using System;
using System.Collections.Generic;
using System.Threading;

namespace AutoSearch;

/// <summary>init.conf "AutoSearch".</summary>
public class AutoConf : ModuleBaseConf
{
    public bool enable { get; set; } = true;
    /// <summary>Seconds the torrent search may take.</summary>
    public int search_timeout { get; set; } = 12;
    /// <summary>Seconds a torrent has to give its file list.</summary>
    public int meta_timeout { get; set; } = 15;
    /// <summary>Seconds after the file list for someone to stream from.</summary>
    public int peer_wait { get; set; } = 4;
    /// <summary>Releases tried for the first stream.</summary>
    public int first_tries { get; set; } = 4;
    /// <summary>Torrents checked at a time, all cards together (and as many again for the first streams).</summary>
    public int probes { get; set; } = 4;
    /// <summary>ffprobe the quality menu's streams (TorrServer reads a few MB of each).</summary>
    public bool ffprobe { get; set; } = true;
    /// <summary>Minutes a found stream is kept; «nothing found» is kept empty_ttl minutes.</summary>
    public int ready_ttl { get; set; } = 180;
    public int empty_ttl { get; set; } = 20;
    public int max_jobs { get; set; } = 3000;
    /// <summary>Cards one address may prepare in a minute.</summary>
    public int per_ip_minute { get; set; } = 40;
}

public class ModInit : IModuleLoaded
{
    public static string modpath;
    public static AutoConf conf = new();
    public static Planner planner;
    static readonly Options options = new();
    static Timer sweep;

    public void Loaded(InitspaceModel baseconf)
    {
        modpath = baseconf.path;
        updateConf();
        EventListener.UpdateInitFile += updateConf;

        foreach (var m in conf.limit_map)
            CoreInit.conf.WAF.limit_map.Insert(0, m);

        planner = new Planner(new JacRedSearch(), new LocalTorrServer(), options);
        sweep = new Timer(_ =>
        {
            try { planner?.Sweep(); } catch { }
        }, null, TimeSpan.FromMinutes(5), TimeSpan.FromMinutes(5));
    }

    public void Dispose()
    {
        EventListener.UpdateInitFile -= updateConf;
        sweep?.Dispose();
    }

    void updateConf()
    {
        conf = ModuleInvoke.Init("AutoSearch", new AutoConf()
        {
            limit_map = new List<WafLimitRootMap>()
            {
                new("^/autosearch/", new WafLimitMap { limit = 20, second = 1 })
            }
        });

        // the planner reads its options as it goes (the number of checks at a time is set once, at the start)
        options.SearchTimeout = conf.search_timeout;
        options.MetaTimeout = conf.meta_timeout;
        options.PeerWait = conf.peer_wait;
        options.FirstTries = conf.first_tries;
        options.Probes = conf.probes;
        options.FFProbe = conf.ffprobe;
        options.ReadyTtl = conf.ready_ttl;
        options.EmptyTtl = conf.empty_ttl;
        options.MaxJobs = conf.max_jobs;
    }
}
