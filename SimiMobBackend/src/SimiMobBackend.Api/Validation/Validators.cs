using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Entities;
using SimiMobBackend.Api.Services;

namespace SimiMobBackend.Api.Validation;

/// <summary>
/// Parsing + validation of every public input. Each method returns the cleaned value or null/false when the input
/// is not acceptable, so controllers stay free of rules. Limits match the previous Node implementation.
/// </summary>
/// <summary>A validated course form.</summary>
public record CourseInput(string Slug, string Title, string Summary, string Description, string Level, bool Published,
    string Area, string Outcome, string Audience, List<string> Requirements, PriceDto? Price);

public static partial class Validators
{
    public const int MinPassword = 10;
    public const int MaxPassword = 128;

    [GeneratedRegex(@"^[^\s@<>""',;]{1,64}@[^\s@<>""',;]{1,255}\.[A-Za-z]{2,}$")]
    private static partial Regex AccountEmail();

    [GeneratedRegex(@"^[^\s@<>,;:""()\[\]\\]+@[^\s@<>,;:""()\[\]\\]+\.[^\s@<>,;:""()\[\]\\]{2,}$")]
    private static partial Regex ContactEmail();

    [GeneratedRegex(@"^[\w-]{1,64}$")]
    private static partial Regex SessionId();

    [GeneratedRegex(@"[\x00-\x1f\x7f\u2028\u2029]+")]
    private static partial Regex Control();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    public static string Clean(string? value, int max)
    {
        var text = (value ?? "").Trim();
        return text.Length > max ? text[..max] : text;
    }

    public static bool IsAccountEmail(string email) => AccountEmail().IsMatch(email);

    /// <summary>Header values never carry line breaks or control characters.</summary>
    public static string CleanHeader(string value) => Spaces().Replace(Control().Replace(value, " "), " ").Trim();

    public static bool HasBreak(string value) => value.Any(c => c is '\r' or '\n' or (char)0x2028 or (char)0x2029);

    // ---- accounts -----------------------------------------------------------------------------------------------

    public static (string Name, string Email, string Password)? Registration(RegisterRequest? r)
    {
        var name = Clean(r?.Name, 80);
        var email = Clean(r?.Email, 254).ToLowerInvariant();
        var password = r?.Password ?? "";
        if (name.Length < 2 || !AccountEmail().IsMatch(email)) return null;
        if (password.Length is < MinPassword or > MaxPassword) return null;
        return (name, email, password);
    }

    public static (string Email, string Password)? Login(string? emailRaw, string? passwordRaw)
    {
        var email = Clean(emailRaw, 254).ToLowerInvariant();
        var password = passwordRaw ?? "";
        if (!AccountEmail().IsMatch(email) || password.Length == 0 || password.Length > MaxPassword) return null;
        return (email, password);
    }

    public static string? NewPassword(string? value) =>
        value is { Length: >= MinPassword and <= MaxPassword } ? value : null;

    public static string? DisplayName(string? value)
    {
        var name = Clean(value, 80);
        return name.Length >= 2 ? name : null;
    }

    // ---- courses ------------------------------------------------------------------------------------------------

    public static string Slugify(string text)
    {
        var decomposed = text.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder();
        foreach (var c in decomposed)
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) sb.Append(c);
        var slug = Regex.Replace(sb.ToString().ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');
        return slug.Length > 60 ? slug[..60].Trim('-') : slug;
    }

    public static CourseInput? Course(CourseRequest? r)
    {
        var title = Clean(r?.Title, 120);
        var summary = Clean(r?.Summary, 600);
        var level = r?.Level is { } l && CourseLevels.All.Contains(l) ? l : CourseLevels.Initial;
        var slugSource = Clean(r?.Slug, 60);
        var slug = Slugify(slugSource.Length > 0 ? slugSource : title);
        if (title.Length < 3 || slug.Length == 0) return null;

        var area = r?.Area is { } a && CourseAreas.All.Contains(a) ? a : CourseAreas.Backend;
        var requirements = (r?.Requirements ?? [])
            .Select(line => Clean(line, 120))
            .Where(line => line.Length > 0)
            .Take(10)
            .ToList();

        PriceDto? price = null;
        if (r?.Price is { } p && p.Amount > 0 && p.Amount <= 100_000)
        {
            var currency = Clean(p.Currency, 3).ToUpperInvariant();
            price = new PriceDto(Math.Round(p.Amount, 2), currency.Length == 3 && currency.All(char.IsAsciiLetterUpper) ? currency : "USD");
        }
        return new CourseInput(slug, title, summary, Clean(r?.Description, 4000), level, r?.Published == true, area,
            Clean(r?.Outcome, 300), Clean(r?.Audience, 300), requirements, price);
    }
    public static string? ModuleTitle(ModuleRequest? r)
    {
        var title = Clean(r?.Title, 120);
        return title.Length >= 2 ? title : null;
    }

    /// <summary>
    /// A video link: YouTube links are normalised to their canonical form (and played embedded); any other
    /// http(s) link stays an external link; javascript:, data: and the like are dropped.
    /// </summary>
    public static (string? Url, string? YoutubeId) Video(string? value)
    {
        var text = Clean(value, 300);
        if (text.Length == 0) return (null, null);
        var id = YouTube.ExtractId(text);
        if (id is not null) return (YouTube.WatchUrl(id), id);
        return Uri.TryCreate(text, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https" ? (uri.ToString(), null) : (null, null);
    }

    public static (string Title, string Body, string? VideoUrl, string? YoutubeId, int? Duration)? Lesson(LessonRequest? r)
    {
        var title = Clean(r?.Title, 140);
        if (title.Length < 2) return null;
        var (url, youtubeId) = Video(r?.VideoUrl);
        int? duration = r?.DurationMinutes is >= 0 and <= 1000 ? r.DurationMinutes : null;
        return (title, Clean(r?.Body, 8000), url, youtubeId, duration);
    }
    // ---- public forms -------------------------------------------------------------------------------------------

    public const int NameLimit = 100, EmailLimit = 254, SubjectLimit = 150, MessageLimit = 2000;

    // The server limit leaves room for the context lines the form adds to the message.
    private const int ServerMessageLimit = MessageLimit + 1000;

    public static InquiryRequest? Inquiry(InquiryRequest? r)
    {
        if (r?.Name is null || r.Email is null || r.Subject is null || r.Message is null) return null;
        var name = r.Name.Trim();
        var email = r.Email.Trim();
        var subject = r.Subject.Trim();
        var message = r.Message.Trim();
        if (name.Length == 0 || name.Length > NameLimit || HasBreak(name)) return null;
        if (email.Length == 0 || email.Length > EmailLimit || HasBreak(email) || !ContactEmail().IsMatch(email)) return null;
        if (subject.Length == 0 || subject.Length > SubjectLimit || HasBreak(subject)) return null;
        if (message.Length == 0 || message.Length > ServerMessageLimit) return null;
        return new InquiryRequest(name, email, subject, message);
    }

    public static VisitRequest? Visit(VisitRequest? r)
    {
        if (r is null) return null;
        string?[] values = [r.Ip, r.City, r.Region, r.Country, r.Time, r.UserAgent, r.Language, r.Page];
        if (values.Any(v => v is null || v.Length > 300 || HasBreak(v))) return null;
        return r;
    }

    public static (string ChatInput, string SessionId)? Chat(ChatRequest? r)
    {
        var last = r?.Messages is { Count: > 0 } messages ? messages[^1] : null;
        var input = (last?.Content ?? "").Trim();
        if (input.Length is 0 or > 2000) return null;
        if (r?.SessionId is null || !SessionId().IsMatch(r.SessionId)) return null;
        return (input, r.SessionId);
    }
}
