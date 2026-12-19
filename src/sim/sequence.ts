import type { Layout } from "../config.ts";
import {
  localController,
  type Controller,
  type ControllerInputs,
  type ControllerOutputs,
  type OperatorRequests,
  type OperatingState,
} from "./io.ts";
import type { ProductTracker, Track } from "./tracking.ts";

type State =
  | OperatingState
  | "RejectScheduled"
  | "DeceleratingForReject"
  | "AwaitingStandstill"
  | "ReadyToReject"
  | "Extending"
  | "AwaitingRejectConfirmation"
  | "Retracting"
  | "AwaitingHome"
  | "ResumingProduction"
  | "Faulted";
type Image = Readonly<ControllerInputs>;

// The tracker is the controller's encoder task. No inventory or station model
// is available here. All timers use its scan clock.
export class RejectSequence implements Controller {
  private readonly tracker: ProductTracker;
  private readonly limits: Layout["rejectTimeouts"];
  private run = true;
  private entered = 0;
  private started: number | null = null;
  private previousBeam = false;
  private leftHome = false;
  private confirmed = false;
  private readonly drive: OperatorRequests = { command: null, speed: 0 };
  state: State = "Running";
  target?: Track;
  fault: string | null = null;
  acknowledged = false;
  stopError: number | null = null;
  constructor(tracker: ProductTracker, limits: Layout["rejectTimeouts"]) {
    this.tracker = tracker;
    this.limits = limits;
  }
  get enabled() {
    return this.run;
  }
  get duration() {
    return this.started === null
      ? 0
      : (this.fault ? this.entered : this.tracker.now) - this.started;
  }
  get rejecting() {
    return this.started !== null && !this.fault;
  }
  private set(state: State) {
    if (state !== this.state) {
      this.state = state;
      this.entered = this.tracker.now;
    }
  }
  private trip(reason: string) {
    this.fault ??= reason;
    this.run = false;
    this.set("Faulted");
  }
  private check(i: Image) {
    if (!i.GS01_GuardClosed) return "Guard open";
    if (!i.PS01_PressureAvailable) return "Pressure unavailable";
    if (i.PE05_BinFull && !(this.confirmed && this.rejecting))
      return "Reject bin full";
    if (this.tracker.counts.discrepancies) {
      const reason = this.tracker.issues[0]?.reason;
      if (reason === "Decision deadline missed")
        return "Late inspection result";
      if (reason?.startsWith("Inspection "))
        return "Missing or unreliable inspection result";
      if (reason === "Outside stopping tolerance")
        return "Rejection position outside tolerance";
      return "Tracking discrepancy";
    }
    if ((!i.CY01_Retracted || i.CY01_Extended) && !this.rejecting)
      return "Cylinder home unconfirmed";
    return null;
  }
  private advance(i: Image, r: Readonly<OperatorRequests>) {
    const tr = this.tracker;
    const stopped =
      !i.Drive_Running &&
      i.Drive_ActualSpeed === 0 &&
      i.ENC01_Valid &&
      i.ENC01_Delta === 0 &&
      i.ENC01_Speed === 0;
    const edge = i.PE04_RejectConfirmed && !this.previousBeam;
    this.previousBeam = i.PE04_RejectConfirmed;
    if (this.started !== null && !i.CY01_Retracted) this.leftHome = true;
    const issue = this.check(i);
    if (this.fault) {
      if (r.command === "acknowledgeFault") this.acknowledged = true;
      // Ambiguous material or lost tracking requires a complete line reset.
      if (
        r.command === "resetFault" &&
        this.acknowledged &&
        !issue &&
        stopped &&
        !i.Bin_ServiceActive &&
        !i.PE04_RejectConfirmed &&
        i.CY01_Retracted &&
        (this.started === null ||
          this.confirmed ||
          (!this.leftHome &&
            this.fault !== "Rejection position outside tolerance"))
      ) {
        this.fault = null;
        this.acknowledged = false;
        this.started = null;
        this.target = undefined;
        this.confirmed = false;
        this.set("Stopped");
      }
      return;
    }
    if (issue) return this.trip(issue);
    if (r.command === "start") this.run = true;
    if (
      r.command === "stop" ||
      r.command === "reset" ||
      !i.Drive_Ready ||
      i.Bin_ServiceActive
    )
      this.run = false;
    if (edge) {
      if (
        !this.target ||
        this.confirmed ||
        !(
          this.state === "Extending" ||
          this.state === "AwaitingRejectConfirmation"
        )
      )
        return this.trip("Unexpected reject confirmation");
      this.confirmed = true;
      tr.confirmReject(this.target);
    }
    if (this.started === null) {
      this.target = undefined;
      for (const t of tr.active)
        if (t.rejectRequired) {
          this.target = t;
          break;
        }
      if (!this.run || !this.target) return;
      this.set("RejectScheduled");
      if (!this.target.stopDue) return;
      this.leftHome = false;
      this.started = tr.now;
      this.stopError = null;
      this.confirmed = false;
      this.set("DeceleratingForReject");
      return;
    }
    const elapsed = tr.now - this.entered;
    const t = this.target!;
    switch (this.state) {
      case "DeceleratingForReject":
      case "AwaitingStandstill":
        if (this.duration > this.limits.stop)
          return this.trip("Standstill timeout");
        if (i.Drive_Running) return;
        if (!stopped) {
          this.set("AwaitingStandstill");
          return;
        }
        this.stopError = t.centre - t.rejectionPosition;
        if (Math.abs(this.stopError) > tr.geometry.rejectionTolerance)
          return this.trip("Rejection position outside tolerance");
        this.set("ReadyToReject");
        break;
      case "ReadyToReject":
        if (!stopped || !i.CY01_Retracted || i.CY01_Extended)
          return this.trip("Cylinder home unconfirmed");
        if (!this.run) return;
        if (i.PE04_RejectConfirmed)
          return this.trip("Unexpected reject confirmation");
        this.set("Extending");
        break;
      case "Extending":
        if (i.CY01_Extended) this.set("AwaitingRejectConfirmation");
        else if (elapsed >= this.limits.extension)
          this.trip("Cylinder extension timeout");
        break;
      case "AwaitingRejectConfirmation":
        if (this.confirmed) this.set("Retracting");
        else if (elapsed >= this.limits.confirmation)
          this.trip("Missing reject confirmation");
        break;
      case "Retracting":
        if (i.CY01_Retracted) this.set("AwaitingHome");
        else if (elapsed >= this.limits.home)
          this.trip("Cylinder retraction timeout");
        break;
      case "AwaitingHome":
        if (!i.CY01_Retracted || i.CY01_Extended)
          return this.trip("Cylinder home unconfirmed");
        this.started = null;
        this.target = undefined;
        this.confirmed = false;
        if (i.PE05_BinFull) return this.trip("Reject bin full");
        this.set(this.run ? "ResumingProduction" : "Stopped");
        break;
    }
  }
  scan(i: Image, r: Readonly<OperatorRequests>, o: ControllerOutputs) {
    this.advance(i, r);
    const hold = this.rejecting || !!this.fault;
    this.drive.command = this.run && !hold ? "start" : "stop";
    this.drive.speed = r.speed;
    const mode = localController.scan(i, this.drive, o);
    o.SV01_Extend =
      this.state === "Extending" || this.state === "AwaitingRejectConfirmation";
    if (hold) {
      o.StackLight_Red = !!this.fault;
      o.StackLight_Amber = !this.fault;
      o.StackLight_Green = false;
    } else if (!this.target || !this.run) {
      if (this.state !== "ResumingProduction" || i.Drive_Running || !this.run)
        this.set(mode);
    }
    return this.fault ? "Faulted" : mode;
  }
}
