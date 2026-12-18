import type { Layout, Point } from "../config";
import {
  Parts,
  type Palette,
  front,
  aluminium,
  slot,
  rubber,
  steel,
  bolt,
  texture,
} from "./parts";

const signs = [-1, 1];
export function extrusion(p: Parts, center: Point, size: Point, axis: number) {
  // Recessed dark core with four corner lands leaving open 8 mm slots.
  const a = (axis + 1) % 3,
    b = (axis + 2) % 3;
  const core: Point = [...size];
  core[a] -= 0.009;
  core[b] -= 0.009;
  p.box(center, core, slot);
  const land: Point = [...size];
  land[a] = (size[a] - 0.008) / 2;
  land[b] = (size[b] - 0.008) / 2;
  for (const i of signs)
    for (const j of signs) {
      const pos: Point = [...center];
      pos[a] += (i * (size[a] - land[a])) / 2;
      pos[b] += (j * (size[b] - land[b])) / 2;
      p.box(pos, land, aluminium, "alloy", 0.0012);
    }
}

function frame(p: Parts, d: Layout) {
  const {
    side,
    rail: r,
    axis,
    base,
    stations,
    end,
    footHeight: f,
    surface: y,
  } = d;
  const outer = side + r / 2;
  for (const s of signs) {
    const z = s * side;
    for (const i of signs)
      extrusion(p, [0, axis + i * 0.0225, z], [end * 2 - 0.282, 0.045, r], 0);
    for (const x of stations) {
      extrusion(p, [x, (base + f) / 2, z], [r, base - f, r], 1);
      p.box(
        [x, f - 0.008, z],
        [r + 0.002, 0.016, r + 0.002],
        slot,
        "paint",
        0.002,
      );
      p.cylinder([x, (f + 0.016) / 2, z], 0.009, f - 0.044, steel);
      p.cylinder(
        [x, f - 0.022, z],
        0.017,
        0.012,
        aluminium,
        undefined,
        "alloy",
        6,
      );
      p.cylinder([x, 0.027, z], 0.031, 0.019, steel);
      p.cylinder([x, 0.01, z], 0.046, 0.02, rubber, undefined, "rubber");
      p.box(
        [x, base + 0.01, s * (outer + 0.004)],
        [0.113, 0.146, 0.008],
        steel,
        "alloy",
        0.004,
      );
      for (const dx of [-0.037, 0.037])
        for (const dy of [0.0225, 0.0675])
          p.hex([x + dx, base + dy, s * (outer + 0.011)]);
      p.hex([x, base - 0.018, s * (outer + 0.011)]);
      // Return idler shafts seat in the leg uprights.

      p.cylinder(
        [x, d.returnY(x) - d.idlerDiameter / 2, z],
        0.012,
        r + 0.014,
        bolt,
        front,
      );
      p.hex([x, d.returnY(x) - d.idlerDiameter / 2, s * (outer + 0.011)]);
      p.box(
        [x, 0.2425 + r / 2, s * (side - r / 2 - 0.026)],
        [0.04, r, 0.052],
        steel,
      );
      p.hex([x, 0.263, s * (outer + 0.004)]);
    }
    for (const i of signs) {
      const x = i === 1 ? end : d.tailX;
      const centerY = i === 1 ? axis : y - d.tailRadius;
      p.box(
        [x - i * 0.046, centerY, z],
        [0.19, 0.126, r],
        steel,
        "alloy",
        0.009,
      );
      p.box(
        [x - i * 0.012, centerY, s * (outer + 0.008)],
        [0.131, 0.091, 0.016],
        slot,
        "paint",
        0.009,
      );
      p.cylinder(
        [x, centerY, s * (outer + 0.024)],
        0.041,
        0.021,
        slot,
        front,
        "paint",
      );
      p.cylinder([x, centerY, s * (outer + 0.035)], 0.026, 0.011, bolt, front);
      for (const a of signs)
        for (const b of signs)
          p.hex(
            [
              x + a * 0.049 - i * 0.012,
              centerY + 0.032 * b,
              s * (outer + 0.02),
            ],
            0.008,
          );
    }
  }
  for (const x of stations) {
    extrusion(p, [x, 0.22, 0], [r, r, side * 2 - r], 2);
  }
  for (const s of signs) {
    extrusion(
      p,
      [(s * (end - 0.27)) / 2, 0.27, -side],
      [end - 0.27 - r, r, r],
      0,
    );
  }
  // Slider bed between the two belt runs.
  p.box(
    [0, y - d.beltThickness - 0.008, 0],
    [2 * end - 0.18, 0.016, 2 * side - r],
    steel,
  );
  for (const x of stations)
    p.box([x, y - 0.035, 0], [0.046, 0.03, side * 2 - r], steel);
  p.box(
    [0, d.trayY, d.trayZ],
    [end * 2 - 0.25, 0.05, 0.048],
    slot,
    "paint",
    0.004,
  );
  for (const x of stations)
    p.box([x, d.trayY - 0.029, side - 0.068], [0.034, 0.008, 0.091], steel);
}

export function conveyor(d: Layout, m: Palette) {
  const p = new Parts("CV-01", [0, 0, 0], m, { drive: d.drive });
  frame(p, d);
  // Low wear strips leave the photoeye axes clear. Each support slides on a cross rod.
  const left = d.reject - d.opening / 2,
    right = d.reject + d.opening / 2;
  for (const s of signs) {
    const z = s * (d.guide + 0.005);
    for (const [a, b] of [
      [d.tailX + 0.114, left],
      [right, d.end - 0.114],
    ]) {
      p.box(
        [(a + b) / 2, d.surface + 0.011, z],
        [b - a, 0.014, 0.01],
        0x425360,
        "rubber",
        0.002,
      );
      p.box(
        [(a + b) / 2, d.surface + 0.012, z + s * 0.008],
        [b - a - 0.005, 0.013, 0.006],
        aluminium,
        "alloy",
        0.001,
      );
    }
    for (const x of [
      d.tailX + 0.186,
      d.trigger - 0.19,
      d.vision.x + 0.336,
      left - 0.106,
      right + 0.106,
      d.end - 0.189,
    ]) {
      p.box(
        [x, d.frameTop + 0.037, s * d.side],
        [0.032, 0.074, 0.035],
        steel,
        "alloy",
        0.003,
      );
      p.box(
        [x, d.surface + 0.029, s * d.side],
        [0.045, 0.031, 0.047],
        slot,
        "paint",
        0.004,
      );
      p.cylinder(
        [x, d.surface + 0.029, (s * (d.side + d.guide + 0.051)) / 2],
        0.006,
        d.side - d.guide + 0.021,
        aluminium,
        front,
        "alloy",
        12,
      );
      p.cylinder(
        [x, d.surface + 0.05, s * d.side],
        0.013,
        0.013,
        rubber,
        undefined,
        "rubber",
        10,
      );
      p.box([x, d.surface + 0.022, z + s * 0.016], [0.025, 0.029, 0.01], steel);
      p.hex([x, d.surface + 0.012, z + s * 0.024], 0.005);
    }
  }

  const plate = texture(512, 112, (c) => {
    c.fillStyle = "#212831";
    c.fillRect(0, 0, 512, 112);
    c.fillStyle = "#ff6426";
    c.fillRect(0, 0, 20, 112);
    c.fillStyle = "white";
    c.font = "bold 70px Arial";
    c.fillText("CV–01   →", 55, 80);
  });
  p.decal([-0.184, d.axis, d.side + d.rail / 2 + 0.001], 0.29, 0.063, plate);
  return p.finish();
}

export function photoEye(d: Layout, m: Palette, index: number) {
  const z = d.side + d.rail / 2,
    x = d.paths[index].x,
    h = d.paths[index].y - d.axis;
  const p = new Parts("PE-0" + (index + 1), [x, d.axis, z], m, {
    beam: [0, h, d.paths[index].half - z],
    reflector: [0, h, -d.paths[index].half - z],
  });
  for (const s of signs) {
    const rear = s === -1;
    const plane = rear ? -2 * z : 0;
    const at = (dz: number) => plane + s * dz;
    p.box(
      [0, h / 2 - 0.041, at(0.004)],
      [0.052, h, 0.008],
      steel,
      "alloy",
      0.003,
    );
    for (const y of [-0.0225, 0.0225]) p.hex([0, y, at(0.012)], 0.008);
    p.box(
      [0, h - 0.041, at(0.031)],
      [0.052, 0.007, 0.058],
      aluminium,
      "alloy",
      0.001,
    );
    p.box(
      [0, h, at(0.033)],
      [0.044, 0.076, 0.046],
      rear ? rubber : 0x105887,
      "paint",
      0.004,
    );
    if (rear) {
      p.box([0, h, at(-0.003)], [0.038, 0.058, 0.03], rubber, "paint");
      p.box([0, h, at(-0.02)], [0.035, 0.053, 0.005], 0xced3d4, "glass");
    } else {
      p.cylinder([0, h, -0.005], 0.017, 0.037, rubber, front, "paint");
      p.cylinder([0, h, -0.024], 0.012, 0.003, 0x571d22, front, "glass");
      p.box([0, h, at(0.057)], [0.037, 0.063, 0.006], rubber, "paint", 0.002);
      for (const dy of [-0.023, 0.023])
        p.hex([0, h + dy, 0.062], 0.004, front, 0.003);
      p.cylinder([0, h - 0.059, 0.037], 0.011, 0.031, rubber);
      p.cylinder([0, h - 0.08, 0.037], 0.009, 0.015, steel);
      p.hose(
        [
          [0, h - 0.087, 0.037],
          [0.01, -0.015, 0.047],
          [0.029, -0.044, 0.048],
          [0.035, -0.094, 0.026],
          [0.035, d.trayY - d.axis, -0.03],
          [0.035, d.trayY - d.axis, d.trayZ - z + 0.035],
        ],
        0.0055,
        0xff771a,
      );
      p.cylinder(
        [0.035, d.trayY - d.axis, d.trayZ - z + 0.031],
        0.013,
        0.019,
        steel,
        front,
        "alloy",
        6,
      );
      p.cylinder(
        [0.035, d.trayY - d.axis, d.trayZ - z + 0.044],
        0.009,
        0.012,
        rubber,
        front,
      );
      p.box(
        [0.029, -0.04, 0.027],
        [0.021, 0.017, 0.055],
        rubber,
        "rubber",
        0.003,
      );
    }
  }
  return p.finish();
}
