import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1600 },
  });
  await page.goto(new URL("artwork.html", import.meta.url).href);
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((image) => image.decode()));
    await document.fonts.ready;
    for (const font of document.fonts)
      if (font.status !== "loaded") throw Error("Missing " + font.family);
  });
  for (const [name, file] of [
    ["logo", "logo"],
    ["banner", "banner"],
    ["social", "social-preview"],
  ]) {
    await page.locator("." + name).screenshot({
      path: fileURLToPath(new URL(file + ".png", import.meta.url)),
      omitBackground: name === "logo",
    });
  }
} finally {
  await browser.close();
}
