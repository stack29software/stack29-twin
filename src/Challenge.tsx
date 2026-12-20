import { useEffect, useRef, useState } from "react";
import type { Simulation } from "./sim/engine";
import { scenario, baseline } from "./sim/scenario";
import type { Result } from "./sim/shift";
import { compare } from "./sim/compare";
import "./challenge.css";

const pounds = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
});
const money = (p: number) => pounds.format(p / 100);
const count = (n: number) => n.toLocaleString("en-GB");
const pct = (n: number) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: 2 }) + "%";
type Page = "brief" | "running" | "results" | "error" | "closed";

function Results({ standard, run }: { standard: Result; run: Result }) {
  const comparison = compare(standard, run);
  const net = comparison.changes.find((r) => r.key === "Net £")!;
  const o = run.scenario.operating;
  const rows: [string, (r: Result) => string][] = [
    ["Net contribution", (r) => money(r.money.net)],
    ["Saleable packs", (r) => count(r.metrics.physical.goodDischarged)],
    ["Rejected packs", (r) => count(r.metrics.physical.collected)],
    ["Escaped defects", (r) => count(r.metrics.physical.defectiveDischarged)],
    ["Downtime", (r) => (r.performance.downtime / 60).toFixed(1) + " min"],
    ["Quality cost", (r) => money(r.money.quality)],
  ];
  return (
    <>
      <h2 id="challenge-title">
        {!comparison.eligible
          ? "Operating limits missed"
          : net.delta > 0
            ? "You beat the standard"
            : net.delta < 0
              ? "Below the standard"
              : "Standard matched"}
      </h2>
      <div
        className="score"
        data-tone={
          !comparison.eligible || net.delta < 0
            ? "low"
            : net.delta > 0
              ? "high"
              : "even"
        }
      >
        <strong>
          {net.percent === null
            ? "—"
            : (net.delta > 0 ? "+" : "") + pct(net.percent)}
        </strong>
        <span>
          Net contribution
          <br />
          {net.delta === 0
            ? "No change"
            : money(Math.abs(net.delta)) +
              (net.delta > 0 ? " more" : " less")}{" "}
          per shift
        </span>
      </div>
      {!comparison.eligible && (
        <p role="alert">
          Attempt ineligible.{" "}
          {[...standard.failures, ...run.failures].join(" · ")}.
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>8-hour shift</th>
            <th>Standard</th>
            <th>Your settings</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, format]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{format(standard)}</td>
              <td>{format(run)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="detail">
        {o.sku} · {+o.hz.toFixed(2)} Hz · {o.feedSeconds} s feed · {o.profile} ·{" "}
        {pct(o.sensitivity * 100)} sensitivity ·{" "}
        {+(o.exposureSeconds * 1000).toFixed(3)} ms exposure
      </p>
      <small>
        Simulated contribution uses illustrative costs. Both shifts use the same
        incoming conditions.
      </small>
    </>
  );
}
export function Challenge({
  sim,
  edit,
}: {
  sim: Simulation;
  edit: () => void;
}) {
  const [page, show] = useState<Page>("brief");
  const [result, save] = useState<Result>();
  const standard = useRef<Result | null>(null);
  const [progress, update] = useState(0);
  const [error, report] = useState("");
  const worker = useRef<Worker | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const visible = page !== "closed";
  useEffect(() => {
    const el = dialog.current!;
    if (visible) el.showModal();
    return () => el.close();
  }, [visible]);
  useEffect(() => () => worker.current?.terminate(), []);
  function stop() {
    worker.current?.terminate();
    worker.current = null;
  }
  function close() {
    stop();
    show("closed");
  }
  function fail(message: string) {
    stop();
    report(message);
    show("error");
  }
  function start() {
    if (sim.staged)
      return fail(
        "A recipe change is queued. Finish clearing the line or cancel the change in Recipes before running.",
      );
    const proposed = scenario(
      "Current settings",
      baseline.external.seconds,
      baseline.external.seed,
      sim,
    );
    const cached = !!standard.current;
    update(cached ? 50 : 0);
    show("running");
    try {
      const w = new Worker(new URL("./shift.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.current = w;
      w.onerror = () => {
        if (worker.current === w)
          fail("Could not run the shift. Close this window and try again.");
      };
      w.onmessage = ({ data }) => {
        if (worker.current !== w) return;
        if (data.error) return fail(data.error.replace(/^Error: /, ""));
        if (!data.result) {
          update((standard.current ? 50 : 0) + Math.floor(data.progress * 50));
          return;
        }
        if (!standard.current) {
          standard.current = data.result;
          update(50);
          w.postMessage(proposed);
        } else {
          save(data.result);
          stop();
          show("results");
        }
      };
      w.postMessage(cached ? proposed : scenario("Baseline"));
    } catch {
      fail("Unable to start the simulation worker. Please reload the page.");
    }
  }
  return (
    <div className="challenge">
      <div className="challengeBar surface">
        <button onClick={() => show("brief")}>Brief</button>
        {result && <button onClick={() => show("results")}>Last result</button>}
        <button className="go" onClick={start}>
          <svg aria-hidden width="12" height="14" viewBox="0 0 12 14">
            <path fill="currentColor" d="M1 1v12l10-6z" />
          </svg>
          Run simulation
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="challenge-title"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className="challengeTop">
          <span>IC-01</span> Production challenge
          {page !== "brief" && (
            <button
              aria-label={
                page === "running" ? "Cancel simulation" : "Close challenge"
              }
              onClick={close}
            >
              ×
            </button>
          )}
        </div>
        <div className="challengeBody" aria-live="polite">
          {page === "brief" && (
            <>
              <h2 id="challenge-title">Can you beat the standard shift?</h2>
              <p>
                Run this inspection cell for eight simulated hours. Your goal is
                to earn more per shift while meeting the production and quality
                limits.
              </p>
              <div className="economics">
                <div>
                  <b>+{money(baseline.financial.good)}</b>Good pack shipped
                </div>
                <div>
                  <b>−{money(baseline.financial.discard)}</b>Pack discarded
                </div>
                <div>
                  <b>−{money(baseline.financial.escape)}</b>Defect shipped
                </div>
              </div>
              <p>
                Choose <b>Open HMI</b> in the camera dropdown, then open{" "}
                <b>Recipes</b> to tune belt speed, feed interval and
                inspection sensitivity. Select <b>Apply</b>, then{" "}
                <b>Return to 3D</b> and <b>Run simulation</b>.
              </p>
              <details>
                <summary>How the challenge is scored</summary>
                <p>
                  We compare net contribution against the standard settings
                  using the same 2% incoming defect probability. Costs include
                  waste, escaped defects, maintenance and recovery labour.
                </p>
                <p>
                  Ship at least 1,200 good packs per hour. Keep defects at or
                  below 0.5% of shipments, inspection coverage at 98% or higher
                  and downtime at or below 25%. No unverified shipments, open
                  faults or inventory discrepancies are allowed.
                </p>
              </details>
            </>
          )}
          {page === "running" && (
            <>
              <h2 id="challenge-title">
                {progress < 50
                  ? "Running the standard shift"
                  : "Testing your settings"}
              </h2>
              <progress
                max="100"
                value={progress}
                aria-label="Simulation progress"
              />
              <p>{progress}% complete · Comparing two eight-hour shifts</p>
            </>
          )}
          {page === "results" && result && standard.current && (
            <Results standard={standard.current} run={result} />
          )}
          {page === "error" && (
            <>
              <h2 id="challenge-title">Check your settings</h2>
              <p role="alert">{error}</p>
            </>
          )}
        </div>
        <div className="challengeActions">
          <button
            className={page === "brief" ? "go" : undefined}
            onClick={close}
          >
            {page === "running"
              ? "Cancel"
              : page === "brief"
                ? "Close"
                : "Return to 3D"}
          </button>
          {(page === "results" || page === "error") && (
            <button
              className="go"
              onClick={() => {
                close();
                edit();
              }}
            >
              Adjust settings <span aria-hidden>→</span>
            </button>
          )}
        </div>
      </dialog>
    </div>
  );
}
