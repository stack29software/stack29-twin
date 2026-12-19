import type { ControllerInputs, ControllerOutputs } from "./io.ts";
import type { DriveFeedback } from "./mechanics.ts";

export const filters = [
  "All",
  "Conveyor",
  "Vision",
  "Pneumatics",
  "Sensors",
  "Control panel",
] as const;
type Section = Exclude<(typeof filters)[number], "All">;
type Signal = [
  section: Section,
  group: string,
  equipment: string,
  description: string,
  unit?: string,
];
const panel = (id: string, description: string): Signal => [
  "Control panel",
  "Panel inputs",
  id,
  description,
];
const eye = (id: string, description: string): Signal => [
  "Sensors",
  "Digital inputs",
  id,
  description,
];
const encoder = (description: string, unit?: string): Signal => [
  "Conveyor",
  "Encoder feedback",
  "ENC-01",
  description,
  unit,
];
const vision = (description: string, unit?: string): Signal => [
  "Vision",
  "Inspection signals",
  "CAM-01",
  description,
  unit,
];
const air = (id: string, description: string): Signal => [
  "Pneumatics",
  "Pneumatic feedback",
  id,
  description,
];
const drive = (description: string, unit?: string): Signal => [
  "Conveyor",
  "Drive feedback",
  "VFD-01",
  description,
  unit,
];
const light = (description: string): Signal => [
  "Control panel",
  "Digital outputs",
  "CP-01",
  description,
];

const signals: Record<
  keyof (ControllerInputs & ControllerOutputs & DriveFeedback),
  Signal
> = {
  PE01_Detected: eye("PE-01", "Infeed occupied"),
  PE02_Detected: eye("PE-02", "Outfeed occupied"),
  PE03_Detected: eye("PE-03", "Vision trigger occupied"),
  PE04_RejectConfirmed: eye("PE-04", "Reject chute occupied"),
  PE05_BinFull: eye("PE-05", "Reject bin full"),
  GS01_GuardClosed: eye("GS-01", "Guard closed"),
  PE01_Latch: eye("PE-01", "Infeed transition count"),
  PE02_Latch: eye("PE-02", "Outfeed transition count"),
  PE03_Latch: eye("PE-03", "Vision transition count"),
  Drive_Ready: ["Conveyor", "Digital inputs", "VFD-01", "Drive ready"],
  Drive_Running: [
    "Conveyor",
    "Digital inputs",
    "VFD-01",
    "Nonzero drive output",
  ],
  Drive_Enable: ["Conveyor", "Digital outputs", "VFD-01", "Run command"],
  Feed_Enable: [
    "Conveyor",
    "Digital outputs",
    "CV-01",
    "Automatic feed permitted",
  ],
  Feed_Once: ["Conveyor", "Digital outputs", "CV-01", "Single feed request"],
  StackLight_Green: light("Normal production"),
  StackLight_Amber: light("Transition, rejection or manual"),
  StackLight_Red: light("Operating fault"),
  Drive_ActualSpeed: [
    "Conveyor",
    "Analogue inputs",
    "VFD-01",
    "Belt speed",
    "m/s",
  ],
  Drive_SpeedReference: [
    "Conveyor",
    "Analogue outputs",
    "VFD-01",
    "Belt speed command",
    "m/s",
  ],
  enabled: drive("Enable accepted"),
  running: drive("Measured running"),
  ready: drive("Available"),
  fault: drive("Drive fault"),
  referenceHz: drive("Reference", "Hz"),
  actualHz: drive("Actual frequency", "Hz"),
  motorRPM: ["Conveyor", "Drive feedback", "M-01", "Motor speed", "rpm"],
  ENC01_Count: encoder("Position count"),
  ENC01_Delta: encoder("Counts this scan"),
  ENC01_Direction: encoder("Direction"),
  ENC01_Speed: encoder("Measured speed", "m/s"),
  ENC01_Valid: encoder("Feedback valid"),
  Inspection_Trigger: vision("Acquisition pulse"),
  Inspection_TriggerId: vision("Request ID"),
  Inspection_Busy: vision("Processing"),
  Inspection_ResultAvailable: vision("New result"),
  Inspection_CorrelationId: vision("Tracking ID"),
  Inspection_ResultId: vision("Result ID"),
  Inspection_ResultTime: vision("Result time", "s"),
  Inspection_Defect: vision("Reported defect"),
  Inspection_Status: vision("Current status"),
  Inspection_Passed: vision("Pass"),
  Inspection_Failed: vision("Fail"),
  Inspection_Error: vision("Unreadable, timeout or error"),
  CAM01_Inspect: ["Vision", "Digital outputs", "CAM-01", "Manual acquisition"],
  CY01_Retracted: air("CY-01A", "Home switch"),
  CY01_Extended: air("CY-01B", "Extended switch"),
  PS01_PressureAvailable: air("PS-01", "Air available"),
  Bin_ServiceActive: air("PE-05", "Bin service active"),
  SV01_Extend: ["Pneumatics", "Digital outputs", "SV-01", "Energise to extend"],
  SA01_Auto: panel("SA01", "Automatic selected"),
  SB01_Start: panel("SB01", "Start pressed"),
  SB02_Stop: panel("SB02", "Stop pressed"),
  SB03_Reset: panel("SB03", "Reset pressed"),
  ES01_Latched: panel("ES01", "Emergency stop latched"),
  QS01_Power: panel("QS01", "Control power available"),
};
export const schedule = Object.entries(signals) as [
  keyof typeof signals,
  Signal,
][];
