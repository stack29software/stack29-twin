import type { RejectStation } from "./rejectStation.ts";
import type { RejectSequence } from "./sequence.ts";
import type { ControllerInputs, ControllerOutputs } from "./io.ts";
import type { InspectionResult } from "./inspection.ts";
import type { ProductTracker, Track } from "./tracking.ts";

interface Stock {
  id: number;
  defective: boolean;
  failed: boolean;
  verified?: boolean;
  trackingId?: number;
  rejectRequired: boolean;
}
type Event = { time: number } & (
  | { type: "introduced" | "discharged"; product: number; defective: boolean }
  | { type: "acquired"; product?: number; request: number }
  | {
      type: "result";
      product?: number;
      request: number;
      verdict: InspectionResult["status"];
      late: boolean;
      acquiredAt: number;
      queueMs: number;
      processingMs: number;
      responseMs: number;
      decisionSeconds: number | null;
      marginSeconds: number | null;
      rejectRequired: boolean;
    }
  | { type: "started" | "stopped" }
  | {
      type: "displaced" | "collected" | "confirmed";
      product?: number;
      target?: number;
    }
  | { type: "extend command" | "extended" | "home"; target?: number }
);

// Plant-side observer. Keep ground truth only until exit and the last pending
// reply, even if the feeder has already recycled the physical carton object.
export class ProductionMeasurements {
  private readonly active = new Map<number, Stock>();
  private readonly pending = new Map<number, { stock?: Stock; track: Track }>();
  private readonly recent: Event[] = [];
  private readonly physical = {
    introduced: 0,
    defectiveIntroduced: 0,
    discharged: 0,
    goodDischarged: 0,
    defectiveDischarged: 0,
    escapedInspection: 0,
    unverifiedDischarged: 0,
    defectiveRejected: 0,
    collected: 0,
    incorrectProductRejections: 0,
    confirmedRejected: 0,
    falseRejections: 0,
  };
  private tracks: readonly Track[] = [];
  private readonly inspection = {
    truePositives: 0,
    trueNegatives: 0,
    lastDecisionSeconds: null as number | null,
    lastMarginSeconds: null as number | null,
    inspected: 0,
    passed: 0,
    failed: 0,
    noRead: 0,
    timeout: 0,
    error: 0,
    falsePasses: 0,
    falseFailures: 0,
    lateResults: 0,
  };
  private readonly controller = {
    registered: 0,
    rejected: 0,
    accepted: 0,
    rejectionRequests: 0,
    trackingDiscrepancies: 0,
    missedDeadlines: 0,
    missedRejectionOpportunities: 0,
  };
  private readonly motion = {
    starts: 0,
    stops: 0,
    totalSeconds: 0,
    travelMetres: 0,
  };
  private readonly rejection = {
    confirmedCycles: 0,
    unconfirmedCycles: 0,
    displaced: 0,
    extensionCommands: 0,
    totalSeconds: 0,
  };
  private readonly pneumatic = {
    extensions: 0,
    retractions: 0,
    completedCycles: 0,
  };
  private readonly timeUse = {
    productive: 0,
    rejectionStopped: 0,
    fault: 0,
    binService: 0,
    operatorStopped: 0,
  };
  private readonly inventory = {
    onConveyor: 0,
    beingRejected: 0,
    inChute: 0,
    inBin: 0,
    removed: 0,
  };
  private lastCommand = false;
  private lastPosition = 0;
  private direction = 0;
  private reachedEnd = false;
  private lastBeam = false;
  private awaiting = false;
  private intended?: number;
  private cycleStart: number | null = null;
  private cycleSeconds = 0;
  private closedCycles = 0;
  private running: boolean;
  private since = 0;
  private accumulatedRun = 0;
  private minute = 0;
  private processed = 0;
  private peak = 0;
  private exit(time: number) {
    const minute = Math.ceil(time / 60) - 1;
    if (minute !== this.minute) {
      this.minute = minute;
      this.processed = 0;
    }
    this.peak = Math.max(this.peak, ++this.processed);
  }

  constructor(running: boolean) {
    this.running = running;
  }
  private record(event: Event) {
    if (this.recent.length === 64) this.recent.shift();
    this.recent.push(event);
  }
  introduce(id: number, defective: boolean, time: number) {
    this.active.set(id, {
      id,
      defective,
      failed: false,
      rejectRequired: false,
    });
    this.physical.introduced++;
    this.inventory.onConveyor++;
    if (defective) this.physical.defectiveIntroduced++;
    this.record({ type: "introduced", time, product: id, defective });
  }
  acquire(track: Track, id: number | undefined, time: number) {
    this.inspection.inspected++;
    const stock = id === undefined ? undefined : this.active.get(id);
    if (stock) stock.trackingId = track.id;
    this.pending.set(track.requestId!, { track, stock });
    this.record({
      type: "acquired",
      time,
      product: id,
      request: track.requestId!,
    });
  }
  private complete(value: InspectionResult, time: number) {
    const { stock, track } = this.pending.get(value.id)!;
    this.pending.delete(value.id);
    const c = this.inspection;
    const late =
      value.status === "Timeout"
        ? value.observed === "Late result"
        : track.decisionMissed;
    if (late) c.lateResults++;
    c.lastDecisionSeconds = track.decisionSeconds;
    c.lastMarginSeconds = track.marginSeconds;
    switch (value.status) {
      case "Pass":
        c.passed++;
        if (stock?.defective) c.falsePasses++;
        else if (stock) c.trueNegatives++;
        break;
      case "Fail":
        c.failed++;
        if (stock && !stock.defective) c.falseFailures++;
        else if (stock) c.truePositives++;
        break;
      case "No read":
        c.noRead++;
        break;
      case "Timeout":
        c.timeout++;
        break;
      case "Error":
        c.error++;
        break;
    }
    if (stock) {
      stock.verified = value.status === "Pass" || value.status === "Fail";
      stock.failed = value.status === "Fail";
      stock.rejectRequired = track.rejectRequired;
    }
    this.record({
      type: "result",
      time,
      product: stock?.id,
      request: value.id,
      verdict: value.status,
      acquiredAt: value.acquiredAt,
      queueMs: value.queueMs ?? 0,
      processingMs: value.processingMs,
      responseMs: value.responseMs ?? value.processingMs,
      decisionSeconds: track.decisionSeconds,
      marginSeconds: track.marginSeconds,
      late,
      rejectRequired: track.rejectRequired,
    });
  }
  discharge(id: number, time: number) {
    this.exit(time);
    const stock = this.active.get(id)!;
    this.active.delete(id);
    const p = this.physical;
    this.inventory.onConveyor--;
    p.discharged++;
    if (!stock.verified) p.unverifiedDischarged++;
    if (stock.defective) {
      p.defectiveDischarged++;
      if (!stock.failed) p.escapedInspection++;
      if (stock.rejectRequired) this.controller.missedRejectionOpportunities++;
    } else p.goodDischarged++;
    this.record({
      type: "discharged",
      time,
      product: id,
      defective: stock.defective,
    });
  }
  displaced(product: number, time: number) {
    this.rejection.displaced++;
    this.inventory.onConveyor--;
    this.record({ type: "displaced", time, product, target: this.intended });
  }
  collect(product: number, time: number) {
    this.exit(time);
    const stock = this.active.get(product)!;
    this.active.delete(product);
    const p = this.physical;
    p.collected++;
    if (stock.defective) p.defectiveRejected++;
    else p.falseRejections++;
    if (this.intended === undefined || this.intended !== stock.trackingId)
      p.incorrectProductRejections++;
    this.record({ type: "collected", time, product, target: this.intended });
  }
  private observeStation(
    time: number,
    run: number,
    station: RejectStation,
    seq: RejectSequence,
    i: ControllerInputs,
    o: ControllerOutputs,
  ) {
    const inv = this.inventory,
      p = station.transfer;
    inv.inBin = station.binCount;
    inv.removed = station.removed;
    inv.beingRejected = Number(p?.phase === "pushing");
    inv.inChute = Number(!!p && !inv.beingRejected);
    const dt = time - this.motion.totalSeconds,
      usage = this.timeUse;
    if (station.servicingThisScan) usage.binService += dt;
    else if (seq.fault) usage.fault += dt;
    else {
      usage.productive += run;
      if (seq.rejecting) usage.rejectionStopped += Math.max(0, dt - run);
      else usage.operatorStopped += Math.max(0, dt - run);
    }
    const r = this.rejection;
    if (seq.rejecting) {
      this.cycleStart ??= this.motion.totalSeconds;
      r.totalSeconds += dt;
    } else if (this.cycleStart !== null) {
      if (!seq.fault || seq.fault === "Reject bin full") {
        this.closedCycles++;
        this.cycleSeconds += this.motion.totalSeconds - this.cycleStart;
      }
      this.cycleStart = null;
    }
    if (o.SV01_Extend && !this.lastCommand) {
      this.intended = seq.target?.id;
      this.awaiting = true;
      r.extensionCommands++;
      this.record({
        type: "extend command",
        time: this.motion.totalSeconds,
        target: this.intended,
      });
    }
    this.lastCommand = o.SV01_Extend;
    const pos = station.fraction;
    if (pos !== this.lastPosition) {
      const direction = Math.sign(pos - this.lastPosition);
      if (this.direction !== direction) {
        if (direction > 0) this.pneumatic.extensions++;
        else this.pneumatic.retractions++;
        this.direction = direction;
      }
      if (i.CY01_Extended && !this.reachedEnd) {
        this.reachedEnd = true;
        this.record({ type: "extended", time, target: this.intended });
      }
      if (i.CY01_Retracted && direction < 0 && this.reachedEnd) {
        this.pneumatic.completedCycles++;
        this.reachedEnd = false;
        this.record({ type: "home", time, target: this.intended });
      }
      this.lastPosition = pos;
    }
    if (i.PE04_RejectConfirmed && !this.lastBeam) {
      if (this.awaiting) {
        r.confirmedCycles++;
        this.awaiting = false;
        this.physical.confirmedRejected++;
      }
      this.record({
        type: "confirmed",
        time,
        product: p?.product.id,
        target: this.intended,
      });
    }
    this.lastBeam = i.PE04_RejectConfirmed;
    if (this.awaiting && (seq.fault || (!o.SV01_Extend && i.CY01_Retracted))) {
      r.unconfirmedCycles++;
      this.awaiting = false;
    }
  }
  scan(
    time: number,
    travel: number,
    running: boolean,
    runningPortion: number,
    tracker: ProductTracker,
    station: RejectStation,
    seq: RejectSequence,
    i: ControllerInputs,
    o: ControllerOutputs,
    result?: InspectionResult,
  ) {
    this.observeStation(time, runningPortion, station, seq, i, o);
    const m = this.motion;
    if (running !== this.running) {
      const transition = m.totalSeconds + (running ? 0 : runningPortion);
      if (running) m.starts++;
      else {
        m.stops++;
        this.accumulatedRun += transition - this.since;
      }
      this.since = transition;
      this.running = running;
      this.record({ type: running ? "started" : "stopped", time: transition });
    }
    m.totalSeconds = time;
    m.travelMetres = travel;
    const c = this.controller;
    this.tracks = tracker.active;
    const counts = tracker.counts;
    c.registered = counts.registered;
    c.rejected = counts.rejected;
    c.accepted = counts.accepted;
    c.rejectionRequests = counts.required;
    c.trackingDiscrepancies = counts.discrepancies;
    c.missedDeadlines = counts.missedDeadlines;
    if (result) this.complete(result, time);
  }
  snapshot() {
    const c = this.inspection;
    const {
      truePositives: tp,
      trueNegatives: tn,
      falsePasses: fn,
      falseFailures: fp,
    } = c;
    const valid = tp + tn + fn + fp,
      completed = c.passed + c.failed + c.error + c.noRead + c.timeout;
    const ratio = (n: number, d: number) => (d ? n / d : null);
    let awaitingInspection = 0,
      awaitingRejection = 0;
    for (const t of this.tracks) {
      if (!t.inspection || t.inspection === "Pending") awaitingInspection++;
      if (t.rejectRequired) awaitingRejection++;
    }
    const total = this.motion.totalSeconds;
    const runningSeconds = Math.min(
      total,
      this.accumulatedRun + (this.running ? total - this.since : 0),
    );
    return {
      physical: {
        peakPerMinute: this.peak,
        ...this.physical,
        remaining: this.active.size,
        awaitingInspection,
        awaitingRejection,
      },
      quality: {
        truePositives: tp,
        trueNegatives: tn,
        falsePositives: fp,
        falseNegatives: fn,
        detectionRate: ratio(tp, tp + fn),
        falseRejectionRate: ratio(fp, tn + fp),
        falseAcceptanceRate: ratio(fn, tp + fn),
        precision: ratio(tp, tp + fp),
        accuracy: ratio(tp + tn, valid),
        coverage: ratio(valid, completed),
        noReadRate: ratio(c.noRead, completed),
        timeoutRate: ratio(c.timeout, completed),
        missedDeadlineRate: ratio(
          this.controller.missedDeadlines,
          this.controller.registered,
        ),
      },
      inventory: { ...this.inventory, discharged: this.physical.discharged },
      rejection: {
        completedCycles: this.closedCycles,
        ...this.rejection,
        averageSeconds: this.closedCycles
          ? this.cycleSeconds / this.closedCycles
          : 0,
      },
      pneumatic: { ...this.pneumatic },
      timeUse: { ...this.timeUse },
      inspection: {
        ...this.inspection,
        incorrectDecisions:
          this.inspection.falsePasses + this.inspection.falseFailures,
      },
      controller: { ...this.controller },
      motion: {
        ...this.motion,
        runningSeconds,
        stationarySeconds: total - runningSeconds,
      },
      recent: this.recent.map((event) => ({ ...event })),
    };
  }
}
