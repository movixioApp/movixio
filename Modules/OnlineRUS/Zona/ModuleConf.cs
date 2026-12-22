using Shared.Models.Base;
using System;

namespace Zona;

public class ModuleConf : BaseSettings, ICloneable
{
    public ModuleConf(string plugin, string host, bool enable = true, bool streamproxy = false)
    {
        this.enable = enable;
        this.plugin = plugin;
        this.streamproxy = streamproxy;

        if (host != null)
            this.host = host.StartsWith("http") ? host : Decrypt(host);
    }

    // ── zona search (Next.js Server Action over plain HTTP) ──
    // POST target path on the zona host the search action is bound to (usually "/").
    public string searchPath { get; set; } = "/";

    // The "next-action" header id — a Next.js build hash. Changes when zona redeploys its
    // frontend; when search returns empty, re-capture from DevTools (Network -> search POST ->
    // request header "next-action") and update this in init.conf. See lampac-playwright-zona memory.
    public string searchAction { get; set; } = "";

    // The "next-router-state-tree" header (url-encoded) the action was captured with.
    public string searchStateTree { get; set; } = "%5B%22%22%2C%7B%22children%22%3A%5B%22__PAGE__%22%2C%7B%7D%2Cnull%2Cnull%5D%7D%2Cnull%2Cnull%2Ctrue%5D";

    // Playwright capture wait budget, seconds (HLS-only movies need the player to fully run + decrypt).
    public int captureTimeout { get; set; } = 35;

    public ModuleConf Clone()
    {
        return (ModuleConf)MemberwiseClone();
    }

    object ICloneable.Clone()
    {
        return MemberwiseClone();
    }
}
