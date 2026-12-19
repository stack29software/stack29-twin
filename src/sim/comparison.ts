import type { ProductTracker } from "./tracking.ts";
import type { Product } from "./products.ts";

// Optional commissioning observer. Pair once at the physical PE-01 transition
// and follow the same inventory serial even if an estimate subsequently drifts.
export class TrackingComparison {
  private readonly pairs = new Map<
    number,
    { productId: number; actual: number; error: number }
  >();
  maximum = 0;
  reset() {
    this.pairs.clear();
    this.maximum = 0;
  }
  read(id: number) {
    return this.pairs.get(id);
  }
  update(tracker: ProductTracker, products: readonly Product[], time: number) {
    for (const id of this.pairs.keys()) {
      let present = false;
      for (const record of tracker.active)
        if (record.id === id) {
          present = true;
          break;
        }
      if (!present) this.pairs.delete(id);
    }
    for (const t of tracker.active) {
      let pair = this.pairs.get(t.id);
      if (!pair && t.entryTime === time) {
        const limit = tracker.geometry.maxSpeed * tracker.geometry.step + 1e-8;
        const product = products.find(
          (p) => p.x >= t.reference - 1e-8 && p.x <= t.reference + limit,
        );
        if (!product) continue;
        pair = { productId: product.id, actual: 0, error: 0 };
        this.pairs.set(t.id, pair);
      }
      if (!pair) continue;
      for (const p of products)
        if (p.id === pair.productId) {
          pair.actual = p.x;
          pair.error = t.centre - p.x;
          this.maximum = Math.max(this.maximum, Math.abs(pair.error));
          break;
        }
    }
  }
}
