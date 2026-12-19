import type { Layout, ProductDefinition, Variant } from "../config.ts";

export const defects = [
  "Missing label",
  "Misaligned label",
  "Missing barcode",
  "Incorrect barcode",
  "Incorrect variant",
  "Missing batch",
  "Crushed corner",
  "Damaged packaging",
] as const;
export type Defect = (typeof defects)[number];
export type Condition = Defect | "Good";
export interface Recipe {
  readonly id: string;
  readonly expected: ProductDefinition;
  readonly labelTolerance: number; // metres on the top face
  readonly angleTolerance: number; // radians
}
export interface Appearance {
  readonly variant: Variant;
  readonly barcode: string | null;
  readonly batch: string | null;
  readonly label: readonly [number, number] | null;
  readonly angle: number;
  readonly crushed: boolean;
  readonly damaged: boolean;
}

export function recipeFor(d: Layout, variant: Variant): Recipe {
  const expected = d.skus.find((p) => p.variant === variant);
  if (!expected) throw Error("Unknown production recipe");
  return {
    id: expected.sku,
    expected,
    labelTolerance: 0.003,
    angleTolerance: 0.06,
  };
}

// Physical print and shape data are shared by all identical packs in a run.
// Neither the forced condition nor an answer key travels with an inspection.
function appearance(
  d: Layout,
  recipe: Recipe,
  condition: Condition,
): Appearance {
  const p = recipe.expected;
  const other = d.skus[(d.skus.indexOf(p) + 1) % d.skus.length];
  const shifted = condition === "Misaligned label";
  return {
    variant: condition === "Incorrect variant" ? other.variant : p.variant,
    barcode:
      condition === "Missing barcode"
        ? null
        : condition === "Incorrect barcode"
          ? "81972"
          : p.barcode,
    batch: condition === "Missing batch" ? null : p.batch,
    label:
      condition === "Missing label"
        ? null
        : shifted
          ? [p.label[0] - 0.116, p.label[1] + 0.044]
          : p.label,
    angle: shifted ? -0.24 : 0,
    damaged: condition === "Damaged packaging",
    crushed: condition === "Crushed corner",
  };
}

// Index timing noise by event ordinal, never by scan count or failed feed
// attempts. Feed and inspection use distinct streams and never draw defects.
const streams = {
  feed: 0x5b31ad27,
  inspection: 0x14d2a38b,
  occurrence: 0x180c1073,
  kind: 0x46292d81,
  variant: 0x9304bea7,
  severity: 0x31de125b,
  alignment: 0xc5a17723,
  classify: 0x43d90bea,
  read: 0x81a1f509,
  error: 0x38ee0579,
};
export function jitter(
  seed: number,
  stream: keyof typeof streams,
  ordinal: number,
  amplitude: number,
) {
  if (!amplitude) return 0;
  let x = (seed ^ streams[stream]) + Math.imul(ordinal, 0x9e3779b9);
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return amplitude * (((x ^ (x >>> 15)) >>> 0) / 2147483648 - 1);
}

export class Production {
  readonly recipe: Recipe;
  readonly good: Appearance;
  private readonly prints = new Map<Condition, Appearance>();
  private seed: number;
  private serial = 0;
  private variants: Appearance[];
  random = true;
  probability: number;
  next: Condition | null = null;
  consecutive = 0;
  // Relative weights, independent of the overall probability.
  readonly weights = defects.map(() => 1);
  constructor(d: Layout, variant = d.sku) {
    this.recipe = recipeFor(d, variant);
    this.seed = d.defectSeed >>> 0;
    this.probability = d.defectRate;
    this.good = appearance(d, this.recipe, "Good");
    this.variants = d.skus
      .filter((p) => p.variant !== variant)
      .map((p) => ({ ...this.good, variant: p.variant }));
    this.prints.set("Good", this.good);
    for (const defect of defects)
      this.prints.set(defect, appearance(d, this.recipe, defect));
  }
  changeVariant(d: Layout, variant: Variant) {
    const next = new Production(d, variant);
    next.seed = this.seed;
    next.serial = this.serial;
    next.random = this.random;
    next.probability = this.probability;
    next.next = this.next;
    next.consecutive = this.consecutive;
    Object.assign(next.weights, this.weights);
    return next;
  }
  reset(seed: number) {
    this.seed = seed >>> 0;
    this.serial = 0;
    this.next = null;
    this.consecutive = 0;
  }
  take() {
    const forced = this.next;
    if (this.consecutive > 1) this.consecutive--;
    else {
      this.consecutive = 0;
      this.next = null;
    }
    const n = ++this.serial;
    const chance = 0.5 + jitter(this.seed, "occurrence", n, 0.5),
      kind = 0.5 + jitter(this.seed, "kind", n, 0.5);
    if (forced) return this.prints.get(forced)!;
    if (!this.random || chance >= this.probability) return this.good;
    let pick = kind * this.weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < defects.length; i++) {
      pick -= this.weights[i];
      if (pick < 0) {
        if (defects[i] === "Incorrect variant")
          return this.variants[
            Math.floor(
              (0.5 + jitter(this.seed, "variant", n, 0.5)) *
                this.variants.length,
            )
          ];
        return this.prints.get(defects[i])!;
      }
    }
    return this.good;
  }
}
