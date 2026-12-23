import type { Overlays } from "./model/trackingOverlay";
import type { Group } from "three";
import type { Diagnostics } from "./edge/connection";
import type { LinkStatus } from "./plc/link";
import { localOperator, type OperatorPort } from "./sim/operator";
import { Simulation } from "./sim/engine";
import type { InspectionRequest } from "./sim/inspection";
import { dimensions, layout, machine, type Variant } from "./config";

export const views = [
  "Overview",
  "Control cabinet",
  "Vision station",
  "Inspection camera",
  "Pneumatic pusher",
  "Reject chute",
  "Encoder",
  "Packaging",
] as const;
export type View =
  | (typeof views)[number]
  | "Cabinet interior"
  | "Safety relays"
  | "Drive keypad"
  | "I/O rack"
  | "Air supply"
  | "Vision hardware";

export function controllerLabel(
  execution: Simulation["execution"],
  state: LinkStatus["state"] = "Connecting",
) {
  if (execution === "local") return "Simulated PLC";
  if (execution === "shadow")
    return (
      "Simulated PLC · Comparison" + (state === "Online" ? "" : " · " + state)
    );
  return (
    "Virtual PLC · " +
    (execution === "commissioning" ? "Empty belt · " : "") +
    state
  );
}

// Browser adapter only. The standalone engine never reads a wall clock.
export class Runtime {
  root?: Group;
  doorOpen = false;
  engineeringPaint?: () => void;
  plc?: LinkStatus;
  mqtt?: Diagnostics;
  disconnectPlc?: () => void;
  beginProgramming?: () => void;
  toggleMqtt?: () => void;
  mqttSuspended = false;
  engineeringPick?: (id: string) => void;
  readonly sim: Simulation;
  readonly operator: OperatorPort;
  overlays: Overlays = {
    camera: false,
    centres: false,
    ids: false,
    reject: false,
    stop: false,
  };
  beams = false;
  readonly preview = document.createElement("canvas");
  private debugCanvas: HTMLCanvasElement | null = null;
  onUpdate?: () => void;
  subscribe = (update: () => void) => {
    this.onUpdate = update;
    return () => {
      this.onUpdate = undefined;
    };
  };
  drawInspection = (target: HTMLCanvasElement, id: number, at: number) => {
    if (this.captured?.id !== id || this.captured.acquiredAt !== at)
      return false;
    target.getContext("2d")?.drawImage(this.preview, 0, 0);
    return true;
  };
  finishCapture(request: InspectionRequest) {
    this.captured = request;
    this.debugCanvas?.getContext("2d")?.drawImage(this.preview, 0, 0);
    this.onUpdate?.();
  }
  capture?: InspectionRequest;
  captureTravel = 0;
  captured?: InspectionRequest;
  setPreview = (canvas: HTMLCanvasElement | null) => {
    this.debugCanvas = canvas;
    if (this.captured) canvas?.getContext("2d")?.drawImage(this.preview, 0, 0);
  };
  clearImage() {
    this.capture = this.captured = undefined;
    this.debugCanvas?.getContext("2d")?.clearRect(0, 0, 640, 480);
    this.preview
      ?.getContext("2d")
      ?.clearRect(0, 0, this.preview.width, this.preview.height);
  }
  changeRecipe(variant: Variant) {
    const paused = this.sim.status === "Paused";
    this.extended = false;
    this.clearImage();
    this.sim.reset(variant);
    this.last = performance.now();
    if (paused) this.sim.pause();
  }
  extended = false;
  view: View = "Overview";
  preset?: (name: View) => void;
  get sample() {
    return this.view === "Packaging" && this.sim.status === "Paused";
  }
  clearPreview() {
    this.extended = false;
    if (this.view === "Packaging") this.preset?.("Overview");
  }
  private paint?: () => void;
  get sceneReady() {
    return !!this.paint;
  }
  private last = 0;
  private scans = 0;
  private cost = 0;
  private frame = 0;
  private reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  constructor(stress = false, execution: Simulation["execution"] = "local") {
    this.sim = new Simulation(
      stress ? layout({ ...dimensions, feedSeconds: 0.1 }) : machine,
      undefined,
      undefined,
      execution,
    );
    this.operator = localOperator(this.sim);
    this.preview.width = 640;
    this.preview.height = 480;
    this.sim.inspection.onAcquire = (request) => {
      if (
        this.sim.state.inputs.QS01_Power &&
        !this.sim.services.visionTrip &&
        this.sim.services.cameraConnected
      ) {
        this.capture = request;
        this.captureTravel = this.sim.state.mechanical.travel;
      }
    };
    if (this.reduce.matches) this.sim.pause();
  }
  get microseconds() {
    return this.scans ? (1000 * this.cost) / this.scans : 0;
  }
  reset() {
    this.clearPreview();
    this.clearImage();
    this.sim.reset(machine.sku);
    if (this.reduce.matches) this.sim.pause();
    this.last = performance.now();
    this.beams = false;
    this.cost = this.scans = 0;
    this.refresh();
  }
  refresh() {
    this.paint?.();
  }
  connect(paint: () => void) {
    this.paint = paint;
    const sim = this.sim;
    let fault = sim.state.mechanical.fault;
    const run = () => {
      const t = performance.now();
      const before = sim.displayTravel,
        o = sim.state.outputs;
      const revision = sim.station.revision,
        red = o.StackLight_Red,
        valve = o.SV01_Extend,
        beam = sim.state.inputs.PE04_RejectConfirmed;
      const green = o.StackLight_Green,
        amber = o.StackLight_Amber,
        running = sim.state.inputs.Drive_Running;
      const introduced = sim.state.introduced,
        completed = sim.history.vision.completed,
        alarm = sim.sequence.fault,
        button = sim.panelMoving;
      const n = sim.advance((t - this.last) / 1000);
      this.last = t;
      if (
        sim.history.vision.completed !== completed ||
        alarm !== sim.sequence.fault
      )
        this.onUpdate?.();
      if (n) {
        this.scans += n;
        this.cost += performance.now() - t;
      }
      if (
        (n && button) ||
        introduced !== sim.state.introduced ||
        this.capture ||
        sim.state.inputs.Inspection_ResultAvailable ||
        revision !== sim.station.revision ||
        red !== o.StackLight_Red ||
        valve !== o.SV01_Extend ||
        beam !== sim.state.inputs.PE04_RejectConfirmed ||
        before !== sim.displayTravel ||
        green !== o.StackLight_Green ||
        amber !== o.StackLight_Amber ||
        running !== sim.state.inputs.Drive_Running ||
        fault !== sim.state.mechanical.fault
      )
        paint();
      fault = sim.state.mechanical.fault;
      this.frame = requestAnimationFrame(run);
    };
    const visibility = () => {
      cancelAnimationFrame(this.frame);
      this.last = performance.now();
      sim.setHidden(document.hidden);
      if (!document.hidden) this.frame = requestAnimationFrame(run);
    };
    const reduced = () => {
      if (this.reduce.matches) {
        sim.pause();
        paint();
      }
    };
    document.addEventListener("visibilitychange", visibility);
    this.reduce.addEventListener("change", reduced);
    paint();
    visibility();
    return () => {
      this.paint = undefined;
      cancelAnimationFrame(this.frame);
      document.removeEventListener("visibilitychange", visibility);
      this.reduce.removeEventListener("change", reduced);
    };
  }
}
