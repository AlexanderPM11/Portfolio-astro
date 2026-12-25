using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace SimiMobBackend.Tests;

[Collection("api")]
public class CourseApiTests(ApiFixture api)
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0];

    private static async Task<JsonElement> Json(HttpResponseMessage r) => await r.Content.ReadFromJsonAsync<JsonElement>();

    private async Task<(HttpClient Admin, string Slug)> NewCourseAsync(bool published = true)
    {
        var admin = await api.AdminAsync();
        var title = $"Curso {Guid.NewGuid():N}";
        var response = await admin.PostAsJsonAsync("/api/admin/courses", new { title, summary = "Resumen", level = "initial", published });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (admin, (await Json(response)).GetProperty("slug").GetString()!);
    }

    private static MultipartFormDataContent Upload(string name, byte[] bytes, string kind, int? lessonId = null)
    {
        var form = new MultipartFormDataContent { { new ByteArrayContent(bytes), "file", name }, { new StringContent(kind), "kind" } };
        if (lessonId is not null) form.Add(new StringContent(lessonId.ToString()!), "lessonId");
        return form;
    }

    [Fact]
    public async Task Admin_routes_need_a_session_and_the_admin_role()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Browser().GetAsync("/api/admin/courses")).StatusCode);
        var (student, _) = await api.NewStudentAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync("/api/admin/courses")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await student.PostAsJsonAsync("/api/admin/courses", new { title = "Hack course" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Browser().GetAsync("/api/portal/courses")).StatusCode);
    }

    [Fact]
    public async Task Create_derives_the_slug_and_never_overwrites_an_existing_course()
    {
        var admin = await api.AdminAsync();
        var title = $"Introducción {Guid.NewGuid():N}";
        var first = await admin.PostAsJsonAsync("/api/admin/courses", new { title });
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.StartsWith("introduccion-", (await Json(first)).GetProperty("slug").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/admin/courses", new { title })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync("/api/admin/courses", new { title = "ab" })).StatusCode);
    }

    [Fact]
    public async Task A_student_only_reaches_content_after_the_admin_approves()
    {
        var (admin, slug) = await NewCourseAsync();
        await admin.PostAsJsonAsync($"/api/admin/courses/{slug}/lessons", new { title = "Lección 1", body = "Hola", videoUrl = "https://example.com/v" });
        var (student, email) = await api.NewStudentAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync($"/api/portal/courses/{slug}")).StatusCode);

        var request = await student.PostAsync($"/api/portal/courses/{slug}/request", null);
        Assert.Equal("pending", (await Json(request)).GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync($"/api/portal/courses/{slug}")).StatusCode);

        var grant = await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email, status = "active" });
        Assert.Equal(HttpStatusCode.NoContent, grant.StatusCode);

        var content = await Json(await student.GetAsync($"/api/portal/courses/{slug}"));
        Assert.Single(content.GetProperty("lessons").EnumerateArray());
        var mine = await Json(await student.GetAsync("/api/portal/mine"));
        Assert.Contains(mine.GetProperty("courses").EnumerateArray(), c => c.GetProperty("slug").GetString() == slug);

        await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email, status = "none" });
        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync($"/api/portal/courses/{slug}")).StatusCode);
    }

    [Fact]
    public async Task Unpublished_courses_are_hidden_and_cannot_be_requested()
    {
        var (admin, slug) = await NewCourseAsync(published: false);
        var (student, _) = await api.NewStudentAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await student.PostAsync($"/api/portal/courses/{slug}/request", null)).StatusCode);
        var list = await Json(await student.GetAsync("/api/portal/courses"));
        Assert.DoesNotContain(list.EnumerateArray(), c => c.GetProperty("slug").GetString() == slug);
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync($"/api/portal/courses/{slug}")).StatusCode);
    }

    [Fact]
    public async Task Enrolling_an_unknown_email_or_a_bad_status_fails()
    {
        var (admin, slug) = await NewCourseAsync();
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email = "ghost@example.com", status = "active" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email = ApiFixture.AdminEmail, status = "vip" })).StatusCode);
    }

    [Fact]
    public async Task Lessons_can_be_added_edited_moved_and_deleted_and_video_links_are_checked()
    {
        var (admin, slug) = await NewCourseAsync();
        var a = (await Json(await admin.PostAsJsonAsync($"/api/admin/courses/{slug}/lessons", new { title = "Primera" }))).GetProperty("id").GetInt32();
        var b = (await Json(await admin.PostAsJsonAsync($"/api/admin/courses/{slug}/lessons", new { title = "Segunda", videoUrl = "javascript:alert(1)" }))).GetProperty("id").GetInt32();

        async Task<string[]> Titles() => (await Json(await admin.GetAsync($"/api/admin/courses/{slug}"))).GetProperty("lessons").EnumerateArray().Select(l => l.GetProperty("title").GetString()!).ToArray();
        Assert.Equal(["Primera", "Segunda"], await Titles());

        var detail = await Json(await admin.GetAsync($"/api/admin/courses/{slug}"));
        Assert.Equal(JsonValueKind.Null, detail.GetProperty("lessons")[1].GetProperty("videoUrl").ValueKind);

        await admin.PostAsJsonAsync($"/api/admin/courses/{slug}/lessons/{b}/move", new { direction = "up" });
        Assert.Equal(["Segunda", "Primera"], await Titles());

        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/lessons/{a}", new { title = "Renombrada" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync($"/api/admin/courses/{slug}/lessons", new { title = "x" })).StatusCode);

        await admin.DeleteAsync($"/api/admin/courses/{slug}/lessons/{a}");
        Assert.Equal(["Segunda"], await Titles());
    }

    [Fact]
    public async Task Uploads_are_validated_stored_and_served_only_to_people_with_access()
    {
        var (admin, slug) = await NewCourseAsync();
        var (student, email) = await api.NewStudentAsync();

        var bad = await admin.PostAsync($"/api/admin/courses/{slug}/files", Upload("evil.png", "<script>1</script>"u8.ToArray(), "resource"));
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync($"/api/admin/courses/{slug}/files", Upload("a.pdf", "%PDF-1"u8.ToArray(), "cover"))).StatusCode);

        var resource = await Json(await admin.PostAsync($"/api/admin/courses/{slug}/files", Upload("guia.pdf", "%PDF-1.7 data"u8.ToArray(), "resource")));
        var resourceId = resource.GetProperty("id").GetGuid();
        var cover = await Json(await admin.PostAsync($"/api/admin/courses/{slug}/files", Upload("portada.png", Png, "cover")));
        var coverId = cover.GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Browser().GetAsync($"/api/files/{resourceId}")).StatusCode);

        // Cover: any signed-in user while published. Resource: only with active access.
        Assert.Equal(HttpStatusCode.OK, (await student.GetAsync($"/api/files/{coverId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync($"/api/files/{resourceId}")).StatusCode);

        await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email, status = "active" });
        var served = await student.GetAsync($"/api/files/{resourceId}");
        Assert.Equal(HttpStatusCode.OK, served.StatusCode);
        Assert.Equal("application/pdf", served.Content.Headers.ContentType!.MediaType);
        Assert.Equal("nosniff", served.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.StartsWith("attachment", served.Content.Headers.ContentDisposition!.ToString());
        Assert.Contains("sandbox", served.Headers.GetValues("Content-Security-Policy").Single());

        // Replacing the cover removes the previous one.
        await admin.PostAsync($"/api/admin/courses/{slug}/files", Upload("otra.png", Png, "cover"));
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/files/{coverId}")).StatusCode);

        await admin.DeleteAsync($"/api/admin/courses/{slug}/files/{resourceId}");
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/files/{resourceId}")).StatusCode);
    }

    [Fact]
    public async Task Deleting_a_course_removes_its_lessons_files_and_enrollments()
    {
        var (admin, slug) = await NewCourseAsync();
        var file = await Json(await admin.PostAsync($"/api/admin/courses/{slug}/files", Upload("a.png", Png, "cover")));
        await admin.PostAsJsonAsync($"/api/admin/courses/{slug}/lessons", new { title = "Lección" });

        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/admin/courses/{slug}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/admin/courses/{slug}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/files/{file.GetProperty("id").GetGuid()}")).StatusCode);
    }

    [Fact]
    public async Task Profile_name_and_avatar()
    {
        var (student, _) = await api.NewStudentAsync();
        Assert.Equal(HttpStatusCode.BadRequest, (await student.PutAsJsonAsync("/api/profile/name", new { name = "A" })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await student.PutAsJsonAsync("/api/profile/name", new { name = "Nuevo Nombre" })).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync("/api/profile/avatar")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await student.PutAsync("/api/profile/avatar", Upload("a.pdf", "%PDF-1"u8.ToArray(), "cover"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await student.PutAsync("/api/profile/avatar", Upload("yo.png", Png, "cover"))).StatusCode);

        var me = await Json(await student.GetAsync("/api/auth/me"));
        Assert.Equal("Nuevo Nombre", me.GetProperty("user").GetProperty("name").GetString());
        Assert.True(me.GetProperty("user").GetProperty("avatar").GetBoolean());
        Assert.Equal("image/png", (await student.GetAsync("/api/profile/avatar")).Content.Headers.ContentType!.MediaType);

        Assert.Equal(HttpStatusCode.NoContent, (await student.DeleteAsync("/api/profile/avatar")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync("/api/profile/avatar")).StatusCode);
    }

    [Fact]
    public async Task Mine_answers_200_for_guests()
    {
        var response = await api.Browser().GetAsync("/api/portal/mine");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False((await Json(response)).GetProperty("auth").GetBoolean());
    }
}

[Collection("api")]
public class PublicApiTests(ApiFixture api)
{
    [Fact]
    public async Task Inquiry_is_mailed_to_the_owner_with_reply_to_and_without_header_injection()
    {
        api.Mail.Sent.Clear();
        var client = api.Browser();
        var ok = await client.PostAsJsonAsync("/api/inquiries", new { name = "Ana", email = "ana@example.com", subject = "Hola", message = "Quiero un sitio" });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        var mail = Assert.Single(api.Mail.Sent);
        Assert.Equal(["owner@example.com"], mail.To);
        Assert.Equal("ana@example.com", mail.ReplyTo);
        Assert.Contains("Quiero un sitio", mail.Body);

        var injected = await client.PostAsJsonAsync("/api/inquiries", new { name = "Ana", email = "ana@example.com", subject = "Hola\r\nBcc: x@y.z", message = "m" });
        Assert.Equal(HttpStatusCode.BadRequest, injected.StatusCode);
        Assert.Single(api.Mail.Sent);
    }

    [Fact]
    public async Task Inquiry_is_rate_limited_and_reports_mail_failures()
    {
        var client = api.Browser();
        var body = new { name = "Ana", email = "ana@example.com", subject = "Hola", message = "m" };
        try
        {
            api.Mail.Fail = true;
            Assert.Equal(HttpStatusCode.BadGateway, (await client.PostAsJsonAsync("/api/inquiries", body)).StatusCode);
            api.Mail.Configured = false;
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await client.PostAsJsonAsync("/api/inquiries", body)).StatusCode);
        }
        finally { api.Mail.Fail = false; api.Mail.Configured = true; }

        HttpStatusCode last = default;
        for (var i = 0; i < 6; i++) last = (await client.PostAsJsonAsync("/api/inquiries", body)).StatusCode;
        Assert.Equal(HttpStatusCode.TooManyRequests, last);
    }

    [Fact]
    public async Task Visit_notice_is_validated_and_mailed()
    {
        api.Mail.Sent.Clear();
        var visit = new { ip = "1.1.1.1", city = "Santo Domingo", region = "DN", country = "DO", time = "now", userAgent = "UA", language = "es", page = "/" };
        Assert.Equal(HttpStatusCode.OK, (await api.Browser().PostAsJsonAsync("/api/visit", visit)).StatusCode);
        Assert.Equal("Nueva Visita Detectada", Assert.Single(api.Mail.Sent).Subject);
        Assert.Equal(HttpStatusCode.BadRequest, (await api.Browser().PostAsJsonAsync("/api/visit", new { ip = "1.1.1.1" })).StatusCode);
    }

    [Fact]
    public async Task Visit_mail_has_an_html_version_with_encoded_visitor_data()
    {
        api.Mail.Sent.Clear();
        var visit = new { ip = "9.9.9.9", city = "Monte Plata", region = "MP", country = "DO", time = "t", userAgent = "<script>alert(1)</script>", language = "es", page = "/" };
        Assert.Equal(HttpStatusCode.OK, (await api.Browser().PostAsJsonAsync("/api/visit", visit)).StatusCode);
        var mail = Assert.Single(api.Mail.Sent);
        Assert.Contains("Nueva visita detectada", mail.Html);
        Assert.Contains("Monte Plata", mail.Html);
        Assert.DoesNotContain("<script>", mail.Html);
        Assert.Contains("&lt;script&gt;", mail.Html);
        Assert.Contains("IP: 9.9.9.9", mail.Body); // plain-text fallback
    }

    [Fact]
    public async Task Visit_from_an_ignored_ip_is_acknowledged_but_not_mailed()
    {
        api.Mail.Sent.Clear();
        var visit = new { ip = ApiFixture.OwnIp, city = "c", region = "r", country = "DO", time = "t", userAgent = "UA", language = "es", page = "/" };
        Assert.Equal(HttpStatusCode.OK, (await api.Browser().PostAsJsonAsync("/api/visit", visit)).StatusCode);
        Assert.Empty(api.Mail.Sent);
    }

    [Fact]
    public async Task Chat_relays_to_n8n_and_validates_input()
    {
        var client = api.Browser();
        var ok = await client.PostAsJsonAsync("/api/chat", new { messages = new[] { new { content = "hola" } }, sessionId = "abc-123" });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal("hola desde n8n", (await ok.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("response").GetString());
        Assert.Contains("\"chatInput\":\"hola\"", api.N8n.LastBody);

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/chat", new { messages = new[] { new { content = " " } }, sessionId = "abc" })).StatusCode);

        api.N8n.Status = HttpStatusCode.InternalServerError;
        try { Assert.Equal(HttpStatusCode.BadGateway, (await client.PostAsJsonAsync("/api/chat", new { messages = new[] { new { content = "hola" } }, sessionId = "abc" })).StatusCode); }
        finally { api.N8n.Status = HttpStatusCode.OK; }
    }
}
