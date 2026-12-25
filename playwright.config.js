import { defineConfig } from "@playwright/test";
// Set JAUNTY_E2E_PORT to run suites from several worktrees at once.
const port = process.env.JAUNTY_E2E_PORT || 4178;
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: "test",
  testMatch: "**/*.spec.js",
  outputDir: ".evidence/results",
  workers: 1,
  timeout: 15000,
  use: {
    baseURL,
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
    command: `npm run build && npm exec -- vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    timeout: 30000,
  },
});
