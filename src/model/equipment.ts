import { panelHardware } from "./panelHardware";
import { Group } from "three";
import type { Layout, Point } from "../config";
import {
  Parts,
  type Palette,
  halfPi,
  front,
  along,
  slot,
  rubber,
  aluminium,
  steel,
  texture,
} from "./parts";

function hazard() {
  return texture(128, 116, (c) => {
    c.beginPath();
    c.moveTo(64, 6);
    c.lineTo(122, 110);
    c.lineTo(6, 110);
    c.closePath();
    c.fillStyle = "#ffcc15";
    c.fill();
    c.lineWidth = 8;
    c.lineJoin = "round";
    c.stroke();
    c.fillStyle = "#171a1c";
    c.fill(new Path2D("M65 30 L47 72 L63 65 L57 98 L81 55 L64 60 L74 30 Z"));
  });
}

export function motor(d: Layout, m: Palette) {
  // Parallel-shaft reducer. The roller output is local zero, motor axis is offset.
  const x = -0.15,
    y = -0.078,
    blue = 0x115b91,
    dark = 0x123e60;
  const scale = d.driveScale;
  const mount = new Parts("M-01", d.drive, m, {
    output: [0, 0, 0],
    input: [x * scale, y * scale, 0.13 * scale],
    gland: [(x - 0.089) * scale, (y + 0.116) * scale, 0.248 * scale],
  });
  // Only the reducer, motor and rotating detail step down a frame size.
  const p = new Parts("M-01-housing", [0, 0, 0], m, {
    output: [0, 0, 0],
    input: [x, y, 0.13],
    gland: [x - 0.089, y + 0.116, 0.248],
  });
  p.cylinder([0, 0, 0.009], 0.055, 0.018, steel, front);
  p.box([-0.066, -0.035, 0.068], [0.26, 0.205, 0.105], dark, "paint", 0.022);
  p.box([-0.066, -0.035, 0.12], [0.257, 0.199, 0.014], blue, "paint", 0.008);
  for (const z of [0.026, 0.05, 0.074, 0.098])
    p.box([-0.065, -0.035, z], [0.271, 0.215, 0.008], blue, "paint", 0.004);
  p.cylinder([0, 0, 0.135], 0.054, 0.019, blue, front, "paint");
  p.cylinder([0, 0, 0.147], 0.04, 0.01, steel, front);
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    p.hex([Math.cos(angle) * 0.046, Math.sin(angle) * 0.046, 0.148], 0.006);
  }
  for (const [a, b] of [
    [-0.17, 0.037],
    [0.052, 0.047],
    [0.039, -0.11],
  ])
    p.hex([a, b, 0.132]);
  p.cylinder([x, y, 0.075], 0.093, 0.11, dark, front, "paint", 40);
  p.cylinder([x, y, 0.147], 0.109, 0.034, blue, front, "paint", 40);
  p.cylinder([x, y, 0.174], 0.092, 0.024, dark, front, "paint", 40);
  p.cylinder([x, y, 0.28], 0.083, 0.196, blue, front, "paint", 40);
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16;
    const sin = Math.sin(a),
      cos = Math.cos(a);
    if (cos < 0.88)
      p.box(
        [x + 0.087 * sin, y + 0.087 * cos, 0.282],
        [0.006, 0.021, 0.18],
        blue,
        "paint",
        0.001,
        [0, 0, -a],
      );
    if (i % 4 === 0) p.hex([x + 0.099 * sin, y + 0.099 * cos, 0.169], 0.007);
  }
  p.cylinder([x, y, 0.405], 0.098, 0.072, dark, front, "paint", 40);
  p.cylinder([x, y, 0.446], 0.089, 0.012, blue, front, "paint", 40);
  p.cylinder([x, y, 0.45], 0.074, 0.004, rubber, front, "rubber", 40);
  for (let i = -6; i <= 6; i++) {
    const v = i * 0.011;
    p.box(
      [x, y + v, 0.459],
      [2 * Math.sqrt(0.076 ** 2 - v * v), 0.004, 0.005],
      dark,
      "paint",
    );
  }
  p.cylinder([x, y, 0.463], 0.03, 0.005, blue, front, "paint");
  const tag = texture(384, 160, (c) => {
    c.fillStyle = "#d8dadd";
    c.fillRect(0, 0, 384, 160);
    c.fillStyle = "#243341";
    c.fillRect(8, 8, 368, 68);
    c.font = "bold 49px Arial";
    c.fillStyle = "white";
    c.fillText("M-01", 22, 60);
    c.fillStyle = "#243341";
    c.font = "bold 32px Arial";
    c.fillText("CV-01   /   DRIVE", 22, 131);
  });
  p.box([x + 0.098, y, 0.275], [0.004, 0.052, 0.125], steel, "alloy", 0.001);
  p.decal([x + 0.1004, y, 0.275], 0.117, 0.048, tag, [0, halfPi, 0]);
  p.box([x, y + 0.102, 0.258], [0.109, 0.062, 0.109], blue, "paint", 0.006);
  p.box([x, y + 0.138, 0.258], [0.116, 0.013, 0.116], dark, "paint", 0.003);
  for (const a of [-0.046, 0.046])
    for (const b of [-0.046, 0.046])
      p.hex([x + a, y + 0.148, 0.258 + b], 0.005, [0, 0, 0]);
  p.decal([x, y + 0.145, 0.258], 0.059, 0.055, hazard(), [-halfPi, 0, 0]);
  p.cylinder(
    [x - 0.066, y + 0.116, 0.248],
    0.017,
    0.024,
    steel,
    along,
    "alloy",
    6,
  );
  p.cylinder([x - 0.08, y + 0.116, 0.248], 0.013, 0.018, rubber, along);
  const housing = p.finish();
  housing.scale.setScalar(scale);
  mount.group.add(housing);
  mount.hose(
    [
      [(x - 0.089) * scale, (y + 0.116) * scale, 0.248 * scale],
      [-0.27, 0.032, 0.211],
      [-0.348, -0.072, 0.157],
      [-0.422, -0.17, 0.058],
      [-0.448, d.trayY - d.axis, d.trayZ - d.drive[2] + 0.05],
    ],
    0.011,
    rubber,
  );
  const gland: Point = [-0.448, d.trayY - d.axis, d.trayZ - d.drive[2] + 0.038];
  mount.cylinder(gland, 0.022, 0.034, steel, front, "alloy", 6);
  mount.cylinder(
    [gland[0], gland[1], gland[2] + 0.021],
    0.016,
    0.017,
    rubber,
    front,
  );
  // Restrain gearbox torque against the adjacent frame slot.
  mount.box(
    [-0.21, 0.023, -0.01],
    [0.185, 0.035, 0.025],
    steel,
    "alloy",
    0.004,
  );
  mount.box([-0.277, 0.023, -0.032], [0.052, 0.036, 0.03], steel);
  mount.hex([-0.277, 0.023, 0.005], 0.011);
  mount.box([-0.139, 0.023, 0.007], [0.04, 0.034, 0.018], steel);
  return mount.finish();
}

export function cabinet(d: Layout, m: Palette, logo: HTMLImageElement) {
  const [w, h, b] = d.cabinet,
    z = b / 2,
    face = z + 0.025;
  const p = new Parts("CP-01", d.enclosure, m, {
    base: [0, 0, 0],
    door: [-w / 2, h / 2, z],
    beacon: [w * 0.31, h, 0],
    // Fixed switch datum shares the closed door operator axis.
    QS01RearAxis: [d.panel.isolatorX, d.panel.isolator, -z],
  });
  p.group.rotation.y = d.cabinetAngle;
  p.box([0, 0.055, 0], [w - 0.024, 0.11, b - 0.024], slot, "paint", 0.006);
  const mid = (h + 0.11) / 2;
  p.box([0, mid, -z + 0.006], [w - 0.02, h - 0.13, 0.012], 0xc1c8cd, "paint");
  for (const s of [-1, 1]) {
    p.box(
      [s * (w / 2 - 0.008), mid, 0],
      [0.016, h - 0.11, b],
      0xc1c8cd,
      "paint",
      0.004,
    );
    p.box(
      [0, mid + s * ((h - 0.11) / 2 - 0.008), 0],
      [w - 0.032, 0.016, b],
      0xc1c8cd,
      "paint",
      0.003,
    );
    p.box(
      [s * (w / 2 - 0.012), mid, z + 0.003],
      [0.012, h - 0.12, 0.006],
      rubber,
      "rubber",
    );
    p.box(
      [0, mid + s * ((h - 0.11) / 2 - 0.012), z + 0.003],
      [w - 0.036, 0.012, 0.006],
      rubber,
      "rubber",
    );
  }
  const door = new Parts("CP-01-door", [0, 0, 0], m, {
    hinge: [-w / 2, h / 2, z + 0.007],
    QS01: [d.panel.isolatorX, d.panel.isolator, face],
  });
  door.box(
    [0, (h + 0.11) / 2, face - d.panel.doorThickness / 2],
    [w - 0.019, h - 0.131, d.panel.doorThickness],
    0xebecef,
    "paint",
    0.005,
  );
  for (const cy of [0.275, h / 2 + 0.06, h - 0.168]) {
    p.cylinder([-w / 2, cy, z + 0.007], 0.011, 0.093, steel);
    for (const dy of [-0.034, 0.034])
      p.cylinder([-w / 2, cy + dy, z + 0.007], 0.012, 0.026, slot);
  }
  for (const a of [-1, 1])
    p.hex([a * (w / 2 - 0.053), 0.056, z - 0.009], 0.008);
  door.box(
    [w / 2 - 0.059, 0.866, face + 0.007],
    [0.041, 0.233, 0.014],
    slot,
    "paint",
    0.006,
  );
  door.box(
    [w / 2 - 0.059, 0.865, face + 0.025],
    [0.024, 0.151, 0.03],
    rubber,
    "rubber",
    0.006,
  );
  door.cylinder(
    [w / 2 - 0.059, 0.96, face + 0.016],
    0.01,
    0.006,
    aluminium,
    front,
  );
  const cy = d.panel.hmi;
  door.box(
    [0, cy, face + 0.007],
    [0.407, 0.271, 0.016],
    0x1a2025,
    "paint",
    0.009,
  );
  door.box([0, cy, face + 0.016], [0.384, 0.247, 0.004], slot, "glass", 0.002);

  panelHardware(d, door, m, face);
  door.decal([0, 0.598, face + 0.001], 0.105, 0.095, hazard());
  const plate = texture(512, 144, (c) => {
    c.fillStyle = "#222931";
    c.fillRect(0, 0, 512, 144);
    c.drawImage(logo, 24, 15.1, 464, 114);
  });
  door.decal([-0.214, h - 0.084, face + 0.001], 0.177, 0.05, plate);
  const pivot = new Group();
  pivot.name = "CP-01-hinge";
  pivot.position.set(...d.service.doorPivot);
  const carrier = new Group();
  carrier.position.copy(pivot.position).negate();
  carrier.add(door.finish());
  pivot.add(carrier);
  p.group.add(pivot);
  // Louvered side intake with folded edges.
  p.box(
    [w / 2 + 0.005, 0.39, 0],
    [0.012, 0.247, 0.241],
    0xaeb6bf,
    "paint",
    0.004,
  );
  for (let i = -6; i <= 6; i++) {
    p.box([w / 2 + 0.012, 0.39 + i * 0.016, 0], [0.004, 0.009, 0.205], slot);
    p.box(
      [w / 2 + 0.015, 0.394 + i * 0.016, 0],
      [0.012, 0.005, 0.207],
      0xcdd2d5,
      "paint",
      0,
      [0, 0, -0.3],
    );
  }
  const bx = w * 0.31;
  p.cylinder([bx, h + 0.013, 0], 0.056, 0.026, slot);
  p.cylinder([bx, h + 0.074, 0], 0.016, 0.1, aluminium);
  p.cylinder([bx, h + 0.14, 0], 0.041, 0.048, rubber);
  for (const [i, color] of [0x127e56, 0xea951e, 0xc32d27].entries()) {
    const y = h + 0.198 + i * 0.077;
    const lens = new Parts("lens" + i, [bx, y, 0], {
      ...m,
      glass: m.glass.clone(),
    });
    lens.cylinder([0, 0, 0], 0.041, 0.069, color, undefined, "glass", 32);
    p.group.add(lens.finish());
    for (const dy of [-0.021, -0.009, 0.009, 0.021])
      p.cylinder([bx, y + dy, 0], 0.042, 0.0025, color, undefined, "glass", 32);
    p.cylinder([bx, y + 0.038, 0], 0.042, 0.008, rubber);
  }
  p.cylinder([bx, h + 0.402, 0], 0.042, 0.018, rubber);
  return p.finish();
}
