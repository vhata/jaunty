import { test, expect } from "@playwright/test";

const files = ["original", "copy", "replacement"].map(
  (name) => "examples/" + name + ".csv",
);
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
async function upload(page, paths) {
  await click(page, "Import trips");
  await page.getByLabel("Files").setInputFiles(paths);
  await click(page, "Import for review");
}
let errors;
test.beforeEach(async ({ page, baseURL }) => {
  errors = [];
  page.on("pageerror", (error) => {
    console.log(error);
    errors.push(error.message);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      console.log(msg.text());
      errors.push(msg.text());
    }
  });
  page.on("request", (req) => {
    if (!req.url().startsWith(baseURL + "/") && !req.url().startsWith("blob:"))
      errors.push(req.url());
  });
  await page.goto("/");
});
test.afterEach(() => expect(errors).toEqual([]));

test("rebooking, reload, replay and changing a decision", async ({
  page,
}, info) => {
  await expect(
    page.getByRole("button", { name: "Try the sample" }),
  ).toBeVisible();
  await page.locator(".art").evaluate((img) => img.decode());
  await capture(page, info, "home");
  await upload(page, files);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox")).toHaveCount(2);
  for (const file of files)
    await expect(dialog).toContainText(file.split("/").pop());
  await expect(page.locator(".route")).toHaveCount(0);
  await dialog.getByRole("checkbox", { name: /JT207/ }).check();
  await dialog.getByLabel("Trip name").fill("Lisbon weekend");
  await capture(page, info, "review");
  await click(page, "Confirm 1 flight");
  await page.reload();
  await upload(page, [...files].reverse());
  await expect(dialog).toBeHidden();
  await expect(page.locator("#notice")).toContainText("Already imported");
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.locator("article")).toContainText("Lisbon weekend");
  await expect(page.locator(".leg")).toHaveCount(1);
  await expect(page.locator(".leg")).toContainText("JT207");
  await expect(page.locator(".route")).toHaveCount(1);
  await capture(page, info, "log");
  await click(page, "Recap");
  await expect(page.locator(".poster")).toContainText("Gate 2");
  await expect(page.locator(".poster")).toContainText("1 flight");
  await capture(page, info, "recap");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("header")).toBeHidden();
  await expect(page.locator(".poster")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await click(page, "Records");
  await click(page, "View decision");
  await dialog.getByRole("checkbox", { name: /JT207/ }).uncheck();
  await click(page, "Exclude all");
  await expect(page.locator(".route")).toHaveCount(0);
  await upload(page, files);
  await expect(page.locator(".leg")).toHaveCount(0);
});

test("sample replay is isolated from local history", async ({ page }) => {
  await click(page, "Try the sample");
  await page.getByRole("checkbox", { name: /JT207/ }).check();
  await click(page, "Confirm 1 flight");
  await click(page, "Reimport sample");
  await expect(page.locator(".route")).toHaveCount(1);
  await click(page, "Exit sample");
  await expect(page.getByText("Try the sample")).toBeVisible();
});

test("one manual route, edit, export and invalid batch", async ({
  page,
}, info) => {
  await click(page, "Add a flight");
  await page.getByLabel("From", { exact: true }).fill("sfo");
  await page.getByLabel("To", { exact: true }).fill("lhr");
  await capture(page, info, "form");
  await click(page, "Add as flown");
  await page.locator(".leg").click();
  await page.getByLabel("Trip name").fill("London");
  await click(page, "Save changes");
  const download = page.waitForEvent("download");
  await click(page, "Export CSV");
  const file = await download;
  expect(file.suggestedFilename()).toBe("jaunty-flights.csv");
  await upload(page, [
    {
      name: "valid.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("from,to\nLHR,LIS"),
    },
    {
      name: "bad.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("from,to\nx,y"),
    },
  ]);
  await expect(page.getByRole("alert")).toContainText("bad.csv");
  await page.keyboard.press("Escape");
  await click(page, "Records");
  await expect(page.locator("article")).toHaveCount(1);
});

test("source labels stay private and decisions survive corrections", async ({
  page,
}) => {
  const paths = ["Work", "Holiday"].map((name) => ({
    name: name + ".csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "from,to,number,date,time,trip\nBER,PKX,JT101,2024-08-14,12:45," + name,
    ),
  }));
  await upload(page, paths);
  await expect(page.getByRole("dialog")).toContainText("Different trip names");
  await page.getByRole("checkbox").check();
  await click(page, "Confirm 1 flight");
  await page.locator(".leg").click();
  await page.getByLabel("Trip name").fill("Private name");
  await page.getByLabel("Departure date").fill("2024-08-15");
  await click(page, "Save changes");
  await upload(page, paths);
  await expect(page.locator("article")).toContainText("Private name");
  await expect(page.locator("article h3")).toContainText("15 Aug 2024");
  await expect(page.locator("article h4")).toHaveText("Thu 15 Aug");
  await click(page, "Recap");
  await expect(page.locator(".poster")).not.toContainText(
    /Work|Holiday|Private name|csv|JT101/,
  );
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("body")).not.toContainText("Private name", {
    useInnerText: true,
  });
});

test("cancelled and unresolved bookings do not enter the map", async ({
  page,
}) => {
  await upload(page, [
    {
      name: "bookings.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("from,to,status\nLHR,LIS,cancelled\nLHR,LIS,"),
    },
  ]);
  await expect(page.getByRole("checkbox", { name: /Canceled/ })).toBeDisabled();
  await click(page, "Decide later");
  await expect(page.locator(".route")).toHaveCount(0);
  await click(page, "Recap");
  await expect(page.locator(".poster")).toContainText("Gate 0");
  await click(page, "Overview");
  await page.locator(".banner").click();
  await click(page, "Exclude all");
  await expect(page.locator(".banner")).toHaveCount(0);
});

test("footprint follows rebooking, reimport and exclusion", async ({
  page,
}, info) => {
  await upload(page, files);
  await click(page, "Decide later");
  await click(page, "Footprint");
  await expect(page.getByText(/Confirm a flight to see/)).toBeVisible();
  await click(page, "Review records");
  await click(page, "Review");
  await page.getByRole("checkbox", { name: /JT207/ }).check();
  await click(page, "Confirm 1 flight");
  await page.reload();
  await upload(page, [...files].reverse());
  await click(page, "Footprint");
  await expect(page.locator(".atlas .route")).toHaveCount(1);
  await expect(page.locator(".atlas dd")).toHaveText(["2", "2", "1"]);
  await expect(page.locator(".atlas h2")).toHaveText(/1,56[45] km/);
  await expect(page.locator(".carbon h2")).toHaveText("125 kg CO₂");
  await page.locator(".by-flight summary").click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("JT207");
  await expect(page.locator("tbody tr")).toContainText("125 kg");
  await page.getByText("How we estimate emissions").click();
  await expect(page.locator(".bands a")).toHaveAttribute(
    "href",
    /epa.gov.*pdf#page=5/,
  );
  await page.locator(".regions summary").click();
  await expect(page.locator(".regions")).toContainText("Portugal");
  await capture(page, info, "footprint");
  await click(page, "Records");
  await click(page, "View decision");
  await page.getByRole("checkbox", { name: /JT207/ }).uncheck();
  await click(page, "Exclude all");
  await click(page, "Footprint");
  await expect(page.locator(".carbon")).toHaveCount(0);
});

async function addRoute(page, from, to, date, trip) {
  await click(page, "Add a flight");
  await page.getByLabel("From", { exact: true }).fill(from);
  await page.getByLabel("To", { exact: true }).fill(to);
  await page.getByLabel("Departure date").fill(date);
  await page.getByLabel("Trip name").fill(trip);
  await click(page, "Add as flown");
}

test("filter a connection across years, keep units consistent and labels private", async ({
  page,
}, info) => {
  const name = 'Pacific <islands> & "beaches"';
  await addRoute(page, "SFO", "HNL", "2024-12-31", name);
  await addRoute(page, "HNL", "NRT", "2025-01-01", name);
  await addRoute(page, "LIS", "LHR", "", "");
  await click(page, "Footprint");
  await expect(page.locator(".atlas dd")).toHaveText(["5", "4", "4"]);
  const trip = page.getByRole("combobox", { name: "Trip", exact: true });
  await trip.focus();
  await trip.selectOption({ label: name });
  await expect(trip).toBeFocused();
  await expect(page.locator(".atlas dd")).toHaveText(["3", "2", "3"]);
  await expect(page.locator(".atlas h2")).toHaveText(/9,99[0-2] km/);
  await expect(page.locator(".highlights")).toContainText("HNL");
  await capture(page, info, "connection");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".filters")).toBeHidden();
  await expect(page.locator(".atlas")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  const year = page.getByRole("combobox", { name: "Year", exact: true });
  await year.selectOption("2024");
  await expect(page.locator(".atlas dd")).toHaveText(["2", "1", "2"]);
  await expect(page.locator(".atlas h2")).toHaveText(/3,85[45] km/);
  const originalKg = await page.locator(".carbon h2").innerText();
  await page
    .getByRole("combobox", { name: "Distance", exact: true })
    .selectOption("mi");
  await expect(page.locator(".atlas h2")).toHaveText(/2,39[56] mi/);
  await expect(page.locator(".carbon h2")).toHaveText(originalKg);
  await year.selectOption("Undated");
  await expect(page.getByText("No flights match")).toBeVisible();
  await click(page, "Show all flights");
  await year.selectOption("Undated");
  await expect(page.locator(".atlas .route")).toHaveCount(1);
  await expect(page.locator(".carbon h2")).toHaveText("125 kg CO₂");
  await click(page, "Recap");
  await expect(page.locator(".poster")).toContainText("3 flights");
  await expect(page.locator(".poster")).not.toContainText(/Pacific|CO₂/);
});

test("a saved airport missing from the directory never reads as zero emissions", async ({
  page,
}) => {
  await addRoute(page, "LHR", "LIS", "", "");
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("jaunty.v1"));
    saved[0].flight.from = "ZZZ";
    localStorage.setItem("jaunty.v1", JSON.stringify(saved));
  });
  await page.reload();
  await expect(page.getByText(/1 of 1 flights omitted/)).toBeVisible();
  await click(page, "Footprint");
  await expect(page.locator(".explore")).toContainText(
    "Incomplete footprint. 1 flight",
  );
  await expect(page.locator(".atlas dd")).toHaveText(["2", "1", "1"]);
  await expect(page.locator(".carbon h2")).toHaveText("Unavailable");
  await expect(page.locator(".route")).toHaveCount(0);
  await expect(page.locator(".explore")).not.toContainText("NaN");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByText(/Incomplete footprint/)).toBeVisible();
});

test("explore two years of fictional travel without touching personal history", async ({
  page,
}, info) => {
  await click(page, "Explore a sample log");
  await expect(page.getByText("Sample log · Unsaved")).toBeVisible();
  await expect(page.locator(".atlas .route")).toHaveCount(15);
  await expect(page.locator(".atlas dd")).toHaveText(["9", "8", "5"]);
  await expect(page.locator(".highlights")).toContainText("4 flights");
  await expect(page.locator(".band")).toHaveCount(3);
  await capture(page, info, "sample-log");
  await page.getByRole("combobox", { name: "Year" }).selectOption("2024");
  await expect(page.locator(".atlas .route")).toHaveCount(5);
  await expect(page.locator(".atlas dd")).toHaveText(["4", "3", "2"]);
  await page
    .getByRole("combobox", { name: "Trip" })
    .selectOption({ label: "Lisbon in autumn" });
  await expect(page.locator(".atlas .route")).toHaveCount(2);
  await expect(page.locator(".carbon h2")).toHaveText("251 kg CO₂");
  await click(page, "Overview");
  await page.locator(".leg").first().click();
  await page.getByLabel("Trip name").fill("Sample only");
  await click(page, "Save changes");
  await click(page, "Exit sample");
  await expect(page.getByText("Explore a sample log")).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("jaunty.v1")),
  ).toBeNull();
});

test("navigate the footprint at 320px using only the keyboard", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const sample = page.getByRole("button", { name: "Explore a sample log" });
  await sample.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Footprint" })).toBeFocused();
  const year = page.getByRole("combobox", { name: "Year" });
  await year.focus();
  await page.keyboard.type("2024");
  await expect(year).toHaveValue("2024");
  await expect(year).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("combobox", { name: "Trip" })).toBeFocused();
  await expect(page.locator(".atlas .route")).toHaveCount(5);
  await capture(page, info, "narrow");
});

test("plan a trip around its flights, then edit, reload and remove", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2025-06-13T12:00:00"));
  const addPlan = async (kind, title, start, extra = {}) => {
    await click(page, "Add a plan");
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Type").selectOption(kind);
    await dialog.getByLabel("Name", { exact: true }).fill(title);
    await dialog.getByLabel("Starts").fill(start);
    for (const [label, value] of Object.entries(extra))
      await dialog.getByLabel(label, { exact: true }).fill(value);
    await dialog.getByLabel("Trip name").fill("Lisbon weekend");
    return dialog;
  };
  // A plan alone is enough to leave the welcome page.
  const first = await addPlan("stay", "Casa <Miradouro>", "2025-06-12", {
    Ends: "2025-06-11",
    "Place or address": "Alfama, Lisbon",
  });
  await click(page, "Add to trip");
  await expect(first.getByRole("alert")).toContainText("before it starts");
  await first.getByLabel("Ends").fill("2025-06-15");
  await capture(page, info, "plan-form");
  await click(page, "Add to trip");
  await expect(page.locator("#notice")).toContainText("Plan added");
  await addPlan("activity", "Fado night", "2025-06-13");
  await page.getByRole("dialog").getByLabel("Local time").first().fill("20:30");
  await click(page, "Add to trip");
  await click(page, "Add a flight");
  await page.getByLabel("From", { exact: true }).fill("LHR");
  await page.getByLabel("To", { exact: true }).fill("LIS");
  await page.getByLabel("Departure date").fill("2025-06-12");
  await page.getByLabel("Trip name").fill("Lisbon weekend");
  await click(page, "Add as flown");

  const trip = page.locator("article");
  await expect(trip).toHaveCount(1);
  await expect(trip.locator("h3")).toContainText("Lisbon weekend");
  await expect(trip.locator("h3")).toContainText("Now");
  await expect(trip.locator("h3")).toContainText("1 flight · 2 plans");
  await expect(trip.locator("h4")).toHaveText([
    "Thu 12 Jun",
    "Fri 13 Jun",
    "Sun 15 Jun",
  ]);
  await expect(trip.locator(".leg")).toHaveCount(4);
  await expect(trip.locator(".plan").first()).toContainText("Check in");
  await expect(trip.locator(".plan").last()).toContainText("Check out");
  await expect(trip).toContainText("Casa <Miradouro>");
  await capture(page, info, "itinerary");

  // Plans never reach the recap or the flight export.
  await click(page, "Recap");
  await expect(page.locator(".poster")).toContainText("1 flight");
  await expect(page.locator(".poster")).not.toContainText("Casa");
  await click(page, "Overview");

  await page.reload();
  await expect(trip.locator(".plan")).toHaveCount(3);
  await trip.locator(".plan", { hasText: "Fado" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Fado, late show");
  await click(page, "Save changes");
  await expect(trip).toContainText("Fado, late show");
  await trip.locator(".plan").first().click();
  await click(page, "Remove");
  await expect(page.locator("#notice")).toContainText("Plan removed");
  await expect(trip.locator(".plan")).toHaveCount(1);
  await expect(trip.locator("h3")).toContainText("1 flight · 1 plan");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("jaunty.plans.v1")).length,
    ),
  ).toBe(1);
});

test("an upcoming booking joins its trip before it counts as flown", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2025-06-01T12:00:00"));
  await upload(page, [
    {
      name: "next.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "from,to,date,time,number,trip\nLHR,LIS,2025-06-12,13:45,JT207,Lisbon weekend\n",
      ),
    },
  ]);
  await click(page, "Decide later");
  const trip = page.locator("article");
  await expect(trip.locator("h3")).toContainText("Upcoming");
  await expect(trip.locator(".leg")).toContainText("Booked, not yet confirmed");
  await expect(page.locator(".route")).toHaveCount(0);
  await click(page, "Recap");
  await expect(page.locator(".poster")).toContainText("0 flights");
  // Once the day has passed an unanswered booking leaves the timeline.
  await page.clock.setFixedTime(new Date("2025-06-13T12:00:00"));
  await click(page, "Overview");
  await expect(trip).toHaveCount(0);
  await expect(page.locator(".banner")).toContainText("1 route to review");
});

test("bring a Flighty log and a TripIt export, reading warnings first", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-01-10T12:00:00"));
  const both = ["examples/flighty.csv", "examples/tripit-export.json"];
  await page.getByRole("button", { name: "Choose a file" }).click();
  await page.getByLabel("Files").setInputFiles(both);
  await capture(page, info, "import");
  await click(page, "Import for review");
  const dialog = page.getByRole("dialog");
  // The two services describe one departure. The trip name comes from
  // the file that has one.
  await expect(dialog).toContainText("2 matching records");
  await expect(dialog).not.toContainText("Ungrouped");
  await dialog.getByRole("checkbox", { name: /JT207/ }).check();
  await click(page, "Confirm 1 flight");
  const trip = page.locator("article");
  await expect(trip).toHaveCount(1);
  await expect(trip.locator("h3")).toContainText("Lisbon weekend");
  await expect(trip.locator("h3")).toContainText("1 flight · 2 plans");
  await expect(trip).toContainText("Juniper House");
  await expect(trip).toContainText("Coastal Express");
  await capture(page, info, "imported");
  await upload(page, both);
  await expect(page.locator("#notice")).toContainText("Already imported");

  const diverted = {
    name: "diverted.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Date,Airline,Flight,From,To,Canceled,Diverted To,Gate Departure (Scheduled)\n" +
        "2025-09-01,JT,300,LHR,JFK,false,BOS,2025-09-01T10:00\n",
    ),
  };
  const before = await page.evaluate(() => localStorage.getItem("jaunty.v1"));
  await upload(page, [diverted]);
  await expect(dialog).toContainText("Check before importing");
  await expect(dialog).toContainText("Flighty CSV · 1 flight · 0 plans");
  await expect(dialog.locator(".found li")).toContainText("diverted");
  // Nothing is stored until the warning is accepted.
  expect(await page.evaluate(() => localStorage.getItem("jaunty.v1"))).toBe(
    before,
  );
  await capture(page, info, "import-warnings");
  await click(page, "Import anyway");
  await expect(dialog).toContainText("Which flights did you take?");
  await expect(page.locator("#notice")).toContainText("1 source record added");
});

test("a failed write leaves the log as it was and a retry succeeds", async ({
  page,
}) => {
  await click(page, "Add a flight");
  await page.getByLabel("From", { exact: true }).fill("LHR");
  await page.getByLabel("To", { exact: true }).fill("LIS");
  await click(page, "Add as flown");
  const before = await page.evaluate(() => localStorage.getItem("jaunty.v1"));
  // Fail the next write of the plans key once, as a full disk would.
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "jaunty.plans.v1") {
        Storage.prototype.setItem = write;
        throw new DOMException("Full", "QuotaExceededError");
      }
      return write.call(this, key, value);
    };
  });
  await click(page, "Add a plan");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Casa");
  await dialog.getByLabel("Starts").fill("2025-06-12");
  await click(page, "Add to trip");
  await expect(dialog.getByRole("alert")).toContainText("could not be saved");
  expect(
    await page.evaluate(() => [
      localStorage.getItem("jaunty.v1"),
      localStorage.getItem("jaunty.plans.v1"),
    ]),
  ).toEqual([before, null]);
  await expect(page.locator(".plan")).toHaveCount(0);
  await click(page, "Add to trip");
  await expect(page.locator("#notice")).toContainText("Plan added");
  await expect(page.locator(".plan")).toHaveCount(1);
});

test("paste a booking line or drop in a calendar and a saved email", async ({
  page,
}) => {
  await click(page, "Import trips");
  const dialog = page.getByRole("dialog");
  await click(page, "Import for review");
  await expect(dialog.getByRole("alert")).toContainText("Choose a file");
  await dialog
    .getByLabel("Or paste flight lines")
    .fill("JT207 LHR to LIS 2025-06-12 13:45");
  await click(page, "Import for review");
  // A pasted line always asks for a check against the confirmation.
  await expect(dialog).toContainText("Pasted text");
  await expect(dialog).toContainText("1 flight");
  await click(page, "Import anyway");
  await expect(dialog).toContainText("Which flights did you take?");
  await expect(dialog).toContainText("JT207");
  await click(page, "Decide later");
  await upload(page, ["examples/lisbon.ics", "examples/confirmation.eml"]);
  await expect(dialog).toContainText("confirmation.eml");
  await click(page, "Import anyway");
  await expect(page.locator("#notice")).toContainText(/added|Already imported/);
  await page.keyboard.press("Escape");
  await click(page, "Records");
  await expect(page.locator(".record").first()).toContainText("lisbon.ics");
});

test("fictional flight updates appear only in the Lisbon sample", async ({
  page,
}, info) => {
  await click(page, "Try the sample");
  await page.keyboard.press("Escape");
  const card = page.locator(".status-card");
  await expect(card).toContainText("Fictional updates");
  await expect(card).toContainText("JT210");
  const next = card.getByRole("button");
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(card).toContainText("09:35");
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(card).toContainText("B04");
  await page.keyboard.press("Enter");
  await expect(card).toContainText("Canceled");
  await expect(next).toHaveText("Replay updates");
  await capture(page, info, "status");
  // The exercise never touches the log, the map or the recap.
  await expect(page.locator(".route")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(next).toHaveText("Next update");
  await click(page, "Records");
  await expect(card).toHaveCount(0);
  await click(page, "Exit sample");
  await click(page, "Add a flight");
  await page.getByLabel("From", { exact: true }).fill("LIS");
  await page.getByLabel("To", { exact: true }).fill("LHR");
  await click(page, "Add as flown");
  await expect(page.locator(".leg")).toHaveCount(1);
  await expect(card).toHaveCount(0);
});

test("confirm a long history together and leave doubtful days alone", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-01-10T12:00:00"));
  const rows = [
    "from,to,date,time,number,trip",
    "LHR,LIS,2025-03-01,08:00,JT101,Spring",
    "LIS,LHR,2025-03-05,18:00,JT102,Spring",
    "LHR,JFK,2025-05-10,10:00,JT300,New York",
    "JFK,LHR,2025-05-17,21:00,JT301,New York",
    // Two departures on one route and day need their own decision.
    "LHR,CDG,2025-07-01,07:00,JT400,Paris",
    "LHR,CDG,2025-07-01,12:00,JT402,Paris",
    // Still ahead, so nobody can have flown it.
    "LHR,CPT,2026-02-01,19:00,JT500,Cape Town",
  ];
  await upload(page, [
    {
      name: "history.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(rows.join("\n")),
    },
  ]);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Review past flights");
  await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(dialog.locator('[name="flown"]')).toHaveCount(4);
  await expect(dialog.locator(".bulk-confirm")).toBeDisabled();
  await dialog.locator("[data-select-all]").check();
  await dialog.getByRole("checkbox", { name: /JT102/ }).uncheck();
  await expect(dialog.locator(".bulk-confirm")).toHaveText("Confirm 3 flights");
  await capture(page, info, "bulk");
  await dialog.locator(".bulk-confirm").click();
  await expect(page.locator("#notice")).toContainText("Flights confirmed");
  await expect(page.locator(".route")).toHaveCount(3);
  // One past flight left, so the shared review is no longer offered.
  await expect(
    page.getByRole("button", { name: /Review together/ }),
  ).toHaveCount(0);
  await expect(page.locator(".banner")).toContainText("3 routes to review");
  // The upcoming booking shows in its trip and is not counted.
  await expect(page.locator("article", { hasText: "Cape Town" })).toContainText(
    "Booked, not yet confirmed",
  );
  await click(page, "Recap");
  await expect(page.locator(".poster")).toContainText("3 flights");
});

test("reopen the shared review from the overview", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-01-10T12:00:00"));
  await upload(page, [
    {
      name: "two.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "from,to,date,time,number\nLHR,LIS,2025-03-01,08:00,JT101\nLIS,LHR,2025-03-05,18:00,JT102",
      ),
    },
  ]);
  // Reading the file is asynchronous. Wait for the review before closing it.
  await expect(page.getByRole("dialog")).toContainText("Review past flights");
  await page.keyboard.press("Escape");
  await expect(page.locator(".banner")).toHaveCount(2);
  await page.getByRole("button", { name: /Review together/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Select all 2 flights");
});

test("the help button waits until the page can answer it", async ({ page }) => {
  // The airport directory is a separate download that can arrive late.
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route("**/assets/airports*.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  const help = page.getByRole("button", { name: "On this device" });
  await expect(help).toBeDisabled();
  await expect(page.locator("#app")).toBeEmpty();
  release();
  await expect(help).toBeEnabled();
  await help.click();
  await expect(page.getByRole("dialog")).toContainText("On this device");
});
