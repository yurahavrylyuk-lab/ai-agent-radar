import { AnalyzerOwnership, identifyHistoricalAttempt, type OwnedScheduledCycle } from "./services/analyzerOwnership.js";
import { acquireOwnedScheduledDay } from "./services/dailyAdmission.js";
import { D1BraveUsageStore } from "./services/d1BraveUsageStore.js";
import { D1DiscoveryHistory } from "./services/d1DiscoveryHistory.js";
import { D1GeminiUsageStore, GEMINI_AUTHORITY_READ_LIMIT } from "./services/d1GeminiUsageStore.js";
import { D1NotificationHistory } from "./services/d1NotificationHistory.js";
import { D1MonitoringTelemetry } from "./services/d1MonitoringTelemetry.js";
import { D1OpenAIFallbackUsageStore, ownedHistoricalLunaStore, ownedLuna503Store } from "./services/d1OpenAIFallbackUsageStore.js";
import { D1EmailDeliveryLedger } from "./services/d1EmailDeliveryLedger.js";
import { deliveryIdentity } from "./services/emailDeliveryLedger.js";
import type { DeliveryLedger } from "./services/emailDeliveryLedger.js";
import type { DiscoveryHistory } from "./services/discoveryHistoryCore.js";
import type { NotificationHistory } from "./services/notificationHistoryCore.js";
import type { BraveUsageStore } from "./services/usageTracker.js";
import type { GeminiUsageRecord, GeminiUsageStore } from "./services/geminiUsageTracker.js";
import type { AnalyzerOwnershipObservation, FailoverDependencies } from "./services/batchAnalyzerFailover.js";
import { projectGeminiResponseDiagnostics } from "./services/geminiResponseDiagnostics.js";
import { attachRssDiagnostics, isTotalDiscoveryOutage, validateAnalyzerFailoverObservation, validateDeliveryLedgerObservation, validateThreadsCycleMetrics, type AnalyzerFailoverObservation, type CycleLatencyV1, type CycleSnapshotV1, type GeminiAttemptTiming, type MonitoringTelemetry } from "./services/monitoringTelemetry.js";
import { inspectGeminiAvailability, type GeminiUsageLimits } from "./services/geminiUsageGuard.js";
import { analyzeBatch, BatchAnalysisError } from "./services/analysisAgent.js";
import { analyzeBatchWithFailover, analyzeHistoricalContinuity } from "./services/batchAnalyzerFailover.js";
import { parseOpenAIFallbackLimits } from "./config/openaiFallback.js";
import { createMonitoringRuntimeConfiguration } from "./services/radarRuntimeConfiguration.js";
import { createGeminiBatchCycleContext, generateBatchWithGemini } from "./tools/llm/gemini.js";
import { RESEND_ONBOARDING_SENDER, sendFrozenWithResend, sendWithResend } from "./tools/email/resend.js";
import { searchWebPage } from "./tools/webSearch.js";
import { createMonitoringCycleSnapshot, finalizeStatusOnlyMonitoringCycle, recoverScheduledBatchDelivery, runBatchMonitoringCycle, type BatchMonitoringDependencies } from "./services/monitor.js";
import { createDailyEmailContext, type DailyDeliveryDependencies } from "./services/notificationOrchestrator.js";
import { collectRss } from "./services/rssDiscovery.js";
import { RSS_FEEDS } from "./config/rssSources.js";
import { rssStructuralSubreasons } from "./types/index.js";
import { collectThreads } from "./services/threadsDiscovery.js";
import { THREADS_QUERIES } from "./config/threadsSources.js";
import type { BatchCycleMetrics, MonitoringCycleResult, PreparedBatch, RssCycleMetrics, ThreadsCycleMetrics } from "./types/index.js";
import { handleEmailFeedbackRoute } from "./services/emailFeedbackRoutes.js";
import { D1EmailFeedbackStore } from "./services/d1EmailFeedbackStore.js";
import { calculateFeedbackPreferenceProfile, type FeedbackPreferenceProfile } from "./services/feedbackPreferences.js";

export const MAX_SCHEDULED_OUTCOMES_LOGGED = 10;
export const MAX_SCHEDULED_SEARCH_FAILURES_LOGGED = 10;
export const MAX_SCHEDULED_ERROR_LENGTH = 160;

/** Worker binding names only. Secret values are configured outside source control in Step 8.3. */
export interface RadarWorkerEnv {
  DB: D1Database;
  BRAVE_SEARCH_API_KEY: string;
  BRAVE_DAILY_SEARCH_LIMIT: string;
  BRAVE_WEEKLY_SEARCH_LIMIT: string;
  BRAVE_MONTHLY_SEARCH_LIMIT: string;
  GEMINI_API_KEY: string;
  /** @deprecated Ignored; the approved model pool is source-controlled. */
  GEMINI_MODEL?: string;
  GEMINI_DAILY_REQUEST_LIMIT: string;
  GEMINI_WEEKLY_REQUEST_LIMIT: string;
  GEMINI_MONTHLY_REQUEST_LIMIT: string;
  GEMINI_DAILY_TOKEN_LIMIT: string;
  GEMINI_WEEKLY_TOKEN_LIMIT: string;
  GEMINI_MONTHLY_TOKEN_LIMIT: string;
  RESEND_API_KEY: string;
  NOTIFICATION_EMAIL: string;
  CONTROLLED_EXECUTION_TOKEN?: string;
  X_DISCOVERY_ENABLED?: string;
  X_BEARER_TOKEN?: string;
  OPENAI_API_KEY?: string;
  OPENAI_HISTORICAL_GEMINI_CONTINUITY_ENABLED?: string;
  OPENAI_DAILY_REQUEST_LIMIT?: string;
  OPENAI_WEEKLY_REQUEST_LIMIT?: string;
  OPENAI_MONTHLY_REQUEST_LIMIT?: string;
  OPENAI_DAILY_TOKEN_LIMIT?: string;
  OPENAI_WEEKLY_TOKEN_LIMIT?: string;
  OPENAI_MONTHLY_TOKEN_LIMIT?: string;
  THREADS_DISCOVERY_ENABLED?: string;
  THREADS_PUBLIC_SEARCH_APPROVED?: string;
  THREADS_TOKEN_EXPIRES_AT?: string;
  THREADS_ACCESS_TOKEN?: string;
  FEEDBACK_ORIGIN?: string;
  FEEDBACK_SIGNING_KEY_ID?: string;
  FEEDBACK_SIGNING_KEY?: string;
  FEEDBACK_RETIRING_KEY_ID?: string;
  FEEDBACK_RETIRING_KEY?: string;
}

function feedbackConfiguration(env:BatchRuntimeEnvironment) {
  const configured=[env.FEEDBACK_ORIGIN,env.FEEDBACK_SIGNING_KEY_ID,env.FEEDBACK_SIGNING_KEY,env.FEEDBACK_RETIRING_KEY_ID,env.FEEDBACK_RETIRING_KEY].some(Boolean);
  if(!configured)return undefined;
  if(!env.FEEDBACK_ORIGIN || !env.FEEDBACK_SIGNING_KEY_ID || !env.FEEDBACK_SIGNING_KEY
    || Boolean(env.FEEDBACK_RETIRING_KEY_ID)!==Boolean(env.FEEDBACK_RETIRING_KEY)) throw new Error("Feedback configuration is incomplete.");
  const retiring=env.FEEDBACK_RETIRING_KEY_ID&&env.FEEDBACK_RETIRING_KEY?{id:env.FEEDBACK_RETIRING_KEY_ID,secret:env.FEEDBACK_RETIRING_KEY}:undefined;
  return {origin:env.FEEDBACK_ORIGIN,keyring:{active:{id:env.FEEDBACK_SIGNING_KEY_ID,secret:env.FEEDBACK_SIGNING_KEY},...(retiring?{retiring}:{})}};
}

export interface ScheduledCycleSummary {
  analyzerOwnership?: AnalyzerOwnershipObservation;
  dailyAdmission?: "admitted" | "duplicate_recovery" | "held_before_freeze";
  batch?: BatchCycleMetrics;
  rss?: RssCycleMetrics;
  threads?: ThreadsCycleMetrics;
  event: "scheduled_monitoring_cycle_completed";
  searchResultsReceived: number;
  searchFailuresTotal: number;
  searchFailuresOmitted: number;
  searchFailures: Array<{
    queryOrdinal: number;
    error: string;
  }>;
  resultsProcessed: number;
  newDiscoveries: number;
  duplicates: number;
  analysesAttempted: number;
  notificationsSent: number;
  notificationsAlreadySent: number;
  notificationsNotEligible: number;
  failures: number;
  stoppedByAnalysisCap: boolean;
  geminiProviderAttempts: number;
  geminiFallbacks: number;
  analysesUsingFallbackModel: number;
  geminiRequestsByModel: MonitoringCycleResult["geminiRequestsByModel"];
  geminiTimeoutIncompleteAccounting?: NonNullable<MonitoringCycleResult["geminiTimeoutIncompleteAccounting"]>;
  replayCandidatesConsidered: number;
  replayCandidatesEligible: number;
  freshStoriesSent: number;
  replayStoriesSent: number;
  replayLookupTruncated: boolean;
  xRequestsAttempted: number;
  xPostsReceived: number;
  xCandidatesAdmitted: number;
  xDuplicates: number;
  xAccountsFailed: number;
  xTruncated: boolean;
  xFailures: MonitoringCycleResult["xFailures"];
  xBlockedReason?: MonitoringCycleResult["xBlockedReason"];
  geminiBlockedReason?: MonitoringCycleResult["geminiBlockedReason"];
  outcomesTotal: number;
  outcomesOmitted: number;
  outcomes: Array<{
    ordinal: number;
    discoveryStatus?: "new" | "duplicate";
    notificationStatus?: "not_eligible" | "already_sent" | "sent";
    failed: boolean;
    error?: string;
  }>;
  delivery: {
    deliveryMode: "normal" | "degraded" | "status_only";
    deliveryReason: "selected" | "no_eligible_stories" | "ai_unavailable" | "ai_no_selections" | "discovery_unavailable" | "history_unavailable" | "preparation_unavailable" | "persistence_unavailable";
    analyzedStories: number;
    rawStories: number;
    replayStories: number;
    emailAttempts: 0 | 1;
    emailOutcome: "accepted" | "failed" | "unknown" | "not_attempted";
    historyOutcome: "not_required" | "recorded" | "unavailable" | "persistence_failed";
    finalizationReached: boolean;
    deliveryLedger?: import("./types/index.js").DeliveryLedgerObservation;
  };
}

export interface ScheduledMonitoringDependencies {
  runCycle?: () => Promise<MonitoringCycleResult>;
  logInfo?: (summary: ScheduledCycleSummary) => void;
  logWarning?: (warning: { event: "rss_diagnostics_omitted"; cycleId: string; reason: "invalid_metrics" | "snapshot_budget" }) => void;
  telemetry?: MonitoringTelemetry;
  scheduledAt?: Date;
  startedAt?: Date;
  cycleId?: string;
  persistence?: WorkerBatchPersistence;
}

export function createRssDiagnosticsOmissionReporter(
  cycleId: string,
  sink: (warning: { event: "rss_diagnostics_omitted"; cycleId: string; reason: "invalid_metrics" | "snapshot_budget" }) => void = warning => console.warn(warning),
): (reason: "invalid_metrics" | "snapshot_budget") => void {
  let emitted = false;
  return reason => {
    if (emitted) return;
    emitted = true;
    try { sink({ event: "rss_diagnostics_omitted", cycleId, reason }); }
    catch { /* bounded diagnostic warning cannot affect monitoring */ }
  };
}

function redactScheduledError(error: string, env: BatchRuntimeEnvironment, maximumLength = MAX_SCHEDULED_ERROR_LENGTH): string {
  const sensitiveValues = [
    env.BRAVE_SEARCH_API_KEY,
    env.GEMINI_API_KEY,
    env.RESEND_API_KEY,
    env.NOTIFICATION_EMAIL,
    env.CONTROLLED_EXECUTION_TOKEN,
    env.X_BEARER_TOKEN,
    env.OPENAI_API_KEY,
    env.THREADS_ACCESS_TOKEN,
  ]
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .flatMap(value => [value, encodeURIComponent(value)])
    .sort((left, right) => right.length - left.length);

  let safeError = error
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted-email]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\bhttps?:\/\/[^\s<>"']+/gi, "[redacted-url]");
  for (const sensitiveValue of sensitiveValues) {
    safeError = safeError.split(sensitiveValue).join("[redacted]");
  }
  return safeError.slice(0, maximumLength);
}

function boundedCount(value: unknown, maximum = Number.MAX_SAFE_INTEGER): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? Math.min(value, maximum) : 0;
}

function allowedString<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === "string" && allowed.includes(value as T) ? value as T : undefined;
}

/** Copies only bounded application evidence; never serialize the candidate map or model/source text. */
function summarizeBatch(batch: BatchCycleMetrics, env: BatchRuntimeEnvironment): BatchCycleMetrics {
  const selected: BatchCycleMetrics["selected"] = [];
  let remainingProvenance = 75;
  const approvedFeedIds = new Set(RSS_FEEDS.map(feed => feed.id));
  for (const entry of (Array.isArray(batch.selected) ? batch.selected : []).slice(0, 4)) {
    if (!entry || typeof entry.candidateId !== "string" || !/^c(?:00[1-9]|0[1-4][0-9]|050)$/.test(entry.candidateId)
      || !Number.isInteger(entry.score) || entry.score < 1 || entry.score > 10) continue;
    const hostname = typeof entry.hostname === "string"
      && entry.hostname.length <= 253 && /^[A-Za-z0-9.:[\]-]+$/.test(entry.hostname)
      && redactScheduledError(entry.hostname, env, 253) === entry.hostname ? entry.hostname : "[redacted]";
    const provenance: BatchCycleMetrics["selected"][number]["provenance"] = [];
    const seen = new Set<string>();
    for (const pair of (Array.isArray(entry.provenance) ? entry.provenance : []).slice(0, 50)) {
      if (remainingProvenance === 0) break;
      if (!pair || typeof pair !== "object") continue;
      const valid = pair.kind === "brave"
        ? Number.isInteger(pair.queryOrdinal) && pair.queryOrdinal >= 1 && pair.queryOrdinal <= 10
          && Number.isInteger(pair.resultOrdinal) && pair.resultOrdinal >= 1 && pair.resultOrdinal <= 5
        : pair.kind === "rss" ? typeof pair.feedId === "string" && approvedFeedIds.has(pair.feedId)
          && Number.isInteger(pair.itemOrdinal) && pair.itemOrdinal >= 1 && pair.itemOrdinal <= 5
          : pair.kind === "threads" && THREADS_QUERIES.some(query => query.id === pair.queryId)
            && Number.isInteger(pair.resultOrdinal) && pair.resultOrdinal >= 1 && pair.resultOrdinal <= 5;
      if (!valid) continue;
      const key = pair.kind === "brave" ? `b:${pair.queryOrdinal}:${pair.resultOrdinal}`
        : pair.kind === "rss" ? `r:${pair.feedId}:${pair.itemOrdinal}` : `t:${pair.queryId}:${pair.resultOrdinal}`;
      if (seen.has(key)) continue;
      seen.add(key); remainingProvenance--;
      provenance.push(pair.kind === "brave"
        ? { kind: "brave", queryOrdinal: pair.queryOrdinal, resultOrdinal: pair.resultOrdinal }
        : pair.kind === "rss" ? { kind: "rss", feedId: pair.feedId, itemOrdinal: pair.itemOrdinal }
          : { kind: "threads", queryId: pair.queryId, resultOrdinal: pair.resultOrdinal });
    }
    selected.push({ candidateId: entry.candidateId, hostname, score: entry.score, provenance });
  }
  const status = allowedString(batch.status, ["empty", "blocked", "preparation_failed", "provider_failed", "timeout", "invalid_output", "validated"]) ?? "preparation_failed";
  const providerFailureClass = allowedString(batch.providerFailureClass, ["resource_exhausted_429", "unavailable_503"] as const);
  const braveHealth = allowedString(batch.discoverySourceHealth?.brave, ["healthy", "degraded", "unavailable", "quota_blocked"] as const) ?? "unavailable";
  const rssHealth = allowedString(batch.discoverySourceHealth?.rss, ["healthy", "degraded", "unavailable"] as const) ?? "unavailable";
  const threadsHealth = allowedString(batch.discoverySourceHealth?.threads, ["healthy", "degraded", "unavailable", "disabled"] as const);
  const threadsEnabled = batch.discoverySourceHealth?.threadsEnabled === true;
  const successfulResponses = batch.discoverySourceHealth?.successfulResponses;
  const safeSuccesses = successfulResponses && typeof successfulResponses === "object" ? {
    brave: boundedCount(successfulResponses.brave, 10), rss: boundedCount(successfulResponses.rss, 5), threads: boundedCount(successfulResponses.threads, 3),
  } : undefined;
  const attempts = (Array.isArray(batch.attempts) ? batch.attempts : []).slice(0, 3).flatMap(attempt => {
    const ordinal = attempt?.ordinal === 1 || attempt?.ordinal === 2 || attempt?.ordinal === 3 ? attempt.ordinal : undefined;
    const accountingOutcome = allowedString(attempt?.accountingOutcome, ["exact", "confirmed_zero", "transport_ambiguous", "pre_dispatch_zero"] as const);
    const providerClass = allowedString(attempt?.providerFailureClass, ["resource_exhausted_429", "unavailable_503"] as const);
    return ordinal === undefined || accountingOutcome === undefined ? [] : [{ ordinal, accountingOutcome,
      elapsedMs: boundedCount(attempt.elapsedMs, 90_000), ...(providerClass === undefined ? {} : { providerFailureClass: providerClass }) }];
  });
  const geminiResponseDiagnostics = (Array.isArray(batch.geminiResponseDiagnostics) ? batch.geminiResponseDiagnostics : [])
    .slice(0, 3).flatMap(entry => {
      const diagnostics = projectGeminiResponseDiagnostics(entry);
      return diagnostics === undefined ? [] : [diagnostics];
    });
  const latency: CycleLatencyV1 | undefined = (() => {
    const value = batch.latency;
    if (!value || value.version !== 1) return undefined;
    const nullableCount = (entry: unknown, maximum: number): number | null => entry === null ? null
      : typeof entry === "number" && Number.isSafeInteger(entry) && entry >= 0 ? Math.min(entry, maximum) : null;
    const snippetBytesLimit = value.snippetBytesLimit === null || [192, 128, 96, 0].includes(value.snippetBytesLimit)
      ? value.snippetBytesLimit : null;
    const safeUtcInstant = (entry: unknown): string | null => {
      if (typeof entry !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(entry)) return null;
      try { return new Date(entry).toISOString() === entry ? entry : null; }
      catch { return null; }
    };
    const attemptTimings = (Array.isArray(value.attemptTimings) ? value.attemptTimings : []).slice(0, 3).flatMap(timing => {
      const ordinal = timing?.ordinal === 1 || timing?.ordinal === 2 || timing?.ordinal === 3 ? timing.ordinal : undefined;
      if (ordinal === undefined) return [];
      const requestStartedAt = timing.requestStartedAt === null ? null : safeUtcInstant(timing.requestStartedAt);
      return [{ ordinal, requestStartedAt, elapsedMs: nullableCount(timing.elapsedMs, 180_000) }];
    });
    return {
      version: 1,
      preFilterInputCount: nullableCount(value.preFilterInputCount, 50),
      selectedCount: nullableCount(value.selectedCount, 24),
      selectorExcluded: nullableCount(value.selectorExcluded, 50),
      byteExcluded: nullableCount(value.byteExcluded, 24),
      submittedCount: nullableCount(value.submittedCount, 24),
      promptBytes: nullableCount(value.promptBytes, 12_288),
      snippetBytesLimit,
      thinkingMode: value.thinkingMode === "low" ? "low" : null,
      executionMode: value.executionMode === "synchronous" ? "synchronous" : null,
      attemptTimings,
    };
  })();
  const analyzerFailover:AnalyzerFailoverObservation|undefined=(()=>{try{return validateAnalyzerFailoverObservation(batch.analyzerFailover);}catch{return undefined;}})();
  return {
    searchAttempts: boundedCount(batch.searchAttempts, 10), searchSuccesses: boundedCount(batch.searchSuccesses, 10), searchFailures: boundedCount(batch.searchFailures, 10),
    rawObservations: boundedCount(batch.rawObservations, 90), acceptedObservations: boundedCount(batch.acceptedObservations, 90),
    invalid: boundedCount(batch.invalid, 90), homepages: boundedCount(batch.homepages, 90), duplicates: boundedCount(batch.duplicates, 90), known: boundedCount(batch.known, 90),
    poolCapExcluded: boundedCount(batch.poolCapExcluded, 90),
    sizeExcluded: boundedCount(batch.sizeExcluded, 24), submittedCandidates: boundedCount(batch.submittedCandidates, 24), promptBytes: boundedCount(batch.promptBytes, 12_288),
    submittedBySource: { brave: boundedCount(batch.submittedBySource?.brave, 24), rss: boundedCount(batch.submittedBySource?.rss, 24), ...(batch.submittedBySource?.threads === undefined ? {} : { threads: boundedCount(batch.submittedBySource.threads, 24) }) },
    discoverySourceHealth: {
      brave: braveHealth,
      rss: rssHealth,
      ...(threadsHealth === undefined ? {} : { threads: threadsHealth }),
      ...(safeSuccesses === undefined ? {} : { successfulResponses: safeSuccesses, threadsEnabled }),
      outage: safeSuccesses === undefined ? braveHealth === "unavailable" && rssHealth === "unavailable"
        : isTotalDiscoveryOutage(safeSuccesses, threadsEnabled),
    },
    truncationStage: allowedString(batch.truncationStage, ["initial", "snippet384", "snippet192", "snippet128", "snippet96", "snippet0", "title128", "tail"] as const) ?? null,
    status,
    ...(status === "provider_failed" && providerFailureClass !== undefined ? { providerFailureClass } : {}),
    reservationAttempts: boundedCount(batch.reservationAttempts, 3), reservations: boundedCount(batch.reservations, 3), providerDispatches: boundedCount(batch.providerDispatches, 3),
    returnedStories: boundedCount(batch.returnedStories, 4), acceptedStories: boundedCount(batch.acceptedStories, 4), selected,
    freshDelivered: boundedCount(batch.freshDelivered, 4), replayDelivered: boundedCount(batch.replayDelivered, 4), emailCount: boundedCount(batch.emailCount, 1),
    attempts,
    retryEligible: batch.retryEligible === true,
    retryAttempted: batch.retryAttempted === true,
    retrySkipReason: allowedString(batch.retrySkipReason, ["none", "not_eligible", "accounting", "admission", "budget", "exhausted"] as const) ?? "not_eligible",
    ...(latency === undefined ? {} : { latency }),
    ...(geminiResponseDiagnostics.length === 0 ? {} : { geminiResponseDiagnostics }),
    ...(analyzerFailover===undefined?{}:{analyzerFailover:{...analyzerFailover,usage:analyzerFailover.usage?{...analyzerFailover.usage}:null}}),
  };
}

function summarizeRss(rss: RssCycleMetrics): RssCycleMetrics {
  const approvedFeedIds = new Set(RSS_FEEDS.map(feed => feed.id));
  const outcomes = (Array.isArray(rss.outcomes) ? rss.outcomes : []).slice(0, 5).flatMap(outcome => {
    if (!outcome || !approvedFeedIds.has(outcome.feedId)) return [];
    const reason = allowedString(outcome.reason, ["disabled", "configuration", "http", "redirect", "timeout", "body_limit", "encoding", "parse", "structure", "ok"] as const);
    if (!reason) return [];
    const httpStatus = Number.isInteger(outcome.httpStatus) && outcome.httpStatus! >= 100 && outcome.httpStatus! <= 599 ? outcome.httpStatus : undefined;
    const subreason = reason === "structure" ? allowedString(outcome.subreason, rssStructuralSubreasons) : undefined;
    return [{ feedId: outcome.feedId, reason, ...(httpStatus === undefined ? {} : { httpStatus }),
      ...(subreason === undefined ? {} : { subreason }), elapsedMs: boundedCount(outcome.elapsedMs, 5000) }];
  });
  return {
    status: allowedString(rss.status, ["disabled", "configuration", "collected"] as const) ?? "configuration",
    configuredFeeds: boundedCount(rss.configuredFeeds, 5), attemptedFeeds: boundedCount(rss.attemptedFeeds, 5),
    succeededFeeds: boundedCount(rss.succeededFeeds, 5), failedFeeds: boundedCount(rss.failedFeeds, 5),
    observedPositions: boundedCount(rss.observedPositions, 25), validCandidates: boundedCount(rss.validCandidates, 25),
    rejectedItems: boundedCount(rss.rejectedItems, 25), itemLimitTruncations: boundedCount(rss.itemLimitTruncations, 5), outcomes,
  };
}

function summarizeThreads(threads: ThreadsCycleMetrics): ThreadsCycleMetrics | undefined {
  try { return validateThreadsCycleMetrics(structuredClone(threads)); }
  catch { return undefined; }
}

/** Builds the bounded, secret-free payload emitted after a successful scheduled cycle. */
export function createScheduledCycleSummary(
  result: MonitoringCycleResult,
  env: BatchRuntimeEnvironment,
): ScheduledCycleSummary {
  const searchFailures = result.searchFailures
    .slice(0, MAX_SCHEDULED_SEARCH_FAILURES_LOGGED)
    .map((failure) => ({
      queryOrdinal: boundedCount(failure.queryOrdinal, 10),
      error: redactScheduledError(failure.error, env),
    }));
  const outcomes = result.outcomes
    .slice(0, MAX_SCHEDULED_OUTCOMES_LOGGED)
    .map((outcome, index) => ({
      ordinal: index + 1,
      discoveryStatus: allowedString(outcome.discoveryStatus, ["new", "duplicate"]),
      notificationStatus: allowedString(outcome.notificationStatus, ["not_eligible", "already_sent", "sent"]),
      failed: outcome.error !== undefined,
      ...(outcome.error === undefined ? {} : { error: redactScheduledError(outcome.error, env) }),
    }));
  const delivery = result.delivery;
  const deliveryMode = allowedString(delivery?.deliveryMode, ["normal", "degraded", "status_only"] as const) ?? "status_only";
  const deliveryReason = allowedString(delivery?.deliveryReason, ["selected", "no_eligible_stories", "ai_unavailable", "ai_no_selections", "discovery_unavailable", "history_unavailable", "preparation_unavailable", "persistence_unavailable"] as const) ?? "preparation_unavailable";
  const emailOutcome = allowedString(delivery?.emailOutcome, ["accepted", "failed", "unknown", "not_attempted"] as const) ?? "unknown";
  const historyOutcome = allowedString(delivery?.historyOutcome, ["not_required", "recorded", "unavailable", "persistence_failed"] as const) ?? "unavailable";
  let deliveryLedger: import("./types/index.js").DeliveryLedgerObservation | undefined;
  try { if (delivery?.deliveryLedger) deliveryLedger = validateDeliveryLedgerObservation(structuredClone(delivery.deliveryLedger)); }
  catch { /* scheduled logs independently omit malformed ledger evidence */ }

  const threads = result.threads === undefined ? undefined : summarizeThreads(result.threads);
  return {
    event: "scheduled_monitoring_cycle_completed",
    ...(result.batch === undefined ? {} : { batch: summarizeBatch(result.batch, env) }),
    ...(result.rss === undefined ? {} : { rss: summarizeRss(result.rss) }),
    ...(threads === undefined ? {} : { threads }),
    searchResultsReceived: boundedCount(result.searchResultsReceived),
    searchFailuresTotal: result.searchFailures.length,
    searchFailuresOmitted: Math.max(0, result.searchFailures.length - searchFailures.length),
    searchFailures,
    resultsProcessed: boundedCount(result.resultsProcessed),
    newDiscoveries: boundedCount(result.newDiscoveries),
    duplicates: boundedCount(result.duplicates),
    analysesAttempted: boundedCount(result.analysesAttempted),
    notificationsSent: boundedCount(result.notificationsSent),
    notificationsAlreadySent: boundedCount(result.notificationsAlreadySent),
    notificationsNotEligible: boundedCount(result.notificationsNotEligible),
    failures: boundedCount(result.failures),
    stoppedByAnalysisCap: result.stoppedByAnalysisCap === true,
    geminiProviderAttempts: boundedCount(result.geminiProviderAttempts),
    geminiFallbacks: boundedCount(result.geminiFallbacks),
    analysesUsingFallbackModel: boundedCount(result.analysesUsingFallbackModel),
    geminiRequestsByModel: {
      "gemini-3.8-flash": boundedCount(result.geminiRequestsByModel["gemini-3.8-flash"]),
      "gemini-3.6-flash": boundedCount(result.geminiRequestsByModel["gemini-3.6-flash"]),
      "gemini-3.5-flash-lite": boundedCount(result.geminiRequestsByModel["gemini-3.5-flash-lite"]),
    },
    ...(result.geminiTimeoutIncompleteAccounting === undefined ? {} : {
      geminiTimeoutIncompleteAccounting: {
        dailyRequests: boundedCount(result.geminiTimeoutIncompleteAccounting.dailyRequests),
        weeklyRequests: boundedCount(result.geminiTimeoutIncompleteAccounting.weeklyRequests),
        monthlyRequests: boundedCount(result.geminiTimeoutIncompleteAccounting.monthlyRequests),
      },
    }),
    replayCandidatesConsidered: boundedCount(result.replayCandidatesConsidered),
    replayCandidatesEligible: boundedCount(result.replayCandidatesEligible),
    freshStoriesSent: boundedCount(result.freshStoriesSent),
    replayStoriesSent: boundedCount(result.replayStoriesSent),
    replayLookupTruncated: result.replayLookupTruncated === true,
    xRequestsAttempted: boundedCount(result.xRequestsAttempted),
    xPostsReceived: boundedCount(result.xPostsReceived),
    xCandidatesAdmitted: boundedCount(result.xCandidatesAdmitted),
    xDuplicates: boundedCount(result.xDuplicates),
    xAccountsFailed: boundedCount(result.xAccountsFailed),
    xTruncated: result.xTruncated === true,
    xFailures: result.xFailures.slice(0, 5).flatMap(failure => {
      const reason = allowedString(failure.reason, ["auth", "rate_limit", "account_unavailable", "timeout", "provider_error", "malformed_response", "state_unavailable", "contract_drift"]);
      return reason && Number.isInteger(failure.accountOrdinal) && failure.accountOrdinal >= 1 && failure.accountOrdinal <= 5 ? [{ accountOrdinal: failure.accountOrdinal, reason }] : [];
    }),
    ...(allowedString(result.xBlockedReason, ["disabled", "config", "auth", "rate_limit", "budget", "state_unavailable", "price_expired", "contract_drift"]) === undefined ? {} : { xBlockedReason: result.xBlockedReason }),
    ...(allowedString(result.geminiBlockedReason, ["usage_unknown", "daily_request_limit", "weekly_request_limit", "monthly_request_limit", "daily_token_limit", "weekly_token_limit", "monthly_token_limit", "usage_state_unavailable", "invalid_configuration"]) === undefined ? {} : { geminiBlockedReason: result.geminiBlockedReason }),
    outcomesTotal: result.outcomes.length,
    outcomesOmitted: Math.max(0, result.outcomes.length - outcomes.length),
    outcomes,
    delivery: {
      deliveryMode, deliveryReason,
      analyzedStories: boundedCount(delivery?.analyzedStories, 4),
      rawStories: boundedCount(delivery?.rawStories, 4),
      replayStories: boundedCount(delivery?.replayStories, 4),
      emailAttempts: boundedCount(delivery?.emailAttempts, 1) as 0 | 1,
      emailOutcome, historyOutcome,
      finalizationReached: delivery?.finalizationReached === true,
      ...(deliveryLedger ? { deliveryLedger } : {}),
    },
  };
}

/** Composes cloud persistence without starting a monitoring cycle or invoking a provider. */
export function createWorkerPersistence(env: RadarWorkerEnv) {
  return {
    discoveryHistory: new D1DiscoveryHistory(env.DB),
    notificationHistory: new D1NotificationHistory(env.DB),
    braveUsageStore: new D1BraveUsageStore(env.DB),
    geminiUsageStore: new D1GeminiUsageStore(env.DB),
    openaiFallbackUsageStore: new D1OpenAIFallbackUsageStore(env.DB),
    emailDeliveryLedger: new D1EmailDeliveryLedger(env.DB),
  };
}

/** Creates cloud-ready cycle dependencies without invoking a monitoring cycle. */
export interface WorkerMonitoringDependencyOverrides {
  readonly searchPage?: typeof searchWebPage;
  readonly collectRss?: BatchMonitoringDependencies["collectRss"];
  readonly collectThreads?: BatchMonitoringDependencies["collectThreads"];
  readonly attemptTelemetry?: { repository: MonitoringTelemetry; cycleId: string };
  readonly owner?: OwnedScheduledCycle;
  readonly onOwnership?: (observation: AnalyzerOwnershipObservation) => void;
  readonly onAttemptTiming?: (timing: GeminiAttemptTiming) => Promise<void>;
  readonly cycleStartedAtMonotonic?: number;
  readonly monotonicNow?: () => number;
  readonly dailyDelivery?: DailyDeliveryDependencies;
}

export interface WorkerBatchPersistence {
  discoveryHistory: DiscoveryHistory;
  notificationHistory: NotificationHistory;
  braveUsageStore: BraveUsageStore;
  geminiUsageStore: GeminiUsageStore & Pick<D1GeminiUsageStore, "settleObservedAttempt">;
  openaiFallbackUsageStore: FailoverDependencies["store"];
  emailDeliveryLedger: DeliveryLedger;
  feedbackStore?: {
    getPreferenceProfile: (at: string) => Promise<FeedbackPreferenceProfile>;
    pruneExpired: () => Promise<number>;
  };
}

export type BatchRuntimeEnvironment = Omit<RadarWorkerEnv, "DB"> & { DB?: D1Database };

function requireWorkerDatabase(env: BatchRuntimeEnvironment): RadarWorkerEnv {
  if (!env.DB) throw new Error("Batch persistence is unavailable.");
  return env as RadarWorkerEnv;
}

export const workerdRssFetch: typeof fetch = (input, init) => globalThis.fetch(input, init);
export const workerdThreadsFetch: typeof fetch = (input, init) => globalThis.fetch(input, init);

export function createWorkerMonitoringDependencies(
  env: BatchRuntimeEnvironment,
  overrides: WorkerMonitoringDependencyOverrides = {},
  persistence: WorkerBatchPersistence = createWorkerPersistence(requireWorkerDatabase(env)),
): BatchMonitoringDependencies {
  const configuration = createMonitoringRuntimeConfiguration(env as unknown as Record<string, string | undefined>);
  const geminiCycleContext = createGeminiBatchCycleContext();
  const failoverConsumed = { consumed: false };
  let analyzerFailover: AnalyzerFailoverObservation | undefined;
  const monotonicNow = overrides.monotonicNow ?? (() => performance.now());
  const workerSearchPage = overrides.searchPage ?? searchWebPage;

  const db = env.DB;
  const historicalEnabled = !!db && !!overrides.owner && env.OPENAI_HISTORICAL_GEMINI_CONTINUITY_ENABLED === "true";
  const ownership = db && overrides.owner ? new AnalyzerOwnership(db, overrides.owner, historicalEnabled) : undefined;
  const nativeTelemetry = db && ownership ? { repository: new D1MonitoringTelemetry(db), cycleId: ownership.owner.cycleId } : undefined;
  const attemptTelemetry = db ? nativeTelemetry : overrides.attemptTelemetry;
  const geminiStore = db ? new D1GeminiUsageStore(db, GEMINI_AUTHORITY_READ_LIMIT) : persistence.geminiUsageStore;
  const openaiLimits = parseOpenAIFallbackLimits(env as unknown as Record<string, string | undefined>);
  let historical: { record: GeminiUsageRecord; limits: GeminiUsageLimits } | undefined;
  let healthyLimits: GeminiUsageLimits | undefined;
  let lastOwnership: AnalyzerOwnershipObservation | undefined;
  const reportOwnership = (observation: AnalyzerOwnershipObservation) => {
    lastOwnership = observation;
    try { overrides.onOwnership?.(observation); } catch { /* Optional display telemetry. */ }
  };
  const reportGemini = (outcome: AnalyzerOwnershipObservation["outcome"], denial: AnalyzerOwnershipObservation["denial"]) => {
    if (ownership) reportOwnership({ cycleId: ownership.owner.cycleId, mode: "gemini", outcome, denial });
  };
  const lunaDependencies = {
    cycleStartedAtMonotonic: overrides.cycleStartedAtMonotonic ?? Number.NaN, monotonicNow,
    limits: openaiLimits, apiKey: env.OPENAI_API_KEY, consumed: failoverConsumed, onOwnership: reportOwnership,
  };

  return {
    history: persistence.discoveryHistory,
    geminiCycleContext,
    geminiPreflight: async now => {
      historical = undefined;
      const availability = await inspectGeminiAvailability(geminiStore, configuration.environment, now,
        historicalEnabled ? (record, limits) => { historical = { record, limits }; } : undefined);
      healthyLimits = availability.allowed ? availability.limits : undefined;
      if (historicalEnabled && ownership && !availability.allowed && !historical) {
        reportOwnership({ cycleId: ownership.owner.cycleId, mode: "historical", outcome: "denied",
          denial: availability.reason === "invalid_configuration" ? "configuration" : "evidence" });
      }
      return availability;
    },
    getHistoricalAnalyzer: () => {
      const candidate = historical;
      if (!db || !ownership || !historicalEnabled || !candidate) return undefined;
      const owner = ownership.owner;
      return async (batch: PreparedBatch) => {
        let evidence;
        try { evidence = await identifyHistoricalAttempt(db, candidate.record); }
        catch {
          reportOwnership({ cycleId: owner.cycleId, mode: "historical", outcome: "denied", denial: "evidence" });
          throw new Error("Historical Gemini evidence could not be read safely.");
        }
        if (!evidence) {
          reportOwnership({ cycleId: owner.cycleId, mode: "historical", outcome: "denied", denial: "evidence" });
          throw new Error("Historical Gemini evidence was incomplete.");
        }
        return analyzeHistoricalContinuity(batch, owner, {
          ...lunaDependencies,
          store: ownedHistoricalLunaStore(db, ownership, evidence, candidate.limits),
          selectHistorical: () => ownership.selectHistorical(evidence, candidate.limits),
        });
      };
    },
    searchPage: (query, options) => workerSearchPage(query, {
      usageTracker: persistence.braveUsageStore,
      environment: configuration.environment,
      freshness: options?.freshness,
    }),
    collectRss: overrides.collectRss ?? (now => collectRss({ now, fetch: workerdRssFetch })),
    collectThreads: overrides.collectThreads ?? (now => collectThreads({
      enabled: env.THREADS_DISCOVERY_ENABLED === "true",
      publicSearchApproved: env.THREADS_PUBLIC_SEARCH_APPROVED === "true",
      accessToken: env.THREADS_ACCESS_TOKEN,
      tokenExpiresAt: env.THREADS_TOKEN_EXPIRES_AT,
      now,
      fetchImpl: workerdThreadsFetch,
    })),
    getAnalyzerFailoverObservation: () => analyzerFailover,
    analyze: async batch => {
      if (db) {
        if (!ownership || !healthyLimits || !attemptTelemetry) throw new Error("Native Gemini analysis requires acknowledged cycle ownership.");
        try {
          if (!await ownership.selectGemini(healthyLimits)) throw new Error("Gemini lane was not admitted.");
        } catch {
          reportGemini("denied", "authority");
          throw new Error("Gemini lane was not acknowledged.");
        }
        reportGemini("selected", "none");
      }
      try {
        const analysis = await analyzeBatchWithFailover(batch, {
          ...lunaDependencies,
          primary: () => analyzeBatch(batch, {
            generate: input => generateBatchWithGemini(input, {
            usageTracker: geminiStore,
            environment: configuration.environment,
            cycleContext: geminiCycleContext,
            monotonicNow,
            ownedDispatch: ownership,
            ...(attemptTelemetry === undefined ? {} : {
              attemptTelemetry: {
                repository: attemptTelemetry.repository,
                cycleId: attemptTelemetry.cycleId,
                settle: (ref, reservation, outcome) => geminiStore.settleObservedAttempt(ref, reservation, outcome),
              },
            }),
            ...(overrides.onAttemptTiming === undefined ? {} : { onAttemptTiming: overrides.onAttemptTiming }),
            }),
          }),
          geminiContext: geminiCycleContext,
          cycleId: attemptTelemetry?.cycleId ?? "",
          store: db && ownership ? ownedLuna503Store(db, ownership) : persistence.openaiFallbackUsageStore,
          ownership,
          onObservation: value => { analyzerFailover = validateAnalyzerFailoverObservation(value); },
        });
        if (lastOwnership?.mode === "gemini") reportGemini("success", "none");
        return analysis;
      } catch (error) {
        if (lastOwnership?.mode === "gemini") reportGemini("failed", geminiCycleContext.retrySkipReason === "accounting" ? "accounting" : "provider");
        const last = geminiCycleContext.attempts.at(-1);
        if (error instanceof BatchAnalysisError && attemptTelemetry && last?.accountingOutcome === "exact") {
          await attemptTelemetry.repository.recordEvidence(
            { cycleId: attemptTelemetry.cycleId, ordinal: last.ordinal },
            { failureClass: "response_invalid", httpStatus: last.httpStatus ?? null, accountingError: false, observedAt: new Date().toISOString() },
          );
          last.failureClass = "response_invalid";
        }
        throw error;
      }
    },
    notification: {
      history: persistence.notificationHistory,
      sendEmail: (content) => sendWithResend(content, {
        environment: configuration.environment,
      }),
    },
    ...(overrides.dailyDelivery === undefined ? {} : { dailyDelivery: overrides.dailyDelivery }),
  };
}

/** Executes one bounded monitoring cycle only when Cloudflare delivers a scheduled event. */
export async function runScheduledMonitoring(
  env: BatchRuntimeEnvironment,
  dependencies: ScheduledMonitoringDependencies = {},
): Promise<MonitoringCycleResult> {
  let dailyAdmission: ScheduledCycleSummary["dailyAdmission"];
  let analyzerOwnership: AnalyzerOwnershipObservation | undefined;
  const runCycle = dependencies.runCycle ?? (async () => {
    const cycleStartedAtMonotonic = performance.now();
    const context = createDailyEmailContext();
    const telemetry = dependencies.telemetry ?? new D1MonitoringTelemetry(requireWorkerDatabase(env).DB);
    const scheduledAt = dependencies.scheduledAt;
    if (!(scheduledAt instanceof Date) || Number.isNaN(scheduledAt.getTime())) {
      throw new Error("A valid scheduled time is required for scheduled monitoring.");
    }
    const startedAt = dependencies.startedAt ?? new Date();
    const identity = deliveryIdentity(scheduledAt);
    const ledger = dependencies.persistence?.emailDeliveryLedger ?? new D1EmailDeliveryLedger(requireWorkerDatabase(env).DB);
    const feedback = feedbackConfiguration(env);
    const feedbackStore = feedback && env.DB ? new D1EmailFeedbackStore(env.DB) : undefined;
    const gatewayFeedback = feedback && !env.DB ? dependencies.persistence?.feedbackStore : undefined;
    const loadPreferenceProfile = feedbackStore
      ? async () => calculateFeedbackPreferenceProfile(await feedbackStore.loadPreferenceObservations(scheduledAt.toISOString()))
      : gatewayFeedback && (() => gatewayFeedback.getPreferenceProfile(scheduledAt.toISOString()));
    let emailCheckpoint: () => Promise<void> = async () => {};
    const dailyDelivery: DailyDeliveryDependencies = {
      context, identity, ledger,
      recipient: env.NOTIFICATION_EMAIL,
      sender: RESEND_ONBOARDING_SENDER,
      sendFrozen: (body, key) => sendFrozenWithResend(body, key, { environment: env as unknown as Record<string, string | undefined> }),
      beforeEmailAttempt: () => emailCheckpoint(),
      ...(feedback?{feedback}:{}),
      ...(loadPreferenceProfile ? {loadPreferenceProfile} : {}),
    };
    // The Node runner already acquires this same key through its gateway before entering here.
    // Native scheduled execution must acquire it directly before any fresh cycle work.
    const cycleId = env.DB ? crypto.randomUUID() : dependencies.cycleId ?? crypto.randomUUID();
    let owner: OwnedScheduledCycle | undefined;
    if (env.DB) {
      const admission = await acquireOwnedScheduledDay(env.DB, identity.logicalDate, cycleId, identity.scheduledAt);
      if (admission.kind !== "owned") {
        const recovered = await recoverScheduledBatchDelivery(dailyDelivery, admission.kind === "duplicate");
        dailyAdmission = recovered.delivery ? "duplicate_recovery" : "held_before_freeze";
        return recovered;
      }
      owner = admission.owner;
      dailyAdmission = "admitted";
    }
    if (feedbackStore || gatewayFeedback) {
      try {
        if (feedbackStore) await feedbackStore.pruneExpired(startedAt.toISOString());
        else await gatewayFeedback?.pruneExpired();
      } catch { /* bounded feedback cleanup never changes delivery authority */ }
    }
    let cycleCreated = false;
    let latestSnapshot: CycleSnapshotV1 | undefined;
    const warnRssOmission = createRssDiagnosticsOmissionReporter(cycleId, dependencies.logWarning);
    const finalSnapshot = (result: MonitoringCycleResult): CycleSnapshotV1 => {
      const current = createMonitoringCycleSnapshot(result, warnRssOmission);
      if (current.rssDiagnostics !== undefined || latestSnapshot?.rssDiagnostics === undefined) return current;
      const attached = attachRssDiagnostics(current, latestSnapshot.rssDiagnostics);
      if (attached.omission) warnRssOmission(attached.omission);
      return attached.snapshot;
    };
    try {
      await telemetry.createCycle({ cycleId, scheduledAt: scheduledAt.toISOString(), startedAt: startedAt.toISOString(), sourceSha: null, workerVersion: null });
      cycleCreated = true;
    } catch { /* status-only delivery remains available */ }
    const beforeEmailAttempt = async () => {
      if (cycleCreated && latestSnapshot) await telemetry.checkpoint(cycleId, "email_attempting", latestSnapshot);
    };
    emailCheckpoint = beforeEmailAttempt;
    try {
      if (!cycleCreated) return await finalizeStatusOnlyMonitoringCycle(
        dailyDelivery, "preparation_unavailable",
      );
      const onAttemptTiming = async (timing: GeminiAttemptTiming) => {
        if (!latestSnapshot?.latency) throw new Error("Gemini timing cannot be checkpointed before source telemetry.");
        const attemptTimings = [
          ...latestSnapshot.latency.attemptTimings.filter(entry => entry.ordinal !== timing.ordinal),
          { ...timing },
        ].sort((left, right) => left.ordinal - right.ordinal);
        latestSnapshot = {
          ...latestSnapshot,
          latency: { ...latestSnapshot.latency, attemptTimings },
        };
        await telemetry.checkpoint(cycleId, "sources_complete", latestSnapshot);
      };
      const cycleDependencies = createWorkerMonitoringDependencies(env, {
        attemptTelemetry: { repository: telemetry, cycleId },
        owner,
        onOwnership: observation => { analyzerOwnership = observation; },
        onAttemptTiming,
        cycleStartedAtMonotonic,
        dailyDelivery,
      }, dependencies.persistence);
      cycleDependencies.onRssDiagnosticsOmission = warnRssOmission;
      cycleDependencies.onTelemetryCheckpoint = async (phase, snapshot) => {
        latestSnapshot = snapshot;
        await telemetry.checkpoint(cycleId, phase, snapshot);
      };
      const result = await runBatchMonitoringCycle({ ...cycleDependencies, dailyEmailContext: context });
      try { await telemetry.completeCycle(cycleId, finalSnapshot(result)); } catch { /* never retry delivery */ }
      return result;
    } catch {
      const result = await finalizeStatusOnlyMonitoringCycle(
        dailyDelivery,
        "history_unavailable",
      );
      if (cycleCreated) try { await telemetry.completeCycle(cycleId, finalSnapshot(result)); } catch { /* never retry delivery */ }
      return result;
    }
  });
  const result = await runCycle();
  (dependencies.logInfo ?? ((summary) => console.info(summary)))({
    ...createScheduledCycleSummary(result, env),
    ...(dailyAdmission && { dailyAdmission }),
    ...(analyzerOwnership && { analyzerOwnership }),
  });
  return result;
}

/** Registers the single scheduled cycle promise with Cloudflare's event lifetime. */
export function handleScheduledMonitoring(
  env: RadarWorkerEnv,
  context: ExecutionContext,
  dependencies: ScheduledMonitoringDependencies = {},
): void {
  context.waitUntil(runScheduledMonitoring(env, dependencies));
}

export default {
  fetch(request: Request, env: RadarWorkerEnv): Response|Promise<Response> {
    createWorkerPersistence(env);
    const feedback=feedbackConfiguration(env);
    if(feedback) {
      return handleEmailFeedbackRoute(request,env.DB,feedback).then(handled=>handled??new Response("AI Agent Radar worker ready",{headers:{"content-type":"text/plain; charset=UTF-8"}}));
    }
    return new Response("AI Agent Radar worker ready", {
      headers: { "content-type": "text/plain; charset=UTF-8" },
    });
  },
  scheduled(event: ScheduledEvent, env: RadarWorkerEnv, context: ExecutionContext): void {
    handleScheduledMonitoring(env, context, { scheduledAt: new Date(event.scheduledTime) });
  },
};
