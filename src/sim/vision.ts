import { jitter, defects, type Defect } from "./quality.ts";

export const modes = ["Ideal", "Probabilistic", "Condition-dependent"] as const;
export const profiles = ["Fast", "Balanced", "Detailed"] as const;
export const hardware = ["Standard", "Enhanced", "Accelerated"] as const;
export type Profile = (typeof profiles)[number];
export interface VisionSettings {
  profile: Profile;
  exposureSeconds: number;
  sensitivity: number;
}
export interface VisionModel extends VisionSettings {
  version: 1;
  mode: (typeof modes)[number];
  hardware: (typeof hardware)[number];
  devices: Record<
    (typeof hardware)[number],
    { speed: number; workers: number }
  >;
  algorithms: Record<Profile, { ms: number; gain: number }>;
  features: Record<
    Defect,
    { detection: number; blurLimit: number; difficulty: number }
  >;
  queueCapacity: number;
  variation: number;
  falseReject: number;
  noRead: number;
  error: number;
  illumination: number;
  referenceSeconds: number;
  curves: {
    under: number;
    over: number;
    blurLoss: number;
    alignmentLimit: number;
    alignmentLoss: number;
    severityLoss: number;
    sensitivityGain: number;
    referenceSensitivity: number;
    falseRejectSlope: number;
    maxDetection: number;
    qualityNoRead: number;
    qualityFalseReject: number;
  };
  alignmentRange: number;
  minSeverity: number;
}

// Illustrative scenario inputs. Lengths in metres, light and sensitivity as ratios.
export const visionDefaults: VisionModel = {
  version: 1,
  mode: "Ideal",
  profile: "Balanced",
  hardware: "Standard",
  exposureSeconds: 0.002,
  referenceSeconds: 0.002,
  illumination: 1,
  sensitivity: 0.75,
  devices: {
    Standard: { speed: 1, workers: 1 },
    Enhanced: { speed: 2, workers: 2 },
    Accelerated: { speed: 4, workers: 2 },
  },
  algorithms: {
    Fast: { ms: 40, gain: -0.12 },
    Balanced: { ms: 120, gain: 0 },
    Detailed: { ms: 250, gain: 0.06 },
  },
  queueCapacity: 4,
  variation: 0.1,
  falseReject: 0.005,
  noRead: 0.001,
  error: 0,
  alignmentRange: 0.004,
  minSeverity: 0.5,
  features: {
    "Missing label": { detection: 0.999, blurLimit: 0.004, difficulty: 0.05 },
    "Incorrect variant": {
      detection: 0.995,
      blurLimit: 0.003,
      difficulty: 0.1,
    },
    "Missing barcode": { detection: 0.998, blurLimit: 0.002, difficulty: 0.1 },
    "Incorrect barcode": {
      detection: 0.992,
      blurLimit: 0.0006,
      difficulty: 0.5,
    },
    "Missing batch": { detection: 0.99, blurLimit: 0.0005, difficulty: 0.4 },
    "Misaligned label": { detection: 0.97, blurLimit: 0.001, difficulty: 0.65 },
    "Damaged packaging": {
      detection: 0.94,
      blurLimit: 0.0012,
      difficulty: 0.85,
    },
    "Crushed corner": { detection: 0.85, blurLimit: 0.0015, difficulty: 1 },
  },
  curves: {
    under: 0.65,
    over: 0.25,
    blurLoss: 0.12,
    alignmentLimit: 0.003,
    alignmentLoss: 0.08,
    severityLoss: 0.18,
    sensitivityGain: 0.28,
    referenceSensitivity: 0.75,
    falseRejectSlope: 3,
    maxDetection: 0.9999,
    qualityNoRead: 0.06,
    qualityFalseReject: 0.04,
  },
};

export function validSettings(c: VisionSettings) {
  return (
    profiles.includes(c.profile) &&
    Number.isFinite(c.exposureSeconds) &&
    c.exposureSeconds >= 0.0001 &&
    c.exposureSeconds <= 0.01 &&
    Number.isFinite(c.sensitivity) &&
    c.sensitivity >= 0 &&
    c.sensitivity <= 1
  );
}
export function validateModel(c: VisionModel) {
  const unit = (x: number) => Number.isFinite(x) && x >= 0 && x <= 1;
  const positive = (x: number) => Number.isFinite(x) && x > 0;
  if (
    c.version !== 1 ||
    !modes.includes(c.mode) ||
    !hardware.includes(c.hardware) ||
    !validSettings(c) ||
    !Number.isSafeInteger(c.queueCapacity) ||
    c.queueCapacity < 0 ||
    ![
      c.falseReject,
      c.noRead,
      c.error,
      c.variation,
      c.curves.maxDetection,
      c.curves.referenceSensitivity,
      c.minSeverity,
    ].every(unit) ||
    c.curves.maxDetection >= 1 ||
    !positive(c.referenceSeconds) ||
    !positive(c.curves.alignmentLimit) ||
    ![c.illumination, c.alignmentRange, ...Object.values(c.curves)].every(
      (x) => Number.isFinite(x) && x >= 0,
    ) ||
    !hardware.every(
      (h) =>
        Number.isSafeInteger(c.devices[h].workers) &&
        c.devices[h].workers >= 1 &&
        positive(c.devices[h].speed),
    ) ||
    !profiles.every(
      (p) =>
        Number.isFinite(c.algorithms[p].ms) &&
        c.algorithms[p].ms >= 0 &&
        Number.isFinite(c.algorithms[p].gain),
    ) ||
    !defects.every((key) => {
      const f = c.features[key];
      return (
        f && unit(f.detection) && unit(f.difficulty) && positive(f.blurLimit)
      );
    })
  )
    throw Error("Invalid simulated vision configuration");
}

export function motionBlur(speed: number, seconds: number, acceleration = 0) {
  // Exposure ends at acquisition. Integrate backwards, truncating at standstill.
  const v = Math.abs(speed);
  const dt = acceleration > 0 ? Math.min(seconds, v / acceleration) : seconds;
  return v * dt - (acceleration * dt * dt) / 2;
}
export interface Observation {
  serial: number;
  speed: number;
  blur: number;
  alignment: number;
  severity: number;
}
const clamp = (n: number) => Math.min(1, Math.max(0, n));
export function probabilities(
  c: VisionModel,
  defect: Defect | null,
  image: Observation,
) {
  const light = (c.illumination * c.exposureSeconds) / c.referenceSeconds;
  if (c.mode === "Ideal")
    return { detection: 1, falseReject: 0, noRead: 0, error: 0, light };
  const f = c.features[defect ?? "Incorrect barcode"];
  if (c.mode === "Probabilistic")
    return {
      detection: clamp(
        f.detection + c.algorithms[c.profile].gain * f.difficulty,
      ),
      falseReject: c.falseReject,
      noRead: c.noRead,
      error: c.error,
      light,
    };
  const a = c.curves;
  const exposureLoss = light < 1 ? (1 - light) * a.under : (light - 1) * a.over;
  const alignmentLoss =
    Math.max(0, Math.abs(image.alignment) / a.alignmentLimit - 1) *
    a.alignmentLoss;
  const blurLoss = Math.max(0, image.blur / f.blurLimit - 1) * a.blurLoss;
  const loss = clamp(exposureLoss + alignmentLoss + blurLoss);
  const offset = c.sensitivity - a.referenceSensitivity;
  const gain =
    c.algorithms[c.profile].gain +
    offset * a.sensitivityGain -
    (1 - image.severity) * a.severityLoss;
  const detection =
    Math.min(a.maxDetection, clamp(f.detection + gain * f.difficulty)) *
    (1 - loss);
  return {
    light,
    detection,
    falseReject: clamp(
      c.falseReject * Math.max(0, 1 + offset * a.falseRejectSlope) +
        loss * a.qualityFalseReject,
    ),
    noRead: clamp(c.noRead + loss * a.qualityNoRead),
    error: c.error,
  };
}

export function outcome(
  c: VisionModel,
  defect: Defect | null,
  image: Observation,
  seed: number,
) {
  const p = probabilities(c, defect, image);
  const draw = (stream: "error" | "read" | "classify") =>
    0.5 + jitter(seed, stream, image.serial, 0.5);
  if (draw("error") < p.error) return "Error";
  if (draw("read") < p.noRead) return "No read";
  return draw("classify") < (defect ? p.detection : p.falseReject)
    ? "Fail"
    : "Pass";
}
