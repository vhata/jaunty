import { test, expect } from "@playwright/test";

test("Workers serves the built site with private, same-origin assets", async ({
  page,
  baseURL,
  request,
}) => {
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== baseURL || request.method() !== "GET")
      problems.push(request.url());
  });
  const response = await page.goto("/");
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain("script-src 'self'");
  expect(headers["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  await page.getByRole("button", { name: "Explore a sample log" }).click();
  await expect(page.getByRole("button", { name: "Footprint" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: ".evidence/workers-sample.png",
    fullPage: true,
  });
  expect(problems).toEqual([]);
  for (const path of [
    "/src/app.js",
    "/wrangler.jsonc",
    "/_headers",
    "/missing.js",
  ])
    expect((await request.get(path)).status(), path).toBe(404);
});
