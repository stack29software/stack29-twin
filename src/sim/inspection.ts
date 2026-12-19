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
  if (actual.crushed) return fail("Crushed corner", "Intact folds", "Crushed");
  return { status: "Pass", defect: null, expected: p.sku, observed: p.sku };
}

// This is the only provider with access to a private simulated observation.
// Resolve it at acquisition, before the carton can leave the conveyor.
export class SimulatedInspectionProvider implements InspectionProvider {
  private jobs: { value: InspectionResult; reply: Reply }[] = [];
  private readonly observe: () => Appearance | undefined;
  private readonly latency: (id: number) => number;
  constructor(
    observe: () => Appearance | undefined,
    latency: (id: number) => number,
  ) {
    this.observe = observe;
    this.latency = latency;
  }
  submit(r: InspectionRequest, reply: Reply) {
    const latency = this.latency(r.id);
    if (!Number.isFinite(latency) || latency < 0)
      throw Error("Invalid latency");
    // A job beyond its deadline cannot deliver. Let the station time it out
    // without retaining a callback for arbitrarily long configured delays.
    if (r.acquiredAt + latency / 1000 > r.deadline + 1e-9) return;
    const observation = this.observe();
    const value = result(r, r.acquiredAt + latency / 1000, {
      ...compare(r.recipe, observation),
      detectedVariant: observation?.variant,
      observedBarcode: observation?.barcode,
    });
    this.jobs.push({ value, reply });
    if (this.jobs.length > 1)
      this.jobs.sort((a, b) => a.value.resultTime - b.value.resultTime);
  }
  advance(time: number) {
    while (this.jobs.length && this.jobs[0].value.resultTime <= time + 1e-9) {
      const { reply, value } = this.jobs.shift()!;
      reply(value);
    }
  }
  reset() {
    this.jobs.length = 0;
  }
}

function counters() {
  return { Pass: 0, Fail: 0, "No read": 0, Timeout: 0, Error: 0 };
}
export class Inspections {
  readonly history: InspectionResult[] = [];
  counts = counters();
  latencyMs: number;
  latest: InspectionRequest | null = null;
  onAcquire?: (request: InspectionRequest) => void;
  private readonly pending = new Map<number, InspectionRequest>();
  private readonly ready: InspectionResult[] = [];
  private readonly provider: InspectionProvider;
  private readonly timeout: number;
  private time = 0;
  constructor(
    ms: number,
    timeoutMs: number,
    observe: () => Appearance | undefined,
    provider?: InspectionProvider,
    seed = 0,
    jitterMs = 0,
  ) {
    this.latencyMs = ms;
    this.timeout = timeoutMs / 1000;
    this.provider =
      provider ??
      new SimulatedInspectionProvider(observe, (id) =>
        Math.max(0, this.latencyMs + jitter(seed, "inspection", id, jitterMs)),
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
    this.ready.push(value);
  }
  private receive(r: InspectionRequest, value: InspectionResult) {
    if (this.pending.get(r.id) !== r) return;
    const deadline = r.deadline;
    if (value?.resultTime > deadline + 1e-9 || this.time > deadline + 1e-9) {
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
      Math.abs(value.processingMs - (value.resultTime - r.acquiredAt) * 1000) <
        0.001 &&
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
        ? { ...value }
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
