using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace SimiMobBackend.Tests;

[Collection("api")]
public class AuthApiTests(ApiFixture api)
{
    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>());

    private static object Account(string email, string password = "correct-horse-battery") => new { name = "Ana Alumna", email, password };

    [Fact]
    public async Task Register_signs_the_user_in_with_an_http_only_cookie_and_never_returns_the_password()
    {
        var client = api.Browser();
        var response = await client.PostAsJsonAsync("/api/auth/register", Account($"a-{Guid.NewGuid():N}@example.com"));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"), c => c.StartsWith("session="));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=lax", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("secure", cookie, StringComparison.OrdinalIgnoreCase); // plain http in this test
        var text = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("password", text, StringComparison.OrdinalIgnoreCase);

        var me = await Json(await client.GetAsync("/api/auth/me"));
        Assert.Equal("student", me.GetProperty("user").GetProperty("role").GetString());
        Assert.False(me.GetProperty("user").GetProperty("avatar").GetBoolean());
    }

    [Fact]
    public async Task Session_cookie_is_secure_when_the_proxy_says_the_visitor_used_https()
    {
        var client = api.Browser();
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/register") { Content = JsonContent.Create(Account($"s-{Guid.NewGuid():N}@example.com")) };
        request.Headers.Add("X-Forwarded-Proto", "https");
        var response = await client.SendAsync(request);

        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"), c => c.StartsWith("session="));
        Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Register_rejects_duplicates_weak_passwords_and_bad_emails()
    {
        var email = $"d-{Guid.NewGuid():N}@example.com";
        var client = api.Browser();
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("/api/auth/register", Account(email))).StatusCode);

        Assert.Equal(HttpStatusCode.Conflict, (await api.Browser().PostAsJsonAsync("/api/auth/register", Account(email.ToUpperInvariant()))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await api.Browser().PostAsJsonAsync("/api/auth/register", Account("x@example.com", "short"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await api.Browser().PostAsJsonAsync("/api/auth/register", Account("not-an-email"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await api.Browser().PostAsync("/api/auth/register", new StringContent("{not json", System.Text.Encoding.UTF8, "application/json"))).StatusCode);
    }

    [Fact]
    public async Task Login_uses_the_same_error_for_a_wrong_password_and_an_unknown_account()
    {
        var (_, email) = await api.NewStudentAsync();

        var wrong = await api.Browser().PostAsJsonAsync("/api/auth/login", new { email, password = "wrong-password-1" });
        var unknown = await api.Browser().PostAsJsonAsync("/api/auth/login", new { email = "nobody@example.com", password = "wrong-password-1" });

        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, unknown.StatusCode);
        Assert.Equal(await wrong.Content.ReadAsStringAsync(), await unknown.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Logout_revokes_the_session_on_the_server()
    {
        var client = api.Browser();
        var register = await client.PostAsJsonAsync("/api/auth/register", Account($"l-{Guid.NewGuid():N}@example.com"));
        var token = Regex.Match(register.Headers.GetValues("Set-Cookie").First(c => c.StartsWith("session=")), "session=([^;]+)").Groups[1].Value;

        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync("/api/auth/logout", null)).StatusCode);
        Assert.Equal(JsonValueKind.Null, (await Json(await client.GetAsync("/api/auth/me"))).GetProperty("user").ValueKind);

        // Replaying the old cookie from another client must fail too: it is gone from the database.
        var replay = api.CreateClient();
        replay.DefaultRequestHeaders.Add("Cookie", $"session={token}");
        Assert.Equal(JsonValueKind.Null, (await Json(await replay.GetAsync("/api/auth/me"))).GetProperty("user").ValueKind);
    }

    [Fact]
    public async Task Login_is_rate_limited_per_account()
    {
        var (_, email) = await api.NewStudentAsync();
        HttpStatusCode last = default;
        for (var i = 0; i < 8; i++)
            last = (await api.Browser().PostAsJsonAsync("/api/auth/login", new { email, password = "wrong-password-1" })).StatusCode;

        Assert.Equal(HttpStatusCode.TooManyRequests, last);
    }

    [Fact]
    public async Task Forgot_answers_the_same_for_unknown_emails_and_only_mails_real_accounts()
    {
        api.Mail.Sent.Clear();
        var (_, email) = await api.NewStudentAsync();

        var known = await api.Browser().PostAsJsonAsync("/api/auth/forgot", new { email });
        var unknown = await api.Browser().PostAsJsonAsync("/api/auth/forgot", new { email = "ghost@example.com" });

        Assert.Equal(HttpStatusCode.OK, known.StatusCode);
        Assert.Equal(await known.Content.ReadAsStringAsync(), await unknown.Content.ReadAsStringAsync());
        var mail = Assert.Single(api.Mail.Sent);
        Assert.Equal([email], mail.To);
        // The link host is the configured site URL, never something the request controls.
        Assert.Contains("https://example.test/restablecer?token=", mail.Body);
    }

    [Fact]
    public async Task Forgot_ignores_a_spoofed_host_header()
    {
        api.Mail.Sent.Clear();
        var (_, email) = await api.NewStudentAsync();
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/forgot") { Content = JsonContent.Create(new { email }) };
        request.Headers.Add("X-Forwarded-Host", "evil.example");
        await api.Browser().SendAsync(request);

        Assert.DoesNotContain("evil.example", Assert.Single(api.Mail.Sent).Body);
    }

    [Fact]
    public async Task Forgot_is_503_when_mail_is_not_configured_and_502_when_sending_fails()
    {
        var (_, email) = await api.NewStudentAsync();
        try
        {
            api.Mail.Configured = false;
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await api.Browser().PostAsJsonAsync("/api/auth/forgot", new { email })).StatusCode);

            api.Mail.Configured = true;
            api.Mail.Fail = true;
            Assert.Equal(HttpStatusCode.BadGateway, (await api.Browser().PostAsJsonAsync("/api/auth/forgot", new { email })).StatusCode);
        }
        finally
        {
            api.Mail.Configured = true;
            api.Mail.Fail = false;
        }
    }

    [Fact]
    public async Task Password_reset_is_single_use_changes_the_password_and_signs_out_every_device()
    {
        api.Mail.Sent.Clear();
        var (device, email) = await api.NewStudentAsync();
        await api.Browser().PostAsJsonAsync("/api/auth/forgot", new { email });
        var token = Regex.Match(Assert.Single(api.Mail.Sent).Body, "token=([\\w-]+)").Groups[1].Value;

        Assert.True((await Json(await api.Browser().GetAsync($"/api/auth/reset/validate?token={token}"))).GetProperty("valid").GetBoolean());
        Assert.False((await Json(await api.Browser().GetAsync("/api/auth/reset/validate?token=nope"))).GetProperty("valid").GetBoolean());

        // Too short: rejected, and the token is not burned by a failed attempt on the password rule.
        Assert.Equal(HttpStatusCode.BadRequest, (await api.Browser().PostAsJsonAsync("/api/auth/reset", new { token, password = "short" })).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await api.Browser().PostAsJsonAsync("/api/auth/reset", new { token, password = "a-brand-new-password" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await api.Browser().PostAsJsonAsync("/api/auth/reset", new { token, password = "another-password-1" })).StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Browser().PostAsJsonAsync("/api/auth/login", new { email, password = "correct-horse-battery" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.Browser().PostAsJsonAsync("/api/auth/login", new { email, password = "a-brand-new-password" })).StatusCode);
        Assert.Equal(JsonValueKind.Null, (await Json(await device.GetAsync("/api/auth/me"))).GetProperty("user").ValueKind);
    }

    [Fact]
    public async Task The_configured_admin_exists_after_start_up()
    {
        var admin = await api.AdminAsync();
        var me = await Json(await admin.GetAsync("/api/auth/me"));
        Assert.Equal("admin", me.GetProperty("user").GetProperty("role").GetString());
    }

    [Fact]
    public async Task Responses_carry_no_server_banner_and_errors_use_the_common_shape()
    {
        var response = await api.Browser().PostAsJsonAsync("/api/auth/login", new { email = "bad", password = "x" });
        Assert.False(response.Headers.Contains("Server"));
        Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.True((await Json(response)).TryGetProperty("error", out _));
    }

    [Fact]
    public async Task Health_endpoint_checks_the_database()
    {
        var response = await api.Browser().GetAsync("/healthz");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
