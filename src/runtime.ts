import { localOperator, type OperatorPort } from "./sim/operator";
import { Simulation } from "./sim/engine";
import { dimensions, layout, machine } from "./config";

// Browser adapter only. The standalone engine never reads a wall clock.
export class Runtime {
  readonly sim: Simulation;
  readonly operator: OperatorPort;
  beams = false;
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
    if (this.reduce.matches) this.sim.pause();
  }
  get microseconds() {
    return this.scans ? (1000 * this.cost) / this.scans : 0;
  }
  reset() {
    this.sim.reset();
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
    const run = () => {
      const t = performance.now();
      const before = sim.displayTravel,
        o = sim.state.outputs;
      const green = o.StackLight_Green,
        amber = o.StackLight_Amber;
      const n = sim.advance((t - this.last) / 1000);
      this.last = t;
      if (n) {
        this.scans += n;
        this.cost += performance.now() - t;
      }
      if (
        before !== sim.displayTravel ||
        green !== o.StackLight_Green ||
        amber !== o.StackLight_Amber
      )
        paint();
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
