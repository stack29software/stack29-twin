import type { Layout } from "../config.ts";
import {
  localController,
  type Controller,
  type ControllerReport,
  type ControllerInputs,
  type ControllerOutputs,
  type OperatorRequests,
} from "./io.ts";
import type { ProductTracker, Track } from "./tracking.ts";

type State = ControllerReport["state"];
type Image = Readonly<ControllerInputs>;

// The tracker is the controller's encoder task. No inventory or station model
// is available here. All timers use its scan clock.
export class RejectSequence implements Controller {
  private readonly tracker: ProductTracker;
  private readonly limits: Layout["rejectTimeouts"];
  private run = true;
  private readonly clearDistance: number;
  private drainAt: number | null = null;
  cleared = false;
  get draining() {
    return this.drainAt !== null;
  }
  private jogUntil = 0;
  private manualValve = false;
  private manualSince = 0;
  private buttons = 0;
  get jogActive() {
    return this.jogUntil > this.tracker.now;
  }
  get valveManual() {
    return this.manualValve;
  }
  invalidateClear() {
    this.cleared = false;
    if (this.draining) this.drainAt = this.tracker.travel;
  }
  canChangeMode(i: Image) {
    return (
      !this.run &&
      !this.fault &&
      !this.rejecting &&
      !this.draining &&
      !this.manualValve &&
      !this.jogActive &&
      !i.Drive_Running &&
      i.CY01_Retracted &&
      !i.Inspection_Busy &&
      !i.Bin_ServiceActive &&
      i.QS01_Power &&
      !i.ES01_Latched
    );
  }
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
  constructor(
    tracker: ProductTracker,
    limits: Layout["rejectTimeouts"],
    clearDistance: number,
    cold = false,
  ) {
    this.clearDistance = clearDistance;
    this.tracker = tracker;
    this.limits = limits;
    if (cold) {
      this.run = false;
      this.cleared = true;
      this.state = "Stopped";
    }
  }
  reflect(r: ControllerReport) {
    this.run = r.enabled;
    this.acknowledged = r.acknowledged;
    this.fault = r.fault;
    this.cleared = r.cleared;
    this.drainAt = r.draining ? 0 : null;
    this.manualValve = r.valveManual;
    this.jogUntil = r.jogActive ? Infinity : 0;
    this.started = r.rejecting ? (this.started ?? this.tracker.now) : null;
    if (this.target?.id !== r.target)
      this.target = this.tracker.active.find((t) => t.id === r.target);
    this.set(r.state);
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
    this.jogUntil = 0;
    this.manualValve = false;
    this.run = false;
    this.set("Faulted");
  }
  private check(i: Image) {
    if (!i.QS01_Power) return "Control supply isolated";
    if (i.ES01_Latched) return "Emergency stop latched";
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
    if (
      (!i.CY01_Retracted || i.CY01_Extended) &&
      !this.rejecting &&
      (i.SA01_Auto || this.fault)
    )
      return "Cylinder home unconfirmed";
    return null;
  }
  private advance(
    i: Image,
    command: OperatorRequests["command"],
    o: ControllerOutputs,
  ) {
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
      if (command === "acknowledgeFault") this.acknowledged = true;
      // Ambiguous material or lost tracking requires a complete line reset.
      if (
        command === "resetFault" &&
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
    if (!i.SA01_Auto) {
      this.run = false;
      const ready =
        stopped && !i.Bin_ServiceActive && i.Drive_Ready && !i.Inspection_Busy;
      if (edge) return this.trip("Unexpected reject confirmation");
      if (
        command === "stop" ||
        command === "reset" ||
        !i.Drive_Ready ||
        i.Bin_ServiceActive
      ) {
        this.jogUntil = 0;
        if (this.manualValve) {
          this.manualValve = false;
          this.manualSince = tr.now;
        }
      } else if (ready) {
        if (command === "retract" && this.manualValve) {
          this.manualValve = false;
          this.manualSince = tr.now;
        } else if (i.CY01_Retracted && !this.manualValve && !this.jogActive) {
          if (command === "extend" && this.cleared) {
            this.manualValve = true;
            this.manualSince = tr.now;
          }
          if (command === "feed") o.Feed_Once = true;
          if (command === "inspect") o.CAM01_Inspect = true;
          if (command === "jog" && !this.target) this.jogUntil = tr.now + 0.6;
        }
      }
      if (
        this.manualValve &&
        !i.CY01_Extended &&
        tr.now - this.manualSince > this.limits.extension
      )
        return this.trip("Cylinder extension timeout");
      if (
        !this.manualValve &&
        !i.CY01_Retracted &&
        tr.now - this.manualSince > this.limits.home
      )
        return this.trip("Cylinder retraction timeout");
      return;
    }
    if (command === "drain" && !this.draining && !this.rejecting)
      this.drainAt = tr.travel;
    if (
      this.drainAt !== null &&
      tr.travel - this.drainAt >= this.clearDistance &&
      !tr.active.length &&
      !i.Inspection_Busy &&
      !this.rejecting
    ) {
      this.run = false;
      if (stopped) {
        this.cleared = true;
        this.drainAt = null;
      }
      return;
    }
    if (command === "start") this.run = true;
    if (
      command === "stop" ||
      command === "reset" ||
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
    // Edge detection keeps a held pushbutton from retriggering after reset.
    const held =
      Number(i.SB01_Start) + 2 * Number(i.SB02_Stop) + 4 * Number(i.SB03_Reset);
    const rising = held & ~this.buttons;
    this.buttons = held;
    const command =
      i.SB02_Stop || r.command === "stop"
        ? "stop"
        : rising & 4
          ? "resetFault"
          : rising & 1
            ? "start"
            : r.command;
    o.Feed_Once = o.CAM01_Inspect = false;
    this.advance(i, command, o);
    o.Feed_Enable = i.SA01_Auto && this.run && !this.draining && !this.fault;
    if (o.Feed_Enable || o.Feed_Once) this.cleared = false;
    const hold = this.rejecting || !!this.fault;
    this.drive.command =
      (this.run || this.jogActive) && !hold ? "start" : "stop";
    this.drive.speed = this.jogActive ? Math.min(0.12, r.speed) : r.speed;
    const mode = localController.scan(i, this.drive, o);
    o.SV01_Extend =
      this.manualValve ||
      this.state === "Extending" ||
      this.state === "AwaitingRejectConfirmation";
    if (hold) {
      o.StackLight_Red = !!this.fault;
      o.StackLight_Amber = !this.fault;
      o.StackLight_Green = false;
    } else if (!this.target || !this.run) {
      if (this.state !== "ResumingProduction" || i.Drive_Running || !this.run)
        this.set(mode);
    }
    if (!i.Drive_Ready) {
      o.StackLight_Green = o.StackLight_Amber = false;
      o.StackLight_Red = true;
    }
    if (!i.QS01_Power)
      o.StackLight_Green = o.StackLight_Amber = o.StackLight_Red = false;
    else if (!i.SA01_Auto && !hold && i.Drive_Ready) {
      o.StackLight_Green = false;
      o.StackLight_Amber = true;
    }
    return this.fault ? "Faulted" : mode;
  }
}
