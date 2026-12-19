import { test } from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/sim/engine.ts";
import { machine, dimensions, layout } from "../src/config.ts";
import { sample, sensor } from "../src/sim/sensors.ts";

const near = (actual, expected, eps = 1e-8) =>
  assert.ok(Math.abs(actual - expected) < eps, actual + " vs " + expected);
function advance(sim, seconds, fps = 100) {
  for (let i = 0; i < Math.round(fps * seconds); i++) sim.advance(1 / fps);
}
const config = (changes) => layout({ ...dimensions, ...changes });

test("drive ramps once, stops, holds and restarts at a changed request", () => {
  const d = config({ speed: machine.maxSpeed });
  const sim = new Simulation(d),
    s = sim.state,
    m = s.mechanical;
  sim.command("stop");
  advance(sim, 0.75);
  near(m.speed, d.maxSpeed / 2);
  near(m.acceleration, -d.maxSpeed / 1.5);
  assert.equal(s.outputs.StackLight_Amber, true);
  assert.equal(s.outputs.Drive_SpeedReference, 0);
  advance(sim, 0.76);
  near(m.travel, d.maxSpeed * 0.75);
  const held = m.travel,
    positions = s.products.map((p) => p.x);
  advance(sim, 120);
  assert.equal(m.travel, held);
  assert.deepEqual(
    s.products.map((p) => p.x),
    positions,
  );
  assert.equal(s.mode, "Stopped");
  assert.equal(s.outputs.StackLight_Amber, false);
  sim.command("start");
  advance(sim, 1);
  near(m.speed, d.maxSpeed / 2);
  advance(sim, 1.02);
  near(m.speed, d.maxSpeed);
  assert.equal(s.outputs.StackLight_Green, true);
  sim.setSpeed(0.19);
  advance(sim, 1.5);
  near(s.inputs.Drive_ActualSpeed, 0.19);
  sim.command("reset");
  sim.advance(0.01);
  assert.equal(s.outputs.Drive_Enable, false);
  assert.equal(sim.requests.speed, d.speed);
});
test("RPM, circumference and rotation track the same accumulated travel", () => {
  const d = config({ returnDiameter: 0.128, defectRate: 0 });
  const sim = new Simulation(d);
  advance(sim, 13.5);
  const m = sim.state.mechanical;
  near(m.travel, d.speed * 13.5);
  near(m.gearboxRPM, m.motorRPM / d.ratio);
  near(m.driveRPM, m.gearboxRPM);
  near((m.driveRPM * Math.PI * d.driveDiameter) / 60, m.speed);
  near((m.driveAngle * d.driveDiameter) / 2, -m.travel);
  near((m.returnAngle * d.returnDiameter) / 2, -m.travel);
  near((m.idlerAngle * d.idlerDiameter) / 2, m.travel);
  near(m.motorAngle, m.driveAngle * d.ratio);
});
test("only signals and operator requests cross the controller boundary", () => {
  let input, request;
  const sim = new Simulation(machine, {
    scan(i, r, o) {
      input = i;
      request = r;
      o.Drive_Enable = false;
      o.Drive_SpeedReference = 0.4;
      return "Stopping";
    },
  });
  sim.advance(0.01);
  assert.deepEqual(Object.keys(input).sort(), [
    "Bin_ServiceActive",
    "CY01_Extended",
    "CY01_Retracted",
    "Drive_ActualSpeed",
    "Drive_Ready",
    "Drive_Running",
    "ENC01_Count",
    "ENC01_Delta",
    "ENC01_Direction",
    "ENC01_Speed",
    "ENC01_Valid",
    "ES01_Latched",
    "GS01_GuardClosed",
    "Inspection_Busy",
    "Inspection_CorrelationId",
    "Inspection_Defect",
    "Inspection_Error",
    "Inspection_Failed",
    "Inspection_Passed",
    "Inspection_ResultAvailable",
    "Inspection_ResultId",
    "Inspection_ResultTime",
    "Inspection_Status",
    "Inspection_Trigger",
    "Inspection_TriggerId",
    "PE01_Detected",
    "PE01_Latch",
    "PE02_Detected",
    "PE02_Latch",
    "PE03_Detected",
    "PE03_Latch",
    "PE04_RejectConfirmed",
    "PE05_BinFull",
    "PS01_PressureAvailable",
    "QS01_Power",
    "SA01_Auto",
    "SB01_Start",
    "SB02_Stop",
    "SB03_Reset",
  ]);
  assert.deepEqual(Object.keys(request).sort(), ["command", "speed"]);
  assert.ok(sim.state.mechanical.speed < machine.speed);
});
test("stopped auto feeder, one manual insertion, restart without backlog", () => {
  const sim = new Simulation(config({ speed: 0 }));
  advance(sim, 100);
  assert.equal(sim.state.introduced, machine.parcels.length);
  assert.equal(sim.introduce(), true);
  assert.equal(sim.introduce(), false);
  advance(sim, 60);
  sim.setSpeed(0.4);
  sim.command("start");
  advance(sim, 0.5);
  assert.equal(sim.state.introduced, machine.parcels.length + 1);
  advance(sim, 2);
  assert.equal(sim.state.introduced, machine.parcels.length + 2);
  sim.automatic = false;
  advance(sim, 12);
  assert.equal(sim.state.active, 0);
  assert.equal(sim.state.discharged, machine.parcels.length + 2);
});
test("occupied startup, no repeated or phantom edges after reset", () => {
  const sim = new Simulation(config({ speed: 0 }));
  const eye = sim.state.sensors[0];
  assert.ok(eye.detected && eye.previous && !eye.rising);
  advance(sim, 4);
  sim.resetCounts();
  advance(sim, 2);
  near(eye.duration, 6);
  assert.equal(eye.count, 0);
  sim.setSpeed(0.3);
  advance(sim, 1.2);
  assert.equal(eye.detected, false);
  assert.equal(eye.count, 0);
  // After the long stop the feeder releases a new pack as soon as the belt moves.
  advance(sim, 0.8);
  assert.equal(eye.detected, true);
  assert.equal(eye.count, 1);
});
test("edges through deceleration and restart, stationary inside PE02", () => {
  const sim = new Simulation();
  const s = sim.state,
    eye = s.sensors[1];
  sim.command("stop");
  let rises = 0,
    falls = 0;
  for (let j = 0; j < 200; j++) {
    sim.advance(0.01);
    if (eye.rising) {
      rises++;
      assert.ok(!eye.previous);
    }
  }
  assert.ok(eye.detected);
  assert.equal(eye.count, 1);
  assert.equal(rises, 1);
  sim.resetCounts();
  advance(sim, 1);
  assert.equal(eye.count, 0);
  assert.ok(eye.lastActivation > 0);
  sim.command("start");
  for (let j = 0; j < 200; j++) {
    sim.advance(0.01);
    if (eye.falling) {
      falls++;
      assert.ok(eye.previous);
    }
  }
  assert.equal(falls, 1);
  assert.equal(eye.duration, 0);
});
test("swept full crossing latches both edges and next controller input", () => {
  const d = config({ stepSeconds: 1.4, speed: 0.5 });
  const sim = new Simulation(d);
  sim.step();
  const eye = sim.state.sensors[1];
  assert.ok(eye.rising && eye.falling && !eye.detected);
  assert.equal(eye.count, 1);
  assert.equal(sim.state.inputs.PE02_Detected, true);
  // At 0.85 m of travel the next carton also enters in that same scan.
  const pair = new Simulation(config({ stepSeconds: 1.7, speed: 0.5 }));
  pair.step();
  assert.equal(pair.state.sensors[1].count, 2);
  assert.ok(pair.state.sensors[1].detected && pair.state.sensors[1].falling);
  const e = sensor();
  sample(
    config({ beamHeight: 1 }),
    0,
    e,
    [{ kind: 0, previousX: -2, x: 2 }],
    4,
    0.01,
  );
  assert.equal(e.count, 0);
});
test("identical state at 30, 60 and 120 Hz and after reset", () => {
  const trials = [30, 60, 120, 60].map((fps) => {
    const sim = new Simulation();
    advance(sim, 12, fps);
    sim.command("stop");
    advance(sim, 3, fps);
    sim.setSpeed(0.48);
    sim.command("start");
    advance(sim, 20, fps);
    const state = sim.state;
    sim.reset();
    assert.deepEqual(sim.state, new Simulation().state);
    return state;
  });
  for (const state of trials) assert.deepEqual(state, trials[0]);
});
test("pause, step, visibility, scaling and bounded catch-up", () => {
  const sim = new Simulation();
  sim.setMultiplier(0.25);
  advance(sim, 4);
  near(sim.state.time, 1);
  sim.pause();
  advance(sim, 1);
  near(sim.state.time, 1);
  sim.step();
  near(sim.state.time, 1.01);
  sim.setHidden(true);
  sim.step();
  sim.advance(10);
  sim.setHidden(false);
  assert.equal(sim.status, "Paused");
  sim.resume();
  sim.setMultiplier(0.5);
  advance(sim, 2);
  near(sim.state.time, 2.01);
  sim.setHidden(true);
  sim.advance(1000);
  sim.setHidden(false);
  near(sim.state.time, 2.01);
  sim.setMultiplier(1);
  assert.equal(sim.advance(300), 25);
  sim.advance(0.01);
  near(sim.state.time, 2.27);
});
test("accelerated 5000-carton run conserves identity, spacing, detections and distance", () => {
  const sim = new Simulation(config({ defectRate: 0 })),
    s = sim.state;
  let serial = s.active,
    discharged = 0;
  const queue = s.products.map((p) => p.id);
  const seen = new Set(queue);
  const captured = s.sensors.map(() => new Set());
  for (let k = 0; k < 1400000; k++) {
    const first = s.products[0]?.id;
    sim.advance(0.01);
    if (s.introduced !== serial) {
      const id = s.products.at(-1).id;
      assert.equal(id, ++serial);
      assert.ok(!seen.has(id));
      seen.add(id);
      queue.push(id);
      if (serial === 5000) sim.automatic = false;
    }
    if (s.discharged !== discharged) {
      assert.equal(first, queue.shift());
      discharged++;
    }
    if (s.introduced !== s.discharged + s.active || s.active !== queue.length)
      assert.fail("inventory");
    for (let j = 0; j < s.active; j++) {
      const p = s.products[j];
      if (
        p.id !== queue[j] ||
        (p.gap !== null && p.gap < machine.spacing - 1e-8)
      )
        assert.fail("identity or clearance");
    }
    for (let i = 0; i < s.sensors.length; i++) {
      const eye = s.sensors[i];
      if (eye.rising) {
        const p = s.products.find(
          (p) =>
            Math.abs(p.x - machine.beams[i].x) <=
            machine.productSizes[p.kind][0] / 2 + machine.beamRadius,
        );
        assert.ok(p && !captured[i].has(p.id));
        captured[i].add(p.id);
      }
    }
    if (!s.active) break;
  }
  assert.equal(s.discharged, 5000);
  assert.equal(s.active, 0);
  assert.deepEqual(
    s.sensors.map((e) => e.count),
    [5000 - machine.parcels.length, 5000, 5001 - machine.parcels.length],
  );
  assert.deepEqual(
    captured.map((set) => set.size),
    [5000 - machine.parcels.length, 5000, 5001 - machine.parcels.length],
  );
  assert.equal(sim.inspection.completed, s.sensors[2].count);
  assert.equal(sim.tracking.counts.discrepancies, 0);
  assert.equal(sim.tracking.counts.registered, sim.inspection.completed);
  assert.equal(
    sim.tracking.counts.accepted + sim.tracking.counts.unrejected,
    sim.tracking.counts.registered,
  );
  assert.equal(sim.tracking.history.length, 20);
  assert.equal(sim.tracking.active.length, 0);
  assert.equal(sim.inspection.history.length, 20);
  assert.equal(sim.inspection.busy, 0);
  near(s.mechanical.travel, s.time * machine.speed, 1e-6);
  console.log(
    "Simulated seconds",
    s.time,
    "travel error (m)",
    s.mechanical.travel - s.time * machine.speed,
  );
});
