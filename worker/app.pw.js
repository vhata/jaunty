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
  await expect(second.getByRole("alert")).toContainText("No backup found");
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
