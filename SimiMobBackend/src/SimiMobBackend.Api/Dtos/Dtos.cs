namespace SimiMobBackend.Api.Dtos;

// ---- requests (every field optional on purpose: validation produces the message, not the binder) -------------

public record RegisterRequest(string? Name, string? Email, string? Password);
public record LoginRequest(string? Email, string? Password);
public record ForgotRequest(string? Email);
public record ResetRequest(string? Token, string? Password);
public record NameRequest(string? Name);

public record CourseRequest(string? Slug, string? Title, string? Summary, string? Level, bool? Published);
public record LessonRequest(string? Title, string? Body, string? VideoUrl);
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

public record CourseDto(string Slug, string Title, string Summary, string Level, bool Published);
public record LessonDto(int Id, int Position, string Title, string Body, string? VideoUrl);
public record FileDto(Guid Id, string Kind, int? LessonId, string OriginalName, string Mime, long Size);
public record EnrollmentDto(int UserId, string CourseSlug, string Status, string Name, string Email);

public record PortalCourseDto(string Slug, string Title, string Summary, string Level, bool Published, string? Access, Guid? CoverId);
public record MineCourseDto(string Slug, string Title, string Summary);
public record MineResponse(bool Auth, IReadOnlyList<MineCourseDto> Courses);
public record CourseContentResponse(CourseDto Course, IReadOnlyList<LessonDto> Lessons, IReadOnlyList<FileDto> Files, FileDto? Cover);
public record AdminCourseResponse(CourseDto Course, IReadOnlyList<LessonDto> Lessons, IReadOnlyList<FileDto> Files, IReadOnlyList<EnrollmentDto> Enrollments);
