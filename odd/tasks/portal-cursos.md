# Portal de cursos: cuentas, panel de alumnos y panel de administración

Branch: `feat/portal-cursos` (from `main`). Delivery: merge to `main` when verified (owner asked for everything in main). Tests: `node --test src/` for pure logic and in-memory SQLite; Playwright (`playwright.portal.config.ts`) with a throwaway DATA_DIR.
Engram mirror: pending (memory tools unavailable in this session).

## Specs

- S1: "que los usuarios puedan crear cuentas o iniciar sección para así tener un portal o un panel donde ver los cursos". Register, login, logout, account area.
- S2: "yo también pueda subir mis cursos y demás. Todo eso debe estar integrado". Admin panel: create/edit/publish courses, lessons, cover and resources.
- S3: Option A chosen by the owner ("Si" to the recommendation): everything inside this Astro project, SQLite on a persistent volume, files on disk.
- S4: Beta label already says the portal comes later; update the copy once it ships.
- S5 (security, mine): passwords hashed with scrypt, httpOnly session cookie with hashed token in DB, same-origin check on every mutation, rate limits on login/register, upload allowlist, files served only to authorized users, no HTML from admin text, admin role only through a server-side script.

## Tasks

- T1 (S1,S5) server core: SQLite (node:sqlite) + migrations, password/session helpers, validators, repos; unit tests with in-memory DB.
- T2 (S1) auth endpoints and pages (register, login, logout, /api/session), header link.
- T3 (S1) student portal: /portal, request access, lesson viewer, protected files.
- T4 (S2) admin panel: courses, lessons, uploads, enrollments, merge DB courses into the public catalog and sitemap.
- T5 (S3,S4) Docker/compose volume, admin CLI, docs, Playwright e2e, build.

Route: inline (units share the same server core, no disjoint surfaces).

## Log

- L1: "Si" (answer to: option A inside this Astro project, or option B in the ASP.NET Core API; recommendation A). Preceded by: "necesito saber si integraste que los usuarios puedan crear cuentas o iniciar sección para así tener un portal o un panel donde ver los cursos. Y además yo también pueda subir mis cursos y demás. Todo eso debe estar integrado."

- L2: Observed: node --test 45 pass; Playwright portal 6 pass; cursos suites 31/3/3 pass; npm run build ok; built server opens SQLite and serves /acceso, /portal. Decision: portal courses are private (classroom); public catalog stays on content JSON. Social links (TikTok, Twitch, new YouTube) and Beta tag on the Cursos nav added on request.
