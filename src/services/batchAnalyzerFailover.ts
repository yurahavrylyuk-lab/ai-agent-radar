import type { OpenAIFallbackLimits } from "../config/openaiFallback.js";
import { parseBatchAnalysis } from "./analysisAgent.js";
import type { D1OpenAIFallbackUsageStore, LunaEvidence } from "./d1OpenAIFallbackUsageStore.js";
import type { AnalyzerOwnership, OwnedScheduledCycle } from "./analyzerOwnership.js";
import type { GeminiBatchCycleContext } from "../tools/llm/gemini.js";
import { prepareLunaDispatch, type LunaTransportResult, type requestLuna } from "../tools/llm/openaiFallback.js";
import type { BatchAnalysisResult, PreparedBatch } from "../types/index.js";
import type { AnalyzerFailoverObservation, AnalyzerFailoverEligibilityReason } from "./monitoringTelemetry.js";

export interface FailoverConsumed { consumed: boolean; }
type LunaStore = Pick<D1OpenAIFallbackUsageStore, "reserve" | "markIntent" | "markObserved" | "settleExact" | "markUnknown">;
interface LunaDependencies {
  cycleStartedAtMonotonic: number;
  monotonicNow: () => number;
  limits: OpenAIFallbackLimits | null;
  apiKey?: string;
  consumed: FailoverConsumed;
  requestLuna?: typeof requestLuna;
}

export type AnalyzerOwnershipObservation = {
  cycleId: string;
  mode: "gemini" | "historical" | "luna503";
  outcome: "selected" | "denied" | "success" | "failed";
  denial: "none" | "configuration" | "timing" | "evidence" | "authority" | "provider" | "accounting";
};

export interface FailoverDependencies extends LunaDependencies {
  primary: () => Promise<BatchAnalysisResult>;
  geminiContext: GeminiBatchCycleContext;
  cycleId: string;
  store: LunaStore & { cancelBeforeDispatch?: D1OpenAIFallbackUsageStore["cancelBeforeDispatch"] };
  ownership?: AnalyzerOwnership;
  onOwnership?: (observation: AnalyzerOwnershipObservation) => void;
  onObservation?: (value: AnalyzerFailoverObservation) => void;
}

export interface HistoricalContinuityDependencies extends LunaDependencies {
  store: LunaStore;
  selectHistorical: () => Promise<boolean>;
  onOwnership?: (observation: AnalyzerOwnershipObservation) => void;
}

export function lunaTimingAllowed(now: number, firstGeminiStart: number | undefined, cycleStart: number): boolean {
  return Number.isFinite(now) && Number.isFinite(firstGeminiStart) && Number.isFinite(cycleStart) &&
    firstGeminiStart !== undefined && firstGeminiStart + 90_000 - now >= 30_000 && cycleStart + 110_000 - now >= 30_000;
}

export function historicalLunaTimingAllowed(now: number, cycleStart: number): boolean {
  return Number.isFinite(now) && Number.isFinite(cycleStart) && now >= cycleStart && cycleStart + 110_000 - now >= 30_000;
}

function eligible(context: GeminiBatchCycleContext): boolean {
  return !context.dispatchBlockedByTimeout && context.retrySkipReason === "exhausted" && context.attempts.length === 3 &&
    context.attempts.every((attempt, index) => attempt.ordinal === index + 1 && attempt.failureClass === "unavailable_503" &&
      attempt.providerFailureClass === "unavailable_503" && attempt.httpStatus === 503 && attempt.accountingOutcome === "confirmed_zero");
}

function evidence(result: LunaTransportResult, endedAt: string): LunaEvidence {
  return { outcome: result.outcome === "success" ? "none" : result.outcome, httpStatus: result.httpStatus, endedAt, durationMs: result.durationMs };
}

function observeSkip(deps: FailoverDependencies, reason: AnalyzerFailoverEligibilityReason, finalAnalyzer: "gemini" | "none" = "none") {
  deps.onObservation?.({ version: 1, provider: "openai", model: "gpt-6-luna", eligible: false, eligibilityReason: reason,
    attempted: false, dispatchCount: 0, startedAt: null, endedAt: null, durationMs: null, outcome: "not_attempted",
    httpStatus: null, usage: null, accountingState: "none", finalAnalyzer });
}

function ownershipReporter(owner: OwnedScheduledCycle, mode: AnalyzerOwnershipObservation["mode"], sink?: (observation: AnalyzerOwnershipObservation) => void) {
  return (outcome: AnalyzerOwnershipObservation["outcome"], denial: AnalyzerOwnershipObservation["denial"]) => {
    try { sink?.({ cycleId: owner.cycleId, mode, outcome, denial }); }
    catch { /* Optional observations do not grant or revoke dispatch. */ }
  };
}

async function runLuna(batch: PreparedBatch, deps: LunaDependencies, store: LunaStore, options: {
  apiKey: string;
  limits: OpenAIFallbackLimits;
  cycleId: string;
  timingAllowed: (now: number) => boolean;
  owner?: OwnedScheduledCycle;
  cancelBeforeDispatch?: (ref: import("./d1OpenAIFallbackUsageStore.js").LunaReservation) => Promise<void>;
  onReservationDenied: () => never;
  onResult?: (result: LunaTransportResult, parsed: boolean) => void;
  onOwnership?: ReturnType<typeof ownershipReporter>;
}): Promise<BatchAnalysisResult> {
  const { owner, timingAllowed, onOwnership } = options;
  let previous = -Infinity;
  const timeAvailable = () => {
    const current = deps.monotonicNow();
    const available = current >= previous && timingAllowed(current) && (!owner || new Date().toISOString().slice(0, 10) === owner.day);
    previous = current;
    return available;
  };
  const requireTime = () => {
    if (!timeAvailable()) {
      onOwnership?.("denied", "timing");
      throw new Error("OpenAI analysis deadline expired.");
    }
  };
  const transport = { apiKey: options.apiKey, fetch: ((input, init) => globalThis.fetch(input, init)) as typeof fetch, monotonicNow: deps.monotonicNow };
  const dispatch = deps.requestLuna ? () => deps.requestLuna!(batch, transport) : prepareLunaDispatch(batch, transport);

  if (owner) requireTime();
  deps.consumed.consumed = true;
  let reservation;
  try { reservation = await store.reserve(options.cycleId, options.limits); }
  catch {
    onOwnership?.("denied", "authority");
    throw new Error("OpenAI reservation could not be confirmed safely.");
  }
  if (!reservation) {
    onOwnership?.("denied", "authority");
    options.onReservationDenied();
  }
  if (owner) requireTime();
  try { await store.markIntent(reservation); }
  catch {
    onOwnership?.("denied", "authority");
    throw new Error("OpenAI fallback accounting intent could not be confirmed safely.");
  }
  if (owner) requireTime();
  else if (!timingAllowed(deps.monotonicNow())) {
    try { await options.cancelBeforeDispatch?.(reservation); }
    catch { /* The surviving reservation blocks later dispatch. */ }
    options.onReservationDenied();
  }
  try { await store.markObserved(reservation); }
  catch {
    onOwnership?.("denied", "authority");
    throw new Error("OpenAI final dispatch authority could not be confirmed safely.");
  }
  if (owner) requireTime();
  // No asynchronous work may separate the final acknowledgement from fetch.
  const result = await dispatch();
  const endedAt = new Date().toISOString();
  try {
    if (result.usage) await store.settleExact(reservation, result.usage, evidence(result, endedAt));
    else await store.markUnknown(reservation, evidence(result, endedAt));
  } catch {
    onOwnership?.("failed", "accounting");
    throw new Error("OpenAI analysis accounting could not be confirmed safely.");
  }
  if (result.outcome !== "success" || !result.outputText) {
    options.onResult?.(result, false);
    onOwnership?.("failed", "provider");
    throw new Error("OpenAI fallback analysis failed.");
  }
  let analysis: BatchAnalysisResult;
  try { analysis = parseBatchAnalysis(result.outputText, batch); }
  catch {
    options.onResult?.(result, false);
    onOwnership?.("failed", "provider");
    throw new Error("OpenAI fallback analysis failed.");
  }
  options.onResult?.(result, true);
  onOwnership?.("success", "none");
  return analysis;
}

export async function analyzeBatchWithFailover(batch: PreparedBatch, deps: FailoverDependencies): Promise<BatchAnalysisResult> {
  let primaryError: unknown;
  try {
    const result = await deps.primary();
    observeSkip(deps, "gemini_not_exhausted", "gemini");
    return result;
  } catch (error) { primaryError = error; }
  const apiKey = deps.apiKey?.trim();
  const limits = deps.limits;
  const owner = deps.ownership?.owner;
  const onOwnership = owner ? ownershipReporter(owner, "luna503", deps.onOwnership) : undefined;
  const firstGeminiStart = deps.geminiContext.deadlineStartedAtMonotonic;
  const timingAllowed = (now: number) => lunaTimingAllowed(now, firstGeminiStart, deps.cycleStartedAtMonotonic) &&
    (!owner || (historicalLunaTimingAllowed(now, deps.cycleStartedAtMonotonic) && now >= firstGeminiStart!));

  if (!apiKey || !limits) { observeSkip(deps, "configuration"); throw primaryError; }
  if (deps.consumed.consumed) { observeSkip(deps, "consumed"); throw primaryError; }
  if (!eligible(deps.geminiContext)) { observeSkip(deps, "gemini_not_exhausted"); throw primaryError; }
  if (!timingAllowed(deps.monotonicNow())) {
    observeSkip(deps, "timing");
    onOwnership?.("denied", "timing");
    throw primaryError;
  }
  if (deps.ownership) {
    let selected: boolean;
    try { selected = await deps.ownership.selectLuna503(); }
    catch {
      onOwnership?.("denied", "authority");
      throw new Error("Exhausted Gemini lane conversion could not be confirmed safely.");
    }
    if (!selected) {
      observeSkip(deps, "accounting");
      onOwnership?.("denied", "evidence");
      throw primaryError;
    }
    onOwnership?.("selected", "none");
  }

  return runLuna(batch, deps, deps.store, {
    apiKey, limits, cycleId: deps.cycleId, owner, timingAllowed, onOwnership,
    cancelBeforeDispatch: ref => deps.store.cancelBeforeDispatch?.(ref) ?? Promise.resolve(),
    onReservationDenied: () => { observeSkip(deps, "accounting"); throw primaryError; },
    onResult: (result, parsed) => deps.onObservation?.({
      version: 1, provider: "openai", model: "gpt-6-luna", eligible: true, eligibilityReason: "eligible",
      attempted: true, dispatchCount: 1, startedAt: null, endedAt: null, durationMs: result.durationMs, httpStatus: result.httpStatus,
      usage: result.usage, accountingState: result.usage ? "exact" : "unknown",
      outcome: result.outcome === "success" && result.outputText && !parsed ? "invalid_response" : result.outcome,
      finalAnalyzer: parsed ? "openai" : "none",
    }),
  });
}

/** Dedicated historical path with no primary, Gemini provider or retry dependency. */
export async function analyzeHistoricalContinuity(batch: PreparedBatch, owner: OwnedScheduledCycle, deps: HistoricalContinuityDependencies): Promise<BatchAnalysisResult> {
  const onOwnership = ownershipReporter(owner, "historical", deps.onOwnership);
  const apiKey = deps.apiKey?.trim();
  const limits = deps.limits;
  const timingAllowed = (now: number) => historicalLunaTimingAllowed(now, deps.cycleStartedAtMonotonic);
  if (!apiKey || !limits || deps.consumed.consumed) {
    onOwnership("denied", !apiKey || !limits ? "configuration" : "authority");
    throw new Error("Historical continuity is not configured or available.");
  }
  if (!timingAllowed(deps.monotonicNow())) {
    onOwnership("denied", "timing");
    throw new Error("Historical continuity ran out of time.");
  }
  let selected: boolean;
  try { selected = await deps.selectHistorical(); }
  catch {
    onOwnership("denied", "authority");
    throw new Error("Historical lane selection could not be confirmed safely.");
  }
  if (!selected) {
    onOwnership("denied", "evidence");
    throw new Error("Historical continuity evidence was not accepted.");
  }
  onOwnership("selected", "none");
  return runLuna(batch, deps, deps.store, {
    apiKey, limits, cycleId: owner.cycleId, owner, timingAllowed, onOwnership,
    onReservationDenied: () => { throw new Error("Historical continuity reservation was not admitted."); },
  });
}
