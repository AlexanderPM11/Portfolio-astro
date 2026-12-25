# Course platform v2: public catalog + admin/student improvements

Objective: courses created and published in the admin appear in the public course listing; keep improving admin and student sides.
Branch: main. Runners: `dotnet test SimiMobBackend`, `node --test src/util/ src/server/`. Delivery: ask-on-push.
Builds on `odd/tasks/course-platform.md` (contract there still applies unless changed here).

## Specs
- S1 "Además deben aparecer en el listado de cursos cuando se creen y publiquen": a course with `published = true` in the DB shows in `/cursos` (list + filters), in its own `/cursos/{slug}` detail page and in the home preview ("Aprende conmigo"), next to the static JSON courses (`src/content/courses`, which stay untouched and win on slug collisions). Unpublished or deleted courses disappear. API down => the static courses still render.
- S2 "siga mejorando las partes de los cursos, tanto del lado del Admin como del estudiante": see S3 and S4.
- S3 Admin: public-catalog fields per course (area, outcome, audience, requirements, price), "Duplicar curso", link "Ver en el catálogo" for published courses, a hint that tells the admin what the public page will show (and warns when a published course has no lessons or no cover).
- S4 Student: private notes per lesson (autosave), search/filter in the portal catalog and "Mis cursos", course meta (lesson count, total duration) on cards and in the player header.

## API contract changes (JSON camelCase)
`Course` (admin editor/list and everywhere `course` appears) gains: `area` ("automatizacion"|"backend"|"frontend", default "backend"), `outcome` (string<=300), `audience` (string<=300), `requirements` (string[], <=10 items, each <=120), `price` (`{ amount: number, currency: "USD" }`|null; amount > 0; currency 3 uppercase letters, default "USD").
`POST/PUT /api/admin/courses[/{slug}]` bodies accept the same fields (`price: null` or missing clears it; `requirements` missing = []).
`GET /api/admin/courses` items additionally carry `area` and `price`... (they are `Course` fields + counts as before).
NEW `POST /api/admin/courses/{slug}/duplicate` -> 201 `Course` (title "<title> (copia)", slug `<slug>-copia`, `-copia-2`, ...; unpublished; copies modules + lessons incl. youtube links and durations, NOT files, enrollments or progress). 404 when missing.

Public (anonymous, published courses only, 404 otherwise):
- NEW `GET /api/public/courses` -> `PublicCourse[]`, newest first.
- NEW `GET /api/public/courses/{slug}` -> `PublicCourse`.
- NEW `GET /api/public/courses/{slug}/cover` -> the cover image bytes (`Cache-Control: public, max-age=300`, nosniff), 404 when none.
- `PublicCourse` = `{ slug, title, summary, description, area, level ("basico"|"intermedio"|"avanzado": DB "inicial" maps to "basico"), mode: "autoguiado", outcome, audience (string|null), requirements: string[], syllabus: [{ title, topics: string[] }] (modules in order; topics = lesson titles in order), availability: "available", duration (string|null, e.g. "3 h 20 min" = sum of lesson minutes, null when 0), price ({amount,currency}|null), coverUrl (string|null, "/api/public/courses/{slug}/cover"), lessonCount, moduleCount }`.
- This mirrors the shape of the static JSON courses (`src/util/courses.ts` `CourseData`) so the same card/detail components render both.

Student:
- `PortalCourse` (GET /api/portal/courses) and `MineCourse` gain `lessonCount` and `totalMinutes` (int). The content response (`GET /api/portal/courses/{slug}`) gains the same two at top level.
- NEW `GET /api/portal/courses/{slug}/lessons/{id}/note` -> `{ body: string }` (empty string when none); NEW `PUT` same URL with `{ body }` (<= 4000 chars, trimmed) -> 204. 404 without access, 401 anonymous. Notes are private to the user.

## Tasks
- [ ] T1 Backend (model+migration, public API, duplicate, notes, counters, tests) — parent
- [ ] T2 Public catalog integration (cursos index, detail, home preview) — writer C
- [ ] T3 Admin improvements — writer D
- [ ] T4 Student improvements — writer E
- [ ] T5 Build, real smoke in browser, commit

## Log
- L1 (2026-12-25) User: "Quiero que siga mejorando las partes de los cursos, tanto del lado del Admin como del estudiante. Además deben aparecer en el listado de cursos cuando se creen y publiquen"
