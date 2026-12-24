import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "test",
  testMatch: "**/*.spec.js",
  outputDir: ".evidence/results",
  workers: 1,
  timeout: 15000,
  use: {
    baseURL: "http://127.0.0.1:4178",
    channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
    headless: true,
    actionTimeout: 4000,
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1360, height: 900 } } },
    {
      name: "phone",
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: {
    command:
      "npm run build && npm exec -- vite preview --host 127.0.0.1 --port 4178 --strictPort",
    url: "http://127.0.0.1:4178",
    timeout: 30000,
  },
});
