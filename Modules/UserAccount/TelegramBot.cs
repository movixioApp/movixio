using Newtonsoft.Json.Linq;
using System;
using System.Collections.Concurrent;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;

namespace UserAccount;

/// <summary>
/// Telegram-bot login. The client asks for a short code (POST /users/telegram/code) and shows it to the
/// user; the user sends that code to the bot; this background long-poller (getUpdates) links the Telegram
/// account to the code and marks it confirmed; the client then polls (GET /users/telegram/check) and logs in.
/// Pending codes live in memory with a short TTL — no DB row needed.
/// </summary>
public static class TelegramBot
{
    sealed class Pending
    {
        public DateTime created;
        public string accountToken; // set once confirmed by the bot
    }

    static readonly ConcurrentDictionary<string, Pending> pendings = new(StringComparer.OrdinalIgnoreCase);
    static readonly TimeSpan TTL = TimeSpan.FromMinutes(5);

    static HttpClient http = new HttpClient { Timeout = TimeSpan.FromSeconds(40) };
    static CancellationTokenSource cts;

    public static string Token { get; private set; }
    public static string Bot { get; private set; }
    public static bool Enabled => !string.IsNullOrEmpty(Token);


    #region pending API (used by the controller)
    public static string CreatePending()
    {
        Cleanup();

        string code;
        do { code = Accounts.NewCode(6); } while (!pendings.TryAdd(code, new Pending { created = DateTime.UtcNow }));

        return code;
    }

    /// <returns>status one of: confirmed | pending | expired | notfound; token set only when confirmed.</returns>
    public static (string status, string token) Check(string code)
    {
        if (string.IsNullOrWhiteSpace(code))
            return ("notfound", null);

        code = code.Trim();

        if (!pendings.TryGetValue(code, out var p))
            return ("notfound", null);

        if (DateTime.UtcNow - p.created > TTL)
        {
            pendings.TryRemove(code, out _);
            return ("expired", null);
        }

        if (p.accountToken != null)
        {
            pendings.TryRemove(code, out _);
            return ("confirmed", p.accountToken);
        }

        return ("pending", null);
    }
    #endregion


    #region lifecycle
    public static void Start(string token, string bot, string proxy = null)
    {
        Token = token?.Trim();
        Bot = bot?.Trim();

        if (string.IsNullOrEmpty(Token))
            return;

        // a second start (the module loaded again) must not leave the old loop polling too: two getUpdates
        // on one token take turns failing with 409 and split the messages between them
        try { cts?.Cancel(); } catch { }

        // Where Telegram is blocked (e.g. a RU-hosted server), route api.telegram.org through a proxy.
        // .NET supports socks5://, http:// and https:// proxy URLs on WebProxy. Only the bot traffic uses it;
        // the rest of the server keeps its direct connection.
        if (!string.IsNullOrWhiteSpace(proxy))
        {
            try
            {
                var handler = new HttpClientHandler { Proxy = new WebProxy(proxy.Trim()), UseProxy = true };
                http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(40) };
                Serilog.Log.Information("{Class} routing Telegram via proxy {Proxy}", "TelegramBot", proxy.Trim());
            }
            catch (Exception ex) { Serilog.Log.Error(ex, "{Class} {CatchId}", "TelegramBot", "proxy"); }
        }

        cts = new CancellationTokenSource();
        _ = Task.Run(() => Loop(cts.Token));
    }

    public static void Stop()
    {
        try { cts?.Cancel(); } catch { }
    }
    #endregion


    #region long-poll loop
    static async Task Loop(CancellationToken ct)
    {
        long offset = 0;
        int fails = 0;

        while (!ct.IsCancellationRequested)
        {
            try
            {
                string url = $"https://api.telegram.org/bot{Token}/getUpdates?timeout=25&offset={offset}";
                string resp = await http.GetStringAsync(url, ct).ConfigureAwait(false);

                var j = JObject.Parse(resp);
                if (j["ok"]?.Value<bool>() != true || j["result"] is not JArray updates)
                {
                    await SafeDelay(3000, ct);
                    continue;
                }

                fails = 0;
                foreach (var upd in updates)
                {
                    offset = upd["update_id"].Value<long>() + 1;

                    var msg = upd["message"];
                    string text = msg?["text"]?.Value<string>();
                    if (string.IsNullOrWhiteSpace(text))
                        continue;

                    // sent while the bot was not polling: its code has expired anyway, no answer
                    long date = msg["date"]?.Value<long>() ?? 0;
                    if (date > 0 && DateTimeOffset.UtcNow.ToUnixTimeSeconds() - date > TTL.TotalSeconds)
                        continue;

                    long chatId = msg["chat"]?["id"]?.Value<long>() ?? 0;
                    long fromId = msg["from"]?["id"]?.Value<long>() ?? 0;
                    string username = msg["from"]?["username"]?.Value<string>();

                    await Handle(text.Trim(), chatId, fromId, username).ConfigureAwait(false);
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                // HttpClient's timeout is a TaskCanceledException too: a request that hung (the proxy, the tunnel)
                // used to end the loop above, and the bot stayed silent until the server restarted
                Serilog.Log.Error(ex, "{Class} {CatchId}", "TelegramBot", "loop");
                fails = Math.Min(fails + 1, 10);
                await SafeDelay(3000 * fails, ct);
            }
        }
    }

    static async Task Handle(string text, long chatId, long fromId, string username)
    {
        string code = text;

        if (code.StartsWith("/start", StringComparison.OrdinalIgnoreCase))
        {
            var parts = code.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries);
            code = parts.Length > 1 ? parts[1].Trim() : string.Empty;

            if (code.Length == 0)
            {
                await Send(chatId, "Отправьте код из приложения, чтобы войти.");
                return;
            }
        }

        Cleanup();

        if (!pendings.TryGetValue(code, out var p) || DateTime.UtcNow - p.created > TTL)
        {
            await Send(chatId, "❌ Код не найден или истёк. Запросите новый код в приложении.");
            return;
        }

        if (fromId == 0)
        {
            await Send(chatId, "Не удалось определить пользователя Telegram.");
            return;
        }

        try
        {
            using (var db = SqlContext.Create())
            {
                var user = await Accounts.FindOrCreateByTelegramAsync(db, fromId, username).ConfigureAwait(false);
                p.accountToken = user.token;
            }

            await Send(chatId, "✅ Вход выполнен! Вернитесь в приложение.");
        }
        catch (Exception ex)
        {
            Serilog.Log.Error(ex, "{Class} {CatchId}", "TelegramBot", "confirm");
            await Send(chatId, "Ошибка сервера, попробуйте позже.");
        }
    }

    static async Task Send(long chatId, string text)
    {
        try
        {
            string url = $"https://api.telegram.org/bot{Token}/sendMessage?chat_id={chatId}&text={Uri.EscapeDataString(text)}";
            await http.GetStringAsync(url).ConfigureAwait(false);
        }
        catch { }
    }

    // Публичная отправка сообщения пользователю (напр. ссылка на совместный просмотр в его личку).
    // Для лички Telegram chatId == telegram_id (user id), который хранится в аккаунте.
    public static Task SendToUser(long chatId, string text)
    {
        if (!Enabled || chatId == 0 || string.IsNullOrWhiteSpace(text))
            return Task.CompletedTask;

        return Send(chatId, text);
    }

    static void Cleanup()
    {
        var now = DateTime.UtcNow;
        foreach (var kv in pendings)
        {
            if (now - kv.Value.created > TTL)
                pendings.TryRemove(kv.Key, out _);
        }
    }

    static async Task SafeDelay(int ms, CancellationToken ct)
    {
        try { await Task.Delay(ms, ct).ConfigureAwait(false); } catch { }
    }
    #endregion
}
