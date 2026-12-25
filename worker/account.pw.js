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
// Set up through the context's own requests. A page loaded before the
// deletion would still be reading the account when it disappears.
async function fresh(page, baseURL, who) {
  await page.request.get("/auth/test/start?user=" + who);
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
  await expect(dialog).toContainText("you choose once how the account keeps");
  await expect(dialog).toContainText("nobody can recover a lost key");
  await dialog.getByRole("link", { name: "Continue with Test" }).click();
  const account = page.getByRole("button", { name: /Alex/ });
  // A new account is asked how to keep its trips before anything else.
  await expect(page.locator("#app")).toContainText(
    "How should Jaunty keep your trips?",
  );
  await click(page, "Use Standard");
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
  // Sam's account is new, so it asks its own question first and then
  // shows an empty log.
  await page.goto("/auth/test/start?user=sam");
  await expect(page.locator("#app")).toContainText(
    "How should Jaunty keep your trips?",
  );
  await click(page, "Use Standard");
  await expect(page.getByRole("button", { name: /Sam/ })).toContainText(
    "Saved",
  );
  await expect(
    page.getByRole("button", { name: "Try the sample" }),
  ).toBeVisible();
  await expect(page.locator("article")).toHaveCount(0);

  // The phone is still signed in and still has both trips.
  await phone.reload();
  await expect(phone.locator("article")).toHaveCount(2);

  // Deleting the account ends it on the phone and empties it.
  await phone.getByRole("button", { name: /Alex/ }).click();
  await click(phone, "Delete account…");
  await click(phone, "Delete account and trips");
  await expect(phone.getByRole("button", { name: "Sign in" })).toBeVisible();
  // Signing in again finds a new account that has chosen nothing and
  // holds no trips.
  await phone.goto("/auth/test/start?user=alex");
  await expect(phone.locator("#app")).toContainText(
    "How should Jaunty keep your trips?",
  );
  await expect(
    phone.getByRole("button", { name: "Use Private" }),
  ).toBeVisible();
  await expect(phone.locator("article")).toHaveCount(0);
  await phone.context().close();
});

test("an account shares chosen items, replaces them with a warning and stops", async ({
  page,
  browser,
  baseURL,
}) => {
  await fresh(page, baseURL, "alex");
  await page.goto("/auth/test/start?user=alex");
  await click(page, "Use Standard");
  await addFlight(page, "LIS", "Lisbon weekend");
  await click(page, "Add a plan");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Casa do Miradouro");
  await dialog.getByLabel("Starts").fill("2025-06-12");
  await dialog.getByLabel("Booking reference").fill("PRIVATE-REF");
  await dialog.getByLabel("Trip name").fill("Lisbon weekend");
  await click(page, "Add to trip");
  await expect(page.locator(".leg")).toHaveCount(2);

  // Nothing is shared yet.
  await page.getByRole("button", { name: /Alex/ }).click();
  await click(page, "Shared links");
  await expect(page.locator("#notice")).toContainText("Nothing is shared");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Share Lisbon weekend" }).click();
  await dialog.getByRole("checkbox", { name: /Casa do Miradouro/ }).uncheck();
  await click(page, "Create link");
  await expect(dialog).toContainText("Lisbon weekend");
  const url = await dialog.getByLabel("Page").inputValue();
  const feed = await dialog.getByLabel("Calendar feed").inputValue();
  expect(url.startsWith(baseURL + "/trip/")).toBe(true);

  // A reader with no account sees the flight and nothing private.
  const reader = await (await browser.newContext({ baseURL })).newPage();
  await reader.goto(url);
  await expect(reader.locator("body")).toContainText("LHR to LIS");
  for (const hidden of ["Casa do Miradouro", "PRIVATE-REF", "Lisbon weekend"])
    await expect(reader.locator("body")).not.toContainText(hidden);
  expect((await reader.request.get(feed)).status()).toBe(200);

  // After a reload the page no longer knows which trip the links show.
  await page.reload();
  await addFlight(page, "OPO", "Porto");
  await page.getByRole("button", { name: "Share Porto" }).click();
  await expect(dialog).toContainText("already shares another trip");
  await click(page, "Replace shared trip");
  expect(await dialog.getByLabel("Page").inputValue()).toBe(url);
  await reader.reload();
  await expect(reader.locator("body")).toContainText("LHR to OPO");
  await expect(reader.locator("body")).not.toContainText("LHR to LIS");

  // The account page reaches the same links and stops them.
  await click(page, "Done");
  await page.getByRole("button", { name: /Alex/ }).click();
  await click(page, "Shared links");
  await expect(dialog).toContainText("Porto");
  await click(page, "Stop sharing");
  await expect(page.locator("#notice")).toContainText("Sharing stopped");
  expect((await reader.request.get(url)).status()).toBe(404);
  expect((await reader.request.get(feed)).status()).toBe(404);
  await reader.context().close();

  // Guest sharing with an access key is a separate thing and untouched.
  await page.getByRole("button", { name: /Alex/ }).click();
  await click(page, "Sign out");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(await stored(page)).toEqual([]);
});

test("a private account is sealed on the server and opens only with its key", async ({
  page,
  browser,
  baseURL,
}) => {
  await fresh(page, baseURL, "sam");
  await page.goto("/auth/test/start?user=sam");
  await click(page, "Use Private");
  const dialog = page.getByRole("dialog");
  const key = await dialog.getByLabel("Recovery key").inputValue();
  await dialog.getByLabel(/Paste the key here/).fill(key);
  await click(page, "Keep my trips private");
  await addFlight(page, "LIS", "Lisbon weekend");
  await expect(page.getByRole("button", { name: /^Share / })).toHaveCount(0);

  // What the server holds for this account is sealed text and no more.
  const { user } = await (await page.request.get("/api/session")).json();
  const headers = { "X-Jaunty-User": user.id, Origin: baseURL };
  const held = await (await page.request.get("/api/log", { headers })).json();
  expect(Object.keys(held).sort()).toEqual(["ciphertext", "mode", "revision"]);
  expect(held.mode).toBe("private");
  // Base64 has no space, quote or brace. A short code such as LHR can
  // occur in it by chance, so look for what cannot.
  expect(held.ciphertext).toMatch(/^[A-Za-z0-9+/]{40,}={0,2}$/);
  for (const readable of ["Lisbon weekend", key])
    expect(JSON.stringify(held)).not.toContain(readable);
  // Without the key the server takes neither readable nor sealed text,
  // and publishes nothing.
  const refuse = async (data, extra = {}) =>
    expect(
      (
        await page.request.put("/api/log", {
          headers: { ...headers, ...extra },
          data: { revision: held.revision, ...data },
        })
      ).status(),
    ).toBe(403);
  await refuse({ mode: "standard", history: [], plans: [] });
  await refuse({ mode: "private", ciphertext: held.ciphertext });
  await refuse(
    { mode: "private", ciphertext: held.ciphertext },
    { "X-Jaunty-Write": "0".repeat(64) },
  );
  expect(
    (
      await page.request.put("/api/account/share", {
        headers,
        data: { current: null, items: [] },
      })
    ).status(),
  ).toBe(403);

  // A phone signed in to the same account is locked until it has the key.
  const phone = await (await browser.newContext({ baseURL })).newPage();
  const quiet = [];
  phone.on(
    "console",
    (msg) => msg.type() === "error" && quiet.push(msg.text()),
  );
  await phone.goto("/auth/test/start?user=sam");
  await expect(phone.locator("#app")).toContainText("Your trips are locked");
  await expect(phone.locator("article")).toHaveCount(0);
  await phone.getByLabel("Recovery key").fill("1".repeat(64));
  await click(phone, "Unlock");
  await expect(phone.locator("#app").getByRole("alert")).toContainText(
    "Could not unlock",
  );
  await phone.getByLabel("Recovery key").fill(key);
  await click(phone, "Unlock");
  await expect(phone.locator("article")).toContainText("Lisbon weekend");
  await addFlight(phone, "OPO", "Porto");

  // The first device is behind and is refused. After a reload it must
  // unlock again, and then sees both trips.
  await click(page, "Add a flight");
  await page.getByLabel("From", { exact: true }).fill("LHR");
  await page.getByLabel("To", { exact: true }).fill("MAD");
  await click(page, "Add as flown");
  await expect(dialog.getByRole("alert")).toContainText(
    "changed on another device",
  );
  errors = errors.filter((e) => !e.includes("status of 409"));
  await page.reload();
  await expect(page.locator("#app")).toContainText("Your trips are locked");
  await page.getByLabel("Recovery key").fill(key);
  await click(page, "Unlock");
  await expect(page.locator("article")).toHaveCount(2);
  expect(await stored(page)).toEqual([]);
  expect(quiet).toEqual([]);
  await phone.context().close();
});
