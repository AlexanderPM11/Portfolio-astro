namespace SimiMobBackend.Api.Entities;

/// <summary>Role names stored in the database and exposed by the API.</summary>
public static class Roles
{
    public const string Student = "student";
    public const string Admin = "admin";
}

public static class CourseLevels
{
    public const string Initial = "inicial";
    public static readonly string[] All = [Initial, "intermedio", "avanzado"];
}

public static class CourseAreas
{
    public const string Automation = "automatizacion";
    public const string Backend = "backend";
    public const string Frontend = "frontend";
    public static readonly string[] All = [Automation, Backend, Frontend];
}

public static class FileKinds
{
    public const string Cover = "cover";
    public const string Resource = "resource";
}

public static class EnrollmentStatuses
{
    public const string Pending = "pending";
    public const string Active = "active";
}

public class User
{
    public int Id { get; set; }
    /// <summary>Always stored lower-cased and trimmed.</summary>
    public string Email { get; set; } = "";
    public string Name { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string Role { get; set; } = Roles.Student;
    /// <summary>Generated file name of the profile picture, when there is one.</summary>
    public string? AvatarFile { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>Server-side session. Only the SHA-256 of the cookie token is stored, so a DB leak cannot be replayed.</summary>
public class Session
{
    public string TokenHash { get; set; } = "";
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public DateTimeOffset ExpiresAt { get; set; }
}

/// <summary>Single-use password recovery token (hash only).</summary>
public class PasswordReset
{
    public string TokenHash { get; set; } = "";
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public DateTimeOffset ExpiresAt { get; set; }
}

public class Course
{
    public string Slug { get; set; } = "";
    public string Title { get; set; } = "";
    public string Summary { get; set; } = "";
    /// <summary>Long presentation of the course shown on the course page (plain text).</summary>
    public string Description { get; set; } = "";
    public string Level { get; set; } = CourseLevels.Initial;
    public bool Published { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    /// <summary>Catalog area (see <see cref="CourseAreas"/>).</summary>
    public string Area { get; set; } = CourseAreas.Backend;
    /// <summary>"What the student will learn", shown on the public page.</summary>
    public string Outcome { get; set; } = "";
    public string Audience { get; set; } = "";
    /// <summary>One requirement per line.</summary>
    public string Requirements { get; set; } = "";
    public decimal? PriceAmount { get; set; }
    public string PriceCurrency { get; set; } = "USD";
    public List<CourseModule> Modules { get; set; } = [];
    public List<Lesson> Lessons { get; set; } = [];
}

/// <summary>A student's private note on a lesson.</summary>
public class LessonNote
{
    public int UserId { get; set; }
    public int LessonId { get; set; }
    public string Body { get; set; } = "";
    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>A section of a course; groups ordered lessons.</summary>
public class CourseModule
{
    public int Id { get; set; }
    public string CourseSlug { get; set; } = "";
    public int Position { get; set; }
    public string Title { get; set; } = "";
    public List<Lesson> Lessons { get; set; } = [];
}

public class Lesson
{
    public int Id { get; set; }
    public string CourseSlug { get; set; } = "";
    public int ModuleId { get; set; }
    public int Position { get; set; }
    public string Title { get; set; } = "";
    public string Body { get; set; } = "";
    public string? VideoUrl { get; set; }
    /// <summary>11-character id when VideoUrl is a YouTube link (played embedded).</summary>
    public string? YoutubeId { get; set; }
    public int? DurationMinutes { get; set; }
}

/// <summary>A student finished a lesson.</summary>
public class LessonProgress
{
    public int UserId { get; set; }
    public int LessonId { get; set; }
    public DateTimeOffset CompletedAt { get; set; }
}

public class StoredFile
{
    public Guid Id { get; set; }
    public string CourseSlug { get; set; } = "";
    public int? LessonId { get; set; }
    public string Kind { get; set; } = FileKinds.Resource;
    public string OriginalName { get; set; } = "";
    public string Mime { get; set; } = "";
    public long Size { get; set; }
    /// <summary>Name on disk (uuid.ext). Never taken from user input.</summary>
    public string StoredName { get; set; } = "";
}

public class Enrollment
{
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public string CourseSlug { get; set; } = "";
    public string Status { get; set; } = EnrollmentStatuses.Pending;
    public DateTimeOffset CreatedAt { get; set; }
    /// <summary>Lesson the student opened last ("Continuar" resumes here).</summary>
    public int? LastLessonId { get; set; }
    public DateTimeOffset? LastActiveAt { get; set; }
}
