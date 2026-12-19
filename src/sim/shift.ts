import { Simulation } from "./engine.ts";
import { shiftLayout, type Scenario } from "./scenario.ts";
import { finance, type Metrics } from "./finance.ts";

export function eligibility(
  m: Metrics,
  e: Scenario["external"],
  fault: string | null,
) {
  const l = e.limits,
    p = m.physical,
    i = m.inventory,
    t = m.motion.totalSeconds;
  const failures: string[] = [];
  if (t !== e.seconds) failures.push("Incomplete shift");
  if (fault) failures.push(fault);
  if (
    p.introduced !== p.discharged + p.collected + p.remaining ||
    p.remaining !== i.onConveyor + i.inChute + i.beingRejected ||
    p.collected !== i.inBin + i.removed ||
    p.discharged !== p.goodDischarged + p.defectiveDischarged ||
    p.collected !== p.defectiveRejected + p.falseRejections
  )
    failures.push("Inventory mismatch");
  if (p.defectiveDischarged > l.maxEscape * p.discharged)
    failures.push("Exceeded escape rate");
  if (p.unverifiedDischarged > l.maxUnverified)
    failures.push("Unverified dispatch");
  if ((m.quality.coverage ?? 0) < l.minCoverage || !m.inspection.inspected)
    failures.push("Insufficient inspection coverage");
  if (p.goodDischarged * 3600 < l.minGoodPerHour * e.seconds)
    failures.push("Insufficient saleable output");
  if (e.seconds - m.timeUse.productive > e.seconds * l.maxDowntime)
    failures.push("Excess downtime");
  if (
    m.controller.trackingDiscrepancies ||
    m.controller.missedDeadlines ||
    m.controller.missedRejectionOpportunities
  )
    failures.push("Unresolved tracking or rejection");
  return failures;
}

export function evaluate(s: Scenario, progress?: (fraction: number) => void) {
  s = structuredClone(s);
  const g = shiftLayout(s),
    sim = new Simulation(g),
    e = s.external,
    dt = g.stepSeconds,
    steps = e.seconds / dt;
  Object.assign(sim.production.weights, e.weights);
  const q = sim.sequence,
    station = sim.station;
  let binServices = 0,
    routines = 0,
    next = e.routineEvery,
    pausedUntil = 0,
    restart = false,
    peakQueue = 0,
    recoverySteps = 0;
  const period = Math.max(1, Math.ceil(steps / 100));
  for (let n = 0; n < steps; n++) {
    const { inputs: i, time } = sim.state;
    if (q.fault === "Reject bin full") {
      recoverySteps++;
      if (!i.Drive_Running && i.CY01_Retracted && !station.servicing) {
        if (i.PE05_BinFull) {
          if (station.empty()) binServices++;
        } else if (!q.acknowledged) sim.command("acknowledgeFault");
        else {
          sim.command("resetFault");
          restart = true;
        }
      }
    } else if (!q.fault) {
      if (restart) {
        sim.command("start");
        restart = false;
      } else if (pausedUntil) {
        if (time >= pausedUntil) {
          pausedUntil = 0;
          sim.command("start");
        }
      } else if (
        next &&
        time >= next &&
        e.routineSeconds &&
        !q.rejecting &&
        !q.target
      ) {
        sim.command("stop");
        pausedUntil = time + e.routineSeconds;
        next += e.routineEvery;
        routines++;
      }
    }
    sim.runFor(dt);
    peakQueue = Math.max(peakQueue, sim.inspection.edge?.queued ?? 0);
    if (progress && (n + 1) % period === 0) progress((n + 1) / steps);
  }
  const { recent, ...m } = sim.measurements.snapshot();
  const p = m.physical,
    h = e.seconds / 3600;
  const failures = eligibility(m, e, q.fault);
  const recoverySeconds = recoverySteps * dt;
  return {
    scenario: s,
    engine: "1I.1",
    controller: g.rejectNoRead
      ? "local-reject-unreadable"
      : "local-stop-unreadable",
    provider: "simulated-v1",
    financialVersion: 1,
    metrics: m,
    failures,
    eligible: !failures.length,
    fault: q.fault,
    performance: {
      binServices,
      routines,
      recoverySeconds,
      peakQueue,
      dropped: sim.inspection.edge?.dropped ?? 0,
      processedHourly: (p.discharged + p.collected) / h,
      goodHourly: p.goodDischarged / h,
      goodPerMinute: p.goodDischarged / (60 * h),
      incoming: p.defectiveIntroduced / (p.introduced || 1),
      escape: p.defectiveDischarged / (p.discharged || 1),
      rejectSuccess: m.rejection.extensionCommands
        ? p.collected / m.rejection.extensionCommands
        : null,
      downtime: e.seconds - m.timeUse.productive,
      restarts: m.motion.starts,
      starts: m.motion.starts + 1,
    },
    money: finance(m, recoverySeconds, s.operating.hardware, s.financial),
  };
}
export type Result = ReturnType<typeof evaluate>;
