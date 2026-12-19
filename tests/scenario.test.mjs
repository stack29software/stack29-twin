import { test } from "node:test";
import assert from "node:assert/strict";
import { dimensions, layout } from "../src/config.ts";
import { Simulation } from "../src/sim/engine.ts";
import { localController } from "../src/sim/io.ts";

const scenario = {
  ...dimensions,
  simulationSeed: 417,
  feedJitterSeconds: 0.14,
  inspectionJitterMs: 55,
  defectRate: 0.35,
};

test("a JSON scenario replays the same scans headless, frame by frame and after reset", () => {
  const sim = new Simulation(layout(JSON.parse(JSON.stringify(scenario))));
  const results = () => [
    sim.measurements.snapshot(),
    sim.state,
    sim.tracking.history,
    sim.inspection.history,
  ];
  assert.equal(sim.runFor(40), 4000);
  const expected = structuredClone(results());
  const [{ physical, controller, inspection, recent }] = expected;
  assert.equal(
    physical.introduced,
    physical.discharged + physical.collected + sim.state.active,
  );
  assert.equal(
    physical.discharged,
    physical.goodDischarged + physical.defectiveDischarged,
  );
  assert.equal(controller.missedRejectionOpportunities, 0);
  assert.ok(controller.rejected > 0);
  assert.equal(inspection.incorrectDecisions, 0);
  assert.equal(recent.length, 64);
  sim.resetCounts();
  sim.inspection.resetStats();
  assert.deepEqual(sim.measurements.snapshot(), expected[0]);
  sim.reset();
  for (let n = 0; n < 400; n++) sim.advance(0.1);
  assert.deepEqual(structuredClone(results()), expected);
});

test("a replacement drive controller sees only process I/O and preserves the defect sequence", () => {
  let scans = 0;
  const strategy = {
    reset() {
      scans = 0;
    },
    scan(i, r, o) {
      if (scans === 0) {
        assert.equal(arguments.length, 3);
        assert.deepEqual(Object.keys(r).sort(), ["command", "speed"]);
        assert.ok(
          Object.keys(i).every((key) =>
            /^(PE0[12345]|Bin|SB0[123]|SA01|ES01|QS01|CY01|GS01|PS01|ENC01|Inspection|Drive)_/.test(
              key,
            ),
          ),
        );
        assert.ok(
          Object.keys(o).every((key) =>
            /^(Drive|Feed|CAM01|StackLight|SV01)_/.test(key),
          ),
        );
      }
      assert.ok(
        Object.values(i).every((v) => v === null || typeof v !== "object"),
      );
      if (!i.Inspection_ResultAvailable)
        assert.equal(i.Inspection_Defect, null);
      scans++;
      const command =
        scans === 301 ? "stop" : scans === 501 ? "start" : r.command;
      return localController.scan(i, { ...r, command }, o);
    },
  };
  const baseline = new Simulation(layout(scenario), localController);
  const sim = new Simulation(
    layout({ ...scenario, inspectionJitterMs: 0 }),
    strategy,
  );
  const sequence = (s) =>
    s.measurements
      .snapshot()
      .recent.filter((e) => e.type === "introduced")
      .map((e) => e.defective);
  baseline.runFor(16);
  sim.runFor(16);
  const motion = sim.measurements.snapshot().motion;
  assert.equal(motion.starts, 1);
  assert.equal(motion.stops, 1);
  assert.ok(motion.stationarySeconds > 0);
  assert.equal(motion.runningSeconds + motion.stationarySeconds, 16);
  assert.ok(sequence(sim).length > 6);
  assert.deepEqual(
    sequence(sim),
    sequence(baseline).slice(0, sequence(sim).length),
  );
  sim.reset();
  assert.equal(scans, 1);
});

test("a false pass changes controller acceptance without making any discharged pack good", () => {
  const provider = {
    reset() {},
    submit(r, reply) {
      reply({
        id: r.id,
        correlationId: r.correlationId,
        productRef: r.productRef,
        recipeId: r.recipe.id,
        triggerTime: r.triggerTime,
        acquiredAt: r.acquiredAt,
        resultTime: r.acquiredAt,
        processingMs: 0,
        status: "Pass",
        defect: null,
        expected: "OK",
        observed: "OK",
      });
    },
  };
  const sim = new Simulation(
    layout({ ...dimensions, defectRate: 1 }),
    localController,
    provider,
  );
  sim.automatic = false;
  sim.runFor(12);
  const { inspection, controller, physical } = sim.measurements.snapshot();
  assert.equal(inspection.falsePasses, 1);
  assert.equal(controller.accepted, 1);
  assert.equal(physical.goodDischarged, 0);
  assert.equal(physical.escapedInspection, 6);
  assert.equal(physical.confirmedRejected, 0);
});
