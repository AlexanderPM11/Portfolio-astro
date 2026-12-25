# theme-light-mode
Objective: add a Light theme to the existing Dark site. Default follows the device (`prefers-color-scheme`); user choice persists in localStorage.
Branch: main (feature work-unit commits only when asked). Runner: `npm run build` + Playwright screenshots.

## Specs
- S1: "Déjalo que tome el tema por defecto dependiendo de lo que tenga el teléfono." (default = system preference)
- S2: "Ahora mismo ya está integrado el modo Dark. Es simplemente integrar ahora el modo Light." (dark stays as is)
- S3: Toggle button available in header (desktop + mobile menu), accessible, persists choice.
- S4: No flash of wrong theme on load (inline script in head).
- S5: All pages readable in both themes (home, blog, cursos, consultoria, portal, admin, acceso, chat, redes).

## Approach
Tailwind v4 utilities read `--color-*` variables. Light mode = `html.light` remaps white/gray/slate/orange-tint variables
and semantic tokens (surface, card...). `.theme-dark` restores dark values for a subtree (image overlays, etc.).

## Tasks
- [x] T1 (S1,S4) tokens + theme.css + head script — inline (ThemeScript.astro, src/styles/theme.css)
- [x] T2 (S3) ThemeToggle in Header — inline (desktop bar + mobile menu)
- [x] T3 (S5) migrate hex literals / fixed colors — inline (30 files, tokens surface/card; blog post CSS; global.css)
- [x] T4 (S5) chat + redes standalone pages — inline
- [x] T5 (S5) visual verification both themes, fixes — inline (home, blog, post, cursos, consultoria, acceso, legales, 404, chat, redes, mobile; tests/theme.spec.ts 5/5; astro build OK)

## Log
L1 (2026-12-24): "Déjalo que tome el tema por defecto dependiendo de lo que tenga el teléfono. Ahora mismo ya está integrado el modo Dark. Es simplemente integrar ahora el modo Light. Así que con eso en mente sigue todas las fases e implementa el cambio de tema."
Route: inline for all tasks (no parallel-unit writer reason).

L2: Not verified visually: /portal/*, /admin/* (need a session). They use the same tokens. No commit made (user did not ask).
