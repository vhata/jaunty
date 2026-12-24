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
  await click(page, "Import CSV");
  await page.getByLabel("CSV files").setInputFiles(paths);
  await click(page, "Import for review");
}
let errors;
test.beforeEach(async ({ page }) => {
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
    if (
      !req.url().startsWith("http://127.0.0.1:4178/") &&
      !req.url().startsWith("blob:")
    )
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
  await expect(page.getByRole("status")).toContainText("Already imported");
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
  await expect(page.locator(".leg")).toContainText("15 Aug 2024");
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
