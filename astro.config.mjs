import { readFileSync } from "node:fs";
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

/**
 * Parse .dev.vars (Cloudflare Pages local bindings file: KEY="value" lines)
 * so the dev-only Function middleware below gets the same env as
 * `wrangler pages dev`.
 */
const loadDevVars = () => {
  try {
    const raw = readFileSync(new URL("./.dev.vars", import.meta.url), "utf8");
    const env = {};
    for (const line of raw.split("\n")) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*"?([^"\n]*?)"?\s*$/);
      if (m) env[m[1]] = m[2];
    }
    return env;
  } catch {
    return {};
  }
};

/**
 * Dev-only: serve the Cloudflare Pages Function (functions/api/contact.ts)
 * inside `astro dev`, which otherwise has no idea `functions/` exists (that's
 * the local 404 on POST /api/contact). The handler is imported straight from
 * the source file, so dev and production share one implementation. Production
 * is untouched — the static build never runs Vite dev middleware, and on
 * Cloudflare Pages the real Function serves the route.
 */
const pagesFunctionsDev = () => ({
  name: "pages-functions-dev",
  configureServer(server) {
    server.middlewares.use("/api/contact", async (req, res) => {
      if (req.method !== "POST") {
        res.statusCode = 405;
        res.end();
        return;
      }
      try {
        // Load through Vite's SSR pipeline so TS + JSON imports in the
        // Function source are transformed exactly like app code.
        const mod = await server.ssrLoadModule("/functions/api/contact.ts");
        const { onRequestPost } = mod;
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const url = `http://${req.headers.host ?? "localhost"}${req.originalUrl ?? req.url}`;
        const request = new Request(url, {
          method: "POST",
          headers: new Headers(req.headers),
          body: Buffer.concat(chunks),
        });
        const response = await onRequestPost({ request, env: loadDevVars() });
        res.statusCode = response.status;
        response.headers.forEach((value, key) => res.setHeader(key, value));
        res.end(Buffer.from(await response.arrayBuffer()));
      } catch (e) {
        console.error("[pages-functions-dev] /api/contact failed:", e);
        res.statusCode = 500;
        res.end();
      }
    });
  },
});

// @ts-check
export default defineConfig({
  site: 'https://la-luce-estetica.pages.dev',
  integrations: [sitemap()],
  output: 'static',
  vite: {
    plugins: [tailwindcss(), pagesFunctionsDev()],
  },
});
