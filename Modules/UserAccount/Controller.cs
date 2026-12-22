using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Shared;
using Shared.Attributes;
using Shared.Services;
using System;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web;

namespace UserAccount;

public class UserAccountController : BaseController
{
    #region users.js (client login screen)
    [HttpGet, AllowAnonymous]
    [Staticache(cacheMinutes: 10, always: true, setHeadersNoCache: true)]
    [Route("users.js")]
    [Route("users/js/{token}")]
    public ActionResult UsersJS(string token)
    {
        string plugin = FileCache.ReadAllText($"{ModInit.modpath}/plugin.js", "users.js")
            .Replace("{localhost}", host)
            .Replace("{require_login}", ModInit.conf.require_login ? "true" : "false")
            .Replace("{token}", HttpUtility.UrlEncode(token));

        return ContentTo(plugin, "application/javascript; charset=utf-8");
    }
    #endregion

    #region Register
    [HttpPost, AllowAnonymous]
    [Route("/users/register")]
    public async Task<ActionResult> Register([FromForm] string email, [FromForm] string password, [FromForm] string name)
    {
        email = NormalizeEmail(email);

        if (!IsValidEmail(email))
            return Fail("invalid email");

        if (string.IsNullOrEmpty(password) || password.Length < 4)
            return Fail("password too short");

        using (var sqlDb = SqlContext.Create())
        {
            if (await sqlDb.users.AsNoTracking().AnyAsync(u => u.email == email))
                return Fail("email already registered");

            var user = new UserSqlModel
            {
                email = email,
                password = Accounts.HashPassword(password),
                token = Accounts.NewToken(),
                name = string.IsNullOrWhiteSpace(name) ? email.Split('@')[0] : name.Trim(),
                created = DateTime.UtcNow,
                updated = DateTime.UtcNow
            };

            sqlDb.users.Add(user);
            await sqlDb.SaveChangesAsync();

            return Account(user);
        }
    }
    #endregion

    #region Login
    [HttpPost, AllowAnonymous]
    [Route("/users/login")]
    public async Task<ActionResult> Login([FromForm] string email, [FromForm] string password)
    {
        email = NormalizeEmail(email);

        if (!IsValidEmail(email) || string.IsNullOrEmpty(password))
            return Fail("invalid credentials");

        using (var sqlDb = SqlContext.Create())
        {
            var user = await sqlDb.users.AsNoTracking().FirstOrDefaultAsync(u => u.email == email);

            if (user == null || !Accounts.VerifyPassword(password, user.password))
                return Fail("invalid credentials");

            return Account(user);
        }
    }
    #endregion

    #region Telegram: request code
    [HttpGet, HttpPost, AllowAnonymous]
    [Route("/users/telegram/code")]
    public ActionResult TelegramCode()
    {
        if (!TelegramBot.Enabled)
            return Fail("telegram login disabled");

        string code = TelegramBot.CreatePending();
        string bot = TelegramBot.Bot;

        return Json(new
        {
            secuses = true,
            code,
            bot,
            link = string.IsNullOrEmpty(bot) ? null : $"https://t.me/{bot}?start={code}"
        });
    }
    #endregion

    #region Telegram: poll for confirmation
    [HttpGet, AllowAnonymous]
    [Route("/users/telegram/check")]
    public async Task<ActionResult> TelegramCheck(string code)
    {
        var (status, token) = TelegramBot.Check(code);

        if (status != "confirmed" || string.IsNullOrEmpty(token))
            return Json(new { secuses = false, status });

        using (var sqlDb = SqlContext.Create())
        {
            var user = await sqlDb.users.AsNoTracking().FirstOrDefaultAsync(u => u.token == token);
            if (user == null)
                return Fail("account not found");

            return Account(user);
        }
    }
    #endregion

    #region Telegram: send message to the logged-in user (e.g. a watch-together link)
    [HttpGet, HttpPost, AllowAnonymous]
    [Route("/users/telegram/send")]
    public async Task<ActionResult> TelegramSend([FromQuery] string text, [FromForm] string text_form)
    {
        text = text ?? text_form;

        string token = requestInfo.user_uid;
        if (string.IsNullOrEmpty(token))
            return Fail("no token");

        if (string.IsNullOrWhiteSpace(text) || text.Length > 1000)
            return Fail("no text");

        if (!TelegramBot.Enabled)
            return Fail("telegram disabled");

        using (var sqlDb = SqlContext.Create())
        {
            var user = await sqlDb.users.AsNoTracking().FirstOrDefaultAsync(u => u.token == token);
            if (user == null || string.IsNullOrEmpty(user.telegram_id))
                return Fail("no telegram linked");

            if (!long.TryParse(user.telegram_id, out long chatId))
                return Fail("bad telegram id");

            await TelegramBot.SendToUser(chatId, text);
            return Json(new { secuses = true });
        }
    }
    #endregion

    #region Get (by token)
    [HttpGet, AllowAnonymous]
    [Route("/users/get")]
    public async Task<ActionResult> Get()
    {
        string token = requestInfo.user_uid;
        if (string.IsNullOrEmpty(token))
            return Fail("no token");

        using (var sqlDb = SqlContext.Create())
        {
            var user = await sqlDb.users.AsNoTracking().FirstOrDefaultAsync(u => u.token == token);

            if (user == null)
                return Fail("account not found");

            return Account(user);
        }
    }
    #endregion


    #region response helpers
    ActionResult Account(UserSqlModel user)
    {
        return Json(new
        {
            secuses = true,
            account = new
            {
                email = user.email,
                token = user.token,
                name = user.name,
                profile = new
                {
                    id = 1,
                    name = user.name,
                    icon = "l_1",
                    age = 0,
                    child = false,
                    pincode = ""
                }
            }
        });
    }

    ActionResult Fail(string message)
    {
        return Json(new { secuses = false, message });
    }
    #endregion


    #region email helpers
    static string NormalizeEmail(string email) => email?.Trim().ToLowerInvariant() ?? string.Empty;

    static bool IsValidEmail(string email) =>
        !string.IsNullOrEmpty(email) && Regex.IsMatch(email, "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    #endregion
}
