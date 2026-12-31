import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const fromHere = (relativePath: string) => fileURLToPath(new URL(relativePath, import.meta.url));

/** The map's files, from the local bucket that `docs/agents/commands.md` tells how to fill. */
const LOCAL_MAP_BUCKET = { binding: "MAP", bucket_name: "nyc-rentals-map" };

export default defineConfig(({ command, isPreview }) => ({
  plugins: [
    cloudflare({
      // The real bucket does not exist yet, so wrangler.jsonc cannot name it and only the dev server has a map.
      ...(command === "serve" && !isPreview ? { config: { r2_buckets: [LOCAL_MAP_BUCKET] } } : {}),
      viteEnvironment: { name: "ssr" },
      persistState: { path: process.env.NYC_RENTALS_STATE_DIR ?? fromHere(".wrangler/state") },
      ...(process.env.WORKER_INSPECTOR === "off" ? { inspectorPort: false } : {}),
    }),
    tanstackStart(),
    viteReact(),
  ],
}));
