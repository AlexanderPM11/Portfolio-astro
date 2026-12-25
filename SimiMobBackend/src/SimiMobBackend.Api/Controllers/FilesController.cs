using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SimiMobBackend.Api.Entities;
using SimiMobBackend.Api.Security;
using SimiMobBackend.Api.Services;

namespace SimiMobBackend.Api.Controllers;

/// <summary>Files are never served from a public folder: every request is checked against the session.</summary>
[Route("api/files")]
[Authorize]
public class FilesController(CourseService courses, FileStorage storage) : ApiControllerBase
{
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
    {
        var file = await courses.GetFileAsync(id, ct);
        if (file is null) return Error(404, "No encontrado.");

        // A cover only needs a login and a published course; resources need active access.
        bool allowed;
        if (file.Kind == FileKinds.Cover)
        {
            var course = await courses.GetAsync(file.CourseSlug, ct);
            allowed = User.IsAdmin() || course?.Published == true;
        }
        else
        {
            allowed = await courses.CanAccessContentAsync(User.UserId(), User.IsAdmin(), file.CourseSlug, ct);
        }
        if (!allowed) return Error(404, "No encontrado.");

        var bytes = await storage.ReadAsync(file.StoredName, ct);
        var rule = FileStorage.RuleFor(file.Mime);
        if (bytes is null || rule is null) return Error(404, "No encontrado.");

        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.Headers.ContentSecurityPolicy = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox";
        NoStore();
        var safeName = FileStorage.SafeName(file.OriginalName);
        Response.Headers.ContentDisposition = $"{(rule.Inline ? "inline" : "attachment")}; filename=\"{safeName}\"";
        return File(bytes, rule.Mime);
    }
}
