# Cursos y consultoría por correo

Guía corta para el envío de consultas, los cursos y la analítica. El alcance termina en el contacto con Alexander: no hay aula, usuarios, pagos ni reservas.

## Rutas

| Ruta | Qué es |
| --- | --- |
| `/cursos` | Catálogo de cursos publicados (o «¿Qué te gustaría aprender?» si no hay) |
| `/cursos/[slug]` | Ficha con temario y formulario contextual |
| `/consultoria` | Selector de áreas (`?area=automatizacion\|backend\|frontend\|mentoria\|otra`) y formulario |
| `/chat` | Asistente de IA (independiente); enlaza a `/consultoria` sin enviar la conversación |

## Envío de consultas

`src/util/sendMessage.ts` decide el transporte:

1. Si existe `PUBLIC_INQUIRY_API_URL`, hace un `POST` JSON a ese endpoint (el manejador propio en ASP.NET Core).
2. Si no, usa EmailJS como hasta ahora.

Contrato del endpoint propio:

```http
POST {PUBLIC_INQUIRY_API_URL}
Content-Type: application/json

{ "name": "...", "email": "...", "subject": "[Curso] Backend con C# y .NET desde cero", "message": "Motivo: ...\nCurso: ...\nOrigen: https://apolanco.com/cursos/...\n\nMensaje:\n..." }
```

Cualquier respuesta 2xx se toma como «aceptada». El servidor debe validar de nuevo todos los campos, rechazar saltos de línea en `email` y `subject`, limitar longitudes y fijar él mismo el destinatario; el `email` del visitante va solo como Reply-To. Si el endpoint está en otro dominio, necesita CORS para `https://apolanco.com`.

Con EmailJS, la plantilla de contacto debe usar `{{service}}` como asunto, `{{email}}` como Reply-To y mostrar `{{name}}`, `{{email}}` y `{{message}}`. La plantilla de avisos de visita no cambia.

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

- `npm run test:unit`: lógica pura (asuntos, validación, mailto, filtros, analítica, transporte propio).
- `npm run test:cursos`: tres ejecuciones de Playwright, una por servidor de desarrollo (no pueden coincidir porque comparten módulos generados): cursos de prueba (`tests/fixtures/courses`), catálogo vacío (`tests/fixtures/empty`) y contenido real. EmailJS, Tawk.to y los servicios de ubicación se interceptan; no se envía nada real. `COURSE_CONTENT_DIR` y `ASTRO_CACHE_DIR` solo sirven para estas pruebas.
- Las capturas (1440, 390 y 320 px) se regeneran en `docs/capturas/`.
