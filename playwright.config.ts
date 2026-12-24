import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", channel: process.env.CI ? undefined : "chrome", trace: "retain-on-failure" },
  webServer: process.env.CI ? {
    command: "npm start", url: (process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100") + "/ready",
    reuseExistingServer: false
  } : undefined,
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } }
  ]
});
