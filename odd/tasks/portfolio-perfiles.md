# Portfolio by profile

Base branch: `refactor/portfolio-perfiles` (local). Delivery: ask-on-risk. Tests: `node --test` for pure logic; `npm run build`.
Engram mirror: pending (memory tools unavailable in this session).

## Specs

- S1: Security fixes: blog `?search=` / `?category=` XSS, `/api/chat` abuse protection, `.env` out of git without breaking the deploy.
- S2: "que el contenido sea moderno y no parezca que es generado con inteligencia artificial". Real cases instead of generic claims.
- S3: "que el usuario pueda seleccionar lo que quiere ver, es decir si es backend, si es frontend o si es la parte de automatizaciones". Routes `/`, `/backend`, `/frontend`, `/automatizacion` from one data source.
- S4: Better style and refactor; try the new design on the home page first.
- S5: One PDF CV per profile generated from the same data, 2 pages at most.

## Tasks

- T1 (S1) `fix/seguridad`, inline: XSS and chat API. Done, commit 52c77d6; RED then GREEN `node --test` (4 pass), build ok, independent verifier passed. Risk: item 2.
- T2 (S1) `fix/seguridad`: `.env` untracking. Blocked: the Docker build reads `.env` from git; needs GitHub Secrets set by the owner first.
- T3 (S2) `feat/contenido-casos`: pending, needs real cases from the owner.
- T4 (S3) `feat/rediseno`, inline: routes and data in `src/data/profile.ts`, built. Owner review pending.
- T5 (S4) `feat/rediseno`, inline: new design on `/`, old home kept at `/anterior`. Owner review pending.
- T6 (S5) `feat/cv-pdf`: pending.

Each phase branch must be fast-forwarded to the base branch before work starts on it.

## Log

- L1: "Anallizame mi portafolio". Then: "Yo quiero primero darle quizás un mejor estilo a mi portafolio, hacerle una refactorización. Sobre todo para que el contenido no parezca que es generado tanto con inteligencia artificial. [...] quiero como que mi CV se pueda adaptar [...] que el usuario pueda seleccionar lo que quiere ver"
- L2 (2026-12-16): "Dale adelante. Cre las ramas repctivas para trabajr en eso". Proposal accepted (automation as main profile).
- L3 (2026-12-17): "Integra todo para ver los disenos en local y demas". Built from CV facts; real cases (T3) still pending.
- L4 (2026-12-17): "no vamos a cambiar el diseño [...] una dirección para el backend, el frontend y la automatización. Por defecto debe cargar lo del backend o el frontend". Supersedes S4 (redesign dropped) and the automation default: backend loads at /.
