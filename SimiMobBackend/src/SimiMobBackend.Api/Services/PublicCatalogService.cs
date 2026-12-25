using Microsoft.EntityFrameworkCore;
using SimiMobBackend.Api.Data;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Entities;

namespace SimiMobBackend.Api.Services;

/// <summary>The anonymous view of the catalog: only published courses, shaped like the static course JSON files.</summary>
public class PublicCatalogService(AppDbContext db)
{
    public static string CoverUrl(string slug) => $"/api/public/courses/{slug}/cover";

    /// <summary>"45 min", "3 h", "3 h 20 min"; null when there is nothing to add up.</summary>
    public static string? FormatDuration(int minutes) => minutes switch
    {
        <= 0 => null,
        < 60 => $"{minutes} min",
        _ => minutes % 60 == 0 ? $"{minutes / 60} h" : $"{minutes / 60} h {minutes % 60} min",
    };

    public static string PublicLevel(string level) => level == CourseLevels.Initial ? "basico" : level;

    public async Task<List<PublicCourse>> ListAsync(CancellationToken ct = default) => await BuildAsync(null, ct);

    public async Task<PublicCourse?> GetAsync(string slug, CancellationToken ct = default) =>
        (await BuildAsync(slug, ct)).FirstOrDefault();

    public async Task<StoredFile?> CoverAsync(string slug, CancellationToken ct = default)
    {
        if (!await db.Courses.AnyAsync(c => c.Slug == slug && c.Published, ct)) return null;
        return await db.Files.AsNoTracking().FirstOrDefaultAsync(f => f.CourseSlug == slug && f.Kind == FileKinds.Cover, ct);
    }

    private async Task<List<PublicCourse>> BuildAsync(string? only, CancellationToken ct)
    {
        var query = db.Courses.AsNoTracking().Where(c => c.Published);
        if (only is not null) query = query.Where(c => c.Slug == only);
        var courses = await query.OrderByDescending(c => c.CreatedAt).ThenBy(c => c.Slug).ToListAsync(ct);
        if (courses.Count == 0) return [];

        var slugs = courses.Select(c => c.Slug).ToList();
        var modules = (await db.Modules.AsNoTracking().Include(m => m.Lessons).Where(m => slugs.Contains(m.CourseSlug)).ToListAsync(ct))
            .GroupBy(m => m.CourseSlug).ToDictionary(g => g.Key, g => g.OrderBy(m => m.Position).ThenBy(m => m.Id).ToList());
        var covers = (await db.Files.Where(f => f.Kind == FileKinds.Cover && slugs.Contains(f.CourseSlug)).Select(f => f.CourseSlug).ToListAsync(ct)).ToHashSet();

        return courses.Select(c =>
        {
            var own = modules.GetValueOrDefault(c.Slug) ?? [];
            var syllabus = own.Select(m => new PublicSyllabusItem(m.Title,
                m.Lessons.OrderBy(l => l.Position).ThenBy(l => l.Id).Select(l => l.Title).ToList())).ToList();
            var lessons = own.SelectMany(m => m.Lessons).ToList();
            return new PublicCourse(c.Slug, c.Title, c.Summary, c.Description, c.Area, PublicLevel(c.Level), "autoguiado", c.Outcome,
                c.Audience.Length > 0 ? c.Audience : null, CourseService.RequirementList(c.Requirements), syllabus, "available",
                FormatDuration(lessons.Sum(l => l.DurationMinutes ?? 0)), CourseService.PriceOf(c),
                covers.Contains(c.Slug) ? CoverUrl(c.Slug) : null, lessons.Count, own.Count);
        }).ToList();
    }
}