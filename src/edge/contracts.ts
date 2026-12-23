import type { Simulation } from "../sim/engine.ts";
import type { AlarmInfo } from "../sim/operator.ts";
import type { InspectionResult } from "../sim/inspection.ts";
import type { Track } from "../sim/tracking.ts";
import { cellState } from "../sim/operator.ts";

export const line = {
  siteId: "factory01",
  lineId: "line01",
  machineId: "IC-01",
} as const;
function frequency(value: string | undefined, fallback: number) {
  const hz = Number(value);
  return hz >= 0.1 && hz <= 20 ? hz : fallback;
}
// Vite exposes only these non-secret build settings. Node tests use defaults.
export const rates = {
  encoder: frequency(import.meta.env?.VITE_EDGE_ENCODER_HZ, 10),
  drive: frequency(import.meta.env?.VITE_EDGE_DRIVE_HZ, 5),
  metrics: frequency(import.meta.env?.VITE_EDGE_METRICS_HZ, 1),
  heartbeat: frequency(import.meta.env?.VITE_EDGE_HEARTBEAT_HZ, 0.2),
};
export type Rates = typeof rates;
export const sensors = {
  "PE-01": "PE01_Detected",
  "PE-02": "PE02_Detected",
  "PE-03": "PE03_Detected",
  "PE-04": "PE04_RejectConfirmed",
  "PE-05": "PE05_BinFull",
  "PS-01": "PS01_PressureAvailable",
  "GS-01": "GS01_GuardClosed",
} as const;

export function machine(s: Simulation) {
  const { inputs: i, mode, mechanical: m } = s.state;
  return {
    state: cellState(s.sequence, i, m.fault ? "Faulted" : mode),
    controller: s.external ? "openplc" : "typescript",
    mode: i.SA01_Auto ? "Auto" : "Manual",
    running: i.Drive_Running,
    faulted: !!s.sequence.fault || m.fault,
    playback: s.status,
    multiplier: s.multiplier,
    power: i.QS01_Power,
    emergencyStop: i.ES01_Latched,
    feedEnabled: s.state.outputs.Feed_Enable,
    automaticFeed: s.automatic,
  };
}
export function configuration(s: Simulation) {
  const d = s.config;
  const { profile, exposureSeconds, sensitivity, mode, hardware } =
    d.inspectionModel;
  return {
    recipeId: s.production.recipe.id,
    variant: d.sku,
    feedSeconds: d.feedSeconds,
    spacingM: d.spacing,
    acceptedHz: s.acceptedHz,
    accelerationSeconds: d.accelerationSeconds,
    decelerationSeconds: d.decelerationSeconds,
    vision: {
      provider: "simulated",
      mode,
      profile,
      exposureSeconds,
      sensitivity,
      hardware,
      latencyMs: s.inspection.latencyMs,
    },
  };
}
export function metrics(s: Simulation) {
  const p = s.history.production,
    processed = p.accepted + p.rejected;
  return {
    processed,
    accepted: p.accepted,
    rejected: p.rejected,
    rejectPercent: processed ? (100 * p.rejected) / processed : null,
    throughputPerMinute: p.throughput,
    rollingPerMinute: p.rolling,
    productiveSeconds: p.productive,
    faultSeconds: p.faultSeconds,
    rejectSeconds: p.rejectSeconds,
    operatingSeconds: p.operating,
    averageRejectSequenceSeconds: p.averageCycle,
    cycles: p.cycles,
    starts: p.starts,
    infeed: p.infeed,
    outfeed: p.outfeed,
  };
}
export function rejector(s: Simulation) {
  const { inputs: i, outputs: o } = s.state;
  return {
    state: s.sequence.state,
    target: s.sequence.target?.id ?? null,
    extend: o.SV01_Extend,
    extended: i.CY01_Extended,
    retracted: i.CY01_Retracted,
    binService: i.Bin_ServiceActive,
  };
}

export interface Payloads {
  "system/status": { online: boolean; reason: "connected" | "closed" | "will" };
  "system/heartbeat": { uptimeSeconds: number };
  "telemetry/machine/state": ReturnType<typeof machine>;
  "telemetry/machine/config": ReturnType<typeof configuration>;
  "telemetry/machine/faults": { active: AlarmInfo[] };
  "telemetry/conveyor/state": {
    running: boolean;
    speedMps: number;
    targetMps: number;
    distanceM: number;
  };
  "telemetry/conveyor/encoder": {
    count: number;
    speedMps: number;
    valid: boolean;
    direction: number;
  };
  "telemetry/motor/state": {
    enable: boolean;
    ready: boolean;
    running: boolean;
    fault: boolean;
    referenceHz: number;
    actualHz: number;
    motorRPM: number;
  };
  "telemetry/sensors/state": { active: boolean };
  "telemetry/rejector/state": ReturnType<typeof rejector>;
  "telemetry/production/metrics": ReturnType<typeof metrics>;
  "events/simulation/playback": {
    action: "reset" | "playback";
    playback: Simulation["status"];
    multiplier: number;
  };
  "events/sensors/transition": { active: boolean };
  "events/vision/trigger": { requestId: number; productId: string };
  "events/vision/inspection": {
    requestId: number;
    productId: string;
    provider: "simulated";
    result: InspectionResult["status"];
    defect: InspectionResult["defect"];
    processingMs: number;
    responseMs?: number;
    queueMs?: number;
  };
  "events/production/product": {
    productId: string;
    outcome: NonNullable<Track["completion"]>;
  };
  "events/rejector/cycle": { cycle: number; durationMs: number };
  "events/alarms/change": {
    action: "raised" | "cleared";
    alarm: AlarmInfo;
    target: number | null;
  };
}
export type Channel = keyof Payloads;
export type Envelope<K extends Channel> = typeof line & {
  schemaVersion: 1;
  source: "simulation";
  timestamp: string;
  simulationTimeMs: number;
  instanceId: string;
  run: number;
  equipmentId: string;
  sequence: number;
  eventId?: string;
  data: Payloads[K];
};
export function topic(instanceId: string, channel: Channel) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(instanceId))
    throw Error("Invalid MQTT instance ID");
  return [
    "stack29",
    line.siteId,
    line.lineId,
    line.machineId,
    instanceId,
    channel,
  ].join("/");
}
export interface Publication {
  topic: string;
  payload: string;
  qos: 0 | 1;
  retain: boolean;
}
export class Messages {
  private sequence = 0;
  run = 1;
  readonly instanceId: string;
  constructor(instanceId: string) {
    this.instanceId = instanceId;
  }
  make<K extends Channel>(
    channel: K,
    equipmentId: string,
    data: Payloads[K],
    seconds: number,
    now: number,
  ): Publication {
    const sequence = ++this.sequence,
      instanceId = this.instanceId;
    const event = channel.startsWith("events/");
    const retain =
      channel === "system/status" || channel.startsWith("telemetry/machine/");
    const body: Envelope<K> = {
      ...line,
      schemaVersion: 1,
      source: "simulation",
      timestamp: new Date(now).toISOString(),
      simulationTimeMs: Math.round(seconds * 1000),
      instanceId,
      run: this.run,
      equipmentId,
      sequence,
      eventId: event ? instanceId + "-" + sequence : undefined,
      data,
    };
    return {
      topic: topic(instanceId, channel),
      payload: JSON.stringify(body),
      qos: event || retain ? 1 : 0,
      retain,
    };
  }
}
