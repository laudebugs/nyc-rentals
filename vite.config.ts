import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const fromHere = (relativePath: string) => fileURLToPath(new URL(relativePath, import.meta.url));

export default defineConfig({
  plugins: [
    cloudflare({
      viteEnvironment: { name: "ssr" },
      persistState: { path: process.env.NYC_RENTALS_STATE_DIR ?? fromHere(".wrangler/state") },
      ...(process.env.WORKER_INSPECTOR === "off" ? { inspectorPort: false } : {}),
    }),
    tanstackStart(),
    viteReact(),
  ],
});
