import { profiles, type Profile } from "./sim/vision";
import { CellPlan, PneumaticPlan } from "./CellSchematic";
import { thumbnail } from "./model/pack";
import { schedule, filters } from "./sim/schedule";
import { recipeError, type RecipeSettings } from "./sim/operator";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ControllerStatus, OperatorPort } from "./sim/operator";
import stack29Logo from "./assets/stack29-dark.svg";
import "./operator.css";

const icons = {
  Overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  Drive: "M2 12c3-14 7-14 10 0s7 14 10 0",
  Recipes:
    "M6 4h12a2 2 0 0 1 2 2v15H4V6a2 2 0 0 1 2-2zM9 2h6v5H9zM8 11h8m-8 5h6",
  Vision: "M3 6h4l2-3h6l2 3h4v14H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  Reject: "M2 7h11v10H2zM6 7v10m7-5h8m0-6v12",
  Production: "M3 6l9-4 9 4v12l-9 4-9-4zM3 6l9 4 9-4M12 10v12M7.5 4l9 4v5",
  "I/O": "M4 5h4v4H4zM4 15h4v4H4zM12 7h9M12 17h9",
  Alarms: "M3 18h18l-2-4v-4a7 7 0 0 0-14 0v4zM10 21h4",
  back: "M21 12H3m8-8-8 8 8 8",
  check: "M4 12l5 5L20 6",
};
const pages = [
  "Overview",
  "Drive",
  "Recipes",
  "Vision",
  "Reject",
  "Production",
  "I/O",
  "Alarms",
] as const;
type Page = (typeof pages)[number];
function Symbol({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={icons[name]} />
    </svg>
  );
}
const fmt = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
const hz = (n: number) => n.toFixed(2);
function Value({
  label,
  children,
  unit,
}: {
  label: string;
  children: ReactNode;
  unit?: string;
}) {
  return (
    <div className="value">
      <span>{label}</span>
      <strong>
        {children} <small>{unit}</small>
      </strong>
    </div>
  );
}
function Status({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span className={"signal" + (on ? " on" : "")}>
      <i />
      {children}
    </span>
  );
}
function Overview({
  s,
  go,
  send,
}: {
  s: ControllerStatus;
  go: (p: Page) => void;
  send: Action;
}) {
  const a = s.alarms.filter((e) => e.returned === null).length,
    i = s.inputs;
  return (
    <>
      <div className="sectionTitle">
        <h2>Inspection cell overview</h2>
        <button
          className={"alarmLink" + (a ? " warning" : "")}
          onClick={() => go("Alarms")}
        >
          <Symbol name={a ? "Alarms" : "check"} />
          {a ? a + " active alarms" : "No active alarms"}
        </button>
      </div>
      <div className="values">
        <Value label="Throughput" unit="units/min">
          {s.production.throughput?.toFixed(1) ?? "—"}
        </Value>
        <Value label="Belt speed" unit="m/s">
          {i.Drive_ActualSpeed.toFixed(3)}
        </Value>
        <Value label="Accepted" unit="units">
          {s.production.accepted}
        </Value>
        <Value label="Confirmed rejects" unit="units">
          {s.production.rejected}
        </Value>
      </div>
      <CellPlan s={s} go={go} />
      <div className="signals">
        <Status on={i.Drive_Running}>CV-01 running</Status>
        <Status on={i.GS01_GuardClosed}>Guard closed</Status>
        <Status on={i.PS01_PressureAvailable}>Air available</Status>
        <button
          disabled={!s.canChangeMode}
          title="Stop the cell and wait for home before switching modes"
          onClick={() => send({ type: "panel", device: "SA01" })}
        >
          SA01 · Select {i.SA01_Auto ? "Manual" : "Auto"}
        </button>
      </div>
      {!i.SA01_Auto && (
        <div className="signals manual">
          <Manual s={s} send={send} items={["jog", "feed", "inspect"]} />
          <button onClick={() => go("Reject")}>Cylinder controls</button>
        </div>
      )}
    </>
  );
}
const manualLabels = {
  jog: "Jog 0.6 s",
  feed: "Feed one",
  inspect: "Inspect once",
  extend: "Extend",
  retract: "Retract",
};
function Manual({
  s,
  send,
  items,
}: {
  s: ControllerStatus;
  send: Action;
  items: (keyof typeof manualLabels)[];
}) {
  const i = s.inputs;
  return (
    <>
      {items.map((action) => (
        <button
          key={action}
          disabled={
            i.SA01_Auto ||
            !!s.reject.fault ||
            i.Drive_Running ||
            i.Inspection_Busy ||
            i.Bin_ServiceActive ||
            !!s.pending ||
            (action === "retract"
              ? !s.outputs.SV01_Extend
              : !i.CY01_Retracted || s.outputs.SV01_Extend) ||
            (action === "extend" && !s.cleared) ||
            (action === "jog" &&
              (s.setpoint.requestedHz === 0 || !!s.reject.target))
          }
          onClick={() => send({ type: "manual", action })}
        >
          {manualLabels[action]}
        </button>
      ))}
    </>
  );
}
function Trend({ s }: { s: ControllerStatus }) {
  const start = Math.max(0, s.time - 30),
    limit = s.setpoint.maxHz;
  const line = (key: "reference" | "actual") =>
    s.trend
      .map((p) =>
        [((p.time - start) / 30) * 400, 125 - (120 * p[key]) / limit].join(","),
      )
      .join(" ");
  return (
    <div className="trend">
      <div className="legend">
        <b>Frequency · Hz</b>
        <span>Reference</span>
        <span>Actual</span>
      </div>
      <svg
        viewBox="-35 -8 455 163"
        role="img"
        aria-label="30 second frequency trend"
      >
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <path d={"M0 " + (125 - 120 * v) + "h400"} stroke="#ccd6dd" />
            <text x="-7" textAnchor="end" y={130 - 120 * v}>
              {(limit * v).toFixed(0)}
            </text>
          </g>
        ))}
        {[0, 10, 20, 30].map((t) => (
          <text x={(t * 400) / 30} y="146" key={t} textAnchor="middle">
            {Math.floor(start + t)}s
          </text>
        ))}
        <polyline
          points={line("actual")}
          stroke="#156695"
          strokeWidth="4"
          fill="none"
        />
        <polyline
          points={line("reference")}
          stroke="#c86016"
          strokeWidth="2.5"
          strokeDasharray="6 4"
          fill="none"
        />
      </svg>
    </div>
  );
}
type Action = (command: Parameters<OperatorPort["send"]>[0]) => boolean;
function Ramps({ s, send }: { s: ControllerStatus; send: Action }) {
  const [draft, edit] = useState<[string, string] | null>(null);
  const [a, b] = draft ?? [String(s.accel), String(s.decel)];
  const l = s.limits,
    valid = [Number(a), Number(b)].every(
      (n) => n >= l.rampMin && n <= l.rampMax,
    );
  return (
    <details className="rampEdit">
      <summary>
        Ramp up / down · {s.accel.toFixed(1)} / {s.decel.toFixed(1)} s
      </summary>
      <small>
        {s.canConfigure
          ? l.rampMin + "–" + l.rampMax + " s"
          : "Stop and finish pending rejects to edit ramps."}
      </small>
      <div className="rowInputs">
        {[a, b].map((v, k) => (
          <input
            key={k}
            disabled={!s.canConfigure}
            type="number"
            step="0.1"
            min={l.rampMin}
            max={l.rampMax}
            aria-label={k ? "Ramp down seconds" : "Ramp up seconds"}
            value={v}
            onChange={(e) =>
              edit(k ? [a, e.target.value] : [e.target.value, b])
            }
          />
        ))}
        <button
          type="button"
          disabled={!draft || !valid || !s.canConfigure}
          onClick={() => {
            if (send({ type: "ramps", accel: Number(a), decel: Number(b) }))
              edit(null);
          }}
        >
          Set ramps
        </button>
      </div>
    </details>
  );
}
function Drive({ s, send }: { s: ControllerStatus; send: Action }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const sp = s.setpoint,
    d = s.drive,
    value = draft ?? hz(sp.requestedHz);
  const valid =
    /^\d+(\.\d+)?$/.test(value) &&
    Number(value) >= sp.minHz &&
    Number(value) <= sp.maxHz;
  function edit(input: string) {
    setDraft(input);
    setError(false);
  }
  function change(n: number) {
    edit(
      hz(
        Math.max(
          sp.minHz,
          Math.min(sp.maxHz, (valid ? Number(value) : sp.requestedHz) + n),
        ),
      ),
    );
  }
  return (
    <>
      <div className="sectionTitle">
        <h2>CV-01 · VFD-01 Drive</h2>
        <strong>
          {d.fault
            ? "Drive fault"
            : s.reject.active
              ? "Automatic rejection hold"
              : s.mode}
        </strong>
      </div>
      <div className="driveLayout">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid || !send({ type: "setFrequency", hz: Number(value) })) {
              setError(true);
              return;
            }
            setDraft(null);
            setError(false);
          }}
        >
          <label htmlFor="freq">Frequency setpoint · Hz</label>
          <div className="setpoint">
            <button
              type="button"
              aria-label="Decrease frequency"
              onClick={() => change(-1)}
            >
              −
            </button>
            <input
              id="freq"
              aria-invalid={!valid || error}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={value}
              onChange={(e) => edit(e.target.value)}
            />
            <button
              type="button"
              aria-label="Increase frequency"
              onClick={() => change(1)}
            >
              +
            </button>
          </div>
          <div className="limits">
            {sp.minHz} – {sp.maxHz.toFixed(2)} Hz{" "}
            <b>
              {draft !== null
                ? "Pending edit"
                : Math.abs(sp.requestedHz - sp.acceptedHz) > 0.00001
                  ? "Awaiting scan"
                  : "Accepted"}
            </b>
          </div>
          {(!valid || error) && (
            <div role="alert">Enter a frequency within the range.</div>
          )}
          <div className="apply">
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError(false);
              }}
            >
              Cancel
            </button>
            <button
              className="primary"
              disabled={draft === null || !valid || s.reject.active}
              type="submit"
            >
              Apply
            </button>
          </div>
          <p>
            Accepted setpoint <b>{hz(sp.acceptedHz)} Hz</b>
          </p>
          <Ramps s={s} send={send} />
          <div className="signals">
            <Status on={d.ready}>{d.ready ? "Ready" : "Unavailable"}</Status>
            <Status on={s.outputs.Drive_Enable}>Enable command</Status>
            <Status on={d.running}>Running feedback</Status>
          </div>
        </form>
        <div>
          <div className="values">
            <Value label="Reference" unit="Hz">
              {hz(d.referenceHz)}
            </Value>
            <Value label="Actual" unit="Hz">
              {hz(d.actualHz)}
            </Value>
            <Value label="M-01" unit="rpm">
              {d.motorRPM.toFixed(0)}
            </Value>
            <Value label="Belt" unit="m/s">
              {s.inputs.Drive_ActualSpeed.toFixed(3)}
            </Value>
          </div>
          <Trend s={s} />
          <div className="driveData">
            <span>
              ENC-01 <b>{s.inputs.ENC01_Speed.toFixed(3)} m/s</b>
            </span>
            <span>
              Run <b>{fmt(s.production.operating)}</b>
            </span>
            <span>
              Starts <b>{s.production.starts}</b>
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
function Recipes({ s, send }: { s: ControllerStatus; send: Action }) {
  const r = s.recipe;
  const [choice, select] = useState(r.staged ?? r.active);
  const product = r.products.find((p) => p.variant === choice)!;
  const original = {
    ...(r.settings[choice] ?? r.defaults),
    ...(choice === r.active ? r.inspection : {}),
  };
  const fields = (v: RecipeSettings) => [
    String(+v.hz.toFixed(4)),
    String(v.feedSeconds),
    String(Math.round(v.spacing * 1000)),
    String(Number(((v.exposureSeconds ?? 0.002) * 1000).toFixed(3))),
    String(Number(((v.sensitivity ?? 0.75) * 100).toFixed(2))),
    v.profile ?? "Balanced",
  ];
  const [draft, set] = useState<string[] | null>(null);
  const values = r.stagedSettings
    ? fields(r.stagedSettings)
    : (draft ?? fields(original));
  const pending = !!draft || choice !== r.active;
  const value = {
    hz: Number(values[0]),
    feedSeconds: Number(values[1]),
    spacing: Number(values[2]) / 1000,
    exposureSeconds: Number(values[3]) / 1000,
    sensitivity: values[4] === "" ? NaN : Number(values[4]) / 100,
    profile: values[5] as Profile,
  };
  const error = recipeError(
    value,
    s.limits,
    product.size[0],
    r.metresPerHz,
    s.setpoint.maxHz,
    s.setpoint.minHz,
  );
  const [message, notify] = useState("");
  const pack = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    thumbnail(pack.current!, choice);
  }, [choice]);
  const change = choice !== r.active;
  const needsClear = change && !(s.cleared && s.canConfigure);
  const ready = r.available && !r.staged && (!needsClear || s.inputs.SA01_Auto);
  const staged = r.staged;

  return (
    <>
      <div className="sectionTitle">
        <h2>Production recipes</h2>
        <strong>Active · Orrivale {r.active}</strong>
      </div>
      <div className="recipeGrid">
        <div>
          <label>
            Product variant
            <select
              disabled={!!staged}
              value={choice}
              onChange={(e) => {
                select(r.products[e.target.selectedIndex].variant);
                set(null);
                notify("");
              }}
            >
              {r.products.map((p) => (
                <option key={p.sku} value={p.variant}>
                  {p.sku} · {p.variant}
                </option>
              ))}
            </select>
          </label>
          <canvas
            ref={pack}
            width={512}
            height={312}
            aria-label={"Orrivale " + choice + " packaging"}
          />
          <h3>Orrivale {choice} · Crisp wafers</h3>
          <div className="times compact">
            <p>
              Barcode <b>{product.barcode}</b>
            </p>
            <p>
              Batch <b>{product.batch}</b>
            </p>
            <p>
              Pack dimensions{" "}
              <b>
                {product.size.map((n) => Math.round(n * 1000)).join(" × ")} mm
              </b>
            </p>
            <p>
              Inspection <b>CAM-01 · {product.sku}</b>
            </p>
          </div>
        </div>
        <div>
          <div className="sectionTitle">
            <h3>{pending ? "Pending changes" : "Recipe settings"}</h3>
            <button
              disabled={!!staged}
              onClick={() => {
                set(fields(r.defaults));
                notify("");
              }}
            >
              Restore defaults
            </button>
          </div>
          {[
            "Conveyor frequency · Hz",
            "Feed interval · s",
            "Minimum gap · mm",
            "Exposure · ms",
            "Sensitivity · %",
          ].map((label, k) => (
            <label className="param" key={label}>
              <span>
                {label}
                <small>Saved {fields(original)[k]}</small>
              </span>
              <input
                type="number"
                disabled={!!staged}
                step={k === 2 || k === 4 ? 1 : 0.01}
                value={values[k]}
                onChange={(e) => {
                  set(values.map((v, j) => (j === k ? e.target.value : v)));
                  notify("");
                }}
              />
            </label>
          ))}
          <label className="param">
            <span>
              Inspection profile<small>Saved {fields(original)[5]}</small>
            </span>
            <select
              disabled={!!staged}
              value={values[5]}
              onChange={(e) => {
                set([...values.slice(0, 5), e.target.value]);
                notify("");
              }}
            >
              {profiles.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="apply">
            <button
              onClick={() => {
                if (staged) send({ type: "cancelRecipe" });
                select(r.active);
                set(null);
                notify("");
              }}
            >
              Cancel
            </button>
            <button
              className="primary"
              disabled={!pending || !!error || !ready}
              onClick={() => {
                if (
                  send({
                    type: "recipe",
                    variant: choice,
                    settings: value,
                    stage: needsClear,
                  })
                ) {
                  set(null);
                  notify(
                    needsClear
                      ? ""
                      : s.productionEnabled
                        ? "Recipe applied."
                        : "Recipe applied. Press Start to run.",
                  );
                } else notify("Check the settings and line status.");
              }}
            >
              Apply
            </button>
          </div>
          <div className="clearLine">
            <p>
              {s.reject.fault
                ? "Resolve active faults first."
                : s.reject.active
                  ? "Wait for the current rejection cycle to finish."
                  : staged || s.draining
                    ? (staged ? staged + " queued. " : "") +
                      (s.setpoint.requestedHz === 0
                        ? "Set a positive frequency on Drive."
                        : s.productionEnabled
                          ? "Feed inhibited. The cell stops when clear."
                          : "Press Start to finish clearing.")
                    : needsClear
                      ? !s.inputs.SA01_Auto
                        ? "Select Auto to clear the line."
                        : "Apply queues this variant, stops feeding and switches after the line clears and stops."
                      : !r.available
                        ? "Finish the active command first."
                        : change
                          ? "Line clear. Apply the new variant."
                          : "Settings apply to future feeds and inspections. Existing results stay unchanged."}
            </p>
            {!staged && !s.cleared && !s.draining && (
              <button
                disabled={
                  !s.inputs.SA01_Auto || !!s.reject.fault || s.reject.active
                }
                onClick={() => send({ type: "drain" })}
              >
                Clear line and stop
              </button>
            )}
          </div>
          <small role="status">{message}</small>
        </div>
      </div>
    </>
  );
}
type DrawInspection = (
  canvas: HTMLCanvasElement,
  id: number,
  at: number,
) => boolean;
function Vision({
  s,
  send,
  draw,
}: {
  s: ControllerStatus;
  send: Action;
  draw: DrawInspection;
}) {
  const v = s.vision,
    r = v.history[0],
    p = s.recipe.products.find((p) => p.sku === r?.recipeId);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<number | null>(null);
  useEffect(() => {
    setImage(r && draw(canvas.current!, r.id, r.acquiredAt) ? r.id : null);
  }, [r?.id, r?.acquiredAt, draw, s.inputs.Inspection_Busy]);
  return (
    <>
      <div className="sectionTitle">
        <h2>CAM-01 · Vision</h2>
        <strong>
          Simulated provider ·{" "}
          {s.inputs.Inspection_Busy ? "Processing" : "Ready"}
        </strong>
      </div>
      <div className="visionGrid">
        <div>
          <div className="capture">
            <canvas
              hidden={!r || image !== r.id}
              ref={canvas}
              width={640}
              height={480}
              aria-label={"CAM-01 acquisition " + (r?.id ?? "")}
            />
            {(!r || image !== r.id) && (
              <span>
                {r
                  ? "Image unavailable for #" + r.id
                  : "Waiting for first inspection"}
              </span>
            )}
          </div>
          <div className="legendRow">
            <b>{r ? "Inspection #" + r.id : "No result"}</b>
            <span>
              {r?.correlationId ? "TR-" + r.correlationId : r ? "Manual" : ""}
            </span>
            <b className={r?.status === "Pass" ? "passed" : "warning"}>
              {r?.status ?? "—"}
            </b>
          </div>
        </div>
        <div>
          <div className="times compact">
            <p>
              Expected variant <b>{p?.variant ?? s.recipe.active}</b>
            </p>
            <p>
              Detected variant <b>{r?.detectedVariant ?? "—"}</b>
            </p>
            <p>
              Expected barcode <b>{p?.barcode ?? "—"}</b>
            </p>
            <p>
              Observed barcode{" "}
              <b>
                {r?.observedBarcode === null
                  ? "Missing"
                  : (r?.observedBarcode ?? "—")}
              </b>
            </p>
            <p>
              Finding{" "}
              <b>
                {r?.defect ?? (r && r.status !== "Pass" ? r.observed : "—")}
              </b>
            </p>
            <p>
              Process / response{" "}
              <b>
                {r
                  ? r.processingMs.toFixed(1) +
                    " / " +
                    (r.responseMs ?? r.processingMs).toFixed(1) +
                    " ms"
                  : "—"}
              </b>
            </p>
          </div>
          <div className="driveData">
            <b>{s.recipe.inspection.profile}</b>
            <span>
              {(s.recipe.inspection.exposureSeconds * 1000).toFixed(2)} ms
              exposure
            </span>
            <span>
              {Math.round(s.recipe.inspection.sensitivity * 100)}% sensitivity
            </span>
          </div>
          <div className="inspectionTotals">
            {[
              ["Completed", v.completed],
              ["Passed", v.passed],
              ["Failed", v.failed],
              ["No read", v.noRead],
              ["Errors", v.errors],
            ].map(([name, n]) => (
              <Value key={name} label={String(name)}>
                {n}
              </Value>
            ))}
          </div>
          {!s.inputs.SA01_Auto && (
            <Manual s={s} send={send} items={["inspect"]} />
          )}
          <details className="history">
            <summary>Recent inspections · {v.history.length}</summary>
            {v.history.map((e) => (
              <p key={e.id}>
                #{e.id} · {e.recipeId} · {e.status} {e.defect} ·{" "}
                {e.processingMs.toFixed(0)} ms
              </p>
            ))}
          </details>
        </div>
      </div>
    </>
  );
}
function Reject({ s, send }: { s: ControllerStatus; send: Action }) {
  const i = s.inputs,
    q = s.reject;
  return (
    <>
      <div className="sectionTitle">
        <h2>CY-01 · Pneumatic rejection</h2>
        <strong>{q.state.replace(/([a-z])([A-Z])/g, "$1 $2")}</strong>
      </div>
      <div className="values">
        <Value label="Pending track">{q.target ? "TR-" + q.target : "—"}</Value>
        <Value label="Current cycle" unit="s">
          {q.duration.toFixed(2)}
        </Value>
        <Value label="Average cycle" unit="s">
          {s.production.averageCycle?.toFixed(2) ?? "—"}
        </Value>
        <Value label="Confirmed" unit="units">
          {s.production.rejected}
        </Value>
      </div>
      <div className="rejectGrid">
        <div>
          <PneumaticPlan s={s} />
          <small>Travel between end switches is estimated.</small>
        </div>
        <div>
          <div className="times compact">
            <p>
              SV-01 command{" "}
              <b>{s.outputs.SV01_Extend ? "Extend" : "Retract"}</b>
            </p>
            <p>
              CY-01A / B{" "}
              <b>
                {i.CY01_Retracted
                  ? "Home"
                  : i.CY01_Extended
                    ? "Extended"
                    : "Between switches"}
              </b>
            </p>
            <p>
              PS-01 pressure{" "}
              <b>{i.PS01_PressureAvailable ? "Available" : "Low"}</b>
            </p>
            <p>
              PE-04 confirmation{" "}
              <b>{i.PE04_RejectConfirmed ? "Detected" : "Clear"}</b>
            </p>
            <p>
              PE-05 bin{" "}
              <b>
                {i.Bin_ServiceActive
                  ? "Emptying"
                  : i.PE05_BinFull
                    ? "Full"
                    : "Not full"}
              </b>
            </p>
            <p>
              Fault{" "}
              <b className={q.fault ? "warning" : ""}>{q.fault ?? "None"}</b>
            </p>
          </div>
          <div className="signals manual">
            <Manual s={s} send={send} items={["extend", "retract"]} />
            {i.PE05_BinFull && (
              <button
                disabled={i.Bin_ServiceActive}
                onClick={() => send({ type: "emptyBin" })}
              >
                Empty bin
              </button>
            )}
          </div>
          <small>
            Clear the line in Recipes and select Manual for an empty stroke.
          </small>
        </div>
      </div>
    </>
  );
}
function Production({ s, send }: { s: ControllerStatus; send: Action }) {
  const [confirm, setConfirm] = useState(false);
  const p = s.production,
    completed = p.accepted + p.rejected;
  return (
    <>
      <div className="sectionTitle">
        <h2>Production</h2>
        <strong>IC-01 · {s.recipe.active}</strong>
      </div>
      <div className="values thirds">
        <Value label="PE-01 · Infeed" unit="units">
          {p.infeed}
        </Value>
        <Value label="Accepted discharge" unit="units">
          {p.accepted}
        </Value>
        <Value label="Confirmed rejects" unit="units">
          {p.rejected}
        </Value>
      </div>
      <div className="values thirds">
        <Value label="Throughput" unit="units/min">
          {p.throughput?.toFixed(1) ?? "—"}
        </Value>
        <Value label="Rejection rate" unit="%">
          {completed ? ((100 * p.rejected) / completed).toFixed(1) : "—"}
        </Value>
        <Value label="In process · tracked" unit="units">
          {s.tracks.length}
        </Value>
      </div>
      <div className="times compact productionTimes">
        <p>
          Total operating time <b>{fmt(s.time)}</b>
        </p>
        <p>
          Productive running <b>{fmt(p.productive)}</b>
        </p>
        <p>
          Current run <b>{fmt(p.run)}</b>
        </p>
        <p>
          Rejection stops <b>{fmt(p.rejectSeconds)}</b>
        </p>
        <p>
          Fault downtime <b>{fmt(p.faultSeconds)}</b>
        </p>
        <p>
          Average reject cycle{" "}
          <b>
            {p.averageCycle === null ? "—" : p.averageCycle.toFixed(2) + " s"}
          </b>
        </p>
        <p>
          Conveyor starts <b>{p.starts}</b>
        </p>
        <p>
          Cylinder cycles <b>{p.cycles}</b>
        </p>
        <p>
          Rolling 60 s <b>{p.rolling?.toFixed(1) ?? "—"} units/min</b>
        </p>
        <p>
          Since last PE-02{" "}
          <b>{p.sinceOutfeed === null ? "—" : fmt(p.sinceOutfeed)}</b>
        </p>
      </div>
      <div className="resetCounts">
        {confirm ? (
          <>
            <strong>Clear production counts and throughput?</strong>
            <button onClick={() => setConfirm(false)}>Cancel</button>
            <button
              className="primary"
              onClick={() => {
                send({ type: "resetProduction" });
                setConfirm(false);
              }}
            >
              Confirm reset
            </button>
          </>
        ) : (
          <button onClick={() => setConfirm(true)}>
            Reset production counters
          </button>
        )}
      </div>
    </>
  );
}

function Signals({ s }: { s: ControllerStatus }) {
  const [filter, choose] = useState<string>("All");
  const image = { ...s.inputs, ...s.outputs, ...s.drive };
  const groups = new Map<string, typeof schedule>();
  for (const item of schedule) {
    const [category, group] = item[1];
    if (filter !== "All" && filter !== category) continue;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(item);
  }
  return (
    <>
      <div className="sectionTitle">
        <h2>Live I/O</h2>
        <strong>Read only</strong>
        <select
          aria-label="Equipment filter"
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          {filters.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </div>
      {[...groups].map(([title, rows]) => (
        <div className="ioGroup" key={title}>
          <h3>{title}</h3>
          {rows.map(([tag, [, , id, label, unit]]) => {
            const value = image[tag];
            return (
              <div className="ioRow" key={tag}>
                <b>{id}</b>
                <code>{tag}</code>
                <span>{label}</span>
                <strong>
                  {typeof value === "boolean" ? (
                    <Status on={value}>{value ? "On" : "Off"}</Status>
                  ) : typeof value === "number" && unit ? (
                    value.toFixed(unit === "m/s" ? 3 : 2) + " " + unit
                  ) : (
                    (value ?? "—")
                  )}
                </strong>
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}
function Alarms({ s, send }: { s: ControllerStatus; send: Action }) {
  const count = s.alarms.filter((a) => a.returned === null).length;
  return (
    <>
      <div className="sectionTitle">
        <h2>Alarms</h2>
        <strong>{count} active</strong>
      </div>
      {!count && (
        <div className="normal">
          <Symbol name="check" /> No active alarms
        </div>
      )}
      <h3>Event history · simulation time</h3>
      {!s.alarms.length && <p>No alarm events recorded.</p>}
      {s.alarms.map((a) => (
        <div key={a.id} className="alarmEvent">
          <details>
            <summary>
              #{a.id} · {fmt(a.raised)} · {a.equipment} · {a.description}
            </summary>
            <p>{a.signals}</p>
            {a.returned === null && (
              <small>
                {a.source === "drive"
                  ? "Check drive availability."
                  : "Clear the condition, acknowledge and reset. A separate Start is required."}
              </small>
            )}
          </details>
          <span>
            {a.returned === null
              ? "Active"
              : "Returned to normal " + fmt(a.returned)}
          </span>
          {a.acknowledged === null ? (
            <button onClick={() => send({ type: "acknowledge", id: a.id })}>
              Acknowledge
            </button>
          ) : (
            <span>Acknowledged {fmt(a.acknowledged)}</span>
          )}
        </div>
      ))}
    </>
  );
}

export function OperatorPanel({
  recipes = false,
  port,
  drawInspection,
  subscribe,
  exit,
  resume,
}: {
  recipes?: boolean;
  port: OperatorPort;
  drawInspection: DrawInspection;
  subscribe: (update: () => void) => () => void;
  exit: () => void;
  resume: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState<Page>(recipes ? "Recipes" : "Overview");
  const [s, set] = useState(() => port.read());
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const update = () => set(port.read());
    const unsubscribe = subscribe(update);
    const timer = setInterval(update, 150);
    return () => {
      unsubscribe();
      clearInterval(timer);
      node.close();
    };
  }, [port, subscribe]);
  const active = s.alarms.filter((a) => a.returned === null).length;
  const send: Action = (request) => {
    const ok = port.send(request);
    set(port.read());
    return ok;
  };
  function go(next: Page) {
    setPage(next);
    body.current?.scrollTo(0, 0);
  }
  return (
    <dialog
      className="operator"
      aria-label="IC-01 operator HMI"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
      onKeyDown={(e) => {
        if (e.repeat && (e.key === "Enter" || e.key === " "))
          e.preventDefault();
      }}
    >
      <div className="panelTop">
        <img src={stack29Logo} alt="Stack29" width="1531" height="376" />
        <span>IC-01 · Product inspection cell</span>
        <small>{s.external ? "OpenPLC controller" : "Simulated controller"}</small>
        <button onClick={exit}>
          <Symbol name="back" />
          Return to 3D
        </button>
      </div>
      <nav aria-label="HMI screens">
        {pages.map((name) => (
          <button
            key={name}
            aria-current={page === name ? "page" : undefined}
            onClick={() => go(name)}
          >
            <Symbol name={name} />
            {name}
            {name === "Alarms" && active > 0 && (
              <b className="alarmBadge">{active}</b>
            )}
          </button>
        ))}
      </nav>
      <div className="panelBody" ref={body}>
        {page === "Overview" ? (
          <Overview s={s} go={go} send={send} />
        ) : page === "Drive" ? (
          <Drive s={s} send={send} />
        ) : page === "Recipes" ? (
          <Recipes s={s} send={send} />
        ) : page === "Vision" ? (
          <Vision s={s} send={send} draw={drawInspection} />
        ) : page === "Reject" ? (
          <Reject s={s} send={send} />
        ) : page === "Production" ? (
          <Production s={s} send={send} />
        ) : page === "I/O" ? (
          <Signals s={s} />
        ) : (
          <Alarms s={s} send={send} />
        )}
      </div>
      <div className="panelFoot">
        <div className="mode" data-mode={s.mode}>
          <small>
            {s.inputs.SA01_Auto ? "Auto" : "Manual"} · {s.recipe.active}
          </small>
          <strong>{s.paused ? "Paused" : s.cellState}</strong>
        </div>
        {s.paused ? (
          <button className="primary" onClick={resume}>
            Resume simulation
          </button>
        ) : (
          <>
            <button
              disabled={!s.reject.fault}
              onClick={() => send({ type: "resetFault" })}
            >
              Reset
            </button>
            <button
              className="start"
              onClick={() => send({ type: "start" })}
              disabled={
                !s.inputs.SA01_Auto ||
                s.inputs.Bin_ServiceActive ||
                s.drive.fault ||
                !s.drive.ready ||
                s.mode === "Faulted" ||
                s.productionEnabled ||
                s.pending === "start"
              }
            >
              <i />
              Start
            </button>
            <button
              className="stop"
              onClick={() => send({ type: "stop" })}
              disabled={
                !s.productionEnabled &&
                !s.outputs.SV01_Extend &&
                !s.drive.running &&
                s.pending !== "start"
              }
            >
              <i />
              Stop
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
