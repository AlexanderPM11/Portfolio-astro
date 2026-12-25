using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Entities;
using SimiMobBackend.Api.Security;
using SimiMobBackend.Api.Services;

namespace SimiMobBackend.Api.Controllers;

/// <summary>What a signed-in student sees: the catalogue, their courses and the content they have access to.</summary>
[Route("api/portal")]
[Authorize]
public class PortalController(CourseService courses, LearningService learning) : ApiControllerBase
{
    /// <summary>
    /// Courses of the signed-in user with active access (for the "Mis cursos" tab on the home page).
    /// Guests get a normal 200 so there is no console error on every visit of the home page.
    /// </summary>
    [HttpGet("mine")]
    [AllowAnonymous]
    public async Task<ActionResult<MineResponse>> Mine(CancellationToken ct)
    {
        NoStore();
        if (User.Identity?.IsAuthenticated != true) return new MineResponse(false, []);

        var userId = User.UserId();
        var enrolled = await courses.UserEnrollmentsAsync(userId, ct);
        var progress = await learning.ProgressByCourseAsync(userId, ct);
        var published = await courses.ListAsync(true, ct);
        var meta = await courses.MetaAsync(ct);
        var mine = published
            .Where(c => enrolled.TryGetValue(c.Slug, out var e) && e.Status == EnrollmentStatuses.Active)
            .Select(c => new MineCourseDto(c.Slug, c.Title, c.Summary, progress.GetValueOrDefault(c.Slug) ?? LearningService.Progress(0, 0), enrolled[c.Slug].LastLessonId,
                meta.GetValueOrDefault(c.Slug).Lessons, meta.GetValueOrDefault(c.Slug).Minutes))
            .ToList();
        return new MineResponse(true, mine);
    }

    [HttpGet("courses")]
    public async Task<ActionResult<IReadOnlyList<PortalCourseDto>>> Courses(CancellationToken ct)
    {
        NoStore();
        var userId = User.UserId();
        var enrolled = await courses.UserEnrollmentsAsync(userId, ct);
        var progress = await learning.ProgressByCourseAsync(userId, ct);
        var list = await courses.ListAsync(true, ct);
        var meta = await courses.MetaAsync(ct);
        var result = new List<PortalCourseDto>();
        foreach (var course in list)
        {
            var cover = (await courses.FilesAsync(course.Slug, ct)).FirstOrDefault(f => f.Kind == FileKinds.Cover);
            enrolled.TryGetValue(course.Slug, out var enrollment);
            var active = enrollment?.Status == EnrollmentStatuses.Active;
            result.Add(new PortalCourseDto(course.Slug, course.Title, course.Summary, course.Level, course.Published, enrollment?.Status, cover?.Id,
                active ? progress.GetValueOrDefault(course.Slug) ?? LearningService.Progress(0, 0) : null,
                active ? enrollment!.LastLessonId : null,
                meta.GetValueOrDefault(course.Slug).Lessons, meta.GetValueOrDefault(course.Slug).Minutes));
        }
        return result;
    }

    [HttpPost("courses/{slug}/request")]
    public async Task<IActionResult> RequestAccess(string slug, CancellationToken ct)
    {
        var status = await courses.RequestAccessAsync(User.UserId(), slug, ct);
        return status is null ? Error(404, "No encontrado.") : Ok(new StatusResponse(status));
    }

    [HttpGet("courses/{slug}")]
    public async Task<IActionResult> Content(string slug, CancellationToken ct)
    {
        NoStore();
        var userId = User.UserId();
        // Same answer for "does not exist" and "no access": a student cannot probe for unpublished courses.
        if (!await courses.CanAccessContentAsync(userId, User.IsAdmin(), slug, ct)) return Error(404, "No encontrado.");

        var course = await courses.GetAsync(slug, ct);
        var done = await learning.CompletedLessonIdsAsync(userId, slug, ct);
        var modules = (await courses.ModulesAsync(slug, ct)).Select(m => new StudentModuleDto(m.Id, m.Position, m.Title,
            m.Lessons.OrderBy(l => l.Position).ThenBy(l => l.Id)
                .Select(l => new StudentLessonDto(l.Id, l.ModuleId, l.Position, l.Title, l.Body, l.VideoUrl, l.YoutubeId, l.DurationMinutes, done.Contains(l.Id)))
                .ToList())).ToList();
        var files = await courses.FilesAsync(slug, ct);
        var enrollments = await courses.UserEnrollmentsAsync(userId, ct);
        var counts = (await courses.MetaAsync(ct)).GetValueOrDefault(slug);

        return Ok(new CourseContentResponse(
            CourseService.ToDto(course!),
            modules,
            files.Where(f => f.Kind == FileKinds.Resource).Select(CourseService.ToDto).ToList(),
            files.Where(f => f.Kind == FileKinds.Cover).Select(CourseService.ToDto).FirstOrDefault(),
            await learning.ProgressAsync(userId, slug, ct),
            enrollments.GetValueOrDefault(slug)?.LastLessonId,
            counts.Lessons, counts.Minutes));
    }

    [HttpGet("courses/{slug}/lessons/{id:int}/note")]
    public async Task<IActionResult> GetNote(string slug, int id, CancellationToken ct)
    {
        NoStore();
        if (!await courses.CanAccessContentAsync(User.UserId(), User.IsAdmin(), slug, ct)) return Error(404, "No encontrado.");
        return Ok(new NoteResponse(await learning.NoteAsync(User.UserId(), id, ct)));
    }

    [HttpPut("courses/{slug}/lessons/{id:int}/note")]
    public async Task<IActionResult> SetNote(string slug, int id, [FromBody] NoteRequest? body, CancellationToken ct)
    {
        if (!await courses.CanAccessContentAsync(User.UserId(), User.IsAdmin(), slug, ct)) return Error(404, "No encontrado.");
        var text = (body?.Body ?? "").Trim();
        if (text.Length > 4000) return Error(400, "La nota es demasiado larga (máximo 4000 caracteres).");
        return await learning.SetNoteAsync(User.UserId(), slug, id, text, ct) ? NoContent() : Error(404, "No encontrado.");
    }

    [HttpPut("courses/{slug}/lessons/{id:int}/progress")]
    public async Task<IActionResult> SetProgress(string slug, int id, [FromBody] ProgressRequest? body, CancellationToken ct)
    {
        if (!await courses.CanAccessContentAsync(User.UserId(), User.IsAdmin(), slug, ct)) return Error(404, "No encontrado.");
        var progress = await learning.SetCompletedAsync(User.UserId(), slug, id, body?.Completed == true, ct);
        return progress is null ? Error(404, "No encontrado.") : Ok(new ProgressResponse(progress));
    }

    [HttpPost("courses/{slug}/lessons/{id:int}/visit")]
    public async Task<IActionResult> Visit(string slug, int id, CancellationToken ct)
    {
        if (!await courses.CanAccessContentAsync(User.UserId(), User.IsAdmin(), slug, ct)) return Error(404, "No encontrado.");
        return await learning.VisitAsync(User.UserId(), slug, id, ct) ? NoContent() : Error(404, "No encontrado.");
    }
}