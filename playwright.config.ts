import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    viewport: { width: 390, height: 844 },
    locale: "th-TH",
    timezoneId: "Asia/Bangkok",
    baseURL: "http://127.0.0.1:5501",
  },
  projects: [
    {
      name: "chromium",
      use: { browserName: "chromium" },
    },
  ],
  webServer: [
    {
      command: "node scripts/serve-liff.mjs",
      port: 5500,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: "npm run build && npm run preview:web -- --host 127.0.0.1",
      url: "http://127.0.0.1:5501",
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
});
