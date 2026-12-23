import { WebSocket } from "ws";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Simulation } from "../../src/sim/engine.ts";
import { localOperator } from "../../src/sim/operator.ts";
import { localController } from "../../src/sim/io.ts";
import { encode, decode, difference } from "../../src/plc/protocol.ts";
const env = parseEnv(readFileSync(new URL(".env", import.meta.url), "utf8"));
const connect = async () => {
  const ws = new WebSocket("ws://127.0.0.1:" + (process.env.PLC_PORT || env.PLC_PORT) + "/io", {
    origin: "http://127.0.0.1:5173",
  });
  await once(ws, "open");
  ws.send(env.PLC_TOKEN);
  return ws;
};
const times = [];
async function session(test) {
  const ws = await connect();
  try {
    const epoch = Number((await once(ws, "message"))[0]);
    assert.ok(epoch);
    let step = 0;
    await test(async (s, empty = true) => {
      const sent = encode(s, epoch, step++, empty);
      const start = performance.now();
      ws.send(sent);
      const [b] = await once(ws, "message", {
        signal: AbortSignal.timeout(1500),
      });
      times.push(performance.now() - start);
      return decode(new DataView(b.buffer, b.byteOffset, b.byteLength), sent);
    });
  } finally {
    ws.close();
    await once(ws, "close");
  }
}

await session(async (scan) => {
  const s = new Simulation(undefined, undefined, undefined, "shadow");
  const other = await connect();
  assert.equal((await once(other, "close"))[0], 4002);
  const i = s.state.inputs,
    o = s.state.outputs;
  i.Drive_Running = false;
  i.Drive_ActualSpeed = 0;
  for (let k = 0; k < 300; k++) {
    i.ENC01_Count = (0xffffffff - 10 + k) >>> 0;
    i.ENC01_Delta = k === 2 ? -13 : 1;
    s.requests.command =
      k === 0 || k === 60 ? "stop" : k === 1 || k === 85 ? "start" : null;
    s.requests.speed = k > 40 && k < 55 ? 0 : 0.36;
    i.Drive_Ready = k !== 125;
    if (k === 20) {
      i.Drive_Running = true;
      i.Drive_ActualSpeed = 0.36;
    }
    if (k === 72) {
      i.Drive_Running = false;
      i.Drive_ActualSpeed = 0;
    }
    localController.scan(i, s.requests, o);
    const reply = await scan(s);
    assert.deepEqual(
      difference(o, reply.outputs).filter((x) => x.startsWith("Drive")),
      [],
      "shadow drive " + k,
    );
    assert.equal(reply.outputs.Feed_Enable, false);
  }
});
times.sort((a, b) => a - b);
console.log("300 drive comparisons, rollover and lease passed. RTT ms", {
  median: times[150],
  p95: times[285],
  max: times.at(-1),
  over10: times.filter((t) => t > 10).length,
});

await session(async (scan) => {
  const sim = new Simulation(undefined, undefined, undefined, "commissioning");
  assert.equal(sim.state.active, 0);
  assert.equal(sim.advance(0.25), 0);
  for (let k = 0; k < 430; k++) {
    if (k === 5) sim.command("start");
    if (k === 170) sim.station.guardClosed = false;
    if (k === 290) {
      sim.station.guardClosed = true;
      sim.command("acknowledgeFault");
    }
    if (k === 300) sim.command("resetFault");
    const frame = sim.beginExchange(() => scan(sim));
    sim.completeExchange(await frame);
    assert.equal(sim.state.introduced, 0);
    if (k === 4) assert.equal(sim.state.mechanical.speed, 0);
    if (k === 165) assert.ok(sim.state.mechanical.speed > 0.35);
    if (k === 175) assert.equal(sim.sequence.fault, "Guard open");
  }
  assert.equal(sim.sequence.fault, null);
  assert.equal(sim.state.mode, "Stopped");
  console.log(
    "Commissioning passed",
    sim.state.time,
    sim.state.mechanical.travel,
  );
});
let reference;
if (!process.argv.includes("--drive-only"))
  await session(async (scan) => {
    const sim = new Simulation(undefined, undefined, undefined, "shadow");
    sim.production.next = "Missing barcode";
    sim.production.random = false;
    sim.command("start");
    let pending;
    // Copy the image at the same point as browser shadow mode, before mechanics.
    sim.compareScan = () => {
      pending = scan(sim, false);
    };
    for (let k = 0; k < 1900; k++) {
      sim.runFor(0.01);
      const reply = await pending;
      assert.deepEqual(
        difference(sim.state.outputs, reply.outputs),
        [],
        "Shadow scan " + k,
      );
    }
    reference = sim.measurements.snapshot().physical;
    console.log(
      "1900 shadow scans including inspection, rejection and restart passed",
    );
  });
if (!process.argv.includes("--drive-only"))
  await session(async (scan) => {
    const sim = new Simulation(undefined, undefined, undefined, "external");
    sim.production.next = "Missing barcode";
    sim.production.random = false;
    sim.command("start");
    for (let k = 0; k < 1900; k++) {
      const frame = sim.beginExchange(() => scan(sim, false));
      const reply = await frame;
      sim.completeExchange(reply);
      if (reply.fault)
        console.log(
          k,
          reply,
          sim.tracking.active.map((t) => [
            t.id,
            t.centre,
            t.stage,
            t.predictedError,
          ]),
        );
      assert.equal(reply.fault, null);
      assert.equal(
        sim.state.introduced,
        sim.state.active + sim.state.discharged + sim.state.rejected,
      );
    }
    console.log(
      "Full cell",
      sim.history.production,
      sim.measurements.snapshot().physical,
    );
    assert.equal(sim.history.production.rejected, 1);
    assert.equal(sim.history.production.cycles, 1);
    assert.ok(sim.history.production.accepted >= 2);
    assert.equal(sim.measurements.snapshot().physical.defectiveRejected, 1);
    assert.deepEqual(sim.measurements.snapshot().physical, reference);
  });
if (!process.argv.includes("--drive-only"))
  await session(async (scan) => {
    const s = new Simulation(undefined, undefined, undefined, "external"),
      port = localOperator(s);
    const run = async (n) => {
      for (let k = 0; k < n; k++) {
        const frame = s.beginExchange(() => scan(s, false));
        s.completeExchange(await frame);
        assert.equal(s.sequence.fault, null);
      }
    };
    await run(2);
    assert.ok(s.panel("SA01"));
    await run(1);
    assert.ok(port.send({ type: "manual", action: "extend" }));
    await run(50);
    assert.ok(s.state.inputs.CY01_Extended);
    assert.ok(port.send({ type: "manual", action: "retract" }));
    await run(42);
    assert.ok(s.state.inputs.CY01_Retracted);
    assert.ok(port.send({ type: "manual", action: "inspect" }));
    await run(20);
    assert.equal(s.history.vision.history[0].correlationId, 0);
    assert.ok(port.send({ type: "manual", action: "jog" }));
    await run(20);
    assert.ok(s.state.mechanical.running);
    await run(100);
    assert.equal(s.state.mechanical.running, false);
    assert.ok(s.panel("SA01"));
    await run(1);
    s.production.random = false;
    s.command("start");
    await run(250);
    const variant = s.config.skus.find(
      (p) => p.variant !== s.config.sku,
    ).variant;
    assert.ok(
      port.send({ type: "recipe", variant, settings: s.defaults, stage: true }),
    );
    for (let k = 0; k < 1600 && s.staged; k++) await run(1);
    await run(5);
    assert.equal(s.config.sku, variant);
    assert.equal(s.state.active, 0);
    assert.equal(s.state.mode, "Stopped");
    console.log(
      "Manual cylinder, camera, jog and automatic drain to",
      variant,
      "passed",
    );
  });
