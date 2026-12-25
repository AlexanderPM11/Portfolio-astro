using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Entities;
using SimiMobBackend.Api.Services;
using SimiMobBackend.Api.Validation;

namespace SimiMobBackend.Api.Controllers;

/// <summary>Course administration. Admin role only: 401 when not signed in, 403 for a student.</summary>
[Route("api/admin")]
[Authorize(Roles = Roles.Admin)]
public class AdminController(CourseService courses, AuthService auth, LearningService learning) : ApiControllerBase
{
    private const long UploadLimit = FileStorage.MaxUploadBytes + 1_000_000;
    private const string CourseInvalid = "Revisa los datos del curso: el título necesita al menos 3 caracteres.";
    private const string ModuleInvalid = "El módulo necesita un título de al menos 2 caracteres.";
    private const string LessonInvalid = "La lección necesita un título de al menos 2 caracteres.";

    // ---- courses -------------------------------------------------------------------------------------------------

    [HttpGet("courses")]
    public async Task<IReadOnlyList<AdminCourseItem>> List(CancellationToken ct) => await courses.AdminListAsync(ct);

    [HttpGet("enrollments")]
    public async Task<IReadOnlyList<EnrollmentDto>> Enrollments(CancellationToken ct) =>
        await courses.EnrollmentsAsync(null, ct);

    [HttpGet("courses/{slug}")]
    public async Task<IActionResult> Get(string slug, CancellationToken ct)
    {
        var course = await courses.GetAsync(slug, ct);
        if (course is null) return Error(404, "No encontrado.");
        return Ok(new AdminCourseResponse(
            CourseService.ToDto(course),
            (await courses.ModulesAsync(slug, ct)).Select(CourseService.ToDto).ToList(),
            (await courses.FilesAsync(slug, ct)).Select(CourseService.ToDto).ToList(),
            await learning.CourseEnrollmentsAsync(slug, ct)));
    }

    [HttpPost("courses")]
    public async Task<IActionResult> Create([FromBody] CourseRequest? body, CancellationToken ct)
    {
        var data = Validators.Course(body);
        if (data is null) return Error(400, CourseInvalid);
        var course = await courses.CreateAsync(data, ct);
        if (course is null) return Error(409, "Ya existe un curso con ese identificador.");
        return CreatedAtAction(nameof(Get), new { slug = course.Slug }, CourseService.ToDto(course));
    }

    [HttpPut("courses/{slug}")]
    public async Task<IActionResult> Update(string slug, [FromBody] CourseRequest? body, CancellationToken ct)
    {
        // The slug in the URL is the identity: a body slug is ignored.
        var data = Validators.Course(body is null ? null : body with { Slug = slug });
        if (data is null) return Error(400, CourseInvalid);
        var course = await courses.UpdateAsync(slug, data, ct);
        return course is null ? Error(404, "No encontrado.") : Ok(CourseService.ToDto(course));
    }

    [HttpPost("courses/{slug}/duplicate")]
    public async Task<IActionResult> Duplicate(string slug, CancellationToken ct)
    {
        var copy = await courses.DuplicateAsync(slug, ct);
        return copy is null ? Error(404, "No encontrado.") : StatusCode(201, CourseService.ToDto(copy));
    }

    [HttpDelete("courses/{slug}")]
    public async Task<IActionResult> Delete(string slug, CancellationToken ct)
    {
        await courses.DeleteAsync(slug, ct);
        return NoContent();
    }

    // ---- modules -------------------------------------------------------------------------------------------------

    [HttpPost("courses/{slug}/modules")]
    public async Task<IActionResult> AddModule(string slug, [FromBody] ModuleRequest? body, CancellationToken ct)
    {
        var title = Validators.ModuleTitle(body);
        if (title is null) return Error(400, ModuleInvalid);
        if (await courses.GetAsync(slug, ct) is null) return Error(404, "No encontrado.");
        var module = await courses.AddModuleAsync(slug, title, ct);
        return StatusCode(201, new ModuleDto(module.Id, module.Position, module.Title, []));
    }

    [HttpPut("courses/{slug}/modules/{id:int}")]
    public async Task<IActionResult> RenameModule(string slug, int id, [FromBody] ModuleRequest? body, CancellationToken ct)
    {
        var title = Validators.ModuleTitle(body);
        if (title is null) return Error(400, ModuleInvalid);
        var module = await courses.RenameModuleAsync(slug, id, title, ct);
        return module is null ? Error(404, "No encontrado.") : Ok(CourseService.ToDto(module));
    }

    [HttpDelete("courses/{slug}/modules/{id:int}")]
    public async Task<IActionResult> DeleteModule(string slug, int id, CancellationToken ct)
    {
        await courses.DeleteModuleAsync(slug, id, ct);
        return NoContent();
    }

    // ---- lessons -------------------------------------------------------------------------------------------------

    [HttpPost("courses/{slug}/modules/{moduleId:int}/lessons")]
    public async Task<IActionResult> AddLesson(string slug, int moduleId, [FromBody] LessonRequest? body, CancellationToken ct)
    {
        var data = Validators.Lesson(body);
        if (data is null) return Error(400, LessonInvalid);
        var lesson = await courses.AddLessonAsync(slug, moduleId, data.Value.Title, data.Value.Body, data.Value.VideoUrl, data.Value.YoutubeId, data.Value.Duration, ct);
        return lesson is null ? Error(404, "No encontrado.") : StatusCode(201, CourseService.ToDto(lesson));
    }

    [HttpPut("courses/{slug}/lessons/{id:int}")]
    public async Task<IActionResult> UpdateLesson(string slug, int id, [FromBody] LessonRequest? body, CancellationToken ct)
    {
        var data = Validators.Lesson(body);
        if (data is null) return Error(400, LessonInvalid);
        var lesson = await courses.UpdateLessonAsync(slug, id, data.Value.Title, data.Value.Body, data.Value.VideoUrl, data.Value.YoutubeId, data.Value.Duration, ct);
        return lesson is null ? Error(404, "No encontrado.") : Ok(CourseService.ToDto(lesson));
    }

    [HttpDelete("courses/{slug}/lessons/{id:int}")]
    public async Task<IActionResult> DeleteLesson(string slug, int id, CancellationToken ct)
    {
        await courses.DeleteLessonAsync(slug, id, ct);
        return NoContent();
    }

    /// <summary>Drag and drop: the whole outline in its new order (also moves lessons between modules).</summary>
    [HttpPut("courses/{slug}/order")]
    public async Task<IActionResult> Reorder(string slug, [FromBody] OrderRequest? body, CancellationToken ct) =>
        await courses.ReorderAsync(slug, body, ct) ? NoContent() : Error(400, "Orden no válido.");

    // ---- files ---------------------------------------------------------------------------------------------------

    [HttpPost("courses/{slug}/files")]
    [RequestSizeLimit(UploadLimit)]
    [RequestFormLimits(MultipartBodyLengthLimit = UploadLimit)]
    public async Task<IActionResult> Upload(string slug, IFormFile? file, [FromForm] string? kind, [FromForm] int? lessonId, CancellationToken ct)
    {
        const string invalid = "Archivo no válido. Permitidos: PNG, JPG, WEBP (portada) y además PDF, ZIP o TXT (material), hasta 25 MB.";
        var fileKind = kind == FileKinds.Cover ? FileKinds.Cover : FileKinds.Resource;
        if (file is null || file.Length is 0 or > FileStorage.MaxUploadBytes) return Error(400, invalid);

        using var memory = new MemoryStream();
        await file.CopyToAsync(memory, ct);
        var bytes = memory.ToArray();
        var check = FileStorage.Check(file.FileName, bytes, fileKind);
        if (check is null) return Error(400, invalid);

        var row = await courses.AddFileAsync(slug, fileKind, lessonId is > 0 ? lessonId : null, file.FileName, check, bytes, ct);
        return row is null ? Error(400, invalid) : StatusCode(201, CourseService.ToDto(row));
    }

    [HttpDelete("courses/{slug}/files/{id:guid}")]
    public async Task<IActionResult> DeleteFile(string slug, Guid id, CancellationToken ct)
    {
        await courses.DeleteFileAsync(slug, id, ct);
        return NoContent();
    }

    // ---- access --------------------------------------------------------------------------------------------------

    [HttpPut("courses/{slug}/enrollments")]
    public async Task<IActionResult> SetEnrollment(string slug, [FromBody] EnrollmentRequest? body, CancellationToken ct)
    {
        const string failed = "No se pudo cambiar el acceso. Revisa que el correo corresponda a una cuenta creada.";
        if (body?.Status is not ("active" or "pending" or "none")) return Error(400, failed);

        var userId = body.UserId is > 0 ? body.UserId : null;
        if (userId is null)
        {
            var email = Validators.Clean(body.Email, 254).ToLowerInvariant();
            userId = (await auth.FindByEmailAsync(email, ct))?.Id;
        }
        if (userId is null || !await courses.SetEnrollmentAsync(userId.Value, slug, body.Status, ct)) return Error(400, failed);
        return NoContent();
    }

    // ---- dashboard -----------------------------------------------------------------------------------------------

    [HttpGet("stats")]
    public async Task<StatsResponse> Stats(CancellationToken ct) => await learning.StatsAsync(ct);

    [HttpGet("students")]
    public async Task<IReadOnlyList<StudentDto>> Students([FromQuery] string? search, CancellationToken ct) =>
        await learning.StudentsAsync(search, ct);

    /// <summary>Preview of a pasted YouTube link: id, thumbnail and (best effort) the video title.</summary>
    [HttpGet("youtube")]
    public async Task<IActionResult> YouTubeInfo([FromQuery] string? url, [FromServices] YouTubeInfoService info, CancellationToken ct)
    {
        var id = YouTube.ExtractId(url);
        if (id is null) return Error(400, "Enlace de YouTube no válido.");
        return Ok(new YouTubeInfoResponse(id, await info.TitleAsync(id, ct), YouTube.Thumbnail(id)));
    }
}