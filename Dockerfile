# Etapa 1: Construcción de la app Astro
FROM node:22-alpine AS builder
WORKDIR /app

# Instala dependencias
COPY package*.json ./
RUN npm ci --fetch-retries=5 --fetch-retry-mintimeout=20000

# Copia el resto del proyecto y construye
COPY . .
# Dokploy y otros crean su propio .env y pisan el del repositorio: esta URL se fija aqui (ARG) para el build.
ARG PUBLIC_WORDPRESS_API_URL=https://blog.apolanco.com/?rest_route=/wp/v2/posts
ENV PUBLIC_WORDPRESS_API_URL=$PUBLIC_WORDPRESS_API_URL
RUN npm run build
# Quita las dependencias de desarrollo sin volver a descargar nada
RUN npm prune --omit=dev

# Etapa 2: Servidor final (Node.js)
FROM node:22-alpine AS runner
WORKDIR /app

# Reutiliza las dependencias ya instaladas en el builder
COPY package*.json ./
COPY --from=builder /app/node_modules ./node_modules

# Copia la compilación del builder
COPY --from=builder /app/dist ./dist

# Variables de entorno
ENV HOST=0.0.0.0
ENV PORT=3000
ENV NODE_ENV=production
# La API vive en otro contenedor; solo se alcanza por la red de Docker (compose lo sobrescribe).
ENV API_URL=http://simimob_backend:8080

EXPOSE 3000

# Ejecuta el servidor standalone de Astro
CMD ["node", "./dist/server/entry.mjs"]
