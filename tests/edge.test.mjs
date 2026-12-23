import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { Simulation } from "../src/sim/engine.ts";
import { topic, Messages, rates } from "../src/edge/contracts.ts";
import { Telemetry } from "../src/edge/telemetry.ts";
import { startEdge, backoff } from "../src/edge/connection.ts";

test("versioned JSON with unique paths, distinct clocks and delivery policy", () => {
  assert.throws(() => topic("bad/+", "system/status"));
  const m = new Messages("test-1");
  const pub = m.make(
    "events/sensors/transition",
    "PE-01",
    { active: true },
    1.23,
    0,
  );
  assert.equal(
    pub.topic,
    "stack29/factory01/line01/IC-01/test-1/events/sensors/transition",
  );
  assert.equal(pub.qos, 1);
  assert.equal(pub.retain, false);
  assert.deepEqual(JSON.parse(pub.payload), {
    siteId: "factory01",
    lineId: "line01",
    machineId: "IC-01",
    instanceId: "test-1",
    source: "simulation",
    schemaVersion: 1,
    simulationTimeMs: 1230,
    sequence: 1,
    eventId: "test-1-1",
    run: 1,
    equipmentId: "PE-01",
    timestamp: "1970-01-01T00:00:00.000Z",
    data: { active: true },
  });
  assert.equal(
    m.make("system/status", "IC-01", { online: true }, 0, 0).retain,
    true,
  );
});
function setup(hz = rates) {
  const sim = new Simulation(),
    out = [];
  let now = 0;
  const telemetry = new Telemetry(
    sim,
    "tab",
    (p) => out.push({ ...p, ...JSON.parse(p.payload) }),
    hz,
    () => now,
  );
  sim.onUpdate = (c) => telemetry.update(c);
  telemetry.connect();
  const get = (suffix) => out.filter((m) => m.topic.endsWith("/" + suffix));
  return {
    sim,
    telemetry,
    out,
    get,
    at: (t) => {
      now = t;
      telemetry.tick();
    },
  };
}
test("wall timers throttle and refresh paused snapshots without replay", () => {
  const { sim, get, at } = setup({ ...rates, encoder: 4 });
  sim.pause();
  for (let n = 1; n < 5000; n++) at(n);
  assert.equal(get("encoder").length, 20);
  assert.equal(get("motor/state").length, 25);
  assert.equal(get("metrics").length, 5);
  assert.equal(get("heartbeat").length, 1);
  at(5000);
  assert.equal(get("heartbeat").length, 2);
  at(62000);
  assert.equal(get("heartbeat").length, 3);
  assert.equal(get("system/status").length, 2);
  assert.ok(
    get("encoder").every(
      (p) => p.qos === 0 && !p.retain && p.simulationTimeMs === 0,
    ),
  );
  sim.resume();
  sim.setMultiplier(0.5);
  sim.reset();
  assert.deepEqual(
    get("playback").map((m) => m.data.playback),
    ["Paused", "Running", "Running", "Running"],
  );
  assert.equal(get("metrics").at(-1).run, 2);
});
test("scan events survive accelerated batches, preserve inventory and exclude ground truth", () => {
  const { sim, out, get, at } = setup();
  const reference = new Simulation();
  for (const plant of [sim, reference]) {
    plant.production.next = "Missing barcode";
    plant.runFor(30);
  }
  assert.deepEqual(
    sim.measurements.snapshot(),
    reference.measurements.snapshot(),
  );
  at(1000);
  assert.ok(
    get("transition").some((m) => m.equipmentId === "PE-04" && m.data.active),
  );
  const result = get("inspection").find(
    (m) => m.data.defect === "Missing barcode",
  );
  assert.equal(result.data.result, "Fail");
  assert.ok(
    get("trigger").some((m) => m.data.requestId === result.data.requestId),
  );
  assert.ok(
    get("product").some(
      (m) =>
        m.data.productId === result.data.productId &&
        m.data.outcome === "Rejected",
    ),
  );
  assert.ok(get("cycle")[0].data.durationMs > 650);
  const p = get("metrics").at(-1).data;
  assert.equal(
    p.accepted,
    get("product").filter((m) => m.data.outcome === "Accepted").length,
  );
  assert.ok(p.accepted > 0 && p.rejected > 0);
  assert.equal(p.processed, p.accepted + p.rejected);
  assert.equal(p.throughputPerMinute, sim.history.production.throughput);
  const events = out.filter((m) => m.topic.includes("/events/"));
  assert.equal(new Set(events.map((m) => m.eventId)).size, events.length);
  assert.ok(events.every((m) => !m.retain && m.qos === 1));
  assert.ok(
    out.every(
      (m) =>
        !/appearance|defective|confidence|serial|ground.truth/i.test(m.payload),
    ),
  );
});
test("alarm edges, disconnection, reset and resynchronisation", () => {
  const { sim, telemetry, get, out } = setup();
  sim.station.guardClosed = false;
  sim.runFor(2);
  sim.command("acknowledgeFault");
  sim.runFor(0.1);
  sim.station.guardClosed = true;
  sim.command("resetFault");
  sim.runFor(0.1);
  assert.deepEqual(
    get("change").map((m) => [m.equipmentId, m.data.action]),
    [
      ["GS-01", "raised"],
      ["GS-01", "cleared"],
    ],
  );
  telemetry.disconnect();
  out.length = 0;
  sim.reset();
  sim.runFor(20);
  assert.equal(out.length, 0);
  telemetry.connect();
  assert.ok(get("metrics")[0].data.accepted > 0);
  sim.runFor(0.01);
  assert.equal(get("product").length, 0);
  assert.equal(get("machine/state")[0].run, 2);
  assert.equal(get("machine/faults")[0].data.active.length, 0);
});
test("Strict Mode disposal, bounded retry, stale callbacks, no timers or scans after teardown", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const sim = new Simulation(),
    calls = [],
    sent = [];
  function dial(url, opts) {
    const c = Object.assign(new EventEmitter(), {
      opts,
      connected: true,
      end() {
        this.connected = false;
      },
      publish(topic, payload, options, cb) {
        sent.push([topic, JSON.parse(payload)]);
        cb?.();
      },
    });
    calls.push(c);
    return c;
  }
  const start = () =>
    startEdge(
      sim,
      dial,
      () => {},
      async () => ({ broker: "ws://localhost", password: "test" }),
      "test-tab",
    );
  const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };
  start().dispose();
  const session = start();
  await flush();
  assert.equal(calls.length, 1);
  const first = calls[0];
  assert.equal(first.opts.reconnectPeriod, 0);
  assert.equal(JSON.parse(first.opts.will.payload).data.online, false);
  first.emit("connect");
  await flush();
  assert.ok(sent.length > 10);
  first.emit("error");
  first.emit("close");
  t.mock.timers.tick(999);
  await flush();
  assert.equal(calls.length, 1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(calls.length, 2);
  calls[1].emit("connect");
  first.emit("error");
  await flush();
  assert.equal(sent.filter(([, p]) => p.data.online).length, 2);
  session.dispose();
  session.dispose();
  assert.equal(sent.at(-1)[1].data.reason, "closed");
  const count = sent.length;
  t.mock.timers.tick(30000);
  sim.runFor(3);
  await flush();
  assert.equal(sent.length, count);
  assert.equal(sim.onUpdate, undefined);
  assert.ok(calls.every((c) => !c.connected));
  assert.equal(backoff(100), 15000);
});
const flows = JSON.parse(
  readFileSync(
    new URL("../infrastructure/edge/node-red/flows.json", import.meta.url),
  ),
);
test("Node-RED validates JSON and isolates rolling windows across duplicates, instances and resets", () => {
  const fn = (name) =>
    new Function(
      "msg",
      "context",
      "node",
      flows.find((n) => n.name === name).func,
    );
  const check = fn("Validate envelope and parse JSON"),
    cycle = fn("Latest / mean / count"),
    context = new Map(),
    node = { status() {} };
  assert.equal(check({ payload: "{", topic: "" }), null);
  function send(id, run, n, durationMs) {
    const m = new Messages(id);
    m.run = run;
    return cycle(
      check(
        m.make(
          "events/rejector/cycle",
          "CY-01",
          { cycle: n, durationMs },
          0,
          0,
        ),
      ),
      context,
      node,
    )?.payload;
  }
  assert.equal(send("a", 1, 1, 500).observedMeanMs, 500);
  assert.equal(send("b", 1, 1, 800).observedMeanMs, 800);
  assert.equal(send("a", 1, 1, 500), undefined);
  assert.equal(send("a", 1, 2, 600).observedMeanMs, 550);
  assert.equal(send("a", 2, 1, 1000).observedMeanMs, 1000);
  assert.equal(send("a", 1, 3, 500), undefined);
  for (let i = 2; i <= 40; i++) send("a", 2, i, 500);
  assert.equal(context.get("rows")[0].samples.length, 20);
  for (let i = 0; i < 40; i++) send("b" + i, 1, 1, 700);
  assert.equal(context.get("rows").length, 32);
});
