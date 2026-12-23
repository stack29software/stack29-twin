import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

// Explicit opt-in: this replaces the program on the test rack.
if (!process.argv.includes("--replace-program"))
  throw Error("Use --replace-program on an idle test rack only");
const url = new URL(process.env.TWIN_URL || "http://127.0.0.1:5173/");
if (url.hostname !== "127.0.0.1" || url.protocol !== "http:")
  throw Error("Local test only");
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({ viewport: { width: 1370, height: 886 } });
p.setDefaultTimeout(12000);
const button = (name) =>
  p.locator(".bench").getByRole("button", { name, exact: true });
const feedback = p.locator(".studioFeedback");
const code = p.getByLabel("Local studio code");
const area = p.getByLabel("Structured Text");
const wait = async (re) => {
  await p.waitForFunction(
    (pattern) => {
      const feedback = document.querySelector(".studioFeedback");
      if (feedback?.getAttribute("role") === "alert")
        throw Error(feedback.textContent);
      return new RegExp(pattern).test(feedback?.textContent ?? "");
    },
    re,
    { timeout: 85000 },
  );
};
const run = async (name = "Download to PLC") => {
  await button(name).click();
  await button("Confirm download").click();
  await p.waitForFunction(() => window.twinReview.plc.state === "Programming");
  assert.notEqual(
    await p.evaluate(() => window.twinReview.sim.sequence.fault),
    "PLC communication lost",
  );
  await wait("Online ·|Lesson complete|restored and online|Program online");
};
try {
  await p.goto(url + "?controller=openplc&engineering=plcstudio&stats=1");
  await p.waitForFunction(() => window.twinReview?.plc?.state === "Online");
  assert.equal(
    await p.evaluate(
      async () =>
        (await fetch("/__studio", { method: "POST", body: "test" })).status,
    ),
    403,
  );
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await p
      .locator(".benchBody")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
    true,
  );
  await p.setViewportSize({ width: 1370, height: 886 });
  await code.fill("invalid");
  await button("Check ST").click();
  await p.locator(".studioFeedback[role=alert]").waitFor();
  assert.match(await feedback.textContent(), /current local code/);
  await code.fill(readFileSync("infrastructure/openplc/.env.studio", "utf8"));
  await area.fill("Green := ;");
  await button("Check ST").click();
  await p
    .getByText(/Line 1 ·/)
    .first()
    .waitFor();
  assert.equal(await p.evaluate(() => window.twinReview.plc.state), "Online");
  console.log("Rejected invalid access and syntax");
  for (let i = 0; i < 4; i++) {
    await p.getByLabel("PLC lesson").selectOption(String(i));
    await button("Show solution").click();
    await run();
    if (i === 1 || i === 2) {
      await button("Start").click();
      await p.waitForFunction(
        () => window.twinReview.sim.state.mechanical.speed > 0.1,
      );
      if (i === 1) await button("Stop").click();
    }
    await wait("Lesson complete");
    console.log(await feedback.textContent());
    if (i === 2) {
      await button("Stop").click();
      await p.waitForFunction(
        () => window.twinReview.sim.state.mechanical.speed === 0,
      );
    }
  }
  await button("Program").click();
  assert.match(await area.inputValue(), /FUNCTION_BLOCK BeltDrive/);
  await button("New program").click();
  await p.waitForFunction(
    () => document.querySelector(".studioCode textarea").scrollTop > 0,
  );
  await area.fill(
    (await area.inputValue()).replace(
      "(* Write your scan logic here. *)",
      "Red := TRUE;",
    ),
  );
  await run();
  await p.waitForFunction(
    () => window.twinReview.sim.state.outputs.StackLight_Red,
  );
  console.log("Custom program controls red lamp");
  await button("Restore IC-01").click();
  await button("Cancel").click();
  assert.equal(
    await p.evaluate(() => window.twinReview.sim.state.outputs.StackLight_Red),
    true,
  );
  await run("Restore IC-01");
  await button("Start").click();
  await p.waitForFunction(() => window.twinReview.sim.state.introduced > 0);
  console.log("Restored working conveyor");
} catch (error) {
  console.log(
    await feedback.textContent({ timeout: 1000 }).catch(() => "No status"),
  );
  throw error;
} finally {
  await browser.close();
}
