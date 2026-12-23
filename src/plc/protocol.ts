import type {
  ControllerOutputs,
  OperatorRequests,
  OperatingState,
} from "../sim/io.ts";
import type { Simulation } from "../sim/engine.ts";
import { countDelta } from "../sim/encoder.ts";

const commands: OperatorRequests["command"][] = [
  null,
  "start",
  "stop",
  "reset",
  "acknowledgeFault",
  "resetFault",
  "jog",
  "feed",
  "inspect",
  "extend",
  "retract",
  "drain",
];
const modes: OperatingState[] = [
  "Stopped",
  "Starting",
  "Running",
  "Changing speed",
  "Stopping",
  "Faulted",
];
const phases = [
  "RejectScheduled",
  "DeceleratingForReject",
  "AwaitingStandstill",
  "ReadyToReject",
  "Extending",
  "AwaitingRejectConfirmation",
  "Retracting",
  "AwaitingHome",
  "ResumingProduction",
] as const;
const faults = [
  null,
  "Control supply isolated",
  "Emergency stop latched",
  "Guard open",
  "Pressure unavailable",
  "Reject bin full",
  "Encoder unavailable",
  "Cylinder home unconfirmed",
  "Unexpected reject confirmation",
  "Cylinder extension timeout",
  "Cylinder retraction timeout",
  "Tracking discrepancy",
  "Missing or unreliable inspection result",
  "Late inspection result",
  "Rejection position outside tolerance",
  "Standstill timeout",
  "Missing reject confirmation",
];
const bits = (...flags: boolean[]) =>
  flags.reduce((n, b, k) => n + (Number(b) << k), 0);
const word = (v: DataView, n: number) => v.getUint16(n * 2);
export function encode(
  s: Simulation,
  epoch: number,
  step: number,
  empty: boolean,
) {
  const i = s.state.inputs;
  const data = new DataView(new ArrayBuffer(64));
  const set = (n: number, x: number) => data.setUint16(n * 2, x);
  const pair = (n: number, x: number) => data.setUint32(n * 2, x);
  set(0, 0x2901);
  pair(1, epoch);
  pair(3, step);
  set(5, commands.indexOf(s.requests.command));
  pair(6, Math.round(s.requests.speed * 1e6));
  set(
    8,
    bits(
      i.QS01_Power,
      i.ES01_Latched,
      i.SA01_Auto,
      i.SB01_Start,
      i.SB02_Stop,
      i.SB03_Reset,
      i.GS01_GuardClosed,
      i.PS01_PressureAvailable,
      i.PE05_BinFull,
      i.Bin_ServiceActive,
      i.Drive_Ready,
      i.Drive_Running,
      i.ENC01_Valid,
      i.PE04_RejectConfirmed,
      i.CY01_Retracted,
      i.CY01_Extended,
    ),
  );
  set(
    9,
    bits(
      i.PE01_Detected,
      i.PE02_Detected,
      i.PE03_Detected,
      i.Inspection_Busy,
      i.Inspection_ResultAvailable,
    ),
  );
  pair(10, i.ENC01_Count);
  set(12, i.ENC01_Delta);
  // Positions relative to the current count keep the frame compact across rollover.
  const lag = (latch: number | null) =>
    latch === null ? 65535 : countDelta(i.ENC01_Count, latch);
  set(13, lag(i.PE01_Latch));
  set(14, lag(i.PE02_Latch));
  set(15, lag(i.PE03_Latch));
  pair(16, Math.round(i.ENC01_Speed * 1e6));
  pair(18, Math.round(i.Drive_ActualSpeed * 1e6));
  set(20, i.Inspection_ResultId);
  set(21, i.Inspection_CorrelationId);
  set(
    22,
    i.Inspection_Passed
      ? 1
      : i.Inspection_Failed
        ? 2
        : i.Inspection_Error
          ? 3
          : 0,
  );
  set(23, Math.round(s.config.decelerationSeconds * 1000));
  set(24, Number(empty));
  set(25, s.config.skus.findIndex((p) => p.variant === s.config.sku) + 1);
  set(31, step);
  return data;
}
export function decode(frame: DataView, sent: DataView) {
  if (frame.byteLength !== 64) throw Error("Incomplete PLC image");
  const q = (n: number) => word(frame, n);
  for (const n of [0, 1, 2, 3, 4, 5, 31])
    if (q(n) !== word(sent, n)) throw Error("Stale PLC image");
  for (const [out, input] of [
    [21, 25],
    [22, 10],
    [23, 11],
    [24, 12],
    [25, 24],
  ])
    if (q(out) !== word(sent, input)) throw Error("PLC input echo mismatch");
  const mode = modes[q(9)],
    phase = q(10),
    fault = faults[q(11)],
    f = q(8),
    status = q(13);
  const speed = frame.getUint32(12);
  if (
    !mode ||
    phase > phases.length ||
    fault === undefined ||
    f > 255 ||
    status > 63 ||
    speed > sent.getUint32(12) ||
    (!(f & 1) && speed) ||
    !!fault !== (mode === "Faulted") ||
    (fault && f & 31) ||
    (q(25) && f & 30) ||
    (q(14) && !(word(sent, 9) & 1)) ||
    (q(17) && !(word(sent, 9) & 2)) ||
    (q(26) && !(word(sent, 9) & 4)) ||
    (q(18) && !(word(sent, 8) & 8192)) ||
    (q(27) && (q(27) !== word(sent, 21) || word(sent, 22) !== 2)) ||
    !!q(15) !== (!!q(16) || !!(f & 8)) ||
    (q(16) && f & 8) ||
    (f & 16 && f & 1)
  )
    throw Error("Invalid PLC output");
  const outputs: ControllerOutputs = {
    Drive_Enable: !!(f & 1),
    Drive_SpeedReference: speed / 1e6,
    Feed_Enable: !!(f & 2),
    Feed_Once: !!(f & 4),
    CAM01_Inspect: !!(f & 8),
    SV01_Extend: !!(f & 16),
    StackLight_Green: !!(f & 32),
    StackLight_Amber: !!(f & 64),
    StackLight_Red: !!(f & 128),
  };
  return {
    outputs,
    mode,
    state: fault ? ("Faulted" as const) : (phases[phase - 1] ?? mode),
    fault,
    target: q(12),
    enabled: !!(status & 1),
    acknowledged: !!(status & 2),
    draining: !!(status & 4),
    cleared: !!(status & 8),
    valveManual: !!(status & 16),
    jogActive: !!(status & 32),
    rejecting: !fault && phase >= 2 && phase <= 8,
    registered: q(14),
    request: q(15),
    inspectionTrack: q(16),
    accepted: q(17),
    rejected: q(18),
    totalAccepted: q(19),
    totalRejected: q(20),
    triggered: q(26),
    rejectRequired: q(27),
  };
}
export function difference(
  expected: ControllerOutputs,
  actual: ControllerOutputs,
) {
  return (Object.keys(expected) as (keyof ControllerOutputs)[]).filter((key) =>
    key === "Drive_SpeedReference"
      ? Math.abs(expected[key] - actual[key]) > 0.00000051
      : expected[key] !== actual[key],
  );
}
