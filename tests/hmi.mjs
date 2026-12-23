import { schedule } from "../src/sim/schedule.ts";
import { browser, open, shot, drag } from "./browser.mjs";
import assert from "node:assert/strict";

try {
  const p = await open(1440, 900, 1, "?stats=1");
  p.on("pageerror", (error) => {
    throw error;
  });
  p.setDefaultTimeout(2800);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const panel = p.getByRole("dialog");
  const read = () => p.evaluate(() => window.twinReview.operator.read());
  // The physical CP-01 screen, independent of the toolbar shortcut.
  await p.mouse.click(244, 352);
  await panel.waitFor();
  await shot(p, "overview");
  const before = await read();
  await button("Drive").click();
  const input = p.getByLabel("Frequency setpoint · Hz");
  for (const text of ["-1", "NaN", "51", ""]) {
    await input.fill(text);
    assert.equal(await button("Apply").isDisabled(), true);
  }
  await button("Cancel").click();
  assert.equal(
    await input.inputValue(),
    before.setpoint.requestedHz.toFixed(2),
  );
  await input.fill("12");
  await button("Apply").click();
  await p.waitForTimeout(155);
  const changing = await read();
  assert.equal(changing.drive.referenceHz, 12);
  assert.ok(
    changing.drive.actualHz > 12 &&
      changing.drive.actualHz < before.drive.actualHz,
  );
  await button("Production").click();
  await button("Reset production counters").click();
  await button("Confirm reset").click();
  await button("I/O").click();
  assert.equal(await panel.locator(".ioRow").count(), schedule.length);
  await button("Alarms").click();
  assert.match(await panel.innerText(), /No active alarms/);
  assert.equal((await read()).setpoint.acceptedHz, 12);
  await button("Stop").click();
  await p.waitForTimeout(1100);
  await button("Drive").click();
  await input.fill("42");
  await button("Apply").click();
  await p.waitForTimeout(65);
  const stopped = await read();
  assert.equal(stopped.drive.actualHz, 0);
  assert.equal(stopped.setpoint.acceptedHz, 42);
  await button("Start").click();
  await p.waitForTimeout(680);
  await shot(p, "drive");
  assert.ok((await read()).drive.running);
  await button("Return to 3D").click();
  await p.waitForTimeout(580);
  assert.ok((await read()).time > before.time);
  assert.equal((await read()).setpoint.acceptedHz, 42);
  await p.emulateMedia({ reducedMotion: "reduce" });
  await drag(p, 84, 28);
  const area = { x: 350, y: 200, width: 760, height: 440 };
  const view = () => p.screenshot({ clip: area });
  await p.waitForTimeout(250);
  const prior = await view();
  await p.getByRole("button", { name: /^Camera view:/ }).press("Enter");
  await button("Open HMI").press("Enter");
  await panel.waitFor();
  await p.keyboard.press("Escape");
  await p.waitForTimeout(220);
  assert.ok(prior.equals(await view()), "camera restoration");
  console.log(
    "Physical selection, keyboard return, navigation, signal list, validation, stop, apply, start and camera restoration OK",
  );
  await button("Open HMI").press("Enter");
  await panel.waitFor();
  await p.keyboard.press("Escape");
  await p.waitForSelector(".panelTarget button:focus");
  assert.equal(
    await p.locator(".panelTarget button:focus").innerText(),
    "Open HMI",
  );
  await p.close();
  const m = await open(390, 844, 3);
  const tap = (name) =>
    m.getByRole("button", { name, exact: true }).tap({ timeout: 2800 });
  await tap("Close");
  await tap("Camera view: Overview");
  await tap("Open HMI");
  const plan = m.locator(".operator .plan");
  assert.ok(await plan.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await tap("Open Reject");
  await tap("Overview");
  await tap("Drive");
  await tap("Increase frequency");
  await tap("Apply");
  await shot(m, "mobile-drive");
  await m.setViewportSize({ width: 844, height: 390 });
  await tap("Overview");
  await tap("Stop");
  const bounds = await m.evaluate(() =>
    [
      ...document.querySelectorAll(
        "dialog nav button,dialog .panelFoot button,dialog .panelTop button",
      ),
    ].map((b) => {
      const r = b.getBoundingClientRect();
      return (
        r.left >= 0 &&
        r.right <= innerWidth &&
        r.top >= 0 &&
        r.bottom <= innerHeight &&
        r.height >= 44
      );
    }),
  );
  assert.ok(bounds.every(Boolean));
  await tap("Return to 3D");
  await m.setViewportSize({ width: 390, height: 844 });
  await tap("Open HMI");
  await tap("Return to 3D");
  await tap("Open cabinet");
  await m.getByRole("button", { name: "Close door", exact: true }).waitFor();
  assert.equal(await m.locator(".panelTarget button:visible").count(), 0);
  console.log(
    "Touch apply, portrait, landscape, keyboard focus and both cabinet actions OK",
  );
} finally {
  await browser.close();
}
