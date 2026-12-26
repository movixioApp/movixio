using Newtonsoft.Json.Linq;
using Shared;
using Shared.Services;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace NativeAppleTV;

/// <summary>
/// Аккаунт сайта (модуль UserAccount). Модули собираются порознь и классов друг друга не видят,
/// поэтому спрашиваем по HTTP у своего же сервера.
/// </summary>
public static class SiteAccount
{
    public enum State { Found, NotFound, Unavailable }

    /// <summary>
    /// Приставку подтверждает сам человек своим аккаунтом. При включённом accsdb аккаунт сайта доступа не даёт:
    /// там, как и на сервере без UserAccount, решает администратор.
    /// </summary>
    public static async Task<bool> Enabled()
        => !CoreInit.conf.accsdb.enable && await Ask(null) != null;

    public static async Task<State> Find(string token)
    {
        // токен уходит в адрес запроса; остальное сервер и так не принял бы
        if (token == null || !Regex.IsMatch(token, "^[A-Za-z0-9]{16,128}$"))
            return State.NotFound;

        var answer = await Ask(token);
        if (answer == null)
            return State.Unavailable;

        return (string)answer["account"]?["token"] == token ? State.Found : State.NotFound;
    }

    /// <summary>null — модуля UserAccount нет или он сейчас не отвечает.</summary>
    static async Task<JObject> Ask(string token)
    {
        string url = $"http://{CoreInit.conf.listen.localhost}:{CoreInit.conf.listen.port}/users/get";
        var answer = await Http.Get<JObject>(token == null ? url : $"{url}?token={token}", timeoutSeconds: 5);

        // без аккаунта там {"message": …}: false сервер в ответах не пишет
        return answer?["account"] != null || answer?["message"] != null ? answer : null;
    }
}
