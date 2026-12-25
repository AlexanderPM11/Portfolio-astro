using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SimiMobBackend.Api.Data;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Options;
using SimiMobBackend.Api.Security;
using SimiMobBackend.Api.Services;
using SimiMobBackend.Api.Validation;

namespace SimiMobBackend.Api.Controllers;

[Route("api/auth")]
[AllowAnonymous]
public class AuthController(
    AuthService auth,
    SessionService sessions,
    AppDbContext db,
    RateLimitService limits,
    IMailSender mail,
    IOptions<SiteOptions> site,
    ILogger<AuthController> logger) : ApiControllerBase
{
    private const string GenericDown = "Demasiados intentos. Prueba más tarde.";

    /// <summary>Who is signed in: lets the static header show the profile circle. Never cached.</summary>
    [HttpGet("me")]
    public async Task<ActionResult<MeResponse>> Me(CancellationToken ct)
    {
        NoStore();
        if (User.Identity?.IsAuthenticated != true) return new MeResponse(null);
        var id = User.UserId();
        var avatar = await db.Users.AnyAsync(u => u.Id == id && u.AvatarFile != null, ct);
        return new MeResponse(new UserDto(User.Identity!.Name ?? "", User.FindFirst(System.Security.Claims.ClaimTypes.Email)!.Value,
            User.FindFirst(System.Security.Claims.ClaimTypes.Role)!.Value, avatar));
    }

    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequest? body, CancellationToken ct)
    {
        if (!limits.TryAcquire(RateRules.AuthOverall, "all")) return Error(429, GenericDown);
        if (!limits.TryAcquire(RateRules.Register, ClientKey))
            return Error(429, "Demasiados registros desde tu conexión. Prueba más tarde.");

        var data = Validators.Registration(body);
        if (data is null)
            return Error(400, "Revisa los datos: nombre, correo válido y una contraseña de al menos 10 caracteres.");

        var user = await auth.RegisterAsync(data.Value.Name, data.Value.Email, data.Value.Password, ct: ct);
        if (user is null) return Error(409, "Ya existe una cuenta con ese correo.");

        SetSessionCookie(await sessions.CreateAsync(user.Id, ct));
        return StatusCode(201, new AuthResponse(true, user.Role));
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest? body, CancellationToken ct)
    {
        if (!limits.TryAcquire(RateRules.AuthOverall, "all")) return Error(429, GenericDown);
        var login = Validators.Login(body?.Email, body?.Password);
        if (login is null) return Error(401, "Correo o contraseña incorrectos.");
        if (!limits.TryAcquire(RateRules.LoginIp, ClientKey) || !limits.TryAcquire(RateRules.LoginEmail, login.Value.Email))
            return Error(429, "Demasiados intentos. Prueba en unos minutos.");

        var user = await auth.AuthenticateAsync(login.Value.Email, login.Value.Password, ct);
        if (user is null) return Error(401, "Correo o contraseña incorrectos.");

        SetSessionCookie(await sessions.CreateAsync(user.Id, ct));
        return Ok(new AuthResponse(true, user.Role));
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        await sessions.DestroyAsync(Request.Cookies[SessionDefaults.CookieName], ct);
        ClearSessionCookie();
        return NoContent();
    }

    [HttpPost("forgot")]
    public async Task<IActionResult> Forgot([FromBody] ForgotRequest? body, CancellationToken ct)
    {
        if (!limits.TryAcquire(RateRules.AuthOverall, "all")) return Error(429, GenericDown);

        // The answer is always the same, so nobody can discover which emails have an account.
        var generic = Ok(new OkResponse());
        var login = Validators.Login(body?.Email, "x");
        if (login is null) return generic;
        if (!limits.TryAcquire(RateRules.ForgotIp, ClientKey) || !limits.TryAcquire(RateRules.ForgotEmail, login.Value.Email))
            return Error(429, "Demasiadas solicitudes. Prueba en una hora.");

        // Checked before looking the account up so the answer is the same whether it exists or not.
        if (!mail.IsConfigured)
        {
            logger.LogError("Password recovery: the SMTP configuration is incomplete.");
            return Error(503, "El envío de correos no está disponible en este momento.");
        }

        var user = await auth.FindByEmailAsync(login.Value.Email, ct);
        if (user is null) return generic;

        // The link host is fixed (never taken from request headers) so it cannot be hijacked.
        var token = await auth.CreateResetTokenAsync(user.Id, ct);
        var link = $"{site.Value.Url.TrimEnd('/')}/restablecer?token={token}";
        try
        {
            await mail.SendAsync(MailComposer.Reset(user.Email, link, SessionDefaults.ResetMinutes), ct);
        }
        catch (Exception ex)
        {
            // Only the error text: never the token or the credentials.
            logger.LogError("Password recovery: the mail could not be sent: {Message}", ex.Message);
            return Error(502, "No se pudo enviar el correo. Inténtalo más tarde.");
        }
        return generic;
    }

    [HttpGet("reset/validate")]
    public async Task<ActionResult<ValidResponse>> ValidateReset([FromQuery] string? token, CancellationToken ct)
    {
        NoStore();
        return new ValidResponse(await auth.IsValidResetTokenAsync(token, ct));
    }

    [HttpPost("reset")]
    public async Task<IActionResult> Reset([FromBody] ResetRequest? body, CancellationToken ct)
    {
        if (!limits.TryAcquire(RateRules.AuthOverall, "all")) return Error(429, GenericDown);
        if (!limits.TryAcquire(RateRules.Reset, ClientKey)) return Error(429, GenericDown);

        var ok = await auth.ResetPasswordAsync(body?.Token, body?.Password, ct);
        return ok
            ? Ok(new OkResponse())
            : Error(400, "El enlace no es válido o venció, o la contraseña tiene menos de 10 caracteres. Pide uno nuevo.");
    }
}
