import assert from "node:assert/strict";
import test from "node:test";
import { APPROVED_GEMINI_MODELS, type ApprovedGeminiModel } from "../src/config/geminiModels.js";
import { checkGeminiUsage, getGeminiUsageCounts, inspectGeminiAvailability, reachedGeminiLimit, type GeminiBlockedReason, type GeminiUsageLimits } from "../src/services/geminiUsageGuard.js";
import type { GeminiAmbiguityReason, GeminiAmbiguityRetirementExpectation, GeminiReservedReconciliationExpectation, GeminiUsageAdmission, GeminiUsageData, GeminiUsageRecord, GeminiUsageReservation, GeminiUsageSettlement, GeminiUsageTracker } from "../src/services/geminiUsageTracker.js";
import { createGeminiCycleContext, GEMINI_TIMEOUT_MS, generateWithGemini, MAX_GEMINI_ATTEMPTS_PER_ANALYSIS } from "../src/tools/llm/gemini.js";
import * as geminiBatch from "../src/tools/llm/gemini.js";
import { analyzeBatch, BatchAnalysisError } from "../src/services/analysisAgent.js";
import type { BatchAnalysisResult, PreparedBatch } from "../src/types/index.js";

const limits: GeminiUsageLimits = { dailyRequests: 5, weeklyRequests: 20, monthlyRequests: 50, dailyTokens: 10_000, weeklyTokens: 30_000, monthlyTokens: 100_000 };
const env = { GEMINI_API_KEY: "test-key", GEMINI_MODEL: "ignored-model", GEMINI_DAILY_REQUEST_LIMIT: "5", GEMINI_WEEKLY_REQUEST_LIMIT: "20", GEMINI_MONTHLY_REQUEST_LIMIT: "50", GEMINI_DAILY_TOKEN_LIMIT: "10000", GEMINI_WEEKLY_TOKEN_LIMIT: "30000", GEMINI_MONTHLY_TOKEN_LIMIT: "100000" };
const highLimitEnv = { ...env, GEMINI_DAILY_REQUEST_LIMIT: "100", GEMINI_WEEKLY_REQUEST_LIMIT: "100", GEMINI_MONTHLY_REQUEST_LIMIT: "100" };
Object.assign(process.env, env);

class MemoryTracker implements GeminiUsageTracker {
  recordCalls = 0;
  settlementCalls = 0;
  constructor(public data: GeminiUsageData, private readonly failSettlement = false, private readonly accountingNow = () => new Date()) {}
  private accountingTime(reservation: GeminiUsageReservation): string {
    return new Date(Math.max(this.accountingNow().getTime(), new Date(reservation.record.timestamp).getTime())).toISOString();
  }
  async getUsageData() { return structuredClone(this.data); }
  async recordRequest(record: GeminiUsageRecord) { this.recordCalls++; this.data.records.push(structuredClone(record)); }
  async markUsageUnknown() { this.data.usageUnknown = true; }
  async reserveRequest(record: GeminiUsageRecord & { model: ApprovedGeminiModel }, _admission: GeminiUsageAdmission): Promise<GeminiUsageReservation> {
    if (this.data.usageUnknown || this.data.records.some((item) => ["reserved", "transport_ambiguous"].includes(item.accountingStatus ?? "legacy"))) throw new Error("unknown");
    const id = `memory:${this.data.records.length}`;
    this.recordCalls++;
    const reserved = { ...structuredClone(record), id: this.data.records.length + 1,
      accountingStatus: "reserved" as const, accountingThrough: record.timestamp };
    this.data.records.push(reserved);
    return { id, record: structuredClone(reserved) };
  }
  async settleRequest(reservation: GeminiUsageReservation, usage: GeminiUsageSettlement) {
    if (this.failSettlement) throw new Error("settlement failed");
    const index = Number(reservation.id.split(":")[1]);
    assert.deepEqual(this.data.records[index], reservation.record);
    const settledAt = this.accountingTime(reservation);
    this.data.records[index] = { ...this.data.records[index]!, ...usage, accountingStatus: "exact", settledAt, accountingThrough: settledAt };
    this.settlementCalls++;
  }
  async confirmZeroRequest(reservation: GeminiUsageReservation) {
    const index = Number(reservation.id.split(":")[1]);
    assert.deepEqual(this.data.records[index], reservation.record);
    const settledAt = this.accountingTime(reservation);
    this.data.records[index] = { ...this.data.records[index]!, accountingStatus: "confirmed_zero", settledAt, accountingThrough: settledAt };
    this.settlementCalls++;
  }
  async markRequestAmbiguous(reservation: GeminiUsageReservation, reason: GeminiAmbiguityReason) {
    const index = Number(reservation.id.split(":")[1]);
    const record = this.data.records[index];
    if (!record || record.accountingStatus !== "reserved") throw new Error("not owned");
    this.data.records[index] = { ...record, accountingStatus: "transport_ambiguous", ambiguityReason: reason,
      accountingThrough: this.accountingTime(reservation) };
  }
  async reconcileAbandonedReservation(expectation: GeminiReservedReconciliationExpectation) {
    const index = this.data.records.findIndex((record) => record.id === expectation.id);
    const record = this.data.records[index];
    if (!record || record.accountingStatus !== "reserved") throw new Error("not reserved");
    this.data.records[index] = { ...record, accountingStatus: "transport_ambiguous", ambiguityReason: "abandoned_reservation",
      accountingThrough: this.accountingNow().toISOString() };
    return "reconciled" as const;
  }
  async retireAmbiguousRequest(expectation: GeminiAmbiguityRetirementExpectation) {
    const index = this.data.records.findIndex((record) => record.id === expectation.id);
    const record = this.data.records[index];
    if (!record || record.accountingStatus !== "transport_ambiguous") throw new Error("not ambiguous");
    this.data.records[index] = { ...record, accountingStatus: "retired_outside_accounting_windows", retiredAt: new Date().toISOString() };
    return "retired" as const;
  }
}

const counts = (patch: Partial<GeminiUsageLimits>) => ({ dailyRequests: 1, weeklyRequests: 1, monthlyRequests: 1, dailyTokens: 1, weeklyTokens: 1, monthlyTokens: 1, ...patch });
const jsonResponse = (body: unknown, status = 200, statusText = "OK") => new Response(JSON.stringify(body), { status, statusText, headers: { "Content-Type": "application/json" } });
const successfulBody = { steps: [{ type: "model_output", content: [{ type: "text", text: "GEMINI_OK" }] }], usage: { total_input_tokens: 9, total_output_tokens: 4, total_thought_tokens: 99, total_tokens: 112 } };
const unavailable = () => jsonResponse({ error: { status: "UNAVAILABLE", message: "Unavailable" } }, 503, "Service Unavailable");
const quotaViolation = (model?: ApprovedGeminiModel) => ({ quotaMetric: "generativelanguage.googleapis.com/generate_content_free_tier_requests", quotaDimensions: model === undefined ? { location: "global" } : { model, location: "global" } });
const quotaFailure = (...violations: unknown[]) => ({ "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations });
const helpDetail = { "@type": "type.googleapis.com/google.rpc.Help", links: [{ description: "Quota documentation", url: "https://example.invalid/quota" }] };
const retryInfoDetail = { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "60s" };
const modelQuota = (details: unknown[], message = "Quota exhausted") => jsonResponse({ error: { status: "RESOURCE_EXHAUSTED", message, details } }, 429, "Too Many Requests");
const requestedModel = (init?: RequestInit) => JSON.parse(String(init?.body)).model as ApprovedGeminiModel;

test("batch policy retries only reviewed confirmed-zero provider outcomes", async (t) => {
  const privateText = "PRIVATE_PROVIDER_MESSAGE_OR_CREDENTIAL";
  const cases = [
    { name: "success", response: () => jsonResponse(successfulBody), status: "exact", settlements: 1, httpStatus: 200, usageAvailable: true },
    { name: "HTTP 400", response: () => jsonResponse({ error: { status: "INVALID_ARGUMENT", message: privateText, details: [{ prompt: privateText }] } }, 400, privateText),
      status: "transport_ambiguous", reason: "response_usage_unavailable", settlements: 0, error: /HTTP 400/, httpStatus: 400, providerCategory: "INVALID_ARGUMENT" },
    { name: "verified 503", response: unavailable, status: "confirmed_zero", settlements: 3, attempts: 3, error: /HTTP 503/, providerFailureClass: "unavailable_503", httpStatus: 503, providerCategory: "UNAVAILABLE" },
    { name: "verified 503 without provider status", response: () => jsonResponse({ error: { message: privateText } }, 503, privateText),
      status: "confirmed_zero", settlements: 3, attempts: 3, error: /HTTP 503/, providerFailureClass: "unavailable_503", httpStatus: 503 },
    { name: "model-specific 429", response: () => modelQuota([quotaFailure(quotaViolation("gemini-3.8-flash"))], privateText),
      status: "confirmed_zero", settlements: 1, attempts: 1, error: /HTTP 429/, providerFailureClass: "resource_exhausted_429", httpStatus: 429, providerCategory: "RESOURCE_EXHAUSTED" },
    { name: "ambiguous 429", response: () => modelQuota([]), status: "transport_ambiguous", reason: "response_usage_unavailable", settlements: 0,
      error: /unconfirmed usage/, httpStatus: 429, providerCategory: "RESOURCE_EXHAUSTED" },
    { name: "untrusted category", response: () => jsonResponse({ error: { status: privateText, message: privateText } }, 503),
      status: "transport_ambiguous", reason: "response_usage_unavailable", settlements: 0, error: /unconfirmed usage/, httpStatus: 503 },
    { name: "synchronous transport throw", response: (): Response => { throw new Error(privateText); }, status: "transport_ambiguous", reason: "network_error",
      settlements: 0, error: /before a response/, httpStatus: null, responseParsing: "not_parsed" },
    { name: "invalid success JSON", response: () => new Response(privateText), status: "transport_ambiguous", reason: "response_usage_unavailable",
      settlements: 0, error: /not valid JSON/, httpStatus: 200, responseParsing: "invalid" },
    { name: "malformed bounded 503 follows existing absent-status policy", response: () => new Response(privateText, { status: 503 }),
      status: "confirmed_zero", settlements: 3, attempts: 3, error: /HTTP 503/, providerFailureClass: "unavailable_503", httpStatus: 503, responseParsing: "invalid" },
    { name: "missing usage", response: () => jsonResponse({ output_text: privateText }), status: "transport_ambiguous", reason: "response_usage_unavailable",
      settlements: 0, error: /valid token usage/, httpStatus: 200 },
    { name: "settlement failure", response: () => jsonResponse(successfulBody), status: "transport_ambiguous", reason: "settlement_uncertain",
      settlements: 0, error: /could not be recorded safely/, failSettlement: true, httpStatus: 200, usageAvailable: true },
  ];
  for (const item of cases) await t.test(item.name, async () => {
    const tracker = new MemoryTracker({ records: [], usageUnknown: false }, item.failSettlement);
    const context = geminiBatch.createGeminiBatchCycleContext();
    assert.equal(context.batchStarted, false);
    assert.deepEqual([context.reservationAttempts, context.reservations, context.providerDispatches], [0, 0, 0]);
    const models: ApprovedGeminiModel[] = [];
    const dependencies = { usageTracker: tracker, environment: highLimitEnv, cycleContext: context, retryDelayMs: 0, sleep: async () => {}, random: () => 0,
      fetchImplementation: ((_url, init) => { models.push(requestedModel(init)); return Promise.resolve(item.response()); }) as typeof fetch };
    const result = geminiBatch.generateBatchWithGemini("batch input", dependencies);
    assert.equal(context.batchStarted, true, "invocation must be consumed before any await");
    if (item.error) await assert.rejects(result, (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, item.error!);
      assert.doesNotMatch(error.message, /PRIVATE_PROVIDER_MESSAGE_OR_CREDENTIAL/);
      assert.equal((error as { providerFailureClass?: string }).providerFailureClass, item.providerFailureClass);
      return true;
    });
    else {
      const success = await result;
      assert.equal(success.outputText, "GEMINI_OK");
      assert.equal(success.usedFallback, false);
      assert.deepEqual(success.usage, { inputTokens: 9, outputTokens: 4, thoughtTokens: 99, totalTokens: 112 });
      assert.equal(tracker.data.records[0]?.totalTokens, 112);
    }
    await assert.rejects(geminiBatch.generateBatchWithGemini("second", dependencies), /batch.*already started/i);
    const attempts = item.attempts ?? 1;
    assert.deepEqual(models, Array.from({ length: attempts }, () => "gemini-3.8-flash"));
    assert.deepEqual([context.reservationAttempts, context.reservations, context.providerDispatches], [attempts, attempts, attempts]);
    assert.deepEqual(context.attemptTimings.map(timing => timing.responseDiagnostics), Array.from({ length: attempts }, () => ({
      httpStatus: item.httpStatus, providerErrorCategory: item.providerCategory ?? null, apiVersion: "v1beta", model: "gemini-3.8-flash",
      responseParsing: item.responseParsing ?? "parsed", usageAvailable: item.usageAvailable ?? false,
    })));
    assert.doesNotMatch(JSON.stringify(context.attemptTimings), /PRIVATE_PROVIDER_MESSAGE_OR_CREDENTIAL|batch input|test-key/);
    assert.equal(context.providerAttempts, attempts);
    assert.equal(context.fallbacks, 0);
    assert.equal(context.analysesUsingFallbackModel, 0);
    assert.deepEqual(context.requestsByModel, { "gemini-3.8-flash": attempts, "gemini-3.6-flash": 0, "gemini-3.5-flash-lite": 0 });
    assert.equal(tracker.recordCalls, attempts);
    assert.equal(tracker.settlementCalls, item.settlements);
    assert.ok(tracker.data.records.every(record => record.accountingStatus === item.status));
    assert.ok(tracker.data.records.every(record => record.ambiguityReason === item.reason));
  });
});

test("settlement_failure_preserves_observed_provider_class as bounded evidence", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  tracker.confirmZeroRequest = async () => { throw new Error("settlement canary must not escape"); };
  const context = geminiBatch.createGeminiBatchCycleContext();
  await assert.rejects(geminiBatch.generateBatchWithGemini("batch input", {
    usageTracker: tracker,
    environment: highLimitEnv,
    cycleContext: context,
    fetchImplementation: (async () => unavailable()) as typeof fetch,
  }), /confirmed-zero attempt could not be recorded safely/);
  assert.deepEqual(context.attempts.map(({ elapsedMs: _elapsedMs, ...attempt }) => attempt), [{
    ordinal: 1,
    failureClass: "unavailable_503",
    providerFailureClass: "unavailable_503",
    httpStatus: 503,
    accountingError: true,
    accountingOutcome: "transport_ambiguous",
  }]);
  assert.ok(Number.isSafeInteger(context.attempts[0]?.elapsedMs));
  assert.equal(JSON.stringify(context.attempts).includes("settlement canary"), false);
});

test("reviewed confirmed-zero 429 is terminal without a second dispatch", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const context = geminiBatch.createGeminiBatchCycleContext();
  const events: string[] = [];
  const bodies: string[] = [];
  let calls = 0;
  await assert.rejects(geminiBatch.generateBatchWithGemini("immutable batch prompt", {
    usageTracker: tracker, environment: highLimitEnv, cycleContext: context, random: () => 0,
    sleep: async milliseconds => { events.push(`sleep:${milliseconds}`); },
    fetchImplementation: (async (_url, init) => {
      calls += 1; events.push(`dispatch:${calls}`); bodies.push(String(init?.body));
      return calls === 1 ? modelQuota([quotaFailure(quotaViolation("gemini-3.8-flash"))]) : jsonResponse(successfulBody);
    }) as typeof fetch,
  }), /HTTP 429/);
  assert.deepEqual(events, ["dispatch:1"]);
  assert.equal(bodies.length, 1);
  assert.deepEqual(tracker.data.records.map(record => record.accountingStatus), ["confirmed_zero"]);
  assert.deepEqual(context.attempts.map(attempt => [attempt.ordinal, attempt.accountingOutcome]), [[1, "confirmed_zero"]]);
  assert.equal(context.retryEligible, false); assert.equal(context.retryAttempted, false); assert.equal(context.retrySkipReason, "not_eligible");
});

test("batch retry is skipped when backoff cannot fit inside the original deadline", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const context = geminiBatch.createGeminiBatchCycleContext();
  let clock = 0; let fetchCalls = 0; let sleepCalls = 0;
  await assert.rejects(geminiBatch.generateBatchWithGemini("batch", {
    usageTracker: tracker, environment: highLimitEnv, cycleContext: context,
    monotonicNow: () => clock, random: () => 1,
    sleep: async () => { sleepCalls += 1; },
    fetchImplementation: (async () => { fetchCalls += 1; clock = 64_000; return unavailable(); }) as typeof fetch,
  }), /HTTP 503/);
  assert.equal(fetchCalls, 1); assert.equal(sleepCalls, 0);
  assert.equal(context.retryEligible, true); assert.equal(context.retryAttempted, false); assert.equal(context.retrySkipReason, "budget");
  assert.deepEqual(tracker.data.records.map(record => record.accountingStatus), ["confirmed_zero"]);
});

test("batch admission denial and reservation failure consume the invocation without dispatch", async (t) => {
  for (const reserveFails of [false, true]) await t.test(reserveFails ? "reservation fails" : "admission denied", async () => {
    const tracker = new MemoryTracker({ records: [], usageUnknown: !reserveFails });
    let reserveCalls = 0;
    tracker.reserveRequest = async () => { reserveCalls++; throw new Error("reservation failed"); };
    let fetchCalls = 0;
    const context = geminiBatch.createGeminiBatchCycleContext();
    const dependencies = { usageTracker: tracker, environment: env, cycleContext: context,
      fetchImplementation: (async () => { fetchCalls++; return jsonResponse(successfulBody); }) as typeof fetch };
    await assert.rejects(geminiBatch.generateBatchWithGemini("batch", dependencies), reserveFails ? /reserved safely/ : /usage guard/);
    await assert.rejects(geminiBatch.generateBatchWithGemini("later", dependencies), /batch.*already started/i);
    assert.equal(reserveCalls, reserveFails ? 1 : 0);
    assert.equal(context.reservationAttempts, reserveCalls);
    assert.equal(context.reservations, 0);
    assert.equal(context.providerAttempts, 0);
    assert.equal(context.providerDispatches, 0);
    assert.equal(fetchCalls, 0);
  });
});

test("RF4 batch final-handoff window crossing confirms zero with no dispatch or second reserve", async () => {
  let clock = new Date("2026-10-31T23:59:59.999Z");
  const tracker = new MemoryTracker({ records: [], usageUnknown: false }, false, () => clock);
  const context = geminiBatch.createGeminiBatchCycleContext();
  let fetchCalls = 0;
  const dependencies = { usageTracker: tracker, environment: env, cycleContext: context, now: () => new Date(clock),
    beforeDispatch: () => { clock = new Date("2026-11-01T00:00:00.000Z"); },
    fetchImplementation: (async () => { fetchCalls++; return jsonResponse(successfulBody); }) as typeof fetch };
  await assert.rejects(geminiBatch.generateBatchWithGemini("batch", dependencies), /accounting window changed/);
  await assert.rejects(geminiBatch.generateBatchWithGemini("later", dependencies), /batch.*already started/i);
  assert.deepEqual([context.reservationAttempts, context.reservations, context.providerDispatches], [1, 1, 0]);
  assert.equal(context.providerAttempts, 1, "legacy counter remains reservation-based");
  assert.equal(fetchCalls, 0);
  assert.equal(tracker.recordCalls, 1);
  assert.equal(tracker.settlementCalls, 1);
  assert.equal(tracker.data.records[0]?.accountingStatus, "confirmed_zero");
  assert.equal(tracker.data.records[0]?.ambiguityReason, undefined);
});

test("batch pre-fetch hook rejection records confirmed zero without dispatch", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const context = geminiBatch.createGeminiBatchCycleContext();
  let fetchCalls = 0;
  await assert.rejects(geminiBatch.generateBatchWithGemini("batch", {
    usageTracker: tracker,
    environment: env,
    cycleContext: context,
    beforeDispatch: () => { throw new Error("pre-fetch rejection"); },
    fetchImplementation: (async () => { fetchCalls++; return jsonResponse(successfulBody); }) as typeof fetch,
  }), /before provider dispatch/);
  assert.equal(fetchCalls, 0);
  assert.equal(context.providerDispatches, 0);
  assert.equal(tracker.data.records[0]?.accountingStatus, "confirmed_zero");
  assert.deepEqual([
    tracker.data.records[0]?.requestCount,
    tracker.data.records[0]?.inputTokens,
    tracker.data.records[0]?.outputTokens,
    tracker.data.records[0]?.totalTokens,
  ], [1, 0, 0, 0]);
});

test("concurrent batch calls consume one shared invocation before asynchronous admission", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const context = geminiBatch.createGeminiBatchCycleContext();
  let reads = 0;
  const getUsageData = tracker.getUsageData.bind(tracker);
  tracker.getUsageData = async () => { reads++; return getUsageData(); };
  let fetchCalls = 0;
  const dependencies = { usageTracker: tracker, environment: env, cycleContext: context,
    fetchImplementation: (async () => { fetchCalls++; return jsonResponse(successfulBody); }) as typeof fetch };
  const results = await Promise.allSettled([
    geminiBatch.generateBatchWithGemini("first", dependencies),
    geminiBatch.generateBatchWithGemini("second", dependencies),
  ]);
  assert.deepEqual(results.map((result) => result.status), ["fulfilled", "rejected"]);
  assert.equal(reads, 1);
  assert.equal(fetchCalls, 1);
  assert.equal(tracker.recordCalls, 1);
  assert.deepEqual([context.reservationAttempts, context.reservations, context.providerDispatches], [1, 1, 1]);
});

test("batch deadline covers stalled body and monotonic parsing boundary with no redispatch", async (t) => {
  assert.equal(GEMINI_TIMEOUT_MS, 90_000);
  for (const phase of ["dispatch", "body", "parse"]) await t.test(phase, async () => {
    const tracker = new MemoryTracker({ records: [], usageUnknown: false });
    const context = geminiBatch.createGeminiBatchCycleContext();
    let reading = 0;
    const readings = [0, 0, 90_001];
    let fetchCalls = 0;
    const dependencies = { usageTracker: tracker, environment: env, cycleContext: context,
      ...(phase === "parse" ? { monotonicNow: () => readings[Math.min(reading++, 2)]! } : { timeoutMs: 2 }),
      fetchImplementation: (async (_url, init) => {
        fetchCalls++;
        assert.equal(requestedModel(init), "gemini-3.8-flash");
        if (phase === "parse") return jsonResponse(successfulBody);
        const stalled = () => new Promise<never>((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true }));
        if (phase === "dispatch") return stalled();
        return new Response(new ReadableStream<Uint8Array>({ pull: stalled }));
      }) as typeof fetch };
    await assert.rejects(geminiBatch.generateBatchWithGemini("batch", dependencies), /timed out after 90 seconds/);
    await assert.rejects(geminiBatch.generateBatchWithGemini("later", dependencies), /batch.*already started/i);
    assert.equal(fetchCalls, 1);
    assert.deepEqual([context.reservationAttempts, context.reservations, context.providerDispatches], [1, 1, 1]);
    assert.equal(context.dispatchBlockedByTimeout, true);
    assert.equal(context.fallbacks, 0);
    assert.equal(tracker.settlementCalls, 0);
    assert.equal(tracker.data.records[0]?.accountingStatus, "transport_ambiguous");
    assert.equal(tracker.data.records[0]?.ambiguityReason, "timeout");
  });
});

test("RF3 invalid batch analysis content retains one exact settlement and yields no selections", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const context = geminiBatch.createGeminiBatchCycleContext();
  let fetchCalls = 0;
  const batch: PreparedBatch = { prompt: "prepared batch", promptBytes: 14, candidates: [], sizeExcluded: 0, truncationStage: "initial" };
  let selections: BatchAnalysisResult["selections"] = [];
  await assert.rejects(async () => {
    const result = await analyzeBatch(batch, { generate: (input) => geminiBatch.generateBatchWithGemini(input, {
      usageTracker: tracker, environment: env, cycleContext: context,
      fetchImplementation: (async () => { fetchCalls++; return jsonResponse({ ...successfulBody, output_text: "invalid analysis JSON" }); }) as typeof fetch,
    }) });
    selections = result.selections;
  }, BatchAnalysisError);
  assert.deepEqual(selections, []);
  assert.equal(fetchCalls, 1);
  assert.equal(context.providerDispatches, 1);
  assert.equal(tracker.recordCalls, 1);
  assert.equal(tracker.settlementCalls, 1);
  assert.equal(tracker.data.records[0]?.accountingStatus, "exact");
  assert.equal(tracker.data.records[0]?.totalTokens, 112);
  assert.equal(tracker.data.records[0]?.ambiguityReason, undefined);
});

test("allows below all Gemini limits", () => assert.equal(reachedGeminiLimit(counts({ dailyRequests: 2, weeklyRequests: 10, monthlyRequests: 20, dailyTokens: 3_000, weeklyTokens: 9_000, monthlyTokens: 20_000 }), limits), undefined));
test("blocks each reached request limit", () => { assert.equal(reachedGeminiLimit(counts({ dailyRequests: 5 }), limits), "daily request"); assert.equal(reachedGeminiLimit(counts({ weeklyRequests: 20 }), limits), "weekly request"); assert.equal(reachedGeminiLimit(counts({ monthlyRequests: 50 }), limits), "monthly request"); });
test("blocks each reached token limit", () => { assert.equal(reachedGeminiLimit(counts({ dailyTokens: 10_000 }), limits), "daily token"); assert.equal(reachedGeminiLimit(counts({ weeklyTokens: 30_000 }), limits), "weekly token"); assert.equal(reachedGeminiLimit(counts({ monthlyTokens: 100_000 }), limits), "monthly token"); });
test("blocks invalid configuration and unavailable tracker", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  assert.equal((await checkGeminiUsage(tracker, { ...env, GEMINI_DAILY_TOKEN_LIMIT: "0" })).allowed, false);
  const broken = new MemoryTracker({ records: [], usageUnknown: false });
  broken.getUsageData = async () => { throw new Error("broken"); };
  assert.equal((await checkGeminiUsage(broken, env)).allowed, false);
});

test("read-only availability inspector reports every distinct blocked reason without reservation or mutation", async () => {
  const now = new Date("2026-10-07T08:00:00.000Z");
  const record = (totalTokens = 1): GeminiUsageRecord => ({
    timestamp: now.toISOString(), provider: "gemini", operation: "analysis", requestCount: 1,
    inputTokens: 0, outputTokens: 0, totalTokens, model: "gemini-3.8-flash",
  });
  const blockedCases: Array<{ reason: GeminiBlockedReason; data: GeminiUsageData; environment: typeof env }> = [
    { reason: "usage_unknown", data: { records: [], usageUnknown: true }, environment: env },
    { reason: "daily_request_limit", data: { records: [record()], usageUnknown: false }, environment: { ...env, GEMINI_DAILY_REQUEST_LIMIT: "1" } },
    { reason: "weekly_request_limit", data: { records: [record()], usageUnknown: false }, environment: { ...env, GEMINI_DAILY_REQUEST_LIMIT: "2", GEMINI_WEEKLY_REQUEST_LIMIT: "1" } },
    { reason: "monthly_request_limit", data: { records: [record()], usageUnknown: false }, environment: { ...env, GEMINI_DAILY_REQUEST_LIMIT: "2", GEMINI_WEEKLY_REQUEST_LIMIT: "2", GEMINI_MONTHLY_REQUEST_LIMIT: "1" } },
    { reason: "daily_token_limit", data: { records: [record(10)], usageUnknown: false }, environment: { ...env, GEMINI_DAILY_REQUEST_LIMIT: "2", GEMINI_WEEKLY_REQUEST_LIMIT: "2", GEMINI_MONTHLY_REQUEST_LIMIT: "2", GEMINI_DAILY_TOKEN_LIMIT: "10" } },
    { reason: "weekly_token_limit", data: { records: [record(10)], usageUnknown: false }, environment: { ...env, GEMINI_DAILY_REQUEST_LIMIT: "2", GEMINI_WEEKLY_REQUEST_LIMIT: "2", GEMINI_MONTHLY_REQUEST_LIMIT: "2", GEMINI_DAILY_TOKEN_LIMIT: "11", GEMINI_WEEKLY_TOKEN_LIMIT: "10" } },
    { reason: "monthly_token_limit", data: { records: [record(10)], usageUnknown: false }, environment: { ...env, GEMINI_DAILY_REQUEST_LIMIT: "2", GEMINI_WEEKLY_REQUEST_LIMIT: "2", GEMINI_MONTHLY_REQUEST_LIMIT: "2", GEMINI_DAILY_TOKEN_LIMIT: "11", GEMINI_WEEKLY_TOKEN_LIMIT: "11", GEMINI_MONTHLY_TOKEN_LIMIT: "10" } },
    { reason: "usage_state_unavailable", data: { records: [], usageUnknown: false }, environment: env },
    { reason: "invalid_configuration", data: { records: [], usageUnknown: false }, environment: { ...env, GEMINI_API_KEY: "" } },
  ];

  for (const blocked of blockedCases) {
    let reads = 0;
    const reader = {
      async getUsageData() {
        reads += 1;
        if (blocked.reason === "usage_state_unavailable") throw new Error("unavailable");
        return structuredClone(blocked.data);
      },
    };
    const availability = await inspectGeminiAvailability(reader, blocked.environment, now);
    assert.deepEqual(availability, { allowed: false, reason: blocked.reason });
    assert.equal(reads, blocked.reason === "invalid_configuration" ? 0 : 1);
  }
});

test("availability inspection is read-only and a later dispatch guard still fails closed after state changes", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const initial = await inspectGeminiAvailability(tracker, env);
  assert.equal(initial.allowed, true);
  assert.equal(tracker.recordCalls, 0);
  assert.equal(tracker.settlementCalls, 0);

  tracker.data.usageUnknown = true;
  let fetchCalls = 0;
  await assert.rejects(generateWithGemini("test", {
    usageTracker: tracker,
    fetchImplementation: (async () => { fetchCalls += 1; return jsonResponse(successfulBody); }) as typeof fetch,
  }), /blocked by usage guard/);
  assert.equal(fetchCalls, 0);
  assert.equal(tracker.recordCalls, 0);
});

test("blocked requests never call fetch or reserve usage", async () => {
  const tracker = new MemoryTracker({ usageUnknown: false, records: [{ timestamp: new Date().toISOString(), provider: "gemini", operation: "analysis", requestCount: 1, inputTokens: 10_000, outputTokens: 0, totalTokens: 10_000, model: "gemini-3.8-flash" }] });
  let called = false;
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, fetchImplementation: (async () => { called = true; return jsonResponse(successfulBody); }) as typeof fetch }), /blocked by usage guard/);
  assert.equal(called, false);
  assert.equal(tracker.recordCalls, 0);
});

test("3.8 succeeds first, records exact model and never calls later models", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const models: string[] = [];
  const result = await generateWithGemini("test", { usageTracker: tracker, fetchImplementation: (async (_url, init) => { models.push(requestedModel(init)); return jsonResponse(successfulBody); }) as typeof fetch });
  assert.equal(result.outputText, "GEMINI_OK");
  assert.deepEqual(result.usage, { inputTokens: 9, outputTokens: 4, thoughtTokens: 99, totalTokens: 112 });
  assert.deepEqual(models, ["gemini-3.8-flash"]);
  assert.equal(tracker.data.records[0]?.model, "gemini-3.8-flash");
  assert.equal(tracker.data.usageUnknown, false);
  assert.equal(tracker.data.records[0]?.accountingStatus, "exact");
});

test("3.8 exhausts its P0 503 retries before falling forward to 3.6", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const models: string[] = [];
  const context = createGeminiCycleContext();
  const result = await generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, retryDelayMs: 0, cycleContext: context, fetchImplementation: (async (_url, init) => {
    const model = requestedModel(init); models.push(model); return model === "gemini-3.8-flash" ? unavailable() : jsonResponse(successfulBody);
  }) as typeof fetch });
  assert.equal(result.outputText, "GEMINI_OK");
  assert.equal(result.usedFallback, true);
  assert.deepEqual(models, ["gemini-3.8-flash", "gemini-3.8-flash", "gemini-3.8-flash", "gemini-3.8-flash", "gemini-3.6-flash"]);
  assert.deepEqual(tracker.data.records.map((record) => record.accountingStatus), ["confirmed_zero", "confirmed_zero", "confirmed_zero", "confirmed_zero", "exact"]);
  assert.equal(context.fallbacks, 1);
  assert.equal(context.analysesUsingFallbackModel, 0);
});

test("a model-specific 429 permits Help and RetryInfo companions and advances immediately", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const models: ApprovedGeminiModel[] = [];
  await generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, fetchImplementation: (async (_url, init) => {
    const model = requestedModel(init); models.push(model); return model === "gemini-3.8-flash"
      ? modelQuota([helpDetail, quotaFailure(quotaViolation(model)), retryInfoDetail])
      : jsonResponse(successfulBody);
  }) as typeof fetch });
  assert.deepEqual(models, ["gemini-3.8-flash", "gemini-3.6-flash"]);
});

test("Help and RetryInfo without a QuotaFailure are terminal even when the message names the model", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  let calls = 0;
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, fetchImplementation: (async () => {
    calls++;
    return modelQuota([helpDetail, retryInfoDetail], "gemini-3.8-flash quota exhausted");
  }) as typeof fetch }), /HTTP 429/);
  assert.equal(calls, 1);
});

test("a QuotaFailure attributed to another model is terminal", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  let calls = 0;
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, fetchImplementation: (async () => {
    calls++;
    return modelQuota([quotaFailure(quotaViolation("gemini-3.6-flash"))]);
  }) as typeof fetch }), /HTTP 429/);
  assert.equal(calls, 1);
});

test("a QuotaFailure without quotaDimensions.model is terminal", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  let calls = 0;
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, fetchImplementation: (async () => {
    calls++;
    return modelQuota([quotaFailure(quotaViolation())]);
  }) as typeof fetch }), /HTTP 429/);
  assert.equal(calls, 1);
});

test("a QuotaFailure without quotaMetric or quotaId is terminal", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  let calls = 0;
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, fetchImplementation: (async () => {
    calls++;
    return modelQuota([quotaFailure({ quotaDimensions: { model: "gemini-3.8-flash" } })]);
  }) as typeof fetch }), /HTTP 429/);
  assert.equal(calls, 1);
});

test("an unknown companion detail makes an otherwise valid QuotaFailure terminal", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  let calls = 0;
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, fetchImplementation: (async () => {
    calls++;
    return modelQuota([quotaFailure(quotaViolation("gemini-3.8-flash")), { "@type": "type.googleapis.com/google.rpc.UnknownMetadata" }]);
  }) as typeof fetch }), /HTTP 429/);
  assert.equal(calls, 1);
});

test("multiple matching QuotaFailure details permit fallback", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const models: ApprovedGeminiModel[] = [];
  await generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, fetchImplementation: (async (_url, init) => {
    const model = requestedModel(init);
    models.push(model);
    return model === "gemini-3.8-flash"
      ? modelQuota([quotaFailure(quotaViolation(model)), quotaFailure({ quotaId: "requests-per-model", quotaDimensions: { model } })])
      : jsonResponse(successfulBody);
  }) as typeof fetch });
  assert.deepEqual(models, ["gemini-3.8-flash", "gemini-3.6-flash"]);
});

test("ambiguous or shared 429 is terminal and does not fallback", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  let calls = 0;
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, fetchImplementation: (async () => {
    calls++; return jsonResponse({ error: { status: "RESOURCE_EXHAUSTED", message: "Shared project quota" } }, 429, "Too Many Requests");
  }) as typeof fetch }), /HTTP 429/);
  assert.equal(calls, 1);
});

test("3.8 and 3.6 unavailable can reach 3.5 Flash Lite and stop on success", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const models: ApprovedGeminiModel[] = [];
  await generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, retryDelayMs: 0, fetchImplementation: (async (_url, init) => {
    const model = requestedModel(init); models.push(model); return model === "gemini-3.5-flash-lite" ? jsonResponse(successfulBody) : unavailable();
  }) as typeof fetch });
  assert.equal(models.length, 9);
  assert.deepEqual(models.slice(0, 4), Array(4).fill("gemini-3.8-flash"));
  assert.deepEqual(models.slice(4, 8), Array(4).fill("gemini-3.6-flash"));
  assert.equal(models[8], "gemini-3.5-flash-lite");
});

test("authentication, permission, invalid request, and policy failures never fallback", async (t) => {
  for (const item of [{ status: 400, provider: "INVALID_ARGUMENT" }, { status: 401, provider: "UNAUTHENTICATED" }, { status: 403, provider: "PERMISSION_DENIED" }, { status: 403, provider: "SAFETY" }]) {
    await t.test(String(item.provider), async () => {
      const tracker = new MemoryTracker({ records: [], usageUnknown: false });
      let calls = 0;
      await assert.rejects(generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, fetchImplementation: (async () => { calls++; return jsonResponse({ error: { status: item.provider, message: item.provider } }, item.status, "Rejected"); }) as typeof fetch }), new RegExp(`HTTP ${item.status}`));
      assert.equal(calls, 1);
      assert.equal(tracker.data.records[0]?.accountingStatus, "transport_ambiguous");
      assert.equal(tracker.data.records[0]?.ambiguityReason, "response_usage_unavailable");
    });
  }
});

test("a reservation that crosses an accounting boundary is confirmed zero before provider dispatch", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const instants = [
    new Date("2026-10-31T23:59:59.999Z"),
    new Date("2026-10-31T23:59:59.999Z"),
    new Date("2026-11-01T00:00:00.000Z"),
  ];
  let fetchCalls = 0;
  await assert.rejects(generateWithGemini("test", {
    usageTracker: tracker,
    now: () => instants.shift() ?? new Date("2026-11-01T00:00:00.000Z"),
    fetchImplementation: (async () => {
      fetchCalls++;
      return jsonResponse(successfulBody);
    }) as typeof fetch,
  }), /accounting window changed/);
  assert.equal(fetchCalls, 0);
  assert.equal(tracker.data.records[0]?.accountingStatus, "confirmed_zero");
  assert.equal(tracker.data.records[0]?.ambiguityReason, undefined);
});

test("durable accounting intervals cover day, week, and month crossings at the final dispatch handoff", async (t) => {
  for (const boundary of [
    { name: "day", before: "2026-10-08T23:59:59.999Z", after: "2026-10-09T00:00:00.000Z", count: "dailyRequests" as const },
    { name: "week", before: "2026-10-11T23:59:59.999Z", after: "2026-10-12T00:00:00.000Z", count: "weeklyRequests" as const },
    { name: "month", before: "2026-10-31T23:59:59.999Z", after: "2026-11-01T00:00:00.000Z", count: "monthlyRequests" as const },
  ]) {
    await t.test(boundary.name, async () => {
      let clock = new Date(boundary.before);
      const tracker = new MemoryTracker({ records: [], usageUnknown: false }, false, () => clock);
      let fetchCalls = 0;
      await generateWithGemini("test", {
        usageTracker: tracker,
        environment: highLimitEnv,
        now: () => new Date(clock),
        beforeDispatch: () => { clock = new Date(boundary.after); },
        fetchImplementation: (async () => { fetchCalls++; return jsonResponse(successfulBody); }) as typeof fetch,
      });
      assert.equal(fetchCalls, 1);
      const record = tracker.data.records[0]!;
      assert.equal(record.timestamp, boundary.before);
      assert.equal(record.accountingThrough, boundary.after);
      assert.equal(record.accountingStatus, "exact");
      assert.equal(getGeminiUsageCounts(tracker.data.records, clock)[boundary.count], 1);
    });
  }
});

test("a normal request inside unchanged windows dispatches once with a bounded accounting interval", async () => {
  const clock = new Date("2026-10-08T12:00:00.000Z");
  const tracker = new MemoryTracker({ records: [], usageUnknown: false }, false, () => clock);
  let fetchCalls = 0;
  await generateWithGemini("test", {
    usageTracker: tracker,
    now: () => new Date(clock),
    fetchImplementation: (async () => { fetchCalls++; return jsonResponse(successfulBody); }) as typeof fetch,
  });
  assert.equal(fetchCalls, 1);
  assert.equal(tracker.data.records[0]?.accountingThrough, clock.toISOString());
});

test("503 retry crossing at final handoff is charged in the new UTC day", async () => {
  let clock = new Date("2026-10-08T23:59:59.999Z");
  const tracker = new MemoryTracker({ records: [], usageUnknown: false }, false, () => clock);
  let dispatch = 0;
  await generateWithGemini("test", {
    usageTracker: tracker,
    environment: highLimitEnv,
    retryDelayMs: 0,
    now: () => new Date(clock),
    beforeDispatch: () => { dispatch++; if (dispatch === 2) clock = new Date("2026-10-09T00:00:00.000Z"); },
    fetchImplementation: (async () => dispatch === 1 ? unavailable() : jsonResponse(successfulBody)) as typeof fetch,
  });
  assert.equal(dispatch, 2);
  assert.equal(getGeminiUsageCounts(tracker.data.records, clock).dailyRequests, 1);
  assert.equal(tracker.data.records[1]?.accountingThrough, clock.toISOString());
});

test("model fallback crossing at final handoff is charged in the new UTC day", async () => {
  let clock = new Date("2026-10-08T23:59:59.999Z");
  const tracker = new MemoryTracker({ records: [], usageUnknown: false }, false, () => clock);
  let dispatch = 0;
  await generateWithGemini("test", {
    usageTracker: tracker,
    environment: highLimitEnv,
    now: () => new Date(clock),
    beforeDispatch: () => { dispatch++; if (dispatch === 2) clock = new Date("2026-10-09T00:00:00.000Z"); },
    fetchImplementation: (async (_url, init) => requestedModel(init) === "gemini-3.8-flash"
      ? modelQuota([quotaFailure(quotaViolation("gemini-3.8-flash"))]) : jsonResponse(successfulBody)) as typeof fetch,
  });
  assert.equal(dispatch, 2);
  assert.equal(getGeminiUsageCounts(tracker.data.records, clock).dailyRequests, 1);
  assert.equal(tracker.data.records[1]?.model, "gemini-3.6-flash");
  assert.equal(tracker.data.records[1]?.accountingThrough, clock.toISOString());
});

test("a successful malformed output is returned once without model hopping", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  let calls = 0;
  const result = await generateWithGemini("test", { usageTracker: tracker, fetchImplementation: (async () => { calls++; return jsonResponse({ output_text: "not-json", usage: { total_input_tokens: 1, total_output_tokens: 1, total_tokens: 2 } }); }) as typeof fetch });
  assert.equal(result.outputText, "not-json");
  assert.equal(calls, 1);
  assert.equal(tracker.data.records[0]?.accountingStatus, "exact");
  assert.equal(tracker.data.records[0]?.totalTokens, 2);
});

test("an unreadable non-2xx body remains ambiguous and does not retry", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  let calls = 0;
  const response = new Response(new ReadableStream<Uint8Array>({
    pull(controller) { controller.error(new Error("body stream failed")); },
  }), { status: 503, statusText: "Service Unavailable" });
  await assert.rejects(generateWithGemini("test", {
    usageTracker: tracker,
    retryDelayMs: 0,
    fetchImplementation: (async () => { calls++; return response; }) as typeof fetch,
  }), /could not be read safely/);
  assert.equal(calls, 1);
  assert.equal(tracker.data.records[0]?.accountingStatus, "transport_ambiguous");
  assert.equal(tracker.data.records[0]?.ambiguityReason, "response_usage_unavailable");
});

test("all approved models unavailable fail once at the absolute 12-attempt bound", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const context = createGeminiCycleContext();
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, environment: highLimitEnv, cycleContext: context, retryDelayMs: 0, fetchImplementation: (async () => unavailable()) as typeof fetch }), /HTTP 503/);
  assert.equal(MAX_GEMINI_ATTEMPTS_PER_ANALYSIS, 12);
  assert.equal(context.providerAttempts, 12);
  assert.deepEqual(context.requestsByModel, { "gemini-3.8-flash": 4, "gemini-3.6-flash": 4, "gemini-3.5-flash-lite": 4 });
  assert.equal(context.fallbacks, 2);
});

test("the production request ceiling interrupts fallback before a sixth attempt", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const context = createGeminiCycleContext();
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, cycleContext: context, retryDelayMs: 0, fetchImplementation: (async () => unavailable()) as typeof fetch }), /blocked by (usage guard|frozen cycle request allowance)/);
  assert.equal(context.providerAttempts, 5);
});

test("transport ambiguity preserves exact-model reservation and blocks later requests", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, fetchImplementation: (async () => { throw new Error("network unavailable"); }) as typeof fetch }), /before a response was received/);
  assert.equal(tracker.recordCalls, 1);
  assert.equal(tracker.data.records[0]?.model, "gemini-3.8-flash");
  assert.equal(tracker.data.usageUnknown, false);
  assert.equal(tracker.data.records[0]?.accountingStatus, "transport_ambiguous");
  assert.equal(tracker.data.records[0]?.ambiguityReason, "network_error");
  assert.equal(tracker.data.records[0]?.totalTokens, 0);
  let laterFetchCalls = 0;
  await assert.rejects(generateWithGemini("later", { usageTracker: tracker, fetchImplementation: (async () => {
    laterFetchCalls++;
    return jsonResponse(successfulBody);
  }) as typeof fetch }), /blocked by usage guard/);
  assert.equal(laterFetchCalls, 0);
});

test("timeout ambiguity preserves the reservation and does not fallback", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  let calls = 0;
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, timeoutMs: 1, fetchImplementation: (async (_url, init) => {
    calls++;
    const signal = init?.signal as AbortSignal;
    await new Promise<void>((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true }));
    throw new Error("unreachable");
  }) as typeof fetch }), (error: unknown) => {
    assert.match(error instanceof Error ? error.message : "", /timed out after 90 seconds/);
    assert.equal((error as { providerFailureClass?: string }).providerFailureClass, undefined);
    return true;
  });
  assert.equal(calls, 1);
  assert.equal(tracker.data.usageUnknown, false);
  assert.equal(tracker.data.records[0]?.model, "gemini-3.8-flash");
  assert.equal(tracker.data.records[0]?.accountingStatus, "transport_ambiguous");
  assert.equal(tracker.data.records[0]?.ambiguityReason, "timeout");
});

test("Gemini default deadline is 90 seconds and a response after the old boundary remains admissible", async () => {
  assert.equal(GEMINI_TIMEOUT_MS, 90_000);
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const result = await generateWithGemini("test", {
    usageTracker: tracker,
    timeoutMs: 50,
    fetchImplementation: (async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return jsonResponse(successfulBody);
    }) as typeof fetch,
  });
  assert.equal(result.outputText, "GEMINI_OK");
  assert.equal(tracker.data.records[0]?.accountingStatus, "exact");
});

for (const status of [200, 503]) {
  test(`the Gemini deadline cancels a stalled HTTP ${status} body and stops later same-cycle dispatches`, async () => {
    const tracker = new MemoryTracker({ records: [], usageUnknown: false });
    const context = createGeminiCycleContext();
    let calls = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull() { return new Promise<void>(() => {}); },
      cancel() { cancelled = true; },
    });
    await assert.rejects(generateWithGemini("test", {
      usageTracker: tracker, cycleContext: context, timeoutMs: 5,
      fetchImplementation: async () => { calls++; return new Response(body, { status }); },
    }), /timed out after 90 seconds/);
    assert.equal(cancelled, true);
    assert.equal(context.dispatchBlockedByTimeout, true);
    assert.equal(tracker.data.records[0]?.accountingStatus, "transport_ambiguous");
    assert.equal(tracker.data.records[0]?.ambiguityReason, "timeout");
    await assert.rejects(generateWithGemini("later", {
      usageTracker: tracker, cycleContext: context,
      fetchImplementation: async () => { calls++; return jsonResponse(successfulBody); },
    }), /stopped for this cycle/);
    assert.equal(calls, 1);
    assert.equal(tracker.data.records.length, 1);
  });
}

for (const status of [200, 503]) {
  test(`Gemini cancels oversized HTTP ${status} bodies without settling zero usage or redispatching`, async () => {
    const tracker = new MemoryTracker({ records: [], usageUnknown: false });
    const context = geminiBatch.createGeminiBatchCycleContext();
    const prefix = JSON.stringify(status === 200 ? successfulBody : { error: { status: "UNAVAILABLE" } });
    const limit = status === 200 ? 256 * 1024 : 16 * 1024;
    const chunks = [new TextEncoder().encode(prefix.padEnd(limit)), Uint8Array.of(32)];
    let offset = 0;
    let cancelled = false;
    const response = new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks[offset++];
        if (chunk) controller.enqueue(chunk);
        else controller.close();
      },
      cancel() { cancelled = true; return new Promise<void>(() => {}); },
    }, { highWaterMark: 0 }), { status });
    await assert.rejects(geminiBatch.generateBatchWithGemini("test", {
      usageTracker: tracker, environment: env, cycleContext: context, sleep: async () => {},
      fetchImplementation: async () => response,
    }), status === 200 ? /not valid JSON/ : /could not be read safely/);
    assert.equal(cancelled, true);
    assert.equal(context.providerDispatches, 1);
    assert.deepEqual(context.attemptTimings[0]?.responseDiagnostics, {
      httpStatus: status, providerErrorCategory: null, apiVersion: "v1beta", model: "gemini-3.8-flash",
      responseParsing: "body_limit", usageAvailable: false,
    });
    assert.equal(tracker.settlementCalls, 0);
    assert.equal(tracker.data.records[0]?.accountingStatus, "transport_ambiguous");
    assert.equal(tracker.data.records[0]?.ambiguityReason, "response_usage_unavailable");
  });
}

test("Gemini preserves late structured status in a complete bounded error body", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const context = geminiBatch.createGeminiBatchCycleContext();
  const response = jsonResponse({ error: { message: "x".repeat(12_000), status: "PERMISSION_DENIED" } }, 503);
  await assert.rejects(geminiBatch.generateBatchWithGemini("test", {
    usageTracker: tracker, environment: env, cycleContext: context, sleep: async () => {},
    fetchImplementation: async () => response,
  }), /unconfirmed usage: HTTP 503/);
  assert.equal(context.providerDispatches, 1);
  assert.equal(tracker.data.records[0]?.accountingStatus, "transport_ambiguous");
});

test("Gemini parses and settles usage for a complete success body at the byte limit", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const result = await generateWithGemini("test", {
    usageTracker: tracker, environment: env,
    fetchImplementation: async () => new Response(JSON.stringify(successfulBody).padEnd(256 * 1024)),
  });
  assert.equal(result.outputText, "GEMINI_OK");
  assert.equal(tracker.settlementCalls, 1);
  assert.equal(tracker.data.records[0]?.accountingStatus, "exact");
});

test("a monotonic deadline rejects a response whose synchronous parsing outlives it", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  const context = createGeminiCycleContext();
  const readings = [0, 0, 2];
  let reading = 0;
  let calls = 0;
  await assert.rejects(generateWithGemini("test", {
    usageTracker: tracker,
    cycleContext: context,
    timeoutMs: 1,
    monotonicNow: () => readings[Math.min(reading++, readings.length - 1)]!,
    fetchImplementation: (async () => {
      calls += 1;
      return jsonResponse(successfulBody);
    }) as typeof fetch,
  }), /timed out after 90 seconds/);
  assert.equal(tracker.settlementCalls, 0);
  assert.equal(tracker.data.records[0]?.accountingStatus, "transport_ambiguous");
  assert.equal(tracker.data.records[0]?.ambiguityReason, "timeout");
  assert.equal(context.providerAttempts, 1);
  assert.equal(context.fallbacks, 0);
  await assert.rejects(generateWithGemini("later", {
    usageTracker: tracker,
    cycleContext: context,
    fetchImplementation: (async () => { calls += 1; return jsonResponse(successfulBody); }) as typeof fetch,
  }), /stopped for this cycle/);
  assert.equal(calls, 1);
});

test("invalid successful JSON leaves accounting unknown and never model-hops", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false });
  let calls = 0;
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, fetchImplementation: (async () => {
    calls++;
    return new Response("not-json", { status: 200 });
  }) as typeof fetch }), /not valid JSON/);
  assert.equal(calls, 1);
  assert.equal(tracker.data.usageUnknown, false);
  assert.equal(tracker.data.records[0]?.accountingStatus, "transport_ambiguous");
  assert.equal(tracker.data.records[0]?.ambiguityReason, "response_usage_unavailable");
});

test("settlement uncertainty fails safely without fallback", async () => {
  const tracker = new MemoryTracker({ records: [], usageUnknown: false }, true);
  let calls = 0;
  await assert.rejects(generateWithGemini("test", { usageTracker: tracker, fetchImplementation: (async () => { calls++; return jsonResponse(successfulBody); }) as typeof fetch }), /usage could not be recorded safely/);
  assert.equal(calls, 1);
  assert.equal(tracker.data.usageUnknown, false);
  assert.equal(tracker.data.records[0]?.accountingStatus, "transport_ambiguous");
  assert.equal(tracker.data.records[0]?.ambiguityReason, "settlement_uncertain");
});

test("historical usage without model remains valid and counts globally", async () => {
  const tracker = new MemoryTracker({ usageUnknown: false, records: [{ timestamp: new Date().toISOString(), provider: "gemini", operation: "minimal-test", requestCount: 1, inputTokens: 1, outputTokens: 1, totalTokens: 3 }] });
  const check = await checkGeminiUsage(tracker, env);
  assert.equal(check.allowed, true);
  if (check.allowed) assert.equal(check.counts.dailyRequests, 1);
  assert.deepEqual(APPROVED_GEMINI_MODELS, ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]);
});

test("historical attribution remains readable after a model leaves the approved pool", async () => {
  const tracker = new MemoryTracker({ usageUnknown: false, records: [{
    timestamp: new Date().toISOString(), provider: "gemini", operation: "analysis", requestCount: 1,
    inputTokens: 1, outputTokens: 1, totalTokens: 2, model: "retired-historical-model",
  }] });
  const check = await checkGeminiUsage(tracker, env);
  assert.equal(check.allowed, true);
  if (check.allowed) assert.equal(check.counts.dailyRequests, 1);
});
