// @ts-check
import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import icon from "astro-icon";

import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";

// https://astro.build/config
export default defineConfig({
  output: "static",
  adapter: node({
    mode: "standalone",
  }),
  site: "https://apolanco.com",
  // Tests run a second dev server with fixture courses; it needs its own content cache.
  ...(process.env.ASTRO_CACHE_DIR ? { cacheDir: process.env.ASTRO_CACHE_DIR } : {}),
  integrations: [
    sitemap(),
    icon({
      // Especificar los icon sets que quieres usar
      iconDir: "src/icons",
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
