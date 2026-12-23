import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as T from "three";
import { machine as d, type Point } from "../config";
import {
  Parts,
  type Palette,
  aluminium,
  steel,
  slot,
  rubber,
  bolt,
  front,
  halfPi,
  texture,
} from "./parts";
import { extrusion } from "./conveyor";

const sides = [-1, 1],
  blue = 0x135c84,
  cyan = 0x1379aa,
  orange = 0xed7824;
const edge = d.side + d.rail / 2;
const y = d.surface;
const up: Point = [-halfPi, 0, 0];

// Mounts on a static assembly keep local transforms even when its meshes batch by finish.
function mount(p: Parts, id: string, pos: Point) {
  const a = new T.Group();
  a.name = id;
  a.position.set(...pos);
  p.group.add(a);
  return a;
}
function tag(
  p: Parts,
  id: string,
  pos: Point,
  w = 0.096,
  rot: Point = [0, 0, 0],
) {
  const map = texture(256, 72, (c) => {
    c.fillStyle = "#1b2b38";
    c.fillRect(0, 0, 256, 72);
    c.fillStyle = "#ed732d";
    c.fillRect(0, 0, 12, 72);
    c.fillStyle = "white";
    c.font = "bold 50px Arial";
    c.textAlign = "center";
    c.fillText(id, 134, 54);
  });
  p.decal(pos, w, (w * 72) / 256, map, rot);
}

export function encoder(m: Palette) {
  const p = new Parts("ENC-01", [d.tailX, d.axis, edge + 0.047], m, {
    coupling: [0, 0, 0],
  });
  p.cylinder([0, 0, 0.088], 0.034, 0.062, blue, front, "paint");
  p.cylinder([0, 0, 0.062], 0.039, 0.012, steel, front);
  p.cylinder([0, 0, 0.121], 0.033, 0.008, slot, front);
  tag(p, "ENC-01", [0, 0, 0.1252], 0.058);
  // Open U bracket carries the fixed housing independently of the rotating coupling.
  for (const s of sides) {
    p.box(
      [0.068, s * 0.05, -0.043],
      [0.113, 0.021, 0.009],
      steel,
      "alloy",
      0.002,
    );
    p.box([0.068, s * 0.05, 0.005], [0.009, 0.021, 0.098], steel);
    p.box([0.035, s * 0.05, 0.052], [0.076, 0.021, 0.008], steel);
    p.hex([0.107, s * 0.05, -0.036]);
  }
  p.box([0, 0, 0.052], [0.086, 0.111, 0.008], steel, "alloy", 0.003);
  for (const s of sides) p.hex([0.032, s * 0.035, 0.059], 0.006);
  p.cylinder([0, -0.042, 0.09], 0.009, 0.023, steel, undefined, "alloy", 8);
  p.hose(
    [
      [0, -0.052, 0.09],
      [0.011, -0.099, 0.09],
      [0.058, -0.14, 0.082],
      [0.118, -0.159, 0.043],
      [0.143, d.trayY - d.axis, d.trayZ - edge - 0.018],
    ],
    0.005,
    rubber,
  );
  p.cylinder(
    [0.143, d.trayY - d.axis, d.trayZ - edge - 0.016],
    0.012,
    0.026,
    steel,
    front,
    "alloy",
    6,
  );
  p.box(
    [0.143, d.trayY - d.axis, d.trayZ - edge - 0.042],
    [0.021, 0.028, 0.022],
    slot,
  );
  const c = new Parts("ENC-01-coupling", [0, 0, 0], m);
  c.cylinder([0, 0, 0.024], 0.008, 0.05, steel, front);
  for (const z of [0.009, 0.036])
    c.cylinder([0, 0, z], 0.019, 0.017, bolt, front, "alloy", 12);
  c.cylinder([0, 0, 0.022], 0.018, 0.01, orange, front, "rubber", 8);
  c.box([0, 0.018, 0.009], [0.004, 0.003, 0.012], slot);
  p.group.add(c.finish());
  return p.finish();
}

export function gantry(m: Palette) {
  const v = d.vision,
    h = d.cameraHeight;
  const p = new Parts("CAM-01", [v.x, y, 0], m, { optic: [0, h, 0] });
  const cross = h + 0.184,
    offset = 0.168;
  const optic = mount(p, "CAM-01-optical-axis", [0, h, 0]);
  optic.rotation.x = -halfPi;
  const lighting = mount(p, "LT-01", [0, v.barY - y, 0]);
  lighting.userData.bars = [-v.barZ, v.barZ];
  for (const s of sides) {
    const z = s * d.side;
    extrusion(
      p,
      [offset, (cross - 0.05) / 2, z],
      [0.04, cross + 0.01, 0.04],
      1,
    );
    p.box(
      [offset, -0.035, s * (edge + 0.005)],
      [0.119, 0.14, 0.01],
      steel,
      "alloy",
      0.004,
    );
    p.box([offset, 0.018, s * (d.side + 0.022)], [0.039, 0.103, 0.008], steel);
    for (const i of sides) {
      for (const j of sides)
        p.hex(
          [offset + 0.041 * i, -0.059 + 0.023 * j, s * (edge + 0.013)],
          0.007,
        );
      p.box(
        [offset + 0.032 * i, 0.003, z],
        [0.024, 0.066, 0.032],
        aluminium,
        "alloy",
        0.003,
      );
    }
    p.box(
      [offset, cross - 0.052, z - s * 0.043],
      [0.033, 0.066, 0.046],
      steel,
      "alloy",
      0.003,
    );
    p.hex([offset, cross - 0.044, z + s * 0.023]);
    p.box([offset, cross + 0.023, z], [0.049, 0.005, 0.048], rubber);
    // Adjustable outriggers keep both bar lights outside the optical cone.
    const ly = v.barY - y,
      lz = s * v.barZ;
    p.box(
      [offset, ly + 0.055, (z + lz) / 2],
      [0.028, 0.028, d.side - v.barZ],
      aluminium,
      "alloy",
      0.002,
    );
    p.box([offset, ly + 0.054, z + s * 0.022], [0.045, 0.073, 0.007], steel);
    for (const sign of sides)
      p.hex([offset, ly + 0.054 + sign * 0.023, z + s * 0.029], 0.007);
    p.box(
      [0.019, ly + 0.054, lz],
      [0.323, 0.022, 0.024],
      steel,
      "alloy",
      0.002,
    );
    for (const sign of sides) {
      p.box(
        [sign * 0.133, ly + 0.025, lz],
        [0.008, 0.069, 0.039],
        steel,
        "alloy",
        0.002,
      );
      p.hex([sign * 0.14, ly, lz], 0.009, [0, 0, halfPi]);
    }
    const a = 0.76 * s;
    p.box([0, ly, lz], [0.26, 0.035, 0.047], slot, "paint", 0.004, [a, 0, 0]);
    p.box(
      [0, ly - 0.018 * Math.cos(a), lz - 0.018 * Math.sin(a)],
      [0.246, 0.004, 0.036],
      0xffffef,
      "glass",
      0.001,
      [a, 0, 0],
    );
    for (const q of [-0.011, 0, 0.011])
      p.box(
        [
          0,
          ly + 0.018 * Math.cos(a) - q * Math.sin(a),
          lz + 0.018 * Math.sin(a) + q * Math.cos(a),
        ],
        [0.251, 0.005, 0.003],
        steel,
        "alloy",
        0,
        [a, 0, 0],
      );
    p.cylinder([0.099, ly + 0.023, lz + s * 0.019], 0.007, 0.017, steel, [
      a,
      0,
      0,
    ]);
    p.hose(
      [
        [0.099, ly + 0.023, lz + s * 0.019],
        [0.121, ly + 0.052, lz + s * 0.03],
        [0.135, ly + 0.077, (z + lz) / 2 + s * 0.018],
        [0.161, ly + 0.079, z - s * 0.01],
        [offset, ly + 0.052, z],
      ],
      0.004,
      rubber,
    );
  }
  extrusion(p, [offset, cross, 0], [0.045, 0.04, 2 * d.side + 0.044], 2);
  // Slotted optical bench and fine adjustment slide.
  for (const s of sides) {
    p.box(
      [0.066, cross + 0.027, 0.051 * s],
      [0.244, 0.014, 0.022],
      steel,
      "alloy",
      0.002,
    );
    p.box([0.039, cross + 0.0345, 0.051 * s], [0.11, 0.001, 0.006], slot);
    p.hex([offset, cross + 0.037, 0.051 * s], 0.008, [0, 0, 0]);
    p.hex([0.02, cross + 0.038, 0.051 * s], 0.007, [0, 0, 0]);
    p.box(
      [0.021, h + 0.146, 0.051 * s],
      [0.024, 0.098, 0.01],
      steel,
      "alloy",
      0.002,
    );
  }
  p.box([0, h + 0.093, 0], [0.072, 0.012, 0.117], aluminium, "alloy", 0.003);
  p.box([0, h + 0.061, 0], [0.062, 0.055, 0.064], blue, "paint", 0.005);
  p.box([0, h + 0.036, 0], [0.065, 0.009, 0.066], slot, "paint", 0.002);
  p.cylinder([0, h + 0.021, 0], 0.024, 0.025, rubber);
  for (const level of [0.009, 0.016, 0.028])
    p.cylinder([0, h + level, 0], 0.026, 0.005, steel);
  p.cylinder([0, h + 0.005, 0], 0.022, 0.009, slot);
  p.cylinder([0, h + 0.0002, 0], 0.017, 0.001, 0x102432, undefined, "glass");
  p.box([-0.022, h + 0.079, 0.032], [0.009, 0.004, 0.003], 0x85d5a2, "glass");
  tag(p, "CAM-01", [0, h + 0.058, 0.0323], 0.055);
  for (const [j, color] of [rubber, 0x396759].entries()) {
    const z = (j - 0.5) * 0.031;
    p.cylinder([0, h + 0.111, z], 0.009, 0.024, steel, undefined, "alloy", 8);
    p.hose(
      [
        [0, h + 0.121, z],
        [0, h + 0.163, z],
        [0.024, cross + 0.005, z],
        [0.107, cross + 0.005, z],
        [0.147, cross, z],
      ],
      0.0045,
      color,
    );
  }
  // One closed trunk down the operator upright to the local junction box.
  p.box(
    [offset + 0.026, cross / 2, d.side],
    [0.018, cross, 0.036],
    slot,
    "paint",
    0.002,
  );
  for (const q of [0.068, 0.281, 0.428])
    p.box([offset + 0.027, q, d.side], [0.021, 0.009, 0.042], steel);
  p.box(
    [offset + 0.087, -0.067, edge + 0.034],
    [0.128, 0.11, 0.067],
    0xb5c0cb,
    "paint",
    0.006,
  );
  p.box(
    [offset + 0.087, -0.067, edge + 0.069],
    [0.127, 0.11, 0.009],
    aluminium,
    "paint",
    0.003,
  );
  tag(p, "JB-01", [offset + 0.087, -0.067, edge + 0.074], 0.078);
  p.hose(
    [
      [offset + 0.026, 0.066, d.side],
      [offset + 0.063, 0.04, d.side + 0.03],
      [offset + 0.07, -0.017, edge + 0.035],
    ],
    0.009,
    rubber,
  );
  p.hose(
    [
      [offset + 0.089, -0.116, edge + 0.04],
      [offset + 0.089, -0.166, edge + 0.035],
      [offset + 0.089, d.trayY - y, d.trayZ + 0.016],
    ],
    0.009,
    rubber,
  );
  return p.finish();
}

export function rejection(m: Palette) {
  const c = d.cy,
    x = d.reject;
  const p = new Parts("CY-01", [x, y, 0], m, {
    home: [0, 0, c.home],
    extended: [0, 0, c.extended],
  });
  const a = c.axisY - y,
    body = c.bodyZ,
    back = body - c.stroke - 0.095;
  const { post, rear, supplyZ } = c;
  // Table attached to the back rail. Extra rear legs carry the overhung cylinder.
  for (const s of sides) {
    const u = s * post;
    extrusion(
      p,
      [u, -0.053, (rear - edge) / 2],
      [0.034, 0.044, -rear - edge],
      2,
    );
    p.box([u, -0.057, -edge - 0.005], [0.064, 0.08, 0.012], steel);
    p.hex([u, -0.083, -edge - 0.015]);
    extrusion(
      p,
      [u, (-y + 0.085 - 0.075) / 2, rear + 0.03],
      [0.038, y - 0.16, 0.038],
      1,
    );
    p.cylinder([u, -y + 0.055, rear + 0.03], 0.009, 0.063, steel);
    p.cylinder([u, -y + 0.016, rear + 0.03], 0.042, 0.032, rubber);
    p.box([u, -0.082, rear + 0.03], [0.049, 0.014, 0.05], steel);
  }
  p.box(
    [0, -0.023, (rear - edge) / 2],
    [0.448, 0.016, -rear - edge],
    aluminium,
    "alloy",
    0.003,
  );
  // Barrel end blocks and external tie rods. Two sliding guide bars run
  // alongside the cylinder through independent bearing blocks.
  p.cylinder(
    [0, a, (body + back) / 2],
    0.039,
    body - back,
    aluminium,
    front,
    "alloy",
    32,
  );
  for (const z of [body - 0.016, back + 0.016]) {
    p.box([0, a, z], [0.092, 0.09, 0.032], blue, "paint", 0.005);
    p.box([0, 0.015, z], [0.086, 0.06, 0.031], steel, "alloy", 0.003);
    p.box([0, -0.008, z], [0.142, 0.014, 0.052], steel);
    for (const s of sides) {
      p.hex([0.059 * s, 0.003, z], 0.008, [0, 0, 0]);
      for (const j of sides) p.hex([s * 0.036, a + j * 0.034, z + 0.02], 0.006);
    }
  }
  for (const s of sides) {
    for (const j of sides)
      p.cylinder(
        [s * 0.035, a + j * 0.035, (body + back) / 2],
        0.004,
        body - back - 0.032,
        steel,
        front,
        "alloy",
        10,
      );
    for (const z of [body + 0.018, body - 0.06]) {
      p.box(
        [s * 0.071, 0.046, z],
        [0.041, 0.122, 0.048],
        steel,
        "alloy",
        0.004,
      );
      p.cylinder([s * 0.071, a, z], 0.02, 0.058, slot, front);
    }
  }
  p.cylinder([0, a, body + 0.008], 0.022, 0.017, steel, front);
  // Sensor rail and two reed switches wired to the local enclosure.
  p.box(
    [-0.037, a + 0.024, (body + back) / 2],
    [0.009, 0.015, body - back - 0.052],
    steel,
  );
  for (const [i, z] of [back + 0.055, body - 0.054].entries()) {
    mount(p, i ? "CY-01B" : "CY-01A", [-0.044, a + 0.026, z]);
    p.box(
      [-0.044, a + 0.026, z],
      [0.012, 0.014, 0.033],
      rubber,
      "rubber",
      0.002,
    );
    p.box([-0.044, a + 0.034, z], [0.007, 0.002, 0.009], orange, "glass");
    p.hose(
      [
        [-0.05, a + 0.026, z],
        [-0.081, 0.143, z],
        [-0.121, 0.115, z],
        [-0.15, 0.026, z],
        [-0.155, 0.008, z],
      ],
      0.003,
      rubber,
    );
  }
  p.box(
    [-0.155, 0, (rear - edge) / 2],
    [0.035, 0.027, -rear - edge - 0.025],
    slot,
    "paint",
    0.002,
  );
  p.box(
    [-0.15, 0.025, back - 0.04],
    [0.081, 0.08, 0.063],
    steel,
    "paint",
    0.003,
  );
  p.hose(
    [
      [-0.153, 0.003, -edge - 0.03],
      [-0.154, 0.004, -edge + 0.025],
      [-0.153, -0.035, -d.side],
    ],
    0.008,
    rubber,
  );
  // The two port connections turn outwards over the guide rods into clips.
  for (const [i, z] of [body - 0.017, back + 0.017].entries()) {
    p.cylinder(
      [0.017, a + 0.052, z],
      0.009,
      0.016,
      0xc99a50,
      undefined,
      "alloy",
      6,
    );
    p.cylinder([0.017, a + 0.069, z], 0.009, 0.019, slot);
    const lane = 0.141 + i * 0.022;
    p.hose(
      [
        [0.017, a + 0.078, z],
        [0.035, 0.189, z],
        [0.091, 0.18, z],
        [lane, 0.105, z],
        [lane, 0.025, z],
        [lane, 0.006, z + (i ? 0.04 : -0.04)],
        [lane, 0.005, supplyZ - 0.04 - i * 0.057],
        [0.216, 0.006, supplyZ - 0.027 - i * 0.043],
        [0.239, 0.014, supplyZ + 0.033 - i * 0.025],
        [0.244, 0.052 + i * 0.035, supplyZ + 0.084],
        [0.269, 0.086 + i * 0.036, supplyZ + 0.104],
        [0.29, 0.086 + i * 0.036, supplyZ + 0.086],
        [0.29, 0.086 + i * 0.036, supplyZ + 0.073],
      ],
      0.005,
      cyan,
    );
  }
  for (const z of [body - 0.097, back + 0.092])
    p.box([0.152, -0.002, z], [0.051, 0.026, 0.009], steel);
  p.box([0, a + 0.04, (body + back) / 2], [0.077, 0.005, 0.024], steel);
  tag(p, "CY-01", [0, a + 0.043, (body + back) / 2], 0.072, up);
  const moving = new Parts("CY-01-slide", [0, 0, c.home], m);
  const [w, h, t] = c.plate;
  moving.box([0, 0.005 + h / 2, -t / 2], [w, h, t], 0x365069, "paint", 0.002);
  moving.box(
    [0, 0.005 + h / 2, -0.0006],
    [w - 0.004, h - 0.003, 0.0015],
    0xebe5d2,
    "rubber",
  );
  moving.box(
    [0, 0.061, -0.015],
    [0.139, 0.087, 0.012],
    aluminium,
    "alloy",
    0.003,
  );
  moving.box([0, a, -0.026], [0.17, 0.036, 0.018], steel, "alloy", 0.004);
  for (const u of [-0.071, 0, 0.071]) {
    const rod = u === 0 ? c.pistonLength : c.guideLength;
    moving.cylinder(
      [u, a, -0.035 - rod / 2],
      u === 0 ? 0.013 : 0.009,
      rod,
      bolt,
      front,
    );
    moving.hex([u, a, -0.008], 0.009);
  }
  p.group.add(moving.finish());
  supply(p, m);
  guard(p, post, rear, m);
  return p.finish();
}

function supply(p: Parts, m: Palette) {
  const z = d.cy.supplyZ,
    u = 0.352;
  mount(p, "FR-01", [u, 0.1, z]);
  mount(p, "PS-01", [u + 0.067, 0.149, z]);
  mount(p, "SV-01", [0.289, 0.104, z]);
  // Service plate and cantilever brackets beside the clear enclosure.
  for (const x of [0.284, 0.447]) {
    p.box([x, -0.06, (z - edge) / 2], [0.036, 0.045, -z - edge], steel);
    p.box([x, -0.06, -edge - 0.007], [0.069, 0.081, 0.014], steel);
    p.box([x, 0.026, z - 0.02], [0.034, 0.215, 0.031], steel);
  }
  p.box([0.369, 0.065, z], [0.237, 0.261, 0.009], aluminium, "alloy", 0.004);
  for (const x of [0.263, 0.474])
    for (const h of [-0.035, 0.178]) p.hex([x, h, z + 0.008], 0.006);
  p.box([u, 0.115, z + 0.037], [0.055, 0.057, 0.068], blue, "paint", 0.003);
  p.cylinder([u, 0.172, z + 0.041], 0.021, 0.062, rubber);
  p.cylinder([u, 0.035, z + 0.04], 0.022, 0.109, slot);
  p.cylinder([u, 0.029, z + 0.04], 0.023, 0.064, steel);
  p.cylinder([u, -0.032, z + 0.04], 0.009, 0.025, steel);
  p.cylinder([u, 0.116, z + 0.08], 0.03, 0.019, rubber, front);
  const dial = texture(128, 128, (g) => {
    g.translate(64, 64);
    g.fillStyle = "#f5f4ee";
    g.beginPath();
    g.arc(0, 0, 62, 0, 2 * Math.PI);
    g.fill();
    g.fillStyle = "#172535";
    for (let i = -10; i <= 10; i++) {
      g.save();
      g.rotate(i * 0.225);
      g.fillRect(-1, -56, 3, i % 5 ? 7 : 14);
      g.restore();
    }
    g.font = "bold 19px Arial";
    g.fillText("bar", -14, 33);
    g.font = "bold 15px Arial";
    g.fillText("0", -39, 32);
    g.fillText("8", 29, 32);
  });
  p.decal([u, 0.116, z + 0.09], 0.053, 0.053, dial);
  const needle = new Parts("FR-01-needle", [u, 0.116, z + 0.091], m);
  needle.box([0, 0.008, 0], [0.002, 0.024, 0.001], 0xc53a1b, "paint");
  needle.cylinder([0, 0, 0], 0.0026, 0.002, slot, front);
  p.group.add(needle.finish());
  p.box([0.421, 0.134, z + 0.038], [0.049, 0.048, 0.053], slot, "paint", 0.003);
  p.box([0.421, 0.134, z + 0.066], [0.034, 0.019, 0.004], 0x27495a, "glass");
  p.box([0.29, 0.104, z + 0.036], [0.05, 0.093, 0.061], steel, "alloy", 0.004);
  p.box([0.29, 0.048, z + 0.038], [0.049, 0.035, 0.058], slot, "paint", 0.004);
  for (const i of [-1, 1]) {
    p.cylinder(
      [0.29 + i * 0.014, 0.17, z + 0.04],
      0.008,
      0.042,
      0xb88745,
      undefined,
      "alloy",
      12,
    );
    p.cylinder([0.29, 0.104 + i * 0.018, z + 0.069], 0.008, 0.014, slot, front);
  }
  p.cylinder(
    [0.39, 0.119, z + 0.037],
    0.01,
    0.165,
    0xbe9655,
    [0, 0, halfPi],
    "alloy",
    12,
  );
  p.hose(
    [
      [0.471, 0.119, z + 0.037],
      [0.513, 0.115, z + 0.037],
      [0.53, 0.042, z + 0.037],
      [0.518, -0.016, z + 0.091],
      [0.494, -0.051, -edge],
    ],
    0.006,
    cyan,
  );
  p.hose(
    [
      [0.29, 0.037, z + 0.042],
      [0.28, 0.01, z + 0.043],
      [0.286, -0.032, z + 0.077],
      [0.303, -0.059, -edge],
    ],
    0.005,
    rubber,
  );
  p.hose(
    [
      [0.421, 0.155, z + 0.028],
      [0.418, 0.186, z + 0.014],
      [0.396, 0.176, z + 0.005],
    ],
    0.004,
    rubber,
  );
  tag(p, "FR-01", [0.421, 0.03, z + 0.005], 0.078);
  // Cable outlet towards the rear rail.
  p.box([0.396, 0.176, z + 0.011], [0.015, 0.017, 0.014], slot);
}

function guard(p: Parts, post: number, rear: number, m: Palette) {
  const top = 0.273,
    nose = edge + 0.012;
  mount(p, "GD-01", [0, top, 0]);
  mount(p, "GS-01", [post, top, -edge + 0.041]);
  const glass = new T.MeshStandardMaterial({
    color: 0xa9d6df,
    transparent: true,
    opacity: 0.13,
    roughness: 0.32,
    depthWrite: false,
  });
  const panels: T.BufferGeometry[] = [];
  const pane = (pos: Point, size: Point) => {
    panels.push(new T.BoxGeometry(...size).translate(...pos));
  };
  for (const s of sides) {
    const x = post * s;
    for (const z of [rear, -edge, edge]) {
      p.box(
        [x, (top - 0.014) / 2, z],
        [0.023, top + 0.028, 0.023],
        aluminium,
        "alloy",
        0.002,
      );
      p.box([x, -0.013, z], [0.042, 0.041, 0.033], slot, "paint", 0.003);
      p.box(
        [x, -0.045, Math.sign(z) === 1 ? edge + 0.007 : z],
        [0.041, 0.067, 0.014],
        steel,
      );
      p.hex([x, -0.049, z + 0.017]);
    }
    p.box(
      [x, top, (rear + nose) / 2],
      [0.024, 0.024, nose - rear],
      aluminium,
      "alloy",
      0.002,
    );
    p.box(
      [x, top - 0.002, (rear + nose) / 2],
      [0.025, 0.005, nose - rear],
      slot,
    );
    pane([x, 0.14, (rear - edge) / 2], [0.004, 0.233, -edge - rear - 0.023]);
    pane([x, 0.168, 0], [0.004, 0.18, 2 * edge - 0.024]);
    p.box([x, 0.073, 0], [0.012, 0.012, 2 * edge], steel);
    for (const z of [-edge + 0.045, edge - 0.07, rear + 0.038])
      p.hex([x, 0.286, z], 0.006, [0, 0, 0]);
  }
  for (const z of [nose, rear, -edge])
    p.box([0, top, z], [2 * post, 0.024, 0.02], aluminium, "alloy", 0.002);
  pane([0, top, (rear - edge) / 2], [0.38, 0.004, -edge - rear - 0.022]);
  const lid = new Parts("GD-01-lid", [-post, top + 0.015, 0], m);
  const acrylic = new T.Mesh(
    new T.BoxGeometry(2 * post - 0.012, 0.005, 2 * edge - 0.024),
    glass,
  );
  acrylic.position.x = post;
  lid.group.add(acrylic);
  for (const s of sides)
    lid.box(
      [post, 0, s * (edge - 0.018)],
      [2 * post - 0.01, 0.009, 0.012],
      steel,
    );
  pane([0, 0.13, rear], [0.38, 0.25, 0.004]);
  pane([0, 0.202, nose], [0.38, 0.112, 0.004]);
  p.group.add(new T.Mesh(mergeGeometries(panels), glass));
  for (const z of [-edge + 0.057, edge - 0.057])
    p.box([-post, 0.29, z], [0.048, 0.013, 0.053], slot, "paint", 0.003);
  p.box(
    [post, 0.288, -edge + 0.041],
    [0.034, 0.025, 0.073],
    0xe5a22b,
    "paint",
    0.003,
  );
  lid.box([2 * post - 0.021, 0, -edge + 0.041], [0.012, 0.018, 0.035], slot);
  p.hose(
    [
      [post, 0.288, -edge + 0.01],
      [post + 0.018, 0.265, -edge - 0.007],
      [post + 0.018, 0.159, -edge - 0.012],
      [post + 0.018, -0.036, -edge - 0.012],
    ],
    0.004,
    rubber,
  );
  for (const z of [-0.048, 0.048])
    lid.box([post + 0.144, 0.012, z], [0.012, 0.024, 0.014], slot);
  lid.box(
    [post + 0.144, 0.026, 0],
    [0.017, 0.016, 0.108],
    rubber,
    "paint",
    0.004,
  );
  p.group.add(lid.finish());
}

// Fixed eyes face inward across the chute or over the removable bin.
// Keep the bin rim below the lower edge of the optical brackets.
function rejectEye(p: Parts, index: 3 | 4) {
  const { half, y: h, z } = d.paths[index],
    id = index === 3 ? "PE-04" : "PE-05";
  const node = mount(p, id, [half, h, z]);
  node.userData.mounts = { beam: [0, 0, 0], reflector: [-2 * half, 0, 0] };
  for (const s of sides) {
    const x = s * (half + 0.024);
    p.box([x, h - 0.02, z], [0.043, 0.005, 0.042], steel);
    p.box(
      [x, h, z],
      [0.036, 0.036, 0.029],
      s > 0 ? blue : rubber,
      "paint",
      0.003,
    );
    p.box([s * (half + 0.003), h, z], [0.008, 0.026, 0.025], rubber);
    p.box(
      [s * (half - 0.002), h, z],
      [0.003, 0.022, 0.021],
      s > 0 ? 0x571d22 : 0xd5dfe1,
      "glass",
    );
    p.box(
      [x, h + 0.018, z],
      [0.008, 0.003, 0.012],
      s > 0 ? orange : steel,
      "glass",
    );
    for (const k of sides)
      p.hex([x + 0.011 * k, h - 0.024, z], 0.004, [0, 0, 0]);
  }
  p.cylinder(
    [half + 0.049, h, z],
    0.007,
    0.018,
    steel,
    [0, 0, halfPi],
    "alloy",
    8,
  );
}

export function chute(m: Palette) {
  const { width: w, lip, start, run, drop, wall, thickness: t } = d.chute;
  const p = new Parts("Reject chute", [d.reject, 0, 0], m, {
    entry: [0, y, start],
    exit: [0, y - drop, lip + run],
  });
  const angle = Math.atan2(drop, run),
    span = Math.hypot(drop, run);
  const rot: Point = [angle, 0, 0];
  const bed = y - 0.001 - t / 2;
  const metal = 0xa7b2ba;
  const slope = (x: number, h: number, dist: number): Point => [
    x,
    bed + h * Math.cos(angle) - dist * Math.sin(angle),
    lip + h * Math.sin(angle) + dist * Math.cos(angle),
  ];
  // Flush transfer tongue and folded chute. Keep the hem on the outside.
  p.box([0, bed, (lip + start) / 2], [w, t, lip - start], metal);
  p.box(slope(0, 0, span / 2), [w, t, span], metal, "alloy", 0, rot);
  // Continuous side profile with a mitred top hem and a cut-out for PE-04.
  const corner = wall * Math.tan(angle / 2);
  const cheek = new T.Shape();
  cheek.moveTo(start - lip, 0);
  cheek.lineTo(0, 0);
  cheek.lineTo(run, -drop);
  cheek.lineTo(run + wall * Math.sin(angle), wall * Math.cos(angle) - drop);
  cheek.lineTo(corner, wall);
  cheek.lineTo(start - lip, wall);
  cheek.closePath();
  const port = new T.Path();
  port.absarc(
    d.paths[3].z - lip,
    d.paths[3].y - bed,
    0.019,
    0,
    Math.PI * 2,
    true,
  );
  cheek.holes.push(port);
  for (const s of sides) {
    const x = (s * (w + t)) / 2;
    p.add(
      new T.ExtrudeGeometry(cheek, {
        depth: t,
        bevelEnabled: false,
        curveSegments: 10,
      }),
      [x + t / 2, bed, lip],
      metal,
      "alloy",
      [0, -halfPi, 0],
    );
    p.box(
      [x + s * 0.005, bed + wall, (lip + start + corner) / 2],
      [0.012, t, lip - start + corner],
      metal,
    );
    p.box(
      slope(x + s * 0.005, wall, (span - corner) / 2),
      [0.012, t, span + corner],
      metal,
      "alloy",
      0,
      rot,
    );
    p.box(
      slope(x + s * 0.01, wall - 0.004, (span - corner) / 2),
      [t, 0.009, span + corner],
      metal,
      "alloy",
      0,
      rot,
    );
    p.box(
      slope(s * (w / 2 + 0.021), -0.012, span * 0.6),
      [0.047, 0.025, 0.059],
      steel,
      "alloy",
      0.003,
      rot,
    );
    p.box(
      [s * (w / 2 + 0.035), d.paths[3].y - 0.031, d.paths[3].z],
      [0.014, 0.02, 0.027],
      steel,
    );
    p.box([x, y - 0.017, edge + 0.006], [0.022, 0.04, 0.048], steel);
    p.box(
      [x, y - 0.104, edge + 0.008],
      [0.056, 0.188, 0.015],
      steel,
      "alloy",
      0.003,
    );
    for (const h of [0.052, 0.098]) p.hex([x, y - h, edge + 0.02]);
    // Cantilever stiffener below the slide, braced back to the conveyor.
    p.box(
      slope(s * 0.097, -0.014, span / 2),
      [0.02, 0.024, span],
      steel,
      "alloy",
      0,
      rot,
    );
    const [u, h, z] = slope(s * 0.097, -0.03, 0.166);
    const rise = h - (y - 0.176),
      reach = z - edge - 0.01;
    p.box(
      [u, h - rise / 2, z - reach / 2],
      [0.023, 0.022, Math.hypot(rise, reach)],
      steel,
      "alloy",
      0,
      [-Math.atan2(rise, reach), 0, 0],
    );
  }
  rejectEye(p, 3);
  const confirm = d.paths[3];
  p.hose(
    [
      [confirm.half + 0.058, confirm.y, confirm.z],
      slope(0.202, -0.04, 0.6 * span),
      slope(0.128, -0.042, 0.48 * span),
      slope(0.114, -0.042, 0.24 * span),
      [0.13, y - 0.13, edge + 0.05],
      [0.152, d.trayY, d.trayZ + 0.03],
    ],
    0.004,
    0xff771a,
  );
  for (const t of [0.26, 0.46])
    p.box(
      slope(0.113, -0.033, t * span),
      [0.04, 0.023, 0.011],
      slot,
      "alloy",
      0,
      rot,
    );
  // The two posts stay with the locator. The bin slides out towards +Z.
  const { half, y: h, z } = d.paths[4],
    b = d.binZ;
  const bin = new Parts("Reject bin", [0, 0, b], m);
  const color = 0x2c687a,
    depth = d.bin.depth,
    high = h - 0.036;
  p.box([0, 0.012, b], [0.526, 0.024, depth + 0.062], slot, "paint", 0.005);
  p.box([0, 0.045, b - depth / 2 - 0.017], [0.44, 0.05, 0.017], steel);
  bin.box([0, 0.036, 0], [0.39, 0.024, depth], color, "paint", 0.005);
  for (const s of sides) {
    const u = s * (half + 0.024);
    p.box([u, 0.045, b], [0.036, 0.049, depth + 0.045], steel, "alloy", 0.004);
    p.box([u, (h + 0.045) / 2, z], [0.026, h - 0.089, 0.028], steel);
    p.box([u, 0.079, z], [0.047, 0.018, 0.064], slot);
    // Raised rear stops and replaceable rub strips leave the front open.
    p.box(
      [s * 0.17, 0.071, b - depth / 2 - 0.012],
      [0.048, 0.069, 0.012],
      rubber,
      "rubber",
      0.002,
    );
    p.box(
      [s * 0.211, 0.052, b],
      [0.005, 0.029, depth - 0.016],
      rubber,
      "rubber",
      0.002,
    );
    for (const end of [-1, 1])
      p.hex([u, 0.072, b + end * (depth / 2 - 0.021)], 0.006, [0, 0, 0]);
    p.hex([u, 0.091, z - 0.021], 0.007, [0, 0, 0]);
    bin.box(
      [s * 0.19, (high + 0.044) / 2, 0],
      [0.01, high - 0.044, depth],
      color,
      "paint",
      0.003,
    );
    bin.box(
      [s * 0.19, high, 0],
      [0.024, 0.022, depth + 0.014],
      color,
      "paint",
      0.005,
    );
    bin.box(
      [0, (high + 0.044) / 2, s * (depth / 2 - 0.005)],
      [0.374, high - 0.044, 0.01],
      color,
      "paint",
      0.003,
    );
    bin.box(
      [0, high, (s * depth) / 2],
      [0.394, 0.022, 0.02],
      color,
      "paint",
      0.005,
    );
    for (const u of [-0.16, 0.16])
      bin.box(
        [u, high / 2 + 0.02, (s * depth) / 2],
        [0.016, high - 0.061, 0.01],
        color,
        "paint",
        0.003,
      );
  }
  bin.box(
    [0, high - 0.044, depth / 2 + 0.009],
    [0.158, 0.034, 0.029],
    slot,
    "rubber",
    0.007,
  );
  tag(bin, "REJECT", [0, 0.156, depth / 2 + 0.001], 0.17);
  p.group.add(bin.finish());
  rejectEye(p, 4);
  const trunk = d.trayZ + 0.065;
  p.hose(
    [
      [half + 0.057, h, z],
      [0.276, h - 0.032, z],
      [0.251, h - 0.089, z],
      [0.247, 0.105, z],
      [0.248, 0.064, b],
      [0.248, 0.055, b - 0.214],
      [0.208, 0.026, b - 0.275],
      [0.152, 0.026, trunk + 0.106],
      [0.095, 0.03, trunk + 0.019],
    ],
    0.004,
    0xff771a,
  );
  for (const level of [0.132, 0.273])
    p.box([half + 0.027, level, z], [0.041, 0.009, 0.032], slot);
  p.box(
    [0.096, 0.025, trunk + 0.019],
    [0.072, 0.05, 0.088],
    steel,
    "paint",
    0.004,
  );

  p.box([0.075, d.trayY - 0.031, trunk - 0.025], [0.03, 0.017, 0.064], steel);
  p.hose(
    [
      [0.075, d.trayY - 0.055, trunk],
      [0.075, d.trayY, trunk - 0.016],
      [0.075, d.trayY, d.trayZ + 0.021],
    ],
    0.007,
    rubber,
  );
  p.box(
    [0.075, (0.05 + d.trayY) / 2, trunk],
    [0.029, d.trayY - 0.05, 0.026],
    steel,
  );
  return p.finish();
}
