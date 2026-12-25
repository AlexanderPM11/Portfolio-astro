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
public class PortalController(CourseService courses) : ApiControllerBase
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

        var enrolled = await courses.UserEnrollmentsAsync(User.UserId(), ct);
        var published = await courses.ListAsync(true, ct);
        var mine = published
            .Where(c => enrolled.GetValueOrDefault(c.Slug) == EnrollmentStatuses.Active)
            .Select(c => new MineCourseDto(c.Slug, c.Title, c.Summary))
            .ToList();
        return new MineResponse(true, mine);
    }

    [HttpGet("courses")]
    public async Task<ActionResult<IReadOnlyList<PortalCourseDto>>> Courses(CancellationToken ct)
    {
        NoStore();
        var enrolled = await courses.UserEnrollmentsAsync(User.UserId(), ct);
        var list = await courses.ListAsync(true, ct);
        var result = new List<PortalCourseDto>();
        foreach (var course in list)
        {
            var cover = (await courses.FilesAsync(course.Slug, ct)).FirstOrDefault(f => f.Kind == FileKinds.Cover);
            result.Add(new PortalCourseDto(course.Slug, course.Title, course.Summary, course.Level, course.Published,
                enrolled.GetValueOrDefault(course.Slug), cover?.Id));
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
        // Same answer for "does not exist" and "no access": a student cannot probe for unpublished courses.
        if (!await courses.CanAccessContentAsync(User.UserId(), User.IsAdmin(), slug, ct)) return Error(404, "No encontrado.");
        var course = await courses.GetAsync(slug, ct);
        var lessons = await courses.LessonsAsync(slug, ct);
        var files = await courses.FilesAsync(slug, ct);
        return Ok(new CourseContentResponse(
            CourseService.ToDto(course!),
            lessons.Select(CourseService.ToDto).ToList(),
            files.Where(f => f.Kind == FileKinds.Resource).Select(CourseService.ToDto).ToList(),
            files.Where(f => f.Kind == FileKinds.Cover).Select(CourseService.ToDto).FirstOrDefault()));
    }
}
