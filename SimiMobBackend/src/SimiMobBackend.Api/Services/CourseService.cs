using Microsoft.EntityFrameworkCore;
using SimiMobBackend.Api.Data;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Entities;
using SimiMobBackend.Api.Validation;

namespace SimiMobBackend.Api.Services;

/// <summary>Courses, modules, lessons, material and enrollments.</summary>
public class CourseService(AppDbContext db, FileStorage storage, TimeProvider clock)
{
    // ---- mapping -------------------------------------------------------------------------------------------------

    public static IReadOnlyList<string> RequirementList(string text) =>
        text.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    public static PriceDto? PriceOf(Course c) => c.PriceAmount is > 0 ? new PriceDto(c.PriceAmount.Value, c.PriceCurrency) : null;

    public static CourseDto ToDto(Course c) => new(c.Slug, c.Title, c.Summary, c.Description, c.Level, c.Published,
        c.Area, c.Outcome, c.Audience, RequirementList(c.Requirements), PriceOf(c));
    public static LessonDto ToDto(Lesson l) => new(l.Id, l.ModuleId, l.Position, l.Title, l.Body, l.VideoUrl, l.YoutubeId, l.DurationMinutes);
    public static FileDto ToDto(StoredFile f) => new(f.Id, f.Kind, f.LessonId, f.OriginalName, f.Mime, f.Size);

    public static ModuleDto ToDto(CourseModule m) =>
        new(m.Id, m.Position, m.Title, m.Lessons.OrderBy(l => l.Position).ThenBy(l => l.Id).Select(ToDto).ToList());

    // ---- courses -------------------------------------------------------------------------------------------------

    public Task<Course?> GetAsync(string slug, CancellationToken ct = default) =>
        db.Courses.AsNoTracking().FirstOrDefaultAsync(c => c.Slug == slug, ct);

    public async Task<List<Course>> ListAsync(bool publishedOnly, CancellationToken ct = default)
    {
        var query = db.Courses.AsNoTracking();
        if (publishedOnly) query = query.Where(c => c.Published);
        return await query.OrderByDescending(c => c.CreatedAt).ThenBy(c => c.Slug).ToListAsync(ct);
    }

    /// <summary>Every course with the counters the admin dashboard shows.</summary>
    public async Task<List<AdminCourseItem>> AdminListAsync(CancellationToken ct = default)
    {
        var courses = await ListAsync(false, ct);
        var modules = await db.Modules.GroupBy(m => m.CourseSlug).Select(g => new { Slug = g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Slug, x => x.N, ct);
        var lessons = await db.Lessons.GroupBy(l => l.CourseSlug).Select(g => new { Slug = g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Slug, x => x.N, ct);
        var active = await db.Enrollments.Where(e => e.Status == EnrollmentStatuses.Active).GroupBy(e => e.CourseSlug).Select(g => new { Slug = g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Slug, x => x.N, ct);
        var pending = await db.Enrollments.Where(e => e.Status == EnrollmentStatuses.Pending).GroupBy(e => e.CourseSlug).Select(g => new { Slug = g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Slug, x => x.N, ct);
        return courses.Select(c => new AdminCourseItem(c.Slug, c.Title, c.Summary, c.Description, c.Level, c.Published,
            c.Area, c.Outcome, c.Audience, RequirementList(c.Requirements), PriceOf(c),
            modules.GetValueOrDefault(c.Slug), lessons.GetValueOrDefault(c.Slug), active.GetValueOrDefault(c.Slug), pending.GetValueOrDefault(c.Slug))).ToList();
    }

    private static void Apply(Course course, CourseInput data)
    {
        course.Title = data.Title;
        course.Summary = data.Summary;
        course.Description = data.Description;
        course.Level = data.Level;
        course.Published = data.Published;
        course.Area = data.Area;
        course.Outcome = data.Outcome;
        course.Audience = data.Audience;
        course.Requirements = string.Join('\n', data.Requirements);
        course.PriceAmount = data.Price?.Amount;
        course.PriceCurrency = data.Price?.Currency ?? "USD";
    }

    /// <summary>Creates a course. Null when the slug is already taken (a title never overwrites another course).</summary>
    public async Task<Course?> CreateAsync(CourseInput data, CancellationToken ct = default)
    {
        if (await db.Courses.AnyAsync(c => c.Slug == data.Slug, ct)) return null;
        var now = clock.GetUtcNow();
        var course = new Course { Slug = data.Slug, CreatedAt = now, UpdatedAt = now };
        Apply(course, data);
        db.Courses.Add(course);
        try
        {
            await db.SaveChangesAsync(ct);
            return course;
        }
        catch (DbUpdateException)
        {
            db.Entry(course).State = EntityState.Detached;
            return null;
        }
    }

    public async Task<Course?> UpdateAsync(string slug, CourseInput data, CancellationToken ct = default)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Slug == slug, ct);
        if (course is null) return null;
        Apply(course, data);
        course.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        return course;
    }

    /// <summary>
    /// Copies the course (details, modules, lessons with their videos) under a free "-copia" slug, unpublished.
    /// Files, enrollments and progress are not copied. Null when the source does not exist.
    /// </summary>
    public async Task<Course?> DuplicateAsync(string slug, CancellationToken ct = default)
    {
        var source = await db.Courses.AsNoTracking().FirstOrDefaultAsync(c => c.Slug == slug, ct);
        if (source is null) return null;

        var baseSlug = (source.Slug.Length > 53 ? source.Slug[..53] : source.Slug) + "-copia";
        var copySlug = baseSlug;
        for (var n = 2; await db.Courses.AnyAsync(c => c.Slug == copySlug, ct); n++) copySlug = $"{baseSlug}-{n}";

        var title = $"{source.Title} (copia)";
        var now = clock.GetUtcNow();
        var copy = new Course
        {
            Slug = copySlug, Title = title.Length > 120 ? title[..120] : title, Summary = source.Summary, Description = source.Description,
            Level = source.Level, Published = false, Area = source.Area, Outcome = source.Outcome, Audience = source.Audience,
            Requirements = source.Requirements, PriceAmount = source.PriceAmount, PriceCurrency = source.PriceCurrency,
            CreatedAt = now, UpdatedAt = now,
        };
        foreach (var module in await ModulesAsync(slug, ct))
        {
            copy.Modules.Add(new CourseModule
            {
                Position = module.Position,
                Title = module.Title,
                Lessons = module.Lessons.OrderBy(l => l.Position).ThenBy(l => l.Id).Select(l => new Lesson
                {
                    CourseSlug = copySlug, Position = l.Position, Title = l.Title, Body = l.Body, VideoUrl = l.VideoUrl,
                    YoutubeId = l.YoutubeId, DurationMinutes = l.DurationMinutes,
                }).ToList(),
            });
        }
        db.Courses.Add(copy);
        await db.SaveChangesAsync(ct);
        return copy;
    }
    /// <summary>Deletes the course; modules, lessons, file rows, progress and enrollments go with it (cascade) and so do the stored files.</summary>
    public async Task<bool> DeleteAsync(string slug, CancellationToken ct = default)
    {
        var stored = await db.Files.Where(f => f.CourseSlug == slug).Select(f => f.StoredName).ToListAsync(ct);
        var deleted = await db.Courses.Where(c => c.Slug == slug).ExecuteDeleteAsync(ct);
        foreach (var name in stored) storage.Remove(name);
        return deleted > 0;
    }

    /// <summary>Lesson count and total minutes per course (for cards and the player header).</summary>
    public async Task<Dictionary<string, (int Lessons, int Minutes)>> MetaAsync(CancellationToken ct = default)
    {
        var rows = await db.Lessons.GroupBy(l => l.CourseSlug)
            .Select(g => new { Slug = g.Key, Lessons = g.Count(), Minutes = g.Sum(l => l.DurationMinutes ?? 0) })
            .ToListAsync(ct);
        return rows.ToDictionary(r => r.Slug, r => (r.Lessons, r.Minutes));
    }

    // ---- modules -------------------------------------------------------------------------------------------------

    /// <summary>The course outline: modules in order, each with its lessons in order.</summary>
    public async Task<List<CourseModule>> ModulesAsync(string slug, CancellationToken ct = default)
    {
        var modules = await db.Modules.AsNoTracking().Include(m => m.Lessons).Where(m => m.CourseSlug == slug).ToListAsync(ct);
        return modules.OrderBy(m => m.Position).ThenBy(m => m.Id).ToList();
    }

    public async Task<CourseModule> AddModuleAsync(string slug, string title, CancellationToken ct = default)
    {
        var next = (await db.Modules.Where(m => m.CourseSlug == slug).MaxAsync(m => (int?)m.Position, ct) ?? 0) + 1;
        var module = new CourseModule { CourseSlug = slug, Position = next, Title = title };
        db.Modules.Add(module);
        await db.SaveChangesAsync(ct);
        return module;
    }

    public async Task<CourseModule?> RenameModuleAsync(string slug, int id, string title, CancellationToken ct = default)
    {
        var module = await db.Modules.Include(m => m.Lessons).FirstOrDefaultAsync(m => m.CourseSlug == slug && m.Id == id, ct);
        if (module is null) return null;
        module.Title = title;
        await db.SaveChangesAsync(ct);
        return module;
    }

    public async Task<bool> DeleteModuleAsync(string slug, int id, CancellationToken ct = default)
    {
        var lessonIds = await db.Lessons.Where(l => l.ModuleId == id && l.CourseSlug == slug).Select(l => l.Id).ToListAsync(ct);
        var stored = await db.Files.Where(f => f.LessonId != null && lessonIds.Contains(f.LessonId.Value)).Select(f => f.StoredName).ToListAsync(ct);
        var deleted = await db.Modules.Where(m => m.CourseSlug == slug && m.Id == id).ExecuteDeleteAsync(ct);
        foreach (var name in stored) storage.Remove(name);
        if (deleted == 0) return false;
        await RenumberModulesAsync(slug, ct);
        return true;
    }

    private async Task RenumberModulesAsync(string slug, CancellationToken ct)
    {
        var modules = await db.Modules.Where(m => m.CourseSlug == slug).OrderBy(m => m.Position).ThenBy(m => m.Id).ToListAsync(ct);
        for (var i = 0; i < modules.Count; i++) modules[i].Position = i + 1;
        await db.SaveChangesAsync(ct);
    }

    // ---- lessons -------------------------------------------------------------------------------------------------

    /// <summary>Appends a lesson to the module. Null when the module does not belong to the course.</summary>
    public async Task<Lesson?> AddLessonAsync(string slug, int moduleId, string title, string body, string? videoUrl, string? youtubeId, int? duration, CancellationToken ct = default)
    {
        if (!await db.Modules.AnyAsync(m => m.Id == moduleId && m.CourseSlug == slug, ct)) return null;
        var next = (await db.Lessons.Where(l => l.ModuleId == moduleId).MaxAsync(l => (int?)l.Position, ct) ?? 0) + 1;
        var lesson = new Lesson { CourseSlug = slug, ModuleId = moduleId, Position = next, Title = title, Body = body, VideoUrl = videoUrl, YoutubeId = youtubeId, DurationMinutes = duration };
        db.Lessons.Add(lesson);
        await db.SaveChangesAsync(ct);
        return lesson;
    }

    public async Task<Lesson?> UpdateLessonAsync(string slug, int id, string title, string body, string? videoUrl, string? youtubeId, int? duration, CancellationToken ct = default)
    {
        var lesson = await db.Lessons.FirstOrDefaultAsync(l => l.CourseSlug == slug && l.Id == id, ct);
        if (lesson is null) return null;
        lesson.Title = title;
        lesson.Body = body;
        lesson.VideoUrl = videoUrl;
        lesson.YoutubeId = youtubeId;
        lesson.DurationMinutes = duration;
        await db.SaveChangesAsync(ct);
        return lesson;
    }

    public async Task DeleteLessonAsync(string slug, int id, CancellationToken ct = default)
    {
        var lesson = await db.Lessons.AsNoTracking().FirstOrDefaultAsync(l => l.CourseSlug == slug && l.Id == id, ct);
        if (lesson is null) return;
        var stored = await db.Files.Where(f => f.LessonId == id).Select(f => f.StoredName).ToListAsync(ct);
        await db.Lessons.Where(l => l.Id == id).ExecuteDeleteAsync(ct);
        foreach (var name in stored) storage.Remove(name);

        var rest = await db.Lessons.Where(l => l.ModuleId == lesson.ModuleId).OrderBy(l => l.Position).ThenBy(l => l.Id).ToListAsync(ct);
        for (var i = 0; i < rest.Count; i++) rest[i].Position = i + 1;
        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Applies a full ordering (drag and drop): module order, lesson order inside each module and lessons moved between
    /// modules. The request must list exactly the modules and lessons of the course, otherwise nothing changes.
    /// </summary>
    public async Task<bool> ReorderAsync(string slug, OrderRequest? order, CancellationToken ct = default)
    {
        if (order?.Modules is not { } requested) return false;
        var modules = await db.Modules.Where(m => m.CourseSlug == slug).ToListAsync(ct);
        var lessons = await db.Lessons.Where(l => l.CourseSlug == slug).ToDictionaryAsync(l => l.Id, ct);

        var moduleIds = requested.Select(m => m.Id).ToList();
        var lessonIds = requested.SelectMany(m => m.LessonIds ?? []).ToList();
        if (moduleIds.Count != moduleIds.Distinct().Count() || !moduleIds.ToHashSet().SetEquals(modules.Select(m => m.Id))) return false;
        if (lessonIds.Count != lessonIds.Distinct().Count() || !lessonIds.ToHashSet().SetEquals(lessons.Keys)) return false;

        var byId = modules.ToDictionary(m => m.Id);
        for (var mi = 0; mi < requested.Count; mi++)
        {
            byId[requested[mi].Id].Position = mi + 1;
            var ids = requested[mi].LessonIds ?? [];
            for (var li = 0; li < ids.Count; li++)
            {
                lessons[ids[li]].ModuleId = requested[mi].Id;
                lessons[ids[li]].Position = li + 1;
            }
        }
        await db.SaveChangesAsync(ct);
        return true;
    }

    // ---- files ---------------------------------------------------------------------------------------------------

    public Task<List<StoredFile>> FilesAsync(string slug, CancellationToken ct = default) =>
        db.Files.AsNoTracking().Where(f => f.CourseSlug == slug).OrderBy(f => f.OriginalName).ToListAsync(ct);

    public Task<StoredFile?> GetFileAsync(Guid id, CancellationToken ct = default) =>
        db.Files.AsNoTracking().FirstOrDefaultAsync(f => f.Id == id, ct);

    public async Task<StoredFile?> AddFileAsync(string slug, string kind, int? lessonId, string originalName, UploadCheck check, byte[] bytes, CancellationToken ct = default)
    {
        if (!await db.Courses.AnyAsync(c => c.Slug == slug, ct)) return null;
        if (lessonId is not null && !await db.Lessons.AnyAsync(l => l.Id == lessonId && l.CourseSlug == slug, ct)) return null;

        if (kind == FileKinds.Cover)
        {
            // One cover per course.
            var old = await db.Files.Where(f => f.CourseSlug == slug && f.Kind == FileKinds.Cover).ToListAsync(ct);
            db.Files.RemoveRange(old);
            await db.SaveChangesAsync(ct);
            foreach (var file in old) storage.Remove(file.StoredName);
        }

        var stored = await storage.StoreAsync(bytes, check.Ext, ct);
        var row = new StoredFile
        {
            Id = stored.Id,
            CourseSlug = slug,
            LessonId = kind == FileKinds.Resource ? lessonId : null,
            Kind = kind,
            OriginalName = FileStorage.SafeName(originalName),
            Mime = check.Mime,
            Size = bytes.Length,
            StoredName = stored.StoredName,
        };
        db.Files.Add(row);
        await db.SaveChangesAsync(ct);
        return row;
    }

    public async Task<bool> DeleteFileAsync(string slug, Guid id, CancellationToken ct = default)
    {
        var row = await db.Files.FirstOrDefaultAsync(f => f.Id == id && f.CourseSlug == slug, ct);
        if (row is null) return false;
        db.Files.Remove(row);
        await db.SaveChangesAsync(ct);
        storage.Remove(row.StoredName);
        return true;
    }

    // ---- enrollments ---------------------------------------------------------------------------------------------

    public Task<string?> EnrollmentStatusAsync(int userId, string slug, CancellationToken ct = default) =>
        db.Enrollments.Where(e => e.UserId == userId && e.CourseSlug == slug).Select(e => (string?)e.Status).FirstOrDefaultAsync(ct);

    /// <summary>A student asks for access: pending until the owner approves. Null when the course is not published.</summary>
    public async Task<string?> RequestAccessAsync(int userId, string slug, CancellationToken ct = default)
    {
        var course = await GetAsync(slug, ct);
        if (course is null || !course.Published) return null;
        if (!await db.Enrollments.AnyAsync(e => e.UserId == userId && e.CourseSlug == slug, ct))
        {
            db.Enrollments.Add(new Enrollment { UserId = userId, CourseSlug = slug, Status = EnrollmentStatuses.Pending, CreatedAt = clock.GetUtcNow() });
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException) { db.ChangeTracker.Clear(); } // a parallel request already created it
        }
        return await EnrollmentStatusAsync(userId, slug, ct);
    }

    /// <summary>status: "active", "pending" or "none" (revokes). False when the course does not exist.</summary>
    public async Task<bool> SetEnrollmentAsync(int userId, string slug, string status, CancellationToken ct = default)
    {
        if (!await db.Courses.AnyAsync(c => c.Slug == slug, ct)) return false;
        var row = await db.Enrollments.FirstOrDefaultAsync(e => e.UserId == userId && e.CourseSlug == slug, ct);
        if (status == "none")
        {
            if (row is not null) db.Enrollments.Remove(row);
        }
        else if (row is null)
        {
            db.Enrollments.Add(new Enrollment { UserId = userId, CourseSlug = slug, Status = status, CreatedAt = clock.GetUtcNow() });
        }
        else
        {
            row.Status = status;
        }
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<List<EnrollmentDto>> EnrollmentsAsync(string? slug, CancellationToken ct = default)
    {
        var query = db.Enrollments.AsNoTracking().Include(e => e.User).AsQueryable();
        if (slug is not null) query = query.Where(e => e.CourseSlug == slug);
        var rows = await query.ToListAsync(ct);
        return rows
            .OrderByDescending(e => e.Status == EnrollmentStatuses.Pending)
            .ThenByDescending(e => e.CreatedAt)
            .Select(e => new EnrollmentDto(e.UserId, e.CourseSlug, e.Status, e.User.Name, e.User.Email))
            .ToList();
    }

    public Task<Dictionary<string, Enrollment>> UserEnrollmentsAsync(int userId, CancellationToken ct = default) =>
        db.Enrollments.AsNoTracking().Where(e => e.UserId == userId).ToDictionaryAsync(e => e.CourseSlug, ct);

    /// <summary>Admins see everything; students only the content of published courses where their access is active.</summary>
    public async Task<bool> CanAccessContentAsync(int userId, bool isAdmin, string slug, CancellationToken ct = default)
    {
        var course = await GetAsync(slug, ct);
        if (course is null) return false;
        if (isAdmin) return true;
        return course.Published && await EnrollmentStatusAsync(userId, slug, ct) == EnrollmentStatuses.Active;
    }
}
