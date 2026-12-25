# aspnet-backend
Objective: replace the Node/SQLite backend (src/server, src/pages/api/*, mailer, chat proxy) with an ASP.NET Core Web API (controllers, NOT minimal API) on PostgreSQL, in folder `SimiMobBackend/`. Deploy with Dokploy: API reachable only on the compose network (no published ports).
Branch: main (commit by work units when asked to push). Runners: `dotnet test` (SimiMobBackend), `node --test src/util/`, `npm run build`.

## Specs
- S1: "crear un API en ASP.NET Core un API completo, no una minimal API" → Web API with Controllers, services, DTO validation, EF Core.
- S2: "El envío de correos, el registro, los cursos Es decir, todo el backend manejarlo en ASP.NET Core" → mail (inquiries, visit notice, password reset), auth (register/login/logout/forgot/reset/me), profile+avatar, courses/lessons/files/enrollments (portal + admin), chat (n8n proxy).
- S3: "vamos a quitar el código que tenemos y vamos a crearlo con una base de datos en Postgres" → remove src/server, API logic in src/pages/api, util/mailer, chatGuard; remove sqlite + nodemailer usage.
- S4: "Crea también la carpeta que se llama SimiMobbackend dentro del proyecto" → folder `SimiMobBackend/` at repo root (assumed spelling: SimiMobBackend).
- S5: "la parte que se va a desplegar en Dock Ploy también debe quedar configurado de que el backend se vea con el fronteant a través de las redes. ... no cree o no habilite los puertos para que el API esté disponible en producción. Simplemente se va a comunicar a través del mismo contenedor con las redes en local." → docker-compose: backend + postgres + astro on compose networks, NO `ports:` for backend/postgres; Astro reaches `http://simimob_backend:8080`; Postgres on a private network only the API joins.

## API contract (JSON camelCase; errors `{ "error": "texto" }`; cookie `session` HttpOnly SameSite=Lax, Secure when X-Forwarded-Proto=https)
Types: User{name,email,role:"student"|"admin",avatar:bool} Course{slug,title,summary,level:"inicial"|"intermedio"|"avanzado",published:bool}
Lesson{id,position,title,body,videoUrl|null} FileInfo{id,kind:"cover"|"resource",lessonId|null,originalName,mime,size} Enrollment{userId,courseSlug,status:"pending"|"active",name,email}
Auth (api/auth):
- POST register {name,email,password} → 201 {ok,role} + cookie | 400 | 409 | 429
- POST login {email,password} → 200 {ok,role} + cookie | 401 | 429
- POST logout → 204 + clears cookie (idempotent)
- GET me → 200 {user: User|null} (anonymous allowed, Cache-Control: private, no-store)
- POST forgot {email} → 200 {ok:true} always for valid/unknown emails | 429 | 503 (SMTP missing) | 502
- GET reset/validate?token= → 200 {valid:bool}
- POST reset {token,password} → 200 {ok:true} | 400 | 429
Profile (api/profile, auth required): PUT name {name} → 204|400 ; GET avatar → image bytes|404 ; PUT avatar multipart `file` → 204|400 ; DELETE avatar → 204
Portal (api/portal): GET mine (anonymous ok) → {auth:bool, courses:[{slug,title,summary}]} ; auth required: GET courses → [{slug,title,summary,level,published,access:null|"pending"|"active",coverId|null}] (published only) ;
  POST courses/{slug}/request → 200 {status} | 404 ; GET courses/{slug} → {course,lessons:Lesson[],files:FileInfo[],cover:FileInfo|null} | 404 (no access / not found; admins always)
Files: GET api/files/{id} (auth) → bytes with nosniff + sandbox CSP + Content-Disposition (inline only png/jpg/webp) | 401 | 404
Admin (api/admin, role admin; 401 anon, 403 student):
- GET courses → Course[] (all) ; GET enrollments → Enrollment[] (pending first) ; GET courses/{slug} → {course,lessons,files,enrollments} | 404
- POST courses {slug?,title,summary,level,published} → 201 Course | 400 | 409 (slug exists)
- PUT courses/{slug} {title,summary,level,published} → 200 Course | 400 | 404 ; DELETE courses/{slug} → 204 (removes its stored files)
- POST courses/{slug}/lessons {title,body,videoUrl} → 201 Lesson ; PUT courses/{slug}/lessons/{id} → 200 ; POST courses/{slug}/lessons/{id}/move {direction:"up"|"down"} → 204 ; DELETE courses/{slug}/lessons/{id} → 204
- POST courses/{slug}/files multipart: file, kind (cover|resource), lessonId? → 201 FileInfo | 400 ; DELETE courses/{slug}/files/{id} → 204
- PUT courses/{slug}/enrollments {userId? , email?, status:"active"|"pending"|"none"} → 204 | 400
Mail/chat (public, rate limited): POST api/inquiries {name,email,subject,message} → 200 {ok:true}|400|429|502|503 ; POST api/visit {ip,city,region,country,time,userAgent,language,page} → 200|400|429|502|503 ; POST api/chat {messages:[{content}],sessionId} → 200 {response} | 400 | 429 | 500 | 502
Health: GET /healthz → 200.
Limits (same as the old code): name 2-80, password 10-128, email ≤254, course title 3-120, summary ≤600, lesson title 2-140, body ≤8000, video http(s) only, uploads ≤25 MB (avatar ≤2 MB) with extension allowlist + magic bytes (png jpg jpeg webp pdf zip txt; cover = images only).

## Tasks
- T1 (S1,S3,S4) .NET solution, EF Core model + migration, Postgres — inline
- T2 (S2) auth/session/rate limiting/mail/chat — inline
- T3 (S2) profile, portal, admin, files — inline
- T4 (S1) xUnit integration tests (Testcontainers Postgres) — inline
- T5 (S2,S3) Astro: remove old server, API client, BFF adapters, proxy, pages — delegated writer (parallel unit, disjoint surface)
- T6 (S5) Dockerfile/compose/workflow/.env example/README — inline
- T7 end-to-end verification (compose up, smoke) — inline

## Log
L1 (2026-12-25): "Quiero manejar algo, el backend algo más seguro. Quiero crear un API en ASP.NET Core un API completo, no una minimal API Para manejar eso del backend El envío de correos, el registro, los cursos Es decir, todo el backend manejarlo en ASP.NET Core así que vamos a quitar el código que tenemos y vamos a crearlo con una base de datos en Postgres. Crea también la carpeta que se llama SimiMobbackend dentro del proyecto Del proyecto mismo y la parte que se va a desplegar en Dock Ploy también debe quedar configurado de que el backend se vea con el fronteant a través de las redes. Es decir, no cree o no habilite los puertos para que el API esté disponible en producción. Simplemente se va a comunicar a través del mismo contenedor con las redes en local."
Decisions: target net10.0 (LTS runtime installed; SDK 11 builds it). Auth = custom cookie handler over a server-side `sessions` table (hashed tokens, revocable) + Identity PasswordHasher. Old SQLite data is not migrated (clean start; admin seeded from env). Astro keeps thin BFF form adapters + a catch-all `/api/*` proxy to the internal API.
