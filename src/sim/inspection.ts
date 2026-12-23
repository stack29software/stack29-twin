import type { Layout } from "../config.ts";
import {
  outcome,
  probabilities,
  visionDefaults,
  type Observation,
} from "./vision.ts";
import {
  defects,
  jitter,
  type Appearance,
  type Defect,
  type Recipe,
} from "./quality.ts";
import type { ControllerInputs } from "./io.ts";

export interface InspectionRequest {
  readonly id: number;
  readonly correlationId: number;
  readonly productRef: string;
  readonly recipe: Recipe;
  readonly triggerTime: number;
  readonly acquiredAt: number;
  readonly deadline: number;
  readonly image?: Uint8Array;
}
export type InspectionStatus =
  "Pending" | "Pass" | "Fail" | "No read" | "Timeout" | "Error";
export interface Verdict {
  confidence?: number;
  detectedVariant?: string;
  observedBarcode?: string | null;
  status: Exclude<InspectionStatus, "Pending">;
  defect: Defect | null;
  expected: string;
  observed: string;
}
export interface InspectionResult extends Verdict {
  id: number;
  correlationId: number;
  productRef: string;
  recipeId: string;
  triggerTime: number;
  acquiredAt: number;
  resultTime: number;
  processingMs: number;
  queueMs?: number;
  responseMs?: number;
}
type Reply = (result: InspectionResult) => void;
export interface InspectionProvider {
  submit(request: InspectionRequest, reply: Reply): void;
  advance?(time: number): void;
  reset(): void;
}

function result(
  r: InspectionRequest,
  time: number,
  value: Verdict,
): InspectionResult {
  return {
    ...value,
    id: r.id,
    correlationId: r.correlationId,
    productRef: r.productRef,
    recipeId: r.recipe.id,
    triggerTime: r.triggerTime,
    acquiredAt: r.acquiredAt,
    resultTime: time,
    processingMs: Math.round((time - r.acquiredAt) * 1e6) / 1000,
    responseMs: Math.round((time - r.acquiredAt) * 1e6) / 1000,
    queueMs: 0,
  };
}
function exception(
  status: "Error" | "Timeout" | "No read",
  observed: string,
): Verdict {
  return { status, observed, expected: "Valid inspection", defect: null };
}
function compare(recipe: Recipe, actual: Appearance | undefined): Verdict {
  if (!actual) return exception("No read", "Pack unavailable");
  const p = recipe.expected;
  const fail = (
    defect: Defect,
    expected: string,
    observed: string,
  ): Verdict => ({ status: "Fail", defect, expected, observed });
  if (actual.variant !== p.variant)
    return fail("Incorrect variant", p.variant, actual.variant);
  if (!actual.label) return fail("Missing label", "Inspection label", "Absent");
  const distance = Math.hypot(
    (actual.label[0] - p.label[0]) * p.size[0],
    (actual.label[1] - p.label[1]) * p.size[2],
  );
  if (
    distance > recipe.labelTolerance ||
    Math.abs(actual.angle) > recipe.angleTolerance
  )
    return fail(
      "Misaligned label",
      "±" + recipe.labelTolerance * 1000 + " mm",
      (distance * 1000).toFixed(1) +
        " mm, " +
        Math.round((actual.angle * 180) / Math.PI) +
        "°",
    );
  if (!actual.barcode) return fail("Missing barcode", p.barcode, "Absent");
  if (actual.barcode !== p.barcode)
    return fail("Incorrect barcode", p.barcode, actual.barcode);
  if (!actual.batch) return fail("Missing batch", p.batch, "Absent");
  if (actual.damaged)
    return fail("Damaged packaging", "Intact surface", "Torn wrapper");
  if (actual.crushed) return fail("Crushed corner", "Intact folds", "Crushed");
  return { status: "Pass", defect: null, expected: p.sku, observed: p.sku };
}

// The private lens sample never crosses the request or PLC boundary.
export interface LensSample extends Observation {
  appearance: Appearance;
}
interface Job {
  request: InspectionRequest;
  reply: Reply;
  verdict: Verdict;
  service: number;
  start: number;
  end: number;
}
export class SimulatedInspectionProvider implements InspectionProvider {
  private readonly active: Job[] = [];
  private readonly waiting: Job[] = [];
  private readonly d: Layout;
  private readonly observe: () => LensSample | undefined;
  private readonly duration: () => number;
  latest?: { speed: number; blur: number; light: number };
  dropped = 0;
  constructor(
    d: Layout,
    observe: () => LensSample | undefined,
    duration: () => number,
  ) {
    this.d = d;
    this.observe = observe;
    this.duration = duration;
  }
  get occupied() {
    return this.active.length;
  }
  get queued() {
    return this.waiting.length;
  }
  private classify(
    r: InspectionRequest,
    image: LensSample | undefined,
  ): Verdict {
    if (!image) return exception("No read", "Pack unavailable");
    const p = r.recipe.expected;
    const observed = compare(r.recipe, image.appearance);
    const decision = outcome(
      this.d.inspectionModel,
      observed.defect,
      image,
      this.d.simulationSeed,
    );
    if (decision === "Error") return exception("Error", "Processing error");
    if (decision === "No read") return exception("No read", "Unreadable image");
    // Relative image quality for the reported feature. Never expose the true
    // defect or use confidence to decide the verdict.
    const quality = probabilities(
      this.d.inspectionModel,
      decision === "Fail" ? (observed.defect ?? "Misaligned label") : null,
      { ...image, severity: 1 },
    );
    const confidence =
      quality.detection * (1 - quality.noRead) * (1 - quality.error);
    // A missed feature cannot leak through the auxiliary readback fields.
    if (decision === "Pass")
      return {
        status: "Pass",
        confidence,
        expected: p.sku,
        observed: p.sku,
        defect: null,
        detectedVariant: p.variant,
        observedBarcode: p.barcode,
      };
    if (observed.status === "Pass")
      return {
        status: "Fail",
        confidence,
        defect: "Misaligned label",
        expected: "Label in tolerance",
        observed: "Outside tolerance",
        detectedVariant: p.variant,
        observedBarcode: p.barcode,
      };
    return {
      ...observed,
      confidence,
      detectedVariant: image.appearance.variant,
      observedBarcode: image.appearance.barcode,
    };
  }
  private start(job: Job, time: number) {
    job.start = time;
    job.end = Math.min(job.request.deadline, time + job.service);
    this.active.push(job);
  }
  submit(r: InspectionRequest, reply: Reply) {
    this.advance(r.acquiredAt);
    const d = this.d,
      c = d.inspectionModel,
      device = c.devices[c.hardware];
    const image = this.observe();
    this.latest = image && {
      speed: image.speed,
      blur: image.blur,
      light: (c.illumination * c.exposureSeconds) / c.referenceSeconds,
    };
    if (this.occupied >= device.workers && this.queued >= c.queueCapacity) {
      this.dropped++;
      reply(
        result(r, r.acquiredAt, exception("Error", "Inspection queue full")),
      );
      return;
    }
    const nominal = this.duration();
    const variation =
      d.inspectionJitterMs || (c.mode === "Ideal" ? 0 : nominal * c.variation);
    const ms =
      nominal +
      jitter(d.simulationSeed, "inspection", image?.serial ?? r.id, variation);
    if (!Number.isFinite(ms) || nominal < 0) throw Error("Invalid latency");
    const job: Job = {
      request: r,
      reply,
      verdict: this.classify(r, image),
      service: Math.max(0, ms) / 1000 / device.speed,
      start: 0,
      end: 0,
    };
    if (this.occupied < device.workers) this.start(job, r.acquiredAt);
    else this.waiting.push(job);
  }
  // Use exact completion instants even when several jobs finish between scans.
  advance(time: number) {
    while (this.active.length) {
      let first = 0;
      for (let k = 1; k < this.active.length; k++)
        if (this.active[k].end < this.active[first].end) first = k;
      const j = this.active[first];
      if (j.end > time + 1e-9) break;
      this.active.splice(first, 1);
      const r = j.request;
      const timedOut = j.start + j.service > r.deadline + 1e-9;
      const v = result(
        r,
        j.end,
        timedOut ? exception("Timeout", "Processing deadline") : j.verdict,
      );
      v.queueMs = Math.round((j.start - r.acquiredAt) * 1e6) / 1000;
      v.processingMs = Math.max(0, Math.round((j.end - j.start) * 1e6) / 1000);
      j.reply(v);
      const next = this.waiting.shift();
      if (next) this.start(next, j.end);
    }
  }
  reset() {
    this.active.length = this.waiting.length = this.dropped = 0;
    this.latest = undefined;
  }
}

function counters() {
  return { Pass: 0, Fail: 0, "No read": 0, Timeout: 0, Error: 0 };
}
export class Inspections {
  readonly history: InspectionResult[] = [];
  counts = counters();
  private override?: number;
  private readonly d: Layout;
  readonly edge?: SimulatedInspectionProvider;
  readonly timing = { processingMs: 0, queueMs: 0, responseMs: 0 };
  get latencyMs() {
    const c = this.d.inspectionModel;
    return this.override ?? c.algorithms[c.profile].ms;
  }
  set latencyMs(ms: number) {
    this.override = ms;
  }
  useProfile() {
    this.override = undefined;
  }
  get overridden() {
    return this.override !== undefined;
  }
  latest: InspectionRequest | null = null;
  onAcquire?: (request: InspectionRequest) => void;
  private readonly pending = new Map<number, InspectionRequest>();
  private readonly ready: InspectionResult[] = [];
  private readonly provider: InspectionProvider;
  private readonly timeout: number;
  private time = 0;
  constructor(
    d: Layout,
    observe: () => LensSample | undefined,
    provider?: InspectionProvider,
  ) {
    this.d = d;
    if (d.inspectionMs !== visionDefaults.algorithms.Balanced.ms)
      this.override = d.inspectionMs;
    this.timeout = d.inspectionTimeoutMs / 1000;
    if (provider) this.provider = provider;
    else
      this.provider = this.edge = new SimulatedInspectionProvider(
        d,
        observe,
        () => this.latencyMs,
      );
  }
  get busy() {
    return this.pending.size;
  }
  get completed() {
    const c = this.counts;
    return c.Pass + c.Fail + c["No read"] + c.Timeout + c.Error;
  }
  get total() {
    return this.completed + this.busy;
  }
  get failurePercent() {
    return this.completed ? (100 * this.counts.Fail) / this.completed : 0;
  }
  get status(): InspectionStatus | undefined {
    return this.latest && this.pending.has(this.latest.id)
      ? "Pending"
      : this.history[0]?.status;
  }
  resetStats() {
    this.history.length = 0;
    this.counts = counters();
    this.timing.processingMs = this.timing.queueMs = this.timing.responseMs = 0;
    if (this.edge) this.edge.dropped = 0;
    this.latest = Array.from(this.pending.values()).at(-1) ?? null;
  }
  reset() {
    this.pending.clear();
    this.ready.length = 0;
    this.time = 0;
    this.provider.reset();
    this.resetStats();
  }
  private finish(request: InspectionRequest, value: InspectionResult) {
    // Object identity also excludes callbacks from a previous run with reused IDs.
    if (this.pending.get(request.id) !== request) return;
    this.pending.delete(request.id);
    this.history.unshift(value);
    if (this.history.length > 20) this.history.pop();
    this.counts[value.status]++;
    this.timing.processingMs += value.processingMs;
    this.timing.queueMs += value.queueMs ?? 0;
    this.timing.responseMs += value.responseMs ?? value.processingMs;
    this.ready.push(value);
  }
  private receive(r: InspectionRequest, value: InspectionResult) {
    if (this.pending.get(r.id) !== r) return;
    const deadline = r.deadline;
    if (
      value?.resultTime > deadline + 1e-9 ||
      (!this.edge && this.time > deadline + 1e-9)
    ) {
      this.finish(r, result(r, deadline, exception("Timeout", "Late result")));
      return;
    }
    const valid =
      value &&
      value.id === r.id &&
      value.correlationId === r.correlationId &&
      value.productRef === r.productRef &&
      value.recipeId === r.recipe.id &&
      value.triggerTime === r.triggerTime &&
      value.acquiredAt === r.acquiredAt &&
      Number.isFinite(value.resultTime) &&
      value.resultTime >= r.acquiredAt &&
      value.resultTime <= this.time + 1e-9 &&
      Number.isFinite(value.processingMs) &&
      value.processingMs >= 0 &&
      Number.isFinite(value.queueMs ?? 0) &&
      (value.queueMs ?? 0) >= 0 &&
      Math.abs(
        value.processingMs +
          (value.queueMs ?? 0) -
          (value.resultTime - r.acquiredAt) * 1000,
      ) < 0.0011 &&
      Object.hasOwn(this.counts, value.status) &&
      typeof value.expected === "string" &&
      typeof value.observed === "string" &&
      (value.defect === null || defects.includes(value.defect)) &&
      (value.status !== "Pass" ||
        (value.defect === null &&
          value.expected.trim() !== "" &&
          value.observed.trim() !== ""));
    this.finish(
      r,
      valid
        ? {
            ...value,
            responseMs:
              Math.round((value.resultTime - r.acquiredAt) * 1e6) / 1000,
          }
        : result(r, this.time, exception("Error", "Invalid result")),
    );
  }
  acquire(
    requestId: number,
    trackingId: number,
    recipe: Recipe,
    triggerTime: number,
    time: number,
  ) {
    this.time = time;
    const r: InspectionRequest = {
      id: requestId,
      correlationId: trackingId,
      productRef: "TR-" + trackingId,
      recipe,
      triggerTime,
      acquiredAt: time,
      deadline: time + this.timeout,
    };
    this.latest = r;
    this.pending.set(r.id, r);
    this.onAcquire?.(r);
    try {
      this.provider.submit(r, (value) => this.receive(r, value));
    } catch {
      this.finish(r, result(r, time, exception("Error", "Provider error")));
    }
  }
  advance(time: number, inputs: ControllerInputs) {
    this.time = time;
    try {
      this.provider.advance?.(time);
    } catch {
      for (const r of this.pending.values())
        this.finish(
          r,
          result(r, time, exception("Error", "Provider unavailable")),
        );
    }
    if (this.pending.size)
      for (const r of this.pending.values()) {
        const deadline = r.deadline;
        if (time + 1e-9 >= deadline)
          this.finish(
            r,
            result(r, deadline, exception("Timeout", "No response")),
          );
      }
    // One completion per scan, including simultaneous and out-of-order replies.
    const value = this.ready.shift();
    inputs.Inspection_Busy = this.busy > 0;
    inputs.Inspection_ResultAvailable = !!value;
    inputs.Inspection_Passed = value?.status === "Pass";
    inputs.Inspection_Failed = value?.status === "Fail";
    inputs.Inspection_Error =
      !!value && !inputs.Inspection_Passed && !inputs.Inspection_Failed;
    inputs.Inspection_CorrelationId = value?.correlationId ?? 0;
    inputs.Inspection_ResultId = value?.id ?? 0;
    inputs.Inspection_ResultTime = value?.resultTime ?? 0;
    inputs.Inspection_Defect = value?.defect ?? null;
    inputs.Inspection_Status = value?.status ?? (this.busy ? "Pending" : null);
    return value;
  }
}
