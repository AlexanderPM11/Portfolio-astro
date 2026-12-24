# Cursos y consultoría por correo

Branch: `feat/cursos-consultoria` (from `main`). Delivery: ask-on-risk, commits local only. Tests: `node --test src/util/` for pure logic; Playwright (`playwright.cursos*.config.ts`) with the site's own mail endpoints intercepted; `npm run build`.
Engram mirror: pending (memory tools unavailable in this session).
Source request: `C:\Users\alexa\Downloads\apolanco-prompt-cursos-consultoria.md` (read in full; sections 1-8 are the specs below).

## Specs

- S1 (§2) Menu "Inicio · Proyectos · Cursos · Consultoría · Sobre mí · Blog · Contacto"; Habilidades/Aportes/Flujo in footer or secondary nav, anchors per profile; anchor interception only when the target exists in the same document; "Cursos" active on ficha pages.
- S2 (§2) Hero: "Solicitar consultoría" (→ /consultoria?area=<current>), keep "Descargar CV", add "Ver cursos" as a secondary link. Block "¿Qué quieres hacer?" after Focus, before Process. Footer: "Consultoría Tech" → /consultoria, "Mentoría" → /consultoria?area=mentoria, add /cursos.
- S3 (§3) /cursos and /cursos/[slug] with getStaticPaths; typed local collection with validated schema; drafts excluded from routes, listings, sitemap and browser data; 404 for unknown slug; "No conviertas un precio vacío en «Gratis»"; three drafts "Backend con C# y .NET desde cero", "Automatización con n8n e IA", "APIs REST con ASP.NET Core"; empty state "¿Qué te gustaría aprender?".
- S4 (§4) /consultoria titled "Cuéntame qué quieres resolver"; areas automatizacion, backend, frontend, mentoria, otra; `area` param only preselects a valid one; "Escríbeme por correo"; "Recibirás mi respuesta en el correo que indiques"; text kept when topic changes; no promises of availability, free diagnosis or deadlines.
- S5 (§5) Compact bottom-left bar "Escríbeme por correo" + "Asistente IA"; Tawk.to stays right; back-to-top kept; 44x44 targets; /chat gets "Escribir a Alexander por correo" → /consultoria without sending history; "Abrir mi aplicación de correo" mailto with encoded contextual subject.
- S6 (§6) Shared form component through `src/util/sendMessage.ts`; fields name, email, service, message; subjects `[Curso] ...`, `[Próxima edición] ...`, `[Consultoría] ...`, `[Mentoría] ...`, `[Contacto] Consulta general`; button "Enviar consulta por correo"; honeypot; no double submit; success "Tu consulta se envió. Te responderé por correo"; on error keep fields, offer retry, address and mailto link.
- S7 (§7) Dark/orange identity, accessibility, Layout accepts title/description/canonical/social metadata with defaults; analytics only documented (none exists).
- S8 (§8) Build + Playwright with intercepted integrations; screenshots at 1440, 390, 320; delivery list, mail setup guide, missing data.

## Tasks

- T1 (S3,S6) data layer: course collection + schema + 3 drafts, consulting areas, inquiry util (subject, validation, mailto, message), node tests. inline.
- T2 (S6) shared InquiryForm + sendMessage + Contact refactor. inline.
- T3 (S1,S7) Layout props, Header menu/anchors, Footer. inline.
- T4 (S3) /cursos and /cursos/[slug]. inline.
- T5 (S4) /consultoria. inline.
- T6 (S2) Hero buttons + "¿Qué quieres hacer?" block. inline.
- T7 (S5) Inquiry dock, /chat link, mobile menu/Contacto AI link. inline.
- T8 (S8) Playwright suite, screenshots, build, guide. inline.

Route: all inline (no writer trigger: units share Layout/Header/form files, not disjoint). Risk lines recorded per commit.

Status: T1-T8 done and committed on the branch. Observed: node --test 27 pass; Playwright fixtures 29 pass, real 3 pass (mail endpoints/Tawk/IP intercepted); npm run build ok. Mail now goes through the site's own SMTP endpoints (`/api/inquiries`, `/api/visit`). Pending owner: SMTP variables in the production `.env` (see `.env.production.example`), real course data, review of screenshots in docs/capturas.

## Log

- L1 (2026-12-24): prompt file `apolanco-prompt-cursos-consultoria.md` attached with no extra words; its content is the request, quoted verbatim in the Specs above.
