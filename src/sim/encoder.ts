import type { Layout } from "../config.ts";
import type { ControllerInputs } from "./io.ts";

// Unsigned 32-bit hardware counter. Each sampled displacement must be smaller
// than half a revolution of the counter (2^31 counts) in either direction.
export const countDelta = (now: number, previous: number) =>
  (now - previous) | 0;
export const wrapCount = (n: number) => n >>> 0;

export class Encoder {
  private readonly spec: Layout["encoder"];
  private previousAngle = 0;
  private fraction = 0;
  private samples = new Int32Array(12);
  private cursor = 0;
  private size = 0;
  private sum = 0;
  private recent = 0;
  count = 0;
  delta = 0;
  direction = 0;
  speed = 0;
  distance = 0;
  valid = true;
  constructor(spec: Layout["encoder"]) {
    this.spec = spec;
  }
  reset(shaftAngle = 0, raw = 0) {
    this.previousAngle = shaftAngle;
    this.count = wrapCount(raw);
    this.delta =
      this.direction =
      this.speed =
      this.distance =
      this.fraction =
        0;
    this.cursor = this.size = this.sum = this.recent = 0;
    this.samples.fill(0);
    this.valid = true;
  }
  update(shaftAngle: number, dt: number) {
    const spec = this.spec;
    // A clockwise turn on the +Z return shaft moves the upper run towards +X.
    const ticks =
      ((this.previousAngle - shaftAngle) * spec.countsPerRev) / (2 * Math.PI) +
      this.fraction;
    this.valid = Number.isFinite(ticks) && Math.abs(ticks) < 2 ** 31 && dt > 0;
    if (!this.valid) {
      this.delta = this.direction = this.speed = 0;
      return;
    }
    this.previousAngle = shaftAngle;
    const whole = Math.trunc(ticks + Math.sign(ticks) * 1e-9);
    this.fraction = ticks - whole;
    this.delta = whole * spec.direction || 0;
    this.count = wrapCount(this.count + this.delta);
    this.direction = Math.sign(this.delta);
    this.distance += whole * spec.metresPerCount;
    // Two adjacent six-scan averages extrapolate the end velocity of a
    // linear ramp. This reduces count jitter without a half-window delay.
    const k = this.cursor;
    this.sum += whole - this.samples[k];
    this.recent += whole - this.samples[(k + 6) % 12];
    this.samples[k] = whole;
    this.cursor = (k + 1) % 12;
    this.size = Math.min(12, this.size + 1);
    const rate =
      this.size < 12
        ? this.sum / this.size
        : (2 * this.recent - 0.5 * this.sum) / 6;
    this.speed = whole ? (Math.max(0, rate) * spec.metresPerCount) / dt : 0;
  }
  latch(edgeTime: number | null, time: number, dt: number) {
    if (edgeTime === null) return null;
    return wrapCount(
      this.count -
        Math.round(
          this.delta * Math.min(1, Math.max(0, (time - edgeTime) / dt)),
        ),
    );
  }
  publish(image: ControllerInputs) {
    image.ENC01_Count = this.count;
    image.ENC01_Delta = this.delta;
    image.ENC01_Direction = this.direction;
    image.ENC01_Speed = this.speed;
    image.ENC01_Valid = this.valid;
  }
}
