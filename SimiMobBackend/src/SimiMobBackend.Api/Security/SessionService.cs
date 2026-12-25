using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using SimiMobBackend.Api.Data;
using SimiMobBackend.Api.Entities;

namespace SimiMobBackend.Api.Security;

public static class SessionDefaults
{
    public const string Scheme = "Session";
    public const string CookieName = "session";
    public const int Days = 14;
    public const int ResetMinutes = 60;
}

public static class Tokens
{
    /// <summary>32 random bytes, URL safe. This is what the browser holds; only its hash is stored.</summary>
    public static string New() => Base64Url(RandomNumberGenerator.GetBytes(32));

    public static string Hash(string token) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private static string Base64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}

/// <summary>Creates, validates and revokes the server-side sessions behind the "session" cookie.</summary>
public class SessionService(AppDbContext db, TimeProvider clock)
{
    public async Task<string> CreateAsync(int userId, CancellationToken ct = default)
    {
        var token = Tokens.New();
        db.Sessions.Add(new Session
        {
            TokenHash = Tokens.Hash(token),
            UserId = userId,
            ExpiresAt = clock.GetUtcNow().AddDays(SessionDefaults.Days),
        });
        await db.SaveChangesAsync(ct);
        return token;
    }

    /// <summary>The user behind a token, or null when it is unknown or expired (expired ones are deleted).</summary>
    public async Task<User?> ResolveAsync(string? token, CancellationToken ct = default)
    {
        if (string.IsNullOrEmpty(token) || token.Length > 200) return null;
        var hash = Tokens.Hash(token);
        var session = await db.Sessions.Include(s => s.User).FirstOrDefaultAsync(s => s.TokenHash == hash, ct);
        if (session is null) return null;
        if (session.ExpiresAt < clock.GetUtcNow())
        {
            db.Sessions.Remove(session);
            await db.SaveChangesAsync(ct);
            return null;
        }
        return session.User;
    }

    public async Task DestroyAsync(string? token, CancellationToken ct = default)
    {
        if (string.IsNullOrEmpty(token) || token.Length > 200) return;
        var hash = Tokens.Hash(token);
        await db.Sessions.Where(s => s.TokenHash == hash).ExecuteDeleteAsync(ct);
    }

    public Task DestroyAllAsync(int userId, CancellationToken ct = default) =>
        db.Sessions.Where(s => s.UserId == userId).ExecuteDeleteAsync(ct);

    public async Task PurgeExpiredAsync(CancellationToken ct = default)
    {
        var now = clock.GetUtcNow();
        await db.Sessions.Where(s => s.ExpiresAt < now).ExecuteDeleteAsync(ct);
        await db.PasswordResets.Where(r => r.ExpiresAt < now).ExecuteDeleteAsync(ct);
    }
}
