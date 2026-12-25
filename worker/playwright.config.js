import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:8787";
export default defineConfig({
  testMatch: "**/*.pw.js",
  outputDir: "../.evidence/cloudflare",
  workers: 1,
  use: {
    baseURL,
    headless: true,
    channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
  },
  webServer: {
    cwd: import.meta.dirname + "/..",
    command:
      "npm run build && npm run db:local -- --persist-to .wrangler/smoke && wrangler dev --local --ip 127.0.0.1 --port 8787 --persist-to .wrangler/smoke",
    url: baseURL,
    env: { WRANGLER_SEND_METRICS: "false" },
    timeout: 60000,
  },
});
