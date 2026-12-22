using Microsoft.AspNetCore.Http;
using Shared;
using Shared.Models.Base;
using Shared.Models.Events;
using Shared.Models.Module;
using Shared.Models.Module.Interfaces;
using Shared.PlaywrightCore;
using Shared.Services;
using System.Collections.Generic;

namespace Zona;

public class ModInit : IModuleLoaded, IModuleOnline, IModuleOnlineSpider
{
    public static ModuleConf conf;
    public static string path;

    public List<ModuleOnlineItem> Invoke(HttpContext httpContext, RequestModel requestInfo, string host, OnlineEventsModel args)
    {
        if (PlaywrightBrowser.Status == PlaywrightStatus.disabled)
            return null;

        return new List<ModuleOnlineItem>()
        {
            new(conf)
        };
    }

    public List<ModuleOnlineSpiderItem> Spider(HttpContext httpContext, RequestModel requestInfo, string host, OnlineSpiderModel args)
    {
        if (PlaywrightBrowser.Status == PlaywrightStatus.disabled)
            return null;

        return new List<ModuleOnlineSpiderItem>()
        {
            new(conf, "zona-search")
        };
    }

    public void Loaded(InitspaceModel baseconf)
    {
        path = baseconf.path;

        // zona has no external id -> the manual title-search UI must be available
        CoreInit.conf.online.with_search.Add("zona");

        updateConf();
        EventListener.UpdateInitFile += updateConf;
        EventListener.OnlineApiQuality += onlineApiQuality;
    }

    public void Dispose()
    {
        EventListener.UpdateInitFile -= updateConf;
        EventListener.OnlineApiQuality -= onlineApiQuality;
    }

    void updateConf()
    {
        conf = ModuleInvoke.Init("Zona", new ModuleConf("Zona", "https://w1.zona.im", streamproxy: true)
        {
            displayindex = 1,   // top of the online source list (ascending sort; built-ins use add-order)
            httpversion = 2,
            httptimeout = 15,
            stream_access = "apk,cors,web",

            // captured 2026-12-13 — a Next.js build hash; refresh here if search returns empty
            searchPath = "/",
            searchAction = "40e36b228f0e5df377e3cdce0dc75561e018f1d4a7",

            // the zona CDNs (cdnsqu.com / werkecdn.me) can hotlink-check -> proxy the mp4 with a Referer
            headers_stream = HeadersModel.Init(Http.defaultFullHeaders,
                ("referer", "https://w1.zona.im/"),
                ("origin", "https://w1.zona.im")
            ).ToDictionary()
        });
    }

    string onlineApiQuality(EventOnlineApiQuality e)
    {
        return e.balanser switch
        {
            "zona" => " ~ 1080p",
            _ => null
        };
    }
}
