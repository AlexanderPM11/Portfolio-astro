using Microsoft.AspNetCore.Mvc;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Security;

namespace SimiMobBackend.Api.Controllers;

/// <summary>Shared helpers: uniform error body, visitor key and the session cookie.</summary>
[ApiController]
public abstract class ApiControllerBase : ControllerBase
{
    /// <summary>Visitor key for rate limits. The real client IP arrives through the trusted forwarded headers.</summary>
    protected string ClientKey => HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    protected ObjectResult Error(int status, string message) => StatusCode(status, new ErrorResponse(message));

    protected void SetSessionCookie(string token) =>
        Response.Cookies.Append(SessionDefaults.CookieName, token, CookieOptions(TimeSpan.FromDays(SessionDefaults.Days)));

    protected void ClearSessionCookie() =>
        Response.Cookies.Delete(SessionDefaults.CookieName, CookieOptions(null));

    private CookieOptions CookieOptions(TimeSpan? maxAge) => new()
    {
        HttpOnly = true,
        SameSite = SameSiteMode.Lax,
        // The proxy sends X-Forwarded-Proto: https, so this is Secure in production and plain in local development.
        Secure = Request.IsHttps,
        Path = "/",
        MaxAge = maxAge,
    };

    protected void NoStore() => Response.Headers.CacheControl = "private, no-store";
}
