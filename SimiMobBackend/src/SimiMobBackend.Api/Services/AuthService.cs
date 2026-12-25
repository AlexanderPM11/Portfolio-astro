using Microsoft.EntityFrameworkCore;
using SimiMobBackend.Api.Data;
using SimiMobBackend.Api.Entities;
using SimiMobBackend.Api.Security;
using SimiMobBackend.Api.Validation;

namespace SimiMobBackend.Api.Services;

/// <summary>Accounts: registration, credential check, password recovery and profile data.</summary>
public class AuthService(AppDbContext db, PasswordService passwords, SessionService sessions, TimeProvider clock)
{
    public Task<User?> FindByEmailAsync(string email, CancellationToken ct = default) =>
        db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);

    /// <summary>Creates a student account. Null when the email is taken (also when two requests race for it).</summary>
    public async Task<User?> RegisterAsync(string name, string email, string password, string role = Roles.Student, CancellationToken ct = default)
    {
        if (await db.Users.AnyAsync(u => u.Email == email, ct)) return null;
        var user = new User
        {
            Email = email,
            Name = name,
            Role = role,
            PasswordHash = passwords.Hash(password),
            CreatedAt = clock.GetUtcNow(),
        };
        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync(ct);
            return user;
        }
        catch (DbUpdateException)
        {
            db.Entry(user).State = EntityState.Detached;
            return null; // lost a race on the UNIQUE email
        }
    }

    public async Task<User?> AuthenticateAsync(string email, string password, CancellationToken ct = default)
    {
        var user = await FindByEmailAsync(email, ct);
        var ok = passwords.Verify(user?.PasswordHash, password);
        return ok ? user : null;
    }

    // ---- password recovery ------------------------------------------------------------------------------------

    /// <summary>One live token per user; only its hash is stored. Single use, expires in an hour.</summary>
    public async Task<string> CreateResetTokenAsync(int userId, CancellationToken ct = default)
    {
        await db.PasswordResets.Where(r => r.UserId == userId).ExecuteDeleteAsync(ct);
        var token = Tokens.New();
        db.PasswordResets.Add(new PasswordReset
        {
            TokenHash = Tokens.Hash(token),
            UserId = userId,
            ExpiresAt = clock.GetUtcNow().AddMinutes(SessionDefaults.ResetMinutes),
        });
        await db.SaveChangesAsync(ct);
        return token;
    }

    public async Task<bool> IsValidResetTokenAsync(string? token, CancellationToken ct = default)
    {
        if (string.IsNullOrEmpty(token) || token.Length > 200) return false;
        var hash = Tokens.Hash(token);
        var now = clock.GetUtcNow();
        return await db.PasswordResets.AnyAsync(r => r.TokenHash == hash && r.ExpiresAt >= now, ct);
    }

    /// <summary>Sets the new password, burns the token and signs the account out everywhere.</summary>
    public async Task<bool> ResetPasswordAsync(string? token, string? newPassword, CancellationToken ct = default)
    {
        var password = Validators.NewPassword(newPassword);
        if (password is null || string.IsNullOrEmpty(token) || token.Length > 200) return false;
        var hash = Tokens.Hash(token);
        var reset = await db.PasswordResets.FirstOrDefaultAsync(r => r.TokenHash == hash, ct);
        if (reset is null) return false;

        var userId = reset.UserId;
        var expired = reset.ExpiresAt < clock.GetUtcNow();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.PasswordResets.Where(r => r.TokenHash == hash).ExecuteDeleteAsync(ct);
        if (expired)
        {
            await tx.CommitAsync(ct);
            return false;
        }
        var newHash = passwords.Hash(password);
        await db.Users.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s.SetProperty(u => u.PasswordHash, newHash), ct);
        await sessions.DestroyAllAsync(userId, ct);
        await db.PasswordResets.Where(r => r.UserId == userId).ExecuteDeleteAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }

    // ---- profile -------------------------------------------------------------------------------------------------

    public Task SetNameAsync(int userId, string name, CancellationToken ct = default) =>
        db.Users.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s.SetProperty(u => u.Name, name), ct);

    public Task<string?> GetAvatarFileAsync(int userId, CancellationToken ct = default) =>
        db.Users.Where(u => u.Id == userId).Select(u => u.AvatarFile).FirstOrDefaultAsync(ct);

    public Task SetAvatarFileAsync(int userId, string? file, CancellationToken ct = default) =>
        db.Users.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s.SetProperty(u => u.AvatarFile, file), ct);
}
