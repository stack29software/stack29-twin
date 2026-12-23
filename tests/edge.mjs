// Run against a local Vite server with pnpm edge:up. --outages interrupts both demo services.
import { readFileSync } from "node:fs";
import { parseEnv, promisify } from "node:util";
import { execFile } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { connectAsync } from "mqtt";
import { browser } from "./browser.mjs";
const url = process.env.TWIN_URL ?? "http://127.0.0.1:5173/";
const dir = "infrastructure/edge";
const env = parseEnv(readFileSync(dir + "/.env", "utf8"));
const compose = (...args) =>
  promisify(execFile)("docker", [
    "compose",
    "-f",
    dir + "/compose.yaml",
    ...args,
  ]);
const editor = "http://127.0.0.1:" + (env.EDITOR_PORT || 1880);
const messages = [],
  errors = [];
let listener;
async function until(condition, label, ms = 10000) {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) assert.fail(label);
    await wait(50);
  }
}
async function tab(query) {
  const p = await browser.newPage();
  const industrial = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("websocket", (w) => {
    if (new URL(w.url()).port !== new URL(url).port) industrial.push(w.url());
  });
  p.on("request", (r) => {
    if (/__plc|PlcStatus/i.test(r.url())) errors.push(r.url());
    if (/__edge|EdgeStatus|mqtt/i.test(r.url())) industrial.push(r.url());
  });
  p.setDefaultTimeout(10000);
  await p.goto(url + "?stats=1" + query);
  await p.waitForFunction(() => window.twinReview?.sim.state.time > 0);
  return { p, industrial };
}
async function edge() {
  const { p, industrial } = await tab("&mode=edge");
  await p.getByText(/MQTT Connected/).click();
  const id = await p.locator(".edge code").innerText();
  assert.equal(industrial.filter((u) => u.startsWith("ws")).length, 1);
  return { p, id };
}
const time = (p) => p.evaluate(() => window.twinReview.sim.state.time);
const seen = (id, channel, pred = () => true) =>
  messages.some(
    (m) =>
      m.instanceId === id && m.topic.endsWith("/" + channel) && pred(m.data),
  );
try {
  listener = await connectAsync("mqtt://127.0.0.1:" + (env.MQTT_PORT || 1883), {
    username: "monitor",
    password: env.MONITOR_PASSWORD,
    protocolVersion: 5,
    reconnectPeriod: 300,
    connectTimeout: 3000,
  });
  listener.on("error", () => {});
  listener.on("message", (topic, body) => {
    try {
      messages.push({ topic, ...JSON.parse(body) });
    } catch {}
  });
  await listener.subscribeAsync("stack29/factory01/line01/IC-01/+/#", {
    qos: 1,
  });
  const standalone = await tab("&mode=simulation");
  const editorTab = await browser.newPage();
  await editorTab.goto(editor);
  const a = await edge(),
    b = await edge();
  assert.notEqual(a.id, b.id);
  await until(
    () => seen(b.id, "system/status", (d) => d.online),
    "second instance online",
  );
  await b.p.evaluate(() => window.twinReview.sim.pause());
  const paused = await time(b.p);
  await a.p.evaluate(() => {
    const sim = window.twinReview.sim;
    sim.reset();
    sim.production.next = "Missing barcode";
    sim.setMultiplier(4);
  });
  await until(
    () =>
      seen(a.id, "events/rejector/cycle") &&
      seen(a.id, "events/production/product", (d) => d.outcome === "Rejected"),
    "reject",
  );
  assert.equal(await time(b.p), paused);
  await a.p.evaluate(() => {
    window.twinReview.sim.station.guardClosed = false;
  });
  await until(
    () => seen(a.id, "alarms/change", (d) => d.action === "raised"),
    "fault",
  );
  await a.p.evaluate(() => {
    const s = window.twinReview.sim;
    s.station.guardClosed = true;
    s.command("acknowledgeFault");
  });
  await wait(550);
  await a.p.evaluate(() => window.twinReview.sim.command("resetFault"));
  await until(
    () => seen(a.id, "alarms/change", (d) => d.action === "cleared"),
    "clear",
  );
  await a.p.evaluate(() => window.twinReview.sim.reset());
  for (const channel of [
    "system/status",
    "machine/state",
    "machine/config",
    "sensors/transition",
    "conveyor/encoder",
    "motor/state",
    "vision/inspection",
    "vision/trigger",
    "production/metrics",
    "simulation/playback",
  ]) {
    assert.ok(seen(a.id, channel), channel);
  }
  await editorTab
    .getByText(/Stroke detail/)
    .first()
    .waitFor({ state: "attached" });
  assert.ok((await editorTab.locator("body").innerText()).includes(a.id));
  await b.p.close();
  await until(
    () => seen(b.id, "system/status", (d) => !d.online),
    "offline on tab close",
  );
  assert.deepEqual(standalone.industrial, []);
  assert.equal(await standalone.p.locator(".edge").count(), 0);
  console.log(
    "Independent tabs, one socket each, telemetry, editor debug, rejects, alarms, tab close OK",
  );
  if (process.argv.includes("--outages")) {
    for (const service of ["node-red", "mosquitto"]) {
      const before = await time(a.p);
      try {
        await compose("stop", service);
        messages.length = 0;
        if (service === "node-red") {
          await until(
            () => seen(a.id, "production/metrics"),
            "publishing during Node-RED outage",
          );
        } else {
          await a.p.getByText(/MQTT Retrying/).waitFor();
          await wait(500);
          assert.ok(!listener.connected);
        }
        assert.ok((await time(a.p)) > before);
      } finally {
        await compose("start", "--wait", service);
      }
      if (service === "mosquitto") {
        await until(
          () =>
            seen(a.id, "machine/state") &&
            seen(a.id, "system/status", (d) => d.online),
          "automatic snapshot",
          20000,
        );
      }
      await until(() => seen(a.id, "conveyor/encoder"), "telemetry resumed");
      await editorTab.reload();
      await editorTab
        .getByText(new RegExp(a.id.slice(0, 8) + " · .*UTC"))
        .first()
        .waitFor({ state: "attached", timeout: 15000 });
      console.log(service, "outage, continuing simulation and recovery OK");
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  listener?.end(true);
}
