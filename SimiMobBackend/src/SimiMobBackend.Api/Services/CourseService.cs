using Microsoft.EntityFrameworkCore;
using SimiMobBackend.Api.Data;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Entities;

namespace SimiMobBackend.Api.Services;

/// <summary>Courses, lessons, material and enrollments.</summary>
public class CourseService(AppDbContext db, FileStorage storage, TimeProvider clock)
{
    // ---- mapping -------------------------------------------------------------------------------------------------

    public static CourseDto ToDto(Course c) => new(c.Slug, c.Title, c.Summary, c.Level, c.Published);
    public static LessonDto ToDto(Lesson l) => new(l.Id, l.Position, l.Title, l.Body, l.VideoUrl);
    public static FileDto ToDto(StoredFile f) => new(f.Id, f.Kind, f.LessonId, f.OriginalName, f.Mime, f.Size);

    // ---- courses -------------------------------------------------------------------------------------------------

    public Task<Course?> GetAsync(string slug, CancellationToken ct = default) =>
        db.Courses.AsNoTracking().FirstOrDefaultAsync(c => c.Slug == slug, ct);

    public async Task<List<Course>> ListAsync(bool publishedOnly, CancellationToken ct = default)
    {
        var query = db.Courses.AsNoTracking();
        if (publishedOnly) query = query.Where(c => c.Published);
        return await query.OrderByDescending(c => c.CreatedAt).ThenBy(c => c.Slug).ToListAsync(ct);
    }

    /// <summary>Creates a course. Null when the slug is already taken (a title never overwrites another course).</summary>
    public async Task<Course?> CreateAsync(string slug, string title, string summary, string level, bool published, CancellationToken ct = default)
    {
        if (await db.Courses.AnyAsync(c => c.Slug == slug, ct)) return null;
        var now = clock.GetUtcNow();
        var course = new Course { Slug = slug, Title = title, Summary = summary, Level = level, Published = published, CreatedAt = now, UpdatedAt = now };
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

    public async Task<Course?> UpdateAsync(string slug, string title, string summary, string level, bool published, CancellationToken ct = default)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Slug == slug, ct);
        if (course is null) return null;
        course.Title = title;
        course.Summary = summary;
        course.Level = level;
        course.Published = published;
        course.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        return course;
    }

    /// <summary>Deletes the course; lessons, file rows and enrollments go with it (cascade) and so do the stored files.</summary>
    public async Task<bool> DeleteAsync(string slug, CancellationToken ct = default)
    {
        var stored = await db.Files.Where(f => f.CourseSlug == slug).Select(f => f.StoredName).ToListAsync(ct);
        var deleted = await db.Courses.Where(c => c.Slug == slug).ExecuteDeleteAsync(ct);
        foreach (var name in stored) storage.Remove(name);
        return deleted > 0;
    }

    // ---- lessons -------------------------------------------------------------------------------------------------

    public Task<List<Lesson>> LessonsAsync(string slug, CancellationToken ct = default) =>
        db.Lessons.AsNoTracking().Where(l => l.CourseSlug == slug).OrderBy(l => l.Position).ThenBy(l => l.Id).ToListAsync(ct);

    public async Task<Lesson> AddLessonAsync(string slug, string title, string body, string? videoUrl, CancellationToken ct = default)
    {
        var next = (await db.Lessons.Where(l => l.CourseSlug == slug).MaxAsync(l => (int?)l.Position, ct) ?? 0) + 1;
        var lesson = new Lesson { CourseSlug = slug, Position = next, Title = title, Body = body, VideoUrl = videoUrl };
        db.Lessons.Add(lesson);
        await db.SaveChangesAsync(ct);
        return lesson;
    }

    public async Task<Lesson?> UpdateLessonAsync(string slug, int id, string title, string body, string? videoUrl, CancellationToken ct = default)
    {
        var lesson = await db.Lessons.FirstOrDefaultAsync(l => l.CourseSlug == slug && l.Id == id, ct);
        if (lesson is null) return null;
        lesson.Title = title;
        lesson.Body = body;
        lesson.VideoUrl = videoUrl;
        await db.SaveChangesAsync(ct);
        return lesson;
    }

    /// <summary>Swaps the lesson with its neighbour; at either end it does nothing.</summary>
    public async Task<bool> MoveLessonAsync(string slug, int id, bool up, CancellationToken ct = default)
    {
        var lessons = await db.Lessons.Where(l => l.CourseSlug == slug).OrderBy(l => l.Position).ThenBy(l => l.Id).ToListAsync(ct);
        var index = lessons.FindIndex(l => l.Id == id);
        var otherIndex = up ? index - 1 : index + 1;
        if (index < 0 || otherIndex < 0 || otherIndex >= lessons.Count) return false;
        (lessons[index], lessons[otherIndex]) = (lessons[otherIndex], lessons[index]);
        // Renumber the whole list so positions stay 1..n and the swap is always visible.
        for (var i = 0; i < lessons.Count; i++) lessons[i].Position = i + 1;
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task DeleteLessonAsync(string slug, int id, CancellationToken ct = default)
    {
        var stored = await db.Files.Where(f => f.LessonId == id && f.CourseSlug == slug).Select(f => f.StoredName).ToListAsync(ct);
        await db.Lessons.Where(l => l.CourseSlug == slug && l.Id == id).ExecuteDeleteAsync(ct);
        foreach (var name in stored) storage.Remove(name);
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

    public Task<Dictionary<string, string>> UserEnrollmentsAsync(int userId, CancellationToken ct = default) =>
        db.Enrollments.AsNoTracking().Where(e => e.UserId == userId).ToDictionaryAsync(e => e.CourseSlug, e => e.Status, ct);

    /// <summary>Admins see everything; students only the content of published courses where their access is active.</summary>
    public async Task<bool> CanAccessContentAsync(int userId, bool isAdmin, string slug, CancellationToken ct = default)
    {
        var course = await GetAsync(slug, ct);
        if (course is null) return false;
        if (isAdmin) return true;
        return course.Published && await EnrollmentStatusAsync(userId, slug, ct) == EnrollmentStatuses.Active;
    }
}
