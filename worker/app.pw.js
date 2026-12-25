import { test, expect } from "@playwright/test";

// The page's own backup and share controls against the local Worker.
const click = (page, name) =>
  page.getByRole("button", { name, exact: true }).click();
async function lisbon(page) {
  await page.goto("/");
  await click(page, "Add a flight");
  await page.getByLabel("From", { exact: true }).fill("LHR");
  await page.getByLabel("To", { exact: true }).fill("LIS");
  await page.getByLabel("Departure date").fill("2025-06-12");
  await page.getByLabel("Flight number").fill("JT207");
  await page.getByLabel("Trip name").fill("Lisbon weekend");
  await click(page, "Add as flown");
  await addPlan(page, "Casa do Miradouro");
}
async function addPlan(page, title) {
  await click(page, "Add a plan");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill(title);
  await dialog.getByLabel("Place or address").fill("Alfama, Lisbon");
  await dialog.getByLabel("Starts").fill("2025-06-12");
  await dialog.getByLabel("Ends").fill("2025-06-15");
  await dialog.getByLabel("Booking reference").fill("PRIVATE-REF");
  await dialog.getByLabel("Trip name").fill("Lisbon weekend");
  await click(page, "Add to trip");
}
const openBackup = async (page) => {
  await page.getByRole("button", { name: "On this device" }).click();
  await click(page, "Back up or move to another device");
};

test("back up, open on a second device, and settle a conflict", async ({
  page,
  browser,
}) => {
  await lisbon(page);
  await openBackup(page);
  await click(page, "Create a backup");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("only way to open the copy");
  const key = await dialog.getByLabel("Access key").inputValue();
  expect(key).toMatch(/^[a-f0-9]{64}$/);
  await page.screenshot({ path: ".evidence/workers-key.png" });
  await click(page, "I have saved it");

  const context = await browser.newContext();
  const second = await context.newPage();
  await second.goto("/");
  await click(second, "Open a backup");
  await click(second, "I have an access key");
  await second.getByLabel("Access key").fill("not a key");
  await click(second, "Load backup");
  await expect(second.getByRole("alert")).toContainText("64-character");
  await second.getByLabel("Access key").fill(key);
  await click(second, "Load backup");
  const trip = second.locator("article");
  await expect(trip.locator("h3")).toContainText("Lisbon weekend");
  await expect(trip.locator("h3")).toContainText("1 flight · 1 plan");
  await expect(second.locator(".route")).toHaveCount(1);

  // The second device moves ahead. The first must not overwrite it.
  await addPlan(second, "Fado night");
  await openBackup(second);
  await click(second, "Back up now");
  await expect(second.locator("#notice")).toContainText("Backed up");
  await openBackup(page);
  await click(page, "Back up now");
  await expect(dialog.getByRole("alert")).toContainText("backup changed");
  await click(page, "Load latest copy");
  await expect(dialog).toContainText("Replace what is on this device?");
  await page.screenshot({ path: ".evidence/workers-replace.png" });
  await click(page, "Replace with the backup");
  await expect(page.locator("article h3")).toContainText("2 plans");
  await openBackup(page);
  await click(page, "Back up now");
  await expect(page.locator("#notice")).toContainText("Backed up");

  await openBackup(page);
  await click(page, "Delete backup…");
  await click(page, "Delete backup");
  await expect(page.locator("#notice")).toContainText("Backup deleted");
  await openBackup(second);
  await click(second, "Load latest copy");
  // The copy is gone. The second device keeps its log and its key, is
  // told what happened and may start again. Nothing uploads by itself.
  const again = second.getByRole("dialog");
  await expect(again.locator(".caution")).toContainText(
    "deleted on another device",
  );
  await expect(again).toContainText("a new backup will use it");
  await second.screenshot({ path: ".evidence/workers-recovery.png" });
  await expect(again.getByRole("button", { name: "Back up now" })).toHaveCount(
    0,
  );
  await expect(second.locator("article h3")).toContainText("2 plans");
  await page.getByRole("button", { name: "On this device" }).click();
  await click(page, "Back up or move to another device");
  await click(page, "I have an access key");
  await dialog.getByLabel("Access key").fill(key);
  await click(page, "Load backup");
  await expect(dialog.getByRole("alert")).toContainText("No backup found");
  await click(second, "Create a backup");
  await expect(again.getByLabel("Access key")).toHaveValue(key);
  await click(second, "I have saved it");
  await click(page, "Load backup");
  await expect(dialog).toContainText("Replace what is on this device?");
  await context.close();
});

test("share chosen items of one trip, then stop", async ({ page, request }) => {
  await lisbon(page);
  await page.getByRole("button", { name: "Share Lisbon weekend" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox")).toHaveCount(3);
  await dialog.getByRole("checkbox", { name: /Check out/ }).uncheck();
  await page.screenshot({ path: ".evidence/workers-share.png" });
  await click(page, "Create link");
  const url = await dialog.getByLabel("Page").inputValue();
  const feed = await dialog.getByLabel("Calendar feed").inputValue();
  expect(feed).toBe(url + ".ics");
  const shared = await (await request.get(url)).text();
  expect(shared).toContain("Flight LHR to LIS · JT207");
  expect(shared).toContain("Check in: Casa do Miradouro");
  for (const secret of ["Check out", "Lisbon weekend", "Alfama", "PRIVATE"])
    expect(shared).not.toContain(secret);
  const calendar = await request.get(feed);
  expect(calendar.headers()["content-type"]).toContain("text/calendar");
  expect(await calendar.text()).toContain("SUMMARY:Flight LHR to LIS");
  await click(page, "Done");

  // Sharing needs no backup, and the links survive a reload.
  await page.reload();
  await page.getByRole("button", { name: "Share Lisbon weekend" }).click();
  await click(page, "Show current links");
  await expect(dialog.getByLabel("Page")).toHaveValue(url);
  await click(page, "Stop sharing");
  await expect(page.locator("#notice")).toContainText("Sharing stopped");
  expect((await request.get(url)).status()).toBe(404);
  expect((await request.get(feed)).status()).toBe(404);
});

test("a tab that fell behind cannot overwrite the backup", async ({
  page,
  context,
  browser,
}) => {
  await lisbon(page);
  await openBackup(page);
  await click(page, "Create a backup");
  const key = await page
    .getByRole("dialog")
    .getByLabel("Access key")
    .inputValue();
  await click(page, "I have saved it");
  // A second tab in the same profile loads the log, then the first moves on.
  const stale = await context.newPage();
  await stale.goto("/");
  await expect(stale.locator("article h3")).toContainText("1 plan");
  await openBackup(stale);
  await addPlan(page, "Fado night");
  await openBackup(page);
  await click(page, "Back up now");
  await expect(page.locator("#notice")).toContainText("Backed up");
  await click(stale, "Back up now");
  await expect(stale.getByRole("alert")).toContainText("another tab");
  await click(stale, "Delete backup…");
  await click(stale, "Delete backup");
  await expect(stale.getByRole("alert")).toContainText("another tab");

  const other = await browser.newContext();
  const fresh = await other.newPage();
  await fresh.goto("/");
  await click(fresh, "Open a backup");
  await click(fresh, "I have an access key");
  await fresh.getByLabel("Access key").fill(key);
  await click(fresh, "Load backup");
  await expect(fresh.locator("article h3")).toContainText("2 plans");
  await other.close();
});

test("a device that opened the backup sees and guards links shared elsewhere", async ({
  page,
  browser,
  request,
}) => {
  await lisbon(page);
  await openBackup(page);
  await click(page, "Create a backup");
  const key = await page
    .getByRole("dialog")
    .getByLabel("Access key")
    .inputValue();
  await click(page, "I have saved it");
  await page.getByRole("button", { name: "Share Lisbon weekend" }).click();
  await click(page, "Create link");
  const url = await page.getByLabel("Page").inputValue();
  await click(page, "Done");

  const context = await browser.newContext();
  const second = await context.newPage();
  await second.goto("/");
  await click(second, "Open a backup");
  await click(second, "I have an access key");
  await second.getByLabel("Access key").fill(key);
  await click(second, "Load backup");
  await second.getByRole("button", { name: "Share Lisbon weekend" }).click();
  const dialog = second.getByRole("dialog");
  // No local record of the share, so it cannot be assumed to be this trip.
  await expect(dialog.locator(".caution")).toContainText("another trip");
  await expect(dialog.getByRole("button", { name: "Create link" })).toHaveCount(
    0,
  );
  await click(second, "Show current links");
  await expect(dialog.getByLabel("Page")).toHaveValue(url);
  await click(second, "Done");

  // Stop sharing from a device whose log has been cleared.
  await second.getByRole("button", { name: "On this device" }).click();
  await click(second, "Clear local history…");
  await click(second, "Clear everything");
  await second.getByRole("button", { name: "On this device" }).click();
  await click(second, "Shared links");
  await expect(dialog.getByLabel("Page")).toHaveValue(url);
  await click(second, "Stop sharing");
  await expect(second.locator("#notice")).toContainText("Sharing stopped");
  expect((await request.get(url)).status()).toBe(404);

  // The first device still remembers the link. It learns the truth on open.
  await page.getByRole("button", { name: "Share Lisbon weekend" }).click();
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Create link" }),
  ).toBeVisible();
  await context.close();
});

test("an unanswered share lookup stops a key switch and a delete", async ({
  page,
  browser,
}) => {
  // Another device holds a backup under its own key.
  const context = await browser.newContext();
  const other = await context.newPage();
  await lisbon(other);
  await openBackup(other);
  await click(other, "Create a backup");
  const otherKey = await other
    .getByRole("dialog")
    .getByLabel("Access key")
    .inputValue();
  await context.close();

  // This device shares a trip and has no backup.
  await lisbon(page);
  await page.getByRole("button", { name: "Share Lisbon weekend" }).click();
  await click(page, "Create link");
  await click(page, "Done");
  const held = await page.evaluate(() =>
    localStorage.getItem("jaunty.sync.v1"),
  );
  const refuse = (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          status: 429,
          contentType: "application/json",
          body: '{"status":429}',
        })
      : route.continue();
  await page.route("**/api/share", refuse);
  await openBackup(page);
  await click(page, "I have an access key");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Access key").fill(otherKey);
  await click(page, "Load backup");
  await expect(dialog.getByRole("alert")).toContainText("Too many requests");
  expect(
    await page.evaluate(() => localStorage.getItem("jaunty.sync.v1")),
  ).toBe(held);
  await page.unroute("**/api/share", refuse);
  await page.keyboard.press("Escape");

  // With a backup in place, a delete also waits for the lookup.
  await openBackup(page);
  await click(page, "Create a backup");
  await click(page, "I have saved it");
  const backed = await page.evaluate(() =>
    localStorage.getItem("jaunty.sync.v1"),
  );
  await page.route("**/api/share", refuse);
  await openBackup(page);
  await click(page, "Delete backup…");
  await click(page, "Delete backup");
  await expect(dialog.getByRole("alert")).toContainText("Too many requests");
  expect(
    await page.evaluate(() => localStorage.getItem("jaunty.sync.v1")),
  ).toBe(backed);
  await page.unroute("**/api/share", refuse);
  await page.keyboard.press("Escape");
  await openBackup(page);
  await click(page, "Back up now");
  await expect(page.locator("#notice")).toContainText("Backed up");
});

test("a link made in another tab while a delete is in flight stays manageable", async ({
  page,
  context,
  request,
}) => {
  await lisbon(page);
  await openBackup(page);
  await click(page, "Create a backup");
  await click(page, "I have saved it");
  const second = await context.newPage();
  await second.goto("/");
  // Hold the answer to the delete after the server has acted on it.
  const reached = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route("**/api/backup", async (route) => {
    if (route.request().method() !== "DELETE") return route.continue();
    const response = await route.fetch();
    reached.resolve();
    await release.promise;
    await route.fulfill({ response });
  });
  await openBackup(page);
  await click(page, "Delete backup…");
  await click(page, "Delete backup");
  await reached.promise;
  await second.getByRole("button", { name: "Share Lisbon weekend" }).click();
  await click(second, "Create link");
  const url = await second.getByRole("dialog").getByLabel("Page").inputValue();
  await click(second, "Done");
  release.resolve();
  await expect(page.locator("#notice")).toContainText("Backup deleted");
  expect((await request.get(url)).status()).toBe(200);
  // Either tab can still find and stop the link.
  await page.reload();
  await page.getByRole("button", { name: "On this device" }).click();
  await click(page, "Shared links");
  await expect(page.getByRole("dialog").getByLabel("Page")).toHaveValue(url);
  await click(page, "Stop sharing");
  await expect(page.locator("#notice")).toContainText("Sharing stopped");
  expect((await request.get(url)).status()).toBe(404);
});
