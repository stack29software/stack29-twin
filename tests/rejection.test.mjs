import { test } from "node:test";
import assert from "node:assert/strict";
import { dimensions, layout, machine } from "../src/config.ts";
import { Simulation } from "../src/sim/engine.ts";

function line(changes = {}, condition = "Missing barcode") {
  const sim = new Simulation(
    layout({ ...dimensions, defectRate: 0, ...changes }),
  );
  sim.automatic = false;
  sim.production.next = condition;
  assert.ok(sim.introduce());
  return sim;
}
function until(sim, predicate) {
  for (let n = 0; n < 2500; n++) {
    sim.runFor(0.01);
    if (predicate()) return;
  }
  assert.fail(sim.sequence.fault ?? sim.sequence.state);
}
function check(sim) {
  const m = sim.measurements.snapshot();
  assert.equal(
    Object.values(m.inventory).reduce((a, b) => a + b, 0),
    m.physical.introduced,
  );
  assert.equal(m.physical.remaining, sim.state.active);
  assert.equal(
    sim.state.introduced,
    sim.state.active + sim.state.discharged + sim.state.rejected,
  );
  assert.ok(
    Math.abs(
      Object.values(m.timeUse).reduce((a, b) => a + b, 0) - sim.state.time,
    ) < 1e-8,
  );
  return m;
}
test("speed change, stopped contact, physical PE-04, collection and return before restart", () => {
  const sim = line(),
    { station, state: s, sequence: q } = sim;
  const pack = s.products.at(-1);
  until(sim, () => q.state === "RejectScheduled");
  sim.setSpeed(machine.maxSpeed);
  until(sim, () => s.outputs.SV01_Extend);
  assert.ok(Math.abs(q.stopError) <= machine.rejectionTolerance);
  assert.equal(s.inputs.ENC01_Delta, 0);
  assert.equal(s.mechanical.speed, 0);
  sim.runFor(0.03);
  assert.equal(station.fraction, 0);
  until(sim, () => station.transfer);
  assert.equal(station.transfer.product, pack);
  assert.equal(station.transfer.z, station.face + machine.pack[2] / 2);
  assert.equal(check(sim).inventory.beingRejected, 1);
  assert.equal(s.inputs.PE04_RejectConfirmed, false);
  until(sim, () => s.inputs.CY01_Extended);
  assert.ok(station.fraction <= 1);
  assert.equal(s.inputs.PE04_RejectConfirmed, false);
  until(sim, () => s.inputs.PE04_RejectConfirmed);
  assert.equal(check(sim).inventory.inChute, 1);
  assert.ok(
    Math.abs(station.transfer.z - machine.paths[3].z) < machine.pack[2] / 2,
  );
  until(sim, () => s.outputs.Drive_Enable);
  assert.ok(s.inputs.CY01_Retracted);
  sim.runFor(4);
  assert.equal(q.fault, null);
  assert.equal(station.visible[0].product, pack);
  const m = check(sim);
  assert.equal(m.physical.goodDischarged, 6);
  assert.equal(m.physical.defectiveRejected, 1);
  assert.equal(m.physical.incorrectProductRejections, 0);
  assert.equal(m.controller.rejected, 1);
  assert.equal(m.rejection.confirmedCycles, 1);
  assert.ok(m.rejection.averageSeconds > 1 && m.timeUse.rejectionStopped > 0);
  assert.deepEqual(m.pneumatic, {
    extensions: 1,
    retractions: 1,
    completedCycles: 1,
  });
});
test("queued failures survive repeated ramps and conserve mixed production", () => {
  const sim = line({ feedSeconds: 0.3, speed: machine.maxSpeed });
  sim.production.next = "Crushed corner";
  sim.production.consecutive = 3;
  sim.automatic = true;
  until(sim, () => sim.state.introduced === 12);
  sim.automatic = false;
  sim.runFor(35);
  const m = check(sim);
  assert.equal(sim.sequence.fault, null);
  assert.deepEqual(
    sim.station.visible.map((p) => p.product.id),
    [7, 8, 9, 10],
  );
  assert.equal(m.controller.rejectionRequests, 4);
  assert.equal(m.pneumatic.completedCycles, 4);
  assert.equal(m.physical.goodDischarged, 8);
  assert.equal(m.physical.remaining, 0);
});
test("swapped physical packs divert the actual neighbour and expose a false rejection", () => {
  const sim = line();
  sim.automatic = true;
  until(sim, () => sim.sequence.state === "ReadyToReject");
  sim.automatic = false;
  const products = sim.state.products,
    j = products.findIndex((p) => p.id === 7);
  const bad = products[j],
    good = products[j + 1];
  // Disturb the plant after acquisition while leaving the encoder image unchanged.
  [bad.offset, good.offset] = [good.offset, bad.offset];
  [products[j], products[j + 1]] = [good, bad];
  sim.runFor(10);
  const m = check(sim);
  assert.equal(sim.station.visible[0].product, good);
  assert.equal(m.physical.falseRejections, 1);
  assert.equal(m.physical.incorrectProductRejections, 1);
  assert.equal(m.physical.defectiveDischarged, 1);
  assert.equal(m.controller.missedRejectionOpportunities, 1);
  assert.equal(m.controller.rejected, 1);
});
test("masked confirmation never substitutes a cylinder stroke for PE-04", () => {
  const sim = line();
  sim.station.maskConfirmation = true;
  sim.runFor(15);
  assert.equal(sim.sequence.fault, "Missing reject confirmation");
  const m = check(sim);
  assert.equal(m.rejection.unconfirmedCycles, 1);
  assert.equal(m.controller.rejected, 0);
  assert.equal(m.inventory.inBin, 1);
  assert.ok(sim.state.outputs.StackLight_Red);
});
test("pressure, guard and service faults require acknowledgement, resolution, reset and start", () => {
  for (const key of ["pressure", "guardClosed", "full"]) {
    const sim = line({ binCapacity: 1, binServiceSeconds: 1 });
    const { sequence: q, station, state: s } = sim;
    if (key !== "full") station[key] = false;
    until(sim, () => q.fault);
    sim.runFor(2);
    assert.ok(!s.mechanical.running);
    const cmd = (c) => {
      sim.command(c);
      sim.runFor(0.01);
    };
    cmd("acknowledgeFault");
    cmd("resetFault");
    cmd("start");
    assert.ok(q.acknowledged && q.fault && !s.outputs.Drive_Enable);
    if (key === "full") {
      assert.ok(s.inputs.PE05_BinFull && station.empty());
      sim.runFor(1);
      const m = check(sim);
      assert.equal(m.inventory.removed, 1);
      assert.equal(m.physical.defectiveRejected, 1);
      assert.ok(Math.abs(m.timeUse.binService - 1) < 1e-8);
    } else station[key] = true;
    cmd("resetFault");
    assert.equal(q.fault, null);
    assert.equal(s.outputs.Drive_Enable, false);
    cmd("start");
    assert.ok(s.outputs.Drive_Enable);
  }
});
test("movement loss, missed inspection and an out-of-position stop latch faults", () => {
  for (const extend of [true, false]) {
    const sim = line();
    if (!extend) until(sim, () => sim.sequence.state === "Retracting");
    sim.station.stuck = true;
    sim.runFor(15);
    assert.equal(
      sim.sequence.fault,
      extend ? "Cylinder extension timeout" : "Cylinder retraction timeout",
    );
    assert.equal(sim.state.outputs.Drive_Enable, false);
  }
  const missing = line({ inspectionMs: 4000 });
  missing.runFor(9);
  assert.match(missing.sequence.fault, /inspection/);
  assert.equal(missing.tracking.counts.accepted, 0);
  const inaccurate = line({ rejectionTolerance: 0.000001 });
  inaccurate.runFor(12);
  assert.equal(
    inaccurate.sequence.fault,
    "Rejection position outside tolerance",
  );
  assert.equal(inaccurate.station.collected, 0);
});
