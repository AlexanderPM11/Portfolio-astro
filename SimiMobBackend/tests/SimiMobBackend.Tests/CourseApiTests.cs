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

    private static async Task<int> NewModuleAsync(HttpClient admin, string slug, string title = "Módulo 1")
    {
        var response = await admin.PostAsJsonAsync($"/api/admin/courses/{slug}/modules", new { title });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await Json(response)).GetProperty("id").GetInt32();
    }

    private static async Task<int> NewLessonAsync(HttpClient admin, string slug, int moduleId, string title, string? videoUrl = null)
    {
        var response = await admin.PostAsJsonAsync($"/api/admin/courses/{slug}/modules/{moduleId}/lessons", new { title, videoUrl, durationMinutes = 10 });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await Json(response)).GetProperty("id").GetInt32();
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
        await NewLessonAsync(admin, slug, await NewModuleAsync(admin, slug), "Lección 1", "https://example.com/v");
        var (student, email) = await api.NewStudentAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync($"/api/portal/courses/{slug}")).StatusCode);

        var request = await student.PostAsync($"/api/portal/courses/{slug}/request", null);
        Assert.Equal("pending", (await Json(request)).GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync($"/api/portal/courses/{slug}")).StatusCode);

        var grant = await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email, status = "active" });
        Assert.Equal(HttpStatusCode.NoContent, grant.StatusCode);

        var content = await Json(await student.GetAsync($"/api/portal/courses/{slug}"));
        Assert.Single(content.GetProperty("modules")[0].GetProperty("lessons").EnumerateArray());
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
    public async Task Modules_and_lessons_can_be_added_edited_reordered_and_deleted()
    {
        var (admin, slug) = await NewCourseAsync();
        var m1 = await NewModuleAsync(admin, slug, "Introducción");
        var m2 = await NewModuleAsync(admin, slug, "Avanzado");
        var a = await NewLessonAsync(admin, slug, m1, "Primera", "https://youtu.be/dQw4w9WgXcQ?t=3");
        var b = await NewLessonAsync(admin, slug, m1, "Segunda", "javascript:alert(1)");
        var c = await NewLessonAsync(admin, slug, m2, "Tercera");

        async Task<JsonElement> Outline() => (await Json(await admin.GetAsync($"/api/admin/courses/{slug}"))).GetProperty("modules");
        static string[] Titles(JsonElement module) => module.GetProperty("lessons").EnumerateArray().Select(l => l.GetProperty("title").GetString()!).ToArray();

        var outline = await Outline();
        Assert.Equal(["Introducción", "Avanzado"], outline.EnumerateArray().Select(m => m.GetProperty("title").GetString()!).ToArray());
        Assert.Equal(["Primera", "Segunda"], Titles(outline[0]));
        var first = outline[0].GetProperty("lessons")[0];
        Assert.Equal("dQw4w9WgXcQ", first.GetProperty("youtubeId").GetString());
        Assert.Equal("https://www.youtube.com/watch?v=dQw4w9WgXcQ", first.GetProperty("videoUrl").GetString());
        Assert.Equal(JsonValueKind.Null, outline[0].GetProperty("lessons")[1].GetProperty("videoUrl").ValueKind); // javascript: dropped

        // Drag and drop: swap the modules and move lesson "Segunda" into the other module.
        var order = await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/order", new { modules = new[] { new { id = m2, lessonIds = new[] { c, b } }, new { id = m1, lessonIds = new[] { a } } } });
        Assert.Equal(HttpStatusCode.NoContent, order.StatusCode);
        outline = await Outline();
        Assert.Equal(["Avanzado", "Introducción"], outline.EnumerateArray().Select(m => m.GetProperty("title").GetString()!).ToArray());
        Assert.Equal(["Tercera", "Segunda"], Titles(outline[0]));
        Assert.Equal(["Primera"], Titles(outline[1]));

        // An incomplete or foreign ordering is refused and changes nothing.
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/order", new { modules = new[] { new { id = m2, lessonIds = new[] { c } } } })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/order", new { modules = new[] { new { id = m1, lessonIds = new[] { a, b, c, 999999 } }, new { id = m2, lessonIds = Array.Empty<int>() } } })).StatusCode);
        Assert.Equal(["Tercera", "Segunda"], Titles((await Outline())[0]));

        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/lessons/{a}", new { title = "Renombrada", durationMinutes = 7 })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/modules/{m1}", new { title = "Base" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync($"/api/admin/courses/{slug}/modules/{m1}/lessons", new { title = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync($"/api/admin/courses/{slug}/modules", new { title = "x" })).StatusCode);

        await admin.DeleteAsync($"/api/admin/courses/{slug}/lessons/{b}");
        Assert.Equal(["Tercera"], Titles((await Outline())[0]));
        await admin.DeleteAsync($"/api/admin/courses/{slug}/modules/{m2}");
        outline = await Outline();
        Assert.Single(outline.EnumerateArray());
        Assert.Equal(1, outline[0].GetProperty("position").GetInt32());
    }

    [Fact]
    public async Task A_lesson_cannot_be_added_to_a_module_of_another_course()
    {
        var (admin, slugA) = await NewCourseAsync();
        var (_, slugB) = await NewCourseAsync();
        var foreign = await NewModuleAsync(admin, slugB);
        var response = await admin.PostAsJsonAsync($"/api/admin/courses/{slugA}/modules/{foreign}/lessons", new { title = "Intrusa" });
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Students_follow_a_course_with_progress_that_survives_and_resumes()
    {
        var (admin, slug) = await NewCourseAsync();
        var module = await NewModuleAsync(admin, slug);
        var l1 = await NewLessonAsync(admin, slug, module, "Uno", "https://youtu.be/dQw4w9WgXcQ");
        var l2 = await NewLessonAsync(admin, slug, module, "Dos");
        var (student, email) = await api.NewStudentAsync("Ana Progreso");
        await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email, status = "active" });

        var content = await Json(await student.GetAsync($"/api/portal/courses/{slug}"));
        Assert.Equal(0, content.GetProperty("progress").GetProperty("percent").GetInt32());
        Assert.Equal(2, content.GetProperty("progress").GetProperty("total").GetInt32());
        Assert.Equal(JsonValueKind.Null, content.GetProperty("lastLessonId").ValueKind);

        Assert.Equal(HttpStatusCode.NoContent, (await student.PostAsync($"/api/portal/courses/{slug}/lessons/{l2}/visit", null)).StatusCode);
        var done = await student.PutAsJsonAsync($"/api/portal/courses/{slug}/lessons/{l1}/progress", new { completed = true });
        Assert.Equal(50, (await Json(done)).GetProperty("progress").GetProperty("percent").GetInt32());
        // Marking twice is harmless.
        await student.PutAsJsonAsync($"/api/portal/courses/{slug}/lessons/{l1}/progress", new { completed = true });

        content = await Json(await student.GetAsync($"/api/portal/courses/{slug}"));
        Assert.Equal(1, content.GetProperty("progress").GetProperty("completed").GetInt32());
        Assert.Equal(l1, content.GetProperty("lastLessonId").GetInt32()); // last touched lesson
        var lessons = content.GetProperty("modules")[0].GetProperty("lessons");
        Assert.True(lessons[0].GetProperty("completed").GetBoolean());
        Assert.False(lessons[1].GetProperty("completed").GetBoolean());

        var list = await Json(await student.GetAsync("/api/portal/courses"));
        var mine = list.EnumerateArray().Single(c => c.GetProperty("slug").GetString() == slug);
        Assert.Equal(50, mine.GetProperty("progress").GetProperty("percent").GetInt32());

        var undone = await student.PutAsJsonAsync($"/api/portal/courses/{slug}/lessons/{l1}/progress", new { completed = false });
        Assert.Equal(0, (await Json(undone)).GetProperty("progress").GetProperty("percent").GetInt32());

        // The admin sees the student with that progress.
        await student.PutAsJsonAsync($"/api/portal/courses/{slug}/lessons/{l2}/progress", new { completed = true });
        var detail = await Json(await admin.GetAsync($"/api/admin/courses/{slug}"));
        var row = detail.GetProperty("enrollments").EnumerateArray().Single(e => e.GetProperty("email").GetString() == email);
        Assert.Equal(50, row.GetProperty("progress").GetProperty("percent").GetInt32());
        Assert.NotEqual(JsonValueKind.Null, row.GetProperty("lastActiveAt").ValueKind);
    }

    [Fact]
    public async Task Progress_needs_access_and_a_lesson_of_that_course()
    {
        var (admin, slug) = await NewCourseAsync();
        var lesson = await NewLessonAsync(admin, slug, await NewModuleAsync(admin, slug), "Uno");
        var (outsider, _) = await api.NewStudentAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await outsider.PutAsJsonAsync($"/api/portal/courses/{slug}/lessons/{lesson}/progress", new { completed = true })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await outsider.PostAsync($"/api/portal/courses/{slug}/lessons/{lesson}/visit", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Browser().PutAsJsonAsync($"/api/portal/courses/{slug}/lessons/{lesson}/progress", new { completed = true })).StatusCode);

        var (_, other) = await NewCourseAsync();
        var (member, email) = await api.NewStudentAsync();
        await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email, status = "active" });
        // A lesson id that belongs to another course is not accepted for this one.
        var foreign = await NewLessonAsync(admin, other, await NewModuleAsync(admin, other), "Ajena");
        Assert.Equal(HttpStatusCode.NotFound, (await member.PutAsJsonAsync($"/api/portal/courses/{slug}/lessons/{foreign}/progress", new { completed = true })).StatusCode);
    }

    [Fact]
    public async Task Published_courses_appear_in_the_public_catalog_and_drafts_do_not()
    {
        var admin = await api.AdminAsync();
        var title = $"Catálogo público {Guid.NewGuid():N}";
        var created = await admin.PostAsJsonAsync("/api/admin/courses", new
        {
            title, summary = "Resumen del curso publicado", level = "inicial", published = false, area = "frontend",
            outcome = "Crear interfaces", audience = "Principiantes", requirements = new[] { "Un portátil", "  ", "Ganas de aprender" },
            price = new { amount = 29.5m, currency = "usd" },
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var slug = (await Json(created)).GetProperty("slug").GetString()!;
        var module = await NewModuleAsync(admin, slug, "Primeros pasos");
        await NewLessonAsync(admin, slug, module, "Hola mundo"); // 10 min
        await NewLessonAsync(admin, slug, module, "Variables");  // 10 min

        var anonymous = api.Browser();
        // Draft: hidden from the list, the detail and the cover.
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync($"/api/public/courses/{slug}")).StatusCode);
        Assert.DoesNotContain((await Json(await anonymous.GetAsync("/api/public/courses"))).EnumerateArray(), c => c.GetProperty("slug").GetString() == slug);

        await admin.PutAsJsonAsync($"/api/admin/courses/{slug}", new
        {
            title, summary = "Resumen del curso publicado", level = "inicial", published = true, area = "frontend",
            outcome = "Crear interfaces", audience = "Principiantes", requirements = new[] { "Un portátil", "  ", "Ganas de aprender" },
            price = new { amount = 29.5m, currency = "usd" },
        });
        await admin.PostAsync($"/api/admin/courses/{slug}/files", Upload("portada.png", Png, "cover"));

        var course = await Json(await anonymous.GetAsync($"/api/public/courses/{slug}"));
        Assert.Equal("frontend", course.GetProperty("area").GetString());
        Assert.Equal("basico", course.GetProperty("level").GetString()); // "inicial" in the database
        Assert.Equal("autoguiado", course.GetProperty("mode").GetString());
        Assert.Equal("available", course.GetProperty("availability").GetString());
        Assert.Equal("20 min", course.GetProperty("duration").GetString());
        Assert.Equal(2, course.GetProperty("lessonCount").GetInt32());
        Assert.Equal(["Un portátil", "Ganas de aprender"], course.GetProperty("requirements").EnumerateArray().Select(r => r.GetString()!).ToArray());
        Assert.Equal(29.5m, course.GetProperty("price").GetProperty("amount").GetDecimal());
        Assert.Equal("USD", course.GetProperty("price").GetProperty("currency").GetString());
        var syllabus = course.GetProperty("syllabus")[0];
        Assert.Equal("Primeros pasos", syllabus.GetProperty("title").GetString());
        Assert.Equal(["Hola mundo", "Variables"], syllabus.GetProperty("topics").EnumerateArray().Select(t => t.GetString()!).ToArray());

        var list = await Json(await anonymous.GetAsync("/api/public/courses"));
        Assert.Contains(list.EnumerateArray(), c => c.GetProperty("slug").GetString() == slug);
        var cover = await anonymous.GetAsync(course.GetProperty("coverUrl").GetString());
        Assert.Equal(HttpStatusCode.OK, cover.StatusCode);
        Assert.Equal("image/png", cover.Content.Headers.ContentType!.MediaType);
        Assert.Contains("public", cover.Headers.CacheControl!.ToString());

        // Unpublishing or deleting takes it out of the catalog again.
        await admin.PutAsJsonAsync($"/api/admin/courses/{slug}", new { title, summary = "Resumen del curso publicado", published = false });
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync($"/api/public/courses/{slug}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync($"/api/public/courses/{slug}/cover")).StatusCode);
    }

    [Fact]
    public async Task Course_fields_are_cleaned_and_invalid_values_fall_back()
    {
        var admin = await api.AdminAsync();
        var title = $"Campos {Guid.NewGuid():N}";
        var created = await Json(await admin.PostAsJsonAsync("/api/admin/courses", new
        {
            title, area = "cocina", requirements = Enumerable.Range(1, 15).Select(i => $"Req {i}").ToArray(), price = new { amount = -5m, currency = "USD" },
        }));
        Assert.Equal("backend", created.GetProperty("area").GetString());
        Assert.Equal(10, created.GetProperty("requirements").GetArrayLength());
        Assert.Equal(JsonValueKind.Null, created.GetProperty("price").ValueKind);
    }

    [Fact]
    public async Task Duplicating_a_course_copies_the_outline_but_not_students_files_or_publication()
    {
        var (admin, slug) = await NewCourseAsync();
        var module = await NewModuleAsync(admin, slug, "Base");
        await NewLessonAsync(admin, slug, module, "Uno", "https://youtu.be/dQw4w9WgXcQ");
        await admin.PostAsync($"/api/admin/courses/{slug}/files", Upload("portada.png", Png, "cover"));
        var (_, email) = await api.NewStudentAsync();
        await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email, status = "active" });

        var response = await admin.PostAsync($"/api/admin/courses/{slug}/duplicate", null);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var copy = await Json(response);
        var copySlug = copy.GetProperty("slug").GetString()!;
        Assert.StartsWith($"{slug}-copia", copySlug);
        Assert.False(copy.GetProperty("published").GetBoolean());
        Assert.EndsWith("(copia)", copy.GetProperty("title").GetString());

        var detail = await Json(await admin.GetAsync($"/api/admin/courses/{copySlug}"));
        var lesson = detail.GetProperty("modules")[0].GetProperty("lessons")[0];
        Assert.Equal("Uno", lesson.GetProperty("title").GetString());
        Assert.Equal("dQw4w9WgXcQ", lesson.GetProperty("youtubeId").GetString());
        Assert.Empty(detail.GetProperty("files").EnumerateArray());
        Assert.Empty(detail.GetProperty("enrollments").EnumerateArray());

        var second = await Json(await admin.PostAsync($"/api/admin/courses/{slug}/duplicate", null));
        Assert.EndsWith("-copia-2", second.GetProperty("slug").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PostAsync("/api/admin/courses/no-existe/duplicate", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await api.NewStudentAsync()).Client.PostAsync($"/api/admin/courses/{slug}/duplicate", null)).StatusCode);
    }

    [Fact]
    public async Task Lesson_notes_are_private_autosaved_and_need_access()
    {
        var (admin, slug) = await NewCourseAsync();
        var lesson = await NewLessonAsync(admin, slug, await NewModuleAsync(admin, slug), "Uno");
        var (student, email) = await api.NewStudentAsync();
        var (other, otherEmail) = await api.NewStudentAsync();
        await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email, status = "active" });
        await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email = otherEmail, status = "active" });
        var url = $"/api/portal/courses/{slug}/lessons/{lesson}/note";

        Assert.Equal("", (await Json(await student.GetAsync(url))).GetProperty("body").GetString());
        Assert.Equal(HttpStatusCode.NoContent, (await student.PutAsJsonAsync(url, new { body = "  Recordar los verbos HTTP  " })).StatusCode);
        Assert.Equal("Recordar los verbos HTTP", (await Json(await student.GetAsync(url))).GetProperty("body").GetString());
        await student.PutAsJsonAsync(url, new { body = "Segunda versión" }); // update in place
        Assert.Equal("Segunda versión", (await Json(await student.GetAsync(url))).GetProperty("body").GetString());

        Assert.Equal("", (await Json(await other.GetAsync(url))).GetProperty("body").GetString()); // not shared
        Assert.Equal(HttpStatusCode.BadRequest, (await student.PutAsJsonAsync(url, new { body = new string('x', 4001) })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await student.PutAsJsonAsync(url, new { body = "" })).StatusCode); // clearing deletes it
        Assert.Equal("", (await Json(await student.GetAsync(url))).GetProperty("body").GetString());

        var (outsider, _) = await api.NewStudentAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await outsider.GetAsync(url)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await outsider.PutAsJsonAsync(url, new { body = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Browser().GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task Portal_cards_and_the_player_report_lesson_count_and_minutes()
    {
        var (admin, slug) = await NewCourseAsync();
        var module = await NewModuleAsync(admin, slug);
        await NewLessonAsync(admin, slug, module, "Uno");
        await NewLessonAsync(admin, slug, module, "Dos");
        var (student, email) = await api.NewStudentAsync();
        await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email, status = "active" });

        var content = await Json(await student.GetAsync($"/api/portal/courses/{slug}"));
        Assert.Equal(2, content.GetProperty("lessonCount").GetInt32());
        Assert.Equal(20, content.GetProperty("totalMinutes").GetInt32());
        var card = (await Json(await student.GetAsync("/api/portal/courses"))).EnumerateArray().Single(c => c.GetProperty("slug").GetString() == slug);
        Assert.Equal(2, card.GetProperty("lessonCount").GetInt32());
        Assert.Equal(20, card.GetProperty("totalMinutes").GetInt32());
        var mine = (await Json(await student.GetAsync("/api/portal/mine"))).GetProperty("courses").EnumerateArray().Single(c => c.GetProperty("slug").GetString() == slug);
        Assert.Equal(20, mine.GetProperty("totalMinutes").GetInt32());
    }

    [Fact]
    public async Task Dashboard_stats_students_and_youtube_preview()
    {
        var (admin, slug) = await NewCourseAsync();
        await NewLessonAsync(admin, slug, await NewModuleAsync(admin, slug), "Uno");
        var (_, email) = await api.NewStudentAsync("Zoe Estadística");
        await admin.PutAsJsonAsync($"/api/admin/courses/{slug}/enrollments", new { email, status = "pending" });

        var stats = await Json(await admin.GetAsync("/api/admin/stats"));
        Assert.True(stats.GetProperty("courses").GetInt32() >= 1);
        Assert.True(stats.GetProperty("pendingRequests").GetInt32() >= 1);
        Assert.Contains(stats.GetProperty("recent").EnumerateArray(), r => r.GetProperty("email").GetString() == email);

        var courses = await Json(await admin.GetAsync("/api/admin/courses"));
        var item = courses.EnumerateArray().Single(c => c.GetProperty("slug").GetString() == slug);
        Assert.Equal(1, item.GetProperty("modules").GetInt32());
        Assert.Equal(1, item.GetProperty("lessons").GetInt32());
        Assert.Equal(1, item.GetProperty("pending").GetInt32());

        var found = await Json(await admin.GetAsync("/api/admin/students?search=ZOE est"));
        Assert.Contains(found.EnumerateArray(), s => s.GetProperty("email").GetString() == email);
        Assert.Empty((await Json(await admin.GetAsync("/api/admin/students?search=no-existe-xyz"))).EnumerateArray());

        var preview = await Json(await admin.GetAsync("/api/admin/youtube?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ"));
        Assert.Equal("dQw4w9WgXcQ", preview.GetProperty("youtubeId").GetString());
        Assert.Equal("Video de prueba", preview.GetProperty("title").GetString());
        Assert.Contains("ytimg.com", preview.GetProperty("thumbnail").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.GetAsync("/api/admin/youtube?url=https%3A%2F%2Fvimeo.com%2F1")).StatusCode);

        var (student, _) = await api.NewStudentAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync("/api/admin/stats")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync("/api/admin/students")).StatusCode);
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
        await NewLessonAsync(admin, slug, await NewModuleAsync(admin, slug), "Lección");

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
