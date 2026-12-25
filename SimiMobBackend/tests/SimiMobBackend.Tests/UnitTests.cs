using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Entities;
using SimiMobBackend.Api.Services;
using SimiMobBackend.Api.Validation;

namespace SimiMobBackend.Tests;

public class ManualTime : TimeProvider
{
    public DateTimeOffset Now { get; set; } = new(2026, 12, 25, 12, 0, 0, TimeSpan.Zero);
    public override DateTimeOffset GetUtcNow() => Now;
}

public class ValidatorTests
{
    [Theory]
    [InlineData("Introducción a C#", "introduccion-a-c")]
    [InlineData("  APIs REST con ASP.NET Core!  ", "apis-rest-con-asp-net-core")]
    [InlineData("Ñandú & café", "nandu-cafe")]
    public void Slugify_removes_accents_and_symbols(string title, string expected) =>
        Assert.Equal(expected, Validators.Slugify(title));

    [Fact]
    public void Registration_normalizes_email_and_enforces_password_length()
    {
        var ok = Validators.Registration(new RegisterRequest("  Ana  ", " ANA@Example.COM ", "0123456789"));
        Assert.Equal(("Ana", "ana@example.com", "0123456789"), ok);

        Assert.Null(Validators.Registration(new RegisterRequest("Ana", "ana@example.com", "short")));
        Assert.Null(Validators.Registration(new RegisterRequest("A", "ana@example.com", "0123456789")));
        Assert.Null(Validators.Registration(new RegisterRequest("Ana", "not-an-email", "0123456789")));
        Assert.Null(Validators.Registration(new RegisterRequest("Ana", "ana@example.com", new string('x', 129))));
    }

    [Fact]
    public void Inquiry_rejects_header_injection_and_oversized_messages()
    {
        var valid = new InquiryRequest("Ana", "ana@example.com", "Hola", "Mensaje");
        Assert.NotNull(Validators.Inquiry(valid));
        Assert.Null(Validators.Inquiry(valid with { Subject = "Hola\r\nBcc: attacker@example.com" }));
        Assert.Null(Validators.Inquiry(valid with { Name = "Ana\nBcc: x@y.z" }));
        Assert.Null(Validators.Inquiry(valid with { Email = "ana@example.com\nBcc: x@y.z" }));
        Assert.Null(Validators.Inquiry(valid with { Message = new string('a', 3001) }));
        Assert.Null(Validators.Inquiry(valid with { Message = null }));
    }

    [Fact]
    public void Lesson_video_only_accepts_http_links()
    {
        Assert.Equal("https://example.com/v", Validators.Lesson(new LessonRequest("Intro", "", "https://example.com/v", null))!.Value.VideoUrl);
        Assert.Null(Validators.Lesson(new LessonRequest("Intro", "", "javascript:alert(1)", null))!.Value.VideoUrl);
        Assert.Null(Validators.Lesson(new LessonRequest("Intro", "", "data:text/html,x", null))!.Value.VideoUrl);
        Assert.Null(Validators.Lesson(new LessonRequest("x", "", null, null)));
    }

    [Fact]
    public void Chat_request_needs_a_message_and_a_safe_session_id()
    {
        var ok = Validators.Chat(new ChatRequest([new ChatMessage("hola")], "abc-123"));
        Assert.Equal(("hola", "abc-123"), ok);
        Assert.Null(Validators.Chat(new ChatRequest([new ChatMessage("  ")], "abc")));
        Assert.Null(Validators.Chat(new ChatRequest([new ChatMessage("hola")], "bad id!")));
        Assert.Null(Validators.Chat(new ChatRequest([], "abc")));
    }
}

public class YouTubeTests
{
    [Theory]
    [InlineData("https://www.youtube.com/watch?v=dQw4w9WgXcQ")]
    [InlineData("https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s&list=PL1")]
    [InlineData("https://m.youtube.com/watch?v=dQw4w9WgXcQ")]
    [InlineData("https://youtu.be/dQw4w9WgXcQ?si=abc")]
    [InlineData("youtu.be/dQw4w9WgXcQ")]
    [InlineData("https://www.youtube.com/embed/dQw4w9WgXcQ")]
    [InlineData("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")]
    [InlineData("https://www.youtube.com/shorts/dQw4w9WgXcQ")]
    [InlineData("https://www.youtube.com/live/dQw4w9WgXcQ?feature=share")]
    public void Extracts_the_id_from_every_link_shape(string url) => Assert.Equal("dQw4w9WgXcQ", YouTube.ExtractId(url));

    [Theory]
    [InlineData("")]
    [InlineData("https://vimeo.com/123456")]
    [InlineData("https://evil.example/watch?v=dQw4w9WgXcQ")]
    [InlineData("https://www.youtube.com/watch?v=short")]
    [InlineData("https://www.youtube.com/watch")]
    [InlineData("javascript:alert(1)")]
    [InlineData("https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ")]
    public void Rejects_anything_that_is_not_a_youtube_video(string url) => Assert.Null(YouTube.ExtractId(url));

    [Fact]
    public void Lesson_video_is_normalised_to_the_canonical_youtube_url()
    {
        var lesson = Validators.Lesson(new LessonRequest("Intro", "", "https://youtu.be/dQw4w9WgXcQ?t=5", 12))!.Value;
        Assert.Equal("https://www.youtube.com/watch?v=dQw4w9WgXcQ", lesson.VideoUrl);
        Assert.Equal("dQw4w9WgXcQ", lesson.YoutubeId);
        Assert.Equal(12, lesson.Duration);

        var other = Validators.Lesson(new LessonRequest("Intro", "", "https://vimeo.com/1", 5000))!.Value;
        Assert.Equal("https://vimeo.com/1", other.VideoUrl);
        Assert.Null(other.YoutubeId);
        Assert.Null(other.Duration); // out of range
    }
}

public class RateLimitTests
{
    [Fact]
    public void Blocks_after_the_limit_and_recovers_when_the_window_passes()
    {
        var time = new ManualTime();
        var limits = new RateLimitService(time);
        var rule = new RateRule("t", 3, TimeSpan.FromMinutes(10));

        Assert.True(limits.TryAcquire(rule, "a"));
        Assert.True(limits.TryAcquire(rule, "a"));
        Assert.True(limits.TryAcquire(rule, "a"));
        Assert.False(limits.TryAcquire(rule, "a"));
        Assert.True(limits.TryAcquire(rule, "b")); // another visitor is unaffected

        time.Now = time.Now.AddMinutes(11);
        Assert.True(limits.TryAcquire(rule, "a"));
    }
}

public class FileStorageTests
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0];

    [Fact]
    public void Accepts_a_real_png_as_cover_and_resource() =>
        Assert.NotNull(FileStorage.Check("portada.PNG", Png, FileKinds.Cover));

    [Fact]
    public void Rejects_content_that_does_not_match_the_extension() =>
        Assert.Null(FileStorage.Check("portada.png", "<script>alert(1)</script>"u8.ToArray(), FileKinds.Cover));

    [Theory]
    [InlineData("virus.exe")]
    [InlineData("page.html")]
    [InlineData("image.svg")]
    [InlineData("noextension")]
    public void Rejects_extensions_outside_the_allowlist(string name) =>
        Assert.Null(FileStorage.Check(name, Png, FileKinds.Resource));

    [Fact]
    public void Documents_are_not_valid_covers() =>
        Assert.Null(FileStorage.Check("a.pdf", "%PDF-1.7"u8.ToArray(), FileKinds.Cover));

    [Fact]
    public void Enforces_the_size_limit() =>
        Assert.Null(FileStorage.Check("a.png", Png, FileKinds.Cover, maxBytes: 5));

    [Theory]
    [InlineData("../../etc/passwd", "passwd")]
    [InlineData("C:\\temp\\a b.pdf", "a b.pdf")]
    [InlineData("na\"me\r\n.pdf", "na_me_.pdf")]
    public void Safe_name_cannot_carry_paths_or_header_breaking_characters(string input, string expected) =>
        Assert.Equal(expected, FileStorage.SafeName(input));
}
