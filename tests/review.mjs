import assert from "node:assert/strict";
import { open, drag, shot, browser, url } from "./browser.mjs";

async function pixels(page) {
  const { width: w, height: h } = page.viewportSize();
  await page.waitForTimeout(320);
  return page.screenshot({
    clip: { x: w * 0.15, y: h * 0.3, width: w * 0.7, height: h * 0.4 },
  });
}
async function changed(page, action, label) {
  const before = await pixels(page);
  await action();
  assert.ok(!before.equals(await pixels(page)), label + " did not move camera");
  console.log(label, "OK");
}
async function reset(page) {
  await page.getByRole("button", { name: /^Camera view:/ }).click();
  await page.getByRole("button", { name: "Overview" }).press("Enter");
  await page.mouse.move(210, 230);
}
async function gesture(client, from, to) {
  const send = (type, pts) =>
    client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pts.map(([x, y], id) => ({ id, x, y })),
    });
  await send("touchStart", from);
  for (let s = 1; s <= 8; s++) {
    await send(
      "touchMove",
      from.map((p, i) => p.map((a, j) => a + ((to[i][j] - a) * s) / 8)),
    );
  }
  await send("touchEnd", []);
}
try {
  const page = await open(1440, 900);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await shot(page, "desktop");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const initial = await pixels(page);
  await changed(page, () => drag(page, 110, 55), "mouse orbit");
  await changed(page, () => drag(page, 95, 40, "right"), "mouse pan");
  await changed(page, () => page.mouse.wheel(0, -310), "wheel zoom");
  const moved = await pixels(page);
  await page.getByLabel("View controls").click();
  assert.equal(await page.getByRole("button", { name: "Overview" }).count(), 0);
  await page.keyboard.press("Escape");
  assert.ok(moved.equals(await pixels(page)), "re-render changed camera");
  await reset(page);
  assert.ok(initial.equals(await pixels(page)), "reset failed");
  console.log("rerender and keyboard reset OK");
  await drag(page, -384, -115, "right");
  await page.mouse.wheel(0, -800);
  await page.mouse.move(610, 395);
  await page.close();
  const phone = await open(390, 844, 3);
  await phone.getByRole("button", { name: "Close", exact: true }).click();
  const view = phone.getByRole("button", { name: /^Camera view:/ });
  const help = phone.getByLabel("View controls");
  const bar = phone.getByRole("button", { name: "Run simulation" });
  const [v, h, b] = await Promise.all([
    view.boundingBox(),
    help.boundingBox(),
    bar.boundingBox(),
  ]);
  assert.equal(v.y, h.y);
  assert.ok(v.x + v.width < h.x && b.y > 700);
  await phone.emulateMedia({ reducedMotion: "reduce" });
  const client = await phone.context().newCDPSession(phone);
  await changed(
    phone,
    () => gesture(client, [[165, 310]], [[253, 352]]),
    "touch orbit",
  );
  await changed(
    phone,
    () =>
      gesture(
        client,
        [
          [115, 430],
          [235, 430],
        ],
        [
          [85, 400],
          [205, 400],
        ],
      ),
    "two-finger pan",
  );
  await changed(
    phone,
    () =>
      gesture(
        client,
        [
          [125, 380],
          [205, 380],
        ],
        [
          [80, 380],
          [250, 380],
        ],
      ),
    "pinch zoom",
  );
  assert.equal(await view.getAttribute("aria-label"), "Camera view: Free orbit");
  await view.tap();
  await phone.getByRole("button", { name: "Control cabinet" }).tap();
  assert.equal(await view.getAttribute("aria-label"), "Camera view: Control cabinet");
  await phone.setViewportSize({ width: 844, height: 390 });
  assert.equal(await phone.getByLabel(/Graphics quality/).count(), 0);
  await phone.goto(url + "?stats=1");
  for (const [name, cap] of [
    ["low", 1],
    ["high", 2],
    ["medium", 1.5],
  ]) {
    await phone.getByLabel(/Graphics quality/).click();
    await phone.getByRole("button", { name, exact: true }).click();
    await phone.waitForFunction(
      (scale) => document.querySelector("canvas").width === innerWidth * scale,
      cap,
      { timeout: 2500 },
    );
  }
  console.log("resize + all DPR caps OK");
  await phone.close();
  const dev = await open(1440, 900, 1, "?debug=1&stats=1");
  const button = (name) => dev.getByRole("button", { name, exact: true });
  await button("Pause").click();
  const read = () => dev.evaluate(() => window.twinReview.sim.state);
  const before = await read();
  await button("Step").click();
  assert.ok(Math.abs((await read()).time - before.time - 0.01) < 1e-8);
  await dev.getByLabel("Show beams and carton bounds").check();
  await dev.getByLabel("Automatic feed").uncheck();
  await button("Add carton").click();
  assert.equal((await read()).active, before.active + 1);
  await button("Reset counters").click();
  await button("Stop").click();
  await button("Resume").click();
  await dev.setViewportSize({ width: 390, height: 844 });
  await dev.waitForTimeout(1100);
  const stopped = await read();
  assert.equal(stopped.mode, "Stopped");
  await dev.waitForTimeout(340);
  assert.equal(await dev.locator(".stats").textContent(), "Idle");
  assert.ok((await read()).time > stopped.time);
  await button("Start").click();
  await dev.waitForTimeout(120);
  const moving = await read();
  assert.ok(moving.mechanical.speed > 0 && moving.outputs.StackLight_Amber);
  await dev.getByLabel("Simulation speed").selectOption("0.25");
  await button("Reset simulation").click();
  assert.equal(
    (await read()).introduced,
    await dev.evaluate(() => window.twinReview.sim.config.parcels.length),
  );
  await dev.close();
  console.log("diagnostics controls, stop, idle, start and reset OK");
  const fallback = await browser.newPage();
  await fallback.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.includes("webgl") ? null : get.call(this, type, ...args);
    };
  });
  await fallback.goto(url);
  await fallback.getByText("3D view unavailable").waitFor({ timeout: 5000 });
  console.log("WebGL fallback OK");
} finally {
  await browser.close();
}
