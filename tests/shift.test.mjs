import test from "node:test";
import assert from "node:assert/strict";
import { scenario } from "../src/sim/scenario.ts";
import { evaluate, eligibility } from "../src/sim/shift.ts";
import { compare } from "../src/sim/compare.ts";
import { finance, investment } from "../src/sim/finance.ts";
import { Simulation } from "../src/sim/engine.ts";

test("pence, activity allowances, incident losses and no downtime surcharge", () => {
  const m = {
    physical: {
      goodDischarged: 100,
      collected: 3,
      defectiveDischarged: 1,
      remaining: 7,
    },
    motion: { starts: 4 },
    pneumatic: { extensions: 3 },
    timeUse: { fault: 3000 },
  };
  const f = finance(m, 60, "Standard");
  assert.deepEqual(f, {
    gross: 1500,
    waste: 105,
    quality: 5000,
    conveyor: 8,
    pneumatic: 3,
    labour: 100,
    contribution: -3716,
    net: -3716,
    operating: 0,
    annual: 0,
    capital: 0,
  });
  m.physical.defectiveDischarged = 0;
  const gain = finance(m, 60, "Standard");
  assert.equal(gain.net, 1284);
  assert.equal(investment(f, gain, 250).roiPercent, null);
  const upgrade = finance(m, 60, "Enhanced");
  assert.equal(upgrade.net, 1224);
  assert.deepEqual(investment(gain, upgrade, 250), {
    capital: 150000,
    annualCost: 15000,
    additional: 0,
    annualGross: 0,
    annualNet: -15000,
    firstYear: -165000,
    threeYears: -195000,
    paybackMonths: null,
    roiPercent: -110,
  });
  const positive = investment(f, upgrade, 250);
  assert.equal(positive.annualNet, 1235000);
  assert.equal(positive.paybackMonths, (12 * 150000) / 1235000);
});

test("repeatable isolated shifts, eligibility, cutoff and common comparison assumptions", () => {
  const sim = new Simulation();
  sim.runFor(1);
  const snapshot = () =>
    JSON.stringify([sim.state, sim.config, sim.measurements.snapshot()]);
  const before = snapshot();
  const b = evaluate(scenario("Baseline", 600)),
    p = evaluate(scenario("Current settings", 600, 2901, sim));
  assert.equal(snapshot(), before);
  assert.deepEqual(p.metrics, b.metrics);
  assert.deepEqual(b.failures, []);
  assert.ok(b.metrics.physical.remaining > 0);
  assert.equal(b.money.gross, b.metrics.physical.goodDischarged * 15);
  const c = compare(b, p);
  assert.ok(
    c.changes.every(
      (r) => r.delta === 0 && (r.percent === null || r.percent === 0),
    ),
  );
  assert.equal(c.investment.annualNet, 0);
  const upgrade = compare(b, evaluate(scenario("Hardware upgrade", 600)));
  assert.equal(upgrade.investment.annualNet, -15000);
  assert.equal(upgrade.investment.paybackMonths, null);
  p.scenario.financial.good++;
  assert.throws(() => compare(b, p));
  const m = structuredClone(b.metrics);
  m.physical.remaining++;
  m.physical.unverifiedDischarged++;
  m.quality.coverage = 0;
  m.motion.totalSeconds--;
  const failures = eligibility(m, b.scenario.external, "Drive fault");
  for (const reason of [
    "Inventory mismatch",
    "Unverified dispatch",
    "Insufficient inspection coverage",
    "Incomplete shift",
    "Drive fault",
  ])
    assert.ok(failures.includes(reason));
});
test("service interruptions consume shift time and unrecoverable congestion remains visible", () => {
  const s = scenario("Baseline", 120);
  s.fixed.binCapacity = 1;
  s.external.defectRate = 0.15;
  s.external.routineEvery = 45;
  s.external.routineSeconds = 4;
  const r = evaluate(s);
  assert.ok(r.performance.binServices > 0 && r.performance.routines > 0);
  assert.ok(r.metrics.timeUse.binService > 0);
  assert.ok(
    Math.abs(Object.values(r.metrics.timeUse).reduce((a, b) => a + b) - 120) <
      1e-7,
  );
  assert.equal(r.fault, null);
  const constrained = scenario("Reduced capacity", 60);
  constrained.fixed.inspectionTimeoutMs = 1500;
  const stalled = evaluate(constrained);
  assert.ok(stalled.performance.peakQueue > 0);
  assert.ok(stalled.fault && !stalled.eligible);
  assert.ok(stalled.metrics.timeUse.fault > 0);
  assert.equal(stalled.metrics.motion.totalSeconds, 60);
});
