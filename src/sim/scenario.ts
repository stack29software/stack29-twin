import { machine, productionScenario, layout } from "../config.ts";
import type { Simulation } from "./engine.ts";
import { defects } from "./quality.ts";
import { recipeError } from "./operator.ts";
import { assumptions } from "./finance.ts";

const {
  speed,
  feedSeconds,
  spacing,
  sku,
  accelerationSeconds,
  decelerationSeconds,
  inspectionModel,
  simulationSeed,
  defectRate,
  feedJitterSeconds,
  binServiceSeconds,
  defectSeed,
  rejectNoRead,
  ...fixed
} = productionScenario;
const {
  sensitivity,
  exposureSeconds,
  profile,
  hardware,
  illumination,
  minSeverity,
  alignmentRange,
  ...vision
} = inspectionModel;
export const baseline = {
  name: "Standard shift",
  version: 1 as const,
  fixed: { ...fixed, vision, rejectNoRead: true, startEmpty: true },
  external: {
    seconds: 28800,
    seed: defectSeed ?? simulationSeed,
    defectRate,
    weights: defects.map(() => 1),
    feedJitterSeconds,
    illumination,
    minSeverity,
    alignmentRange,
    binServiceSeconds,
    supplyInterval: 0,
    routineEvery: 7200,
    routineSeconds: 60,
    limits: {
      maxEscape: 0.005,
      maxUnverified: 0,
      minCoverage: 0.98,
      minGoodPerHour: 1200,
      maxDowntime: 0.25,
    },
  },
  operating: {
    hz: speed / machine.metresPerHz,
    feedSeconds,
    spacing,
    sku,
    accelerationSeconds,
    decelerationSeconds,
    sensitivity,
    exposureSeconds,
    profile,
    hardware,
  },
  financial: assumptions,
};
export type Scenario = typeof baseline;
export const presets = [
  "Baseline",
  "Higher throughput",
  "Quality focused",
  "Reduced capacity",
  "Hardware upgrade",
  "Current settings",
] as const;
export function scenario(
  preset: (typeof presets)[number],
  seconds = 28800,
  seed = baseline.external.seed,
  sim?: Simulation,
): Scenario {
  const s = structuredClone(baseline);
  s.name = preset;
  Object.assign(s.external, { seconds, seed });
  const o = s.operating;
  switch (preset) {
    case "Higher throughput":
      o.hz = 43;
      o.feedSeconds = 1.1;
      break;
    case "Quality focused":
      o.sensitivity = 0.9;
      o.profile = "Detailed";
      break;
    case "Hardware upgrade":
      o.hardware = "Enhanced";
      break;
    case "Reduced capacity":
      s.fixed.vision.devices.Standard.speed = 0.1;
      o.feedSeconds = 1.05;
      break;
    case "Current settings": {
      if (!sim) throw Error("No machine selected");
      const d = sim.config,
        c = d.inspectionModel;
      s.operating = {
        hz: sim.requests.speed / d.metresPerHz,
        feedSeconds: d.feedSeconds,
        spacing: d.spacing,
        sku: d.sku,
        accelerationSeconds: d.accelerationSeconds,
        decelerationSeconds: d.decelerationSeconds,
        sensitivity: c.sensitivity,
        exposureSeconds: c.exposureSeconds,
        profile: c.profile,
        hardware: c.hardware,
      };
    }
  }
  return s;
}

export function shiftLayout(s: Scenario) {
  const e = s.external,
    o = s.operating,
    { vision, ...d } = s.fixed;
  const {
    hz,
    sku,
    feedSeconds,
    spacing,
    accelerationSeconds,
    decelerationSeconds,
    hardware,
    profile,
    sensitivity,
    exposureSeconds,
  } = o;
  const { seed, illumination, minSeverity, alignmentRange, weights } = e;
  if (
    s.version !== 1 ||
    !Number.isSafeInteger(e.seconds) ||
    e.seconds <= 0 ||
    !(d.stepSeconds > 0) ||
    !Number.isSafeInteger(e.seconds / d.stepSeconds) ||
    ![e.routineSeconds, e.routineEvery, e.supplyInterval, ...weights].every(
      (n) => Number.isFinite(n) && n >= 0,
    ) ||
    weights.length !== defects.length ||
    !weights.some((n) => n > 0)
  )
    throw Error("Invalid duration, service policy or defect weights");
  const g = layout({
    ...d,
    speed: 0,
    sku,
    feedSeconds: Math.max(feedSeconds, e.supplyInterval),
    spacing,
    accelerationSeconds,
    decelerationSeconds,
    simulationSeed: seed,
    defectSeed: seed,
    defectRate: e.defectRate,
    feedJitterSeconds: e.feedJitterSeconds,
    binServiceSeconds: e.binServiceSeconds,
    inspectionModel: {
      ...vision,
      hardware,
      profile,
      sensitivity,
      exposureSeconds,
      illumination,
      minSeverity,
      alignmentRange,
    },
  });
  const l = g.operatorLimits;
  const error = recipeError(o, l, g.pack[0], g.metresPerHz, g.limitHz, g.minHz);
  if (error) throw Error(error);
  if (
    ![accelerationSeconds, decelerationSeconds].every(
      (n) => n >= l.rampMin && n <= l.rampMax,
    )
  )
    throw Error("Ramp outside permitted limits");
  g.speed = hz * g.metresPerHz;
  g.defaultHz = hz;
  g.tracking.expectedPitch = Math.max(
    g.tracking.minPitch,
    g.speed * g.feedSeconds,
  );
  return g;
}
