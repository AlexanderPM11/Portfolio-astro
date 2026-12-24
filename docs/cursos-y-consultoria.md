# Cursos y consultoría por correo

Guía corta para configurar el correo y publicar un curso. El alcance termina en el contacto con Alexander: no hay aula, usuarios, pagos ni reservas.

## Rutas

| Ruta | Qué es |
| --- | --- |
| `/cursos` | Catálogo de cursos publicados (o «¿Qué te gustaría aprender?» si no hay) |
| `/cursos/[slug]` | Ficha con temario y formulario contextual |
| `/consultoria` | Selector de áreas (`?area=automatizacion\|backend\|frontend\|mentoria\|otra`) y formulario |
| `/chat` | Asistente de IA (independiente); enlaza a `/consultoria` sin enviar la conversación |

## Configurar la plantilla de EmailJS

Las variables `PUBLIC_EMAILJS_*` ya existen en `.env`. Lo que cambia es la plantilla (`PUBLIC_EMAILJS_TEMPLATE_ID`), en el panel de EmailJS → *Email Templates*:

1. **To Email**: la cuenta profesional de Alexander, escrita como dirección fija (no `{{email}}`).
2. **Subject**: `{{service}}`. El formulario ya manda un asunto como `[Curso] Backend con C# y .NET desde cero`.
3. **Reply To**: `{{email}}`. Así «Responder» escribe directamente a quien consultó.
4. **From Name / From Email**: deja el remitente autenticado del servicio (Gmail, etc.). No uses `{{email}}` como remitente: los proveedores lo rechazan o lo marcan como suplantación.
5. **Content**: incluye `{{name}}`, `{{email}}` y `{{message}}`. El formulario envía exactamente cuatro campos: `name`, `email`, `service` y `message`. El contexto (motivo, curso o especialidad y la URL canónica de origen sin parámetros) va dentro de `message`, así que funciona aunque la plantilla solo muestre ese campo.
6. En *Security* del servicio, limita los dominios permitidos a `apolanco.com` y activa la protección contra spam que ofrezca el plan. La clave pública no es secreta; nunca pongas claves privadas en el proyecto.

La plantilla de avisos de visita (`PUBLIC_EMAILJS_TEMPLATE_ID_VISITOR`) no cambia.

## Publicar un curso

Cada curso es un archivo JSON en `src/content/courses/`. El nombre del archivo es el *slug* de la URL (`backend-csharp-dotnet.json` → `/cursos/backend-csharp-dotnet`).

1. Abre el borrador (o copia uno) y quita el prefijo «Borrador:» de los textos.
2. Completa solo lo confirmado. Lo que falte se omite en la web; un precio vacío **no** se muestra como «Gratis».
3. Cambia `"status": "draft"` por `"status": "published"` y añade `"availability"`: `available`, `upcoming` o `closed`. Un curso publicado sin `availability` no compila.
4. Opcionales: `cover` (`src` y `alt`), `duration`, `price` (`{ "amount": 49, "currency": "USD" }`), `nextDate` (`AAAA-MM-DD`), `sampleVideo` y `courseUrl` (solo `https`), `blogTopics` (categorías del blog con las que se relaciona de forma explícita).
5. `npm run build` y revisa `/cursos`. Un borrador no genera página, no aparece en el catálogo ni en `sitemap-0.xml`, y su contenido no se envía al navegador.

Botones según disponibilidad: `available` → «Preguntar por este curso»; `upcoming` → «Consultar próxima edición»; `closed` → «Preguntar por alternativas» y «Explorar el catálogo». «Ir al curso» aparece solo con un `courseUrl` https.

## Pruebas

- `npm run test:unit`: lógica pura (asuntos, validación, mailto, filtros).
- `npm run test:cursos`: Playwright contra dos servidores de desarrollo locales (con cursos de prueba de `tests/fixtures/courses`, y con el contenido real). EmailJS, Tawk.to y los servicios de ubicación se interceptan; no se envía nada real. `COURSE_CONTENT_DIR` cambia la carpeta de cursos y solo sirve para pruebas.
- Las capturas quedan en `test-results/capturas/`.

## Analítica

El sitio no tiene analítica de eventos (solo el aviso de visita por EmailJS). Mejora opcional: registrar únicamente identificadores públicos (slug del curso o `area`) para «ficha abierta», «formulario abierto», «clic en mailto» y «solicitud aceptada», sin enviar nunca el contenido del mensaje.
