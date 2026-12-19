import { investment } from "./finance.ts";
import type { Result } from "./shift.ts";
export function rows(r: Result) {
  const { metrics: m, performance: t, money: f } = r,
    p = m.physical;
  return {
    Saleable: p.goodDischarged,
    "Processed/h": t.processedHourly,
    "Correct rejects": p.defectiveRejected,
    "False rejects": p.falseRejections,
    Escapes: p.defectiveDischarged,
    Timeouts: m.inspection.timeout,
    "Peak queue": t.peakQueue,
    "Downtime s": t.downtime,
    "Reject avg s": m.rejection.averageSeconds,
    Restarts: t.restarts,
    Extensions: m.pneumatic.extensions,
    "Gross £": f.gross,
    "Waste £": f.waste,
    "Quality £": f.quality,
    "Restart £": f.conveyor,
    "Cylinder £": f.pneumatic,
    "Recovery £": f.labour,
    "Operating £": f.operating,
    "Net £": f.net,
  };
}
export function compare(base: Result, proposal: Result) {
  const b = base.scenario,
    p = proposal.scenario;
  if (
    JSON.stringify([
      b.external,
      b.financial,
      b.version,
      base.engine,
      base.controller,
      base.provider,
      base.financialVersion,
    ]) !==
    JSON.stringify([
      p.external,
      p.financial,
      p.version,
      proposal.engine,
      proposal.controller,
      proposal.provider,
      proposal.financialVersion,
    ])
  )
    throw Error("Mismatched evaluation conditions");
  const a = rows(base),
    z = rows(proposal);
  const changes = (Object.keys(a) as Array<keyof typeof a>).map((key) => {
    const delta = z[key] - a[key];
    return {
      key,
      baseline: a[key],
      proposed: z[key],
      delta,
      percent: a[key] ? (100 * delta) / Math.abs(a[key]) : null,
    };
  });
  const sameMachine = JSON.stringify(b.fixed) === JSON.stringify(p.fixed);
  const drivers = Object.fromEntries(
    changes
      .filter((r) => r.key.endsWith("£") && r.key !== "Net £")
      .map((r) => [r.key, r.key === "Gross £" ? r.delta : -r.delta]),
  );
  return {
    changes,
    drivers,
    investment: investment(
      base.money,
      proposal.money,
      b.financial.annualShifts,
    ),
    sameMachine,
    eligible: base.eligible && proposal.eligible && sameMachine,
  };
}
