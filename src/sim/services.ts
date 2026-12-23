import type { MechanicalState } from "./mechanics.ts";
import type { ControllerInputs } from "./io.ts";
import type { Layout } from "../config.ts";

export type RelayStatus = "Off" | "Tripped" | "Reset required" | "Ready";

// Sampled on the simulation clock. A restored input alone cannot re-energise
// a dropped output. Both controllers already enforce the fault reset sequence.
export class SafetyRelays {
  private stopDropped = false;
  private guardDropped = false;
  private resetEligible = false;

  sample(i: ControllerInputs, acknowledgedFault: boolean) {
    this.stopDropped ||= !i.QS01_Power || i.ES01_Latched;
    this.guardDropped ||= !i.QS01_Power || !i.GS01_GuardClosed;
    this.resetEligible =
      acknowledgedFault &&
      i.QS01_Power &&
      !i.ES01_Latched &&
      i.GS01_GuardClosed;
  }

  afterScan(faultCleared: boolean) {
    if (this.resetEligible && faultCleared) {
      this.stopDropped = false;
      this.guardDropped = false;
    }
  }

  status(
    id: "SR-01" | "SR-02",
    i: ControllerInputs,
    guardClosed: boolean,
  ): RelayStatus {
    if (!i.QS01_Power) return "Off";
    if (id === "SR-01" ? i.ES01_Latched : !guardClosed) return "Tripped";
    return (id === "SR-01" ? this.stopDropped : this.guardDropped)
      ? "Reset required"
      : "Ready";
  }
}

// Illustrative auxiliary readings, updated on the plant clock. No drive sizing data.
export class Services {
  readonly relays = new SafetyRelays();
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
