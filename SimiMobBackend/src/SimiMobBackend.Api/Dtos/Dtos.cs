namespace SimiMobBackend.Api.Dtos;

// ---- requests (every field optional on purpose: validation produces the message, not the binder) -------------

public record RegisterRequest(string? Name, string? Email, string? Password);
public record LoginRequest(string? Email, string? Password);
public record ForgotRequest(string? Email);
public record ResetRequest(string? Token, string? Password);
public record NameRequest(string? Name);

public record PriceDto(decimal Amount, string Currency);
public record CourseRequest(string? Slug, string? Title, string? Summary, string? Description, string? Level, bool? Published,
    string? Area = null, string? Outcome = null, string? Audience = null, List<string>? Requirements = null, PriceDto? Price = null);
public record NoteRequest(string? Body);
public record ModuleRequest(string? Title);
public record LessonRequest(string? Title, string? Body, string? VideoUrl, int? DurationMinutes);
public record OrderModule(int Id, List<int>? LessonIds);
public record OrderRequest(List<OrderModule>? Modules);
public record ProgressRequest(bool? Completed);
public record MoveRequest(string? Direction);
public record EnrollmentRequest(int? UserId, string? Email, string? Status);

public record InquiryRequest(string? Name, string? Email, string? Subject, string? Message);
public record VisitRequest(string? Ip, string? City, string? Region, string? Country, string? Time, string? UserAgent, string? Language, string? Page);
public record ChatMessage(string? Content);
public record ChatRequest(List<ChatMessage>? Messages, string? SessionId);

// ---- responses -------------------------------------------------------------------------------------------------

public record ErrorResponse(string Error);
public record OkResponse(bool Ok = true);
public record AuthResponse(bool Ok, string Role);
public record UserDto(string Name, string Email, string Role, bool Avatar);
public record MeResponse(UserDto? User);
public record ValidResponse(bool Valid);
public record StatusResponse(string Status);
public record ChatResponse(string Response);


public record CourseDto(string Slug, string Title, string Summary, string Description, string Level, bool Published,
    string Area, string Outcome, string Audience, IReadOnlyList<string> Requirements, PriceDto? Price);
public record LessonDto(int Id, int ModuleId, int Position, string Title, string Body, string? VideoUrl, string? YoutubeId, int? DurationMinutes);
public record ModuleDto(int Id, int Position, string Title, IReadOnlyList<LessonDto> Lessons);
public record FileDto(Guid Id, string Kind, int? LessonId, string OriginalName, string Mime, long Size);
public record EnrollmentDto(int UserId, string CourseSlug, string Status, string Name, string Email);
public record ProgressDto(int Completed, int Total, int Percent);
public record ProgressResponse(ProgressDto Progress);

public record AdminCourseItem(string Slug, string Title, string Summary, string Description, string Level, bool Published,
    string Area, string Outcome, string Audience, IReadOnlyList<string> Requirements, PriceDto? Price, int Modules, int Lessons, int Students, int Pending);
public record AdminEnrollmentDto(int UserId, string Name, string Email, string Status, DateTimeOffset CreatedAt, ProgressDto Progress, DateTimeOffset? LastActiveAt);
public record AdminCourseResponse(CourseDto Course, IReadOnlyList<ModuleDto> Modules, IReadOnlyList<FileDto> Files, IReadOnlyList<AdminEnrollmentDto> Enrollments);
public record YouTubeInfoResponse(string YoutubeId, string? Title, string Thumbnail);
public record RecentEnrollmentDto(string UserName, string Email, string CourseSlug, string CourseTitle, string Status, DateTimeOffset CreatedAt);
public record TopCourseDto(string Slug, string Title, int Students, int AverageProgress);
public record StatsResponse(int Courses, int PublishedCourses, int Students, int ActiveEnrollments, int PendingRequests, int Lessons,
    IReadOnlyList<RecentEnrollmentDto> Recent, IReadOnlyList<TopCourseDto> TopCourses);
public record StudentDto(int Id, string Name, string Email, string Role, DateTimeOffset CreatedAt, int Enrollments, int ActiveEnrollments, DateTimeOffset? LastActiveAt);

public record StudentLessonDto(int Id, int ModuleId, int Position, string Title, string Body, string? VideoUrl, string? YoutubeId, int? DurationMinutes, bool Completed);
public record StudentModuleDto(int Id, int Position, string Title, IReadOnlyList<StudentLessonDto> Lessons);
public record PortalCourseDto(string Slug, string Title, string Summary, string Level, bool Published, string? Access, Guid? CoverId, ProgressDto? Progress, int? LastLessonId, int LessonCount, int TotalMinutes);
public record MineCourseDto(string Slug, string Title, string Summary, ProgressDto Progress, int? LastLessonId, int LessonCount, int TotalMinutes);
public record MineResponse(bool Auth, IReadOnlyList<MineCourseDto> Courses);
public record CourseContentResponse(CourseDto Course, IReadOnlyList<StudentModuleDto> Modules, IReadOnlyList<FileDto> Files, FileDto? Cover, ProgressDto Progress, int? LastLessonId, int LessonCount, int TotalMinutes);
public record NoteResponse(string Body);
public record PublicSyllabusItem(string Title, IReadOnlyList<string> Topics);
public record PublicCourse(string Slug, string Title, string Summary, string Description, string Area, string Level, string Mode, string Outcome,
    string? Audience, IReadOnlyList<string> Requirements, IReadOnlyList<PublicSyllabusItem> Syllabus, string Availability, string? Duration,
    PriceDto? Price, string? CoverUrl, int LessonCount, int ModuleCount);