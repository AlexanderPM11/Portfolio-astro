# Astro Starter Kit: Basics

```sh
npm create astro@latest -- --template basics
```

> ðŸ§‘â€ðŸš€ **Seasoned astronaut?** Delete this file. Have fun!

## ðŸš€ Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
/
â”œâ”€â”€ public/
â”‚   â””â”€â”€ favicon.svg
â”œâ”€â”€ src
â”‚Â Â  â”œâ”€â”€ assets
â”‚Â Â  â”‚Â Â  â””â”€â”€ astro.svg
â”‚Â Â  â”œâ”€â”€ components
â”‚Â Â  â”‚Â Â  â””â”€â”€ Welcome.astro
â”‚Â Â  â”œâ”€â”€ layouts
â”‚Â Â  â”‚Â Â  â””â”€â”€ Layout.astro
â”‚Â Â  â””â”€â”€ pages
â”‚Â Â      â””â”€â”€ index.astro
â””â”€â”€ package.json
```

To learn more about the folder structure of an Astro project, refer to [our guide on project structure](https://docs.astro.build/en/basics/project-structure/).

## ðŸ§ž Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `npm install`             | Installs dependencies                            |
| `npm run dev`             | Starts local dev server at `localhost:4321`      |
| `npm run build`           | Build your production site to `./dist/`          |
| `npm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `npm run astro -- --help` | Get help using the Astro CLI                     |
| `npm run test:e2e`        | Runs E2E tests using Playwright                  |

## ðŸ§ª Pruebas End-to-End (E2E) con Playwright

Las pruebas estÃ¡n diseÃ±adas para ejecutarse de manera secuencial dentro de una Ãºnica ventana de navegador para mejorar la velocidad y eficiencia de las pruebas.

### ConfiguraciÃ³n del Entorno
Las pruebas utilizan `dotenv` para cargar variables. AsegÃºrate de tener configurado el archivo `.env` en la raÃ­z de la carpeta `portfolio` con la URL de pruebas que deseas usar:
```env
BASE_URL=https://apolanco.com
```

### Comandos de EjecuciÃ³n
* **Ejecutar pruebas en segundo plano (Headless)**:
  ```bash
  npm run test:e2e
  ```
* **Ejecutar pruebas visualmente (Headed)**:
  ```bash
  npx playwright test --headed
  ```
* **Panel de interfaz de usuario interactiva (UI Mode)**:
  ```bash
  npx playwright test --ui
  ```
* **Sobrescribir la URL al vuelo (por ejemplo, para probar en Localhost)**:
  * **Windows (PowerShell)**:
    ```powershell
    $env:BASE_URL="http://localhost:4321"; npm run test:e2e; Remove-Item Env:\BASE_URL
    ```
  * **Linux / macOS / Git Bash**:
    ```bash
    BASE_URL=http://localhost:4321 npm run test:e2e
    ```

## ðŸ‘€ Want to learn more?

Feel free to check [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).

## Backend (SimiMobBackend)

Toda la logica de servidor (cuentas, cursos, archivos, correos, chat) vive en `SimiMobBackend/`, una API ASP.NET Core (controladores) con PostgreSQL. Astro solo sirve las paginas y reenvia `/api/*` a la API.

- **Produccion (Dokploy):** `docker-compose.yml` levanta `astro_app`, `simimob_backend` y `postgres`. Ningun servicio publica puertos: Astro llega a la API por `http://simimob_backend:8080` y Postgres esta en una red `internal` a la que solo entra la API. Variables: `.env.production.example`.
- **Desarrollo:** `docker compose -f docker-compose.dev.yml up -d` (Postgres en 127.0.0.1:5432), luego `dotnet run --project SimiMobBackend/src/SimiMobBackend.Api` (puerto 5080, el `API_URL` por defecto de Astro) y `npm run dev`.
- **Tests de la API:** `dotnet test SimiMobBackend` (usa Testcontainers, requiere Docker).
- El administrador se crea al arrancar con `PORTAL_ADMIN_EMAIL` / `PORTAL_ADMIN_PASSWORD`.

