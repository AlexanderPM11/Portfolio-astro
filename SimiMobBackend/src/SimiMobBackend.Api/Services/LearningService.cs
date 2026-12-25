using Microsoft.EntityFrameworkCore;
using SimiMobBackend.Api.Data;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Entities;

namespace SimiMobBackend.Api.Services;

/// <summary>What students have done (progress) and the numbers the admin dashboard needs.</summary>
public class LearningService(AppDbContext db, TimeProvider clock)
{
    public static ProgressDto Progress(int completed, int total) =>
        new(completed, total, total == 0 ? 0 : (int)Math.Round(100.0 * completed / total, MidpointRounding.AwayFromZero));

    // ---- a student's progress ------------------------------------------------------------------------------------

    public async Task<HashSet<int>> CompletedLessonIdsAsync(int userId, string slug, CancellationToken ct = default) =>
        (await db.Progress
            .Where(p => p.UserId == userId && db.Lessons.Any(l => l.Id == p.LessonId && l.CourseSlug == slug))
            .Select(p => p.LessonId)
            .ToListAsync(ct)).ToHashSet();

    public async Task<ProgressDto> ProgressAsync(int userId, string slug, CancellationToken ct = default)
    {
        var total = await db.Lessons.CountAsync(l => l.CourseSlug == slug, ct);
        var completed = await db.Progress.CountAsync(p => p.UserId == userId && db.Lessons.Any(l => l.Id == p.LessonId && l.CourseSlug == slug), ct);
        return Progress(completed, total);
    }

    /// <summary>Progress of the user in every course (one pass), keyed by course slug.</summary>
    public async Task<Dictionary<string, ProgressDto>> ProgressByCourseAsync(int userId, CancellationToken ct = default)
    {
        var totals = await db.Lessons.GroupBy(l => l.CourseSlug).Select(g => new { Slug = g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Slug, x => x.N, ct);
        var done = await db.Progress.Where(p => p.UserId == userId)
            .Join(db.Lessons, p => p.LessonId, l => l.Id, (p, l) => l.CourseSlug)
            .GroupBy(s => s).Select(g => new { Slug = g.Key, N = g.Count() })
            .ToDictionaryAsync(x => x.Slug, x => x.N, ct);
        return totals.ToDictionary(t => t.Key, t => Progress(done.GetValueOrDefault(t.Key), t.Value));
    }

    /// <summary>Marks a lesson done / not done. Null when the lesson is not part of the course.</summary>
    public async Task<ProgressDto?> SetCompletedAsync(int userId, string slug, int lessonId, bool completed, CancellationToken ct = default)
    {
        if (!await db.Lessons.AnyAsync(l => l.Id == lessonId && l.CourseSlug == slug, ct)) return null;
        var row = await db.Progress.FirstOrDefaultAsync(p => p.UserId == userId && p.LessonId == lessonId, ct);
        if (completed && row is null)
        {
            db.Progress.Add(new LessonProgress { UserId = userId, LessonId = lessonId, CompletedAt = clock.GetUtcNow() });
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException) { db.ChangeTracker.Clear(); } // double click: already recorded
        }
        else if (!completed && row is not null)
        {
            db.Progress.Remove(row);
            await db.SaveChangesAsync(ct);
        }
        await TouchAsync(userId, slug, lessonId, ct);
        return await ProgressAsync(userId, slug, ct);
    }

    /// <summary>Remembers the lesson the student opened last so "Continuar" resumes there. False for a foreign lesson.</summary>
    public async Task<bool> VisitAsync(int userId, string slug, int lessonId, CancellationToken ct = default)
    {
        if (!await db.Lessons.AnyAsync(l => l.Id == lessonId && l.CourseSlug == slug, ct)) return false;
        await TouchAsync(userId, slug, lessonId, ct);
        return true;
    }

    private async Task TouchAsync(int userId, string slug, int lessonId, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        await db.Enrollments.Where(e => e.UserId == userId && e.CourseSlug == slug)
            .ExecuteUpdateAsync(s => s.SetProperty(e => e.LastLessonId, lessonId).SetProperty(e => e.LastActiveAt, now), ct);
    }

    // ---- private notes -------------------------------------------------------------------------------------------

    public async Task<string> NoteAsync(int userId, int lessonId, CancellationToken ct = default) =>
        await db.Notes.Where(n => n.UserId == userId && n.LessonId == lessonId).Select(n => n.Body).FirstOrDefaultAsync(ct) ?? "";

    /// <summary>Saves (or clears, when empty) the note. False when the lesson is not part of the course.</summary>
    public async Task<bool> SetNoteAsync(int userId, string slug, int lessonId, string body, CancellationToken ct = default)
    {
        if (!await db.Lessons.AnyAsync(l => l.Id == lessonId && l.CourseSlug == slug, ct)) return false;
        var note = await db.Notes.FirstOrDefaultAsync(n => n.UserId == userId && n.LessonId == lessonId, ct);
        if (body.Length == 0)
        {
            if (note is not null) db.Notes.Remove(note);
        }
        else if (note is null)
        {
            db.Notes.Add(new LessonNote { UserId = userId, LessonId = lessonId, Body = body, UpdatedAt = clock.GetUtcNow() });
        }
        else
        {
            note.Body = body;
            note.UpdatedAt = clock.GetUtcNow();
        }
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { db.ChangeTracker.Clear(); } // two autosaves raced on the same row: the later one wins
        return true;
    }

    // ---- admin: students of a course -----------------------------------------------------------------------------

    public async Task<List<AdminEnrollmentDto>> CourseEnrollmentsAsync(string slug, CancellationToken ct = default)
    {
        var total = await db.Lessons.CountAsync(l => l.CourseSlug == slug, ct);
        var done = await db.Progress
            .Join(db.Lessons.Where(l => l.CourseSlug == slug), p => p.LessonId, l => l.Id, (p, _) => p.UserId)
            .GroupBy(u => u).Select(g => new { UserId = g.Key, N = g.Count() })
            .ToDictionaryAsync(x => x.UserId, x => x.N, ct);
        var rows = await db.Enrollments.AsNoTracking().Include(e => e.User).Where(e => e.CourseSlug == slug).ToListAsync(ct);
        return rows
            .OrderByDescending(e => e.Status == EnrollmentStatuses.Pending)
            .ThenByDescending(e => e.CreatedAt)
            .Select(e => new AdminEnrollmentDto(e.UserId, e.User.Name, e.User.Email, e.Status, e.CreatedAt,
                Progress(done.GetValueOrDefault(e.UserId), total), e.LastActiveAt))
            .ToList();
    }

    // ---- admin dashboard -----------------------------------------------------------------------------------------

    public async Task<StatsResponse> StatsAsync(CancellationToken ct = default)
    {
        var courses = await db.Courses.AsNoTracking().ToListAsync(ct);
        var enrollments = await db.Enrollments.AsNoTracking().Include(e => e.User).ToListAsync(ct);
        var totals = await db.Lessons.GroupBy(l => l.CourseSlug).Select(g => new { Slug = g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Slug, x => x.N, ct);
        var doneByUserCourse = await db.Progress
            .Join(db.Lessons, p => p.LessonId, l => l.Id, (p, l) => new { p.UserId, l.CourseSlug })
            .GroupBy(x => new { x.UserId, x.CourseSlug }).Select(g => new { g.Key.UserId, g.Key.CourseSlug, N = g.Count() })
            .ToListAsync(ct);
        var titles = courses.ToDictionary(c => c.Slug, c => c.Title);

        var recent = enrollments.OrderByDescending(e => e.CreatedAt).Take(8)
            .Select(e => new RecentEnrollmentDto(e.User.Name, e.User.Email, e.CourseSlug, titles.GetValueOrDefault(e.CourseSlug, e.CourseSlug), e.Status, e.CreatedAt))
            .ToList();

        var top = enrollments.Where(e => e.Status == EnrollmentStatuses.Active)
            .GroupBy(e => e.CourseSlug)
            .Select(g =>
            {
                var total = totals.GetValueOrDefault(g.Key);
                var average = g.Average(e => Progress(doneByUserCourse.FirstOrDefault(d => d.UserId == e.UserId && d.CourseSlug == g.Key)?.N ?? 0, total).Percent);
                return new TopCourseDto(g.Key, titles.GetValueOrDefault(g.Key, g.Key), g.Count(), (int)Math.Round(average, MidpointRounding.AwayFromZero));
            })
            .OrderByDescending(c => c.Students).ThenBy(c => c.Title).Take(5).ToList();

        return new StatsResponse(
            courses.Count,
            courses.Count(c => c.Published),
            await db.Users.CountAsync(u => u.Role == Roles.Student, ct),
            enrollments.Count(e => e.Status == EnrollmentStatuses.Active),
            enrollments.Count(e => e.Status == EnrollmentStatuses.Pending),
            totals.Values.Sum(),
            recent,
            top);
    }

    public async Task<List<StudentDto>> StudentsAsync(string? search, CancellationToken ct = default)
    {
        var query = db.Users.AsNoTracking().AsQueryable();
        var term = (search ?? "").Trim().ToLowerInvariant();
        if (term.Length > 0) query = query.Where(u => u.Name.ToLower().Contains(term) || u.Email.Contains(term));

        var users = await query.OrderByDescending(u => u.CreatedAt).Take(500).ToListAsync(ct);
        var ids = users.Select(u => u.Id).ToList();
        var stats = await db.Enrollments.Where(e => ids.Contains(e.UserId))
            .GroupBy(e => e.UserId)
            .Select(g => new
            {
                UserId = g.Key,
                Total = g.Count(),
                Active = g.Count(e => e.Status == EnrollmentStatuses.Active),
                Last = g.Max(e => e.LastActiveAt),
            })
            .ToDictionaryAsync(x => x.UserId, ct);

        return users.Select(u =>
        {
            stats.TryGetValue(u.Id, out var s);
            return new StudentDto(u.Id, u.Name, u.Email, u.Role, u.CreatedAt, s?.Total ?? 0, s?.Active ?? 0, s?.Last);
        }).ToList();
    }
}
