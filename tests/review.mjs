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
  await page.getByText("Reset view").press("Enter");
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
  await shot(page, "desktop");
  const initial = await pixels(page);
  await changed(page, () => drag(page, 110, 55), "mouse orbit");
  await changed(page, () => drag(page, 95, 40, "right"), "mouse pan");
  await changed(page, () => page.mouse.wheel(0, -310), "wheel zoom");
  const moved = await pixels(page);
  await page.getByLabel("View controls").click();
  await page.keyboard.press("Escape");
  assert.ok(moved.equals(await pixels(page)), "re-render changed camera");
  await reset(page);
  assert.ok(initial.equals(await pixels(page)), "reset failed");
  console.log("rerender and keyboard reset OK");
  await drag(page, -384, -115, "right");
  for (let i = 0; i < 4; i++) await page.getByLabel("Zoom in").click();
  await page.mouse.move(610, 395);
  await shot(page, "drive-and-sensor");
  await page.close();
  const phone = await open(390, 844, 3);
  await shot(phone, "portrait", "device");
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
  await phone.setViewportSize({ width: 844, height: 390 });
  await shot(phone, "landscape", "device");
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
