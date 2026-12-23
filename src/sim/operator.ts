import {
  validSettings,
  visionDefaults,
  type VisionSettings,
} from "./vision.ts";
import type { Layout, Variant, ProductDefinition } from "../config.ts";
import type { CabinetDevice, ManualAction } from "./io.ts";
import type { RejectSequence } from "./sequence.ts";
import type { ProductTracker } from "./tracking.ts";
import type { InspectionResult } from "./inspection.ts";
import type {
  ControllerInputs,
  ControllerOutputs,
  OperatingState,
} from "./io.ts";
import type { DriveFeedback } from "./mechanics.ts";
import type { Simulation } from "./engine.ts";

export interface RecipeSettings extends Partial<VisionSettings> {
  hz: number;
  feedSeconds: number;
  spacing: number;
}
export function recipeError(
  v: RecipeSettings,
  l: Layout["operatorLimits"],
  length: number,
  metresPerHz: number,
  maxHz: number,
  minHz: number,
) {
  if (!validSettings({ ...visionDefaults, ...v }))
    return "Select a profile, exposure of 0.1–10 ms and sensitivity of 0–100%.";
  if (!Number.isFinite(v.hz) || v.hz <= 0 || v.hz < minHz || v.hz > maxHz)
    return "Choose a positive frequency within the drive range.";
  if (!(v.feedSeconds >= l.intervalMin && v.feedSeconds <= l.intervalMax))
    return (
      "Feed interval must be " + l.intervalMin + "–" + l.intervalMax + " s."
    );
  if (!(v.spacing >= l.spacingMin && v.spacing <= l.spacingMax))
    return (
      "Minimum gap must be " +
      l.spacingMin * 1000 +
      "–" +
      l.spacingMax * 1000 +
      " mm."
    );
  if (v.feedSeconds * v.hz * metresPerHz + 1e-9 < length + v.spacing)
    return "Increase frequency or feed interval to maintain the minimum gap.";
  return "";
}
export function cellState(
  seq: RejectSequence,
  i: ControllerInputs,
  mode: OperatingState,
) {
  if (!i.QS01_Power) return "Power off";
  if (i.ES01_Latched) return "Emergency stop";
  if (seq.fault || mode === "Faulted") return "Faulted";
  if (!i.SA01_Auto) return i.Drive_Running ? "Jogging" : "Manual";
  if (seq.rejecting)
    return seq.state === "DeceleratingForReject"
      ? "Decelerating"
      : seq.state === "Retracting" || seq.state === "AwaitingHome"
        ? "Retracting"
        : "Rejecting";
  if (seq.state === "ResumingProduction") return "Resuming";
  return mode === "Stopping" ? "Decelerating" : mode;
}
export type OperatorCommand =
  | { type: "panel"; device: CabinetDevice }
  | { type: "manual"; action: ManualAction }
  | {
      type: "recipe";
      variant: Variant;
      settings: RecipeSettings;
      stage?: boolean;
    }
  | { type: "cancelRecipe" }
  | { type: "ramps"; accel: number; decel: number }
  | { type: "drain" | "resetFault" | "emptyBin" }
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
  accepted: number;
  rejected: number;
  rolling: number | null;
  throughput: number | null;
  starts: number;
  cycles: number;
  productive: number;
  faultSeconds: number;
  rejectSeconds: number;
  averageCycle: number | null;
  infeed: number;
  outfeed: number;
  perMinute: number | null;
  operating: number;
  run: number;
  sinceOutfeed: number | null;
}
export interface AlarmInfo {
  signals: string;
  source: "drive" | "sequence";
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
  external: boolean;
  cellState: string;
  extensionEstimate: number;
  limits: Layout["operatorLimits"];
  recipe: {
    available: boolean;
    staged?: Variant;
    stagedSettings?: RecipeSettings;
    inspection: VisionSettings;
    active: Variant;
    products: Pick<
      ProductDefinition,
      "variant" | "barcode" | "batch" | "sku" | "size" | "artwork" | "label"
    >[];
    defaults: RecipeSettings;
    settings: Partial<Record<Variant, RecipeSettings>>;
    metresPerHz: number;
  };
  canConfigure: boolean;
  canChangeMode: boolean;
  cleared: boolean;
  draining: boolean;
  reject: {
    state: string;
    target?: number;
    duration: number;
    fault: string | null;
    active: boolean;
  };
  tracks: { id: number; position: number; reject: boolean }[];
  vision: {
    history: InspectionResult[];
    completed: number;
    passed: number;
    failed: number;
    noRead: number;
    errors: number;
  };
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
  private drive?: AlarmInfo;
  private sequence?: AlarmInfo;
  private add(
    source: AlarmInfo["source"],
    equipment: string,
    description: string,
    signals: string,
    time: number,
  ) {
    const a: AlarmInfo = {
      id: ++this.serial,
      source,
      equipment,
      description,
      signals,
      raised: time,
      acknowledged: null,
      returned: null,
    };
    this.events.unshift(a);
    if (this.events.length > 32) {
      let k = this.events.length - 1;
      while (this.events[k].returned === null) k--;
      this.events.splice(k, 1);
    }
    return a;
  }
  sample(fault: boolean, time: number, seq?: RejectSequence) {
    if (fault && !this.drive)
      this.drive = this.add(
        "drive",
        "VFD-01",
        "Drive fault",
        "Drive_Ready · Drive_Running",
        time,
      );
    if (!fault && this.drive) {
      this.drive.returned = time;
      this.drive = undefined;
    }
    if (seq?.fault && !this.sequence) {
      const reason = seq.fault;
      const [id, signals] = reason === "PLC communication lost"
        ? ["PLC-01", "Controller link"]
        : reason.includes("ressure")
        ? ["PS-01", "PS01_PressureAvailable"]
        : reason.includes("Guard")
          ? ["GS-01", "GS01_GuardClosed"]
          : reason.includes("Emergency")
            ? ["ES01", "ES01_Latched"]
            : reason.includes("isolated")
              ? ["QS01", "QS01_Power"]
              : reason.includes("bin")
                ? ["PE-05", "PE05_BinFull · Bin_ServiceActive"]
                : reason.includes("confirmation")
                  ? ["PE-04", "PE04_RejectConfirmed"]
                  : reason.includes("inspection")
                    ? [
                        "CAM-01",
                        "Inspection_Status · Inspection_ResultAvailable",
                      ]
                    : reason.includes("Cylinder")
                      ? [
                          "CY-01",
                          "CY01_Retracted · CY01_Extended · SV01_Extend",
                        ]
                      : ["ENC-01", "ENC01_Valid · ENC01_Count · Drive_Running"];
      this.sequence = this.add("sequence", id, reason, signals, time);
    }
    if (this.sequence) {
      if (seq?.acknowledged) this.sequence.acknowledged ??= time;
      if (!seq?.fault) {
        this.sequence.returned = time;
        this.sequence = undefined;
      }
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
    accepted: 0,
    rejected: 0,
    rolling: null,
    throughput: null,
    starts: 0,
    cycles: 0,
    productive: 0,
    faultSeconds: 0,
    rejectSeconds: 0,
    averageCycle: null,
    infeed: 0,
    outfeed: 0,
    perMinute: null,
    run: 0,
    operating: 0,
    sinceOutfeed: null,
  };
  readonly vision: ControllerStatus["vision"] = {
    history: [],
    completed: 0,
    passed: 0,
    failed: 0,
    noRead: 0,
    errors: 0,
  };
  private acceptedTimes: number[] = [];
  private accepted = 0;
  private confirmed = 0;
  private running = false;
  private extended = false;
  extensionEstimate = 0;
  private cycleStart: number | null = null;
  private cycleTotal = 0;
  private cycleCount = 0;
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
    this.running = i.Drive_Running;
    this.prevIn = i.PE01_Detected;
    this.prevOut = i.PE02_Detected;
  }
  resetCounts(time: number) {
    this.start = time;
    this.exits.length = 0;
    this.production.infeed = this.production.outfeed = 0;
    this.production.perMinute =
      this.production.throughput =
      this.production.rolling =
        null;
    this.production.accepted = this.production.rejected = 0;
    this.acceptedTimes.length = 0;
  }
  scan(
    i: ControllerInputs,
    drive: DriveFeedback,
    time: number,
    dt: number,
    tr?: ProductTracker,
    seq?: RejectSequence,
    result?: InspectionResult,
    strokeSeconds = 1,
  ) {
    this.extensionEstimate = i.CY01_Retracted
      ? 0
      : i.CY01_Extended
        ? 1
        : Math.max(
            0.06,
            Math.min(0.94, this.extensionEstimate + dt / strokeSeconds),
          );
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
    if (tr) {
      if (tr.counts.accepted > this.accepted) {
        p.accepted++;
        this.acceptedTimes.push(time);
      }
      p.rejected += tr.counts.rejected - this.confirmed;
      this.accepted = tr.counts.accepted;
      this.confirmed = tr.counts.rejected;
    }
    while (this.acceptedTimes.length && this.acceptedTimes[0] <= time - 60)
      this.acceptedTimes.shift();
    p.throughput = window < 5 ? null : (60 * p.accepted) / (time - this.start);
    p.rolling = window < 5 ? null : (60 * this.acceptedTimes.length) / window;
    if (i.Drive_Running && !this.running) p.starts++;
    this.running = i.Drive_Running;
    if (i.CY01_Extended) this.extended = true;
    if (i.CY01_Retracted && this.extended) {
      p.cycles++;
      this.extended = false;
    }
    if (seq?.fault || drive.fault) p.faultSeconds += dt;
    else if (i.Drive_Running && i.SA01_Auto) p.productive += dt;
    else if (seq?.rejecting) p.rejectSeconds += dt;
    if (seq?.rejecting) this.cycleStart ??= time - dt;
    else if (this.cycleStart !== null) {
      if (!seq?.fault || seq.fault === "Reject bin full") {
        this.cycleTotal += time - dt - this.cycleStart;
        p.averageCycle = this.cycleTotal / ++this.cycleCount;
      }
      this.cycleStart = null;
    }
    if (result) {
      const v = this.vision;
      v.history.unshift({ ...result });
      if (v.history.length > 12) v.history.pop();
      v.completed++;
      if (result.status === "Pass") v.passed++;
      else if (result.status === "Fail") v.failed++;
      else if (result.status === "No read") v.noRead++;
      else v.errors++;
    }
    this.alarms.sample(drive.fault, time, seq);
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
      const q = sim.sequence,
        i = sim.state.inputs;
      if (request.type === "panel") return sim.panel(request.device);
      if (!i.QS01_Power) return false;
      if (request.type === "emptyBin")
        return (
          i.PE05_BinFull &&
          !i.Drive_Running &&
          i.CY01_Retracted &&
          !q.rejecting &&
          sim.station.empty()
        );
      if (request.type === "ramps")
        return sim.setRamps(request.accel, request.decel);
      if (request.type === "cancelRecipe") {
        sim.staged = undefined;
        return true;
      }
      if (request.type === "recipe")
        return sim.applyRecipe(
          request.variant,
          request.settings,
          request.stage,
        );
      if (request.type === "manual") {
        if (
          i.SA01_Auto ||
          q.fault ||
          q.rejecting ||
          i.Drive_Running ||
          i.Bin_ServiceActive ||
          i.Inspection_Busy ||
          i.ES01_Latched ||
          !i.GS01_GuardClosed ||
          !i.PS01_PressureAvailable ||
          sim.requests.command !== null
        )
          return false;
        if (
          request.action !== "retract" &&
          (!i.CY01_Retracted || q.valveManual || q.jogActive)
        )
          return false;
        if (request.action === "extend" && !q.cleared) return false;
        sim.command(request.action);
        return true;
      }
      if (
        request.type === "start" &&
        (!i.SA01_Auto || !!q.fault || i.ES01_Latched || i.Bin_ServiceActive)
      )
        return false;
      if (
        request.type === "drain" &&
        (!i.SA01_Auto || q.fault || q.draining || q.rejecting)
      )
        return false;
      if (request.type === "setFrequency" && (q.rejecting || q.jogActive))
        return false;
      if (request.type === "setFrequency")
        return sim.requestFrequency(request.hz);
      if (request.type === "acknowledge") {
        const alarm = sim.history.alarms.events.find(
          (e) => e.id === request.id,
        );
        if (alarm?.source === "sequence" && alarm.returned === null)
          sim.command("acknowledgeFault");
        else sim.acknowledge(request.id);
      } else if (request.type === "resetProduction") sim.resetProduction();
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
      const q = sim.sequence,
        v = sim.history.vision;
      return {
        external: sim.external,
        cellState: cellState(q, inputs, fault ? "Faulted" : mode),
        extensionEstimate: sim.history.extensionEstimate,
        limits: { ...d.operatorLimits },
        canConfigure: sim.canConfigure,
        canChangeMode: q.canChangeMode(inputs),
        cleared: q.cleared,
        draining: q.draining,
        recipe: {
          available: sim.recipeAvailable,
          staged: sim.staged?.variant,
          stagedSettings: sim.staged && { ...sim.staged.settings },
          inspection: {
            profile: d.inspectionModel.profile,
            sensitivity: d.inspectionModel.sensitivity,
            exposureSeconds: d.inspectionModel.exposureSeconds,
          },
          active: sim.production.recipe.expected.variant,
          products: d.skus.map(
            ({ sku, variant, barcode, batch, size, artwork, label }) => ({
              sku,
              variant,
              barcode,
              batch,
              size: [...size] as typeof size,
              artwork,
              label: [...label] as typeof label,
            }),
          ),
          defaults: { ...sim.defaults },
          settings: Object.fromEntries(
            Array.from(sim.settings, ([key, r]) => [key, { ...r }]),
          ),
          metresPerHz: d.metresPerHz,
        },
        tracks: sim.tracking.active.map((t) => ({
          id: t.id,
          position: (t.centre - d.tailX) / (d.end - d.tailX),
          reject: t.rejectRequired,
        })),
        reject: {
          state: q.state,
          target: q.target?.id,
          duration: q.duration,
          fault: q.fault,
          active: q.rejecting,
        },
        vision: { ...v, history: v.history.map((r) => ({ ...r })) },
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
