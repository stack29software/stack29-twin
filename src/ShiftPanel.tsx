import { memo, useEffect, useRef, useState } from "react";
import type { Simulation } from "./sim/engine";
import { presets, scenario, baseline } from "./sim/scenario";
import { compare, rows } from "./sim/compare";
import type { Result } from "./sim/shift";

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const gbp = (p: number) => "£" + (p / 100).toFixed(2);
const display = (key: string, value?: number) =>
  value === undefined
    ? "—"
    : key.endsWith("£")
      ? (value / 100).toFixed(2)
      : Number(value.toFixed(3));
type Preset = (typeof presets)[number];
type Completed = Result & { ms: number };
export const ShiftPanel = memo(function ShiftPanel({
  sim,
}: {
  sim: Simulation;
}) {
  const [seconds, duration] = useState(28800),
    [seed, choose] = useState(baseline.external.seed),
    [preset, select] = useState<Preset>("Current settings");
  const [base, setBase] = useState<Completed>(),
    [proposal, setProposal] = useState<Completed>();
  const [status, report] = useState(""),
    [busy, setBusy] = useState(false);
  const ref = useRef<Worker | null>(null);
  function stop() {
    ref.current?.terminate();
    ref.current = null;
    setBusy(false);
  }
  useEffect(() => () => ref.current?.terminate(), []);
  function clear() {
    setBase(undefined);
    setProposal(undefined);
    report("");
  }
  function run(isBase: boolean) {
    const config = scenario(isBase ? "Baseline" : preset, seconds, seed, sim);
    try {
      const worker = new Worker(new URL("./shift.worker.ts", import.meta.url), {
        type: "module",
      });
      ref.current = worker;
      setBusy(true);
      report("Running · 0%");
      if (isBase) setBase(undefined);
      else setProposal(undefined);
      worker.onerror = (e) => {
        if (ref.current === worker) {
          stop();
          report(e.message || "Worker failed");
        }
      };
      worker.onmessage = ({ data }) => {
        if (ref.current !== worker) return;
        if (data.error) {
          stop();
          report(data.error);
          return;
        }
        if (data.result) {
          (isBase ? setBase : setProposal)({ ...data.result, ms: data.ms });
          stop();
          report("Completed");
        } else
          report(
            Math.round(data.progress * 100) +
              "% · " +
              (data.ms / 1000).toFixed(2) +
              " s",
          );
      };
      worker.postMessage(config);
    } catch (error) {
      stop();
      report(String(error));
    }
  }
  const comparison = base && proposal ? compare(base, proposal) : undefined;
  const a = base && rows(base),
    b = proposal && rows(proposal),
    v = comparison?.investment;
  return (
    <section className="shift">
      <details>
        <summary>Shift evaluation · GBP</summary>
        <label>
          Duration
          <select
            disabled={busy}
            value={seconds}
            onChange={(e) => {
              duration(+e.target.value);
              clear();
            }}
          >
            {[60, 600, 3600, 28800].map((n, i) => (
              <option key={n} value={n}>
                {["1 minute", "10 minutes", "1 hour", "8 hours"][i]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Seed
          <select
            disabled={busy}
            value={seed}
            onChange={(e) => {
              choose(+e.target.value);
              clear();
            }}
          >
            {[2901, 417, 9187].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Proposal
          <select
            disabled={busy}
            value={preset}
            onChange={(e) => {
              select(e.target.value as Preset);
              setProposal(undefined);
              report("");
            }}
          >
            {presets.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <small>
          Current settings copies operating controls only. Both runs use shift
          conditions. Restore affects this panel only.
        </small>
        <div className="diagButtons">
          <button disabled={busy} onClick={() => run(true)}>
            Run baseline
          </button>
          <button disabled={busy} onClick={() => run(false)}>
            {preset === "Current settings" ? "Run current" : "Run proposal"}
          </button>
          <button
            disabled={!busy}
            onClick={() => {
              stop();
              report("Cancelled");
            }}
          >
            Cancel
          </button>
          <button
            disabled={busy}
            onClick={() => {
              clear();
              duration(28800);
              choose(baseline.external.seed);
              select("Baseline");
            }}
          >
            Restore baseline
          </button>
        </div>
        <output aria-live="polite">{status}</output>
        {[base, proposal].map(
          (r, i) =>
            r && (
              <p key={i}>
                {i ? "Proposal" : "Baseline"} · {r.scenario.name} ·{" "}
                {(r.ms / 1000).toFixed(3)} s<br />
                <strong>{r.eligible ? "Eligible" : "Ineligible"}</strong>{" "}
                {r.failures.join(" · ")}
              </p>
            ),
        )}
        {(a || b) && (
          <table>
            <caption>Automatic comparison · costs positive</caption>
            <thead>
              <tr>
                <th>Measure</th>
                <th>Base</th>
                <th>Prop.</th>
                <th>Δ</th>
              </tr>
            </thead>
            <tbody>
              {(
                Object.keys(a ?? b!) as Array<keyof ReturnType<typeof rows>>
              ).map((k, i) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{display(k, a?.[k])}</td>
                  <td>{display(k, b?.[k])}</td>
                  <td>{display(k, comparison?.changes[i].delta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {v && (
          <p>
            {!comparison?.eligible && (
              <strong>Diagnostic comparison only. </strong>
            )}
            Annual net change {gbp(v.annualNet)} · First year {gbp(v.firstYear)}
            <br />
            {v.capital
              ? "Capital " + gbp(v.capital)
              : "No additional capital"}{" "}
            ·{" "}
            {v.annualNet <= 0
              ? "No positive payback"
              : v.paybackMonths === null
                ? "Payback N/A"
                : v.paybackMonths.toFixed(1) + " months payback"}
            <br />
            Projection assumes 250 equivalent runs and sufficient demand.
          </p>
        )}
        <details>
          <summary>Assumptions · integer pence</summary>
          <pre>{JSON.stringify(baseline.financial, null, 2)}</pre>
        </details>
        <div className="diagButtons">
          <button
            onClick={() =>
              download("scenarios", {
                baseline: base?.scenario ?? scenario("Baseline", seconds, seed),
                proposal:
                  proposal?.scenario ?? scenario(preset, seconds, seed, sim),
              })
            }
          >
            Export scenarios
          </button>
          <button
            disabled={!base && !proposal}
            onClick={() => download("results", { base, proposal, comparison })}
          >
            Export results
          </button>
        </div>
      </details>
    </section>
  );
});
