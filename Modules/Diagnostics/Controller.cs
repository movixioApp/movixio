using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Newtonsoft.Json;
using Shared;
using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Diagnostics;

public class DiagnosticsController : BaseController
{
    const int MaxBody = 64 * 1024;

    /// <summary>Another server's error report (Diagnostics.receiver). Unknown fields are dropped, long ones refused.</summary>
    [HttpPost, AllowAnonymous]
    [Route("diag/report")]
    async public Task<ActionResult> Accept()
    {
        if (!ModInit.conf.receiver)
            return NotFound();

        if (Request.ContentLength is null or <= 0 or > MaxBody)
            return StatusCode(413);

        var buffer = new byte[(int)Request.ContentLength.Value];
        try
        {
            await Request.Body.ReadExactlyAsync(buffer, HttpContext.RequestAborted);
        }
        catch (EndOfStreamException)
        {
            return BadRequest();
        }

        Report report;
        try
        {
            report = JsonConvert.DeserializeObject<Report>(Encoding.UTF8.GetString(buffer), new JsonSerializerSettings { MaxDepth = 8 });
        }
        catch (JsonException)
        {
            return BadRequest();
        }

        if (!Valid(report))
            return BadRequest();

        Inbox.Add(requestInfo.IP, report);
        return NoContent();
    }

    static bool Valid(Report r)
    {
        static bool Short(string s, int max) => s == null || s.Length <= max;

        return r != null && r.v == 1
            && Guid.TryParse(r.install, out _)
            && Short(r.version, 100) && Short(r.os, 200) && Short(r.arch, 20)
            && r.errors is { Count: > 0 and <= 50 }
            && r.errors.All(e => e != null && Short(e.type, 300) && Short(e.inner, 300) && Short(e.source, 20)
                && (e.stack == null || (e.stack.Count <= 20 && e.stack.All(s => Short(s, 500)))));
    }
}
