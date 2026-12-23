import { useEffect, useRef, useState } from "react";
import mqtt from "mqtt";
import type { Runtime } from "../runtime";
import { startEdge, type Diagnostics } from "./connection";
import { rates } from "./contracts";
import "./edge.css";

export default function EdgeStatus({ runtime }: { runtime: Runtime }) {
  const sim = runtime.sim;
  const [state, set] = useState<Diagnostics>();
  const [expanded, toggle] = useState(false);
  const expandedRef = useRef(false);
  const session = useRef<ReturnType<typeof startEdge> | null>(null);
  useEffect(() => {
    const start = () => {
      if (runtime.mqttSuspended) return;
      session.current ??= startEdge(sim, mqtt.connect, (info) => {
        runtime.mqtt = info;
        set((previous) =>
          !expandedRef.current && previous?.state === info.state
            ? previous
            : info,
        );
      });
    };
    const stop = () => {
      session.current?.dispose();
      session.current = null;
    };
    runtime.toggleMqtt = () => {
      runtime.mqttSuspended = !runtime.mqttSuspended;
      if (runtime.mqttSuspended) {
        stop();
        runtime.mqtt = undefined;
        set(undefined);
      } else start();
    };
    start();
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", start);
    return () => {
      runtime.toggleMqtt = undefined;
      stop();
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", start);
    };
  }, [sim, runtime]);
  const online = state?.state === "Connected";
  return (
    <aside className="edge">
      <button
        className="surface"
        aria-expanded={expanded}
        onClick={() => {
          expandedRef.current = !expanded;
          toggle(!expanded);
        }}
      >
        <i data-online={online} />
        Edge · MQTT{" "}
        {runtime.mqttSuspended ? "Suspended" : (state?.state ?? "Connecting")}
      </button>
      {expanded && state && (
        <div className="surface edgeDetails">
          <strong>IC-01 · Edge monitoring</strong>
          <p>{state.broker}</p>
          <small>Simulation instance</small>
          <code>{state.instanceId}</code>
          <dl>
            <dt>Telemetry</dt>
            <dd>
              {online && state.last >= state.since
                ? "Publishing"
                : online
                  ? "Starting"
                  : "Offline"}
            </dd>
            <dt>Published</dt>
            <dd>{state.published}</dd>
            <dt>Last publish</dt>
            <dd>
              {state.last ? new Date(state.last).toLocaleTimeString() : "—"}
            </dd>
            <dt>Connected</dt>
            <dd>
              {online
                ? Math.floor((Date.now() - state.since) / 1000) + " s"
                : "—"}
            </dd>
          </dl>
          <p>
            Encoder {rates.encoder} Hz · Drive {rates.drive} Hz
            <br />
            Metrics {rates.metrics} Hz · Heartbeat {rates.heartbeat} Hz
          </p>
          {state.error && <p>Last error · {state.error}</p>}
          <button onClick={() => void session.current?.reconnect()}>
            Reconnect MQTT
          </button>
        </div>
      )}
    </aside>
  );
}
