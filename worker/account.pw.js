import { test, expect } from "@playwright/test";

// The page's sign-in, saving and account controls against the local
// Worker, with the fictional travelers its test entry point allows.
const click = (page, name) =>
  page.getByRole("button", { name, exact: true }).click();
async function addFlight(page, to, trip) {
  await click(page, "Add a flight");
  await page.getByLabel("From", { exact: true }).fill("LHR");
  await page.getByLabel("To", { exact: true }).fill(to);
  await page.getByLabel("Departure date").fill("2025-06-12");
  await page.getByLabel("Trip name").fill(trip);
  await click(page, "Add as flown");
  await expect(page.locator("article", { hasText: trip })).toBeVisible();
}
// Each run starts from an account that does not exist yet.
async function fresh(page, baseURL, who) {
  await page.goto("/auth/test/start?user=" + who);
  const { user } = await (await page.request.get("/api/session")).json();
  const gone = await page.request.delete("/api/account", {
    headers: { "X-Jaunty-User": user.id, Origin: baseURL },
    data: {},
  });
  expect(gone.status()).toBe(204);
  await page.goto("/");
}
const stored = (page) => page.evaluate(() => Object.keys(localStorage));

let errors;
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
});
test.afterEach(() => expect(errors).toEqual([]));

test("sign in, find the same trips on a second device, and leave none on a shared one", async ({
  page,
  browser,
  baseURL,
}) => {
  await fresh(page, baseURL, "alex");
  await fresh(page, baseURL, "sam");

  // A guest's trip stays in the browser through sign-in.
  await addFlight(page, "LIS", "Lisbon weekend");
  await click(page, "Sign in");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("where the service can read them");
  await dialog.getByRole("link", { name: "Continue with Test" }).click();
  const account = page.getByRole("button", { name: /Alex/ });
  await expect(account).toContainText("Saved");
  await expect(page.locator("article")).toHaveCount(0);
  expect(await stored(page)).toContain("jaunty.v1");

  // Adding it is a choice, and the browser's copy goes afterwards.
  await page.getByRole("button", { name: /from before you signed in/ }).click();
  await expect(dialog).toContainText("Lisbon weekend");
  await click(page, "Add to my account");
  await expect(page.locator("article")).toContainText("Lisbon weekend");
  expect(await stored(page)).not.toContain("jaunty.v1");

  // A phone signed in to the same account sees it and adds another.
  const phone = await (await browser.newContext({ baseURL })).newPage();
  await phone.goto("/auth/test/start?user=alex");
  await expect(phone.locator("article")).toContainText("Lisbon weekend");
  await addFlight(phone, "OPO", "Porto");

  // The laptop is behind. Its save is refused and nothing is lost.
  await click(page, "Add a flight");
  await page.getByLabel("From", { exact: true }).fill("LHR");
  await page.getByLabel("To", { exact: true }).fill("MAD");
  await click(page, "Add as flown");
  await expect(dialog.getByRole("alert")).toContainText(
    "changed on another device",
  );
  errors = errors.filter((e) => !e.includes("status of 409"));
  await page.reload();
  await expect(page.locator("article")).toHaveCount(2);

  // Sign out on the laptop. The next person sees none of it.
  await account.click();
  await click(page, "Sign out");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.locator("article")).toHaveCount(0);
  expect(await stored(page)).toEqual([]);
  await page.goto("/auth/test/start?user=sam");
  await expect(page.getByRole("button", { name: /Sam/ })).toBeVisible();
  await expect(page.locator("article")).toHaveCount(0);

  // The phone is still signed in and still has both trips.
  await phone.reload();
  await expect(phone.locator("article")).toHaveCount(2);

  // Deleting the account ends it on the phone and empties it.
  await phone.getByRole("button", { name: /Alex/ }).click();
  await click(phone, "Delete account…");
  await click(phone, "Delete account and trips");
  await expect(phone.getByRole("button", { name: "Sign in" })).toBeVisible();
  await phone.goto("/auth/test/start?user=alex");
  await expect(phone.getByRole("button", { name: /Alex/ })).toBeVisible();
  await expect(phone.locator("article")).toHaveCount(0);
  await phone.context().close();
});
