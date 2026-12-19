import assert from "node:assert/strict";
import { browser, open } from "./browser.mjs";
try {
  const page = await open(1280, 800);
  const button = (name) => page.getByRole("button", { name, exact: true });
  page.setDefaultTimeout(8000);
  assert.equal(await page.getByRole("dialog").getByRole("button").count(), 1);
  await button("Close").click();
  assert.equal(await page.getByLabel(/Graphics quality/).count(), 0);
  await page
    .locator("header")
    .getByRole("button", { name: "Run simulation" })
    .waitFor();
  await button("Open HMI").click();
  await button("Recipes").click();
  await page.getByLabel(/Sensitivity · %/).fill("90");
  await button("Apply").click();
  await button("Return to 3D").click();
  await button("Run simulation").click();
  const table = page.getByRole("table");
  await table.waitFor({ timeout: 20000 });
  const [standard, proposal] = (
    await table.locator("tbody tr").first().locator("td").allTextContents()
  ).map((t) => Number(t.replace(/[£,]/g, "")));
  assert.ok(standard > 0 && Number.isFinite(proposal));
  const score = await page.locator(".score strong").innerText();
  assert.ok(
    Math.abs(parseFloat(score) - (100 * (proposal - standard)) / standard) <
      0.006,
  );
  assert.match(
    await page.locator(".challengeBody").innerText(),
    /90% sensitivity/,
  );
  await button("Return to 3D").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Last result").click();
  assert.equal(await page.locator(".score strong").innerText(), score);
  assert.ok(
    await page
      .getByRole("dialog")
      .evaluate((d) => d.scrollWidth <= d.clientWidth),
  );
  console.log({ standard, proposal, score });
} finally {
  await browser.close();
}
