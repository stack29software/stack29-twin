import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { controllerLabel, type Runtime, type View } from "../runtime";
import { disposeModel } from "../model/studio";
import { buildCabinet } from "./cabinet";
import { traces } from "./traces";
import {
  modes,
  ports,
  read,
  route,
  wires,
  type Mode,
  type Wire,
} from "./wiring";
import { overlayNames } from "../model/trackingOverlay";
import { defects, type Defect } from "../sim/quality";
import { machine as d } from "../config";
import "./engineering.css";
const Studio = lazy(() => import("./Studio"));

const focus: Record<Mode, View> = {
  Mechanical: "Overview",
  Electrical: "Cabinet interior",
  Pneumatic: "Pneumatic pusher",
  "PLC I/O": "Overview",
  Network: "Cabinet interior",
  Vision: "Vision station",
  "Product tracking": "Overview",
  "Fault finding": "Cabinet interior",
  "Safety relays": "Safety relays",
  "PLC Studio": "Overview",
};
const portNames = [
  "IPC-01 · Controller",
  "RIO-01 · Remote I/O",
  "VFD-01 · Drive",
  "CAM-01 · Vision",
  "HMI-01 · Operator",
  "EDGE-01 · MQTT",
];
function Line({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="instrument">
      <span>{title}</span>
      <b>{children}</b>
    </div>
  );
}
function Led({ on, label }: { on: boolean; label: string }) {
  return (
    <span className="lampLabel">
      <i data-on={on} />
      {label}
    </span>
  );
}
function format(value: ReturnType<typeof read>) {
  return typeof value === "boolean"
    ? value
      ? "ON"
      : "OFF"
    : typeof value === "number"
      ? String(+value.toFixed(4))
      : (value ?? "—");
}
function VisionImage({ runtime: r }: { runtime: Runtime }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (ref.current) ref.current.getContext("2d")?.drawImage(r.preview, 0, 0);
  }, [r, r.captured]);
  return (
    <canvas
      className="inspectionImage"
      width="640"
      height="480"
      ref={ref}
      aria-label="Last simulated camera frame"
    />
  );
}
function Counter({ runtime: r }: { runtime: Runtime }) {
  const i = r.sim.state.inputs;
  const phase = i.ENC01_Count % 4;
  return (
    <>
      <h3>HSC-01 · Quadrature</h3>
      <Line title="Encoder count">{i.ENC01_Count.toLocaleString("en-GB")}</Line>
      <Line title="Pulse frequency">
        {(i.ENC01_Speed / d.encoder.metresPerPulse).toFixed(1)} Hz
      </Line>
      <Line title="Counts per scan">{i.ENC01_Delta}</Line>
      <svg
        className="scope"
        viewBox="0 0 282 72"
        role="img"
        aria-label="Illustrative quadrature phases at current count"
      >
        {[0, 1].map((k) => (
          <g key={k} transform={"translate(0 " + k * 29 + ")"}>
            <text x="9" y="24" fill="white">
              {k ? "B" : "A"}
            </text>
            <path
              d={Array.from(
                { length: 16 },
                (_, j) =>
                  "M" +
                  (25 + j * 16) +
                  " " +
                  ((phase + j - k + 4) % 4 < 2 ? 10 : 28) +
                  "h16" +
                  ((phase + j - k) % 2
                    ? "v" + ((phase + j - k + 4) % 4 < 2 ? 18 : -18)
                    : ""),
              ).join("")}
              stroke={k ? "#f6bd63" : "#68e7cb"}
              fill="none"
              strokeWidth="2"
            />
          </g>
        ))}
      </svg>
      <p>
        Phase illustration from the count, sampled every 10 ms. Each channel has{" "}
        {d.encoder.ppr} pulses per revolution.
      </p>
    </>
  );
}
export default function Engineering({
  runtime: r,
  initial,
  close,
  inert,
}: {
  runtime: Runtime;
  initial: string;
  close: () => void;
  inert: boolean;
}) {
  const [mode, setMode] = useState<Mode>(
    () =>
      modes.find(
        (v) =>
          v.toLowerCase().replace(/[^a-z]/g, "") ===
          initial.toLowerCase().replace(/[^a-z]/g, ""),
      ) ?? "Electrical",
  );
  const [wire, select] = useState<Wire>(wires[0]);
  const [notice, say] = useState("");
  const [ready, setReady] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const [services, setServices] = useState<{
    editorPort: number | null;
    plcReady: boolean;
  }>();
  const [failure, setFailure] = useState<Defect>("Missing barcode");
  const [confirm, setConfirm] = useState(false);
  const [, paint] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const s = r.sim,
    { mechanical: m, inputs: i } = s.state,
    svc = s.services,
    a = s.station;
  const cameraOnline = i.QS01_Power && !svc.visionTrip && svc.cameraConnected;
  const plc = r.plc,
    mqtt = r.mqtt;
  const connected = ports(
    s,
    mqtt?.state === "Connected",
    s.execution === "local" || plc?.state === "Online",
  );
  const v = s.history.vision.history[0];
  const fault = s.sequence.fault ?? (m.fault ? "Drive circuit open" : null);
  const panel = (name: View) => {
    r.doorOpen = [
      "Cabinet interior",
      "Drive keypad",
      "Safety relays",
      "I/O rack",
      "Vision hardware",
    ].includes(name);
    r.preset?.(name);
    r.refresh();
    paint((n) => n + 1);
  };
  function act(fn: () => unknown) {
    const ok = fn();
    say(
      ok === false
        ? "Request blocked. Check the mode, interlocks and standstill."
        : "",
    );
    r.refresh();
    paint((n) => n + 1);
  }
  function keypad(key: string) {
    const hz = s.requests.speed / s.config.metresPerHz;
    if (key === "RUN" || key === "STOP")
      act(() => r.operator.send({ type: key === "RUN" ? "start" : "stop" }));
    else
      act(() =>
        r.operator.send({
          type: "setFrequency",
          hz: Math.min(
            d.limitHz,
            Math.max(d.minHz, Math.round(hz) + (key === "+" ? 1 : -1)),
          ),
        }),
      );
  }
  useEffect(() => {
    let timer = 0;
    const setup = () => {
      if (!r.root || !r.preset) {
        timer = requestAnimationFrame(setup);
        return;
      }
      setReady(true);
    };
    setup();
    const tick = window.setInterval(() => paint((n) => n + 1), 125);
    const beams = r.beams,
      previous = { ...r.overlays };
    return () => {
      cancelAnimationFrame(timer);
      clearInterval(tick);
      r.engineeringPick = undefined;
      r.beams = beams;
      Object.assign(r.overlays, previous);
      r.doorOpen = false;
      r.refresh();
    };
  }, [r]);
  useEffect(() => {
    if (!ready) return;
    setConfirm(false);
    setLinksOpen(false);
    say("");
    list.current?.scrollTo(0, 0);
    r.beams = mode === "PLC I/O";
    for (const k of Object.keys(r.overlays) as (keyof typeof r.overlays)[])
      r.overlays[k] = mode === "Product tracking";
    panel(focus[mode]);
  }, [mode, ready]);
  useEffect(() => {
    if (!ready || !r.root) return;
    const rig = buildCabinet(r);
    r.root.getObjectByName("CP-01")!.add(rig.group);
    r.root.getObjectByName("CP-01-door")!.add(rig.door);
    const hinge = r.root.getObjectByName("CP-01-hinge")!;
    const update = () => {
      rig.group.visible = rig.door.visible =
        r.doorOpen || hinge.rotation.y !== 0;
      if (rig.group.visible) rig.update();
    };
    r.engineeringPaint = update;
    update();
    r.refresh();
    return () => {
      r.engineeringPaint = undefined;
      for (const g of [rig.group, rig.door]) {
        g.removeFromParent();
        disposeModel(g);
      }
    };
  }, [ready, r]);
  useEffect(() => {
    if (!ready || !r.root) return;
    const overlay = traces(r, mode, wire);
    const update = r.engineeringPaint;
    r.root.add(overlay.group);
    r.engineeringPaint = () => {
      update?.();
      overlay.update();
    };
    r.refresh();
    return () => {
      r.engineeringPaint = update;
      overlay.group.removeFromParent();
      disposeModel(overlay.group);
    };
  }, [r, ready, mode, wire, r.doorOpen]);
  const localViewer =
    ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) &&
    location.protocol === "http:";
  const checkServices = localViewer && (linksOpen || mode === "Network");
  useEffect(() => {
    if (!checkServices) return;
    let alive = true;
    setServices(undefined);
    async function check() {
      try {
        const result = await fetch("/__monitor", {
          method: "POST",
          signal: AbortSignal.timeout(2000),
        });
        if (!result.ok) throw Error();
        const { editorPort, plcReady } = await result.json();
        if (alive)
          setServices({
            editorPort:
              Number.isInteger(editorPort) &&
              editorPort > 0 &&
              editorPort <= 65535
                ? editorPort
                : null,
            plcReady: plcReady === true,
          });
      } catch {
        if (alive) setServices({ editorPort: null, plcReady: false });
      }
    }
    void check();
    const id = setInterval(check, 4000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [checkServices]);
  useEffect(() => {
    if (mode === "Network" || mode === "Electrical") r.refresh();
  }, [mqtt?.state, plc?.state, mode, r]);
  useEffect(() => {
    r.engineeringPick = (id) => {
      if (["RUN", "STOP", "−", "+"].includes(id)) {
        keypad(id);
        return;
      }
      if (id === "VFD-01") panel("Drive keypad");
      else if (id === "RIO-01" || id === "HSC-01") {
        setMode("PLC I/O");
        select(
          wires.find(
            (w) => w.device === (id === "HSC-01" ? "ENC-01" : "PE-01"),
          )!,
        );
      } else if (id === "SW-01" || id === "EDGE-01" || id === "IPC-01")
        setMode("Network");
      else if (id === "VIS-01" || id === "LT-01" || id === "CAM-01")
        setMode("Vision");
      else if (id === "SR-01" || id === "SR-02") {
        if (mode === "Safety relays") panel("Safety relays");
        else setMode("Safety relays");
      } else if (id.startsWith("QF")) setMode("Fault finding");
      else if (id.startsWith("XT-")) {
        const first = wires.find((w) => w.bank === id.slice(0, 5));
        if (first) select(first);
        setMode("PLC I/O");
      } else {
        const w = wires.find((w) => w.device === id);
        if (w) {
          select(w);
          setMode("PLC I/O");
        }
      }
    };
  });
  const view = (name: View, label: string = name) => (
    <button onClick={() => panel(name)}>{label}</button>
  );
  const door = (
    <button
      onClick={() => panel(r.doorOpen ? "Control cabinet" : "Cabinet interior")}
    >
      {r.doorOpen ? "Close door" : "Open cabinet"}
    </button>
  );
  const switches = (label: string, bad: boolean, fn: () => void) => (
    <button
      className="faultSwitch"
      aria-pressed={bad}
      onClick={() =>
        act(() => {
          fn();
        })
      }
    >
      <Led on={!bad} label={label} />
      <b>{bad ? "Restore" : "Inject"}</b>
    </button>
  );
  const breaker = (
    id: "controlTrip" | "driveTrip" | "visionTrip",
    label: string,
  ) => switches(label, svc[id], () => s.tripCircuit(id, !svc[id]));
  const defect = (
    <>
      <h3>Test product</h3>
      <select
        aria-label="Defect"
        value={failure}
        onChange={(e) => setFailure(e.target.value as Defect)}
      >
        {defects.map((def) => (
          <option key={def}>{def}</option>
        ))}
      </select>
      <button
        className="wide"
        disabled={!!s.production.next || s.execution === "commissioning"}
        onClick={() =>
          act(() => {
            s.production.next = failure;
          })
        }
      >
        {s.production.next
          ? "Queued · " + s.production.next
          : "Queue next defect"}
      </button>
    </>
  );
  const pneumatic = (
    <>
      <h3>FR-01 · Air supply</h3>
      <Line title="Regulator">{a.bar.toFixed(1)} bar</Line>
      <input
        aria-label="Regulator pressure"
        type="range"
        min="0"
        max="8"
        step=".1"
        value={a.bar}
        onChange={(e) => act(() => (a.bar = Number(e.target.value)))}
      />
      <Line title="PS-01 · 4 bar threshold">
        {a.pressure ? "Available" : "Low"}
      </Line>
      <Line title="SV-01 valve">
        {s.appliedOutputs.SV01_Extend ? "Extend" : "Return"}
      </Line>
      <Line title="CY-01 travel">
        {(a.fraction * d.cy.stroke * 1000).toFixed(1)} mm
      </Line>
      <Line title="Home / extended">
        {format(i.CY01_Retracted)} / {format(i.CY01_Extended)}
      </Line>
      <div className="keys">
        {view("Air supply", "Gauge")}
        {view("Pneumatic pusher", "Pusher")}
        <button
          onClick={() =>
            act(() => {
              a.guardClosed = !a.guardClosed;
            })
          }
        >
          {a.guardClosed ? "Open guard" : "Close guard"}
        </button>
      </div>
      <h3>Reject collection</h3>
      <Line title="Bin inventory">
        {a.binCount} / {s.config.binCapacity}
      </Line>
      <div className="keys">
        {view("Reject chute", "Show bin")}
        <button
          disabled={a.servicing || !a.binCount || m.running}
          onClick={() => act(() => a.empty())}
        >
          {a.servicing ? "Servicing…" : "Empty bin"}
        </button>
      </div>
      <p>Stop the belt and wait for cylinder home before removal.</p>
    </>
  );
  const motor = (
    <>
      <h3>M-01 · Drive measurements</h3>
      <Line title="Motor">{m.motorRPM.toFixed(0)} rpm</Line>
      <Line title="Estimated load">{(svc.load * 100).toFixed(1)}%</Line>
      <Line title="Estimated current">{svc.current.toFixed(2)} A</Line>
      <Line title="Estimated temperature">{svc.temperature.toFixed(1)} °C</Line>
    </>
  );
  const driver = (
    <>
      <h3>VFD-01 · Frequency</h3>
      <div className="vfd">
        <span>
          {m.fault
            ? "FAULT"
            : !m.ready
              ? "OFFLINE"
              : m.running
                ? "RUN"
                : "STOP"}
        </span>
        <strong>{m.actualHz.toFixed(1)} Hz</strong>
      </div>
      <Line title="Setpoint / reference">
        {(s.requests.speed / d.metresPerHz).toFixed(1)} /{" "}
        {m.referenceHz.toFixed(1)} Hz
      </Line>
      <div className="keys">
        {["−", "+", "RUN", "STOP"].map((k) => (
          <button key={k} onClick={() => keypad(k)}>
            {k}
          </button>
        ))}
      </div>
    </>
  );
  const controller = controllerLabel(s.execution, plc?.state);
  const linkState =
    s.execution === "local" ? "Online" : (plc?.state ?? "Connecting");
  const editorUrl = services?.editorPort
    ? "http://127.0.0.1:" + services.editorPort + "/"
    : null;
  const edgeQuery = r.toggleMqtt ? "&mode=edge" : "";
  const resetRun = () => {
    if (confirm) {
      r.reset();
      setConfirm(false);
      say("Run reset");
    } else setConfirm(true);
  };
  const statusEvent = s.history.alarms.events.find(
    (e) => e.returned === null && e.acknowledged === null,
  );
  const relaySummary = (
    <>
      <Line title="SR-01 · Emergency stop">{s.relayStatus("SR-01")}</Line>
      <Line title="SR-02 · Guard">{s.relayStatus("SR-02")}</Line>
      <button className="wide" onClick={() => setMode("Safety relays")}>
        Inspect safety relays
      </button>
    </>
  );
  const coils = (
    <>
      <Line title="KA-01 · Motor enable">
        {format(s.appliedOutputs.Drive_Enable)}
      </Line>
      <Line title="KA-02 · Valve coil">
        {format(s.appliedOutputs.SV01_Extend)}
      </Line>
    </>
  );
  const alarms = (
    <>
      <div className="keys">
        <button
          disabled={!statusEvent}
          onClick={() =>
            act(
              () =>
                statusEvent &&
                r.operator.send({ type: "acknowledge", id: statusEvent.id }),
            )
          }
        >
          Acknowledge
        </button>
        <button
          onClick={() => act(() => r.operator.send({ type: "resetFault" }))}
        >
          Reset fault
        </button>
      </div>
      {s.history.alarms.events.slice(0, 4).map((event) => (
        <p key={event.id}>
          {event.raised.toFixed(2)} s · {event.equipment} · {event.description}{" "}
          ·{" "}
          {event.returned !== null
            ? "Cleared"
            : event.acknowledged !== null
              ? "Acknowledged"
              : "Active"}
        </p>
      ))}
    </>
  );
  return (
    <aside className="bench" aria-label="Engineering views" inert={inert}>
      <div className="benchHead">
        <div>
          <small>IC-01 / ENGINEERING</small>
          <div className="selectMode">
            <h2>
              {mode}
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  d="m6 9 6 6 6-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
            </h2>
            <select
              aria-label="Engineering view"
              value={mode}
              onChange={(e) => setMode(e.target.value as Mode)}
            >
              {modes.map((name, index) => (
                <option key={name} value={name}>
                  {String(index + 1).padStart(2, "0")}　{name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          className="benchClose"
          onClick={close}
          aria-label="Close engineering"
        >
          ×
        </button>
        <div className="controllerLine">
          <span role="status" data-state={linkState}>
            {controller}
          </span>
          <button
            aria-expanded={linksOpen}
            aria-controls="viewer-links"
            onClick={() => {
              setLinksOpen(!linksOpen);
              list.current?.scrollTo(0, 0);
            }}
          >
            Links <span aria-hidden="true">{linksOpen ? "−" : "+"}</span>
          </button>
        </div>
      </div>
      <div className="benchBody" ref={list}>
        <nav id="viewer-links" aria-label="Viewer links" hidden={!linksOpen}>
          <p>Controller links start a new run in this tab.</p>
          <a href="?debug=1">Simulated PLC</a>
          {localViewer && import.meta.env.DEV && (
            <a href={"?controller=openplc&engineering=plcstudio" + edgeQuery}>
              PLC Studio · Program and learn
            </a>
          )}
          {localViewer &&
            (!services ? (
              <p>Checking local services…</p>
            ) : (
              <>
                {services.plcReady ? (
                  <>
                    <a href={"?controller=openplc&debug=1" + edgeQuery}>
                      Virtual PLC
                    </a>
                    <a
                      href={"?controller=openplc&shadow=1&debug=1" + edgeQuery}
                    >
                      Simulated PLC · Comparison
                    </a>
                    <a href={"?controller=openplc&empty=1&debug=1" + edgeQuery}>
                      Virtual PLC · Empty belt
                    </a>
                  </>
                ) : (
                  <p>Virtual PLC unavailable</p>
                )}
                {editorUrl ? (
                  <a href={editorUrl} target="_blank" rel="noopener noreferrer">
                    Node-RED editor ↗
                  </a>
                ) : (
                  <p>Node-RED unavailable</p>
                )}
              </>
            ))}
        </nav>
        {fault && (
          <div className="banner" role="alert">
            {fault}
            {mode !== "Fault finding" && (
              <button onClick={() => setMode("Fault finding")}>
                Diagnose →
              </button>
            )}
          </div>
        )}
        {mode === "PLC Studio" && (
          <Suspense fallback={<p>Loading PLC Studio…</p>}>
            <Studio runtime={r} local={localViewer} />
          </Suspense>
        )}
        {mode === "Mechanical" && (
          <>
            <h3>CV-01 · Material flow</h3>
            <Line title="Belt speed">{m.speed.toFixed(3)} m/s</Line>
            <Line title="Introduced">{s.state.introduced}</Line>
            <Line title="In process">{s.state.active}</Line>
            <Line title="Discharged / rejected">
              {s.state.discharged} / {s.state.rejected}
            </Line>
            <div className="keys">
              {view("Overview")}
              {view("Encoder")}
              {view("Reject chute")}
            </div>
            {motor}
            {defect}
          </>
        )}
        {mode === "Electrical" && (
          <>
            <h3>CP-01 · Control cabinet</h3>
            <p>
              Left · Sensors, outputs and panel I/O. Right · QS01, drive and
              mains. The motor cable runs directly from VFD-01 through its own
              gland.
            </p>
            <div className="keys">
              {door}
              {view("I/O rack")}
              {view("Drive keypad")}
            </div>
            <Line title="PSU-01 · Control bus">
              {i.QS01_Power ? "24 V DC" : "Off"}
            </Line>
            {relaySummary}
            {coils}
            <div className="keys">
              <button onClick={() => act(() => s.panel("QS01"))}>
                QS01 · {i.QS01_Power ? "Isolate" : "Energise"}
              </button>
              <button onClick={() => setMode("PLC I/O")}>Trace I/O</button>
            </div>
            {driver}
            {motor}
            <p>
              Illustrative low-voltage controls and drive estimates. The cabinet
              is a virtual cutaway for inspection.
            </p>
          </>
        )}
        {mode === "Safety relays" && (
          <>
            <h3>CP-01 · Simulated safety circuit</h3>
            <div className="keys">
              <button onClick={() => setMode("Electrical")}>Cabinet</button>
              <button onClick={() => setMode("Fault finding")}>
                Fault finding
              </button>
            </div>
            <Line title="Control supply">
              {i.QS01_Power ? "24 V DC" : "Off"}
            </Line>
            {(["SR-01", "SR-02"] as const).map((id) => {
              const stop = id === "SR-01",
                ok = stop ? !i.ES01_Latched : a.guardClosed;
              const status = s.relayStatus(id);
              const input = wires.find((w) => w.relay === id)!;
              return (
                <section key={id} className="safetyRelay" data-state={status}>
                  <Line title={id + (stop ? " · E-stop" : " · Guard")}>
                    {status}
                  </Line>
                  <Line title={input.device + " · Input"}>
                    {stop
                      ? ok
                        ? "Released"
                        : "Latched"
                      : ok
                        ? "Closed"
                        : "Open"}
                  </Line>
                  <Line title="Output contact">
                    {status === "Ready" ? "Closed" : "Open"}
                  </Line>
                  <div className="keys">
                    <button
                      onClick={() =>
                        act(() => {
                          if (stop) return s.panel("ES01");
                          a.guardClosed = !a.guardClosed;
                        })
                      }
                    >
                      {stop
                        ? ok
                          ? "Press E-stop"
                          : "Release E-stop"
                        : ok
                          ? "Open guard"
                          : "Close guard"}
                    </button>
                    <button
                      onClick={() => {
                        select(input);
                        setMode("PLC I/O");
                      }}
                    >
                      Trace {input.device}
                    </button>
                  </div>
                </section>
              );
            })}
            <Line title="Motion permission">
              {s.motionPermitted ? "Enabled" : "Inhibited"}
            </Line>
            {coils}
            <p>
              {!i.QS01_Power
                ? "Restore the control supply in Fault finding."
                : !s.motionPermitted
                  ? "Release the E-stop and close the guard. At standstill, acknowledge the alarm and reset the fault. Start separately."
                  : "Both relay contacts are closed. The controller still commands the drive and valve."}
            </p>
            {alarms}
          </>
        )}
        {mode === "Pneumatic" && (
          <>
            {pneumatic}
            {alarms}
            {defect}
          </>
        )}
        {mode === "PLC I/O" && (
          <>
            <button className="wide" onClick={() => setMode("PLC Studio")}>
              PLC Studio · Program and learn →
            </button>
            <h3>Trace a signal</h3>
            <select
              aria-label="Trace signal"
              value={wire.key}
              onChange={(e) =>
                select(wires.find((w) => w.key === e.target.value)!)
              }
            >
              {wires.map((w) => (
                <option key={w.key} value={w.key}>
                  {w.device} · {w.label}
                </option>
              ))}
            </select>
            <div className="traceRead">
              <b>{wire.address ?? "Derived"}</b>
              <strong>
                {format(read(s, wire.key))} {wire.unit}
              </strong>
            </div>
            <code>{wire.key}</code>
            {wire.relay && (
              <Line title={wire.relay + " · Relay feedback"}>
                {s.relayStatus(wire.relay)}
              </Line>
            )}
            <ol className="path">
              {route(wire, s.external).map((node, k) => (
                <li key={k}>{node}</li>
              ))}
            </ol>
            {wire.address && (
              <p>
                {wire.terminal
                  ? "Wire W" +
                    wire.wire +
                    " · " +
                    wire.bank +
                    " / " +
                    wire.terminal
                  : "Process data"}{" "}
                · {wire.output ? "Output" : "Input"} ·{" "}
                {s.external ? "Modbus TCP" : "Reference mapping"}
              </p>
            )}
            <div className="keys">
              {view("Overview", "Field")}
              {view("Cabinet interior", "Terminals")}
              {view("I/O rack", "Modules")}
            </div>
            <Counter runtime={r} />
            <h3>Process image</h3>
            {wires.map((w) => (
              <button
                className="wireRow"
                key={w.key}
                aria-pressed={w === wire}
                onClick={() => {
                  select(w);
                  list.current?.scrollTo(0, 0);
                }}
              >
                <span>
                  {w.device} · {w.label}
                </span>
                <b>{format(read(s, w.key))}</b>
              </button>
            ))}
          </>
        )}
        {mode === "Network" && (
          <>
            <h3>SW-01 · Modelled Ethernet</h3>
            <div className="keys">
              {view("Cabinet interior", "Panel")}
              {view("I/O rack", "Switch")}
              {view("Overview", "Field")}
            </div>
            <div className="portMap">
              {portNames.map((name, k) => (
                <Line key={name} title={"P" + (k + 1) + "  " + name}>
                  <Led on={connected[k]} label={connected[k] ? "Up" : "Down"} />
                </Line>
              ))}
            </div>
            <h3>Controller link</h3>
            <Line title="Modbus TCP">{plc?.state ?? "Local control"}</Line>
            {plc && (
              <>
                <Line title="Exchanges">{plc.exchanges}</Line>
                <Line title="Latest round trip">{plc.rtt.toFixed(2)} ms</Line>
                <Line title="Achieved speed">{plc.rate.toFixed(2)}×</Line>
                {plc.detail && <p>{plc.detail}</p>}
              </>
            )}
            <Line title="Plant step">{d.stepSeconds * 1000} ms</Line>
            <h3>EDGE-01 · Monitoring</h3>
            <Line title="Mosquitto">
              {r.mqttSuspended ? "Suspended" : (mqtt?.state ?? "Disabled")}
            </Line>
            <Line title="Messages published">{mqtt?.published ?? 0}</Line>
            {localViewer && (
              <Line title="Node-RED editor">
                {editorUrl ? (
                  <a target="_blank" rel="noopener noreferrer" href={editorUrl}>
                    Reachable
                  </a>
                ) : services ? (
                  "Unavailable"
                ) : (
                  "Checking"
                )}
              </Line>
            )}
            {r.toggleMqtt && (
              <button
                className="wide"
                onClick={() => act(() => r.toggleMqtt?.())}
              >
                {r.mqttSuspended ? "Resume MQTT" : "Suspend MQTT"}
              </button>
            )}
            <p>
              Port LEDs illustrate the proposed hardware. Exchange and publish
              counts come from this browser session. Editor reachability does
              not verify flow execution.
            </p>
          </>
        )}
        {mode === "Vision" && (
          <>
            <h3>VIS-01 · Last acquisition</h3>
            {r.captured && cameraOnline ? (
              <VisionImage runtime={r} />
            ) : (
              <p>
                {cameraOnline
                  ? "Waiting for the next camera trigger."
                  : "Camera offline"}
              </p>
            )}
            <Line title="CAM-01">
              {cameraOnline ? (s.inspection.status ?? "Ready") : "Offline"}
            </Line>
            <Line title="Image / track">
              {r.captured?.id ?? "—"} / {r.captured?.correlationId ?? "—"}
            </Line>
            <Line title="LT-01 · Exposure">
              {(s.config.inspectionModel.exposureSeconds * 1000).toFixed(2)} ms
            </Line>
            <Line title="Processor">{s.config.inspectionModel.hardware}</Line>
            {v && (
              <>
                <h3>Last result · #{v.id}</h3>
                <Line title="Classification">{v.defect ?? v.status}</Line>
                <Line title="Processing">{v.processingMs.toFixed(1)} ms</Line>
                <Line title="Simulated confidence">
                  {v.confidence === undefined
                    ? "—"
                    : (100 * v.confidence).toFixed(1) + "%"}
                </Line>
                <Line title="Decision">
                  {v.status === "Pass"
                    ? "Accept"
                    : v.status === "Fail"
                      ? "Reject"
                      : "Check fault"}
                </Line>
              </>
            )}
            <div className="keys">
              {view("Vision station", "Camera")}
              {view("Inspection camera", "Lens")}
              {view("Vision hardware", "Processor")}
            </div>
            <p>
              Rendered image with simulated verdicts. Confidence estimates
              feature visibility from exposure, blur and alignment.
            </p>
            {defect}
          </>
        )}
        {mode === "Product tracking" && (
          <>
            <h3>Live encoder overlays</h3>
            {(Object.keys(overlayNames) as (keyof typeof overlayNames)[]).map(
              (key) => (
                <label className="check" key={key}>
                  <input
                    type="checkbox"
                    checked={r.overlays[key]}
                    onChange={() =>
                      act(() => {
                        r.overlays[key] = !r.overlays[key];
                      })
                    }
                  />
                  {overlayNames[key]}
                </label>
              ),
            )}
            <Line title="Braking distance">
              {(s.tracking.braking * 1000).toFixed(0)} mm
            </Line>
            <Line title="Reject target">{s.sequence.target?.id ?? "—"}</Line>
            <h3>Tracks · {s.tracking.active.length}</h3>
            {s.tracking.active.map((t) => (
              <Line key={t.id} title={"#" + t.id + " · " + t.stage}>
                {(t.centre * 1000).toFixed(0)} mm
              </Line>
            ))}
            {defect}
            <Counter runtime={r} />
          </>
        )}
        {mode === "Fault finding" && (
          <>
            <h3>Simulated faults</h3>
            <p>
              Inject one fault, observe the response, then restore the device.
              Acknowledge and reset a recoverable alarm at standstill.
            </p>
            {breaker("controlTrip", "QF-01 · Control supply")}
            {svc.controlTrip || i.QS01_Power ? null : (
              <button
                className="wide"
                onClick={() => act(() => s.panel("QS01"))}
              >
                Energise QS01
              </button>
            )}
            {breaker("driveTrip", "QF-02 · Motor drive")}
            {breaker("visionTrip", "QF-03 · Vision power")}
            {relaySummary}
            {switches("ES01 · Emergency stop", i.ES01_Latched, () =>
              s.panel("ES01"),
            )}
            {switches("GS-01 · Guard open", !a.guardClosed, () => {
              a.guardClosed = !a.guardClosed;
              panel("Pneumatic pusher");
            })}
            {switches("PS-01 · Low pressure", !a.pressure, () => {
              a.pressure = !a.pressure;
              panel("Air supply");
            })}
            {switches("CY-01 · Jam", a.stuck, () => (a.stuck = !a.stuck))}
            {switches(
              "PE-04 · Missing confirmation",
              a.maskConfirmation,
              () => (a.maskConfirmation = !a.maskConfirmation),
            )}
            {switches(
              "ENC-01 · Feedback loss",
              !svc.encoderConnected,
              () => (svc.encoderConnected = !svc.encoderConnected),
            )}
            {switches(
              "CAM-01 · Link loss",
              !svc.cameraConnected,
              () => (svc.cameraConnected = !svc.cameraConnected),
            )}
            {r.toggleMqtt &&
              switches("MQTT · Suspend telemetry", r.mqttSuspended, () =>
                r.toggleMqtt?.(),
              )}
            {plc && (
              <button
                className="wide"
                disabled={plc.state !== "Online"}
                onClick={() => act(() => r.disconnectPlc?.())}
              >
                Disconnect this PLC session
              </button>
            )}
            <h3>Alarm history</h3>
            {alarms}
            <p>
              PLC loss or tracking errors can require a new run. Reset discards
              stock and counters.
            </p>
            <button className="wide" onClick={resetRun}>
              {confirm
                ? "Confirm reset and discard run"
                : "Reset run and reconnect"}
            </button>
            <div className="keys">
              {door}
              {view("Cabinet interior", "Protection")}
            </div>
          </>
        )}
      </div>
      <div className="benchFoot">
        {notice && <p role="status">{notice}</p>}
        <Line title={s.status === "Running" ? s.state.mode : s.status}>
          {s.state.time.toFixed(2)} s
        </Line>
        <div className="keys">
          <button
            disabled={
              !!fault ||
              !i.SA01_Auto ||
              !s.motionPermitted ||
              (s.external && plc?.state !== "Online")
            }
            onClick={() => act(() => r.operator.send({ type: "start" }))}
          >
            Start
          </button>
          <button onClick={() => act(() => r.operator.send({ type: "stop" }))}>
            Stop
          </button>
          <button
            onClick={() =>
              act(() => (s.status === "Paused" ? s.resume() : s.pause()))
            }
          >
            {s.status === "Paused" ? "Resume" : "Pause"}
          </button>
        </div>
      </div>
    </aside>
  );
}
