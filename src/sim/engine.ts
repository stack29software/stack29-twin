import { RejectStation } from "./rejectStation.ts";
import { RejectSequence } from "./sequence.ts";
import { Encoder } from "./encoder.ts";
import { ProductTracker } from "./tracking.ts";
import type { TrackingComparison } from "./comparison.ts";
import { Inspections, type InspectionProvider } from "./inspection.ts";
import { ProductionMeasurements } from "./measurements.ts";
import { Production } from "./quality.ts";
import { ProcessHistory } from "./operator.ts";
import { machine, type Layout, type Variant } from "../config.ts";
import {
  localController,
  type Controller,
  type ControllerInputs,
  type ControllerOutputs,
  type OperatorRequests,
  type OperatingState,
} from "./io.ts";
import { advanceDrive, mechanics, type MechanicalState } from "./mechanics.ts";
import { Feeder, type Product } from "./products.ts";
import { sample, sensor, type SensorState } from "./sensors.ts";

export interface MachineState {
  time: number;
  mode: OperatingState;
  inputs: ControllerInputs;
  outputs: ControllerOutputs;
  mechanical: MechanicalState;
  sensors: SensorState[];
  products: Product[];
  introduced: number;
  discharged: number;
  rejected: number;
  active: number;
  perMinute: number;
}

function initial(
  d: Layout,
  feeder: Feeder,
  controller: Controller,
): MachineState {
  const mechanical = mechanics(d, d.speed);
  const sensors = d.beams.map((_, i) => {
    const s = sensor();
    sample(d, i, s, feeder.products, 0, 0, true);
    return s;
  });
  const inputs: ControllerInputs = {
    CY01_Extended: false,
    CY01_Retracted: true,
    PE04_RejectConfirmed: false,
    PE05_BinFull: false,
    PS01_PressureAvailable: d.pressureAvailable,
    GS01_GuardClosed: true,
    Bin_ServiceActive: false,
    PE01_Detected: sensors[0].detected,
    PE02_Detected: sensors[1].detected,
    PE03_Detected: sensors[2].detected,
    PE01_Latch: null,
    PE02_Latch: null,
    PE03_Latch: null,
    ENC01_Count: 0,
    ENC01_Delta: 0,
    ENC01_Direction: 0,
    ENC01_Speed: 0,
    ENC01_Valid: true,
    Inspection_ResultId: 0,
    Inspection_ResultTime: 0,
    Inspection_Defect: null,
    Inspection_Trigger: false,
    Inspection_TriggerId: 0,
    Inspection_Busy: false,
    Inspection_ResultAvailable: false,
    Inspection_Passed: false,
    Inspection_Failed: false,
    Inspection_Error: false,
    Inspection_CorrelationId: 0,
    Inspection_Status: null,
    Drive_Ready: true,
    Drive_Running: d.speed > 0,
    Drive_ActualSpeed: d.speed,
  };
  const outputs = {
    SV01_Extend: false,
    Drive_Enable: false,
    Drive_SpeedReference: 0,
    StackLight_Green: false,
    StackLight_Amber: false,
    StackLight_Red: false,
  };
  controller.reset?.();
  const mode = controller.scan(
    inputs,
    { command: "start", speed: d.speed },
    outputs,
  );
  return {
    time: 0,
    inputs,
    outputs,
    mode,
    mechanical,
    sensors,
    products: feeder.products,
    introduced: feeder.introduced,
    discharged: 0,
    rejected: 0,
    active: feeder.products.length,
    perMinute: 0,
  };
}

export class Simulation {
  readonly config: Layout;
  history: ProcessHistory;
  production: Production;
  readonly inspection: Inspections;
  readonly encoder: Encoder;
  tracking: ProductTracker;
  comparison?: TrackingComparison;
  acceptedHz: number;
  private clearProduction = false;
  private ack: number | null = null;
  private readonly controller?: Controller;
  station: RejectStation;
  sequence: RejectSequence;
  private rejectBaseline = 0;
  private feeder: Feeder;
  private lensPack?: Product;
  measurements: ProductionMeasurements;
  private tick = 0;
  private accumulator = 0;
  private epoch = 0;
  private paused = false;
  private hidden = false;
  multiplier = 1;
  requests: OperatorRequests;
  state: MachineState;
  constructor(
    d: Layout = machine,
    controller?: Controller,
    provider?: InspectionProvider,
  ) {
    if (!(
      d.stepSeconds > 0 &&
      d.maxSpeed > 0 &&
      d.speed >= 0 &&
      d.speed <= d.maxSpeed &&
      d.accelerationSeconds > 0 &&
      d.decelerationSeconds > 0 &&
      d.maxProducts >= d.parcels.length
    ))
      throw Error("Invalid drive, inventory or timing configuration");
    this.config = d;
    this.controller = controller;
    this.requests = { command: null, speed: d.speed };
    this.encoder = new Encoder(d.encoder);
    this.production = new Production(d);
    this.measurements = new ProductionMeasurements(d.speed > 0);
    this.feeder = new Feeder(d, this.production, this.measurements);
    this.inspection = new Inspections(
      d.inspectionMs,
      d.inspectionTimeoutMs,
      () => this.lensPack?.appearance,
      provider,
      d.simulationSeed,
      d.inspectionJitterMs,
    );
    this.state = initial(d, this.feeder, controller ?? localController);
    this.tracking = new ProductTracker(
      d.tracking,
      this.production.recipe.id,
      this.state.inputs,
    );
    this.station = new RejectStation(this.config, this.measurements);
    this.sequence = new RejectSequence(
      this.tracking,
      this.config.rejectTimeouts,
    );
    this.history = new ProcessHistory(this.state.inputs);
    this.history.scan(this.state.inputs, this.state.mechanical, 0, 0);
    this.acceptedHz = d.defaultHz;
  }
  get automatic() {
    return this.feeder.automatic;
  }
  set automatic(v: boolean) {
    this.feeder.automatic = v;
  }
  get status() {
    return this.hidden ? "Hidden" : this.paused ? "Paused" : "Running";
  }
  start() {
    this.resume();
  }
  pause() {
    this.paused = true;
    this.state.mechanical.previousTravel = this.state.mechanical.travel;
  }
  resume() {
    this.paused = false;
  }
  setHidden(hidden: boolean) {
    this.hidden = hidden;
  }
  setMultiplier(value: number) {
    if (!Number.isFinite(value) || value <= 0)
      throw Error("Invalid time multiplier");
    this.multiplier = value;
  }
  command(command: NonNullable<OperatorRequests["command"]>) {
    if (
      command === "start" &&
      (this.requests.command === "stop" ||
        this.requests.command === "reset" ||
        this.requests.command === "resetFault")
    )
      return;
    this.requests.command = command;
    if (command === "reset") this.requests.speed = this.config.speed;
  }
  requestFrequency(hz: number) {
    if (
      !Number.isFinite(hz) ||
      hz < this.config.minHz ||
      hz > this.config.limitHz
    )
      return false;
    this.requests.speed = hz * this.config.metresPerHz;
    return true;
  }
  resetProduction() {
    this.clearProduction = true;
  }
  acknowledge(id: number) {
    this.ack = id;
  }
  setSpeed(speed: number) {
    if (!Number.isFinite(speed)) throw Error("Invalid speed");
    this.requests.speed = Math.max(0, Math.min(this.config.maxSpeed, speed));
  }
  reset(variant: Variant = this.production.recipe.expected.variant) {
    this.inspection.reset();
    const old = this.production;
    if (old.recipe.expected.variant !== variant) {
      this.production = new Production(this.config, variant);
      this.production.random = old.random;
      this.production.probability = old.probability;
    }
    this.production.reset(this.config.defectSeed);
    this.tick = this.epoch = this.accumulator = 0;
    this.paused = false;
    this.multiplier = 1;
    this.requests = { command: null, speed: this.config.speed };
    this.measurements = new ProductionMeasurements(this.config.speed > 0);
    this.feeder = new Feeder(this.config, this.production, this.measurements);
    this.state = initial(
      this.config,
      this.feeder,
      this.controller ?? localController,
    );
    this.rejectBaseline = 0;
    this.encoder.reset();
    this.tracking = new ProductTracker(
      this.config.tracking,
      this.production.recipe.id,
      this.state.inputs,
    );
    this.comparison?.reset();
    this.station = new RejectStation(this.config, this.measurements);
    this.sequence = new RejectSequence(
      this.tracking,
      this.config.rejectTimeouts,
    );
    this.history = new ProcessHistory(this.state.inputs);
    this.history.scan(this.state.inputs, this.state.mechanical, 0, 0);
    this.acceptedHz = this.config.defaultHz;
    this.clearProduction = false;
    this.ack = null;
  }
  resetCounts() {
    this.feeder.resetCounts();
    if (this.station.transfer) this.feeder.introduced++;
    this.rejectBaseline = this.station.collected;
    this.epoch = this.state.time;
    for (const s of this.state.sensors) s.count = 0;
    this.publishCounts();
  }
  private publishCounts() {
    const s = this.state;
    s.introduced = this.feeder.introduced;
    s.discharged = this.feeder.discharged;
    s.active = s.products.length + Number(!!this.station.transfer);
    s.rejected = this.station.collected - this.rejectBaseline;
    s.perMinute =
      s.time > this.epoch ? (60 * s.discharged) / (s.time - this.epoch) : 0;
  }
  introduce() {
    const m = this.state.mechanical;
    const ok = this.feeder.feed(this.state.time, m.travel, m.speed, true);
    this.publishCounts();
    return ok;
  }
  resetEncoder() {
    if (this.state.mechanical.running || !this.tracking.rebase(0)) return false;
    this.encoder.reset(this.state.mechanical.returnAngle);
    this.encoder.publish(this.state.inputs);
    return true;
  }
  private scan() {
    const d = this.config,
      s = this.state,
      m = s.mechanical;
    if (this.clearProduction) {
      this.history.resetCounts(s.time);
      this.clearProduction = false;
    }
    if (this.ack !== null) {
      this.history.alarms.acknowledge(this.ack, s.time);
      this.ack = null;
    }
    this.acceptedHz = this.requests.speed / d.metresPerHz;
    const prior = s.mode;
    this.station.publish(s.inputs);
    s.mode = (this.controller ?? this.sequence).scan(
      s.inputs,
      this.requests,
      s.outputs,
    );
    if (prior === "Starting" && s.mode === "Changing speed")
      s.mode = "Starting";
    this.requests.command = null;
    const runningPortion = advanceDrive(d, m, s.outputs);
    s.time = ++this.tick * d.stepSeconds;
    this.encoder.update(m.returnAngle, d.stepSeconds);
    this.feeder.advance(m.travel);
    this.station.advance(s.outputs.SV01_Extend, s.products, s.time, m.running);
    this.station.publish(s.inputs);
    // Sample before removing exited products to catch complete crossings.
    for (let i = 0; i < s.sensors.length; i++)
      sample(
        d,
        i,
        s.sensors[i],
        s.products,
        m.travel - m.previousTravel,
        s.time,
      );
    const [a, b, c] = s.sensors;
    const i = s.inputs;
    this.encoder.publish(i);
    // The simulated high-speed counter latches integral counts at the optical
    // transitions. Only these latches and levels cross the control boundary.
    i.PE01_Detected = a.detected || a.rising;
    i.PE02_Detected = b.detected || b.rising;
    i.PE03_Detected = c.detected || c.rising;
    i.PE01_Latch = this.encoder.latch(
      a.rising ? a.lastActivation : a.falling ? a.lastRelease : null,
      s.time,
      d.stepSeconds,
    );
    i.PE02_Latch = this.encoder.latch(
      b.rising ? b.lastActivation : null,
      s.time,
      d.stepSeconds,
    );
    i.PE03_Latch = this.encoder.latch(
      c.rising ? c.lastActivation : null,
      s.time,
      d.stepSeconds,
    );
    const request = this.tracking.sample(i, s.time);
    i.Inspection_Trigger = !!request;
    i.Inspection_TriggerId = request?.requestId ?? 0;
    if (request) {
      // Resolve the physical pack at the lens independently of the tracking ID.
      this.lensPack = s.products.find(
        (p) =>
          Math.abs(p.x - d.vision.x) <= (d.vision.fovWidth - d.pack[0]) / 2,
      );
      this.measurements.acquire(request, this.lensPack?.id, s.time);
      this.inspection.acquire(
        request.requestId!,
        request.id,
        this.production.recipe,
        request.triggerTime,
        s.time,
      );
      this.lensPack = undefined;
    }
    const result = this.inspection.advance(s.time, i);
    this.tracking.reconcile(i);
    this.measurements.scan(
      s.time,
      m.travel,
      m.running,
      runningPortion,
      this.tracking.counts,
      this.station,
      this.sequence,
      s.inputs,
      s.outputs,
      result,
    );
    this.comparison?.update(this.tracking, s.products, s.time);
    this.feeder.discharge(s.time);
    this.feeder.feed(s.time, m.travel, m.speed);
    this.publishCounts();
    s.inputs.Drive_ActualSpeed = m.speed;
    s.inputs.Drive_Running = m.running;
    s.inputs.Drive_Ready = m.ready && !m.fault;
    this.history.scan(s.inputs, m, s.time, d.stepSeconds);
  }
  step() {
    if (this.hidden) return;
    this.pause();
    this.accumulator = 0;
    this.scan();
    this.state.mechanical.previousTravel = this.state.mechanical.travel;
  }
  advance(seconds: number) {
    if (this.paused || this.hidden || !(seconds > 0)) return 0;
    return this.consume(Math.min(0.25, seconds) * this.multiplier, 25);
  }
  // Simulated seconds, independent of the viewer's playback rate and frame budget.
  runFor(seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0)
      throw RangeError("Invalid simulation duration");
    if (this.paused || this.hidden) return 0;
    return this.consume(seconds, Infinity);
  }
  private consume(seconds: number, limit: number) {
    const dt = this.config.stepSeconds;
    const elapsed = this.accumulator + seconds;
    const due = Math.floor((elapsed + 1e-12) / dt);
    if (!Number.isSafeInteger(due)) throw RangeError("Invalid scan count");
    this.accumulator = Math.max(0, elapsed - due * dt);
    const n = Math.min(limit, due);
    for (let i = 0; i < n; i++) this.scan();
    return n;
  }
  // The renderer interpolates only this shared coordinate. The plant always
  // uses the completed scan. A paused single step displays the exact pose.
  get displayTravel() {
    const m = this.state.mechanical;
    return this.paused || !m.speed
      ? m.travel
      : m.previousTravel +
          ((m.travel - m.previousTravel) * this.accumulator) /
            this.config.stepSeconds;
  }
}
