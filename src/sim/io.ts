import type { Defect } from "./quality.ts";
import type { InspectionStatus } from "./inspection.ts";
export type CabinetDevice = "SA01" | "SB01" | "SB02" | "SB03" | "ES01" | "QS01";
export type ManualAction = "jog" | "feed" | "inspect" | "extend" | "retract";
export interface OperatorRequests {
  command:
    | "start"
    | "stop"
    | "reset"
    | "acknowledgeFault"
    | "resetFault"
    | ManualAction
    | "drain"
    | null;
  speed: number;
}
export interface ControllerInputs {
  QS01_Power: boolean;
  ES01_Latched: boolean;
  SA01_Auto: boolean;
  SB01_Start: boolean;
  SB02_Stop: boolean;
  SB03_Reset: boolean;
  PE01_Detected: boolean;
  PE02_Detected: boolean;
  PE03_Detected: boolean;
  CY01_Extended: boolean;
  CY01_Retracted: boolean;
  PS01_PressureAvailable: boolean;
  PE04_RejectConfirmed: boolean;
  PE05_BinFull: boolean;
  GS01_GuardClosed: boolean;
  Bin_ServiceActive: boolean;
  PE01_Latch: number | null;
  PE02_Latch: number | null;
  PE03_Latch: number | null;
  ENC01_Count: number;
  ENC01_Delta: number;
  ENC01_Direction: number;
  ENC01_Speed: number;
  ENC01_Valid: boolean;
  Inspection_Trigger: boolean;
  Inspection_TriggerId: number;
  Inspection_Busy: boolean;
  Inspection_ResultAvailable: boolean;
  Inspection_Passed: boolean;
  Inspection_Failed: boolean;
  Inspection_Error: boolean;
  Inspection_CorrelationId: number;
  Inspection_ResultId: number;
  Inspection_ResultTime: number;
  Inspection_Defect: Defect | null;
  Inspection_Status: InspectionStatus | null;
  Drive_Ready: boolean;
  Drive_Running: boolean;
  Drive_ActualSpeed: number;
}
export interface ControllerOutputs {
  Feed_Enable: boolean;
  Feed_Once: boolean;
  CAM01_Inspect: boolean;
  SV01_Extend: boolean;
  Drive_Enable: boolean;
  Drive_SpeedReference: number;
  StackLight_Green: boolean;
  StackLight_Amber: boolean;
  StackLight_Red: boolean;
}
export type OperatingState =
  | "Stopped"
  | "Starting"
  | "Running"
  | "Changing speed"
  | "Stopping"
  | "Faulted";
export interface Controller {
  reset?(): void;
  scan(
    inputs: Readonly<ControllerInputs>,
    requests: Readonly<OperatorRequests>,
    outputs: ControllerOutputs,
  ): OperatingState;
}

// A scan only sees the process image and requests. The enable latch lives
// in the previous output, so a fresh process image also resets the controller.
export const localController: Controller = {
  scan(i, r, o) {
    const run = r.command === null ? o.Drive_Enable : r.command === "start";
    o.Drive_Enable = run && i.Drive_Ready;
    const target = (o.Drive_SpeedReference = o.Drive_Enable ? r.speed : 0);
    const state =
      target === 0
        ? i.Drive_Running
          ? "Stopping"
          : "Stopped"
        : !i.Drive_Running
          ? "Starting"
          : Math.abs(i.Drive_ActualSpeed - target) < 1e-9
            ? "Running"
            : "Changing speed";
    o.StackLight_Green = state === "Running";
    o.StackLight_Amber = state !== "Running" && state !== "Stopped";
    o.StackLight_Red = false;
    return state;
  },
};
export interface ControllerReport {
  outputs: ControllerOutputs;
  mode: OperatingState;
  state:
    | OperatingState
    | "RejectScheduled"
    | "DeceleratingForReject"
    | "AwaitingStandstill"
    | "ReadyToReject"
    | "Extending"
    | "AwaitingRejectConfirmation"
    | "Retracting"
    | "AwaitingHome"
    | "ResumingProduction";
  fault: string | null;
  enabled: boolean;
  acknowledged: boolean;
  draining: boolean;
  cleared: boolean;
  valveManual: boolean;
  jogActive: boolean;
  rejecting: boolean;
  target: number;
  registered: number;
  triggered: number;
  request: number;
  inspectionTrack: number;
  rejectRequired: number;
  accepted: number;
  rejected: number;
  totalAccepted: number;
  totalRejected: number;
}
