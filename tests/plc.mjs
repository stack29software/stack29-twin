// Use an otherwise idle PLC rack. --outages interrupts the demo services.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { browser } from "./browser.mjs";
const base = process.env.TWIN_URL ?? "http://127.0.0.1:5173/";
const plc = async (action, service) =>
  promisify(execFile)("docker", [
    "compose",
    "-f",
    "infrastructure/openplc/compose.yaml",
    "--profile",
    "plc",
    action,
    ...(action === "start" ? ["--wait"] : []),
    service,
  ]);
const errors = [];
async function page(query = "") {
  const p = await browser.newPage();
  p.setDefaultTimeout(8500);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(base + "?controller=openplc&stats=1" + query);
  return p;
}
const time = (p) => p.evaluate(() => window.twinReview.sim.state.time);
const online = (p) =>
  p.waitForFunction(() => window.twinReview?.plc?.state === "Online");
try {
  const shadow = await page("&shadow=1");
  await online(shadow);
  await shadow.locator(".plcBar button").first().click();
  await shadow.evaluate(() => window.twinReview.sim.command("start"));
  await shadow.waitForFunction(() => window.twinReview.sim.state.time > 2.5);
  const status = await shadow.locator(".plc section").innerText();
  console.log("Shadow", status);
  assert.match(status, /· 0 differences/);
  assert.ok(Number(status.match(/(\d+) scans/)[1]) > 30);
  await shadow.close();
  const p = await page("&mode=edge");
  await online(p);
  await p.getByText(/MQTT Connected/).waitFor();
  await p.evaluate(() => {
    const s = window.twinReview.sim;
    s.production.random = false;
    s.production.next = "Missing barcode";
    s.setMultiplier(3);
  });
  await p.locator(".plcRun").click();
  await p.waitForFunction(
    () => window.twinReview.sim.history.production.cycles === 1,
    undefined,
    { timeout: 14000 },
  );
  await p.evaluate(() => window.twinReview.sim.pause());
  const t = await time(p);
  await p.waitForTimeout(450);
  assert.equal(await time(p), t);
  assert.equal(await p.locator(".stats").innerText(), "Idle");
  await p.evaluate(() => window.twinReview.sim.step());
  await p.waitForTimeout(200);
  assert.ok(Math.abs((await time(p)) - t - 0.01) < 1e-8);
  await p.evaluate(() => {
    const s = window.twinReview.sim;
    s.resume();
    s.setHidden(true);
  });
  await p.waitForTimeout(220);
  assert.ok(Math.abs((await time(p)) - t - 0.01) < 1e-8);
  await p.evaluate(() => window.twinReview.sim.setHidden(false));
  await p.waitForFunction(
    () => window.twinReview.sim.history.production.accepted > 0,
  );
  console.log(
    "Real PLC rejection, pause, idle, single-step, hidden and acceptance passed",
  );
  const second = await page();
  await second.getByText("PLC already in use").waitFor();
  assert.equal(await time(second), 0);
  await second.close();
  await p.evaluate(() => window.twinReview.reset());
  await online(p);
  await p.waitForFunction(() => window.twinReview.sim.state.time > 0.3);
  assert.equal(
    await p.evaluate(() => window.twinReview.sim.state.mechanical.speed),
    0,
  );
  console.log("Exclusive lease and explicit restart after reset passed");
  if (process.argv.includes("--outages")) {
    const broker = (action) =>
      promisify(execFile)("docker", [
        "compose",
        "-f",
        "infrastructure/edge/compose.yaml",
        action,
        ...(action === "start" ? ["--wait"] : []),
        "mosquitto",
      ]);
    await p.locator(".plcRun").click();
    await p.waitForFunction(
      () => window.twinReview.sim.state.mechanical.speed > 0,
    );
    try {
      await broker("stop");
      await p.getByText(/MQTT (Retrying|Connecting)/).waitFor();
      const before = await time(p);
      await p.waitForFunction(
        (t) => window.twinReview.sim.state.time > t + 0.5,
        before,
      );
      await online(p);
      assert.ok(
        await p.evaluate(
          () => window.twinReview.sim.state.mechanical.speed > 0,
        ),
      );
    } finally {
      await broker("start");
    }
    await p.getByText(/MQTT Connected/).waitFor({ timeout: 15000 });
    console.log(
      "OpenPLC continued with MQTT offline and telemetry reconnected",
    );
    await p.evaluate(() => window.twinReview.reset());
    await online(p);
    for (const service of ["openplc", "bridge"]) {
      await p.locator(".plcRun").click();
      await p.waitForFunction(
        () => window.twinReview.sim.state.mechanical.speed > 0,
      );
      try {
        await plc("stop", service);
        await p
          .locator(".plcBar")
          .getByText(/Virtual PLC .*Offline/)
          .waitFor();
        const frozen = await time(p);
        await p.waitForTimeout(200);
        assert.equal(await time(p), frozen);
        assert.equal(
          await p.evaluate(
            () => window.twinReview.sim.state.outputs.Drive_Enable,
          ),
          false,
        );
      } finally {
        await plc("start", service);
      }
      await p.getByText("Reset run and reconnect").click();
      await online(p);
      await p.waitForTimeout(250);
      assert.equal(
        await p.evaluate(() => window.twinReview.sim.state.mechanical.speed),
        0,
      );
      console.log(service, "loss, reset and recovery passed");
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
