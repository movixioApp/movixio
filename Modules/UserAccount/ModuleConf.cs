using Shared.Models.Module;

namespace UserAccount;

public class ModuleConf : ModuleBaseConf
{
    public TelegramConf telegram { get; set; } = new TelegramConf();

    /// <summary>Require sign-in before watching anything — blocks the player until the user logs in.
    /// Default false so nothing changes until explicitly enabled in init.conf.</summary>
    public bool require_login { get; set; }
}

public class TelegramConf
{
    /// <summary>Enable Telegram-bot login (code confirmed inside the bot).</summary>
    public bool enable { get; set; }

    /// <summary>Bot API token from @BotFather. Keep it in a gitignored init.conf, never in source.</summary>
    public string token { get; set; }

    /// <summary>Bot username without '@' (used to build the t.me link shown to the user).</summary>
    public string bot { get; set; }

    /// <summary>Optional proxy for reaching api.telegram.org where Telegram is blocked
    /// (e.g. "socks5://xray:10808"). Applies ONLY to bot traffic.</summary>
    public string proxy { get; set; }
}
