import type { Runtime } from "../runtime";
import type { ControllerOutputs, ControllerReport } from "../sim/io";
import { encode, decode, difference } from "./protocol";

export interface LinkStatus {
  state: "Connecting" | "Online" | "Offline" | "Programming";
  detail: string;
  exchanges: number;
  mismatch: number;
  rtt: number;
  rate: number;
}
const timeout = 750;
type Transaction = {
  frame: DataView;
  expected?: ControllerOutputs;
  probe?: boolean;
};

// Single flight in control mode. In shadow mode the plant never waits for a reply.
export function attach(runtime: Runtime, notify: (status: LinkStatus) => void) {
  const s = runtime.sim;
  const empty = s.execution === "commissioning";
  const status: LinkStatus = {
    state: "Connecting",
    detail: "",
    exchanges: 0,
    mismatch: 0,
    rtt: 0,
    rate: 0,
  };
  let socket: WebSocket | undefined;
  let version = 0,
    epoch = 0,
    serial = 0,
    sentAt = 0,
    next = 0;
  let timer: number | undefined, watch: number | undefined;
  let flight: Transaction | undefined, held: ControllerReport | undefined;
  const queue: Transaction[] = [];
  let single = false,
    disposed = false;
  let lastTime = 0,
    lastSample = 0;

  function close() {
    version++;
    clearTimeout(timer);
    clearTimeout(watch);
    socket?.close();
    socket = undefined;
    flight = held = undefined;
    queue.length = 0;
    epoch = serial = 0;
    single = false;
  }
  function fail(reason: string) {
    close();
    status.state = "Offline";
    status.detail = reason;
    status.rate = 0;
    if (s.external) {
      s.loseControl();
      runtime.refresh();
      runtime.onUpdate?.();
    }
    notify({ ...status });
  }
  function guard(action: () => void) {
    try {
      action();
    } catch (error) {
      fail(error instanceof Error ? error.message : "PLC exchange failed");
    }
  }
  function transmit(item: Transaction) {
    if (socket?.readyState !== WebSocket.OPEN) throw Error("PLC disconnected");
    flight = item;
    sentAt = performance.now();
    socket.send(item.frame);
    watch = window.setTimeout(() => fail("No PLC reply"), timeout);
  }
  function schedule(ms: number) {
    clearTimeout(timer);
    timer = window.setTimeout(() => guard(pump), ms);
  }
  function pump() {
    if (flight || status.state !== "Online") return;
    if (!s.external) {
      const item = queue.shift();
      if (item) transmit(item);
      return;
    }
    if (s.status === "Hidden" || (s.status === "Paused" && !single)) {
      next = 0;
      schedule(50);
      return;
    }
    if (held) {
      const { mechanical: m, outputs: o } = s.state;
      const travel = m.travel,
        introduced = s.state.introduced,
        button = s.panelMoving,
        valve = o.SV01_Extend,
        revision = s.station.revision,
        fault = s.sequence.fault,
        lights = [
          o.StackLight_Amber,
          o.StackLight_Green,
          o.StackLight_Red,
        ].join();
      const update = held;
      held = undefined;
      single = false;
      s.completeExchange(update);
      if (
        travel !== m.travel ||
        introduced !== s.state.introduced ||
        button ||
        valve !== o.SV01_Extend ||
        s.station.revision !== revision ||
        runtime.capture ||
        s.panelMoving ||
        fault !== s.sequence.fault ||
        lights !==
          [o.StackLight_Amber, o.StackLight_Green, o.StackLight_Red].join()
      )
        runtime.refresh();
      if (
        fault !== s.sequence.fault ||
        s.state.inputs.Inspection_ResultAvailable
      )
        runtime.onUpdate?.();
      if (s.status !== "Running") {
        schedule(50);
        return;
      }
    }
    const now = performance.now();
    if (next - now > 0.75) {
      schedule(next - now);
      return;
    }
    const period = (s.config.stepSeconds * 1000) / s.multiplier;
    next = Math.max(next + period, now);
    const frame = s.beginExchange(() => encode(s, epoch, serial++, empty));
    transmit({ frame });
  }
  function receive(data: unknown) {
    if (!epoch) {
      epoch = Number(data);
      if (!Number.isInteger(epoch) || epoch < 1 || epoch > 0xffffffff)
        throw Error("Bad PLC session");
      clearTimeout(watch);
      // A stopped, empty image must be acknowledged before accepting a Start.
      const frame = encode(s, epoch, serial++, empty);
      frame.setUint16(10, 2);
      transmit({ frame, probe: true });
      return;
    }
    if (!flight || !(data instanceof ArrayBuffer))
      throw Error("Unexpected PLC response");
    const item = flight;
    flight = undefined;
    clearTimeout(watch);
    status.rtt = performance.now() - sentAt;
    if (status.rtt > timeout) throw Error("Stale PLC response");
    const reply = decode(new DataView(data), item.frame);
    if (item.probe) {
      if (
        reply.outputs.Drive_Enable ||
        reply.outputs.Feed_Enable ||
        reply.outputs.SV01_Extend ||
        reply.fault
      )
        throw Error("PLC failed initial stop");
      if (s.external) s.requests.command = null;
      status.state = "Online";
      status.detail = "";
      lastSample = performance.now();
      lastTime = s.state.time;
      next = lastSample;
      notify({ ...status });
    } else {
      status.exchanges++;
      if (item.expected) {
        const diff = difference(item.expected, reply.outputs);
        if (diff.length) {
          status.mismatch++;
          status.detail =
            "Scan " + item.frame.getUint32(6) + " · " + diff.join(", ");
          if (status.mismatch === 1)
            console.warn(
              "PLC shadow difference",
              status.detail,
              new Uint8Array(item.frame.buffer),
              item.expected,
              reply.outputs,
            );
        }
      } else held = reply;
    }
    pump();
  }
  async function connect() {
    if (disposed) return;
    close();
    const current = version;
    status.state = "Connecting";
    status.detail = "";
    status.exchanges = status.mismatch = status.rate = status.rtt = 0;
    notify({ ...status });
    try {
      // The first WebGL frame can compile shaders synchronously. Do not count
      // initial scene construction against a live control watchdog.
      while (!runtime.sceneReady) {
        await new Promise(requestAnimationFrame);
        if (version !== current) return;
      }
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      if (version !== current) return;
      if (s.external && s.state.time > 0) throw Error("Reset required");
      const response = await fetch("/__plc", {
        method: "POST",
        signal: AbortSignal.timeout(3000),
      });
      const config = await response.json();
      if (version !== current) return;
      if (!config.token || !Number.isInteger(config.port)) throw Error();
      const ws = (socket = new WebSocket(
        "ws://127.0.0.1:" + config.port + "/io",
      ));
      ws.binaryType = "arraybuffer";
      watch = window.setTimeout(() => fail("PLC handshake timed out"), 4000);
      ws.onopen = () => {
        if (version === current) ws.send(config.token);
      };
      ws.onmessage = (e) => {
        if (version === current) guard(() => receive(e.data));
      };
      ws.onclose = (e) => {
        if (version === current) fail(e.reason || "Check pnpm plc:up");
      };
    } catch {
      if (version === current) fail("Check pnpm plc:up");
    }
  }
  if (!s.external)
    s.compareScan = () => {
      if (status.state !== "Online") return;
      guard(() => {
        if (queue.length >= 64) throw Error("Shadow queue full");
        queue.push({
          frame: encode(s, epoch, serial++, false),
          expected: { ...s.state.outputs },
        });
        pump();
      });
    };
  s.requestStep = () => {
    if (status.state === "Online") {
      single = true;
      guard(pump);
    }
  };
  s.onReset = () => {
    void connect();
  };
  const update = window.setInterval(() => {
    if (status.state !== "Online") return;
    const now = performance.now();
    status.rate = ((s.state.time - lastTime) * 1000) / (now - lastSample);
    lastTime = s.state.time;
    lastSample = now;
    notify({ ...status });
  }, 500);
  const leave = () => fail("Session closed");
  runtime.disconnectPlc = () => fail("Simulated PLC link loss");
  runtime.beginProgramming = () => {
    close();
    s.pause();
    status.state = "Programming";
    status.detail =
      "Download in progress. The plant will reset after the PLC starts.";
    status.rate = 0;
    notify({ ...status });
  };
  window.addEventListener("pagehide", leave);
  queueMicrotask(() => void connect());
  return () => {
    disposed = true;
    runtime.disconnectPlc = undefined;
    runtime.beginProgramming = undefined;
    close();
    clearInterval(update);
    window.removeEventListener("pagehide", leave);
    s.compareScan = s.requestStep = s.onReset = undefined;
  };
}
