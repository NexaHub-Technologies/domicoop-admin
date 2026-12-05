import { defineConfig, devices } from "@playwright/test"
import {
  API_PORT,
  API_URL,
  PORTAL_PORT,
  PORTAL_URL,
  SERVER_DIR,
  STUB_PORT,
  STUB_URL,
} from "./e2e/support/env"

/**
 * End-to-end suite: the portal in Chromium against a real API server on the
 * throwaway Neon branch `e2e`, with Paystack stubbed. See docs/neon-migration.md.
 *
 * The specs share one database, so they run one at a time.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // Every query crosses the sea to Neon, and the PC may be busy.
  timeout: 180_000,
  expect: { timeout: 45_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: PORTAL_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "seed", testMatch: /seed\.setup\.ts/ },
    {
      name: "chromium",
      testMatch: /.*\.spec\.ts/,
      dependencies: ["seed"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // Never reuse a running server: one pointed at another backend would make
  // the suite write to the wrong database.
  webServer: [
    {
      command: "node e2e/support/paystack-stub.mjs",
      url: `${STUB_URL}/__e2e/health`,
      env: { PAYSTACK_STUB_PORT: String(STUB_PORT) },
      reuseExistingServer: false,
      stdout: "pipe",
    },
    {
      command: "bun --env-file=.env --env-file=.env.e2e src/server.ts",
      cwd: SERVER_DIR,
      url: `${API_URL}/health`,
      env: {
        PORT: String(API_PORT),
        PAYSTACK_BASE_URL: STUB_URL,
        CLIENT_ADMIN_ORIGIN: PORTAL_URL,
        WS_RELAY: "local",
      },
      // The branch may be scaled to zero.
      timeout: 120_000,
      reuseExistingServer: false,
      stdout: "pipe",
    },
    {
      command: `pnpm exec vite dev --port ${PORTAL_PORT} --strictPort`,
      url: `${PORTAL_URL}/login`,
      env: { VITE_API_BASE_URL: API_URL },
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
})
