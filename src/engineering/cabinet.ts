import * as T from "three";
import { machine as d, type Point } from "../config";
import {
  Parts,
  steel,
  aluminium,
  rubber,
  slot,
  front,
  texture,
  palette,
} from "../model/parts";
import type { Runtime } from "../runtime";
import { inputBits, outputBits, ports } from "./wiring";
const service = d.service;
const back = service.backplate;
const blue = 0x265069,
  mint = 0x087d78,
  ivory = 0xe4e8e5,
  yellow = 0xf7be2c;
export function buildCabinet(r: Runtime) {
  const m = palette(),
    p = new Parts("CP-01-backplate", [0, 0, 0], m);
  const inside = new Parts("CP-01-door-loom", [0, 0, 0], m);
  const [w, h, b] = d.cabinet;
  p.box([0, 0.846, back - 0.006], [w - 0.054, h - 0.18, 0.012], aluminium);
  const {
    sideDuct,
    divider,
    ductWidth,
    ductHeights,
    railHeights,
    driveX,
    driveY,
    driveSize,
    motorX,
    supplyX,
    controlOffset,
  } = service;
  const outer = sideDuct - ductWidth / 2 - 0.004;
  const inner = divider - ductWidth / 2 - 0.004;
  function rail(left: number, right: number, y: number) {
    const x = (left + right) / 2,
      width = right - left;
    p.box([x, y, back + 0.008], [width, 0.035, 0.015], steel);
    for (const dy of [-0.018, 0.018])
      p.box([x, y + dy, back + 0.016], [width, 0.004, 0.004], aluminium);
    for (const end of [left + 0.006, right - 0.006])
      p.hex([end, y, back + 0.018], 0.004);
  }
  railHeights.forEach((y, i) => rail(-outer, i === 0 ? outer : inner, y));
  rail(divider + ductWidth / 2 + 0.006, outer, railHeights[4]);
  function duct(x: number, y: number, span: number, vertical: boolean) {
    const dims = (length: number, width: number, depth: number): Point =>
      vertical ? [width, length, depth] : [length, width, depth];
    p.box(
      [x, y, back + 0.03],
      dims(span, ductWidth - 0.004, 0.06),
      steel,
      "paint",
    );
    p.box(
      [x, y, back + 0.063],
      dims(span, ductWidth, 0.006),
      0xb7c2c8,
      "paint",
      0.001,
    );
  }
  for (const x of [-sideDuct, sideDuct]) duct(x, 0.846, 1.36, true);
  const top = ductHeights[1] - ductWidth / 2 - 0.004;
  duct(divider, (top + 0.166) / 2, top - 0.166, true);
  ductHeights.forEach((y, i) => {
    const end = i < 2 ? outer : inner;
    duct((end - outer) / 2, y, outer + end, false);
  });
  // Keep the motor column free for cooling and a continuous screened cable.
  p.box(
    [driveX, driveY, back + 0.004],
    [driveSize[0] + 0.022, driveSize[1] + 0.034, 0.008],
    steel,
  );
  for (const side of [-1, 1])
    for (const edge of [-1, 1])
      p.hex(
        [
          driveX + side * 0.071,
          driveY + edge * (driveSize[1] / 2 + 0.009),
          back + 0.01,
        ],
        0.005,
      );
  const displays: Array<() => void> = [];
  const handles: T.Object3D[] = [];
  function display(
    id: string,
    pos: Point,
    width: number,
    height: number,
    data: () => string,
    paint: (c: CanvasRenderingContext2D, value: string) => void,
  ) {
    const size = 384,
      rows = Math.round((size * height) / width);
    const resolution = id.startsWith("XT-") ? 3 : 1;
    const map = texture(size * resolution, rows * resolution, () => {});
    const mesh = new T.Mesh(
      new T.PlaneGeometry(width, height),
      new T.MeshBasicMaterial({ map }),
    );
    mesh.name = id + "-face";
    mesh.userData.pick = id;
    mesh.position.set(...pos);
    p.group.add(mesh);
    let prev: string | undefined;
    displays.push(() => {
      const value = data();
      if (prev === value) return;
      prev = value;
      const c = map.image.getContext("2d")!;
      c.save();
      c.scale(resolution, (rows * resolution) / 400);
      c.clearRect(0, 0, size, 400);
      paint(c, value);
      c.restore();
      map.needsUpdate = true;
    });
  }
  const s = r.sim,
    power = () => s.state.inputs.QS01_Power;
  const status = () =>
    ports(
      s,
      r.mqtt?.state === "Connected",
      s.execution === "local" || r.plc?.state === "Online",
    );
  const circuits = () => [
    s.services.controlTrip,
    s.services.driveTrip,
    s.services.visionTrip,
  ];
  const io = () =>
    [...inputBits, ...outputBits]
      .map(
        (key) =>
          +!!(
            s.state.inputs[key as keyof typeof s.state.inputs] ??
            s.state.outputs[key as keyof typeof s.state.outputs]
          ),
      )
      .join("");
  const getters: Record<string, () => string> = {
    "PSU-01": () => (power() ? "24.0 V" : "OFF"),
    "SR-01": () => s.relayStatus("SR-01"),
    "SR-02": () => s.relayStatus("SR-02"),
    "KA-01": () => (s.appliedOutputs.Drive_Enable ? "ON" : "OFF"),
    "KA-02": () => (s.appliedOutputs.SV01_Extend ? "ON" : "OFF"),
    "IPC-01": () =>
      !power()
        ? "OFF"
        : s.execution === "local"
          ? "LOCAL"
          : s.execution === "shadow"
            ? "SHADOW"
            : r.plc?.state === "Online"
              ? "RUN"
              : "LINK LOST",
    "RIO-01": () => (power() ? io() : "0".repeat(29)),
    "HSC-01": () =>
      !power()
        ? "OFF"
        : s.state.inputs.ENC01_Valid
          ? String(s.state.inputs.ENC01_Count)
          : "ERR",
    "SW-01": () =>
      status().map(Number).join("") + (Math.floor(s.state.time * 5) % 2),
    "EDGE-01": () =>
      !power() ? "OFF" : r.mqtt?.state === "Connected" ? "PUBLISH" : "OFFLINE",
    "VIS-01": () => (status()[3] ? (s.inspection.status ?? "READY") : "OFF"),
    "LT-01": () =>
      !power() || s.services.visionTrip
        ? "OFF"
        : s.state.inputs.Inspection_Busy
          ? "EXPOSE"
          : "READY",
    "VFD-01": () =>
      !power() || s.services.driveTrip
        ? "OFF"
        : s.state.mechanical.fault
          ? "FAULT"
          : s.state.mechanical.actualHz.toFixed(1) + " Hz",
  };
  const equipment = [
    ...service.modules,
    ["VFD-01", driveX, -1, ...driveSize] as const,
  ];
  for (const [id, x, row, width, height, depth] of equipment) {
    const drive = id === "VFD-01",
      y = drive ? driveY : railHeights[row],
      z = back + (drive ? 0.008 : 0.018) + depth,
      safety = id === "SR-01" || id === "SR-02",
      breaker = id.startsWith("QF");
    const color =
      breaker || drive
        ? ivory
        : safety
          ? yellow
          : row === 0
            ? aluminium
            : row === 1
              ? blue
              : slot;
    const device = new Parts(id, [x, y, z], m);
    device.box(
      [0, 0, -depth / 2],
      [width, height, depth],
      color,
      "paint",
      0.003,
    );
    device.box(
      [0, 0, 0.002],
      [width * 0.94, height * 0.95, 0.004],
      rubber,
      "paint",
    );
    for (const edge of [-1, 1]) {
      for (let i = 0; i < Math.floor(width / 0.014); i++) {
        device.box(
          [-width / 2 + 0.009 + i * 0.014, edge * (height / 2 + 0.001), -0.055],
          [0.005, 0.002, 0.046],
          rubber,
          "rubber",
        );
      }
      if (drive) continue;
      if (safety) {
        // Recessed terminal blocks on the two ends of each DIN relay.
        const rowY = edge * (height / 2 - 0.013);
        device.box(
          [0, rowY, 0.007],
          [width - 0.003, 0.023, 0.016],
          slot,
          "paint",
          0.001,
        );
        for (const offset of [-1.5, -0.5, 0.5, 1.5]) {
          const x = offset * 0.0125;
          device.cylinder([x, rowY, 0.016], 0.0048, 0.002, rubber, front);
          device.cylinder([x, rowY, 0.017], 0.0034, 0.002, steel, front);
          device.box([x, rowY, 0.018], [0.005, 0.001, 0.001], rubber);
        }
      }
      for (let i = 0; i < (safety ? 4 : 3); i++) {
        const a = safety ? (i - 1.5) * 0.0125 : (i - 1) * width * 0.216;
        if (safety)
          device.cylinder(
            [a, edge * (height / 2 + 0.004), -0.034],
            0.0036,
            0.01,
            ivory,
            undefined,
            "paint",
            10,
          );
        const shade =
          i === 0
            ? 0x2284bb
            : i === 1
              ? 0x243442
              : row === 1
                ? 0x1a9068
                : 0xbd513c;
        const trough = ductHeights[row + (edge < 0 ? 1 : 0)];
        // Turn behind the lip before entering the slotted side wall.
        const lip = trough - y - edge * (ductWidth / 2 + 0.006);
        device.hose(
          [
            [a, edge * height * 0.48, -0.034],
            [a, edge * (height / 2 + 0.005), -0.034],
            [a + 0.005, lip, -depth + 0.022],
            [a + 0.01, trough - y, -depth + 0.014],
          ],
          0.0027,
          shade,
          2,
        );
      }
    }
    device.group.userData.pick = id;
    p.group.add(device.finish());
    const get = breaker
      ? () => (circuits()[Number(id.at(-1)) - 1] ? "TRIP" : "ON")
      : getters[id];
    display(
      id,
      [x, y, z + 0.0044],
      width * 0.916,
      height * 0.931,
      get,
      (c, value) => {
        const text = (
          label: string,
          tx: number,
          ty: number,
          size: number,
          fill = "#e6eff3",
          limit = 348,
        ) => {
          c.fillStyle = fill;
          c.font = "bold " + size + "px Arial";
          if (safety) {
            // Compensate for the narrow aspect of the relay face.
            c.save();
            c.scale(2.45, 1);
            c.fillText(label, tx / 2.45, ty, limit / 2.45);
            c.restore();
          } else c.fillText(label, tx, ty, limit);
        };
        const dark = "#192c39",
          light = "#e4eced",
          off = /OFF|TRIP|LOST|ERR|OPEN|FAULT/.test(value);
        if (safety) {
          // The contact feedback stays dark until the controller accepts reset.
          c.fillStyle = "#f8c732";
          c.fillRect(0, 0, 384, 400);
          c.textAlign = "center";
          text(id, 192, 113, 43, dark, 310);
          c.fillStyle = dark;
          c.fillRect(20, 128, 344, 43);
          text(id === "SR-01" ? "E-STOP" : "GUARD", 192, 159, 27);
          c.textAlign = "left";
          const live = value !== "Off",
            input = live && value !== "Tripped";
          for (const [j, label] of ["PWR", "INPUT", "OUT"].entries()) {
            const cy = 197 + 36 * j;
            const on = [live, input, value === "Ready"][j];
            c.fillStyle = dark;
            c.fillRect(49, cy - 11, 51, 21);
            c.fillStyle = on
              ? "#71f3ad"
              : live && !input
                ? "#ff634d"
                : "#435361";
            c.fillRect(57, cy - 8, 35, 15);
            text(label, 127, cy + 8, 22, dark, 226);
          }
          c.fillStyle = dark;
          c.fillRect(20, 290, 344, 42);
          c.textAlign = "center";
          text(
            value === "Reset required" ? "RESET" : value.toUpperCase(),
            192,
            320,
            25,
            value === "Ready"
              ? "#71f3ad"
              : value === "Tripped"
                ? "#ff9271"
                : "#fff",
          );
          return;
        }
        c.fillStyle = breaker ? light : dark;
        c.fillRect(0, 0, 384, 400);
        c.fillStyle = breaker ? dark : "#176e79";
        c.fillRect(0, 0, 384, 72);
        text(id, 19, 53, Math.min(46, (52 * width) / height + 10), "white");
        if (id === "RIO-01") {
          for (let n = 0; n < 32; n++) {
            const bit = n < 24 ? n : n - 3;
            const x = 24 + (n % 8) * 44,
              y = 100 + Math.floor(n / 8) * 74;
            if (n >= 21 && n < 24) continue;
            c.fillStyle =
              value[bit] === "1" ? (n < 24 ? "#58efab" : "#ffc35e") : "#415667";
            c.fillRect(x, y, 28, 22);
            text(String(n < 24 ? n : n - 24), x, y + 48, 19);
          }
        } else if (id === "SW-01") {
          for (let j = 0; j < 6; j++) {
            const x = 22 + (j % 2) * 176,
              y = 91 + Math.floor(j / 2) * 104;
            c.fillStyle = "#78909e";
            c.fillRect(x, y, 144, 81);
            c.fillStyle = "#0b1824";
            c.fillRect(x + 6, y + 6, 132, 69);
            text("P" + (j + 1), x + 14, y + 52, 41);
            c.fillStyle =
              value[j] === "1"
                ? value[6] === "1"
                  ? "#77ffc7"
                  : "#26be85"
                : "#d97553";
            c.fillRect(x + 98, y + 21, 26, 23);
          }
        } else {
          c.fillStyle = breaker ? "#c6d1d6" : "#0b1922";
          c.fillRect(14, 96, 356, 103);
          text(
            value,
            30,
            165,
            drive ? 60 : Math.min(48, (58 * width) / height + 10),
            breaker ? dark : off ? "#ff9266" : "#76ecca",
            325,
          );
          if (!breaker && !drive) {
            for (let j = 0; j < 6; j++) {
              c.fillStyle = "#0a1923";
              c.fillRect(24, 260 + 17 * j, 336, 7);
            }
            c.fillStyle = off ? "#f08455" : "#71f3ad";
            c.fillRect(26, 218, 24, 21);
            text(id === "HSC-01" ? "COUNT" : "STATUS", 69, 238, 23);
          }
        }
      },
    );
    if (breaker) {
      const toggle = new T.Mesh(
        new T.BoxGeometry(width * 0.68, 0.028, 0.024),
        new T.MeshStandardMaterial({ color: slot }),
      );
      toggle.position.set(x, y - 0.022, z + 0.013);
      toggle.userData.pick = id;
      handles.push(toggle);
      p.group.add(toggle);
    }
    if (drive) {
      for (const [k, key] of ["−", "+", "RUN", "STOP"].entries()) {
        const tx = x + (k % 2 ? 1 : -1) * 0.036,
          ty = y - (k < 2 ? 0.029 : 0.081);
        const keycap = new Parts("VFD " + key, [tx, ty, z + 0.011], m);
        keycap.box(
          [0, 0, 0],
          [0.063, 0.04, 0.014],
          k < 2 ? steel : k === 2 ? mint : 0xb54238,
          "paint",
          0.005,
        );
        keycap.group.userData.pick = key;
        p.group.add(keycap.finish());
        display(
          key,
          [tx, ty, z + 0.0185],
          0.054,
          0.03,
          () => key,
          (c, val) => {
            c.fillStyle = "white";
            c.textAlign = "center";
            c.font = "bold 143px Arial";
            c.fillText(val, 192, 254, 365);
          },
        );
      }
    }
  }
  const qs = d.panel.isolatorX,
    axis = d.panel.isolator;
  // Six shielded patch leads leave the switch through the lower duct.
  for (let k = 0; k < 6; k++) {
    const x = controlOffset + 0.215 + k * 0.007;
    p.hose(
      [
        [x, 1.001, -0.048],
        [x, 0.988, -0.04],
        [x + 0.008, 0.985, back + 0.043],
        [x + 0.015, 0.956, back + 0.032],
      ],
      0.0027,
      0x1d9574,
      2,
    );
    const [a, y, z] = [
      [controlOffset - 0.234, 0.996, -0.035],
      [controlOffset - 0.062, 0.997, -0.05],
      [driveX - 0.062, driveY + driveSize[1] / 2, 0.018],
      [controlOffset + 0.062, 0.906, -0.035],
      [-sideDuct + 0.04, 0.841, -0.09],
      [controlOffset - 0.238, 0.905, -0.035],
    ][k];
    const trough = ductHeights[2];
    const approach = trough + Math.sign(y - trough) * (ductWidth / 2 + 0.006);
    const lead: Point[] =
      k === 2
        ? [
            [a, y, z],
            [a, y + 0.024, z],
            [divider + 0.04, trough, back + 0.039],
            [divider, trough, back + 0.031],
          ]
        : k === 4
          ? [
              [-sideDuct, 0.84, back + 0.03],
              [-sideDuct + 0.039, 0.91, back + 0.038],
              [-sideDuct + 0.04, 0.953, back + 0.03],
            ]
          : [
              [a, y, z],
              [a - 0.004, (y + approach) / 2, z + 0.002],
              [a - 0.009, approach, back + 0.041],
              [a - 0.016, trough, back + 0.031],
            ];
    p.hose(lead, 0.003, 0x1d9574, 2);
  }
  // QS01 is DIN mounted, with its spindle engaging the rear door coupling.
  const [sw, sh, sd] = service.isolatorSize;
  const face = back + 0.018 + sd;
  const isolator = new Parts("QS01-switch", [qs, axis, face], m);
  isolator.box([0, 0, -sd / 2], [sw, sh, sd], slot, "paint", 0.004);
  isolator.box([0, 0, 0.002], [sw - 0.005, sh - 0.005, 0.004], rubber);
  isolator.cylinder([0, 0, 0.006], 0.021, 0.01, steel, front);
  for (const sign of [-1, 1]) {
    for (const n of [-1, 0, 1]) {
      const x = n * 0.022;
      isolator.hex([x, sign * 0.031, 0.005], 0.004);
      isolator.hose(
        [
          [x, (sign * sh) / 2, -0.032],
          [x, sign * 0.064, -0.035],
          [x + 0.008, sign * 0.092, -0.07],
          [x + 0.008, ductHeights[sign > 0 ? 0 : 1] - axis, -0.105],
        ],
        0.004,
        rubber,
      );
    }
  }
  isolator.group.userData.pick = "QS01";
  p.group.add(isolator.finish());
  const coupling = b / 2 - 0.011;
  const shaft = new Parts("QS01-shaft", [qs, axis, (face + coupling) / 2], m);
  shaft.cylinder([0, 0, 0], 0.009, coupling - face, steel, front, "alloy", 4);
  shaft.box(
    [0, 0.005, (coupling - face) / 2 - 0.003],
    [0.004, 0.012, 0.003],
    yellow,
    "paint",
  );
  const spindle = shaft.finish();
  p.group.add(spindle);
  inside.cylinder([qs, axis, b / 2 - 0.011], 0.026, 0.038, rubber, front);
  inside.box(
    [0, d.panel.hmi, b / 2 - 0.024],
    [0.366, 0.213, 0.049],
    slot,
    "paint",
    0.008,
  );
  for (const [a, y] of [
    ...[-1, 0, 1].map((i) => [i * d.panel.pitch, d.panel.lamps]),
    ...[-1.5, -0.5, 0.5, 1.5].map((i) => [i * d.panel.pitch, d.panel.buttons]),
    [0, d.panel.stop],
  ]) {
    inside.cylinder([a, y, b / 2 - 0.025], 0.019, 0.054, slot, front);
    inside.hose(
      [
        [a, y, b / 2 - 0.05],
        [a, y - 0.033, 0.115],
        [-0.16, y - 0.064, 0.125],
        [-0.29, 0.735, 0.143],
      ],
      0.004,
      0x226ca8,
    );
  }
  inside.hose(
    [
      [0, d.panel.hmi, b / 2 - 0.046],
      [-0.254, 1.15, 0.109],
      [-0.294, 1.02, 0.134],
      [-0.29, 0.735, 0.143],
    ],
    0.008,
    rubber,
  );
  inside.hose(
    [
      [-0.29, 0.735, 0.143],
      [-0.299, 0.69, 0.137],
      [-w / 2 + 0.03, 0.684, 0.16],
      [-w / 2, 0.7, service.doorPivot[2]],
    ],
    0.009,
    rubber,
  );
  p.hose(
    [
      [-w / 2, 0.7, service.doorPivot[2]],
      [-w / 2 + 0.025, 0.69, 0.174],
      [-sideDuct + 0.054, 0.625, 0.085],
      [-sideDuct + 0.05, 0.617, back + 0.04],
      [-sideDuct, 0.617, back + 0.035],
    ],
    0.009,
    rubber,
  );
  function marker(
    id: string,
    text: string,
    x: number,
    y: number,
    z: number,
    width: number,
    color: number,
  ) {
    display(
      id,
      [x, y, z],
      width,
      0.027,
      () => text,
      (ctx, label) => {
        ctx.fillStyle = "#" + color.toString(16).padStart(6, "0");
        ctx.fillRect(0, 0, 384, 400);
        ctx.fillStyle = color === yellow ? "#182431" : "#fff";
        ctx.textAlign = "center";
        ctx.font = "bold 210px Arial";
        ctx.fillText(label, 192, 274, 355);
      },
    );
  }
  // Flexible protective bond independent of the hinge and the control loom.
  const pivot: Point = [-w / 2, 0.56, service.doorPivot[2]];
  function bond(part: Parts, points: Point[]) {
    part.hose(points, 0.0055, 0x147c50, 3);
    part.hose(
      points.map(([x, y, z]) => [x, y, z + 0.004]),
      0.002,
      yellow,
      3,
    );
  }
  inside.hex([-0.34, 0.545, 0.197], 0.009);
  bond(inside, [
    [-0.34, 0.545, 0.19],
    [-0.385, 0.5, 0.155],
    [-0.47, 0.506, 0.178],
    pivot,
  ]);
  const pe = railHeights[3];
  bond(p, [
    pivot,
    [-0.456, 0.57, 0.159],
    [-0.386, 0.53, 0.052],
    [-0.363, pe, back + 0.058],
  ]);
  p.box([controlOffset, pe, back + 0.033], [0.49, 0.034, 0.03], 0xb88137);
  for (let i = 0; i < 16; i++) {
    const x = -0.363 + i * 0.031;
    p.hex([x, pe, back + 0.052], 0.006);
    if (i > 0 && i % 2 === 1)
      bond(p, [
        [x, pe, back + 0.052],
        [x, pe - 0.033, back + 0.072],
        [x + 0.012, 0.408, back + 0.043],
        [x + 0.015, ductHeights[4], back + 0.025],
      ]);
  }
  marker(
    "PE",
    "PE  /  BONDING",
    controlOffset,
    pe + 0.048,
    back + 0.05,
    0.167,
    0x176649,
  );
  const base = railHeights[4];
  function gland(x: number, color: number, radius: number) {
    p.cylinder([x, 0.135, 0], radius, 0.038, steel, undefined, "alloy", 6);
    p.cylinder([x, 0.154, 0], radius * 0.72, 0.009, color);
  }
  for (const { id, label, x, count } of service.terminalBanks) {
    const pitch = service.terminalPitch,
      span = pitch * count;
    const shade = id === "XT-01" ? blue : id === "XT-02" ? 0x994c27 : 0x236361;
    for (const side of [-1, 1])
      p.box(
        [x + side * (span / 2 + 0.006), base, back + 0.04],
        [0.011, 0.075, 0.043],
        slot,
      );
    for (let n = 0; n < count; n++) {
      const a = x + (n - (count - 1) / 2) * pitch;
      p.box(
        [a, base, back + 0.045],
        [pitch - 0.0007, 0.089, 0.054],
        n === count - 1 ? blue : aluminium,
        "paint",
      );
      for (const f of [-1, 1])
        p.hex([a, base + 0.024 * f, back + 0.074], 0.003);
      p.box(
        [a, base + 0.036, back + 0.073],
        [0.007, 0.012, 0.004],
        shade,
        "paint",
      );
      // Individual ferruled tails disappear into the slotted duct.
      p.hose(
        [
          [a, base + 0.042, back + 0.044],
          [a, base + 0.059, back + 0.056],
          [a + 0.005, ductHeights[4], back + 0.031],
        ],
        0.0019,
        n % 2 ? blue : slot,
        2,
      );
    }
    display(
      id,
      [x, base, back + 0.075],
      span,
      0.015,
      () => id,
      (ctx) => {
        ctx.fillStyle = "#f4f6eb";
        ctx.fillRect(0, 0, 384, 400);
        ctx.fillStyle = "#123345";
        ctx.font = "bold 274px Arial";
        ctx.textAlign = "center";
        for (let i = 0; i < count; i++)
          ctx.fillText(
            String(i + 1),
            (384 * (i + 0.5)) / count,
            298,
            345 / count,
          );
      },
    );
    marker(
      id + "-label",
      id + "  " + label,
      x,
      base + 0.068,
      back + 0.078,
      span + 0.012,
      shade,
    );
    if (id === "XT-03") continue; // Door loom enters via the hinge.
    for (const k of [-1, 0, 1]) {
      const a = x + k * 0.045;
      gland(a, rubber, 0.016);
      p.hose(
        [
          [a, 0.155, 0],
          [a, 0.178, -0.022],
          [a, 0.18, back + 0.076],
          [a, base - 0.044, back + 0.049],
        ],
        0.007,
        rubber,
      );
    }
  }
  // A single screened feedback lead enters the control duct for the counter.
  const enc = service.encoderX;
  gland(enc, rubber, 0.014);
  p.hose(
    [
      [enc, 0.155, 0],
      [enc, 0.21, back + 0.091],
      [enc, 0.25, back + 0.051],
      [enc, 0.31, back + 0.051],
      [enc, ductHeights[4], back + 0.032],
    ],
    0.006,
    0x168469,
  );
  p.box([enc, base, back + 0.034], [0.018, 0.018, 0.034], steel);
  p.box([enc, base, back + 0.056], [0.019, 0.015, 0.01], aluminium);
  // Dedicated line terminals. The screened motor cable bypasses the strip.
  const motorTop = driveY - driveSize[1] / 2;
  gland(motorX, rubber, 0.022);
  gland(supplyX, rubber, 0.022);
  p.hose(
    [
      [motorX, 0.155, 0],
      [motorX, 0.245, -0.028],
      [motorX, 0.406, back + 0.033],
      [motorX, motorTop - 0.082, back + 0.056],
      [motorX, motorTop, back + 0.14],
    ],
    0.011,
    rubber,
  );
  for (const y of [0.396, 0.43]) {
    p.box([motorX, y, back + 0.011], [0.055, 0.017, 0.022], steel);
    p.box([motorX, y, back + 0.034], [0.032, 0.016, 0.031], aluminium);
    for (const side of [-1, 1])
      p.hex([motorX + side * 0.022, y, back + 0.024], 0.004);
  }
  marker("M-01", "M-01", motorX, 0.482, back + 0.06, 0.074, slot);
  p.hose(
    [
      [supplyX, 0.155, 0],
      [supplyX, 0.175, -0.02],
      [supplyX, 0.178, -0.074],
      [supplyX, base - 0.046, back + 0.06],
    ],
    0.012,
    rubber,
  );
  for (const k of [-1, 0, 1]) {
    const x = supplyX + k * 0.024;
    p.box([x, base, back + 0.052], [0.023, 0.094, 0.068], slot);
    p.box([x, base, back + 0.088], [0.021, 0.026, 0.004], yellow);
    for (const side of [-1, 1])
      p.hex([x, base + side * 0.028, back + 0.088], 0.005);
    p.hose(
      [
        [x, base + 0.046, back + 0.05],
        [x, base + 0.092 + k * 0.01, back + 0.05],
        [sideDuct, base + 0.14 + k * 0.01, back + 0.025],
      ],
      0.004,
      rubber,
    );
    const a = driveX + 0.022 * k;
    p.hose(
      [
        [a, driveY + driveSize[1] / 2, back + 0.14],
        [a, driveY + 0.17, back + 0.13],
        [a + 0.036, driveY + 0.204 + k * 0.014, back + 0.085],
        [sideDuct - 0.044, driveY + 0.21 + k * 0.014, back + 0.036],
        [sideDuct, driveY + 0.21 + k * 0.014, back + 0.026],
      ],
      0.004,
      rubber,
    );
  }
  // Incoming protective conductor terminates on the bonded plate.
  const stud = supplyX - 0.057;
  p.box([stud, base, back + 0.04], [0.017, 0.075, 0.046], 0x147c50);
  p.box([stud, base, back + 0.064], [0.006, 0.072, 0.002], yellow);
  p.hex([stud, base, back + 0.068], 0.006);
  bond(p, [
    [supplyX, 0.178, -0.074],
    [stud, 0.18, -0.081],
    [stud, base - 0.035, back + 0.05],
  ]);
  bond(p, [
    [stud, base + 0.035, back + 0.05],
    [stud, base + 0.09, back + 0.032],
    [stud, base + 0.113, back + 0.006],
  ]);
  p.hex([stud, base + 0.113, back + 0.006], 0.007);
  marker(
    "XP-01",
    "XP-01  LINE",
    supplyX,
    base + 0.068,
    back + 0.1,
    0.103,
    yellow,
  );
  marker("QS01-label", "QS01", qs, axis + 0.075, face + 0.006, 0.09, yellow);
  marker("power-zone", "POWER", driveX, 1.111, back + 0.012, 0.14, slot);
  const group = p.finish(),
    door = inside.finish();
  return {
    group,
    door,
    update() {
      spindle.rotation.z = power() ? 0 : Math.PI / 2;
      displays.forEach((draw) => draw());
      handles.forEach((obj, i) => {
        obj.rotation.x = circuits()[i] ? 0.55 : -0.55;
        obj.position.y =
          service.railHeights[0] - (circuits()[i] ? 0.043 : 0.021);
      });
    },
  };
}
