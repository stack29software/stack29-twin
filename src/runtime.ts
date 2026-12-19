import type { Overlays } from "./model/trackingOverlay";
import { localOperator, type OperatorPort } from "./sim/operator";
import { Simulation } from "./sim/engine";
import type { InspectionRequest } from "./sim/inspection";
import { dimensions, layout, machine, type Variant } from "./config";

export const views = [
  "Overview",
  "Vision station",
  "Inspection camera",
  "Pneumatic pusher",
  "Reject chute",
  "Encoder",
  "Packaging",
] as const;
export type View = (typeof views)[number];

// Browser adapter only. The standalone engine never reads a wall clock.
export class Runtime {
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
  preview: HTMLCanvasElement | null = null;
  capture?: InspectionRequest;
  captureTravel = 0;
  captured?: InspectionRequest;
  setPreview = (canvas: HTMLCanvasElement | null) => {
    this.preview = canvas;
    this.clearImage();
  };
  clearImage() {
    this.capture = this.captured = undefined;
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
  private last = 0;
  private scans = 0;
  private cost = 0;
  private frame = 0;
  private reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  constructor(stress = false) {
    this.sim = new Simulation(
      stress ? layout({ ...dimensions, feedSeconds: 0.1 }) : machine,
    );
    this.operator = localOperator(this.sim);
    this.sim.inspection.onAcquire = (request) => {
      if (this.preview) {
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
      const n = sim.advance((t - this.last) / 1000);
      this.last = t;
      if (n) {
        this.scans += n;
        this.cost += performance.now() - t;
      }
      if (
        this.capture ||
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
