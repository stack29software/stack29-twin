import type { MqttClient, IClientOptions } from "mqtt";
import type { Simulation } from "../sim/engine.ts";
import { Telemetry } from "./telemetry.ts";
import { rates, type Publication } from "./contracts.ts";

type Settings = { broker: string; password: string };
type Dial = (url: string, options: IClientOptions) => MqttClient;
export type Diagnostics = {
  instanceId: string;
  broker: string;
  state: "Connecting" | "Connected" | "Retrying";
  error: string;
  published: number;
  last: number;
  since: number;
};
export function backoff(attempt: number) {
  return Math.min(15000, 1000 * 2 ** attempt);
}

export async function settings(): Promise<Settings> {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname))
    throw Error("Edge monitoring requires a local viewer");
  const response = await fetch("/__edge", {
    method: "POST",
    signal: AbortSignal.timeout(4000),
  });
  const cfg = await response.json();
  const url = new URL(cfg.broker);
  if (
    !["ws:", "wss:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !cfg.password ||
    cfg.password === "GENERATE"
  )
    throw Error("Missing local edge configuration");
  return { broker: url.href, password: cfg.password };
}

// Each retry gets a fresh clean session. Stale callbacks cannot affect a newer one.
export function startEdge(
  sim: Simulation,
  dial: Dial,
  report: (info: Diagnostics) => void,
  getSettings = settings,
  instanceId = crypto.randomUUID(),
  hz = rates,
) {
  const info: Diagnostics = {
    instanceId,
    broker: "Local Mosquitto",
    state: "Connecting",
    error: "",
    published: 0,
    last: 0,
    since: 0,
  };
  let generation = 0,
    attempt = 0,
    pending = 0,
    disposed = false;
  let client: MqttClient | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let socket: WebSocket | undefined;
  // Defer socket writes until the current batch of fixed scans has returned.
  let queued = 0;
  const feed = new Telemetry(
    sim,
    instanceId,
    (p) => {
      if (queued >= 64) {
        failed("MQTT backlog limit reached");
        return;
      }
      const token = generation;
      queued++;
      queueMicrotask(() => {
        queued--;
        if (token === generation) observe(() => publish(p));
      });
    },
    hz,
  );
  function close(graceful: boolean) {
    generation++;
    clearTimeout(retry);
    feed.disconnect();
    const old = client;
    client = undefined;
    pending = 0;
    info.since = 0;
    if (old) {
      if (graceful && old.connected) {
        const p = feed.status("closed");
        old.publish(p.topic, p.payload, {
          qos: 1,
          retain: true,
          properties: { messageExpiryInterval: 60 },
        });
        old.end(false);
      } else old.end(true);
    }
    socket = undefined;
  }
  function failed(reason: string) {
    if (disposed || info.state === "Retrying") return;
    info.error = reason;
    info.state = "Retrying";
    close(false);
    retry = setTimeout(connect, backoff(attempt++));
    report({ ...info });
  }
  function publish(p: Publication) {
    const target = client;
    if (!target?.connected) return;
    if (pending >= 64 || (socket?.bufferedAmount ?? 0) > 65536) {
      failed("MQTT backlog limit reached");
      return;
    }
    pending++;
    target.publish(
      p.topic,
      p.payload,
      {
        qos: p.qos,
        retain: p.retain,
        properties: { messageExpiryInterval: p.retain ? 120 : 10 },
      },
      (err) => {
        if (target !== client) return;
        pending--;
        if (err) {
          failed("Publish refused");
          return;
        }
        info.published++;
        info.last = Date.now();
      },
    );
  }
  function observe(action: () => void) {
    try {
      action();
    } catch {
      failed("Telemetry unavailable");
    }
  }
  async function connect() {
    if (disposed) return;
    close(false);
    const token = generation;
    info.state = "Connecting";
    report({ ...info });
    try {
      const cfg = await getSettings();
      if (token !== generation) return;
      info.broker = cfg.broker;
      const next = (client = dial(cfg.broker, {
        username: "twin",
        password: cfg.password,
        clientId: instanceId,
        protocolVersion: 5,
        clean: true,
        connectTimeout: 5000,
        keepalive: 15,
        reconnectPeriod: 0,
        queueQoSZero: false,
        resubscribe: false,
        createWebsocket: (url, protocols) =>
          (socket = new WebSocket(url, protocols)),
        will: {
          ...feed.status("will"),
          properties: { messageExpiryInterval: 60 },
        },
      }));
      next.on("error", () => {
        if (token === generation) failed("Broker or authentication error");
      });
      next.once("close", () => {
        if (token === generation) failed("Broker disconnected");
      });
      next.once("connect", () => {
        if (token !== generation) return;
        attempt = 0;
        info.state = "Connected";
        info.since = Date.now();
        observe(() => feed.connect());
        report({ ...info });
      });
    } catch {
      if (token === generation)
        failed("Check pnpm edge:up and local Vite configuration");
    }
  }
  const onUpdate: NonNullable<Simulation["onUpdate"]> = (change) =>
    observe(() => feed.update(change));
  sim.onUpdate = onUpdate;
  // Defer startup past React Strict Mode's throwaway effect.
  queueMicrotask(connect);
  const sample = setInterval(() => observe(() => feed.tick()), 25);
  const stats = setInterval(() => report({ ...info }), 1000);
  return {
    reconnect: connect,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (sim.onUpdate === onUpdate) sim.onUpdate = undefined;
      clearInterval(sample);
      clearInterval(stats);
      close(true);
    },
  };
}
