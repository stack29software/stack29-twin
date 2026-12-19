import { test } from "node:test";
import assert from "node:assert/strict";
import { dimensions, layout, productionScenario } from "../src/config.ts";
import { Simulation } from "../src/sim/engine.ts";
import { localOperator } from "../src/sim/operator.ts";
import { Inspections } from "../src/sim/inspection.ts";
import { Production } from "../src/sim/quality.ts";
import {
  motionBlur,
  probabilities,
  visionDefaults,
} from "../src/sim/vision.ts";

const config = (changes = {}, defectRate = 0) =>
  layout({
    ...dimensions,
    defectRate,
    inspectionModel: {
      ...structuredClone(visionDefaults),
      mode: "Probabilistic",
      noRead: 0,
      variation: 0,
      ...changes,
    },
  });
const image = {
  serial: 1,
  speed: 0.25,
  blur: 0.0005,
  alignment: 0,
  severity: 1,
};

test("exposure, feature blur, sensitivity and profile trade-offs are explicit", () => {
  for (const v of [0.25, 0.5, 1])
    assert.equal(motionBlur(v, 0.002) * 1000, v * 2);
  assert.ok(Math.abs(motionBlur(0.3, 0.002, 0.5) - 0.000599) < 1e-12);
  const p = (changes = {}, f = "Crushed corner", blur = image.blur) =>
    probabilities(
      { ...visionDefaults, mode: "Condition-dependent", ...changes },
      f,
      { ...image, blur },
    );
  const base = p();
  assert.equal(base.light, 1);
  assert.equal(p({ illumination: 0.5 }).light, 0.5);
  assert.ok(p({ exposureSeconds: 0.0002 }).detection < base.detection);
  assert.ok(p({ exposureSeconds: 0.006 }).detection < base.detection);
  assert.ok(
    p({ sensitivity: 1 }).detection > base.detection &&
      p({ sensitivity: 1 }).detection < 1,
  );
  assert.ok(p({ sensitivity: 0.2 }).falseReject < base.falseReject);
  assert.ok(
    p({ profile: "Fast" }).detection < base.detection &&
      p({ profile: "Detailed" }).detection > base.detection,
  );
  assert.ok(
    p({}, "Incorrect barcode", 0.002).detection <
      p({}, "Missing label", 0.002).detection,
  );
});

test("confusion counts, unavailable results and physical outcomes remain independent", () => {
  for (const [defectRate, settings, key] of [
    [0, {}, "trueNegatives"],
    [0, { falseReject: 1 }, "falsePositives"],
    [1, {}, "truePositives"],
    [1, {}, "falseNegatives"],
    [1, { noRead: 1 }, "noRead"],
    [1, { error: 1 }, "error"],
  ]) {
    const d = config({ falseReject: 0, ...settings }, defectRate);
    for (const f of Object.values(d.inspectionModel.features))
      f.detection = Number(key !== "falseNegatives");
    const sim = new Simulation(d);
    sim.automatic = false;
    assert.equal(sim.measurements.snapshot().quality.accuracy, null);
    sim.runFor(4);
    const {
      quality: q,
      inspection: c,
      physical: p,
    } = sim.measurements.snapshot();
    assert.equal(q[key] ?? c[key], 1);
    assert.equal(p.collected, 0);
    if (key === "error" || key === "noRead") {
      assert.equal(q.coverage, 0);
      assert.equal(q.accuracy, null);
      assert.ok(sim.sequence.fault);
      continue;
    }
    assert.equal(q.coverage, 1);
    assert.equal(q.accuracy, Number(key.startsWith("true")));
    sim.runFor(9);
    const report = sim.measurements.snapshot();
    assert.equal(
      report.physical.falseRejections,
      Number(key === "falsePositives"),
    );
    assert.equal(
      report.physical.defectiveRejected,
      Number(key === "truePositives"),
    );
    assert.equal(
      q.falseAcceptanceRate,
      defectRate ? Number(key === "falseNegatives") : null,
    );
    assert.equal(
      q.falseRejectionRate,
      defectRate ? null : Number(key === "falsePositives"),
    );
  }
});

test("FIFO captures decisions before waiting, reports overflow and expires each job once", () => {
  const d = config({ queueCapacity: 1, falseReject: 0 });
  const line = new Production(d);
  const station = new Inspections(d, () => ({
    ...image,
    appearance: line.good,
  }));
  const acquire = (id, t) => station.acquire(id, 1000 + id, line.recipe, t, t);
  const i = {};
  acquire(1, 0);
  acquire(2, 0.01);
  acquire(3, 0.02);
  assert.equal(station.edge.dropped, 1);
  assert.equal(station.edge.queued, 1);
  assert.equal(station.advance(0.02, i).status, "Error");
  d.inspectionModel.falseReject = 1;
  assert.equal(station.advance(0.12, i).correlationId, 1001);
  const second = station.advance(0.24, i);
  assert.deepEqual(
    [second.status, second.queueMs, second.processingMs, second.responseMs],
    ["Pass", 110, 120, 230],
  );
  station.latencyMs = 5000;
  acquire(4, 1);
  acquire(5, 1.01);
  assert.equal(station.advance(4, i).status, "Timeout");
  const expired = station.advance(4.01, i);
  assert.equal(expired.status, "Timeout");
  assert.equal(expired.queueMs, 2990);
  assert.equal(station.advance(10, i), undefined);
  assert.equal(station.completed, 5);
  acquire(6, 11);
  station.reset();
  assert.equal(
    station.total +
      station.edge.occupied +
      station.edge.queued +
      station.edge.dropped,
    0,
  );
});

test("profile and hardware timing scale independently from keyed classification", () => {
  const run = (hardware, profile) => {
    const sim = new Simulation(config({ hardware, profile, falseReject: 0.5 }));
    sim.automatic = false;
    sim.runFor(4);
    return sim.inspection.history[0];
  };
  for (const [profile, ms] of [
    ["Fast", 40],
    ["Balanced", 120],
    ["Detailed", 250],
  ]) {
    const first = run("Standard", profile);
    assert.equal(first.processingMs, ms);
    for (const [hardware, speed] of [
      ["Enhanced", 2],
      ["Accelerated", 4],
    ]) {
      const next = run(hardware, profile);
      assert.equal(next.processingMs, ms / speed);
      assert.equal(first.status, next.status);
    }
  }
  const sim = new Simulation(
    layout(JSON.parse(JSON.stringify(productionScenario))),
  );
  sim.runFor(20);
  const report = sim.measurements.snapshot();
  assert.ok(report.inspection.lastMarginSeconds > 0);
  sim.reset();
  sim.runFor(20);
  assert.deepEqual(sim.measurements.snapshot(), report);
});

test("Apply edits a live recipe, defers incompatible changes and preserves tracking and counters", () => {
  const sim = new Simulation(config());
  const port = localOperator(sim);
  sim.runFor(2.4);
  const active = sim.tracking.active[0],
    settings = {
      hz: 35,
      feedSeconds: 1.6,
      spacing: 0.17,
      sensitivity: 0.9,
      profile: "Detailed",
      exposureSeconds: 0.001,
    };
  const send = (variant) =>
    port.send({ type: "recipe", variant, settings, stage: true });
  assert.equal(port.read().recipe.available, true);
  assert.ok(send("Original"));
  assert.equal(sim.tracking.active[0], active);
  assert.equal(port.read().recipe.inspection.profile, "Detailed");
  assert.ok(!("inspectionModel" in port.read().recipe));
  assert.ok(
    !port.send({
      type: "recipe",
      variant: "Original",
      settings: { ...settings, sensitivity: 2 },
    }),
  );
  sim.runFor(0.2);
  assert.equal(sim.inspection.history[0].processingMs, 120);
  assert.ok(send("Orange"));
  sim.runFor(0.2);
  assert.equal(port.read().recipe.active, "Original");
  assert.equal(port.read().recipe.staged, "Orange");
  port.send({ type: "cancelRecipe" });
  assert.equal(port.read().recipe.staged, undefined);
  assert.ok(send("Mint"));
  sim.runFor(18);
  assert.equal(port.read().recipe.active, "Mint");
  assert.equal(sim.state.mechanical.speed, 0);
  assert.equal(sim.tracking.active.length, 0);
  assert.ok(sim.measurements.snapshot().physical.discharged > 0);
  assert.equal(sim.state.outputs.Drive_Enable, false);
});
