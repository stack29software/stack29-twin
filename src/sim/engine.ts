import { motionBlur, validSettings } from "./vision.ts";
import { Services } from "./services.ts";
import { RejectStation } from "./rejectStation.ts";
import { RejectSequence } from "./sequence.ts";
import { Encoder } from "./encoder.ts";
import { ProductTracker, type Track } from "./tracking.ts";
import type { TrackingComparison } from "./comparison.ts";
import { Inspections, type InspectionProvider } from "./inspection.ts";
import { ProductionMeasurements } from "./measurements.ts";
import { Production } from "./quality.ts";
import {
  ProcessHistory,
  type RecipeSettings,
  recipeError,
} from "./operator.ts";
import { machine, type Layout, type Variant } from "../config.ts";
import {
  localController,
  type CabinetDevice,
  type Controller,
  type ControllerReport,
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
  cold = false,
): MachineState {
  const mechanical = mechanics(d, cold ? 0 : d.speed);
  if (cold) mechanical.enabled = false;
  const sensors = d.beams.map((_, i) => {
    const s = sensor();
    sample(d, i, s, feeder.products, 0, 0, true);
    return s;
  });
  const inputs: ControllerInputs = {
    QS01_Power: true,
    ES01_Latched: false,
    SA01_Auto: true,
    SB01_Start: false,
    SB02_Stop: false,
    SB03_Reset: false,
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
    Drive_Running: mechanical.running,
    Drive_ActualSpeed: mechanical.speed,
  };
  const outputs = {
    Feed_Enable: !cold,
    Feed_Once: false,
    CAM01_Inspect: false,
    SV01_Extend: false,
    Drive_Enable: false,
    Drive_SpeedReference: 0,
    StackLight_Green: false,
    StackLight_Amber: false,
    StackLight_Red: false,
  };
  controller.reset?.();
  const mode = cold
    ? "Stopped"
    : controller.scan(inputs, { command: "start", speed: d.speed }, outputs);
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
  services = new Services();
  relayStatus(id: "SR-01" | "SR-02") {
    return this.services.relays.status(
      id,
      this.state.inputs,
      this.station.guardClosed,
    );
  }
  get motionPermitted() {
    return (
      this.relayStatus("SR-01") === "Ready" &&
      this.relayStatus("SR-02") === "Ready"
    );
  }
  // Keep the requested process image intact for PLC diagnostics. The simulated
  // contacts also inhibit an in-flight reply if the guard or E-stop has changed.
  get appliedOutputs() {
    const o = this.state.outputs;
    return this.motionPermitted
      ? o
      : {
          ...o,
          Drive_Enable: false,
          Drive_SpeedReference: 0,
          Feed_Enable: false,
          Feed_Once: false,
          SV01_Extend: false,
        };
  }
  tripCircuit(
    circuit: "controlTrip" | "driveTrip" | "visionTrip",
    trip: boolean,
  ) {
    this.services[circuit] = trip;
    if (circuit === "controlTrip" && trip) {
      this.state.inputs.QS01_Power = false;
      this.command("stop");
    }
    if (circuit === "driveTrip") {
      this.state.mechanical.fault = trip;
      if (trip) this.command("stop");
    }
  }
  // Optional observer of completed scans and out-of-scan playback changes.
  onUpdate?: (change: "scan" | "reset" | "playback") => void;
  readonly config: Layout;
  readonly defaults: RecipeSettings;
  readonly settings = new Map<Variant, RecipeSettings>();
  private readonly original: Layout;
  private release = [0, 0, 0];
  private panelChanged = -1;
  get panelMoving() {
    return this.state.time - this.panelChanged < 0.3;
  }
  panel(device: CabinetDevice) {
    const { inputs: i, time } = this.state;
    if (!i.QS01_Power && device !== "QS01" && device !== "ES01") return false;
    switch (device) {
      case "QS01":
        if (this.services.controlTrip) return false;
        i.QS01_Power = !i.QS01_Power;
        this.command("stop");
        break;
      case "ES01":
        i.ES01_Latched = !i.ES01_Latched;
        this.command("stop");
        break;
      case "SA01":
        if (
          !this.sequence.canChangeMode(i) ||
          this.requests.command !== null ||
          i.SB01_Start
        )
          return false;
        i.SA01_Auto = !i.SA01_Auto;
        this.command("stop");
        break;
      case "SB01":
        i.SB01_Start = true;
        this.release[0] = time + 0.15;
        break;
      case "SB02":
        i.SB02_Stop = true;
        this.release[1] = time + 0.15;
        this.command("stop");
        break;
      case "SB03":
        i.SB03_Reset = true;
        this.release[2] = time + 0.15;
        break;
    }
    this.panelChanged = time;
    return true;
  }
  get canConfigure() {
    return (
      this.sequence.canChangeMode(this.state.inputs) &&
      !this.sequence.target &&
      !this.requests.command
    );
  }
  setRamps(accel: number, decel: number) {
    const d = this.config,
      l = d.operatorLimits;
    if (
      !this.canConfigure ||
      ![accel, decel].every(
        (n) => n >= l.rampMin && n <= l.rampMax && Number.isFinite(n),
      )
    )
      return false;
    d.accelerationSeconds = accel;
    d.decelerationSeconds = decel;
    return true;
  }
  staged?: { variant: Variant; settings: RecipeSettings };
  get recipeAvailable() {
    const i = this.state.inputs,
      q = this.sequence;
    return (
      i.QS01_Power &&
      !i.ES01_Latched &&
      !i.Bin_ServiceActive &&
      !q.fault &&
      !q.rejecting &&
      !q.jogActive &&
      !q.valveManual &&
      !this.requests.command
    );
  }
  applyRecipe(variant: Variant, value: RecipeSettings, stage = false) {
    const d = this.config;
    if (
      !this.recipeAvailable ||
      this.staged ||
      !d.skus.some((p) => p.variant === variant) ||
      recipeError(
        value,
        d.operatorLimits,
        d.pack[0],
        d.metresPerHz,
        d.limitHz,
        d.minHz,
      ) ||
      value.feedSeconds <= d.feedJitterSeconds
    )
      return false;
    if (
      variant !== this.production.recipe.expected.variant &&
      !(this.canConfigure && this.sequence.cleared)
    ) {
      if (!stage || !this.state.inputs.SA01_Auto) return false;
      this.staged = { variant, settings: { ...value } };
      if (!this.sequence.draining) this.command("drain");
      return true;
    }
    const c = d.inspectionModel;
    const inspection = {
      profile: value.profile ?? c.profile,
      sensitivity: value.sensitivity ?? c.sensitivity,
      exposureSeconds: value.exposureSeconds ?? c.exposureSeconds,
    };
    if (!validSettings(inspection)) return false;
    if (c.profile !== inspection.profile) this.inspection.useProfile();
    Object.assign(c, inspection);
    this.settings.set(variant, { ...value, ...inspection });
    if (variant !== this.production.recipe.expected.variant)
      this.production = this.production.changeVariant(d, variant);
    this.tracking.recipe = this.production.recipe.id;
    d.sku = variant;
    d.spacing = value.spacing;
    d.feedSeconds = value.feedSeconds;
    // Packs already in flight retain the previously permitted pitch.
    const pitch = d.pack[0] + d.spacing;
    d.tracking.minPitch = this.sequence.cleared
      ? pitch
      : Math.min(d.tracking.minPitch, pitch);
    d.tracking.expectedPitch = Math.max(
      d.tracking.minPitch,
      value.hz * d.metresPerHz * d.feedSeconds,
    );
    this.feeder.configure(this.production);
    this.requestFrequency(value.hz);
    return true;
  }
  history: ProcessHistory;
  production: Production;
  readonly inspection: Inspections;
  readonly encoder: Encoder;
  tracking: ProductTracker;
  comparison?: TrackingComparison;
  acceptedHz: number;
  private clearProduction = false;
  private ack: number | null = null;
  readonly execution: "local" | "shadow" | "external" | "commissioning";
  get external() {
    return this.execution === "external" || this.execution === "commissioning";
  }
  compareScan?: () => void;
  requestStep?: () => void;
  onReset?: () => void;
  private awaiting = false;
  private readonly controller?: Controller;
  station: RejectStation;
  sequence: RejectSequence;
  private rejectBaseline = 0;
  private feeder: Feeder;
  get lastExit() {
    return this.feeder.lastExit;
  }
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
    execution: Simulation["execution"] = "local",
  ) {
    this.execution = execution;
    if (execution !== "local") d = { ...d, startEmpty: true };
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
    this.original = d;
    this.defaults = {
      hz: d.defaultHz,
      feedSeconds: d.feedSeconds,
      spacing: d.spacing,
      profile: d.inspectionModel.profile,
      sensitivity: d.inspectionModel.sensitivity,
      exposureSeconds: d.inspectionModel.exposureSeconds,
    };
    d = {
      ...d,
      inspectionModel: structuredClone(d.inspectionModel),
      tracking: { ...d.tracking },
    };
    d.stoppingDistance = d.tracking.stoppingDistance = (v: number) =>
      (v * v * d.decelerationSeconds) / (2 * d.maxSpeed);
    this.config = d;
    this.controller = controller;
    this.requests = { command: null, speed: d.speed };
    this.encoder = new Encoder(d.encoder);
    this.production = new Production(d);
    this.measurements = new ProductionMeasurements(
      execution === "local" && d.speed > 0,
    );
    this.feeder = new Feeder(d, this.production, this.measurements);
    this.inspection = new Inspections(
      d,
      () => {
        const p = this.lensPack;
        if (!p || this.services.visionTrip || !this.services.cameraConnected)
          return;
        const m = this.state.mechanical,
          seconds = d.inspectionModel.exposureSeconds;
        const ramp = Math.max(0, seconds - (d.stepSeconds - m.rampSeconds));
        const a = m.rampSeconds ? (m.speed - m.startSpeed) / m.rampSeconds : 0;
        const blur = motionBlur(m.speed, ramp, a) + m.speed * (seconds - ramp);
        return {
          appearance: p.appearance,
          serial: p.id,
          alignment: Math.hypot(p.x - d.vision.x, p.alignment),
          severity: p.severity,
          speed: m.speed,
          blur,
        };
      },
      provider,
    );
    this.state = initial(
      d,
      this.feeder,
      controller ?? localController,
      execution !== "local",
    );
    this.tracking = new ProductTracker(
      d.tracking,
      this.production.recipe.id,
      this.state.inputs,
    );
    this.station = new RejectStation(this.config, this.measurements);
    this.sequence = new RejectSequence(
      this.tracking,
      this.config.rejectTimeouts,
      this.config.length + this.config.pack[0],
      this.execution !== "local",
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
    this.onUpdate?.("playback");
  }
  resume() {
    this.paused = false;
    this.onUpdate?.("playback");
  }
  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.onUpdate?.("playback");
  }
  setMultiplier(value: number) {
    if (!Number.isFinite(value) || value <= 0)
      throw Error("Invalid time multiplier");
    this.multiplier = value;
    this.onUpdate?.("playback");
  }
  command(command: NonNullable<OperatorRequests["command"]>) {
    if (
      command === "start" &&
      (this.requests.command === "stop" ||
        this.requests.command === "reset" ||
        this.requests.command === "resetFault")
    )
      return;
    if (this.requests.command === "stop" && command !== "stop") return;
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
    this.services = new Services();
    this.inspection.reset();
    this.release.fill(0);
    this.panelChanged = -1;
    this.settings.clear();
    this.staged = undefined;
    const base = this.original;
    Object.assign(this.config, {
      sku: variant,
      feedSeconds: base.feedSeconds,
      spacing: base.spacing,
      accelerationSeconds: base.accelerationSeconds,
      decelerationSeconds: base.decelerationSeconds,
    });
    Object.assign(this.config.tracking, {
      minPitch: base.tracking.minPitch,
      expectedPitch: base.tracking.expectedPitch,
    });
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
    this.measurements = new ProductionMeasurements(
      this.execution === "local" && this.config.speed > 0,
    );
    this.feeder = new Feeder(this.config, this.production, this.measurements);
    this.state = initial(
      this.config,
      this.feeder,
      this.controller ?? localController,
      this.execution !== "local",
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
      this.config.length + this.config.pack[0],
      this.execution !== "local",
    );
    this.history = new ProcessHistory(this.state.inputs);
    this.history.scan(this.state.inputs, this.state.mechanical, 0, 0);
    this.acceptedHz = this.config.defaultHz;
    this.clearProduction = false;
    this.ack = null;
    this.awaiting = false;
    this.onReset?.();
    this.onUpdate?.("reset");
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
    if (this.external) return false;
    const m = this.state.mechanical;
    const ok = this.feeder.feed(this.state.time, m.travel, m.speed, true);
    if (ok) this.sequence.invalidateClear();
    this.publishCounts();
    return ok;
  }
  resetEncoder() {
    if (this.state.mechanical.running || !this.tracking.rebase(0)) return false;
    this.encoder.reset(this.state.mechanical.returnAngle);
    this.encoder.publish(this.state.inputs);
    return true;
  }
  private capture(request?: Track, id?: number) {
    const s = this.state,
      i = s.inputs,
      d = this.config;
    i.Inspection_Trigger = !!request || s.outputs.CAM01_Inspect;
    i.Inspection_TriggerId =
      id ??
      request?.requestId ??
      (s.outputs.CAM01_Inspect ? this.tracking.nextRequest() : 0);
    if (i.Inspection_Trigger) {
      // Resolve the physical pack at the lens independently of the tracking ID.
      this.lensPack = s.products.find(
        (p) =>
          Math.abs(p.x - d.vision.x) <= (d.vision.fovWidth - d.pack[0]) / 2,
      );
      if (request)
        this.measurements.acquire(request, this.lensPack?.id, s.time);
      this.inspection.acquire(
        i.Inspection_TriggerId,
        request?.id ?? 0,
        this.production.recipe,
        request?.triggerTime ?? s.time,
        s.time,
      );
      this.lensPack = undefined;
    }
  }
  private prepare() {
    const d = this.config,
      s = this.state;
    if (this.services.driveTrip) s.inputs.Drive_Ready = false;
    if (!this.services.encoderConnected) s.inputs.ENC01_Valid = false;
    if (this.clearProduction) {
      this.history.resetCounts(s.time);
      this.clearProduction = false;
    }
    if (this.ack !== null) {
      this.history.alarms.acknowledge(this.ack, s.time);
      this.ack = null;
    }
    this.acceptedHz = this.requests.speed / d.metresPerHz;
    if (s.time >= this.release[0]) s.inputs.SB01_Start = false;
    if (s.time >= this.release[1]) s.inputs.SB02_Stop = false;
    if (s.time >= this.release[2]) s.inputs.SB03_Reset = false;
    if (
      this.staged &&
      !this.sequence.draining &&
      !this.sequence.cleared &&
      this.requests.command === null &&
      !this.sequence.fault
    )
      this.requests.command = "drain";
    this.station.publish(s.inputs);
    this.services.relays.sample(
      s.inputs,
      !!this.sequence.fault && this.sequence.acknowledged,
    );
  }
  // A request is consumed once when its image is sent. Edits made while awaiting
  // the reply remain queued for the next transaction.
  beginExchange<T>(copy: () => T) {
    if (!this.external || this.awaiting) throw Error("Invalid external scan");
    this.prepare();
    const frame = copy();
    this.requests.command = null;
    this.awaiting = true;
    return frame;
  }
  completeExchange(report: ControllerReport) {
    if (!this.awaiting) throw Error("No pending scan");
    this.awaiting = false;
    const s = this.state;
    Object.assign(s.outputs, report.outputs);
    s.mode = report.mode;
    const acquisition = this.tracking.reflect(s.inputs, s.time, report);
    this.sequence.reflect(report);
    this.capture(acquisition, report.request);
    this.advancePlant(report);
    s.mechanical.previousTravel = s.mechanical.travel;
  }
  loseControl() {
    if (!this.external) return;
    this.awaiting = false;
    this.requests.command = null;
    const s = this.state;
    Object.assign(s.outputs, {
      Drive_Enable: false,
      Drive_SpeedReference: 0,
      SV01_Extend: false,
      CAM01_Inspect: false,
      Feed_Enable: false,
      Feed_Once: false,
      StackLight_Green: false,
      StackLight_Amber: false,
      StackLight_Red: true,
    });
    s.mode = "Faulted";
    this.sequence.fault = "PLC communication lost";
    this.history.alarms.sample(s.mechanical.fault, s.time, this.sequence);
    this.pause();
  }
  private scan() {
    this.prepare();
    const s = this.state,
      prior = s.mode;
    s.mode = (this.controller ?? this.sequence).scan(
      s.inputs,
      this.requests,
      s.outputs,
    );
    if (prior === "Starting" && s.mode === "Changing speed")
      s.mode = "Starting";
    this.compareScan?.();
    this.requests.command = null;
    this.advancePlant();
  }
  private advancePlant(report?: ControllerReport) {
    const d = this.config,
      s = this.state,
      m = s.mechanical;
    if (this.staged && this.sequence.cleared && this.canConfigure) {
      const { variant, settings } = this.staged;
      this.staged = undefined;
      this.applyRecipe(variant, settings);
    }
    this.services.relays.afterScan(
      !this.sequence.fault &&
        !this.sequence.enabled &&
        !m.running &&
        !s.outputs.Drive_Enable &&
        !s.outputs.SV01_Extend &&
        !s.outputs.Feed_Enable &&
        !s.outputs.Feed_Once,
    );
    const applied = this.appliedOutputs;
    const runningPortion = advanceDrive(d, m, applied);
    this.services.advance(d, m, s.products.length);
    s.time = ++this.tick * d.stepSeconds;
    this.encoder.update(m.returnAngle, d.stepSeconds);
    this.feeder.advance(m.travel);
    this.station.advance(applied.SV01_Extend, s.products, s.time, m.running);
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
    if (!this.services.encoderConnected) i.ENC01_Valid = false;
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
    if (!report) {
      const request = this.tracking.sample(
        i,
        s.time,
        applied.Drive_SpeedReference,
        d.maxSpeed / d.accelerationSeconds,
      );
      this.capture(request);
    }
    const result = this.inspection.advance(s.time, i);
    if (!report) this.tracking.reconcile(i);
    this.measurements.scan(
      s.time,
      m.travel,
      m.running,
      runningPortion,
      this.tracking,
      this.station,
      this.sequence,
      s.inputs,
      applied,
      result?.correlationId === 0 ? undefined : result,
    );
    this.comparison?.update(this.tracking, s.products, s.time);
    this.feeder.discharge(s.time);
    if (applied.Feed_Enable || applied.Feed_Once)
      this.feeder.feed(s.time, m.travel, m.speed, applied.Feed_Once);
    this.publishCounts();
    s.inputs.Drive_ActualSpeed = m.speed;
    s.inputs.Drive_Running = m.running;
    s.inputs.Drive_Ready = m.ready && !m.fault;
    this.history.scan(
      s.inputs,
      m,
      s.time,
      d.stepSeconds,
      this.tracking,
      this.sequence,
      result,
      applied.SV01_Extend ? d.cy.extendSeconds : -d.cy.retractSeconds,
    );
    this.onUpdate?.("scan");
  }
  step() {
    if (this.hidden) return;
    this.pause();
    this.accumulator = 0;
    if (this.external) {
      this.requestStep?.();
      return;
    }
    this.scan();
    this.state.mechanical.previousTravel = this.state.mechanical.travel;
  }
  advance(seconds: number) {
    if (this.external || this.paused || this.hidden || !(seconds > 0)) return 0;
    return this.consume(Math.min(0.25, seconds) * this.multiplier, 25);
  }
  // Simulated seconds, independent of the viewer's playback rate and frame budget.
  runFor(seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0)
      throw RangeError("Invalid simulation duration");
    if (this.external || this.paused || this.hidden) return 0;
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
