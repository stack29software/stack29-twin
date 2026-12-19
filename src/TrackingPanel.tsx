import { useEffect, useState } from "react";
import type { Runtime } from "./runtime";
import { TrackingComparison } from "./sim/comparison";
import { overlayNames } from "./model/trackingOverlay";

const keys = Object.keys(overlayNames) as (keyof typeof overlayNames)[];
const mm = (x: number) => (x * 1000).toFixed(2);
const value = (name: string, v: string | number | null | undefined) => (
  <div className="reading">
    <span>{name}</span>
    <output>{v ?? "—"}</output>
  </div>
);

export function TrackingPanel({
  runtime,
  redraw,
}: {
  runtime: Runtime;
  redraw: () => void;
}) {
  const { sim, overlays } = runtime;
  const { encoder: e, tracking: tracker, comparison, config } = sim;
  const { active, counts: c, history } = tracker;
  const [selected, select] = useState<number | null>(null);
  useEffect(() => {
    sim.comparison ??= new TrackingComparison();
    return () => {
      for (const key of keys) overlays[key] = false;
      runtime.refresh();
    };
  }, [runtime, sim, overlays]);
  const t =
    active.find((r) => r.id === selected) ??
    history.find((r) => r.id === selected) ??
    active[0] ??
    history[0];
  const pair = t && comparison?.read(t.id);
  return (
    <section className="tracking">
      <h2>
        Encoder & tracking <span>{e.valid ? "Valid" : "Invalid"}</span>
      </h2>
      {value("ENC-01 count / Δ", e.count + " / " + e.delta)}
      {value(
        "Counts/rev · mm/count",
        config.encoder.countsPerRev +
          " · " +
          (config.encoder.metresPerCount * 1000).toFixed(5),
      )}
      {value(
        "Speed · direction",
        e.speed.toFixed(3) +
          " m/s · " +
          (e.direction > 0 ? "+" : e.direction < 0 ? "−" : "Still"),
      )}
      {value("Measured travel", e.distance.toFixed(4) + " m")}
      {value("Braking distance", mm(tracker.braking) + " mm")}
      <details open>
        <summary>Active tracks · {active.length}</summary>
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>X mm</th>
              <th>Vision</th>
              <th>Reject</th>
              <th>Left mm</th>
            </tr>
          </thead>
          {active.map((r) => (
            <tbody key={r.id} className={t === r ? "chosen" : ""}>
              <tr>
                <td>
                  <button aria-pressed={t === r} onClick={() => select(r.id)}>
                    {r.id}
                  </button>
                </td>
                <td>{Math.round(r.centre * 1000)}</td>
                <td>{r.inspection ?? "—"}</td>
                <td>{r.rejectRequired ? "Yes" : "—"}</td>
                <td>{Math.round(r.remaining * 1000)}</td>
              </tr>
              <tr>
                <td colSpan={5}>{r.stage}</td>
              </tr>
            </tbody>
          ))}
        </table>
      </details>
      <details>
        <summary>Record {t ? "· TR-" + t.id : ""}</summary>
        <select
          className="wide"
          aria-label="Tracking record"
          value={t?.id ?? ""}
          onChange={(event) => select(Number(event.target.value))}
        >
          {[...active, ...history].map((r) => (
            <option key={r.id} value={r.id}>
              TR-{r.id} · {r.completion ?? r.stage}
            </option>
          ))}
        </select>
        {t && (
          <>
            {value(
              "Recipe · entry time",
              t.recipeId + " · " + t.entryTime.toFixed(2) + " s",
            )}
            {value("PE-01 count", t.entryCount)}
            {value("PE-03 count", t.triggerCount)}
            {value("Camera count", t.acquisitionCount)}
            {value(
              "Request / result",
              (t.requestId ?? "—") + " / " + (t.inspection ?? "—"),
            )}
            {value("Detected defect", t.defect)}
            {value("Target count", t.rejectionCount)}
            {value("Stop initiation count", t.stopCount)}
            {value("Stop initiation X", mm(t.stopPosition) + " mm")}
            {value("Decision deadline X", mm(t.decisionPosition) + " mm")}
            {value("Predicted stop error", mm(t.predictedError) + " mm")}
            {value(
              "Stop due · time / count",
              t.stopDue &&
                t.stopDue.time.toFixed(2) + " s / " + t.stopDue.count,
            )}
            {value("Expected PE-02 count", t.outfeedCount)}
            {value(
              "Sensor error",
              t.error === null ? null : mm(t.error) + " mm",
            )}
            {value("Estimated centre", mm(t.centre) + " mm")}
            {value("Actual centre", pair && mm(pair.actual) + " mm")}
            {value("Estimate − actual", pair && mm(pair.error) + " mm")}
            {t.problem && <small>{t.problem}</small>}
          </>
        )}
        {value("Max observed error", mm(comparison?.maximum ?? 0) + " mm")}
        <small>Actual positions are diagnostic only.</small>
      </details>
      <details>
        <summary>Reconciliation · {c.discrepancies} discrepancies</summary>
        {value("Registered / inspected", c.registered + " / " + c.inspected)}
        {value("Passed / failed", c.passed + " / " + c.failed)}
        {value("Rejection required", c.required)}
        {value("Accepted / rejected", c.accepted + " / " + c.rejected)}
        {value("Unrejected defects", c.unrejected)}
        {value("Unresolved / startup", c.unresolved + " / " + c.startup)}
        {tracker.issues.map((item, j) => (
          <div key={j}>
            {item.time.toFixed(2)} s · {item.id ?? "—"} · {item.reason}
          </div>
        ))}
        <button
          className="wide"
          disabled={!!active.length || sim.state.mechanical.running}
          onClick={() => {
            sim.resetEncoder();
            redraw();
          }}
        >
          Zero encoder · stopped & empty
        </button>
      </details>
      <details>
        <summary>Tracking overlays</summary>
        {keys.map((key) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={overlays[key]}
              onChange={(event) => {
                overlays[key] = event.target.checked;
                runtime.refresh();
                redraw();
              }}
            />
            {overlayNames[key]}
          </label>
        ))}
      </details>
    </section>
  );
}
