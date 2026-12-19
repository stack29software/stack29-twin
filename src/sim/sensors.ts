import type { Layout } from "../config.ts";
import type { Product } from "./products.ts";

export interface SensorState {
  detected: boolean;
  previous: boolean;
  rising: boolean;
  falling: boolean;
  count: number;
  lastActivation: number | null;
  lastRelease: number | null;
  duration: number;
}
export function sensor(): SensorState {
  return {
    detected: false,
    previous: false,
    rising: false,
    falling: false,
    count: 0,
    lastActivation: null,
    lastRelease: null,
    duration: 0,
  };
}

// Test the finite beam against each swept carton. Process downstream first,
// so a trailing edge can be followed by another leading edge within one scan.
export function sample(
  d: Layout,
  index: number,
  s: SensorState,
  products: Product[],
  delta: number,
  time: number,
  initial = false,
) {
  const beam = d.beams[index];
  s.previous = s.detected;
  s.rising = s.falling = false;
  let occupied = false;
  for (const p of products) {
    const [length, height, width] = d.productSizes[p.kind];
    const z = d.parcels[p.kind].center[2];
    if (Math.abs(z) > beam.halfSpan + width / 2) continue;
    const dy = Math.max(0, d.surface - beam.y, beam.y - d.surface - height);
    if (dy > beam.radius) continue;
    const reach = length / 2 + Math.sqrt(beam.radius ** 2 - dy ** 2);
    const entry = beam.x - reach,
      exit = beam.x + reach;
    const from = p.previousX;
    if (p.x < entry || from > exit) continue;
    if (p.x <= exit) occupied = true;
    if (initial || (delta > 0 && from < entry)) {
      s.lastActivation = initial
        ? 0
        : time - (d.stepSeconds * (p.x - entry)) / delta;
      if (!initial) {
        s.rising = true;
        s.count++;
      }
    }
    if (p.x > exit) {
      s.falling = true;
      s.lastRelease = time - (d.stepSeconds * (p.x - exit)) / delta;
    }
  }
  s.detected = occupied;
  s.duration = occupied ? Math.max(0, time - (s.lastActivation ?? time)) : 0;
  if (initial) s.previous = occupied;
}
