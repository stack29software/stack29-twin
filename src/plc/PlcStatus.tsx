import { useEffect, useState } from "react";
import type { Runtime } from "../runtime";
import { attach, type LinkStatus } from "./link";
import "./plc.css";
export default function PlcStatus({ runtime }: { runtime: Runtime }) {
  const [status, set] = useState<LinkStatus>();
  const [open, toggle] = useState(false);
  useEffect(
    () =>
      attach(runtime, (info) => {
        runtime.plc = info;
        set(info);
      }),
    [runtime],
  );
  const s = runtime.sim;
  const label =
    s.execution === "shadow"
      ? "Shadow"
      : s.execution === "commissioning"
        ? "Empty belt"
        : "Control";
  const online = status?.state === "Online";
  return (
    <aside className="plc">
      <div className="surface plcBar">
        <button aria-expanded={open} onClick={() => toggle(!open)}>
          OpenPLC · {label} · {status?.state ?? "Connecting"}
        </button>
        {online && s.external && (
          <button
            className="plcRun"
            onClick={() =>
              runtime.operator.send({
                type: s.sequence.enabled ? "stop" : "start",
              })
            }
          >
            {s.sequence.enabled ? "Stop" : "Start"}
          </button>
        )}
      </div>
      {status && (open || status.state === "Offline") && (
        <section className="surface">
          <strong>
            {s.external
              ? online
                ? "OpenPLC controls IC-01"
                : "IC-01 control unavailable"
              : "TypeScript controls IC-01"}
          </strong>
          {online && (
            <p>
              {status.exchanges} scans · {status.rtt.toFixed(1)} ms round trip
              <br />
              Simulation {status.rate.toFixed(2)}×{" "}
              {s.external ? "" : "· " + status.mismatch + " differences"}
            </p>
          )}
          {status.detail && <p>{status.detail}</p>}
          {!online && s.external && (
            <p>
              Plant held. Reset clears the current run. Start separately after
              connection.
            </p>
          )}
          {status.state === "Offline" && (
            <button onClick={() => runtime.reset()}>
              Reset run and reconnect
            </button>
          )}
        </section>
      )}
    </aside>
  );
}
