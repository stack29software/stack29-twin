import type { Layout } from "../config.ts";

export interface Product {
  id: number;
  kind: number;
  x: number;
  previousX: number;
  offset: number;
  gap: number | null;
}

export class Feeder {
  products: Product[] = [];
  introduced = 0;
  discharged = 0;
  automatic = true;
  lastFeed = 0;
  private serial = 0;
  private d: Layout;
  constructor(d: Layout) {
    this.d = d;
    // Ordered downstream to upstream. Original PK identifiers follow the model.
    for (const [kind, p] of d.parcels.entries()) this.add(kind, p.center[0], 0);
    this.products.reverse();
    this.advance(0);
  }
  private add(kind: number, x: number, travel: number) {
    this.products.push({
      id: ++this.serial,
      kind,
      x,
      previousX: x,
      offset: x - travel,
      gap: null,
    });
    this.introduced++;
  }
  private half(kind: number) {
    return this.d.productSizes[kind][0] / 2;
  }
  advance(travel: number) {
    let ahead: Product | undefined;
    for (const p of this.products) {
      p.previousX = p.x;
      p.x = travel + p.offset;
      p.gap = ahead
        ? ahead.x - p.x - this.half(ahead.kind) - this.half(p.kind)
        : null;
      ahead = p;
    }
  }
  discharge() {
    while (this.products.length && this.products[0].x >= this.d.end) {
      this.products.shift();
      this.discharged++;
    }
    if (this.products.length) this.products[0].gap = null;
  }
  feed(time: number, travel: number, speed: number, manual = false) {
    const { tailX, maxProducts, feedSeconds, spacing, productSizes } = this.d;
    if (
      !manual &&
      (!this.automatic ||
        speed <= 0 ||
        time - this.lastFeed + 1e-10 < feedSeconds)
    )
      return false;
    if (this.products.length >= maxProducts) return false;
    const kind = this.serial % productSizes.length;
    const last = this.products.at(-1);
    const gap = last
      ? last.x - tailX - this.half(last.kind) - this.half(kind)
      : null;
    if (gap !== null && gap < spacing) return false;
    this.add(kind, tailX, travel);
    this.products.at(-1)!.gap = gap;
    this.lastFeed = time;
    return true;
  }
  resetCounts() {
    this.introduced = this.products.length;
    this.discharged = 0;
  }
}
