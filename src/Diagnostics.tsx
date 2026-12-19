import { TrackingPanel } from "./TrackingPanel";
import { useEffect, useReducer, useState, type ReactNode } from "react";
import { defects, type Defect, type Condition } from "./sim/quality";
import { views, type View, type Runtime } from "./runtime";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="reading">
      <span>{label}</span>
      <output>{children}</output>
    </div>
  );
}

export function Diagnostics({
  runtime,
  stats,
}: {
  runtime: Runtime;
  stats: (node: HTMLPreElement | null) => void;
}) {
  const [, redraw] = useReducer((n) => n + 1, 0);
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState(false);
  const [defect, setDefect] = useState<Defect>(defects[0]);
  const [inserted, setInserted] = useState("");
  const inspection = runtime.sim.inspection,
    production = runtime.sim.production;
  const recipe = production.recipe;
  const recent = inspection.history[0],
    counts = inspection.counts;
  const shot = runtime.captured;
  const pictured = shot && inspection.history.find((v) => v.id === shot.id);
  function generate(condition: Condition) {
    production.next = condition;
    const ok = sim.introduce();
    setInserted(ok ? "PK-" + s.products.at(-1)!.id + " · " + condition : "");
  }
  useEffect(() => {
    const timer = window.setInterval(redraw, 200);
    return () => clearInterval(timer);
  }, []);
  const sim = runtime.sim,
    s = sim.state,
    m = s.mechanical,
    d = sim.config,
    i = s.inputs,
    o = s.outputs;
  const { sequence: seq, station } = sim,
    target = seq.target;
  const { physical, timeUse, rejection } = sim.measurements.snapshot();
  const mm = (m?: number) =>
    m === undefined ? "—" : (m * 1000).toFixed(1) + " mm";
  const yes = (b: boolean) => (b ? "Yes" : "No");
  function run(action: () => unknown) {
    action();
    runtime.refresh();
    redraw();
  }
  return (
    <aside aria-label="Development diagnostics" className="diagnostics">
      <div className="diagHeading">
        <strong>Local simulated controller</strong>
        <span>{s.mode}</span>
      </div>
      <section>
        <h2>Cell preview</h2>
        <label>
          View
          <select
            value={runtime.view}
            onChange={(e) =>
              run(() => runtime.preset?.(e.target.value as View))
            }
          >
            {views.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          CY-01
          <select
            value={runtime.extended ? "Extended" : "Live"}
            onChange={(e) =>
              run(() => {
                runtime.extended = e.target.value === "Extended";
                if (runtime.extended) sim.pause();
              })
            }
          >
            <option>Live</option>
            <option>Extended</option>
          </select>
        </label>
        {(runtime.extended || runtime.sample) && (
          <small>Static preview · Resume to restore live products</small>
        )}
      </section>
      <section>
        <h2>
          Rejection <span>{seq.state}</span>
        </h2>
        <Row label="Target / centre">
          {target ? "TR-" + target.id + " · " + mm(target.centre) : "—"}
        </Row>
        <Row label="Remaining / braking">
          {mm(target?.remaining)} / {mm(sim.tracking.braking)}
        </Row>
        <Row label="Stop error">{mm(seq.stopError ?? undefined)}</Row>
        <Row label="CY-01 / valve">
          {(station.fraction * 100).toFixed(1)}% ·{" "}
          {o.SV01_Extend ? "Extend" : "Return"}
        </Row>
        <Row label="Home / extended">
          {yes(i.CY01_Retracted)} / {yes(i.CY01_Extended)}
        </Row>
        <Row label="PE-04 / pressure">
          {yes(i.PE04_RejectConfirmed)} / {yes(i.PS01_PressureAvailable)}
        </Row>
        <Row label="Reject bin">
          {station.binCount} / {d.binCapacity}
          {station.servicing ? " · Emptying" : station.full ? " · Full" : ""}
        </Row>
        <Row label="Cycle / stopped">
          {seq.duration.toFixed(2)} s / {timeUse.rejectionStopped.toFixed(2)} s
        </Row>
        <Row label="Confirmed / false / escaped">
          {rejection.confirmedCycles} / {physical.falseRejections} /{" "}
          {physical.defectiveDischarged}
        </Row>
        <Row label="Fault">
          <b className={seq.fault ? "occupied" : ""}>{seq.fault ?? "None"}</b>
        </Row>
        {seq.fault && (
          <small>
            {seq.acknowledged
              ? "Acknowledged. Clear the condition, reset, then Start."
              : "Acknowledge before resetting."}{" "}
            Uncertain inventory requires Reset simulation.
          </small>
        )}
        <div className="diagButtons">
          <button
            disabled={!!production.next}
            onClick={() => run(() => generate(defect))}
          >
            Next defect
          </button>
          <button
            disabled={!!production.next}
            onClick={() =>
              run(() => {
                production.consecutive = 3;
                generate(defect);
              })
            }
          >
            3 consecutive
          </button>
          <button
            disabled={
              !station.binCount ||
              station.servicing ||
              !!station.transfer ||
              station.fraction > 0
            }
            onClick={() => run(() => station.empty())}
          >
            Empty bin
          </button>
        </div>
        <details>
          <summary>Simulated faults</summary>
          {(
            [
              ["pressure", "Air available"],
              ["guardClosed", "Guard closed"],
              ["maskConfirmation", "Mask PE-04"],
              ["stuck", "Freeze cylinder"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={station[key]}
                onChange={(e) => run(() => (station[key] = e.target.checked))}
              />
              {label}
            </label>
          ))}
        </details>
        <div className="diagButtons">
          <button
            disabled={!seq.fault || seq.acknowledged}
            onClick={() => run(() => sim.command("acknowledgeFault"))}
          >
            Acknowledge
          </button>
          <button
            disabled={!seq.acknowledged}
            onClick={() => run(() => sim.command("resetFault"))}
          >
            Reset fault
          </button>
        </div>
      </section>
      <TrackingPanel runtime={runtime} redraw={redraw} />
      <section className="inspection">
        <h2>
          Inspection <span>Simulated</span>
        </h2>
        <label>
          Recipe
          <select
            value={recipe.expected.variant}
            onChange={(e) =>
              run(() => {
                runtime.changeRecipe(d.skus[e.target.selectedIndex].variant);
                setInserted("");
              })
            }
          >
            {d.skus.map((p) => (
              <option key={p.sku} value={p.variant}>
                {p.sku} · {p.variant}
              </option>
            ))}
          </select>
        </label>
        <small>Changing recipe restarts the run.</small>
        <label>
          <input
            type="checkbox"
            checked={preview}
            onChange={(e) => setPreview(e.target.checked)}
          />
          Camera preview
        </label>
        {preview && (
          <figure>
            <canvas
              ref={runtime.setPreview}
              width={640}
              height={480}
              aria-label="Latest CAM-01 acquisition"
            />
            <figcaption>
              {shot
                ? "CAM-01 · #" +
                  shot.id +
                  " · " +
                  shot.productRef +
                  " · " +
                  (pictured?.status ?? "Pending")
                : "Waiting for the next acquisition"}
            </figcaption>
          </figure>
        )}
        <Row label="Last acquisition">
          {inspection.latest
            ? "#" + inspection.latest.id + " · " + inspection.latest.productRef
            : "—"}
        </Row>
        <Row label="Latest result">
          {recent
            ? "#" +
              recent.id +
              " · " +
              recent.productRef +
              " · " +
              recent.status
            : inspection.latest
              ? "#" + inspection.latest.id + " · Pending"
              : "—"}
        </Row>
        <Row label="Detected">{recent?.defect ?? "—"}</Row>
        <Row label="Processing">
          {recent ? recent.processingMs + " ms" : "—"}
        </Row>
        {recent && recent.status !== "Pass" && (
          <small>
            {recent.expected} → {recent.observed}
          </small>
        )}
        <Row label="Total / pending">
          {inspection.total} / {inspection.busy}
        </Row>
        <Row label="Passed / failed">
          {counts.Pass} / {counts.Fail}
        </Row>
        <Row label="No read / timeout / error">
          {counts["No read"]} / {counts.Timeout} / {counts.Error}
        </Row>
        <Row label="Failed / completed">
          {inspection.failurePercent.toFixed(1)}%
        </Row>
        <details>
          <summary>Recent results · {inspection.history.length} / 20</summary>
          {inspection.history.map((v) => (
            <div key={v.id} className="eye">
              <Row label={"#" + v.id + " · " + v.productRef}>
                {v.status} · {v.processingMs} ms
              </Row>
              <small>
                {v.defect ?? v.observed}
                {v.defect ? " · " + v.expected + " → " + v.observed : ""}
              </small>
            </div>
          ))}
        </details>
        <label>
          <input
            type="checkbox"
            checked={production.random}
            onChange={(e) => run(() => (production.random = e.target.checked))}
          />
          Random defects
        </label>
        <label className="reading">
          Defect rate{" "}
          <output>{Math.round(production.probability * 100)}%</output>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(production.probability * 100)}
            disabled={!production.random}
            onChange={(e) =>
              run(() => (production.probability = e.target.valueAsNumber / 100))
            }
          />
        </label>
        <label>
          Next defect
          <select
            value={defect}
            onChange={(e) => setDefect(e.target.value as Defect)}
          >
            {defects.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <div className="diagButtons">
          <button
            disabled={!!production.next}
            onClick={() => run(() => generate(defect))}
          >
            Add defective
          </button>
          <button
            disabled={!!production.next}
            onClick={() => run(() => generate("Good"))}
          >
            Add good
          </button>
        </div>
        <small role="status">
          {production.next
            ? "Queued for next feed · " + production.next
            : inserted}
        </small>
        <label className="reading">
          Latency <output>{inspection.latencyMs} ms</output>
          <input
            type="range"
            min={0}
            max={4000}
            step={10}
            value={inspection.latencyMs}
            onChange={(e) =>
              run(() => (inspection.latencyMs = e.target.valueAsNumber))
            }
          />
        </label>
        <button
          className="wide"
          onClick={() =>
            run(() => {
              inspection.resetStats();
              runtime.clearImage();
            })
          }
        >
          Reset inspection statistics
        </button>
      </section>
      <section>
        <h2>Machine commands</h2>
        <div className="diagButtons">
          <button onClick={() => run(() => sim.command("start"))}>Start</button>
          <button onClick={() => run(() => sim.command("stop"))}>Stop</button>
          <button onClick={() => run(() => sim.command("reset"))}>
            Reset controller
          </button>
        </div>
        <label className="reading">
          Requested speed <output>{sim.requests.speed.toFixed(3)} m/s</output>
          <input
            aria-label="Requested speed"
            type="range"
            min="0"
            max={d.maxSpeed}
            step="any"
            value={sim.requests.speed}
            onChange={(e) => run(() => sim.setSpeed(e.target.valueAsNumber))}
          />
        </label>
        {sim.requests.command && sim.status !== "Running" && (
          <small>Pending {sim.requests.command} on next scan</small>
        )}
        <Row label="Commanded speed">
          {o.Drive_SpeedReference.toFixed(3)} m/s
        </Row>
        <Row label="Enabled / Ready / Running">
          {yes(o.Drive_Enable)} / {yes(i.Drive_Ready)} / {yes(i.Drive_Running)}
        </Row>
      </section>
      <section>
        <h2>
          Simulation <span>{sim.status}</span>
        </h2>
        <div className="diagButtons">
          <button
            onClick={() =>
              run(() =>
                sim.status === "Paused"
                  ? (runtime.clearPreview(), sim.resume())
                  : sim.pause(),
              )
            }
          >
            {sim.status === "Paused" ? "Resume" : "Pause"}
          </button>
          <button
            onClick={() =>
              run(() => {
                runtime.clearPreview();
                sim.step();
              })
            }
          >
            Step
          </button>
          <select
            aria-label="Simulation speed"
            value={sim.multiplier}
            onChange={(e) =>
              run(() => sim.setMultiplier(Number(e.target.value)))
            }
          >
            {[0.25, 0.5, 1].map((n) => (
              <option key={n} value={n}>
                {n}×
              </option>
            ))}
          </select>
        </div>
        <Row label="Elapsed / step">
          {s.time.toFixed(2)} s / {d.stepSeconds * 1000} ms
        </Row>
        <Row label="Mean execution">
          {runtime.microseconds.toFixed(2)} µs/scan
        </Row>
        <label>
          <input
            type="checkbox"
            checked={runtime.beams}
            onChange={(e) => run(() => (runtime.beams = e.target.checked))}
          />{" "}
          Show beams and carton bounds
        </label>
        <button
          className="wide"
          onClick={() =>
            run(() => {
              runtime.reset();
              setInserted("");
              setNotice("");
            })
          }
        >
          Reset simulation
        </button>
      </section>
      <section>
        <h2>Mechanics</h2>
        <Row label="Belt speed">{m.speed.toFixed(3)} m/s</Row>
        <Row label="Belt travel">{m.travel.toFixed(3)} m</Row>
        <Row label="Acceleration">{m.acceleration.toFixed(3)} m/s²</Row>
        <Row label="Motor">{m.motorRPM.toFixed(1)} rpm</Row>
        <Row label="Gearbox / drive roller">
          {m.gearboxRPM.toFixed(2)} / {m.driveRPM.toFixed(2)} rpm
        </Row>
      </section>
      <section>
        <h2>Photoeyes</h2>
        {s.sensors.map((eye, j) => (
          <div key={j} className="eye">
            <Row label={"PE-0" + (j + 1)}>
              <b className={eye.detected ? "occupied" : ""}>
                {eye.detected ? "Detected" : "Clear"}
              </b>{" "}
              · {eye.count} rises
            </Row>
            <Row label="Active / last rise">
              {eye.duration.toFixed(2)} s /{" "}
              {eye.lastActivation === null
                ? "—"
                : eye.lastActivation.toFixed(2) + " s"}
            </Row>
          </div>
        ))}
      </section>
      <section>
        <h2>Production</h2>
        <Row label="In / out / active">
          {s.introduced} / {s.discharged} / {s.active}
        </Row>
        <Row label="Physically rejected">{s.rejected}</Row>
        <Row label="Feed interval">{d.feedSeconds.toFixed(2)} s</Row>
        <Row label="Throughput">{s.perMinute.toFixed(1)} cartons/min</Row>
        <details>
          <summary>Active cartons · centre X / gap</summary>
          {s.products.map((p) => (
            <Row key={p.id} label={"PK-" + String(p.id).padStart(2, "0")}>
              {p.x.toFixed(3)} m /{" "}
              {p.gap === null ? "—" : p.gap.toFixed(3) + " m"}
            </Row>
          ))}
        </details>
        <label>
          <input
            type="checkbox"
            checked={sim.automatic}
            onChange={(e) => run(() => (sim.automatic = e.target.checked))}
          />{" "}
          Automatic feed
        </label>
        <div className="diagButtons">
          <button
            onClick={() =>
              run(() =>
                setNotice(
                  sim.introduce() ? "Carton added" : "No space at infeed",
                ),
              )
            }
          >
            Add carton
          </button>
          <button
            onClick={() =>
              run(() => {
                sim.resetCounts();
                setNotice("Counts reset");
              })
            }
          >
            Reset counters
          </button>
        </div>
        <small role="status">{notice}</small>
      </section>
      <section>
        <h2>Rendering</h2>
        <pre ref={stats} className="stats">
          Idle
        </pre>
      </section>
    </aside>
  );
}
