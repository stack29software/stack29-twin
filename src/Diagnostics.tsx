import { useEffect, useReducer, useState, type ReactNode } from "react";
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
          Pack
          <select
            value={runtime.variant}
            onChange={(e) =>
              run(
                () =>
                  (runtime.variant = d.skus[e.target.selectedIndex].variant),
              )
            }
          >
            {d.skus.map((p) => (
              <option key={p.sku} value={p.variant}>
                {p.sku} · {p.variant}
              </option>
            ))}
          </select>
        </label>
        <label>
          CY-01
          <select
            value={runtime.extended ? "Extended" : "Retracted"}
            onChange={(e) =>
              run(() => {
                runtime.extended = e.target.value === "Extended";
                if (runtime.extended) sim.pause();
              })
            }
          >
            <option>Retracted</option>
            <option>Extended</option>
          </select>
        </label>
        {(runtime.extended || runtime.sample) && (
          <small>Static preview · Resume to restore live products</small>
        )}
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
