import { ProcessHistory } from "./operator.ts";
import { machine, type Layout } from "../config.ts";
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
  const inputs = {
    PE01_Detected: sensors[0].detected,
    PE02_Detected: sensors[1].detected,
    Drive_Ready: true,
    Drive_Running: d.speed > 0,
    Drive_ActualSpeed: d.speed,
  };
  const outputs = {
    Drive_Enable: false,
    Drive_SpeedReference: 0,
    StackLight_Green: false,
    StackLight_Amber: false,
    StackLight_Red: false,
  };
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
    active: feeder.products.length,
    perMinute: 0,
  };
}

export class Simulation {
  readonly config: Layout;
  history: ProcessHistory;
  acceptedHz: number;
  private clearProduction = false;
  private ack: number | null = null;
  private controller: Controller;
  private feeder: Feeder;
  private tick = 0;
  private accumulator = 0;
  private epoch = 0;
  private paused = false;
  private hidden = false;
  multiplier = 1;
  requests: OperatorRequests;
  state: MachineState;
  constructor(d: Layout = machine, controller: Controller = localController) {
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
    this.feeder = new Feeder(d);
    this.state = initial(d, this.feeder, controller);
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
      (this.requests.command === "stop" || this.requests.command === "reset")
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
  reset() {
    this.tick = this.epoch = this.accumulator = 0;
    this.paused = false;
    this.multiplier = 1;
    this.requests = { command: null, speed: this.config.speed };
    this.feeder = new Feeder(this.config);
    this.state = initial(this.config, this.feeder, this.controller);
    this.history = new ProcessHistory(this.state.inputs);
    this.history.scan(this.state.inputs, this.state.mechanical, 0, 0);
    this.acceptedHz = this.config.defaultHz;
    this.clearProduction = false;
    this.ack = null;
  }
  resetCounts() {
    this.feeder.resetCounts();
    this.epoch = this.state.time;
    for (const s of this.state.sensors) s.count = 0;
    this.publishCounts();
  }
  private publishCounts() {
    const s = this.state;
    s.introduced = this.feeder.introduced;
    s.discharged = this.feeder.discharged;
    s.active = s.products.length;
    s.perMinute =
      s.time > this.epoch ? (60 * s.discharged) / (s.time - this.epoch) : 0;
  }
  introduce() {
    const m = this.state.mechanical;
    const ok = this.feeder.feed(this.state.time, m.travel, m.speed, true);
    this.publishCounts();
    return ok;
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
    s.mode = this.controller.scan(s.inputs, this.requests, s.outputs);
    if (prior === "Starting" && s.mode === "Changing speed")
      s.mode = "Starting";
    this.requests.command = null;
    advanceDrive(d, m, s.outputs);
    s.time = ++this.tick * d.stepSeconds;
    this.feeder.advance(m.travel);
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
    this.feeder.discharge();
    this.feeder.feed(s.time, m.travel, m.speed);
    this.publishCounts();
    const [a, b] = s.sensors;
    // A crossing shorter than a scan is latched into the next input image.
    s.inputs.PE01_Detected = a.detected || a.rising;
    s.inputs.PE02_Detected = b.detected || b.rising;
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
    const dt = this.config.stepSeconds;
    this.accumulator += Math.min(0.25, seconds) * this.multiplier;
    const due = Math.floor((this.accumulator + 1e-12) / dt);
    this.accumulator = Math.max(0, this.accumulator - due * dt);
    const n = Math.min(25, due);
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
