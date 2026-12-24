# Cursos y consultoría por correo

Guía corta para el envío de consultas, los cursos y la analítica. El alcance termina en el contacto con Alexander: no hay aula, usuarios, pagos ni reservas.

## Rutas

| Ruta | Qué es |
| --- | --- |
| `/cursos` | Catálogo de cursos publicados (o «¿Qué te gustaría aprender?» si no hay) |
| `/cursos/[slug]` | Ficha con temario y formulario contextual |
| `/consultoria` | Selector de áreas (`?area=automatizacion\|backend\|frontend\|mentoria\|otra`) y formulario |
| `/chat` | Asistente de IA (independiente); enlaza a `/consultoria` sin enviar la conversación |

## Envío de consultas (SMTP)

El navegador no habla con ningún proveedor de correo: envía un `POST` JSON a los endpoints del propio sitio y el **servidor** manda el correo por SMTP (nodemailer). Plantilla completa del `.env` de producción: `.env.production.example`.

| Endpoint | Para qué | Límite |
| --- | --- | --- |
| `POST /api/inquiries` | Consultas de cursos, consultoría y contacto | 5 por visitante cada 10 min |
| `POST /api/visit` | Aviso de visita al dueño | 3 por visitante por hora |

`/api/inquiries` recibe `{ name, email, subject, message }`, vuelve a validar todo en el servidor (longitudes, correo válido, sin saltos de línea en `email`, `subject` ni `name`), rechaza orígenes de otro sitio y envía el correo a `ADMIN_EMAILS` con **Reply-To = correo del visitante** y `subject` como asunto (por ejemplo `[Curso] Backend con C# y .NET desde cero`). El cuerpo trae nombre, correo de respuesta y el mensaje, que ya incluye motivo, curso o especialidad y la URL canónica de origen sin parámetros. Los registros del servidor nunca incluyen el contenido ni las credenciales.

### Variables de entorno (solo servidor)

```
ADMIN_EMAILS=quien-recibe@dominio.com        # varios, separados por coma
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587                                # 587 = STARTTLS
SMTP_USERNAME=...
SMTP_PASSWORD=...                            # contraseña de aplicación
SMTP_FROM_ADDRESS=...
SMTP_FROM_NAME=Alexander Polanco
SMTP_USE_SSL=false                           # true solo para el puerto 465
```

- **Desarrollo local:** van en `.env.local`, que está en `.gitignore`. Nunca en `.env` (ese archivo está versionado) ni en variables `PUBLIC_*` (llegan al navegador).
- **Producción:** `docker-compose.yml` las toma del `.env` del servidor, junto a `N8N_WEBHOOK_URL`. Agrégalas allí antes de desplegar; sin ellas los endpoints responden 503 y el formulario muestra el error con la dirección y el enlace `mailto:` como alternativa.
- Si falta alguna variable, el sistema no intenta un envío a medias.
- Con Gmail hace falta una **contraseña de aplicación** (cuenta con verificación en dos pasos), no la contraseña normal.

## Cursos

Cada curso es un archivo JSON en `src/content/courses/`; el nombre del archivo es el *slug* de la URL. Los cuatro cursos actuales son **datos de ejemplo** (precios, fechas y temarios inventados para mostrar el diseño): cámbialos por los reales antes de promocionarlos.

Para publicar o editar uno:

1. `"status": "published"` más `"availability"`: `available`, `upcoming` o `closed`. Un curso publicado sin `availability` no compila. Con `"status": "draft"` el curso no existe para el sitio.
2. Completa solo lo confirmado. Lo que falte se omite; un precio vacío nunca se muestra como «Gratis».
3. Opcionales: `cover` (`src` y `alt`), `duration`, `price` (`{ "amount": 49, "currency": "USD" }`), `nextDate` (`AAAA-MM-DD`), `sampleVideo` y `courseUrl` (solo `https`), `blogTopics` (categorías del blog con las que se relaciona de forma explícita).
4. `npm run build` y revisa `/cursos`. Un borrador no genera página, no aparece en el catálogo ni en el sitemap, y su contenido no llega al navegador.

Botones según disponibilidad: `available` → «Preguntar por este curso»; `upcoming` → «Consultar próxima edición»; `closed` → «Preguntar por alternativas» y «Explorar el catálogo». «Ir al curso» aparece solo con un `courseUrl` https.

## Analítica

`src/util/analytics.ts` emite cuatro eventos: `course_viewed`, `inquiry_opened`, `mailto_clicked` e `inquiry_sent` (solicitud aceptada por el transporte). Solo viajan identificadores públicos (`course`, `area`, `kind`); nunca nombre, correo ni mensaje. Cualquier valor que no parezca un identificador se descarta.

Destinos, todos opcionales:

- evento del navegador `portfolio:analytics` (siempre);
- `window.dataLayer`, si hay un gestor de etiquetas;
- `PUBLIC_ANALYTICS_URL`, con `navigator.sendBeacon` y cuerpo JSON `{ "name", "course", "area", "kind" }`.

Si no hay ninguno configurado, no sale nada de la página.

## Pruebas

- `npm run test:unit`: lógica pura (asuntos, validación, mailto, filtros, analítica, correo SMTP).
- `npm run test:cursos`: tres ejecuciones de Playwright, una por servidor de desarrollo (no pueden coincidir porque comparten módulos generados): cursos de prueba (`tests/fixtures/courses`), catálogo vacío (`tests/fixtures/empty`) y contenido real. Los endpoints de correo, Tawk.to y los servicios de ubicación se interceptan; no se envía nada real. `COURSE_CONTENT_DIR` y `ASTRO_CACHE_DIR` solo sirven para estas pruebas.
- Las capturas (1440, 390 y 320 px) se regeneran en `docs/capturas/`.

## Portal de cursos (beta)

Cuentas, panel de alumnos y panel de administración dentro del mismo proyecto Astro. Sin servicios externos.

- **Datos:** SQLite (`node:sqlite`, Node 22.13 o superior) en `DATA_DIR/portfolio.db` y archivos subidos en `DATA_DIR/uploads`. El `docker-compose.yml` define `DATA_DIR=/app/data` y el volumen con nombre `portfolio_data`, que sobrevive a los redespliegues. **Haz copia de ese volumen** (Dokploy: Volume Backups).
- **Despliegue:** crea en Dokploy un servicio de tipo **Compose** apuntando a este repositorio (rama `main`, archivo `docker-compose.yml`), asigna el dominio al servicio `astro_app`, puerto 3000, y define solo `SMTP_PASSWORD` y `PORTAL_ADMIN_PASSWORD` en Environment. El resto viene fijo en el compose (ver `.env.production.example`). Un servicio de tipo Application (solo Dockerfile) ignora el compose y necesita el volumen `/app/data` configurado a mano en Advanced.
- **Rutas:** `/acceso` (entrar o crear cuenta), `/portal` (mis cursos y solicitar acceso), `/portal/[curso]` (lecciones y material), `/admin` y `/admin/[curso]` (crear, publicar, lecciones, portada, archivos y accesos).
- **Primer administrador:** sale de las variables `PORTAL_ADMIN_EMAIL` y `PORTAL_ADMIN_PASSWORD`. Al arrancar, el servidor crea esa cuenta como administrador (o promueve la existente sin cambiar su contraseña), así nadie puede registrarse antes con tu correo. `scripts/make-admin.mjs` queda como respaldo manual.
- **Seguridad:** contraseñas con scrypt; sesión en cookie `httpOnly` (el servidor guarda solo el hash del token, 14 días); comprobación de origen en cada acción; límites de intentos en registro e inicio de sesión; archivos solo por `/api/files/[id]` con permiso (alumno con acceso activo o administrador), tipos permitidos por extensión y contenido, máximo 25 MB; el texto de las lecciones se muestra como texto y los videos solo aceptan enlaces http(s).
- **Flujo del alumno:** se registra, solicita acceso a un curso publicado y tú lo apruebas en `/admin`. Mientras tanto solo ve la portada.
- **Límite actual:** los cursos creados en el portal son privados (aula). El catálogo público `/cursos` sigue saliendo de `src/content/courses/*.json`.
- **Pruebas:** `npm run test:unit` (incluye `src/server`) y `npm run test:portal` (flujo completo con datos temporales en `test-data/`).
