using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SimiMobBackend.Api.Services;
using Testcontainers.PostgreSql;

namespace SimiMobBackend.Tests;

/// <summary>Stands in for the n8n webhook.</summary>
public class StubN8n : HttpMessageHandler
{
    public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;
    public string? LastBody { get; private set; }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        LastBody = await request.Content!.ReadAsStringAsync(ct);
        return new HttpResponseMessage(Status) { Content = new StringContent("{\"output\":\"hola desde n8n\"}", System.Text.Encoding.UTF8, "application/json") };
    }
}

/// <summary>Stands in for YouTube's oEmbed endpoint.</summary>
public class StubYouTube : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
        Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"title\":\"Video de prueba\"}", System.Text.Encoding.UTF8, "application/json") });
}

/// <summary>A mail sender that records what would be sent.</summary>
public class FakeMailSender : IMailSender
{
    public bool Configured { get; set; } = true;
    public bool Fail { get; set; }
    public List<MailData> Sent { get; } = [];

    public bool IsConfigured => Configured;
    public IReadOnlyList<string> AdminRecipients => ["owner@example.com"];

    public Task SendAsync(MailData mail, CancellationToken ct = default)
    {
        if (Fail) throw new InvalidOperationException("smtp down");
        Sent.Add(mail);
        return Task.CompletedTask;
    }
}

/// <summary>
/// Starts the real API in memory against a throw-away PostgreSQL container (migrations included), so the tests
/// exercise the same SQL, constraints and unique indexes as production. Requires Docker.
/// </summary>
public class ApiFixture : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string AdminEmail = "admin@example.com";
    public const string OwnIp = "203.0.113.7";
    public const string AdminPassword = "admin-password-123";

    private readonly PostgreSqlContainer _db = new PostgreSqlBuilder().WithImage("postgres:17-alpine").Build();
    private readonly string _uploads = Path.Combine(Path.GetTempPath(), "simimob-tests-" + Guid.NewGuid().ToString("N"));

    public FakeMailSender Mail { get; } = new();
    public StubN8n N8n { get; } = new();

    public async Task InitializeAsync() => await _db.StartAsync();

    async Task IAsyncLifetime.DisposeAsync()
    {
        await _db.DisposeAsync();
        if (Directory.Exists(_uploads)) Directory.Delete(_uploads, true);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Default"] = _db.GetConnectionString(),
            ["PortalAdmin:Email"] = AdminEmail,
            ["PortalAdmin:Password"] = AdminPassword,
            ["Storage:Path"] = _uploads,
            ["Site:Url"] = "https://example.test",
            ["Visit:IgnoredIps"] = "1.2.3.4, " + OwnIp,
            ["Chat:N8nWebhookUrl"] = "http://n8n.test/webhook",
        }));
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<IMailSender>();
            services.AddSingleton<IMailSender>(Mail);
            services.AddHttpClient<ChatService>().ConfigurePrimaryHttpMessageHandler(() => N8n);
            services.AddHttpClient<YouTubeInfoService>().ConfigurePrimaryHttpMessageHandler(() => new StubYouTube());
        });
    }

    /// <summary>A client with its own cookie jar (one browser).</summary>
    public HttpClient Browser()
    {
        var client = CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true, AllowAutoRedirect = false });
        // Each "browser" comes from its own address, so per-visitor rate limits do not leak between tests.
        client.DefaultRequestHeaders.Add("X-Forwarded-For", $"10.{Random.Shared.Next(256)}.{Random.Shared.Next(256)}.{Random.Shared.Next(1, 255)}");
        return client;
    }

    public async Task<HttpClient> SignInAsync(string email, string password)
    {
        var client = Browser();
        var response = await client.PostAsJsonAsync("/api/auth/login", new { email, password });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return client;
    }

    private HttpClient? _admin;

    // One shared admin browser: signing in on every test would trip the per-account login limit.
    public async Task<HttpClient> AdminAsync() => _admin ??= await SignInAsync(AdminEmail, AdminPassword);

    public async Task<(HttpClient Client, string Email)> NewStudentAsync(string? name = null)
    {
        var client = Browser();
        var email = $"student-{Guid.NewGuid():N}@example.com";
        var response = await client.PostAsJsonAsync("/api/auth/register", new { name = name ?? "Ana Alumna", email, password = "correct-horse-battery" });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (client, email);
    }
}

[CollectionDefinition("api")]
public class ApiCollection : ICollectionFixture<ApiFixture>;
