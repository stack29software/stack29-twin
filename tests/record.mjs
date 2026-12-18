import { browser, open, drag } from "./browser.mjs";
try {
  const page = await open(1280, 800, 1, "", {
    recordVideo: { dir: "review/phase-1c", size: { width: 1280, height: 800 } },
  });
  const video = page.video();
  await page.waitForTimeout(5300);
  await drag(page, -332, -98, "right");
  for (let i = 0; i < 4; i++) await page.getByLabel("Zoom in").click();
  await page.mouse.move(675, 400);
  await page.waitForTimeout(2700);
  await page.close();
  await video.saveAs("review/phase-1c/operation.webm");
  await video.delete();
} finally {
  await browser.close();
}
