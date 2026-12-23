import type { Simulation } from "../sim/engine.ts";
import {
  machine,
  configuration,
  metrics,
  rejector,
  sensors,
  Messages,
  rates,
  type Rates,
  type Publication,
  type Payloads,
  type Channel,
} from "./contracts.ts";

const switches = Object.entries(sensors);

// Observe scan edges even when several scans occur in a single animation frame.
// Only the transport timer samples continuous measurements.
export class Telemetry {
  private sim: Simulation;
  readonly messages: Messages;
  private send: (p: Publication) => void;
  private hz: Rates;
  private now: () => number;
  private connectedAt: number | null = null;
  private refreshAt = 0;
  private playback = "";
  private due = { encoder: 0, drive: 0, metrics: 0, heartbeat: 0 };
  private last = new Map<string, string>();
  private signals = new Map<string, boolean>();
  private alarms = new Set<number>();
  private previousTrack?: number;
  private cycles = 0;
  private strokeStart: number | null = null;
  private extending = false;
  constructor(
    sim: Simulation,
    instanceId: string,
    send: (p: Publication) => void,
    hz = rates,
    now = Date.now,
  ) {
    this.sim = sim;
    this.messages = new Messages(instanceId);
    this.send = send;
    this.hz = hz;
    this.now = now;
    this.baseline();
  }
  private baseline() {
    this.cycles = this.sim.history.production.cycles;
    this.extending = this.sim.state.outputs.SV01_Extend;
    this.strokeStart = null;
  }
  private active() {
    return this.sim.history.alarms.events.filter((a) => a.returned === null);
  }
  private emit<K extends Channel>(channel: K, id: string, data: Payloads[K]) {
    if (this.connectedAt !== null)
      this.send(
        this.messages.make(channel, id, data, this.sim.state.time, this.now()),
      );
  }
  status(reason: Payloads["system/status"]["reason"]) {
    return this.messages.make(
      "system/status",
      "IC-01",
      { online: reason === "connected", reason },
      this.sim.state.time,
      this.now(),
    );
  }
  connect() {
    this.playback = this.sim.status + this.sim.multiplier;
    this.connectedAt = this.now();
    this.send(this.status("connected"));
    this.snapshot();
  }
  disconnect() {
    this.connectedAt = null;
  }
  private snapshot() {
    this.refreshAt = this.now() + 60000;
    this.previousTrack = this.sim.tracking.history[0]?.id;
    this.alarms = new Set(this.active().map((a) => a.id));
    this.last.clear();
    this.signals.clear();
    this.states(false);
    this.emit("telemetry/machine/faults", "PLC-01", { active: this.active() });
    this.tick(true);
  }
  private changed(key: string, value: object) {
    const json = JSON.stringify(value);
    if (this.last.get(key) === json) return false;
    this.last.set(key, json);
    return true;
  }
  private states(transitions: boolean) {
    const s = this.sim,
      i = s.state.inputs;
    const state = machine(s),
      valve = rejector(s);
    if (this.changed("machine", state))
      this.emit("telemetry/machine/state", "IC-01", state);
    if (this.changed("rejector", valve))
      this.emit("telemetry/rejector/state", "CY-01", valve);
    for (const [id, key] of switches) {
      const active = i[key];
      if (this.signals.get(id) === active) continue;
      this.signals.set(id, active);
      this.emit("telemetry/sensors/state", id, { active });
      if (transitions) this.emit("events/sensors/transition", id, { active });
    }
  }
  update(change: "reset" | "playback" | "scan") {
    const s = this.sim,
      { inputs: i, outputs: o, time } = s.state;
    if (change === "reset") {
      this.messages.run++;
      this.baseline();
    }
    if (change !== "scan") {
      const playback = {
        playback: s.status,
        multiplier: s.multiplier,
      } as const;
      const key = s.status + s.multiplier;
      if (change === "reset" || key !== this.playback)
        this.emit("events/simulation/playback", "IC-01", {
          action: change,
          ...playback,
        });
      this.playback = key;
      if (this.connectedAt !== null) {
        if (change === "reset") this.snapshot();
        else {
          this.states(false);
          this.alarmChanges();
        }
      }
      return;
    }
    // Keep stroke timing through a broker outage, without a backlog.
    if (o.SV01_Extend && !this.extending)
      this.strokeStart = time - s.config.stepSeconds;
    this.extending = o.SV01_Extend;
    const cycles = s.history.production.cycles;
    if (cycles !== this.cycles) {
      if (this.strokeStart !== null)
        this.emit("events/rejector/cycle", "CY-01", {
          cycle: cycles,
          durationMs: Math.round((time - this.strokeStart) * 1000),
        });
      this.cycles = cycles;
      this.strokeStart = null;
    }
    if (this.connectedAt === null) return;
    this.states(true);
    const request = s.inspection.latest;
    if (i.Inspection_Trigger && request)
      this.emit("events/vision/trigger", "CAM-01", {
        requestId: request.id,
        productId: request.productRef,
      });
    if (i.Inspection_ResultAvailable) {
      const r = s.history.vision.history[0];
      this.emit("events/vision/inspection", "CAM-01", {
        provider: "simulated",
        requestId: r.id,
        productId: r.productRef,
        result: r.status,
        defect: r.defect,
        processingMs: r.processingMs,
        responseMs: r.responseMs,
        queueMs: r.queueMs,
      });
    }
    const tracks = s.tracking.history;
    if (tracks[0]?.id !== this.previousTrack) {
      const end = tracks.findIndex((t) => t.id === this.previousTrack);
      for (let k = (end < 0 ? tracks.length : end) - 1; k >= 0; k--) {
        const t = tracks[k];
        if (t.completion)
          this.emit("events/production/product", "PLC-01", {
            productId: "TR-" + t.id,
            outcome: t.completion,
          });
      }
      this.previousTrack = tracks[0]?.id;
    }
    this.alarmChanges();
  }
  private alarmChanges() {
    const s = this.sim;
    let changed = false;
    for (const alarm of s.history.alarms.events) {
      const raised = alarm.returned === null;
      if (this.alarms.has(alarm.id) === raised) continue;
      changed = true;
      if (raised) this.alarms.add(alarm.id);
      else this.alarms.delete(alarm.id);
      this.emit("events/alarms/change", alarm.equipment, {
        action: raised ? "raised" : "cleared",
        alarm,
        target: s.sequence.target?.id ?? null,
      });
    }
    if (changed)
      this.emit("telemetry/machine/faults", "PLC-01", {
        active: this.active(),
      });
  }
  tick(force = false) {
    if (this.connectedAt === null) return;
    const s = this.sim,
      { inputs: i, outputs: o, mechanical: m } = s.state,
      now = this.now();
    if (!force && now >= this.refreshAt) {
      this.send(this.status("connected"));
      this.snapshot();
      return;
    }
    const due = (key: keyof Rates) => {
      if (!force && now < this.due[key]) return false;
      this.due[key] = now + 1000 / this.hz[key];
      return true;
    };
    if (due("heartbeat")) {
      this.emit("system/heartbeat", "IC-01", {
        uptimeSeconds: (now - this.connectedAt) / 1000,
      });
      if (!force) {
        // Late subscribers need the current switches even when the line is idle.
        this.last.delete("rejector");
        this.signals.clear();
        this.states(false);
      }
    }
    if (due("encoder"))
      this.emit("telemetry/conveyor/encoder", "ENC-01", {
        count: i.ENC01_Count,
        speedMps: i.ENC01_Speed,
        valid: i.ENC01_Valid,
        direction: i.ENC01_Direction,
      });
    if (due("drive")) {
      this.emit("telemetry/conveyor/state", "CV-01", {
        running: i.Drive_Running,
        speedMps: i.Drive_ActualSpeed,
        targetMps: o.Drive_SpeedReference,
        distanceM: m.travel,
      });
      this.emit("telemetry/motor/state", "M-01", {
        enable: o.Drive_Enable,
        ready: i.Drive_Ready,
        running: i.Drive_Running,
        fault: m.fault,
        referenceHz: m.referenceHz,
        actualHz: m.actualHz,
        motorRPM: m.motorRPM,
      });
      const config = configuration(s);
      if (this.changed("config", config))
        this.emit("telemetry/machine/config", "IC-01", config);
    }
    if (due("metrics"))
      this.emit("telemetry/production/metrics", "PLC-01", metrics(s));
  }
}
