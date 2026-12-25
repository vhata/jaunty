import { test, expect } from "@playwright/test";

// These tests answer the account routes from inside the browser test, in
// the shape agreed for the Worker. They prove what the page does with each
// answer. The suites in worker/ prove the real routes.
const alex = {
  id: "user-alex",
  name: "Alex Example",
  email: "alex@example.com",
  provider: "google",
};
const providers = [
  { id: "google", name: "Google" },
  { id: "discord", name: "Discord" },
];
// An account that chose Standard and has saved nothing since, and one
// that has not chosen yet.
const empty = () => ({
  mode: "standard",
  revision: 1,
  history: [],
  plans: [],
});
const unset = () => ({ mode: null, revision: 0, history: [], plans: [] });

async function server(page, user = null, log = empty()) {
  const state = { user, log, saves: 0, deleted: false, write: null };
  const answer = (route, status, json = {}) => route.fulfill({ status, json });
  await page.route("**/api/session", (route) =>
    answer(route, 200, { user: state.user, providers }),
  );
  const guarded = (handler) => (route) => {
    const sent = route.request().headers()["x-jaunty-user"];
    if (!state.user) return answer(route, 401);
    if (sent !== state.user.id) return answer(route, 403);
    return handler(route);
  };
  await page.route(
    "**/api/log",
    guarded((route) => {
      if (route.request().method() === "GET")
        return answer(route, 200, state.log);
      const sent = route.request().postDataJSON();
      const write = route.request().headers()["x-jaunty-write"];
      // The mode is fixed by the first save, and a private log is only
      // ever replaced by sealed text from someone holding its key.
      if (state.log.mode && sent.mode !== state.log.mode)
        return answer(route, 403);
      if (sent.mode === "private") {
        if ("history" in sent || "plans" in sent) return answer(route, 400);
        if (typeof sent.ciphertext !== "string") return answer(route, 400);
        if (!/^[a-f0-9]{64}$/.test(write || "")) return answer(route, 403);
        if (state.write && state.write !== write) return answer(route, 403);
      } else if (sent.mode !== "standard" || write) return answer(route, 400);
      if (sent.revision !== state.log.revision)
        return answer(route, 409, { revision: state.log.revision });
      state.write = write || null;
      state.saves++;
      state.log = { ...sent, revision: sent.revision + 1 };
      return answer(route, 200, { revision: state.log.revision });
    }),
  );
  await page.route(
    "**/auth/signout*",
    guarded((route) => {
      state.user = null;
      return route.fulfill({ status: 204 });
    }),
  );
  await page.route(
    "**/api/account",
    guarded((route) => {
      state.user = null;
      state.log = empty();
      state.deleted = true;
      return route.fulfill({ status: 204 });
    }),
  );
  await page.goto("/");
  return state;
}

const click = (page, name) =>
  page.getByRole("button", { name, exact: true }).click();
async function capture(page, info, label) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: ".evidence/" + info.project.name + "-" + label + ".png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
async function addFlight(page, trip = "Lisbon weekend") {
  await click(page, "Add a flight");
  await page.getByLabel("From", { exact: true }).fill("LHR");
  await page.getByLabel("To", { exact: true }).fill("LIS");
  await page.getByLabel("Departure date").fill("2025-06-12");
  await page.getByLabel("Trip name").fill(trip);
  await click(page, "Add as flown");
}
const stored = (page) =>
  page.evaluate(() => Object.keys(localStorage).filter((k) => k !== "debug"));

// A refused request is logged by the browser. Tests that expect one
// take it out of the list that must end empty.
let errors;
const refused = (status) => {
  const logged = errors.filter((e) => e.includes("status of " + status));
  errors = errors.filter((e) => !logged.includes(e));
  return logged.length;
};
test.beforeEach(({ page, baseURL }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("request", (req) => {
    if (!req.url().startsWith(baseURL + "/") && !req.url().startsWith("blob:"))
      errors.push(req.url());
  });
});
test.afterEach(() => expect(errors).toEqual([]));

test("a site without the account service offers no sign-in", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Try the sample" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0);
  await page.getByRole("button", { name: "On this device" }).click();
  await expect(page.getByRole("dialog")).not.toContainText("Sign in");
});

test("a guest is told what signing in stores before choosing a service", async ({
  page,
}, info) => {
  const state = await server(page);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await page.locator(".art").evaluate((img) => img.decode());
  await capture(page, info, "guest-home");
  await addFlight(page);
  await click(page, "Sign in");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "Standard stores them on Jaunty's server where the service can read them",
  );
  await expect(dialog).toContainText(
    "Private encrypts them in your browser with a recovery key that only you hold",
  );
  await expect(dialog).toContainText("nobody can recover a lost key");
  await expect(dialog).toContainText("never asks for your mail");
  await expect(dialog).toContainText("until you choose to add them");
  await expect(dialog.getByRole("link")).toHaveText([
    "Continue with Google",
    "Continue with Discord",
  ]);
  await expect(
    dialog.getByRole("link", { name: "Continue with Discord" }),
  ).toHaveAttribute("href", "/auth/discord/start");
  await capture(page, info, "sign-in");
  await click(page, "Not now");
  // The guest log stays in this browser and nothing was sent.
  expect(state.saves).toBe(0);
  expect(await stored(page)).toContain("jaunty.v1");
  await page.getByRole("button", { name: "On this device" }).click();
  await expect(
    dialog.getByRole("button", { name: /Sign in to open your trips/ }),
  ).toBeVisible();
});

test("an account saves each change to the server and leaves nothing behind on sign-out", async ({
  page,
}, info) => {
  const state = await server(page, alex);
  const account = page.getByRole("button", { name: /Alex/ });
  await expect(account).toContainText("Saved");
  await expect(
    page.getByRole("button", { name: "On this device" }),
  ).toBeHidden();
  await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open a backup" })).toHaveCount(
    0,
  );

  await addFlight(page);
  await expect(page.locator(".leg")).toHaveCount(1);
  expect(state.log.revision).toBe(2);
  expect(state.log.history).toHaveLength(1);
  expect(await stored(page)).toEqual([]);
  await capture(page, info, "account-log");

  // Another device sees the same trip.
  await page.reload();
  await expect(page.locator("article")).toContainText("Lisbon weekend");
  await page.locator(".leg").click();
  await page.getByLabel("Flight number").fill("JT207");
  await click(page, "Save changes");
  await expect(page.locator(".leg")).toContainText("JT207");
  expect(state.log.revision).toBe(3);

  await account.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "Alex Example · alex@example.com with Google.",
  );
  await expect(dialog).toContainText("where the service can read them");
  await capture(page, info, "account");
  const download = page.waitForEvent("download");
  await click(page, "Download my data");
  const file = await download;
  expect(file.suggestedFilename()).toBe("jaunty-account.json");

  await click(page, "Sign out");
  await expect(
    page.getByRole("button", { name: "Try the sample" }),
  ).toBeVisible();
  await expect(page.locator(".leg")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(await stored(page)).toEqual([]);
  // The trip is still in the account.
  expect(state.log.history).toHaveLength(1);
});

test("trips from before sign-in move into the account only when asked", async ({
  page,
}, info) => {
  const state = await server(page);
  await addFlight(page);
  await expect(page.locator(".leg")).toHaveCount(1);

  // Sign in as someone whose account already holds another trip.
  state.user = alex;
  state.log = {
    mode: "standard",
    revision: 4,
    plans: [],
    history: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        status: "flown",
        sources: [],
        original: { from: "SFO", to: "HNL", date: "2024-03-01", trip: "Oahu" },
        flight: { from: "SFO", to: "HNL", date: "2024-03-01", trip: "Oahu" },
      },
    ],
  };
  await page.reload();
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.locator("article")).toContainText("Oahu");
  expect(state.saves).toBe(0);

  await page.getByRole("button", { name: /from before you signed in/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("1 flight record and 0 plans");
  await expect(dialog).toContainText("Lisbon weekend");
  await expect(dialog).toContainText("Nothing there is removed");
  await capture(page, info, "bring");

  // Leaving them changes nothing anywhere.
  await click(page, "Leave them here");
  expect(state.saves).toBe(0);
  expect(await stored(page)).toContain("jaunty.v1");

  await page.getByRole("button", { name: /from before you signed in/ }).click();
  await click(page, "Add to my account");
  await expect(page.locator("article")).toHaveCount(2);
  await expect(page.locator("#notice")).toContainText("Added to your account");
  expect(state.log.revision).toBe(5);
  expect(state.log.history.map((e) => e.flight.trip)).toEqual([
    "Oahu",
    "Lisbon weekend",
  ]);
  expect(await stored(page)).toEqual([]);
  await expect(
    page.getByRole("button", { name: /from before you signed in/ }),
  ).toHaveCount(0);
});

test("a sample is never saved to an account", async ({ page }) => {
  const state = await server(page, alex);
  await click(page, "Try the sample");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /JT207/ }).check();
  await click(page, "Confirm 1 flight");
  await expect(page.locator(".leg")).toHaveCount(1);
  expect(state.saves).toBe(0);
  await click(page, "Exit sample");
  await expect(page.locator(".leg")).toHaveCount(0);
});

test("a change made elsewhere, a different account and a lost session all refuse the save", async ({
  page,
}) => {
  const state = await server(page, alex);
  await addFlight(page);
  expect(state.log.revision).toBe(2);
  const error = page.getByRole("dialog").getByRole("alert");

  // Another device saved since this tab loaded.
  state.log = { ...state.log, revision: 3 };
  await addFlight(page, "Porto");
  await expect(error).toContainText("changed on another device");
  expect(refused(409)).toBe(1);
  expect(state.saves).toBe(1);
  await expect(page.locator(".leg")).toHaveCount(1);

  // Another tab signed in as somebody else. The form is still open.
  state.user = { ...alex, id: "user-sam" };
  await click(page, "Add as flown");
  await expect(error).toContainText("different account");
  expect(refused(403)).toBe(1);

  state.user = null;
  await click(page, "Add as flown");
  await expect(error).toContainText("signed out");
  expect(refused(401)).toBe(1);
  expect(state.saves).toBe(1);
});

test("deleting the account asks first and returns to a guest page", async ({
  page,
}) => {
  const state = await server(page, alex);
  await addFlight(page);
  await page.getByRole("button", { name: /Alex/ }).click();
  await click(page, "Delete account…");
  await expect(page.getByRole("dialog")).toContainText("cannot be undone");
  await click(page, "Keep my account");
  expect(state.deleted).toBe(false);
  await page.getByRole("button", { name: /Alex/ }).click();
  await click(page, "Delete account…");
  await click(page, "Delete account and trips");
  await expect(
    page.getByRole("button", { name: "Try the sample" }),
  ).toBeVisible();
  expect(state.deleted).toBe(true);
});

test("a sign-in that did not finish says so and tidies the address", async ({
  page,
}) => {
  await server(page);
  await page.goto("/?auth=failed");
  await expect(page.locator("#notice")).toContainText("Sign-in did not finish");
  expect(new URL(page.url()).search).toBe("");
});

test("an account whose trips cannot be read shows no guest log in their place", async ({
  page,
}) => {
  const state = await server(page);
  await addFlight(page);
  state.user = alex;
  await page.route("**/api/log", (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await page.reload();
  await expect(page.locator("#app")).toContainText(
    "Could not open the trips in your account",
  );
  await expect(page.locator(".leg")).toHaveCount(0);
  expect(refused(500)).toBe(1);
});

const oahu = {
  id: "11111111-1111-4111-8111-111111111111",
  status: "flown",
  sources: [],
  original: { from: "SFO", to: "HNL", date: "2024-03-01", trip: "Oahu" },
  flight: { from: "SFO", to: "HNL", date: "2024-03-01", trip: "Oahu" },
};

test("inside a sample the account offers nothing that would move or remove real trips", async ({
  page,
}) => {
  const state = await server(page);
  await addFlight(page);
  state.user = alex;
  await page.reload();
  await click(page, "Explore a sample log");
  await expect(
    page.getByRole("button", { name: /from before you signed in/ }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /Alex/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Exit the sample");
  for (const name of [/Add them/, "Download my data", "Delete account…"])
    await expect(dialog.getByRole("button", { name })).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  expect(state.saves).toBe(0);
  expect(await stored(page)).toContain("jaunty.v1");
});

test("guest trips that change while the account saves stay in the browser", async ({
  page,
}) => {
  const state = await server(page);
  await addFlight(page);
  state.user = alex;
  await page.reload();
  // Hold the save, as a slow connection would.
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route("**/api/log", async (route) => {
    if (route.request().method() === "PUT") await held;
    await route.fallback();
  });
  await page.getByRole("button", { name: /from before you signed in/ }).click();
  await click(page, "Add to my account");
  // Another tab adds a flight to the guest log meanwhile.
  const changed = await page.evaluate((extra) => {
    const next = [...JSON.parse(localStorage.getItem("jaunty.v1")), extra];
    localStorage.setItem("jaunty.v1", JSON.stringify(next));
    return next.length;
  }, oahu);
  release();
  await expect(page.locator("#notice")).toContainText("were left here");
  expect(state.log.history).toHaveLength(1);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("jaunty.v1")).length,
    ),
  ).toBe(changed);
  // The offer remains, now for the changed log.
  await expect(
    page.getByRole("button", { name: /from before you signed in/ }),
  ).toBeVisible();
});

test("an account that could not be read offers sign-out and nothing to download", async ({
  page,
}) => {
  const state = await server(page, alex);
  await page.route("**/api/log", (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await page.reload();
  await expect(page.locator("#app")).toContainText("Could not open the trips");
  await page.getByRole("button", { name: /Alex/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("could not be read");
  await expect(
    dialog.getByRole("button", { name: "Download my data" }),
  ).toHaveCount(0);
  await click(page, "Sign out");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(state.user).toBe(null);
  expect(refused(500)).toBe(1);
});

test("signing out in one tab clears the trips shown in another", async ({
  page,
  context,
}) => {
  const state = await server(page, alex);
  await addFlight(page);
  await page.locator(".leg").click();
  await expect(page.getByRole("dialog")).toBeVisible();

  const other = await context.newPage();
  await other.route("**/api/session", (route) =>
    route.fulfill({ json: { user: state.user, providers } }),
  );
  await other.route("**/api/log", (route) =>
    route.fulfill({ json: state.log }),
  );
  await other.route("**/auth/signout", (route) => {
    state.user = null;
    return route.fulfill({ status: 204 });
  });
  await other.goto("/");
  await expect(other.locator(".leg")).toHaveCount(1);
  await other.getByRole("button", { name: /Alex/ }).click();
  await click(other, "Sign out");
  await expect(other.getByRole("button", { name: "Sign in" })).toBeVisible();

  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.locator(".leg")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("a tab brought back after the session ended elsewhere drops its view", async ({
  page,
}) => {
  const state = await server(page, alex);
  await addFlight(page);
  await expect(page.locator(".leg")).toHaveCount(1);
  // Signed out on another device, which cannot tell this tab.
  state.user = null;
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.locator(".leg")).toHaveCount(0);
});

test("a tab brought back while the server is unreachable keeps its view", async ({
  page,
}) => {
  await server(page, alex);
  await addFlight(page);
  await expect(page.locator(".leg")).toHaveCount(1);
  let asked = 0;
  await page.route("**/api/session", (route) => {
    asked++;
    return route.abort();
  });
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect.poll(() => asked).toBe(1);
  await page.waitForTimeout(200);
  await expect(page.locator(".leg")).toHaveCount(1);
  errors = errors.filter((e) => !e.includes("ERR_FAILED"));
});

for (const [status, message] of [
  [429, "too many requests"],
  [503, "could not check whether you are signed in"],
])
  test(`a session check answered ${status} shows neither a guest page nor anyone's trips`, async ({
    page,
  }) => {
    const state = await server(page);
    await addFlight(page);
    await expect(page.locator(".leg")).toHaveCount(1);
    state.user = alex;
    await page.route("**/api/session", (route) =>
      route.fulfill({ status, json: {} }),
    );
    await page.reload();
    await expect(page.locator("#app")).toContainText(message);
    await expect(page.locator(".leg")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0);
    expect(refused(status)).toBe(1);
  });

test("the header says Saved only when the account's trips are stored", async ({
  page,
}) => {
  const state = await server(page, alex);
  const account = page.getByRole("button", { name: /Alex/ });
  await addFlight(page);
  await expect(account).toContainText("Saved");
  state.log = { ...state.log, revision: 9 };
  await addFlight(page, "Porto");
  await expect(page.getByRole("dialog").getByRole("alert")).not.toBeEmpty();
  await expect(account).toContainText("Not saved");
  expect(refused(409)).toBe(1);
  // Giving up the change leaves the page matching the server again.
  await page.keyboard.press("Escape");
  await expect(account).toContainText("Saved");
  await expect(account).not.toContainText("Not saved");

  await page.route("**/api/log", (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await page.reload();
  await expect(page.locator("#app")).toContainText("Could not open the trips");
  await expect(account).toBeVisible();
  await expect(account).not.toContainText("Saved");
  expect(refused(500)).toBe(1);
});

// The private option. The browser seals the log, so these tests read
// what the stand-in server was sent and check none of it is readable.
const heading = "How should Jaunty keep your trips?";
const sealed = /^[A-Za-z0-9+/]{40,}={0,2}$/;
const keyField = (page) => page.getByRole("dialog").getByLabel("Recovery key");
async function goPrivate(page) {
  await click(page, "Use Private");
  const key = await keyField(page).inputValue();
  await page.getByLabel(/Paste the key here/).fill(key);
  await click(page, "Keep my trips private");
  await expect(
    page.getByRole("button", { name: "Try the sample" }),
  ).toBeVisible();
  return key;
}

test("a new account chooses how its trips are kept before anything else", async ({
  page,
}, info) => {
  const state = await server(page, alex, unset());
  await expect(page.locator("#app")).toContainText(heading);
  // No trips screen and no preselected answer.
  await expect(page.getByRole("button", { name: "Add a flight" })).toHaveCount(
    0,
  );
  await expect(page.locator(".gate button.primary")).toHaveCount(0);
  await expect(page.locator("#app")).toContainText("Jaunty's service can read");
  await expect(page.locator("#app")).toContainText(
    "Lose the key and the trips are gone",
  );
  await capture(page, info, "choice");
  expect(state.saves).toBe(0);

  // Undecided, the account can still be left or deleted.
  await page.getByRole("button", { name: /Alex/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("not yet chosen");
  await expect(
    dialog.getByRole("button", { name: "Download my data" }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Delete account…" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await click(page, "Use Standard");
  await expect(
    page.getByRole("button", { name: "Try the sample" }),
  ).toBeVisible();
  expect(state.log).toEqual({
    mode: "standard",
    revision: 1,
    history: [],
    plans: [],
  });
  // The answer is saved at once, so a reload does not ask again.
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Try the sample" }),
  ).toBeVisible();
  await expect(page.locator("#app")).not.toContainText(heading);
  await addFlight(page);
  expect(state.log.history).toHaveLength(1);
});

test("a private account saves only sealed text and locks again on reload", async ({
  page,
}, info) => {
  const state = await server(page, alex, unset());
  await click(page, "Use Private");
  const dialog = page.getByRole("dialog");
  const key = await keyField(page).inputValue();
  expect(key).toMatch(/^[a-f0-9]{64}$/);
  await capture(page, info, "recovery-key");

  // Nothing is saved until the key has been pasted back.
  await page.getByLabel(/Paste the key here/).fill(key.slice(1));
  await click(page, "Keep my trips private");
  await expect(dialog.getByRole("alert")).toContainText("does not match");
  expect(state.saves).toBe(0);
  await page.getByLabel(/Paste the key here/).fill(" " + key.toUpperCase());
  await click(page, "Keep my trips private");
  await expect(
    page.getByRole("button", { name: "Try the sample" }),
  ).toBeVisible();
  expect(state.log.mode).toBe("private");
  expect(state.log.revision).toBe(1);

  await addFlight(page);
  await expect(page.locator(".leg")).toHaveCount(1);
  expect(state.log.revision).toBe(2);
  expect(Object.keys(state.log).sort()).toEqual([
    "ciphertext",
    "mode",
    "revision",
  ]);
  // Sealed text is base64, which has no space, quote or brace. A short
  // code such as LHR can occur in it by chance, so look for what cannot.
  expect(state.log.ciphertext).toMatch(sealed);
  const sent = JSON.stringify(state.log) + state.write;
  for (const readable of ["Lisbon weekend", key])
    expect(sent).not.toContain(readable);
  // The key is held in memory only.
  expect(await stored(page)).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  // A private account shares nothing.
  await expect(page.getByRole("button", { name: /^Share / })).toHaveCount(0);

  await page.getByRole("button", { name: /Alex/ }).click();
  await expect(dialog).toContainText("Private account");
  await expect(dialog).toContainText("cannot read them");
  await expect(dialog).toContainText(
    "A password manager that saved the key still has it",
  );
  await expect(dialog).toContainText("Download my data is readable");
  await expect(
    dialog.getByRole("button", { name: "Shared links" }),
  ).toHaveCount(0);
  await capture(page, info, "private-account");
  await click(page, "Show recovery key");
  expect(await keyField(page).inputValue()).toBe(key);
  await click(page, "Done");

  // A reload, or a new device, starts locked. Never an empty log.
  await page.reload();
  await expect(page.locator("#app")).toContainText("Your trips are locked");
  await expect(page.getByRole("button", { name: /Alex/ })).toContainText(
    "Locked",
  );
  await expect(page.getByRole("button", { name: "Add a flight" })).toHaveCount(
    0,
  );
  await expect(page.locator(".leg")).toHaveCount(0);
  await capture(page, info, "locked");
  const field = page.getByLabel("Recovery key");
  await expect(field).toHaveAttribute("type", "password");
  await field.fill("0".repeat(64));
  await click(page, "Unlock");
  await expect(page.locator("#app").getByRole("alert")).toContainText(
    "Could not unlock",
  );
  await expect(page.locator(".leg")).toHaveCount(0);
  await field.fill("not a key");
  await click(page, "Unlock");
  await expect(page.locator("#app").getByRole("alert")).toContainText(
    "64-character",
  );
  await field.fill(key);
  await click(page, "Unlock");
  await expect(page.locator("article")).toContainText("Lisbon weekend");
  await expect(page.getByRole("button", { name: /Alex/ })).toContainText(
    "Saved",
  );
  expect(state.saves).toBe(2);

  // A later change is sealed with the same write token.
  const token = state.write;
  await page.locator(".leg").click();
  await page.getByLabel("Flight number").fill("JT207");
  await click(page, "Save changes");
  await expect(page.locator(".leg")).toContainText("JT207");
  expect(state.log.revision).toBe(3);
  expect(state.write).toBe(token);
  expect(state.log.ciphertext).toMatch(sealed);
});

test("a locked account offers deletion for a lost key and nothing to download", async ({
  page,
}) => {
  const state = await server(page, alex, unset());
  await goPrivate(page);
  await addFlight(page);
  await expect(page.locator(".leg")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("#app")).toContainText("Your trips are locked");
  await page.getByRole("button", { name: /Alex/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Your trips are locked");
  for (const name of ["Download my data", "Show recovery key", /Add them/])
    await expect(dialog.getByRole("button", { name })).toHaveCount(0);
  await click(page, "Delete account…");
  await click(page, "Delete account and trips");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(state.deleted).toBe(true);
});

test("guest trips added to a private account are sealed too, and a refused save says why", async ({
  page,
}) => {
  const state = await server(page);
  await addFlight(page);
  state.user = alex;
  state.log = unset();
  await page.reload();
  await goPrivate(page);
  await page.getByRole("button", { name: /from before you signed in/ }).click();
  await click(page, "Add to my account");
  await expect(page.locator("article")).toContainText("Lisbon weekend");
  expect(state.log.mode).toBe("private");
  expect(state.log.ciphertext).toMatch(sealed);
  expect(Object.keys(state.log).sort()).toEqual([
    "ciphertext",
    "mode",
    "revision",
  ]);
  expect(await stored(page)).toEqual([]);

  // The server holds a different write token, as after a mix-up of keys.
  state.write = "f".repeat(64);
  await addFlight(page, "Porto");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "recovery key may not match",
  );
  expect(refused(403)).toBe(1);
  await expect(page.locator("article")).toHaveCount(1);
});

test("a log with no stated mode is refused and never answered with readable trips", async ({
  page,
}) => {
  // An older server knows nothing of the choice.
  const state = await server(page, alex, {
    revision: 0,
    history: [],
    plans: [],
  });
  await expect(page.locator("#app")).toContainText("Could not open the trips");
  await expect(page.getByRole("button", { name: "Add a flight" })).toHaveCount(
    0,
  );
  await expect(page.locator("#app")).not.toContainText(heading);
  // The account page does not claim that nothing has been chosen.
  await page.getByRole("button", { name: /Alex/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("could not be read");
  await expect(dialog).not.toContainText("not yet chosen");
  await expect(dialog).not.toContainText("Standard account");
  expect(state.saves).toBe(0);
});
