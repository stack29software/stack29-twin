import type { MechanicalState } from "./mechanics.ts";
import type { Layout } from "../config.ts";

// Illustrative auxiliary readings, updated on the plant clock. No drive sizing data.
export class Services {
  controlTrip = false;
  driveTrip = false;
  visionTrip = false;
  encoderConnected = true;
  cameraConnected = true;
  temperature = 22;
  load = 0;
  current = 0;

  advance(d: Layout, m: MechanicalState, packs: number) {
    const accelerating =
      (Math.max(0, m.acceleration) * d.accelerationSeconds) / d.maxSpeed;
    this.load =
      m.enabled && m.running
        ? Math.min(
            1,
            0.23 +
              (0.26 * m.actualHz) / d.limitHz +
              (0.12 * packs) / d.maxProducts +
              0.36 * accelerating,
          )
        : 0;
    this.current = m.enabled ? 0.38 + 1.9 * this.load : 0;
    const equilibrium = 22 + 54 * (this.current / 2.28) ** 2;
    this.temperature +=
      (equilibrium - this.temperature) * (1 - Math.exp(-d.stepSeconds / 95));
  }
}
