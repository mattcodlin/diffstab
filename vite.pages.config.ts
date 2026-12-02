import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The HTML entry is in pages/ and points at ../src. In dev the browser asks for
 *  /src/..., which is outside the Vite root, so rewrite it onto the real file. */
function serveAppSource() {
  const srcDir = fileURLToPath(new URL("./src", import.meta.url));
  return {
    name: "serve-app-source",
    configureServer(server: { middlewares: { use: (fn: (req: { url?: string }, res: unknown, next: () => void) => void) => void } }) {
      server.middlewares.use((req, _res, next) => {
        const raw = req.url ?? "";
        const path = raw.split("?")[0] ?? "";
        if (path.startsWith("/src/")) {
          const query = raw.includes("?") ? `?${raw.split("?")[1]}` : "";
          req.url = `/@fs${srcDir}${path.slice("/src".length)}${query}`;
        }
        next();
      });
    },
  };
}

/** Static build for GitHub Pages. Relative base works at both
 *  https://diffstab.cods.co.nz/ and https://mattcodlin.github.io/diffstab/ */
export default defineConfig({
  root: fileURLToPath(new URL("./pages", import.meta.url)),
  base: "./",
  publicDir: fileURLToPath(new URL("./pages/public", import.meta.url)),
  plugins: [serveAppSource(), react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    // The HTML entry lives in pages/ and imports ../src. Allow that in dev.
    fs: {
      allow: [fileURLToPath(new URL(".", import.meta.url))],
    },
  },
  build: {
    outDir: fileURLToPath(new URL("./dist-pages", import.meta.url)),
    emptyOutDir: true,
  },
});
