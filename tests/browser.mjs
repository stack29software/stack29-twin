import { chromium } from "playwright-core";
export const url = process.env.TWIN_URL ?? "http://127.0.0.1:4173/";
export const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? "chrome",
  headless: true,
});
export async function open(width, height, dpr = 1, query = "", options = {}) {
  const page = await browser.newPage({
    ...options,
    viewport: { width, height },
    deviceScaleFactor: dpr,
    hasTouch: dpr > 1,
    isMobile: dpr > 1,
  });
  page.on("pageerror", (e) => console.error("Page error", e));
  page.on("console", (msg) => {
    if (
      ["warning", "error"].includes(msg.type()) &&
      !msg.text().includes("warning X4122")
    )
      console.log(msg.text().slice(0, 600));
  });
  await page.goto(url + query, { waitUntil: "networkidle" });
  await page.waitForSelector("canvas", { timeout: 10000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  return page;
}
export async function drag(page, x, y, button = "left") {
  const { width, height } = page.viewportSize();
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.down({ button });
  await page.mouse.move(width / 2 + x, height / 2 + y, { steps: 8 });
  await page.mouse.up({ button });
}
export async function shot(page, name, scale = "css") {
  await page.waitForTimeout(210);
  await page.screenshot({ path: "review/phase-1b/" + name + ".png", scale });
}
