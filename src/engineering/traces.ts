import * as T from "three";
import type { Runtime } from "../runtime";
import { machine as d, type Point } from "../config";
import { fieldPoint, ports, read, type Wire, type Mode } from "./wiring";
import { texture } from "../model/parts";
const point = (v: Point) => new T.Vector3(...v);
const cabinet = (x: number, y: number, z: number) =>
  new T.Vector3(x, y, z)
    .applyAxisAngle(new T.Vector3(0, 1, 0), d.cabinetAngle)
    .add(point(d.enclosure));
const card = (text: string, size: number) => {
  const map = texture(384, 82, (c) => {
    c.fillStyle = "#102c3d";
    c.beginPath();
    c.roundRect(1, 1, 382, 80, 14);
    c.fill();
    c.fillStyle = "#f6fbff";
    c.font = "bold 38px Arial";
    c.textAlign = "center";
    c.fillText(text, 192, 55, 335);
  });
  const mesh = new T.Sprite(
    new T.SpriteMaterial({ map, depthTest: false, depthWrite: false }),
  );
  mesh.scale.set(size, (size * 82) / 384, 1);
  mesh.renderOrder = 30;
  return mesh;
};
export function traces(r: Runtime, mode: Mode, wire: Wire) {
  const group = new T.Group();
  group.name = "Engineering overlays";
  const animations: Array<() => void> = [];
  function trace(
    label: string,
    points: T.Vector3[],
    state: () => boolean,
    size = 0.36,
    off = 0x64788e,
    flow = false,
  ) {
    const line = new T.CurvePath<T.Vector3>();
    points.slice(1).forEach((p, i) => line.add(new T.LineCurve3(points[i], p)));
    const ink = new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      depthWrite: false,
    });
    const pipe = new T.Mesh(
      new T.TubeGeometry(line, points.length * 18, size * 0.015, 6, false),
      ink,
    );
    pipe.renderOrder = 20;
    const dot = new T.Mesh(new T.SphereGeometry(size * 0.046, 12, 8), ink);
    dot.renderOrder = 23;
    const tag = card(label, size);
    tag.position.copy(points[0]);
    tag.position.y += size * 0.24;
    tag.userData.pick = label;
    group.add(pipe, dot, tag);
    animations.push(() => {
      const active = state();
      ink.color.setHex(active ? 0x05c997 : off);
      if (flow && active)
        line.getPoint(
          mode === "PLC I/O" && wire.output
            ? 1 - ((r.sim.state.time * 1.3) % 1)
            : (r.sim.state.time * 1.3) % 1,
          dot.position,
        );
      else dot.position.copy(points[0]);
    });
  }
  const s = r.sim;
  const c = d.service;
  const [x, y, z] = c.junction;
  const junction = point(c.junction);
  const { start: plinth, end: entry, floorTurnZ } = c.fieldConduit;
  const rack = (id: string) => {
    const [, a, row, , , depth] = c.modules.find(([name]) => name === id)!;
    return cabinet(a, c.railHeights[row], c.backplate + 0.025 + depth);
  };
  const drive = cabinet(
    c.driveX,
    c.driveY,
    c.backplate + c.driveSize[2] + 0.012,
  );
  const hinge = cabinet(-d.cabinet[0] / 2, 0.7, c.doorPivot[2]);
  const doorPoint = (x: number, y: number) =>
    new T.Vector3(x + d.cabinet[0] / 2, y - 0.7, 0)
      .applyAxisAngle(
        new T.Vector3(0, 1, 0),
        d.cabinetAngle + (r.doorOpen ? c.doorAngle : 0),
      )
      .add(hinge);
  const hmi = doorPoint(0, d.panel.hmi);
  const field = (id: string) => point(fieldPoint(id));
  const exit = [
    junction,
    new T.Vector3(x - 0.18, y, z),
    new T.Vector3(x - 0.18, 0.05, z),
    new T.Vector3(x - 0.18, 0.05, floorTurnZ),
    new T.Vector3(entry[0], entry[1], floorTurnZ),
    point(entry),
    point(plinth),
  ];
  if (mode === "PLC I/O") {
    const active = () => !!read(s, wire.key);
    const door = wire.section === "Control panel";
    const vfd = wire.device === "VFD-01";
    const panel = wire.device === "CP-01";
    const qs = wire.device === "QS01";
    const contact = ["SA01", "SB01", "SB02", "SB03"].indexOf(wire.device);
    const origin = vfd
      ? drive
      : qs
        ? cabinet(
            d.panel.isolatorX,
            d.panel.isolator,
            c.backplate + c.isolatorSize[2] + 0.018,
          )
        : panel
          ? cabinet(d.cabinet[0] * 0.31, d.cabinet[1] + 0.2, 0)
          : door
            ? contact < 0
              ? doorPoint(0, d.panel.stop)
              : doorPoint((contact - 1.5) * d.panel.pitch, d.panel.buttons)
            : field(wire.device);
    const start = vfd
      ? [origin, rack("SW-01")]
      : qs || panel
        ? [origin, cabinet(-c.sideDuct, c.ductHeights[1], -0.12)]
        : door
          ? [origin, hinge, cabinet(-c.sideDuct, 0.676, -0.12)]
          : [origin, new T.Vector3(origin.x, y, d.trayZ), ...exit];
    const dest =
      wire.device === "ENC-01"
        ? "HSC-01"
        : wire.device === "CAM-01"
          ? "VIS-01"
          : "RIO-01";
    const a = wire.device === "ENC-01" ? c.encoderX : wire.x;
    const trough = c.ductHeights[wire.relay ? 1 : dest === "VIS-01" ? 3 : 2];
    const target = c.modules.find(([id]) => id === dest)![1];
    const landing =
      a === undefined
        ? []
        : [
            ...(door
              ? [cabinet(-c.sideDuct, c.ductHeights[4], -0.09)]
              : [cabinet(a, 0.155, 0)]),
            cabinet(a, c.railHeights[4], c.backplate + 0.075),
            cabinet(a, c.ductHeights[4], -0.09),
            cabinet(-c.sideDuct, c.ductHeights[4], -0.09),
            cabinet(-c.sideDuct, trough, -0.09),
            ...(wire.relay
              ? [
                  cabinet(
                    c.modules.find(([name]) => name === wire.relay)![1],
                    trough,
                    -0.09,
                  ),
                  rack(wire.relay),
                ]
              : []),
            cabinet(target, trough, -0.09),
          ];
    if (wire.address)
      trace(
        wire.device + (wire.wire ? " · W" + wire.wire : " · Data"),
        [
          ...start,
          ...landing,
          ...(vfd
            ? []
            : wire.device === "CAM-01" && !wire.terminal
              ? [rack("SW-01"), rack(dest)]
              : [rack(dest)]),
          rack("IPC-01"),
          ...(wire.output ? [] : [hmi]),
        ],
        active,
        0.35,
        0xe49636,
        true,
      );
    else
      trace(
        wire.device,
        [origin, origin.clone().add(new T.Vector3(0, 0.12, 0))],
        active,
      );
  } else if (mode === "Network") {
    const from = rack("SW-01");
    const status = () =>
      ports(
        s,
        r.mqtt?.state === "Connected",
        s.execution === "local" || r.plc?.state === "Online",
      );
    const targets: [string, T.Vector3][] = [
      ["IPC-01", rack("IPC-01")],
      ["RIO-01", rack("RIO-01")],
      ["VFD-01", drive],
      ["CAM-01", field("CAM-01")],
      ["HMI-01", hmi],
      ["EDGE-01", rack("EDGE-01")],
    ];
    targets.forEach(([name, pos], k) =>
      trace(
        name,
        [
          pos,
          ...(k === 3
            ? exit
            : [pos.clone().add(new T.Vector3(0, 0.116, 0.04))]),
          from,
        ],
        () => status()[k],
        k === 3 ? 0.32 : 0.123,
        0xca6452,
        true,
      ),
    );
  } else if (mode === "Pneumatic") {
    const valve = field("SV-01");
    trace(
      "PS-01",
      [field("PS-01"), valve],
      () => s.station.pressure,
      0.151,
      0xe35732,
    );
    trace(
      "SV-01",
      [valve, field("CY-01A")],
      () => s.state.outputs.SV01_Extend,
      0.158,
    );
    trace(
      "GS-01",
      [field("GS-01"), field("GS-01").add(new T.Vector3(0, 0.035, 0))],
      () => s.station.guardClosed,
      0.165,
      0xe35732,
    );
  } else if (mode === "Vision") {
    trace(
      "CAM-01",
      [field("CAM-01"), field("CAM-01").add(new T.Vector3(0, 0.05, 0))],
      () => s.state.inputs.Inspection_Busy,
      0.159,
    );
  }
  return {
    group,
    update() {
      group.visible =
        r.view !== "Inspection camera" &&
        r.view !== "Air supply" &&
        r.view !== "Drive keypad" &&
        r.view !== "Safety relays" &&
        r.view !== "Vision hardware";
      for (const f of animations) f();
    },
  };
}
