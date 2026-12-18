import * as T from "three";
import type { Layout, Point } from "../config";
import {
  Parts,
  type Palette,
  front,
  halfPi,
  aluminium,
  slot,
  rubber,
  steel,
  bolt,
  texture,
} from "./parts";

const signs = [-1, 1];
function extrusion(p: Parts, center: Point, size: Point, axis: number) {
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
    beltWidth: w,
  } = d;
  const outer = side + r / 2;
  for (const s of signs) {
    const z = s * side;
    for (const i of signs)
      extrusion(p, [0, axis + i * 0.0225, z], [end * 2 - 0.282, 0.045, r], 0);
    // Low UHMW edge guide on stand-offs above the extrusion.
    p.box(
      [0, y + 0.044, s * (w / 2 + 0.004)],
      [2 * end - 0.24, 0.038, 0.018],
      slot,
      "rubber",
      0.004,
    );
    p.box(
      [0, y + 0.044, s * (w / 2 + 0.017)],
      [2 * end - 0.245, 0.031, 0.008],
      aluminium,
      "alloy",
      0.002,
    );
    for (const x of stations) {
      p.box(
        [x, (y + 0.061 + d.frameTop) / 2, z],
        [0.03, y + 0.061 - d.frameTop, 0.012],
        steel,
        "alloy",
        0.002,
      );
      p.box([x, y + 0.044, s * (side - 0.0115)], [0.031, 0.03, 0.011], steel);
      p.hex([x, y + 0.044, s * (side + 0.009)], 0.007);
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
        [x, axis - d.radius - 0.022, z],
        0.012,
        r + 0.014,
        bolt,
        front,
      );
      p.hex([x, axis - d.radius - 0.022, s * (outer + 0.011)]);
      p.box(
        [x, 0.2425 + r / 2, s * (side - r / 2 - 0.026)],
        [0.04, r, 0.052],
        steel,
      );
      p.hex([x, 0.263, s * (outer + 0.004)]);
    }
    for (const i of signs) {
      const x = i * end;
      p.box([x - i * 0.046, axis, z], [0.19, 0.126, r], steel, "alloy", 0.009);
      p.box(
        [x - i * 0.012, axis, s * (outer + 0.008)],
        [0.131, 0.091, 0.016],
        slot,
        "paint",
        0.009,
      );
      p.cylinder(
        [x, axis, s * (outer + 0.024)],
        0.041,
        0.021,
        slot,
        front,
        "paint",
      );
      p.cylinder([x, axis, s * (outer + 0.035)], 0.026, 0.011, bolt, front);
      p.cylinder([x, axis, s * (outer + 0.043)], 0.016, 0.009, steel, front);
      for (const a of signs)
        for (const b of signs)
          p.hex(
            [x + a * 0.049 - i * 0.012, axis + 0.032 * b, s * (outer + 0.02)],
            0.008,
          );
    }
  }
  for (const x of stations) {
    extrusion(p, [x, 0.22, 0], [r, r, side * 2 - r], 2);
    p.cylinder(
      [x, axis - d.radius - 0.022, 0],
      0.022,
      side * 2 - r - 0.005,
      steel,
      front,
    );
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

function belt(p: Parts, d: Layout) {
  const {
    end,
    radius,
    axis,
    beltWidth: w,
    beltThickness: t,
    drumRadius: r,
    side,
  } = d;
  for (const i of signs) {
    const x = i * end;
    p.box(
      [0, axis + i * (radius - t / 2), 0],
      [2 * end, t, w],
      0x33373b,
      "rubber",
    );
    p.cylinder([x, axis, 0], r, w + 0.018, steel, front, "alloy", 64);
    p.cylinder([x, axis, 0], 0.021, side * 2, steel, front);
    const arc = new T.Shape();
    arc.absarc(0, 0, radius, -halfPi, halfPi, false);
    arc.absarc(0, 0, r, halfPi, -halfPi, true);
    arc.closePath();
    const wrap = new T.ExtrudeGeometry(arc, {
      depth: w,
      curveSegments: 16,
      bevelEnabled: false,
    });
    p.add(wrap, [x, axis, -w / 2], 0x33373b, "rubber", [
      0,
      0,
      i === 1 ? 0 : Math.PI,
    ]);
  }
}

export function conveyor(d: Layout, m: Palette) {
  const p = new Parts("CV-01", [0, 0, 0], m, { drive: d.drive });
  frame(p, d);
  belt(p, d);
  const plate = texture(512, 112, (c) => {
    c.fillStyle = "#212831";
    c.fillRect(0, 0, 512, 112);
    c.fillStyle = "#ff6426";
    c.fillRect(0, 0, 20, 112);
    c.fillStyle = "white";
    c.font = "bold 70px Arial";
    c.fillText("CV–01   →", 55, 80);
  });
  p.decal([-0.44, d.axis, d.side + d.rail / 2 + 0.001], 0.29, 0.063, plate);
  // Soft belt contact at each carton footprint, baked for this static review.
  const contact = texture(1536, 256, (c) => {
    const u = 1536 / (2 * d.end),
      v = 256 / d.beltWidth;
    for (const {
      center: [x, , z],
      size: [w, , b],
    } of d.parcels) {
      for (const blur of [0.012, 0.048]) {
        c.filter = "blur(" + blur * u + "px)";
        c.fillStyle = "rgba(0,0,0,.73)";
        c.fillRect(
          (x + d.end - w / 2) * u,
          (z + d.beltWidth / 2 - b / 2) * v,
          w * u,
          b * v,
        );
      }
    }
  });
  p.decal([0, d.surface + 0.00035, 0], d.end * 2, d.beltWidth, contact, [
    -halfPi,
    0,
    0,
  ]);
  return p.finish();
}

export function photoEye(d: Layout, m: Palette, index: number) {
  const z = d.side + d.rail / 2,
    x = d.sensors[index],
    h = d.surface - d.axis + 0.138;
  const p = new Parts("PE-0" + (index + 1), [x, d.axis, z], m, {
    beam: [0, h, -0.024],
    reflector: [0, h, -2 * z + 0.024],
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
          [0.009, 0.079, 0.049],
          [0.029, 0.001, 0.048],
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
        [0.029, 0.008, 0.027],
        [0.021, 0.017, 0.055],
        rubber,
        "rubber",
        0.003,
      );
    }
  }
  return p.finish();
}
