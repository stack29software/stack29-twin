import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ControllerStatus, OperatorPort } from "./sim/operator";
import "./operator.css";

const icons = {
  Overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  Drive: "M2 12c3-14 7-14 10 0s7 14 10 0",
  Production: "M3 6l9-4 9 4v12l-9 4-9-4zM3 6l9 4 9-4M12 10v12M7.5 4l9 4v5",
  "I/O": "M4 5h4v4H4zM4 15h4v4H4zM12 7h9M12 17h9",
  Alarms: "M3 18h18l-2-4v-4a7 7 0 0 0-14 0v4zM10 21h4",
  back: "M21 12H3m8-8-8 8 8 8",
  check: "M4 12l5 5L20 6",
};
const pages = ["Overview", "Drive", "Production", "I/O", "Alarms"] as const;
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
function Schematic({ s }: { s: ControllerStatus }) {
  return (
    <div className="schematic">
      <svg
        viewBox="0 0 720 190"
        role="img"
        aria-label="Conveyor schematic showing sensor and drive feedback"
      >
        <path
          d="M95 119v42m215-42v42m270-42v42M79 161h32m183 0h32m238 0h32"
          stroke="#8193a2"
          strokeWidth="7"
          fill="none"
        />
        <rect
          x="40"
          y="77"
          width="606"
          height="48"
          rx="24"
          fill="#dde6eb"
          stroke="#3b5061"
          strokeWidth="6"
        />
        {[65, 620].map((x) => (
          <g key={x}>
            <circle
              cx={x}
              cy="101"
              r="15"
              fill="#97aabb"
              stroke="#435666"
              strokeWidth="3"
            />
            <circle cx={x} cy="101" r="5" fill="#435666" />
          </g>
        ))}
        {s.drive.running &&
          [286, 324, 362].map((x) => (
            <path
              key={x}
              d={"M" + x + " 90l12 11-12 11"}
              stroke="#28715d"
              strokeWidth="5"
              fill="none"
            />
          ))}
        <g transform="translate(628,81)">
          <path d="M0 15h18v10H0" fill="#394d61" />
          <rect
            x="17"
            width="54"
            height="40"
            rx="5"
            fill={s.drive.running ? "#23698c" : "#697c8f"}
          />
          <path
            d="M25 10h36m-36 10h36m-36 10h36"
            stroke="#d6e8ef"
            strokeWidth="3"
          />
          <text x="43" y="69" textAnchor="middle">
            M-01
          </text>
        </g>
        {[s.inputs.PE01_Detected, s.inputs.PE02_Detected].map((on, i) => (
          <g key={i} transform={"translate(" + (i ? 507 : 207) + ",0)"}>
            <rect
              x="-83"
              y="4"
              width="166"
              height="34"
              rx="3"
              fill={on ? "#c7eddb" : "#e2e9ee"}
            />
            <text x="0" y="27" textAnchor="middle">
              PE-0{i + 1} · {on ? "Detected" : "Clear"}
            </text>
            <path
              d="M0 39v105"
              stroke={on ? "#107552" : "#516478"}
              strokeWidth="3"
              strokeDasharray="6 5"
            />
            <rect
              x="-13"
              y="49"
              width="26"
              height="20"
              rx="2"
              fill={on ? "#127c57" : "#42596e"}
            />
            <rect x="-13" y="134" width="26" height="7" fill="#415569" />
          </g>
        ))}
      </svg>
    </div>
  );
}
function Overview({ s, go }: { s: ControllerStatus; go: (p: Page) => void }) {
  const a = s.alarms.filter((e) => e.returned === null).length;
  return (
    <>
      <div className="sectionTitle">
        <h2>Conveyor overview</h2>
        <button className="alarmLink" onClick={() => go("Alarms")}>
          <Symbol name={a ? "Alarms" : "check"} />
          {a ? a + " active alarms" : "No active alarms"}
        </button>
      </div>
      <div className="values">
        <Value label="Requested" unit="Hz">
          {hz(s.setpoint.requestedHz)}
        </Value>
        <Value label="Actual output" unit="Hz">
          {hz(s.drive.actualHz)}
        </Value>
        <Value label="Belt speed" unit="m/s">
          {s.inputs.Drive_ActualSpeed.toFixed(3)}
        </Value>
        <Value label="Outfeed count" unit="ctn">
          {s.production.outfeed}
        </Value>
      </div>
      <Schematic s={s} />
      <div className="signals">
        <b>VFD-01</b>
        <Status on={s.drive.ready}>
          {s.drive.ready ? "Ready" : "Unavailable"}
        </Status>
        <Status on={s.drive.enabled}>
          {s.drive.enabled ? "Enabled" : "Disabled"}
        </Status>
        <Status on={s.drive.running}>
          {s.drive.running ? "Running" : "Stopped"}
        </Status>
      </div>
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
        <h2>VFD-01 · Drive</h2>
        <strong>{d.fault ? "Fault active" : "No drive fault"}</strong>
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
              disabled={draft === null || !valid}
              type="submit"
            >
              Apply
            </button>
          </div>
          <p>
            Accepted setpoint <b>{hz(sp.acceptedHz)} Hz</b>
          </p>
          <p>
            Ramp up / down{" "}
            <b>
              {s.accel.toFixed(1)} / {s.decel.toFixed(1)} s
            </b>
          </p>
          <div className="signals">
            <Status on={d.ready}>{d.ready ? "Ready" : "Unavailable"}</Status>
            <Status on={d.enabled}>{d.enabled ? "Enabled" : "Disabled"}</Status>
            <Status on={d.running}>{d.running ? "Running" : "Stopped"}</Status>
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
        </div>
      </div>
    </>
  );
}
function Production({ s, send }: { s: ControllerStatus; send: Action }) {
  const [confirm, setConfirm] = useState(false);
  const p = s.production;
  return (
    <>
      <div className="sectionTitle">
        <h2>Production</h2>
        <strong>CV-01</strong>
      </div>
      <div className="values thirds">
        <Value label="PE-01 · Infeed" unit="ctn">
          {p.infeed}
        </Value>
        <Value label="PE-02 · Outfeed" unit="ctn">
          {p.outfeed}
        </Value>
        <Value label="Throughput" unit="ctn/min">
          {p.perMinute?.toFixed(1) ?? "—"}
        </Value>
      </div>
      <div className="times">
        <p>
          Total operating time <b>{fmt(p.operating)}</b>
        </p>
        <p>
          Current run <b>{fmt(p.run)}</b>
        </p>
        <p>
          Since last PE-02 detection{" "}
          <b>{p.sinceOutfeed === null ? "—" : fmt(p.sinceOutfeed)}</b>
        </p>
      </div>
      <div className="resetCounts">
        {confirm ? (
          <>
            <strong>Clear both counts and the 60 s rate?</strong>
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
  const i = s.inputs,
    o = s.outputs,
    d = s.drive;
  const groups: [string, [string, string, string, boolean | string][]][] = [
    [
      "Digital inputs",
      [
        ["PE-01", "PE01_Detected", "Infeed beam occupied", i.PE01_Detected],
        ["PE-02", "PE02_Detected", "Outfeed beam occupied", i.PE02_Detected],
        ["VFD-01", "Drive_Ready", "Drive available", i.Drive_Ready],
        ["VFD-01", "Drive_Running", "Nonzero output", i.Drive_Running],
      ],
    ],
    [
      "Digital outputs",
      [
        ["VFD-01", "Drive_Enable", "Run enable", o.Drive_Enable],
        ["CP-01", "StackLight_Green", "Normal running", o.StackLight_Green],
        ["CP-01", "StackLight_Amber", "Speed transition", o.StackLight_Amber],
        ["CP-01", "StackLight_Red", "Reserved", o.StackLight_Red],
      ],
    ],
    [
      "Analogue feedback",
      [
        [
          "VFD-01",
          "Drive_ActualSpeed",
          "Belt speed",
          i.Drive_ActualSpeed.toFixed(3) + " m/s",
        ],
        ["VFD-01", "ActualHz", "Output frequency", hz(d.actualHz) + " Hz"],
        ["M-01", "MotorRPM", "Motor speed", d.motorRPM.toFixed(1) + " rpm"],
      ],
    ],
    [
      "Analogue commands",
      [
        [
          "VFD-01",
          "Drive_SpeedReference",
          "Belt speed command",
          o.Drive_SpeedReference.toFixed(3) + " m/s",
        ],
        [
          "VFD-01",
          "ReferenceHz",
          "Drive frequency reference",
          hz(d.referenceHz) + " Hz",
        ],
      ],
    ],
    [
      "Drive status",
      [
        ["VFD-01", "Enabled", "Enable accepted", d.enabled],
        ["VFD-01", "Fault", "Drive fault active", d.fault],
      ],
    ],
  ];
  return (
    <>
      <div className="sectionTitle">
        <h2>Live I/O</h2>
        <strong>Read only</strong>
      </div>
      {groups.map(([title, rows]) => (
        <div className="ioGroup" key={title}>
          <h3>{title}</h3>
          {rows.map(([id, key, label, value]) => (
            <div className="ioRow" key={key}>
              <b>{id}</b>
              <code>{key}</code>
              <span>{label}</span>
              <strong>
                {typeof value === "boolean" ? (
                  <Status on={value}>{value ? "On" : "Off"}</Status>
                ) : (
                  value
                )}
              </strong>
            </div>
          ))}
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
          <strong>
            {fmt(a.raised)} · {a.equipment} · {a.description}
          </strong>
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
  port,
  exit,
  resume,
}: {
  port: OperatorPort;
  exit: () => void;
  resume: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState<Page>("Overview");
  const [s, set] = useState(() => port.read());
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const timer = setInterval(() => set(port.read()), 150);
    return () => {
      clearInterval(timer);
      node.close();
    };
  }, [port]);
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
      aria-label="CV-01 operator HMI"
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
        <strong>
          <em />
          Stack29
        </strong>
        <span>CV-01 · Belt conveyor</span>
        <small>Simulated controller</small>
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
          </button>
        ))}
      </nav>
      <div className="panelBody" ref={body}>
        {page === "Overview" ? (
          <Overview s={s} go={go} />
        ) : page === "Drive" ? (
          <Drive s={s} send={send} />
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
          <small>CV-01 · Simulated</small>
          <strong>{s.paused ? "Paused" : s.mode}</strong>
        </div>
        {s.paused ? (
          <button className="primary" onClick={resume}>
            Resume simulation
          </button>
        ) : (
          <>
            <button
              className="start"
              onClick={() => send({ type: "start" })}
              disabled={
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
              disabled={!s.productionEnabled && s.pending !== "start"}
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
