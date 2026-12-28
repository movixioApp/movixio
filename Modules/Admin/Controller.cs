using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Shared;
using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Admin;

/// <summary>An action the panel may call before the sign-in. Every other one is closed.</summary>
[AttributeUsage(AttributeTargets.Method)]
public class OpenAttribute : Attribute;

/// <summary>
/// The admin panel: /admin is the page (tools/movixio-admin, built into wwwroot/admin), /admin/api/… its data.
/// [AllowAnonymous] only turns off Core's own check, which would answer 404 instead of the sign-in form;
/// <see cref="OnActionExecuting"/> below decides instead.
/// </summary>
[AllowAnonymous]
public class AdminController : Controller
{
    const string Page = "wwwroot/admin/index.html";

    public override void OnActionExecuting(ActionExecutingContext ctx)
    {
        Response.Headers.CacheControl = "no-store";
        Response.Headers.XContentTypeOptions = "nosniff";

        if (!ModInit.conf.enable)
        {
            ctx.Result = NotFound();
            return;
        }

        // the rest of the server answers any site; the panel answers only its own page
        foreach (string name in Response.Headers.Keys.Where(i => i.StartsWith("Access-Control-", StringComparison.OrdinalIgnoreCase)).ToList())
            Response.Headers.Remove(name);

        if (ctx.ActionDescriptor.EndpointMetadata.OfType<OpenAttribute>().Any())
        {
            // a form on another site cannot add a header
            if (!HttpMethods.IsGet(Request.Method) && string.IsNullOrEmpty(Request.Headers["X-Admin"]))
                ctx.Result = StatusCode(403);
        }
        else if (!Sessions.IsIn(HttpContext) || !Sessions.HasPageKey(HttpContext))
            ctx.Result = StatusCode(401);
    }

    // not Json(): the server's serializer leaves zeros and «false» out
    ContentResult Data(object value, int status = 200)
        => new() { Content = JsonConvert.SerializeObject(value), ContentType = "application/json; charset=utf-8", StatusCode = status };

    async Task<JObject> Body()
    {
        if (Request.ContentLength is null or > 64 * 1024)
            return new JObject();
        using var reader = new StreamReader(Request.Body, Encoding.UTF8);
        try { return JObject.Parse(await reader.ReadToEndAsync()); }
        catch (JsonException) { return new JObject(); }
    }

    static string Range(string range) => range is "week" or "month" ? range : "day";

    #region page and sign-in
    [HttpGet, Open, Route("/admin"), Route("/admin/{page:regex(^[[a-z]]+$)}")]
    public ActionResult Index()
    {
        if (!System.IO.File.Exists(Page))
            return Content("The panel is not built: npm run build in tools/movixio-admin", "text/plain; charset=utf-8");

        Response.Headers.ContentSecurityPolicy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
        Response.Headers["Referrer-Policy"] = "no-referrer";
        string html = System.IO.File.ReadAllText(Page);

        // Only for a person who opened the page: a script that asks for it gets it without the key. Browsers send this
        // header over https and never let a script set it; over plain http there is nothing to tell them apart by.
        string purpose = Request.Headers["Sec-Fetch-Dest"].ToString();
        if (purpose is "" or "document" && Sessions.IsIn(HttpContext))
            html = html.Replace("</head>", $"  <meta name=\"admin-key\" content=\"{Sessions.PageKey(HttpContext)}\">\n</head>");

        return Content(html, "text/html; charset=utf-8");
    }

    [HttpGet, Open, Route("/admin/api/me")]
    public ActionResult Me() => Data(new { signed = Sessions.IsIn(HttpContext) });

    [HttpPost, Open, Route("/admin/api/login")]
    public async Task<ActionResult> Login()
    {
        var (problem, key) = Sessions.SignIn(HttpContext, (await Body())["password"]?.ToString());
        return problem == null ? Data(new { ok = true, key }) : Data(new { ok = false, problem }, problem == "wait" ? 429 : 400);
    }

    [HttpPost, Route("/admin/api/logout")]
    public ActionResult Logout()
    {
        Sessions.SignOut(HttpContext);
        return Data(new { ok = true });
    }
    #endregion

    #region statistics
    [HttpGet, Route("/admin/api/overview")]
    public async Task<ActionResult> Overview(string range)
    {
        range = Range(range);
        var (answers, errors, limited, ms) = Meter.LastHour();
        return Data(new
        {
            now = Meter.Now5(),
            hour = new { answers, errors, limited, ms },
            machine = Machine.Current(),
            accounts = await Base.Accounts(),
            restart = Settings.NeedsRestart,
            visitors = Meter.Visitors(range),
            series = Meter.Series(range)
        });
    }

    [HttpGet, Route("/admin/api/films")]
    public async Task<ActionResult> Watched(string range) => Data(await Films.Top(range == "all" ? range : Range(range)));

    [HttpGet, Route("/admin/api/requests")]
    public ActionResult Requests(string range)
    {
        range = Range(range);
        return Data(new { series = Meter.Series(range), list = Meter.Requests(range) });
    }

    [HttpPost, Route("/admin/api/requests/forget")]
    public ActionResult Forget()
    {
        Meter.ForgetFaults();
        return Data(new { ok = true });
    }
    #endregion

    #region sources, cache, settings
    [HttpGet, Route("/admin/api/sources")]
    public ActionResult Sources(string range) => Data(Settings.Sources(Range(range)));

    [HttpPost, Route("/admin/api/sources")]
    public async Task<ActionResult> SaveSource()
        => await Saved(async body => await Settings.SaveSource(body) is string field ? new { ok = false, field } : new { ok = true });

    [HttpGet, Route("/admin/api/cache")]
    public async Task<ActionResult> Cache()
    {
        var disk = Storage.Disk();
        return Data(new { parts = await Storage.Cache(), hits = Meter.CacheHits(), disk = new { disk.free, disk.total }, database = await Base.State(), settings = Settings.State() });
    }

    [HttpPost, Route("/admin/api/cache/clear")]
    public async Task<ActionResult> ClearCache()
    {
        string id = (await Body())["id"]?.ToString();
        if (id is not ("answers" or "images" or "sources" or "resume" or "marks"))
            return Data(new { ok = false }, 400);
        int removed = id == "marks" ? await Base.ClearMarks() : await Task.Run(() => Storage.Clear(id));
        return Data(new { ok = true, removed });
    }

    [HttpGet, Route("/admin/api/settings")]
    public ActionResult GetSettings() => Data(Settings.State());

    [HttpPost, Route("/admin/api/settings")]
    public async Task<ActionResult> SaveSettings()
        => await Saved(async body =>
        {
            var errors = await Settings.Save(body);
            if (errors.Count == 0 && body["keepPositions"] != null)
                await Base.Keep();
            return errors.Count > 0 ? new { ok = false, errors } : new { ok = true, state = Settings.State() };
        });

    async Task<ActionResult> Saved(Func<JObject, Task<object>> save)
    {
        try { return Data(await save(await Body())); }
        catch (JsonReaderException ex) { return Data(new { ok = false, file = "broken", line = ex.LineNumber }); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return Data(new { ok = false, file = "closed" }); }
    }

    [HttpPost, Route("/admin/api/settings/check")]
    public async Task<ActionResult> CheckSettings() => Data(await Settings.Check(await Body()));
    #endregion

    #region server
    [HttpGet, Route("/admin/api/server")]
    public ActionResult Server() => Data(new
    {
        machine = Machine.Current(),
        update = Updates.State(),
        canRestart = ModInit.CanRestart,
        restart = Settings.NeedsRestart,
        port = CoreInit.conf.listen.port,
        sessions = Sessions.List(HttpContext)
    });

    [HttpPost, Route("/admin/api/server/check")]
    public async Task<ActionResult> CheckUpdate() => Data(await Updates.Check());

    [HttpPost, Route("/admin/api/server/update")]
    public ActionResult Update() => Data(new { ok = Updates.Ask() });

    [HttpPost, Route("/admin/api/server/restart")]
    public ActionResult Restart()
    {
        if (!ModInit.CanRestart)
            return Data(new { ok = false });
        ModInit.Restart();
        return Data(new { ok = true });
    }

    [HttpPost, Route("/admin/api/server/password")]
    public async Task<ActionResult> Password()
    {
        var body = await Body();
        string problem = Sessions.ChangePassword(HttpContext, body["current"]?.ToString(), body["next"]?.ToString());
        return Data(new { ok = problem == null, problem });
    }

    [HttpPost, Route("/admin/api/server/sessions/end")]
    public ActionResult EndSessions()
    {
        Sessions.SignOutOthers(HttpContext);
        return Data(new { ok = true });
    }

    [HttpPost, Route("/admin/api/statistics/reset")]
    public ActionResult ResetStatistics()
    {
        Meter.Reset();
        return Data(new { ok = true });
    }
    #endregion
}
