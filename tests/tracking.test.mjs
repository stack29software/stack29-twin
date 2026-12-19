import { test } from "node:test";
import assert from "node:assert/strict";
import { dimensions, layout, machine as d } from "../src/config.ts";
import { Encoder, countDelta, wrapCount } from "../src/sim/encoder.ts";
import { localController } from "../src/sim/io.ts";
import { Simulation } from "../src/sim/engine.ts";
import { ProductTracker } from "../src/sim/tracking.ts";
import { TrackingComparison } from "../src/sim/comparison.ts";

function steps(sim, n) {
  for (let k = 0; k < n; k++) sim.step();
}
test("return shaft counts preserve sub-count motion, polarity and rollover", () => {
  assert.equal(d.encoder.countsPerRev, 4096);
  assert.equal(d.encoder.circumference, Math.PI * d.returnDiameter);
  for (const direction of [1, -1]) {
    const e = new Encoder({ ...d.encoder, direction });
    const start = direction === 1 ? 0xfffffffe : 2;
    e.reset(0, start);
    for (let j = 1; j <= 16384; j++) e.update((-2 * Math.PI * j) / 16384, 0.01);
    assert.equal(countDelta(e.count, start), direction * 4096);
    assert.ok(Math.abs(e.distance - d.encoder.circumference) < 1e-10);
    e.update(-2 * Math.PI, 0.01);
    assert.equal(e.delta, 0);
    assert.equal(e.speed, 0);
  }
});

test("infeed registration, independent comparison and count tracking across ramps and stops", () => {
  const sim = new Simulation();
  sim.comparison = new TrackingComparison();
  const tr = sim.tracking;
  assert.equal(tr.active.length, 0);
  steps(sim, 450);
  assert.ok(tr.active.length >= 2);
  assert.equal(tr.counts.registered, sim.state.sensors[0].count + 1);
  assert.ok(
    tr.active.every((t) => sim.comparison.read(t.id)?.productId !== t.id),
  );
  assert.ok(
    Math.abs(sim.encoder.distance - sim.state.mechanical.travel) <
      d.encoder.metresPerCount,
  );
  sim.setSpeed(0.485);
  steps(sim, 75);
  sim.command("stop");
  steps(sim, 160);
  const frozen = tr.active.map((t) => [t.id, t.centre]);
  assert.ok(frozen.length);
  assert.equal(sim.resetEncoder(), false);
  assert.equal(sim.advance(0.2), 0);
  steps(sim, 200);
  assert.deepEqual(
    tr.active.map((t) => [t.id, t.centre]),
    frozen,
  );
  sim.setSpeed(0.29);
  sim.command("start");
  sim.resume();
  for (let n = 0; n < 80; n++) sim.advance(0.1);
  assert.ok(tr.history.length > 0);
  assert.ok(sim.comparison.maximum > 0 && sim.comparison.maximum < 0.00035);
  assert.equal(tr.counts.discrepancies, 0);
  sim.reset();
  assert.equal(sim.encoder.count, 0);
  assert.equal(sim.tracking.counts.registered, 0);
  assert.equal(sim.comparison.maximum, 0);
  assert.equal(sim.tracking.history.length, 0);
});

test("drive-only controller fixture: failed pack reaches a calculated stop threshold, then exits unrejected", () => {
  const sim = new Simulation(
    layout({ ...dimensions, defectRate: 1 }),
    localController,
  );
  sim.automatic = false;
  steps(sim, 400);
  const tr = sim.tracking,
    t = tr.active[0];
  assert.ok(t.rejectRequired && t.defect);
  assert.equal(t.acquisitionCount, t.acquisitionCount >>> 0);
  const v = tr.speed;
  assert.ok(
    Math.abs(
      tr.braking - (v * v) / (2 * (d.maxSpeed / d.decelerationSeconds)),
    ) < 1e-10,
  );
  assert.ok(
    Math.abs(t.stopPosition - (d.reject - tr.braking - v * d.stepSeconds)) <
      1e-10,
  );
  assert.ok(countDelta(t.rejectionCount, t.stopCount) > 0);
  steps(sim, 600);
  assert.ok(t.stopDue && Math.abs(t.stopDue.error) < d.rejectionTolerance);
  assert.equal(t.completion, "Unrejected defect");
  assert.equal(tr.counts.unrejected, 1);
  assert.equal(tr.counts.accepted + tr.counts.rejected, 0);
  assert.equal(tr.counts.startup, 5);
  assert.ok(Math.abs(t.error) < 0.00035);
  assert.equal(sim.state.discharged, 6);
  assert.equal(sim.state.outputs.Drive_Enable, true);
});

test("a pass after the dynamic deadline cannot authorise acceptance", () => {
  const sim = new Simulation(
    layout({
      ...dimensions,
      defectRate: 0,
      speed: d.maxSpeed,
      inspectionMs: 2900,
    }),
  );
  sim.automatic = false;
  steps(sim, 650);
  const tr = sim.tracking;
  assert.equal(sim.inspection.counts.Pass, 1);
  assert.ok(tr.active[0].decisionMissed);
  assert.equal(sim.sequence.fault, "Late inspection result");
  const report = sim.measurements.snapshot();
  assert.equal(report.inspection.lateResults, 1);
  assert.equal(report.quality.missedDeadlineRate, 1);
  assert.ok(report.inspection.lastMarginSeconds < 0);
  assert.equal(report.quality.trueNegatives, 1);
  assert.equal(tr.counts.accepted, 0);
  assert.equal(sim.state.mechanical.running, false);
  assert.ok(tr.issues.some((v) => v.reason === "Decision deadline missed"));
});

test("raw process image alone tracks rollover and catches duplicates, position errors and missing events", () => {
  const i = {
    ...new Simulation().state.inputs,
    PE01_Detected: false,
    ENC01_Count: 0xffffff00,
  };
  const tracker = new ProductTracker(d.tracking, "SKU-001", i);
  const start = i.ENC01_Count;
  let tick = 0;
  function scan(x, pe1 = false, pe2 = false, pe3 = false) {
    i.ENC01_Count = wrapCount(
      start +
        Math.round((x - d.tracking.entryCentre) / d.encoder.metresPerCount),
    );
    i.PE01_Detected = pe1;
    i.PE02_Detected = pe2;
    i.PE03_Detected = pe3;
    tracker.sample(i, ++tick * 0.01);
    tracker.reconcile(i);
  }
  scan(d.tracking.entryCentre, true);
  scan(d.tracking.entryCentre, true);
  scan(d.tracking.entryCentre);
  scan(d.tracking.entryCentre, true);
  assert.equal(tracker.counts.registered, 1);
  assert.match(tracker.issues[0].reason, /Duplicate/);
  scan(d.tracking.triggerCentre, false, false, true);
  assert.ok(
    Math.abs(tracker.active[0].centre - d.tracking.triggerCentre) < 0.0002,
  );
  scan(d.vision.x + 0.001);
  scan(d.tracking.outfeedCentre + 0.014, false, true);
  assert.ok(
    tracker.issues.some((v) => v.reason === "Position discrepancy at PE-02"),
  );
  assert.equal(tracker.counts.accepted, 0);
  scan(d.tracking.outfeedCentre + 0.1, true);
  scan(d.tracking.outfeedCentre + 3.3);
  assert.ok(tracker.issues.some((v) => v.reason === "Missing PE-02"));
  assert.equal(tracker.active.length, 0);
});
