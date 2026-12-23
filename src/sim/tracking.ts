import type { Layout } from "../config.ts";
import type { ControllerInputs, ControllerReport } from "./io.ts";
import type { Defect } from "./quality.ts";
import type { InspectionStatus } from "./inspection.ts";
import { countDelta, wrapCount } from "./encoder.ts";

type Geometry = Layout["tracking"];
type Image = Readonly<ControllerInputs>;
export type Stage =
  | "Registered"
  | "Approaching inspection"
  | "Inspection pending"
  | "Inspection passed"
  | "Rejection required"
  | "Rejection threshold reached"
  | "Awaiting outfeed"
  | "Completed"
  | "Tracking error";
type Completion =
  "Rejected" | "Accepted" | "Unrejected defect" | "Unresolved" | "Missing";
export class Track {
  id: number;
  recipeId: string;
  entryCount: number;
  entryTime: number;
  reference: number;
  travelled = 0;
  centre: number;
  triggerCount: number | null = null;
  triggerTime = 0;
  acquisitionCount: number | null = null;
  requestId: number | null = null;
  inspection: InspectionStatus | null = null;
  defect: Defect | null = null;
  resultTime: number | null = null;
  rejectRequired = false;
  rejectionPosition: number;
  rejectionCount: number;
  outfeedPosition: number;
  outfeedCount: number;
  remaining = 0;
  stopPosition = 0;
  stopCount = 0;
  predictedError = 0;
  decisionPosition = 0;
  decisionMissed = false;
  missedAt: number | null = null;
  decisionSeconds: number | null = null;
  marginSeconds: number | null = null;
  stopDue: { time: number; count: number; error: number } | null = null;
  stage: Stage = "Registered";
  error: number | null = null;
  problem: string | null = null;
  completion: Completion | null = null;
  constructor(
    id: number,
    recipe: string,
    count: number,
    time: number,
    reference: number,
    g: Geometry,
  ) {
    this.id = id;
    this.recipeId = recipe;
    this.entryCount = count;
    this.entryTime = time;
    this.centre = this.reference = reference;
    this.rejectionPosition = g.reject;
    this.outfeedPosition = g.outfeedCentre;
    this.rejectionCount = this.at(g.reject, g);
    this.outfeedCount = this.at(g.outfeedCentre, g);
  }
  at(x: number, g: Geometry) {
    return wrapCount(
      this.entryCount +
        g.encoder.direction *
          Math.round((x - this.reference) / g.encoder.metresPerCount),
    );
  }
}

function counts() {
  return {
    registered: 0,
    inspected: 0,
    passed: 0,
    failed: 0,
    required: 0,
    accepted: 0,
    rejected: 0,
    unrejected: 0,
    unresolved: 0,
    discrepancies: 0,
    missedDeadlines: 0,
    startup: 0,
  };
}

// Controller task. Only configured station geometry, a recipe key, scan time
// and the logical input image enter this module.
export class ProductTracker {
  readonly active: Track[] = [];
  readonly history: Track[] = [];
  readonly issues: { time: number; id: number | null; reason: string }[] = [];
  readonly counts = counts();
  readonly geometry: Geometry;
  recipe: string;
  speed = 0;
  braking = 0;
  travel = 0;
  private lastCount: number;
  private time = 0;
  get now() {
    return this.time;
  }
  private serial = 1000;
  private requests = 0;
  nextRequest() {
    return ++this.requests;
  }
  private occupiedAtBoot: boolean;
  private prevIn: boolean;
  private prevTrigger: boolean;
  private prevOut: boolean;
  private exitEdge = false;
  private lastExit: number | null = null;
  private lastTrigger: number | null = null;
  private invalid = false;
  private readonly stepDistance: number;
  constructor(g: Geometry, recipe: string, i: Image) {
    this.geometry = g;
    this.recipe = recipe;
    this.stepDistance = g.encoder.direction * g.encoder.metresPerCount;
    this.lastCount = i.ENC01_Count;
    this.prevIn = this.occupiedAtBoot = i.PE01_Detected;
    this.prevTrigger = i.PE03_Detected;
    this.prevOut = i.PE02_Detected;
  }
  rebase(raw: number) {
    if (this.active.length || this.speed !== 0) return false;
    this.lastCount = raw;
    this.lastTrigger = this.lastExit = null;
    return true;
  }
  private issue(reason: string, t?: Track) {
    if (t) {
      t.problem ??= reason;
      t.stage = "Tracking error";
    }
    this.counts.discrepancies++;
    this.issues.unshift({ time: this.time, id: t?.id ?? null, reason });
    if (this.issues.length > this.geometry.historySize) this.issues.pop();
  }
  private register(count: number, release: boolean) {
    const g = this.geometry;
    const prev = this.active.at(-1);
    const ref = release ? g.releaseCentre : g.entryCentre;
    if (
      prev &&
      prev.reference +
        countDelta(count, prev.entryCount) * this.stepDistance -
        ref <
        g.minPitch - g.tolerance
    ) {
      this.issue("Duplicate or crowded PE-01");
      return;
    }
    if (this.active.length >= g.capacity) {
      this.issue("Tracking queue full");
      return;
    }
    this.active.push(
      new Track(++this.serial, this.recipe, count, this.time, ref, g),
    );
    this.counts.registered++;
  }
  private associate(count: number, trigger: boolean) {
    const g = this.geometry;
    const station = trigger ? "PE-03" : "PE-02";
    const position = trigger ? g.triggerCentre : g.outfeedCentre;
    const previous = trigger ? this.lastTrigger : this.lastExit;
    if (
      previous !== null &&
      Math.abs(countDelta(count, previous) * this.stepDistance) <
        g.minPitch - g.tolerance
    ) {
      this.issue("Duplicate " + station);
      return;
    }
    if (trigger) this.lastTrigger = count;
    else this.lastExit = count;
    let expected: Track | undefined, match: Track | undefined;
    for (const t of this.active) {
      if (trigger && (t.triggerCount !== null || t.problem)) continue;
      expected ??= t;
      const error =
        t.reference +
        countDelta(count, t.entryCount) * this.stepDistance -
        position;
      if (Math.abs(error) > g.window) continue;
      if (match) {
        this.issue("Ambiguous " + station, match);
        this.issue("Ambiguous " + station, t);
        return;
      }
      match = t;
    }
    if (!match) {
      // Before the first possible observed discharge, unregistered stock
      // from a running start leaves without affecting the production totals.
      if (
        !trigger &&
        this.travel < g.outfeedCentre - g.releaseCentre - g.window
      ) {
        this.counts.startup++;
        return;
      }
      this.issue("Unexpected " + station);
      return;
    }
    if (match !== expected) {
      this.issue("Incorrect sequence at " + station, match);
      if (trigger) return;
    }
    const error =
      match.reference +
      countDelta(count, match.entryCount) * this.stepDistance -
      position;
    match.error = error;
    if (Math.abs(error) > g.tolerance) {
      this.issue("Position discrepancy at " + station, match);
      if (trigger) return;
    }
    return match;
  }

  // Display records reflect PLC events. No local association or deadline decisions.
  reflect(i: Image, time: number, r: ControllerReport) {
    const known = (id: number) => this.active.some((t) => t.id === id);
    if (
      (r.registered && (known(r.registered) || i.PE01_Latch === null)) ||
      [
        r.accepted,
        r.rejected,
        r.inspectionTrack,
        r.triggered,
        r.rejectRequired,
      ].some((id) => id && !known(id)) ||
      r.totalAccepted !== this.counts.accepted + Number(!!r.accepted) ||
      r.totalRejected !== this.counts.rejected + Number(!!r.rejected)
    )
      throw Error("Inconsistent PLC tracking event");
    this.time = time;
    const g = this.geometry;
    this.travel += i.ENC01_Delta * this.stepDistance;
    this.speed = i.ENC01_Speed;
    this.braking = g.stoppingDistance(this.speed);
    if (r.registered) {
      this.active.push(
        new Track(
          r.registered,
          this.recipe,
          i.PE01_Latch ?? i.ENC01_Count,
          time,
          g.entryCentre,
          g,
        ),
      );
      this.counts.registered++;
    }
    let acquisition: Track | undefined;
    // archive removes completed tracks from active during this pass.
    for (const t of this.active.slice()) {
      t.travelled = countDelta(i.ENC01_Count, t.entryCount) * this.stepDistance;
      t.centre = t.reference + t.travelled;
      t.remaining = g.reject - t.centre;
      t.stopPosition = g.reject - this.braking - this.speed * g.step;
      t.predictedError = t.centre - t.stopPosition;
      t.decisionPosition = t.stopPosition - g.decisionReserve;
      if (t.id === r.triggered) {
        t.triggerTime = time;
        t.triggerCount = i.PE03_Latch;
        t.stage = "Approaching inspection";
      }
      if (t.id === r.inspectionTrack && r.request) {
        t.requestId = r.request;
        t.acquisitionCount = i.ENC01_Count;
        t.inspection = "Pending";
        t.stage = "Inspection pending";
        this.counts.inspected++;
        acquisition = t;
      }
      if (i.Inspection_ResultAvailable && i.Inspection_CorrelationId === t.id) {
        t.inspection = i.Inspection_Status;
        t.defect = i.Inspection_Defect;
        t.resultTime = i.Inspection_ResultTime;
        if (i.Inspection_Passed) {
          t.stage = "Inspection passed";
          this.counts.passed++;
        }
      }
      if (t.id === r.rejectRequired) {
        t.rejectRequired = true;
        t.stage = "Rejection required";
        this.counts.failed++;
        this.counts.required++;
      }
      if (r.target === t.id && r.rejecting && !t.stopDue) {
        t.stopDue = { time, count: i.ENC01_Count, error: t.predictedError };
        t.stage = "Rejection threshold reached";
      }
      if (r.accepted === t.id || r.rejected === t.id) {
        t.completion = r.accepted === t.id ? "Accepted" : "Rejected";
        if (r.accepted === t.id) this.counts.accepted++;
        else this.counts.rejected++;
        this.archive(t);
      }
    }
    if (r.inspectionTrack && !acquisition)
      throw Error("Unknown PLC acquisition");
    return acquisition;
  }

  // Sample sensors and issue at most one image request per PLC scan.
  sample(i: Image, time: number, target?: number, acceleration = 0) {
    this.reference = target;
    this.acceleration = acceleration;
    this.time = time;
    const g = this.geometry;
    const entry = i.PE01_Detected && !this.prevIn;
    const release = this.occupiedAtBoot && this.prevIn && !i.PE01_Detected;
    const trigger = i.PE03_Detected && !this.prevTrigger;
    this.exitEdge = i.PE02_Detected && !this.prevOut;
    this.prevIn = i.PE01_Detected;
    this.prevTrigger = i.PE03_Detected;
    this.prevOut = i.PE02_Detected;
    if (release) this.occupiedAtBoot = false;
    if (!i.ENC01_Valid) {
      if (!this.invalid) {
        this.issue("Encoder unavailable");
        for (const t of this.active) t.problem = "Encoder unavailable";
      }
      this.invalid = true;
      return;
    }
    this.invalid = false;
    const raw = i.ENC01_Count;
    this.travel += countDelta(raw, this.lastCount) * this.stepDistance;
    this.lastCount = raw;
    this.speed = Math.min(g.maxSpeed, Math.abs(i.ENC01_Speed));
    this.braking = g.stoppingDistance(this.speed);
    if (entry || release) this.register(i.PE01_Latch ?? raw, release);
    if (trigger) {
      const latch = i.PE03_Latch ?? raw;
      const t = this.associate(latch, true);
      if (t) {
        t.triggerCount = latch;
        t.triggerTime = time;
      }
    }
    let request: Track | undefined;
    for (const t of this.active) {
      t.travelled = countDelta(raw, t.entryCount) * this.stepDistance;
      t.centre = t.reference + t.travelled;
      t.remaining = g.reject - t.centre;
      // Reserve one scan for command application before constant deceleration.
      t.stopPosition = g.reject - this.braking - this.speed * g.step;
      t.stopCount = t.at(t.stopPosition, g);
      t.predictedError = t.centre - t.stopPosition;
      t.decisionPosition = t.stopPosition - g.decisionReserve;
      if (t.problem || t.requestId !== null) continue;
      if (t.triggerCount === null) {
        if (t.centre > g.triggerCentre + g.window)
          this.issue("Missing PE-03", t);
        continue;
      }
      if (t.centre < g.camera) continue;
      if (t.centre > g.camera + g.window || request) {
        this.issue("Missed camera window", t);
        continue;
      }
      t.requestId = this.nextRequest();
      t.acquisitionCount = raw;
      t.inspection = "Pending";
      t.decisionSeconds = this.decisionTime(t);
      this.counts.inspected++;
      request = t;
    }
    return request;
  }

  private reference?: number;
  private acceleration = 0;
  // Forecast crossing of the existing encoder deadline at the commanded
  // ramp, then constant velocity. Actual crossing is still checked each scan.
  decisionTime(t: Track): number | null {
    if (t.missedAt !== null) return t.missedAt - this.time;
    const g = this.geometry,
      v = this.speed,
      goal = Math.min(g.maxSpeed, this.reference ?? v);
    let distance = t.decisionPosition - t.centre;
    if (distance <= 0) return 0;
    const b = 1 / (2 * g.stoppingDistance(1));
    const a = goal > v ? this.acceleration : -b;
    const ramp = a ? (goal - v) / a : 0;
    if (ramp > 0) {
      const linear = v * (1 + a / b) + a * g.step,
        quad = 0.5 * a * (1 + a / b);
      const used = (linear + quad * ramp) * ramp;
      if (used >= distance)
        return (
          (2 * distance) /
          (linear + Math.sqrt(linear * linear + 4 * quad * distance))
        );
      distance -= used;
    }
    return goal > 0 ? Math.max(0, ramp) + distance / goal : null;
  }
  private result(i: Image) {
    let t: Track | undefined;
    for (const candidate of this.active)
      if (candidate.requestId === i.Inspection_ResultId) {
        t = candidate;
        break;
      }
    if (
      !t ||
      t.id !== i.Inspection_CorrelationId ||
      t.inspection !== "Pending"
    ) {
      this.issue("Unexpected or duplicate inspection result");
      return;
    }
    const status = i.Inspection_Status;
    t.resultTime = i.Inspection_ResultTime;
    t.marginSeconds = this.decisionTime(t);
    t.defect = i.Inspection_Defect;
    if (
      status === "Fail" &&
      i.Inspection_Failed &&
      !i.Inspection_Passed &&
      !i.Inspection_Error
    ) {
      t.inspection = status;
      t.rejectRequired = true;
      this.counts.failed++;
      this.counts.required++;
    } else if (
      status === "Pass" &&
      i.Inspection_Passed &&
      !i.Inspection_Failed &&
      !i.Inspection_Error &&
      !t.defect
    ) {
      t.inspection = t.decisionMissed ? "Timeout" : "Pass";
      if (!t.decisionMissed) this.counts.passed++;
    } else {
      t.inspection =
        status === "No read" || status === "Timeout" ? status : "Error";
      if (
        status === "No read" &&
        this.geometry.rejectNoRead &&
        !t.decisionMissed
      ) {
        t.rejectRequired = true;
        this.counts.required++;
      } else this.issue("Inspection " + t.inspection, t);
    }
  }

  confirmReject(t: Track) {
    if (!t.rejectRequired || !this.active.includes(t)) return;
    t.completion = "Rejected";
    this.counts.rejected++;
    this.archive(t);
  }
  private complete(t: Track, missing = false) {
    if (missing) this.issue("Missing PE-02", t);
    if (t.inspection === null || t.inspection === "Pending") {
      this.issue("Unresolved at outfeed", t);
    }
    if (missing) t.completion = "Missing";
    else if (t.rejectRequired) {
      t.completion = "Unrejected defect";
      this.counts.unrejected++;
    } else if (t.inspection === "Pass" && !t.problem) {
      t.completion = "Accepted";
      this.counts.accepted++;
    } else t.completion = "Unresolved";
    if (t.completion === "Unresolved" || missing) this.counts.unresolved++;
    this.archive(t);
  }
  private archive(t: Track) {
    t.stage = t.problem ? "Tracking error" : "Completed";
    this.active.splice(this.active.indexOf(t), 1);
    this.history.unshift(t);
    if (this.history.length > this.geometry.historySize) this.history.pop();
  }
  reconcile(i: Image) {
    const g = this.geometry;
    if (!this.invalid)
      for (const t of this.active) {
        if (
          !t.decisionMissed &&
          t.centre >= t.decisionPosition &&
          (!t.inspection || t.inspection === "Pending")
        ) {
          t.decisionMissed = true;
          t.missedAt = this.time;
          this.counts.missedDeadlines++;
          this.issue("Decision deadline missed", t);
        }
      }
    if (i.Inspection_ResultAvailable && i.Inspection_CorrelationId !== 0)
      this.result(i);
    if (this.invalid) return;
    for (const t of this.active) {
      if (t.rejectRequired && !t.stopDue && t.predictedError >= 0) {
        t.stopDue = {
          time: this.time,
          count: i.ENC01_Count,
          error: t.predictedError,
        };
        if (t.predictedError > g.rejectionTolerance)
          this.issue("Outside stopping tolerance", t);
      }
      t.stage = t.problem
        ? "Tracking error"
        : t.remaining < -g.rejectionTolerance
          ? "Awaiting outfeed"
          : t.stopDue
            ? "Rejection threshold reached"
            : t.rejectRequired
              ? "Rejection required"
              : t.inspection === "Pass"
                ? "Inspection passed"
                : t.inspection === "Pending"
                  ? "Inspection pending"
                  : t.triggerCount !== null
                    ? "Approaching inspection"
                    : "Registered";
    }
    if (this.exitEdge) {
      const t = this.associate(i.PE02_Latch ?? i.ENC01_Count, false);
      if (t) this.complete(t);
    }
    while (
      this.active.length &&
      this.active[0].centre > g.outfeedCentre + g.window
    )
      this.complete(this.active[0], true);
  }
}
