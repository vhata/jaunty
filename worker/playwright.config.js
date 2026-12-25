import { defineConfig } from "@playwright/test";

const port = Number(process.env.JAUNTY_WORKER_PORT || 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("JAUNTY_WORKER_PORT must be a port number.");
const baseURL = "http://127.0.0.1:" + port;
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
      "npm run build && npm run db:local -- --env smoke --persist-to .wrangler/smoke && wrangler dev worker/auth-smoke.js --local --env smoke --ip 127.0.0.1 --port " +
      port +
      " --persist-to .wrangler/smoke",
    url: baseURL,
    env: { WRANGLER_SEND_METRICS: "false" },
    timeout: 60000,
  },
});
