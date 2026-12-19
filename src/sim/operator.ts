import type {
  ControllerInputs,
  ControllerOutputs,
  OperatingState,
} from "./io.ts";
import type { DriveFeedback } from "./mechanics.ts";
import type { Simulation } from "./engine.ts";

export type OperatorCommand =
  | { type: "start" | "stop" | "resetProduction" }
  | { type: "setFrequency"; hz: number }
  | { type: "acknowledge"; id: number };

export interface OperatorSetpoints {
  requestedHz: number;
  acceptedHz: number;
  minHz: number;
  maxHz: number;
}
export interface ProductionInfo {
  infeed: number;
  outfeed: number;
  perMinute: number | null;
  operating: number;
  run: number;
  sinceOutfeed: number | null;
}
export interface AlarmInfo {
  id: number;
  equipment: string;
  description: string;
  raised: number;
  acknowledged: number | null;
  returned: number | null;
}
export interface TrendPoint {
  time: number;
  reference: number;
  actual: number;
}
export interface ControllerStatus {
  inputs: ControllerInputs;
  outputs: ControllerOutputs;
  drive: DriveFeedback;
  setpoint: OperatorSetpoints;
  mode: OperatingState | "Faulted";
  time: number;
  production: ProductionInfo;
  alarms: AlarmInfo[];
  trend: TrendPoint[];
  accel: number;
  decel: number;
  productionEnabled: boolean;
  paused: boolean;
  pending: string | null;
}
export interface OperatorPort {
  read(): ControllerStatus;
  send(request: OperatorCommand): boolean;
}

export class AlarmHistory {
  events: AlarmInfo[] = [];
  private serial = 0;
  private active?: AlarmInfo;
  sample(fault: boolean, time: number) {
    if (fault && !this.active) {
      this.active = {
        id: ++this.serial,
        equipment: "VFD-01",
        description: "Drive fault",
        raised: time,
        acknowledged: null,
        returned: null,
      };
      this.events.unshift(this.active);
      if (this.events.length > 32) this.events.pop();
    } else if (!fault && this.active) {
      this.active.returned = time;
      this.active = undefined;
    }
  }
  acknowledge(id: number, time: number) {
    const event = this.events.find((e) => e.id === id);
    if (event && event.acknowledged === null) event.acknowledged = time;
  }
}

// Sample controller-visible signals every scan, independent of display refresh.
export class ProcessHistory {
  alarms = new AlarmHistory();
  readonly production: ProductionInfo = {
    infeed: 0,
    outfeed: 0,
    perMinute: null,
    run: 0,
    operating: 0,
    sinceOutfeed: null,
  };
  private prevIn: boolean;
  private prevOut: boolean;
  private start = 0;
  private last: number | null = null;
  private exits: number[] = [];
  private ring: TrendPoint[] = Array.from({ length: 151 }, () => ({
    time: 0,
    reference: 0,
    actual: 0,
  }));
  private cursor = 0;
  private size = 0;
  private next = 0;
  constructor(i: ControllerInputs) {
    this.prevIn = i.PE01_Detected;
    this.prevOut = i.PE02_Detected;
  }
  resetCounts(time: number) {
    this.start = time;
    this.exits.length = 0;
    this.production.infeed = this.production.outfeed = 0;
    this.production.perMinute = null;
  }
  scan(i: ControllerInputs, drive: DriveFeedback, time: number, dt: number) {
    const p = this.production;
    if (!this.prevIn && i.PE01_Detected) p.infeed++;
    if (!this.prevOut && i.PE02_Detected) {
      p.outfeed++;
      this.last = time;
      this.exits.push(time);
    }
    this.prevIn = i.PE01_Detected;
    this.prevOut = i.PE02_Detected;
    p.sinceOutfeed = this.last === null ? null : time - this.last;
    while (this.exits.length && this.exits[0] <= time - 60) this.exits.shift();
    const window = Math.min(60, time - this.start);
    p.perMinute = !i.Drive_Running
      ? 0
      : window < 5
        ? null
        : (this.exits.length * 60) / window;
    if (i.Drive_Running) {
      p.run += dt;
      p.operating += dt;
    } else p.run = 0;
    this.alarms.sample(drive.fault, time);
    if (time + 1e-9 >= this.next) {
      const slot = this.ring[this.cursor];
      slot.time = time;
      slot.actual = drive.actualHz;
      slot.reference = drive.referenceHz;
      this.cursor = (this.cursor + 1) % this.ring.length;
      this.size = Math.min(this.ring.length, this.size + 1);
      this.next = (Math.floor(time * 5 + 1e-8) + 1) / 5;
    }
  }
  trend() {
    return Array.from({ length: this.size }, (_, i) => ({
      ...this.ring[
        (this.cursor - this.size + i + this.ring.length) % this.ring.length
      ],
    }));
  }
}

// Only this local adapter knows where the process image comes from. The HMI
// receives copies, including a whitelist of feedback fields rather than the plant.
export function localOperator(sim: Simulation): OperatorPort {
  return {
    send(request) {
      if (request.type === "setFrequency")
        return sim.requestFrequency(request.hz);
      if (request.type === "acknowledge") sim.acknowledge(request.id);
      else if (request.type === "resetProduction") sim.resetProduction();
      else sim.command(request.type);
      return true;
    },
    read() {
      const { inputs, outputs, mechanical: m, time, mode } = sim.state;
      const d = sim.config;
      const {
        enabled,
        ready,
        running,
        fault,
        referenceHz,
        actualHz,
        motorRPM,
      } = m;
      return {
        time,
        mode: fault ? "Faulted" : mode,
        inputs: { ...inputs },
        outputs: { ...outputs },
        drive: {
          enabled,
          ready,
          running,
          fault,
          referenceHz,
          actualHz,
          motorRPM,
        },
        setpoint: {
          minHz: d.minHz,
          maxHz: d.limitHz,
          acceptedHz: sim.acceptedHz,
          requestedHz: sim.requests.speed / d.metresPerHz,
        },
        accel: d.accelerationSeconds,
        decel: d.decelerationSeconds,
        productionEnabled: sim.sequence.rejecting
          ? sim.sequence.enabled
          : outputs.Drive_Enable,
        paused: sim.status !== "Running",
        production: { ...sim.history.production },
        alarms: sim.history.alarms.events.map((e) => ({ ...e })),
        trend: sim.history.trend(),
        pending: sim.requests.command,
      };
    },
  };
}
