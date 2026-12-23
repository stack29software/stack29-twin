import { CubicBezierCurve3, TubeGeometry, Vector3 } from "three";
import { machine as d, type Point } from "../config";
import {
  Parts,
  type Palette,
  steel,
  slot,
  aluminium,
  rubber,
  front,
  texture,
} from "./parts";

// One corrugated steel sleeve for the four field cables. Merge the ribs
// and compression fittings into the existing static metal batch.
function fieldConduit(rack: Parts) {
  const { start, end, radius, ribPitch } = d.service.fieldConduit;
  const angle = d.cabinetAngle;
  const from = new Vector3(...start),
    to = new Vector3(...end);
  const normal = new Vector3(-Math.sin(angle), 0, -Math.cos(angle));
  const curve = new CubicBezierCurve3(
    from,
    from.clone().addScaledVector(normal, 0.1),
    to.clone().add(new Vector3(0, 0, 0.1)),
    to,
  );
  const rings = Math.round(curve.getLength() / ribPitch) * 4,
    sides = 14;
  const tube = new TubeGeometry(curve, rings, radius, sides, false);
  const { position, normal: radial } = tube.attributes;
  const v = new Vector3(),
    n = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const phase = Math.floor(i / (sides + 1)) / 4 - (i % (sides + 1)) / sides;
    const inset = 0.0011 * (Math.cos(2 * Math.PI * phase) - 1);
    v.fromBufferAttribute(position, i).addScaledVector(
      n.fromBufferAttribute(radial, i),
      inset,
    );
    position.setXYZ(i, v.x, v.y, v.z);
  }
  tube.computeVertexNormals();
  rack.add(tube, [0, 0, 0], aluminium, "alloy");
  for (const [origin, direction, yaw] of [
    [from, normal, angle],
    [to, new Vector3(0, 0, 1), 0],
  ] as const) {
    const axis: Point = [Math.PI / 2, 0, -yaw];
    const at = (distance: number): Point =>
      origin.clone().addScaledVector(direction, distance).toArray();
    rack.cylinder(at(0.002), radius + 0.009, 0.005, rubber, axis, "rubber");
    rack.cylinder(at(0.01), radius + 0.009, 0.013, steel, axis, "alloy", 6);
    rack.cylinder(at(0.023), radius + 0.002, 0.015, aluminium, axis);
    rack.cylinder(at(0.034), radius + 0.007, 0.012, steel, axis, "alloy", 6);
    rack.cylinder(at(0.042), radius + 0.001, 0.005, slot, axis);
  }
}

// Cabinet exit, protected crossing, labelled M12 field box and transfer stations.
export function field(m: Palette) {
  const [x, y, z] = d.service.junction;
  const rack = new Parts("Field services", [0, 0, 0], m);
  const green = 0x168469,
    air = 0x2583bb;
  const [cx, , cz] = d.enclosure;
  const angle = d.cabinetAngle;
  // The field bundle exits the plinth on the control side. A separate
  // covered run carries the motor cable to the conveyor.
  const {
    end: [exitX],
    floorTurnZ: turnZ,
  } = d.service.fieldConduit;
  const column = x - 0.18;
  fieldConduit(rack);
  rack.box(
    [(column + exitX) / 2, 0.036, turnZ],
    [column - exitX + 0.13, 0.067, 0.135],
    slot,
    "paint",
    0.006,
  );
  rack.box(
    [(column + exitX) / 2, 0.073, turnZ],
    [column - exitX + 0.14, 0.009, 0.14],
    steel,
  );
  rack.box(
    [column, 0.036, (turnZ + z) / 2],
    [0.135, 0.067, turnZ - z + 0.03],
    slot,
    "paint",
    0.006,
  );
  rack.box(
    [column, 0.073, (turnZ + z) / 2],
    [0.14, 0.009, turnZ - z + 0.04],
    steel,
  );
  rack.box([column, y / 2, z], [0.105, y, 0.067], steel);
  rack.box([column, y / 2, z + 0.035], [0.093, y, 0.006], slot);
  for (const [index, color] of [green, 0xff8c23, 0xb2cf46, rubber].entries()) {
    const o = (index - 1.5) * 0.027;
    rack.hose(
      [
        [column + o, y - 0.12, z + 0.036],
        [column + o, y - 0.08, z + 0.049],
        [column + 0.075, y + o, z + 0.043],
        [x - 0.099, y + o, z],
      ],
      0.006,
      color,
      2,
    );
  }
  rack.box([x, y, z], [0.211, 0.124, 0.082], slot, "paint", 0.005);
  rack.box([x, y, z + 0.043], [0.2, 0.115, 0.007], 0x284b59, "paint");
  for (let k = 0; k < 8; k++) {
    const a = x - 0.071 + (k % 4) * 0.047,
      b = y + (k < 4 ? 0.023 : -0.023);
    rack.cylinder([a, b, z + 0.054], 0.014, 0.016, steel, front, "alloy", 6);
    rack.cylinder([a, b, z + 0.068], 0.009, 0.019, rubber, front, "rubber", 10);
    rack.hose(
      [
        [a, b, z + 0.073],
        [a, b - 0.012, z + 0.093],
        [a + 0.024, y - 0.09 - (k % 4) * 0.009, z + 0.06],
        [a + 0.048, y - 0.086, d.trayZ],
        [a + 0.09, y, d.trayZ],
      ],
      0.0038,
      k < 4 ? 0xd86a19 : rubber,
      2,
    );
  }
  rack.decal(
    [x, y + 0.05, z + 0.047],
    0.18,
    0.015,
    texture(512, 48, (c) => {
      c.fillStyle = "#f2f3e9";
      c.fillRect(0, 0, 512, 48);
      c.font = "bold 31px Arial";
      c.fillStyle = "#19273a";
      c.fillText("JB-02     X1    X2    X3    X4", 30, 36);
    }),
  );
  const motorX =
    cx +
    Math.cos(angle) * d.service.motorX -
    (Math.sin(angle) * d.cabinet[2]) / 2;
  const motorZ =
    cz -
    Math.sin(angle) * d.service.motorX -
    (Math.cos(angle) * d.cabinet[2]) / 2;
  const riser = column + 0.133;
  rack.box(
    [riser, 0.033, (z + turnZ) / 2],
    [0.062, 0.066, turnZ - z + 0.062],
    slot,
    "paint",
    0.004,
  );
  rack.box(
    [riser, 0.068, (z + turnZ) / 2],
    [0.065, 0.006, turnZ - z + 0.062],
    steel,
  );
  rack.hose(
    [
      [motorX, 0.066, motorZ + 0.05],
      [motorX, 0.047, turnZ + 0.126],
      [riser - 0.074, 0.045, turnZ + 0.105],
      [riser, 0.033, turnZ],
      [riser, 0.033, z],
    ],
    0.011,
    rubber,
  );
  rack.hose(
    [
      [riser, 0.033, z],
      [riser, 0.14, z - 0.012],
      [riser, y - 0.09, z - 0.012],
      [riser, y, d.trayZ],
    ],
    0.011,
    rubber,
  );
  // Feed air directly to the machine from below the crossing.
  rack.hose(
    [
      [column - 0.075, 0.01, z],
      [column - 0.079, 0.16, z],
      [column - 0.079, y - 0.09, z],
      [column - 0.079, y, d.trayZ],
    ],
    0.007,
    air,
  );
  return rack.finish();
}
export function transfer(sign: number, m: Palette) {
  const span = d.service.transferLength;
  const p = new Parts(
    sign < 0 ? "Infeed rollers" : "Outfeed rollers",
    [(sign * d.length) / 2, d.surface, 0],
    m,
  );
  for (const side of [-1, 1]) {
    p.box(
      [(sign * span) / 2, -0.042, side * 0.14],
      [span, 0.074, 0.022],
      aluminium,
      "alloy",
      0.003,
    );
    p.box(
      [sign * (span - 0.05), -0.451, side * 0.122],
      [0.037, 0.75, 0.037],
      steel,
    );
    p.cylinder(
      [sign * (span - 0.05), -0.85, side * 0.122],
      0.012,
      0.075,
      steel,
      undefined,
      "alloy",
      10,
    );
    p.cylinder(
      [sign * (span - 0.05), -0.888, side * 0.122],
      0.033,
      0.024,
      rubber,
      undefined,
      "alloy",
      12,
    );
    p.box(
      [(sign * span) / 2, 0.023, side * 0.076],
      [span, 0.032, 0.008],
      0x31495c,
      "paint",
    );
  }
  for (let k = 0; k < 9; k++) {
    const a = (sign * (k + 0.5) * span) / 9;
    p.cylinder(
      [a, -0.021, 0],
      0.021,
      0.258,
      k % 3 ? steel : slot,
      front,
      "alloy",
      12,
    );
    p.hex([a, -0.024, 0.154], 0.007);
  }
  const inlet = sign < 0;
  const cover = inlet ? -0.049 : 0.28;
  for (const side of [-1, 1])
    p.box([cover, 0.054, side * 0.098], [0.218, 0.115, 0.012], slot, "paint");
  p.box([cover, 0.112, 0], [0.22, 0.015, 0.211], aluminium, "alloy", 0.004);
  p.decal(
    [cover, 0.064, 0.105],
    0.16,
    0.046,
    texture(384, 104, (c) => {
      c.fillStyle = "#1a303f";
      c.fillRect(0, 0, 384, 104);
      c.fillStyle = "white";
      c.font = "bold 46px Arial";
      c.fillText(inlet ? "INFEED  ›" : "OUTFEED  ›", 39, 68);
    }),
  );
  const meter = new Parts(
    inlet ? "Feed wheel" : "Exit wheel",
    [cover, 0.076, 0],
    m,
  );
  meter.cylinder([0, 0, 0], 0.03, 0.155, rubber, front, "alloy", 16);
  meter.cylinder([0, 0, 0.114], 0.02, 0.017, steel, front, "alloy", 14);
  meter.box([0, 0.009, 0.124], [0.004, 0.016, 0.003], 0xe3a342);
  p.group.add(meter.finish());
  return p.finish();
}
