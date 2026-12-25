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
    command: "npm run cloudflare -- --port 8787",
    url: baseURL,
    env: { WRANGLER_SEND_METRICS: "false" },
    timeout: 60000,
  },
});
