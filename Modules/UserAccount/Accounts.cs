using Microsoft.EntityFrameworkCore;
using System;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;

namespace UserAccount;

/// <summary>
/// Account primitives shared by the HTTP controller and the Telegram bot:
/// password hashing, token/code generation and Telegram-linked user provisioning.
/// </summary>
public static class Accounts
{
    const int Pbkdf2Iterations = 100_000;

    // Unambiguous alphabet for user-typed login codes (no 0/O/1/I).
    const string CodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public static string NewToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(20)).ToLowerInvariant();

    public static string NewCode(int length = 6)
    {
        var sb = new StringBuilder(length);
        for (int i = 0; i < length; i++)
            sb.Append(CodeAlphabet[RandomNumberGenerator.GetInt32(CodeAlphabet.Length)]);

        return sb.ToString();
    }

    public static string HashPassword(string password)
    {
        byte[] salt = RandomNumberGenerator.GetBytes(16);
        byte[] hash = Rfc2898DeriveBytes.Pbkdf2(
            Encoding.UTF8.GetBytes(password), salt, Pbkdf2Iterations, HashAlgorithmName.SHA256, 32);

        return $"{Convert.ToBase64String(salt)}:{Convert.ToBase64String(hash)}";
    }

    public static bool VerifyPassword(string password, string stored)
    {
        if (string.IsNullOrEmpty(stored))
            return false;

        var parts = stored.Split(':');
        if (parts.Length != 2)
            return false;

        try
        {
            byte[] salt = Convert.FromBase64String(parts[0]);
            byte[] expected = Convert.FromBase64String(parts[1]);
            byte[] actual = Rfc2898DeriveBytes.Pbkdf2(
                Encoding.UTF8.GetBytes(password), salt, Pbkdf2Iterations, HashAlgorithmName.SHA256, expected.Length);

            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch
        {
            return false;
        }
    }

    /// <summary>
    /// Fetch the account linked to this Telegram user, creating one on first login.
    /// </summary>
    public static async Task<UserSqlModel> FindOrCreateByTelegramAsync(SqlContext db, long telegramId, string telegramUsername)
    {
        string tgKey = telegramId.ToString();

        var user = await db.users.FirstOrDefaultAsync(u => u.telegram_id == tgKey);
        if (user != null)
        {
            if (!string.IsNullOrEmpty(telegramUsername) && user.telegram_username != telegramUsername)
            {
                user.telegram_username = telegramUsername;
                user.updated = DateTime.UtcNow;
                db.users.Update(user);
                await db.SaveChangesAsync();
            }

            return user;
        }

        user = new UserSqlModel
        {
            email = $"tg{telegramId}@telegram.local",
            password = HashPassword(NewToken()), // random, unusable — Telegram users don't log in by password
            token = NewToken(),
            name = string.IsNullOrEmpty(telegramUsername) ? $"tg{telegramId}" : telegramUsername,
            telegram_id = tgKey,
            telegram_username = telegramUsername,
            created = DateTime.UtcNow,
            updated = DateTime.UtcNow
        };

        db.users.Add(user);
        await db.SaveChangesAsync();

        return user;
    }
}
