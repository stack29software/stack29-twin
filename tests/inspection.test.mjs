import { TrackingComparison } from "../src/sim/comparison.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { dimensions, layout, machine } from "../src/config.ts";
import { Simulation } from "../src/sim/engine.ts";
import { Production, defects } from "../src/sim/quality.ts";

const clean = layout({ ...dimensions, defectRate: 0 });
function until(sim, predicate) {
  for (let i = 0; i < 2000; i++) {
    sim.step();
    if (predicate()) return;
  }
  assert.fail("Expected event did not arrive");
}

test("seeded runs reproduce physical features and honour random controls", () => {
  const line = new Production(machine);
  const sequence = () => Array.from({ length: 250 }, () => line.take());
  const first = sequence();
  assert.ok(first.some((a) => a !== line.good) && first.includes(line.good));
  line.reset(machine.defectSeed);
  assert.deepEqual(sequence(), first);
  line.reset(machine.defectSeed + 1);
  assert.notDeepEqual(sequence(), first);
  line.probability = 1;
  assert.ok(sequence().every((a) => a !== line.good));
  line.random = false;
  assert.ok(sequence().every((a) => a === line.good));
});

test("each forced defect changes the corresponding pack and fails once", () => {
  const checks = [
    (a) => a.label === null,
    (a) => a.angle !== 0 && a.label[0] !== 0.857,
    (a) => a.barcode === null,
    (a) => a.barcode === "81972",
    (a) => a.variant === "Mint",
    (a) => a.batch === null,
    (a) => a.crushed,
    (a) => a.damaged,
  ];
  const sim = new Simulation(clean);
  sim.reset("Orange");
  sim.comparison = new TrackingComparison();
  const { production, inspection } = sim;
  for (const [index, defect] of defects.entries()) {
    production.next = defect;
    until(sim, () => !production.next);
    const p = sim.state.products.at(-1);
    const id = p.id;
    assert.deepEqual(
      checks.map((fn) => !!fn(p.appearance)),
      checks.map((_, j) => j === index),
    );
    until(sim, () =>
      sim.tracking.active.some(
        (t) => sim.comparison.read(t.id)?.productId === id,
      ),
    );
    const track = sim.tracking.active.find(
      (t) => sim.comparison.read(t.id)?.productId === id,
    );
    until(sim, () => inspection.history[0]?.correlationId === track.id);
    const r = inspection.history[0];
    assert.equal(r.defect, defect);
    assert.equal(r.recipeId, "SKU-002");
    assert.equal(r.status, "Fail");
    assert.ok(sim.state.inputs.Inspection_Failed);
    assert.ok(sim.state.inputs.Drive_Running);
  }
  assert.equal(inspection.counts.Fail, defects.length);
  assert.equal(inspection.completed, inspection.counts.Pass + defects.length);
  assert.equal(
    inspection.failurePercent,
    (100 * defects.length) / inspection.completed,
  );
  inspection.resetStats();
  assert.equal(inspection.total, 0);
  assert.equal(inspection.history.length, 0);
});

test("PE-03 waits for belt travel across a stop, then inspects once with simulated latency", () => {
  const sim = new Simulation(clean);
  sim.automatic = false;
  const { state: s, inspection } = sim;
  until(sim, () => s.sensors[2].rising);
  sim.command("stop");
  until(sim, () => !s.mechanical.running);
  for (let i = 0; i < 200; i++) sim.step();
  assert.equal(inspection.total, 0);
  sim.setSpeed(0.2);
  sim.command("start");
  until(sim, () => s.inputs.Inspection_Trigger);
  assert.equal(s.inputs.Inspection_TriggerId, 1);
  const pack = s.products.find((p) => p.id === 1);
  assert.ok(
    Math.abs(pack.x - machine.vision.x) <
      machine.stepSeconds * 0.2 + 2 * machine.encoder.metresPerCount,
  );
  assert.equal(inspection.status, "Pending");
  assert.equal(sim.advance(0.25), 0);
  for (let i = 0; i < 11; i++) sim.step();
  assert.equal(inspection.completed, 0);
  sim.step();
  assert.equal(inspection.history[0].processingMs, 120);
  assert.ok(s.inputs.Inspection_Passed && s.inputs.Inspection_ResultAvailable);
  for (let i = 0; i < 300; i++) sim.step();
  assert.equal(inspection.total, 1);
  assert.equal(s.inputs.Inspection_ResultAvailable, false);
});

test("overlapping requests return out of order with original correlation and latency", () => {
  const sim = new Simulation(clean);
  sim.config.inspectionModel.devices.Standard.workers = 2;
  sim.automatic = false;
  sim.production.next = "Missing barcode";
  assert.ok(sim.introduce());
  const { inspection, state: s } = sim;
  inspection.latencyMs = 1800;
  until(sim, () => inspection.busy === 1);
  const first = sim.tracking.active[0];
  inspection.latencyMs = 40;
  until(sim, () => inspection.busy === 2);
  until(sim, () => s.inputs.Inspection_ResultAvailable);
  const second = sim.tracking.active[1];
  assert.equal(s.inputs.Inspection_CorrelationId, second.id);
  assert.ok(second.rejectRequired);
  assert.equal(first.inspection, "Pending");
  assert.ok(s.inputs.Inspection_Failed);
  until(sim, () => s.inputs.Inspection_ResultAvailable);
  assert.equal(s.inputs.Inspection_CorrelationId, first.id);
  assert.equal(first.inspection, "Pass");
  assert.ok(s.inputs.Inspection_Passed);
  assert.deepEqual(
    inspection.history.map((r) => [r.id, r.processingMs]),
    [
      [1, 1800],
      [2, 40],
    ],
  );
  assert.equal(inspection.failurePercent, 50);
});

test("missing, stale and invalid replies cannot pass or double count", () => {
  const provider = {
    submit(request, reply) {
      this.request = request;
      this.reply = reply;
    },
    reset() {},
  };
  const sim = new Simulation(clean, undefined, provider);
  const { inspection } = sim;
  sim.automatic = false;
  until(sim, () => inspection.busy === 1);
  assert.ok(
    !("appearance" in provider.request) && !("defect" in provider.request),
  );
  const stale = provider.reply;
  sim.reset();
  assert.equal(inspection.busy, 0);
  sim.automatic = false;
  until(sim, () => inspection.busy === 1);
  stale({ status: "Pass" });
  assert.equal(inspection.completed, 0);
  provider.reply({ status: "Pass", correlationId: 999 });
  assert.equal(inspection.counts.Error, 1);
  sim.reset();
  sim.automatic = false;
  until(sim, () => inspection.counts.Timeout === 1);
  provider.reply({ status: "Pass" });
  assert.equal(inspection.completed, 1);
  assert.ok(sim.state.inputs.Inspection_Error);
  assert.equal(inspection.counts.Pass, 0);
});
