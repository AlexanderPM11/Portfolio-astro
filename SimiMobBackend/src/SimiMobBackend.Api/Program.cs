using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SimiMobBackend.Api.Data;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Options;
using SimiMobBackend.Api.Security;
using SimiMobBackend.Api.Services;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;
var services = builder.Services;

// ---- configuration (appsettings.json < environment variables, e.g. Smtp__Password) --------------------------
services.Configure<SmtpOptions>(config.GetSection("Smtp"));
services.Configure<PortalAdminOptions>(config.GetSection("PortalAdmin"));
services.Configure<SiteOptions>(config.GetSection("Site"));
services.Configure<VisitOptions>(config.GetSection("Visit"));
services.Configure<ChatOptions>(config.GetSection("Chat"));
services.Configure<StorageOptions>(config.GetSection("Storage"));

// ---- data ---------------------------------------------------------------------------------------------------
services.AddDbContext<AppDbContext>(options => options
    .UseNpgsql(config.GetConnectionString("Default")
        ?? throw new InvalidOperationException("Missing connection string 'ConnectionStrings:Default'."))
    .UseSnakeCaseNamingConvention());

// ---- application services -----------------------------------------------------------------------------------
services.AddSingleton(TimeProvider.System);
services.AddSingleton<RateLimitService>();
services.AddSingleton<PasswordService>();
services.AddSingleton<IMailSender, SmtpMailSender>();
services.AddSingleton<FileStorage>();
services.AddScoped<SessionService>();
services.AddScoped<AuthService>();
services.AddScoped<CourseService>();
services.AddScoped<LearningService>();
services.AddScoped<PublicCatalogService>();
services.AddHttpClient<YouTubeInfoService>(client => client.Timeout = TimeSpan.FromSeconds(5));
services.AddHttpClient<ChatService>(client => client.Timeout = TimeSpan.FromSeconds(30));
services.AddHostedService<DatabaseInitializer>();
services.AddHostedService<SessionCleanupService>();

// ---- security -----------------------------------------------------------------------------------------------
services.AddAuthentication(SessionDefaults.Scheme)
    .AddScheme<AuthenticationSchemeOptions, SessionAuthenticationHandler>(SessionDefaults.Scheme, _ => { });
services.AddAuthorization();

// The API is only reachable from the Astro container (private Docker network, no published port), so the
// forwarded headers it sends are trusted: they carry the real visitor IP and the original protocol.
services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
    options.ForwardLimit = 1;
});

builder.WebHost.ConfigureKestrel(kestrel =>
{
    kestrel.AddServerHeader = false;
    // Small by default; upload endpoints raise their own limit.
    kestrel.Limits.MaxRequestBodySize = 1_000_000;
});

services.AddControllers().ConfigureApiBehaviorOptions(options =>
{
    // Binding problems (malformed JSON, wrong types) answer with the same { "error": "..." } body as everything else.
    options.InvalidModelStateResponseFactory = _ => new BadRequestObjectResult(new ErrorResponse("Solicitud no válida."));
});

var app = builder.Build();

app.UseForwardedHeaders();

app.UseExceptionHandler(handler => handler.Run(async context =>
{
    var logger = context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("Unhandled");
    var error = context.Features.Get<IExceptionHandlerFeature>()?.Error;
    if (error is BadHttpRequestException bad)
    {
        context.Response.StatusCode = bad.StatusCode;
        await context.Response.WriteAsJsonAsync(new ErrorResponse(bad.StatusCode == 413 ? "Archivo demasiado grande." : "Solicitud no válida."));
        return;
    }
    // Message only: stack traces and request data stay out of the logs and out of the response.
    logger.LogError("{Type}: {Message}", error?.GetType().Name, error?.Message);
    context.Response.StatusCode = StatusCodes.Status500InternalServerError;
    await context.Response.WriteAsJsonAsync(new ErrorResponse("Error interno del servidor."));
}));

app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Referrer-Policy"] = "no-referrer";
    await next();
});

app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();

/// <summary>Entry point marker so the integration tests can start the API in memory.</summary>
public partial class Program;
