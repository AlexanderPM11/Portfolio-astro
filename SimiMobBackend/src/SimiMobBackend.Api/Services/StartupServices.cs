using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SimiMobBackend.Api.Data;
using SimiMobBackend.Api.Entities;
using SimiMobBackend.Api.Options;
using SimiMobBackend.Api.Security;
using SimiMobBackend.Api.Validation;

namespace SimiMobBackend.Api.Services;

/// <summary>
/// Applies pending EF migrations and bootstraps the administrator from the environment
/// (PortalAdmin:Email + PortalAdmin:Password). Runs before the API accepts traffic.
/// </summary>
public class DatabaseInitializer(IServiceScopeFactory scopes, IOptions<PortalAdminOptions> admin, ILogger<DatabaseInitializer> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        // The database container can still be starting: retry a few times before giving up.
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await db.Database.MigrateAsync(ct);
                break;
            }
            catch (Exception ex) when (attempt < 10 && !ct.IsCancellationRequested)
            {
                logger.LogWarning("Database not ready (attempt {Attempt}/10): {Message}", attempt, ex.Message);
                await Task.Delay(TimeSpan.FromSeconds(3), ct);
            }
        }

        try
        {
            var result = await SeedAdminAsync(scope.ServiceProvider.GetRequiredService<AuthService>(), db, ct);
            logger.LogInformation("Portal admin: {Result}", result);
        }
        catch (Exception ex)
        {
            logger.LogError("Portal admin could not be prepared: {Message}", ex.Message);
        }
    }

    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;

    /// <summary>
    /// Creates the account when missing and makes sure it is an admin; never resets the password of an existing one.
    /// Because it exists before anyone can register, nobody else can take that email.
    /// </summary>
    public async Task<string> SeedAdminAsync(AuthService auth, AppDbContext db, CancellationToken ct)
    {
        var email = admin.Value.Email.Trim().ToLowerInvariant();
        var password = admin.Value.Password;
        if (email.Length == 0) return "skipped";

        var existing = await auth.FindByEmailAsync(email, ct);
        if (existing is not null)
        {
            if (existing.Role == Roles.Admin) return "unchanged";
            await db.Users.Where(u => u.Id == existing.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.Role, Roles.Admin), ct);
            return "promoted";
        }

        if (!Validators.IsAccountEmail(email) || password.Length is < Validators.MinPassword or > Validators.MaxPassword) return "skipped";
        await auth.RegisterAsync("Administrador", email, password, Roles.Admin, ct);
        return "created";
    }
}

/// <summary>Deletes expired sessions and recovery tokens once an hour.</summary>
public class SessionCleanupService(IServiceScopeFactory scopes, ILogger<SessionCleanupService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                using var scope = scopes.CreateScope();
                await scope.ServiceProvider.GetRequiredService<SessionService>().PurgeExpiredAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning("Session cleanup failed: {Message}", ex.Message);
            }
        }
    }
}
