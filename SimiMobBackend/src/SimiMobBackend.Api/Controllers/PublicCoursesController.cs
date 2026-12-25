using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Services;

namespace SimiMobBackend.Api.Controllers;

/// <summary>Anonymous catalog: lets the public site list the courses published from the admin.</summary>
[Route("api/public/courses")]
[AllowAnonymous]
public class PublicCoursesController(PublicCatalogService catalog, FileStorage storage) : ApiControllerBase
{
    [HttpGet]
    public async Task<IReadOnlyList<PublicCourse>> List(CancellationToken ct) => await catalog.ListAsync(ct);

    [HttpGet("{slug}")]
    public async Task<IActionResult> Get(string slug, CancellationToken ct)
    {
        var course = await catalog.GetAsync(slug, ct);
        return course is null ? Error(404, "No encontrado.") : Ok(course);
    }

    [HttpGet("{slug}/cover")]
    public async Task<IActionResult> Cover(string slug, CancellationToken ct)
    {
        var file = await catalog.CoverAsync(slug, ct);
        var rule = file is null ? null : FileStorage.RuleFor(file.Mime);
        var bytes = file is null || rule is null ? null : await storage.ReadAsync(file.StoredName, ct);
        if (bytes is null || rule is null || !rule.Inline) return Error(404, "No encontrado.");

        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.Headers.ContentSecurityPolicy = "default-src 'none'; sandbox";
        Response.Headers.CacheControl = "public, max-age=300";
        return File(bytes, rule.Mime);
    }
}