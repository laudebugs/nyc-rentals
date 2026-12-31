import { defineConfig } from "@playwright/test";

// Another worktree may be running its own tests, so the port can be changed.
const PORT = Number(process.env.E2E_PORT ?? 4319);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // More browsers at once make each one slow enough to time out.
  workers: process.env.CI ? 2 : 4,
  forbidOnly: Boolean(process.env.CI),
  timeout: 20_000,
  expect: { timeout: 4_000 },
  reportSlowTests: { max: 5, threshold: 5_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The Chrome on the machine, so nothing has to be downloaded.
    channel: "chrome",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/api/health`,
    // A database without tables. The server cannot fill in a page, so each one gets its data from the answers that a test sets up.
    env: { WORKER_INSPECTOR: "off", NYC_RENTALS_STATE_DIR: ".wrangler/e2e-state" },
    reuseExistingServer: false,
  },
});
