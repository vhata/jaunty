import { test, expect } from "@playwright/test";
import { build } from "vite";
import { parseFile, importRecords, decide } from "../src/history.js";
import { manualPlan } from "../src/plans.js";

// Exercise the actual ES module in Chrome without publishing a test entry
// point. Only this fixture module is intercepted. API requests hit workerd.
let client;
test.beforeAll(async () => {
  const [bundle] = await build({
    configFile: false,
    logLevel: "error",
    build: {
      write: false,
      lib: { entry: "src/sync.js", formats: ["es"] },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
  client = bundle.output[0].code;
});
test.beforeEach(async ({ page }) => {
  await page.route("**/sync-fixture.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: client,
    }),
  );
  await page.goto("/");
  await page.evaluate(async () => {
    window.sync = await import("/sync-fixture.js");
    window.key = sync.newKey();
  });
});

test("encrypted snapshots round trip, retain evidence and reject stale writes", async ({
  page,
}) => {
  const records = parseFile(
    "private.csv",
    "from,to,date,number,trip\nLHR,LIS,2025-06-12,JT207,Lisbon",
  );
  const history = importRecords([], records);
  const ids = [history[0].id];
  const log = {
    history: decide(history, ids, ids, "Weekend"),
    plans: [
      manualPlan({
        kind: "stay",
        title: "Casa",
        start: "2025-06-12",
        reference: "private-booking",
      }),
    ],
  };
  await expect(
    page.evaluate((data) => {
      data.history[0].sources[0].record = "untrusted";
      return sync.save(key, data);
    }, log),
  ).rejects.toThrow(/validated/);
  await expect(
    page.evaluate((data) => {
      data.history[0].flight.from = "ZZZ";
      return sync.save(key, data);
    }, log),
  ).rejects.toThrow(/Flight 1.*ZZZ/);
  const first = page.waitForRequest("**/api/backup");
  const version = await page.evaluate((data) => sync.save(key, data), log);
  const request = await first;
  expect(request.postDataJSON()).toEqual({
    version: 0,
    ciphertext: expect.stringMatching(/^[a-zA-Z0-9+/]+=*$/),
  });
  expect(request.postData()).not.toContain("private.csv");
  expect(request.headers().authorization).not.toContain(
    await page.evaluate(() => key),
  );
  expect(await page.evaluate(() => sync.load(key))).toEqual({
    ...log,
    version,
  });
  await expect(page.evaluate(() => sync.load(sync.newKey()))).rejects.toThrow(
    /No backup/,
  );
  await expect(
    page.evaluate((data) => sync.save(key, data), log),
  ).rejects.toThrow(/changed/);
  const writes = await page.evaluate(
    async ({ log, version }) => {
      const data = await Promise.allSettled([
        sync.save(key, log, version),
        sync.save(key, log, version),
      ]);
      return data.map((result) => result.status).sort();
    },
    { log, version },
  );
  expect(writes).toEqual(["fulfilled", "rejected"]);
  await expect(
    page.evaluate((v) => sync.erase(key, v), version),
  ).rejects.toThrow(/changed/);
  const current = await page.evaluate(() => sync.load(key));
  expect(current.version).not.toBe(version);
  await page.evaluate((v) => sync.erase(key, v), current.version);
  await expect(page.evaluate(() => sync.load(key))).rejects.toThrow(
    /No backup/,
  );
});

test("only explicitly selected fields reach the share page and calendar, both revocable", async ({
  page,
  context,
  request,
}) => {
  const items = [
    {
      id: crypto.randomUUID(),
      date: "2025-06-12",
      time: "13:45",
      title: "JT207 · LHR → LIS",
      notes: "private",
    },
    {
      id: crypto.randomUUID(),
      date: "2025-06-13",
      time: "",
      title: "Tour <Old Town> & market",
      reference: "private",
    },
  ];
  const outbound = page.waitForRequest("**/api/share");
  const links = await page.evaluate((data) => sync.share(key, data), items);
  expect((await outbound).postData()).not.toContain("private");
  const guest = await context.newPage();
  await guest.setViewportSize({ width: 360, height: 740 });
  const response = await guest.goto(links.url);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(response.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(guest.locator("li")).toHaveCount(2);
  await expect(guest.locator("li").last()).toContainText(items[1].title);
  await guest.locator("main img").evaluate((img) => img.decode());
  expect(
    await guest.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await guest.screenshot({ path: ".evidence/workers-trip.png" });
  await guest.setViewportSize({ width: 1100, height: 800 });
  await guest.screenshot({ path: ".evidence/workers-trip-wide.png" });
  // Sharing alone creates no backup. Deleting a later backup keeps the
  // current link alive until its owner explicitly revokes it.
  await expect(page.evaluate(() => sync.load(key))).rejects.toThrow(
    /No backup/,
  );
  await page.evaluate(async () => {
    const version = await sync.save(key, { history: [], plans: [] });
    await sync.erase(key, version);
  });
  await expect(page.evaluate(() => sync.load(key))).rejects.toThrow(
    /No backup/,
  );
  expect((await request.get(links.url)).status()).toBe(200);
  // Simulate another device that has never seen the active link.
  items[0].time = "14:00";
  await expect(
    page.evaluate((data) => sync.share(key, data), items),
  ).rejects.toThrow(/link changed/);
  expect(await page.evaluate(() => sync.currentShare(key))).toEqual(links);
  expect(
    await page.evaluate(() => sync.currentShare(sync.newKey())),
  ).toBeNull();
  expect(
    await page.evaluate(({ items, url }) => sync.share(key, items, url), {
      items,
      url: links.url,
    }),
  ).toEqual(links);
  const feed = await request.get(links.calendar);
  expect(feed.headers()["content-type"]).toContain("text/calendar");
  expect(await feed.text()).toContain("DTSTART:20250612T140000");
  expect(await feed.text()).not.toContain("private");
  await page.evaluate((url) => sync.revoke(key, url), links.url);
  expect(await page.evaluate(() => sync.currentShare(key))).toBeNull();
  for (const url of Object.values(links))
    expect((await request.get(url)).status()).toBe(404);
  const fresh = await page.evaluate((data) => sync.share(key, data), items);
  expect(fresh.url).not.toBe(links.url);
  await expect(
    page.evaluate(({ items, url }) => sync.share(key, items, url), {
      items,
      url: links.url,
    }),
  ).rejects.toThrow(/link changed/);
  await expect(
    page.evaluate((url) => sync.revoke(key, url), links.url),
  ).rejects.toThrow(/link changed/);
  expect(await page.evaluate(() => sync.currentShare(key))).toEqual(fresh);
  await page.evaluate((url) => sync.revoke(key, url), fresh.url);
});

test("reject missing credentials, cross-origin writes and invalid public items", async ({
  request,
}) => {
  expect((await request.get("/api/backup")).status()).toBe(401);
  const headers = { Authorization: "Bearer " + "a".repeat(64) };
  expect(
    (
      await request.put("/api/share", {
        headers: { ...headers, Origin: "https://example.org" },
        data: [],
      })
    ).status(),
  ).toBe(403);
  expect(
    (await request.put("/api/share", { headers, data: [] })).status(),
  ).toBe(400);
  expect(
    (
      await request.put("/api/share", { headers, data: ["x".repeat(250000)] })
    ).status(),
  ).toBe(413);
});
