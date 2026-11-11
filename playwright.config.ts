import { defineConfig } from "@playwright/test";

const baseURL = process.env.HMS_E2E_BASE_URL ?? "http://localhost:5173";

export default defineConfig({
    testDir: "./e2e",
    globalSetup: "./e2e/global-setup.ts",
    fullyParallel: false,
    workers: 1,
    reporter: "list",
    use: {
        baseURL,
        browserName: "chromium",
        headless: true,
        trace: "retain-on-failure",
    },
    webServer: process.env.HMS_E2E_BASE_URL
        ? undefined
        : {
              command: "bun run --cwd frontend dev --host 127.0.0.1 --port 5173",
              url: baseURL,
              reuseExistingServer: !process.env.CI,
              timeout: 120_000,
          },
});
