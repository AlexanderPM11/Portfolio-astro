# Course platform (modules, YouTube lessons, progress, pro admin)

Objective: turn the portal into a real learning platform and the admin into a professional panel.
Branch: main (commits per work unit). Runner: `dotnet test SimiMobBackend` (xUnit+Testcontainers), `node --test src/util/ src/server/` (Astro side).
Delivery: ask-on-push (user approves push).

## Specs

- S1 "utilizar el enlace de YouTube para crear las diferentes lecciones y mÃ³dulos": a course has ordered **modules**; a module has ordered **lessons**; a lesson's video is a YouTube link (watch / youtu.be / embed / shorts / live, with or without `www.`/`m.`) stored with its 11-char `youtubeId` and played embedded (`https://www.youtube-nocookie.com/embed/{id}`) inside the platform. Non-YouTube http(s) links are still accepted and shown as an external "Ver video" link. Anything not http(s) is rejected (lesson saved without video, as before).
- S2 "para que los estudiantes tambiÃ©n los puedan seguir en la plataforma": student course player: embedded video, sidebar with modules/lessons, completed checks, mark complete/incomplete, previous/next, per-course progress %, "Continuar" resumes the last lesson, resources per lesson. "ahÃ­ aparezcan los estudiantes": admin sees each enrolled student with progress.
- S3 "ese panel administrativo mucho mejor elaborado": admin dashboard (stats, pending requests with approve/reject, courses list with counts + search + create), course editor (tabs: Contenido, Detalles, Material, Alumnos), module/lesson CRUD without page reloads, drag-and-drop + buttons to reorder (also across modules), YouTube link preview and title auto-fill, "pegar varios enlaces" bulk add, students page. Professional, responsive, accessible (keyboard, aria, focus), dark/light theme tokens already used by the site (see `src/styles/theme.css`).
- S4 Security keeps the existing rules: admin-only endpoints 401/403; students only reach content of published courses with `active` enrollment (404 otherwise); progress is per authenticated user; all text inputs are rendered escaped (no HTML from users); same-origin check on mutating requests (already in the proxy); error body `{ "error": "..." }`.

## API contract (JSON camelCase). Changes marked NEW/CHANGED; unmentioned endpoints stay as they are.

Types:
- `Lesson` = `{ id, moduleId, position, title, body, videoUrl|null, youtubeId|null, durationMinutes|null }`
- `Module` = `{ id, position, title, lessons: Lesson[] }`
- `Progress` = `{ completed, total, percent }` (percent integer 0-100; total=0 -> percent 0)
- `Course` = `{ slug, title, summary, description, level, published }`  (CHANGED: `description`, up to 4000 chars, may be empty)

Admin (role admin only):
- NEW `GET /api/admin/stats` -> `{ courses, publishedCourses, students, activeEnrollments, pendingRequests, lessons, recent: [{ userName, email, courseSlug, courseTitle, status, createdAt }] (last 8 enrollments), topCourses: [{ slug, title, students, averageProgress }] (top 5 by students) }`
- CHANGED `GET /api/admin/courses` -> `[{ ...Course, modules, lessons, students, pending }]` (counts)
- CHANGED `GET /api/admin/courses/{slug}` -> `{ course, modules: Module[], files: File[], enrollments: [{ userId, name, email, status, createdAt, progress: Progress, lastActiveAt|null }] }`  (flat `lessons` removed)
- `POST /api/admin/courses` body `{ title, summary?, description?, level?, published? }` 201 `Course` (slug derived from title; 409 duplicate); `PUT /api/admin/courses/{slug}` same body (slug in URL); `DELETE` 204.
- NEW `POST /api/admin/courses/{slug}/modules` `{ title }` -> 201 `Module` (lessons: []). title 2-120.
- NEW `PUT /api/admin/courses/{slug}/modules/{id}` `{ title }` -> 200 `Module`.
- NEW `DELETE /api/admin/courses/{slug}/modules/{id}` -> 204 (its lessons, their files and progress go too).
- CHANGED `POST /api/admin/courses/{slug}/modules/{moduleId}/lessons` `{ title, body?, videoUrl?, durationMinutes? }` -> 201 `Lesson` (replaces `.../courses/{slug}/lessons`). Appended at the end of the module. title 2-140, body <= 8000, durationMinutes 0-1000 or null.
- CHANGED `PUT /api/admin/courses/{slug}/lessons/{id}` same body -> 200 `Lesson`; `DELETE` 204.
- NEW `PUT /api/admin/courses/{slug}/order` body `{ modules: [{ id, lessonIds: number[] }] }` -> 204. The array order is the new module order; each `lessonIds` order is the new lesson order and may move lessons between modules. Must contain exactly every module and lesson of the course (else 400 "Orden no vÃ¡lido."). Replaces the old `.../lessons/{id}/move`, which is removed.
- NEW `GET /api/admin/youtube?url=...` -> `{ youtubeId, title|null, thumbnail }` (thumbnail `https://i.ytimg.com/vi/{id}/hqdefault.jpg`); title via YouTube oEmbed (best effort, null on failure). 400 `{error:"Enlace de YouTube no vÃ¡lido."}` when it is not a YouTube link.
- NEW `GET /api/admin/students?search=` -> `[{ id, name, email, role, createdAt, enrollments, activeEnrollments, lastActiveAt|null }]` (search matches name/email, ci).
- Files and enrollments endpoints unchanged: `POST .../files` (multipart `file`, `kind` cover|resource, optional `lessonId`), `DELETE .../files/{id}`, `PUT .../enrollments` `{ userId|email, status: active|pending|none }`, `GET /api/admin/enrollments` (pending list uses it: `{ userId, courseSlug, status, name, email }`).

Student (signed in):
- CHANGED `GET /api/portal/courses` -> `[{ slug, title, summary, level, published, access: "pending"|"active"|null, coverId|null, progress: Progress|null (only when access = active), lastLessonId|null }]`
- CHANGED `GET /api/portal/courses/{slug}` -> `{ course, modules: [{ id, position, title, lessons: [{ ...Lesson, completed: bool }] }], files: File[] (resources only), cover: File|null, progress: Progress, lastLessonId|null }`  (404 as before when no access)
- NEW `PUT /api/portal/courses/{slug}/lessons/{id}/progress` `{ completed: bool }` -> 200 `{ progress: Progress }`; 404 without access. Also sets lastLessonId to that lesson.
- NEW `POST /api/portal/courses/{slug}/lessons/{id}/visit` -> 204; sets lastLessonId/lastActiveAt (opening a lesson).
- `GET /api/portal/mine` CHANGED: courses items gain `progress`, `lastLessonId`.

## Tasks
- [x] T1 Backend model + migration (modules, lessons youtube/duration, progress, enrollment last lesson, course description) â€” parent, inline
- [x] T2 Backend services/controllers + YouTube parser/oEmbed + stats/students â€” parent, inline
- [x] T3 Backend tests â€” parent
- [x] T4 Admin UI (pages + client scripts) â€” writer A (S1,S3,S4)
- [x] T5 Student portal UI (list + player) â€” writer B (S1,S2,S4)
- [x] T6 Prune old BFF/form actions and stale types, e2e smoke against real API, commit

## Log
- L1 (2026-12-25) User: "Mira, justamente para manejar los cursos y que los estudiantes tambiÃ©n los puedan seguir en la plataforma. La idea es utilizar el enlace de YouTube para crear las diferentes lecciones y mÃ³dulos, y que ahÃ­ aparezcan los estudiantes. Pero tambiÃ©n debe tener ese panel administrativo mucho mejor elaborado. La plataforma para seguir los cursos y tambiÃ©n administrar, subir y cargar los cursos, prÃ¡cticamente no tiene nada de eso implementado. Necesito que me ayude con la implementaciÃ³n completa de todo eso, que quede algo... totalmente profesional ya tÃº tienes la pin s de punto net core asÃ­ que puedes seguir agregando mÃ¡s funcionalidades"
- Decisions: vanilla TS islands + fetch to same-origin `/api` (no new framework); both UIs written in parallel against this contract; old `lesson-move`/form BFF actions get removed.

