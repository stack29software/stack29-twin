import type { Layout } from "../config.ts";
import type { Product } from "./products.ts";
import type { ControllerInputs } from "./io.ts";
import type { ProductionMeasurements } from "./measurements.ts";

export interface Transfer {
  product: Product;
  y: number;
  z: number;
  tilt: number;
  yaw: number;
  phase: "pushing" | "sliding" | "falling" | "collected";
  distance: number;
  speed: number;
  elapsed: number;
}

// Symmetric trapezoidal velocity with 12% acceleration and braking ramps.
function profile(u: number) {
  const a = 0.12;
  if (u < a) return (u * u) / (2 * a * (1 - a));
  if (u > 1 - a) return 1 - (1 - u) ** 2 / (2 * a * (1 - a));
  return (u - a / 2) / (1 - a);
}

// No tracking IDs, verdicts or intended destination enter the mechanical model.
export class RejectStation {
  private readonly d: Layout;
  private readonly events: ProductionMeasurements;
  private phase = 0;
  private delay = 0;
  private spool = false;
  private serviceRemaining = 0;
  private readonly span: number;
  private readonly sin: number;
  private readonly cos: number;
  private readonly beamDistance: number;
  private supplyBar = 6;
  get bar() {
    return this.supplyBar;
  }
  set bar(value: number) {
    if (!Number.isFinite(value) || value < 0 || value > 8)
      throw RangeError("Invalid regulator setting");
    this.supplyBar = value;
    this.revision++;
  }
  get pressure() {
    return this.supplyBar >= 4;
  }
  set pressure(available: boolean) {
    this.bar = available ? 6 : 0;
  }
  get serviceProgress() {
    return this.servicing
      ? 1 - this.serviceRemaining / this.d.binServiceSeconds
      : 0;
  }
  guardClosed = true;
  stuck = false;
  maskConfirmation = false;
  fraction = 0;
  beam = false;
  servicing = false;
  servicingThisScan = false;
  binCount = 0;
  collected = 0;
  removed = 0;
  transfer?: Transfer;
  readonly visible: Transfer[] = [];
  revision = 0;
  constructor(d: Layout, events: ProductionMeasurements) {
    this.d = d;
    this.events = events;
    this.pressure = d.pressureAvailable;
    this.span = Math.hypot(d.chute.run, d.chute.drop);
    this.sin = Math.sin(d.slopeAngle);
    this.cos = Math.cos(d.slopeAngle);
    const eye = d.paths[3];
    this.beamDistance =
      (eye.z - d.chute.lip) * this.cos +
      (d.surface - 0.001 - d.chute.thickness / 2 - eye.y) * this.sin;
  }
  get face() {
    return this.d.cy.home + this.fraction * this.d.cy.stroke;
  }
  get full() {
    return this.binCount >= this.d.binCapacity;
  }
  publish(i: ControllerInputs) {
    const { cy, endTolerance } = this.d;
    i.CY01_Extended = cy.extended - this.face <= endTolerance;
    i.CY01_Retracted = this.face - cy.home <= endTolerance;
    i.PS01_PressureAvailable = this.pressure;
    i.GS01_GuardClosed = this.guardClosed;
    i.PE04_RejectConfirmed = this.beam && !this.maskConfirmation;
    i.PE05_BinFull = this.full;
    i.Bin_ServiceActive = this.servicing;
  }
  empty() {
    if (
      this.servicing ||
      !this.binCount ||
      this.transfer ||
      this.fraction > 0 ||
      this.spool
    )
      return false;
    this.servicing = true;
    this.serviceRemaining = this.d.binServiceSeconds;
    return true;
  }
  advance(
    command: boolean,
    products: Product[],
    time: number,
    running: boolean,
  ) {
    const d = this.d,
      dt = d.stepSeconds;
    this.servicingThisScan = this.servicing;
    if (this.servicing && !running) {
      this.revision++;
      this.serviceRemaining -= dt;
      if (this.serviceRemaining <= 1e-9) {
        this.removed += this.binCount;
        this.binCount = this.visible.length = 0;
        this.servicing = false;
        this.revision++;
      }
    }
    let movement = dt;
    if (command === this.spool) this.delay = 0;
    else {
      this.delay += dt;
      movement = Math.max(0, this.delay - d.valveDelay);
      if (this.delay + 1e-10 >= d.valveDelay) {
        this.spool = command;
        this.delay = 0;
      }
    }
    if (this.pressure && !this.stuck && movement > 0) {
      const next = this.spool
        ? Math.min(1, this.phase + movement / d.cy.extendSeconds)
        : Math.max(0, this.phase - movement / d.cy.retractSeconds);
      if (next !== this.phase) {
        const face = d.cy.home + profile(next) * d.cy.stroke;
        if (!this.spool || this.contact(products, face, time)) {
          this.phase = next;
          this.fraction = profile(next);
          this.revision++;
        }
      }
    }
    this.beam = false;
    const p = this.transfer;
    if (!p) return;
    if (p.phase === "pushing") {
      p.z = Math.max(p.z, this.face + d.pack[2] / 2);
      if (this.face < d.chute.lip) return;
      p.phase = "sliding";
      p.distance = (this.face - d.chute.lip) / this.cos;
    }
    if (p.phase === "sliding") this.slide(p, dt);
    else if (p.phase === "falling") this.drop(p, dt, time);
    this.revision++;
  }
  private contact(products: Product[], face: number, time: number) {
    const d = this.d,
      half = d.pack[2] / 2;
    if (face < -half || this.transfer?.phase === "pushing") return true;
    for (let j = 0; j < products.length; j++) {
      const product = products[j],
        offset = Math.abs(product.x - d.reject);
      if (offset >= (d.cy.plate[0] + d.pack[0]) / 2) continue;
      // A straddling carton fouls the rail or chute wall and stalls the slide.
      if (
        this.transfer ||
        this.servicing ||
        this.full ||
        2 * offset + d.pack[0] >
          Math.min(d.opening, d.chute.width - 2 * d.chute.thickness)
      )
        return false;
      products.splice(j, 1);
      this.transfer = {
        product,
        y: d.surface + d.pack[1] / 2,
        z: half + face,
        tilt: 0,
        yaw: 0,
        phase: "pushing",
        distance: 0,
        speed: 0,
        elapsed: 0,
      };
      this.events.displaced(product.id, time);
      break;
    }
    return true;
  }
  private slide(p: Transfer, dt: number) {
    const d = this.d,
      half = d.pack[2] / 2,
      h = d.pack[1] / 2;
    const before = p.distance;
    // Rear lower edge follows the folded sheet. The plate can push but never pull.
    const a = d.gravity * (this.sin - d.chuteFriction * this.cos);
    p.speed = Math.max(0, p.speed + a * dt);
    p.distance = Math.min(
      this.span,
      Math.max(before + p.speed * dt, (this.face - d.chute.lip) / this.cos),
    );
    p.tilt = d.slopeAngle * Math.min(1, p.distance / half);
    p.y =
      d.surface -
      0.001 -
      p.distance * this.sin -
      half * Math.sin(p.tilt) +
      h * Math.cos(p.tilt);
    p.z =
      d.chute.lip +
      p.distance * this.cos +
      half * Math.cos(p.tilt) +
      h * Math.sin(p.tilt);
    this.beam =
      before <= this.beamDistance + d.beamRadius &&
      p.distance + 2 * half >= this.beamDistance - d.beamRadius;
    if (p.distance >= this.span) p.phase = "falling";
  }
  private drop(p: Transfer, dt: number, time: number) {
    const d = this.d,
      b = d.bin,
      slot = this.binCount % b.visible;
    const row = (slot % b.rows) - 1,
      layer = Math.floor(slot / b.rows);
    const h = d.pack[1] / 2,
      half = d.pack[2] / 2;
    const startY =
      d.surface - 0.001 - d.chute.drop - half * this.sin + h * this.cos;
    const startZ = d.chute.lip + d.chute.run + half * this.cos + h * this.sin;
    const targetY = b.floor + (layer + 0.5) * d.pack[1];
    const vy = p.speed * this.sin;
    p.elapsed += dt;
    const duration =
      (Math.sqrt(vy * vy + 2 * d.gravity * (startY - targetY)) - vy) /
      d.gravity;
    const u = Math.min(1, p.elapsed / duration);
    const blend = u * u * (3 - 2 * u);
    p.tilt = d.slopeAngle * (1 - blend);
    p.yaw = 0.046 * Math.sin(p.product.id * 17 + d.simulationSeed) * blend;
    p.y = Math.max(
      targetY,
      startY - vy * p.elapsed - 0.5 * d.gravity * p.elapsed * p.elapsed,
    );
    p.z = startZ + (d.binZ + row * b.rowPitch - startZ) * blend;
    if (u < 1) return;
    p.phase = "collected";
    this.collected++;
    this.binCount++;
    this.visible[slot] = p;
    this.events.collect(p.product.id, time);
    this.transfer = undefined;
  }
}
