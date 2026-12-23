import { schedule } from "../sim/schedule.ts";
import type { Simulation } from "../sim/engine.ts";
import { machine as d, type Point } from "../config.ts";

export const modes = [
  "Mechanical",
  "Electrical",
  "Pneumatic",
  "PLC I/O",
  "Network",
  "Vision",
  "Product tracking",
  "Fault finding",
  "Safety relays",
  "PLC Studio",
] as const;
export type Mode = (typeof modes)[number];
type Key = (typeof schedule)[number][0];
// Bit positions correspond to src/plc/protocol.ts, high word first.
export const inputBits: Key[] = [
  "QS01_Power",
  "ES01_Latched",
  "SA01_Auto",
  "SB01_Start",
  "SB02_Stop",
  "SB03_Reset",
  "GS01_GuardClosed",
  "PS01_PressureAvailable",
  "PE05_BinFull",
  "Bin_ServiceActive",
  "Drive_Ready",
  "Drive_Running",
  "ENC01_Valid",
  "PE04_RejectConfirmed",
  "CY01_Retracted",
  "CY01_Extended",
  "PE01_Detected",
  "PE02_Detected",
  "PE03_Detected",
  "Inspection_Busy",
  "Inspection_ResultAvailable",
];
export const outputBits: Key[] = [
  "Drive_Enable",
  "Feed_Enable",
  "Feed_Once",
  "CAM01_Inspect",
  "SV01_Extend",
  "StackLight_Green",
  "StackLight_Amber",
  "StackLight_Red",
];
const words: Partial<Record<Key, string>> = {
  ENC01_Count: "IW10–11",
  ENC01_Delta: "IW12",
  PE01_Latch: "IW13",
  PE02_Latch: "IW14",
  PE03_Latch: "IW15",
  ENC01_Speed: "IW16–17",
  Drive_ActualSpeed: "IW18–19",
  Inspection_ResultId: "IW20",
  Inspection_CorrelationId: "IW21",
  Inspection_Passed: "IW22 = 1",
  Inspection_Failed: "IW22 = 2",
  Inspection_Error: "IW22 = 3",
  Drive_SpeedReference: "QW6–7",
  Inspection_TriggerId: "QW15",
  Inspection_Trigger: "QW15 ≠ 0",
};
// Only field conductors get a terminal. Register words and logical events
// share physical links, including drive data over the switch.
const landings: Partial<Record<Key, [number, number]>> = {
  PE01_Detected: [0, 1],
  PE02_Detected: [0, 2],
  PE03_Detected: [0, 3],
  PE04_RejectConfirmed: [0, 4],
  PE05_BinFull: [0, 5],
  GS01_GuardClosed: [0, 6],
  PS01_PressureAvailable: [0, 7],
  CY01_Retracted: [0, 8],
  CY01_Extended: [0, 9],
  SV01_Extend: [1, 1],
  Feed_Enable: [1, 2],
  StackLight_Green: [1, 3],
  StackLight_Amber: [1, 4],
  StackLight_Red: [1, 5],
  CAM01_Inspect: [1, 6],
  SA01_Auto: [2, 1],
  SB01_Start: [2, 2],
  SB02_Stop: [2, 3],
  SB03_Reset: [2, 4],
  ES01_Latched: [2, 5],
  QS01_Power: [2, 6],
};
export const wires = schedule.map(
  ([key, [section, group, device, label, unit]], index) => {
    const i = inputBits.indexOf(key),
      o = outputBits.indexOf(key);
    const address =
      i >= 0
        ? "IW" + (8 + (i >> 4)) + "." + (i % 16)
        : o >= 0
          ? "QW8." + o
          : words[key];
    const landing = landings[key];
    const bank = landing && d.service.terminalBanks[landing[0]];
    const terminal = landing?.[1];
    const x =
      bank && terminal
        ? bank.x + (terminal - (bank.count + 1) / 2) * d.service.terminalPitch
        : undefined;
    return {
      key,
      device,
      label,
      section,
      group,
      unit,
      terminal,
      bank: bank?.id,
      x,
      relay:
        key === "ES01_Latched"
          ? ("SR-01" as const)
          : key === "GS01_GuardClosed"
            ? ("SR-02" as const)
            : undefined,
      wire: landing ? 101 + index : undefined,
      address,
      output: address?.startsWith("Q") ?? false,
    };
  },
);
export type Wire = (typeof wires)[number];
export function read(s: Simulation, key: Key) {
  const { inputs, outputs, mechanical } = s.state;
  if (key in inputs) return inputs[key as keyof typeof inputs];
  if (key in outputs) return outputs[key as keyof typeof outputs];
  return mechanical[key as keyof typeof mechanical];
}
export function fieldPoint(device: string): Point {
  const eye = d.paths.find((_, i) => device === "PE-0" + (i + 1));
  if (eye)
    return [
      eye.x + (eye.axis === "x" ? eye.half : 0),
      eye.y,
      eye.z + (eye.axis === "z" ? eye.half : 0),
    ];
  if (device === "CAM-01")
    return [d.vision.x, d.surface + d.cameraHeight + 0.08, 0];
  if (device === "ENC-01") return [d.tailX, d.axis, d.side + 0.13];
  if (device === "CV-01") return [d.tailX, d.surface + 0.1, 0];
  if (device === "M-01" || device === "VFD-01") return [...d.drive];
  if (device === "GS-01")
    return [d.reject + d.cy.post, d.surface + 0.29, -d.side];
  if (device === "PS-01" || device === "SV-01")
    return [
      d.reject + (device === "PS-01" ? 0.421 : 0.29),
      d.surface + 0.12,
      d.cy.supplyZ + 0.07,
    ];
  return [d.reject, d.surface + 0.09, d.cy.rear + 0.22];
}
export function route(w: Wire, external: boolean) {
  if (!w.address) return [w.device, "Derived feedback", "HMI-01"];
  const port =
    w.device === "ENC-01"
      ? "HSC-01"
      : w.device === "CAM-01"
        ? "VIS-01"
        : w.device === "VFD-01"
          ? "VFD-01"
          : "RIO-01";
  const path = [
    w.device,
    ...(w.terminal
      ? [
          ...(w.device === "CP-01"
            ? []
            : w.section === "Control panel"
              ? w.device === "QS01"
                ? ["Auxiliary contact"]
                : ["Door loom"]
              : w.device === "CAM-01"
                ? ["JB-01"]
                : ["JB-02"]),
          w.bank + " / " + w.terminal,
          ...(w.relay ? [w.relay] : []),
          port,
        ]
      : w.device === "ENC-01"
        ? ["Screened encoder cable", port]
        : w.device === "VFD-01"
          ? ["SW-01"]
          : w.device === "CAM-01"
            ? ["SW-01", "VIS-01"]
            : [port]),
    external ? "Modbus TCP" : "Process image",
    external ? "OpenPLC" : "PLC-01",
  ];
  return w.output ? path.reverse() : [...path, "HMI-01"];
}
export function ports(s: Simulation, mqtt: boolean, plc: boolean) {
  const power = s.state.inputs.QS01_Power;
  return [
    power && plc,
    power,
    power && !s.services.driveTrip,
    power && !s.services.visionTrip && s.services.cameraConnected,
    power,
    power && mqtt,
  ];
}
