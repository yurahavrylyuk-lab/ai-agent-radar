import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { D1MonitoringTelemetry } from "../src/services/d1MonitoringTelemetry.js";
import { attachRssDiagnostics, parseCycleSnapshot, projectRssDiagnostics, serializeCycleSnapshot, validateCycleSnapshot, validateCycleStart, validateDeliveryLedgerObservation, validateRssDiagnostics, validateThreadsCycleMetrics } from "../src/services/monitoringTelemetry.js";
import { rssStructuralSubreasons } from "../src/types/index.js";

const encoder = new TextEncoder();

const start = {
  cycleId: "6d46738d-d269-4f9a-9f8f-1f615340fea8",
  scheduledAt: "2026-10-22T08:00:00.000Z",
  startedAt: "2026-10-22T08:00:00.125Z",
  sourceSha: null,
  workerVersion: null,
};

const snapshot = {
  version: 1 as const,
  braveHealth: "healthy" as const,
  rssHealth: "degraded" as const,
  outage: false,
  candidateCounts: { received: 60, unique: 41, submitted: 41 },
  geminiDispatchCount: 1,
  delivery: null,
  accounting: { reserved: 1, exact: 1, confirmedZero: 0, ambiguous: 0, unavailable: false },
};

const latency = {
  version: 1 as const,
  preFilterInputCount: 47,
  selectedCount: 24,
  selectorExcluded: 23,
  byteExcluded: 1,
  submittedCount: 23,
  promptBytes: 11_234,
  snippetBytesLimit: 128 as const,
  thinkingMode: "low" as const,
  executionMode: "synchronous" as const,
  attemptTimings: [
    { ordinal: 1 as const, requestStartedAt: "2026-10-22T08:00:02.125Z", elapsedMs: 75_331 },
    { ordinal: 2 as const, requestStartedAt: null, elapsedMs: null },
  ],
};

const analyzerFailover = {
  version: 1 as const, provider: "openai" as const, model: "gpt-6-luna" as const,
  eligible: true, eligibilityReason: "eligible" as const, attempted: true, dispatchCount: 1 as const,
  startedAt: "2026-10-22T08:01:02.000Z", endedAt: "2026-10-22T08:01:03.000Z", durationMs: 1000,
  outcome: "success" as const, httpStatus: 200, usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 },
  accountingState: "exact" as const, finalAnalyzer: "openai" as const,
};

const threads = {
  enabled: true, configured: true, publicApprovalAttested: true,
  health: "degraded" as const, reason: "timeout" as const, authentication: "accepted" as const, rotationDue: false,
  attemptedQueries: 3, succeededQueries: 2, failedQueries: 1, skippedQueries: 0,
  observedPositions: 6, validObservations: 5, rejectedPositions: 1,
  outcomes: [
    { queryId: "ai_agents" as const, reason: "ok" as const, httpStatus: 200, elapsedMs: 10, observedPositions: 3, itemTruncated: false, pagingIgnored: true, bodyTruncated: false },
    { queryId: "claude_code" as const, reason: "timeout" as const, httpStatus: null, elapsedMs: 3000, observedPositions: 0, itemTruncated: false, pagingIgnored: false, bodyTruncated: false },
  ],
  pipeline: { duplicates: 1, retainedOwned: 3, retainedAttributed: 4, submitted: 2, selected: 1, delivered: 1 },
};

const rssMetrics = {
  status: "collected" as const, configuredFeeds: 4, attemptedFeeds: 4, succeededFeeds: 3, failedFeeds: 1,
  observedPositions: 12, validCandidates: 9, rejectedItems: 3, itemLimitTruncations: 0,
  outcomes: [
    { feedId: "openai_news", reason: "ok" as const, elapsedMs: 10.9 },
    { feedId: "github_changelog", reason: "http" as const, httpStatus: 503, elapsedMs: 20 },
    { feedId: "cloudflare_ai", reason: "ok" as const, elapsedMs: 30 },
    { feedId: "chrome_developers", reason: "ok" as const, elapsedMs: 9_999 },
  ],
};

test("RSS diagnostics project only bounded approved primitives and preserve legacy snapshots", () => {
  const projected = projectRssDiagnostics(rssMetrics, "degraded");
  assert.deepEqual(projected, {
    version: 1, status: "recorded", collectionStatus: "collected", health: "degraded",
    configuredFeeds: 4, attemptedFeeds: 4, succeededFeeds: 3, failedFeeds: 1,
    outcomes: [
      { feedId: "openai_news", reason: "ok", elapsedMs: 10 },
      { feedId: "github_changelog", reason: "http", httpStatus: 503, elapsedMs: 20 },
      { feedId: "cloudflare_ai", reason: "ok", elapsedMs: 30 },
      { feedId: "chrome_developers", reason: "ok", elapsedMs: 5000 },
    ],
  });
  assert.deepEqual(validateRssDiagnostics(projected), projected);
  assert.deepEqual(parseCycleSnapshot(serializeCycleSnapshot({ ...snapshot, rssDiagnostics: projected })), { ...snapshot, rssDiagnostics: projected });
  assert.equal(parseCycleSnapshot(JSON.stringify(snapshot)).rssDiagnostics, undefined);
  assert.equal(serializeCycleSnapshot(parseCycleSnapshot(JSON.stringify(snapshot))), JSON.stringify(snapshot));
  assert.deepEqual(rssMetrics.outcomes[0], { feedId: "openai_news", reason: "ok", elapsedMs: 10.9 });
  assert.ok(encoder.encode(JSON.stringify(projected)).byteLength <= 1024);
});

test("cycle snapshots reject contradictory root and recorded RSS diagnostic health", () => {
  const degraded = projectRssDiagnostics(rssMetrics, "degraded")!;
  const healthy = projectRssDiagnostics({ ...rssMetrics, succeededFeeds: 4, failedFeeds: 0,
    outcomes: rssMetrics.outcomes.map(({ feedId, elapsedMs }) => ({ feedId, reason: "ok" as const, elapsedMs })) }, "healthy")!;
  assert.throws(() => validateCycleSnapshot({ ...snapshot, rssHealth: "healthy", rssDiagnostics: degraded }), /snapshot/i);
  assert.throws(() => validateCycleSnapshot({ ...snapshot, rssHealth: "degraded", rssDiagnostics: healthy }), /snapshot/i);
  assert.throws(() => validateCycleSnapshot({ ...snapshot, rssHealth: "unavailable", rssDiagnostics: degraded }), /snapshot/i);
  assert.doesNotThrow(() => validateCycleSnapshot({ ...snapshot, rssHealth: "degraded", rssDiagnostics: degraded }));
  assert.doesNotThrow(() => validateCycleSnapshot({ ...snapshot, rssHealth: null, rssDiagnostics: degraded }));
  assert.doesNotThrow(() => validateCycleSnapshot({ ...snapshot, rssDiagnostics: { version: 1, status: "unavailable", reason: "invalid_metrics" } }));
  assert.doesNotThrow(() => validateCycleSnapshot({ ...snapshot, rssDiagnostics: { version: 1, status: "unavailable", reason: "snapshot_budget" } }));
  assert.doesNotThrow(() => validateCycleSnapshot(snapshot));
});

test("RSS diagnostic projection fails closed without retaining arbitrary or inconsistent input", () => {
  assert.equal(projectRssDiagnostics(undefined, null), undefined);
  for (const malformed of [
    { ...rssMetrics, token: "PRIVATE_TOKEN" },
    { ...rssMetrics, configuredFeeds: 6 },
    { ...rssMetrics, attemptedFeeds: 3 },
    { ...rssMetrics, succeededFeeds: 4, failedFeeds: 1 },
    { ...rssMetrics, outcomes: [...rssMetrics.outcomes, { ...rssMetrics.outcomes[0] }] },
    { ...rssMetrics, outcomes: [{ ...rssMetrics.outcomes[0], feedId: "unknown" }, ...rssMetrics.outcomes.slice(1) ] },
    { ...rssMetrics, outcomes: [{ ...rssMetrics.outcomes[0], reason: "private provider body" }, ...rssMetrics.outcomes.slice(1) ] },
    { ...rssMetrics, outcomes: [{ ...rssMetrics.outcomes[0], elapsedMs: -1 }, ...rssMetrics.outcomes.slice(1) ] },
    { ...rssMetrics, outcomes: [{ ...rssMetrics.outcomes[0], elapsedMs: Number.NaN }, ...rssMetrics.outcomes.slice(1) ] },
    { ...rssMetrics, outcomes: [{ ...rssMetrics.outcomes[0], httpStatus: 200 }, ...rssMetrics.outcomes.slice(1) ] },
  ]) assert.deepEqual(projectRssDiagnostics(malformed, "degraded"), { version: 1, status: "unavailable", reason: "invalid_metrics" });
  assert.deepEqual(projectRssDiagnostics(rssMetrics, "healthy"), { version: 1, status: "unavailable", reason: "invalid_metrics" });
  assert.throws(() => validateRssDiagnostics({ ...projectRssDiagnostics(rssMetrics, "degraded"), secret: "PRIVATE" }), /RSS diagnostics/i);
  assert.throws(() => validateCycleSnapshot({ ...snapshot, rssDiagnostics: { version: 1, status: "recorded", outcomes: [] } }), /snapshot/i);
});

test("RSS diagnostic attachment preserves valid core and uses bounded omission markers", () => {
  const diagnostics = projectRssDiagnostics(rssMetrics, "degraded");
  const attached = attachRssDiagnostics(snapshot, diagnostics);
  assert.equal(attached.omission, null);
  assert.deepEqual(attached.snapshot.rssDiagnostics, diagnostics);
  assert.deepEqual(snapshot, { ...snapshot });
  assert.throws(() => attachRssDiagnostics({ ...snapshot, candidateCounts: { ...snapshot.candidateCounts, submitted: 51 } }, diagnostics), /snapshot/i);
  const oversizedCore = { ...snapshot, threads: { ...threads, outcomes: threads.outcomes.map(item => ({ ...item })) }, padding: "x".repeat(8000) } as never;
  assert.throws(() => attachRssDiagnostics(oversizedCore, diagnostics), /snapshot/i);
});

test("RSS diagnostics accept every allowlisted collector outcome and reject persisted coercion", () => {
  for (const reason of ["http", "redirect", "timeout", "body_limit", "encoding", "parse", "structure"] as const) {
    const diagnostics = { version: 1 as const, status: "recorded" as const, collectionStatus: "collected" as const,
      health: "unavailable" as const, configuredFeeds: 1, attemptedFeeds: 1, succeededFeeds: 0, failedFeeds: 1,
      outcomes: [{ feedId: "openai_news" as const, reason, ...(reason === "http" ? { httpStatus: 500 } : {}), elapsedMs: 5000 }] };
    assert.deepEqual(validateRssDiagnostics(diagnostics), diagnostics);
  }
  for (const collectionStatus of ["disabled", "configuration"] as const) {
    const diagnostics = { version: 1 as const, status: "recorded" as const, collectionStatus, health: "unavailable" as const,
      configuredFeeds: 0, attemptedFeeds: 0, succeededFeeds: 0, failedFeeds: 0, outcomes: [] };
    assert.deepEqual(validateRssDiagnostics(diagnostics), diagnostics);
  }
  const valid = projectRssDiagnostics(rssMetrics, "degraded")!;
  for (const malformed of [
    { ...valid, version: 2 },
    { ...valid, outcomes: [{ feedId: "openai_news", reason: "ok", elapsedMs: 1.5 }, ...rssMetrics.outcomes.slice(1) ] },
    { ...valid, outcomes: [{ feedId: "openai_news", reason: "ok", elapsedMs: 5001 }, ...rssMetrics.outcomes.slice(1) ] },
    { ...valid, outcomes: [{ feedId: "openai_news", reason: "ok", elapsedMs: 1, httpStatus: null }, ...rssMetrics.outcomes.slice(1) ] },
    { ...valid, configuredFeeds: 5 },
  ]) assert.throws(() => validateRssDiagnostics(malformed), /RSS diagnostics/i);
});

test("RSS diagnostics round-trip every structural subreason and keep historical v1 readable", () => {
  for (const subreason of rssStructuralSubreasons) {
    const diagnostics = { version: 1 as const, status: "recorded" as const, collectionStatus: "collected" as const,
      health: "unavailable" as const, configuredFeeds: 1, attemptedFeeds: 1, succeededFeeds: 0, failedFeeds: 1,
      outcomes: [{ feedId: "openai_news" as const, reason: "structure" as const, subreason, elapsedMs: 1 }] };
    assert.deepEqual(validateRssDiagnostics(diagnostics), diagnostics);
    assert.deepEqual(parseCycleSnapshot(serializeCycleSnapshot({ ...snapshot, rssHealth: "unavailable", rssDiagnostics: diagnostics })).rssDiagnostics, diagnostics);
  }
  const historical = { version: 1 as const, status: "recorded" as const, collectionStatus: "collected" as const,
    health: "unavailable" as const, configuredFeeds: 1, attemptedFeeds: 1, succeededFeeds: 0, failedFeeds: 1,
    outcomes: [{ feedId: "openai_news" as const, reason: "structure" as const, elapsedMs: 1 }] };
  assert.deepEqual(validateRssDiagnostics(historical), historical);
  assert.deepEqual(parseCycleSnapshot(JSON.stringify(snapshot)), snapshot, "pre-diagnostics snapshots remain readable without rewriting");
  for (const reason of ["invalid_metrics", "snapshot_budget"] as const) {
    const unavailable = { version: 1 as const, status: "unavailable" as const, reason };
    assert.deepEqual(parseCycleSnapshot(serializeCycleSnapshot({ ...snapshot, rssDiagnostics: unavailable })).rssDiagnostics, unavailable);
  }
  assert.throws(
    () => parseCycleSnapshot(`${JSON.stringify(snapshot)}${" ".repeat(8193)}`),
    /byte limit/i,
    "persisted snapshots beyond the exact 8 KiB reader bound fail before parsing",
  );
});

test("persisted RSS subreasons are exact, structure-only, and fail closed on corruption", () => {
  const base = { version: 1 as const, status: "recorded" as const, collectionStatus: "collected" as const,
    health: "unavailable" as const, configuredFeeds: 1, attemptedFeeds: 1, succeededFeeds: 0, failedFeeds: 1 };
  const outcome = { feedId: "openai_news", reason: "structure", subreason: "text_limit", elapsedMs: 1 };
  const invalid = [
    { ...outcome, subreason: "private provider response" },
    { ...outcome, subreason: null },
    { ...outcome, subreason: 1 },
    { ...outcome, subreason: undefined },
    { ...outcome, privateField: "PRIVATE_XML_TEXT" },
    { ...outcome, reason: "parse" },
    { ...outcome, reason: "body_limit" },
    { ...outcome, reason: "ok" },
  ];
  for (const [index, badOutcome] of invalid.entries()) {
    const corrupt = { ...base, outcomes: [badOutcome] };
    assert.throws(() => validateRssDiagnostics(corrupt), /RSS diagnostics/i);
    if (index === 3) {
      assert.doesNotThrow(() => parseCycleSnapshot(JSON.stringify({ ...snapshot, rssHealth: "unavailable", rssDiagnostics: corrupt })),
        "JSON omission of undefined produces the valid historical no-subreason shape");
    } else assert.throws(() => parseCycleSnapshot(JSON.stringify({ ...snapshot, rssHealth: "unavailable", rssDiagnostics: corrupt })), /snapshot/i);
  }
});

test("producer projection copies bounded structural codes or omits the entire invalid optional envelope", () => {
  const metrics = { ...rssMetrics, succeededFeeds: 3, failedFeeds: 1,
    outcomes: rssMetrics.outcomes.map((outcome, index) => index === 1
      ? { feedId: outcome.feedId, reason: "structure" as const, subreason: "text_limit" as const, elapsedMs: outcome.elapsedMs }
      : outcome) };
  const projected = projectRssDiagnostics(metrics, "degraded");
  assert.equal(projected?.status === "recorded" ? projected.outcomes[1]?.subreason : undefined, "text_limit");
  for (const subreason of ["PRIVATE_XML_TEXT", null, undefined]) {
    const malformed = { ...metrics, outcomes: metrics.outcomes.map((outcome, index) => index === 1 ? { ...outcome, subreason } : outcome) };
    assert.deepEqual(projectRssDiagnostics(malformed, "degraded"), { version: 1, status: "unavailable", reason: "invalid_metrics" });
  }
});

test("maximum structural RSS diagnostics remain inside unchanged diagnostic and snapshot byte caps", () => {
  const diagnostics = { version: 1 as const, status: "recorded" as const, collectionStatus: "collected" as const,
    health: "unavailable" as const, configuredFeeds: 4, attemptedFeeds: 4, succeededFeeds: 0, failedFeeds: 4,
    outcomes: ["openai_news", "github_changelog", "cloudflare_ai", "chrome_developers"].map(feedId => ({
      feedId, reason: "structure" as const, subreason: "channel_cardinality" as const, elapsedMs: 5000,
    })) };
  assert.deepEqual(validateRssDiagnostics(diagnostics), diagnostics);
  assert.ok(encoder.encode(JSON.stringify(diagnostics)).byteLength <= 1024);
  const serialized = serializeCycleSnapshot({ ...snapshot, rssHealth: "unavailable", rssDiagnostics: diagnostics });
  assert.ok(encoder.encode(serialized).byteLength <= 8192);
});

test("Gemini response diagnostics round-trip and reject raw provider data", () => {
  const responseDiagnostics = { httpStatus: 503, providerErrorCategory: "UNAVAILABLE", apiVersion: "v1beta",
    model: "gemini-3.8-flash", responseParsing: "parsed", usageAvailable: false } as const;
  const extended = { ...snapshot, latency: { ...latency, attemptTimings: latency.attemptTimings.map(timing => ({ ...timing, responseDiagnostics })) } };
  assert.deepEqual(parseCycleSnapshot(serializeCycleSnapshot(extended)), extended);
  for (const poisoned of [
    { ...responseDiagnostics, providerErrorCategory: "PRIVATE_PROVIDER_TEXT" },
    { ...responseDiagnostics, message: "PRIVATE_PROVIDER_TEXT" },
    { ...responseDiagnostics, prompt: "PRIVATE_PROMPT" },
    { ...responseDiagnostics, body: "PRIVATE_RESPONSE" },
    { ...responseDiagnostics, apiKey: "PRIVATE_KEY" },
  ]) {
    assert.throws(() => validateCycleSnapshot({ ...snapshot, latency: { ...latency,
      attemptTimings: [{ ...latency.attemptTimings[0], responseDiagnostics: poisoned }] } }), /snapshot/i);
  }
});

test("maximum current snapshot shape remains below the unchanged total byte cap", () => {
  const deliveryLedger = { version: 1 as const, key: "daily-digest/2026-11-04" as const, action: "recovery" as const,
    state: "ambiguous" as const, reason: "provider_ambiguous" as const, knownDispatchCount: 1, uncertainSlotCount: 1,
    reconciliation: "pending" as const, replayEvidence: "same_key_requested" as const };
  const maximumShape = {
    ...snapshot,
    latency: { ...latency, attemptTimings: [1, 2, 3].map(ordinal => ({
      ordinal: ordinal as 1 | 2 | 3, requestStartedAt: "2026-10-22T08:00:03.125Z", elapsedMs: 180_000,
      responseDiagnostics: { httpStatus: 429, providerErrorCategory: "RESOURCE_EXHAUSTED" as const, model: "gemini-3.5-flash-lite" as const,
        apiVersion: "v1beta" as const, responseParsing: "read_failed" as const, usageAvailable: false },
    })) },
    analyzerFailover,
    threads: { ...threads, outcomes: [...threads.outcomes,
      { queryId: "codex" as const, reason: "http" as const, httpStatus: 503, elapsedMs: 3000,
        observedPositions: 0, itemTruncated: false, pagingIgnored: false, bodyTruncated: false }] },
    delivery: { deliveryMode: "status_only" as const, deliveryReason: "ai_unavailable" as const,
      analyzedStories: 4, rawStories: 4, replayStories: 4, emailAttempts: 1 as const, emailOutcome: "unknown" as const,
      historyOutcome: "persistence_failed" as const, finalizationReached: true, deliveryLedger },
  };
  const attached = attachRssDiagnostics(maximumShape, projectRssDiagnostics(rssMetrics, "degraded"));
  assert.equal(attached.omission, null);
  const coreBytes = encoder.encode(serializeCycleSnapshot(maximumShape)).byteLength;
  const attachedBytes = encoder.encode(serializeCycleSnapshot(attached.snapshot)).byteLength;
  assert.ok(attachedBytes < 8192);
  assert.ok(8192 - coreBytes > 1024 + encoder.encode(',"rssDiagnostics":').byteLength,
    "the maximum valid current core has enough headroom for every valid bounded RSS diagnostic, so snapshot_budget is latent");
});

test("cycle start accepts trusted null release metadata and rejects malformed identity", () => {
  assert.deepEqual(validateCycleStart(start), start);
  assert.throws(() => validateCycleStart({ ...start, cycleId: "not-uuid" }), /cycle start/i);
  assert.throws(() => validateCycleStart({ ...start, sourceSha: "local-head" }), /cycle start/i);
  assert.throws(() => validateCycleStart({ ...start, workerVersion: "not-uuid" }), /cycle start/i);
  assert.throws(() => validateCycleStart({ ...start, extra: true }), /cycle start/i);
});

test("cycle snapshot is exact, bounded, and free of arbitrary provider text", () => {
  assert.deepEqual(validateCycleSnapshot(snapshot), snapshot);
  assert.equal(serializeCycleSnapshot(snapshot), JSON.stringify(snapshot));
  assert.throws(() => validateCycleSnapshot({ ...snapshot, candidateCounts: { ...snapshot.candidateCounts, submitted: 51 } }), /snapshot/i);
  assert.throws(() => validateCycleSnapshot({ ...snapshot, geminiDispatchCount: 4 }), /snapshot/i);
  assert.throws(() => validateCycleSnapshot({ ...snapshot, providerMessage: "UNIQUE_PRIVATE_PROVIDER_TEXT" }), /snapshot/i);
  assert.throws(() => serializeCycleSnapshot({ ...snapshot, delivery: { arbitrary: "x".repeat(9000) } } as never), /snapshot/i);
});

test("reads legacy and bounded latency snapshots without rewriting legacy shape", () => {
  const legacyJson = JSON.stringify(snapshot);
  assert.deepEqual(parseCycleSnapshot(legacyJson), snapshot);
  assert.equal(serializeCycleSnapshot(parseCycleSnapshot(legacyJson)), legacyJson);
  assert.equal(parseCycleSnapshot(legacyJson).latency, undefined);

  const extended = { ...snapshot, latency };
  const serialized = serializeCycleSnapshot(extended);
  assert.ok(encoder.encode(serialized).byteLength <= 8192);
  assert.deepEqual(parseCycleSnapshot(serialized), extended);
});

test("optional Threads telemetry is exact, bounded, and legacy-compatible", () => {
  assert.deepEqual(validateThreadsCycleMetrics(threads), threads);
  const extended = { ...snapshot, threads };
  assert.deepEqual(parseCycleSnapshot(serializeCycleSnapshot(extended)), extended);
  assert.equal(parseCycleSnapshot(JSON.stringify(snapshot)).threads, undefined);
  for (const malformed of [
    { ...threads, token: "private" },
    { ...threads, outcomes: [...threads.outcomes, { ...threads.outcomes[0] }, { ...threads.outcomes[0] }] },
    { ...threads, outcomes: [threads.outcomes[0], { ...threads.outcomes[0] }] },
    { ...threads, observedPositions: 16 },
    { ...threads, pipeline: { ...threads.pipeline, submitted: 25 } },
    { ...threads, outcomes: [{ ...threads.outcomes[0], postId: "123" }] },
  ]) assert.throws(() => validateThreadsCycleMetrics(malformed), /Threads/i);
});

test("rejects unknown, inconsistent, unbounded, or sensitive latency fields", () => {
  const extended = { ...snapshot, latency };
  for (const badLatency of [
    { ...latency, prompt: "private prompt" },
    { ...latency, body: "provider body" },
    { ...latency, message: "provider message" },
    { ...latency, headers: { authorization: "secret" } },
    { ...latency, arbitrary: true },
    { ...latency, preFilterInputCount: 51 },
    { ...latency, selectedCount: 25 },
    { ...latency, submittedCount: 25 },
    { ...latency, promptBytes: 12_289 },
    { ...latency, snippetBytesLimit: 64 },
    { ...latency, thinkingMode: "high" },
    { ...latency, executionMode: "background" },
    { ...latency, selectorExcluded: 22 },
    { ...latency, byteExcluded: 0 },
    { ...latency, attemptTimings: [...latency.attemptTimings, { ordinal: 3, requestStartedAt: null, elapsedMs: null }, { ordinal: 3, requestStartedAt: null, elapsedMs: null }] },
    { ...latency, attemptTimings: [{ ordinal: 2, requestStartedAt: null, elapsedMs: 180_001 }] },
    { ...latency, attemptTimings: [{ ordinal: 2, requestStartedAt: "not-iso", elapsedMs: 1 }] },
    { ...latency, attemptTimings: [{ ordinal: 2, requestStartedAt: "2026-99-23T08:00:02.125Z", elapsedMs: 1 }] },
  ]) assert.throws(() => validateCycleSnapshot({ ...extended, latency: badLatency }), /snapshot/i);
});

test("bounded analyzer failover snapshot round-trips and rejects arbitrary provider content", () => {
  const extended={...snapshot,analyzerFailover};
  const serialized=serializeCycleSnapshot(extended);
  assert.ok(encoder.encode(JSON.stringify(analyzerFailover)).byteLength<=1024);
  assert.deepEqual(parseCycleSnapshot(serialized),extended);
  for(const bad of [
    {...analyzerFailover,model:"attacker"}, {...analyzerFailover,outcome:"private provider body"},
    {...analyzerFailover,prompt:"secret"}, {...analyzerFailover,usage:{inputTokens:1,outputTokens:2,totalTokens:4}},
    {...analyzerFailover,dispatchCount:2}, {...analyzerFailover,startedAt:"not-utc"},
  ]) assert.throws(()=>validateCycleSnapshot({...snapshot,analyzerFailover:bad}),/snapshot/i);
});

test("delivery snapshot allowlists only bounded finalizer evidence", () => {
  const delivery = {
    deliveryMode: "degraded" as const,
    deliveryReason: "ai_unavailable" as const,
    analyzedStories: 0,
    rawStories: 4,
    replayStories: 0,
    emailAttempts: 1 as const,
    emailOutcome: "accepted" as const,
    historyOutcome: "recorded" as const,
    finalizationReached: true,
  };
  assert.deepEqual(validateCycleSnapshot({ ...snapshot, delivery }).delivery, delivery);
  assert.throws(() => validateCycleSnapshot({ ...snapshot, delivery: { ...delivery, rawStories: 5 } }), /snapshot/i);
  assert.throws(() => validateCycleSnapshot({ ...snapshot, delivery: { ...delivery, message: "provider prose" } }), /snapshot/i);
});

test("optional delivery ledger observation is exact, bounded, redacted, and legacy compatible", () => {
  const deliveryLedger = {
    version: 1 as const,
    key: "daily-digest/2026-11-04" as const,
    action: "recovery" as const,
    state: "ambiguous" as const,
    reason: "provider_ambiguous" as const,
    knownDispatchCount: 1,
    uncertainSlotCount: 1,
    reconciliation: "pending" as const,
    replayEvidence: "same_key_requested" as const,
  };
  assert.deepEqual(validateDeliveryLedgerObservation(deliveryLedger), deliveryLedger);
  const extended = { ...snapshot, delivery: {
    deliveryMode: "status_only" as const, deliveryReason: "ai_unavailable" as const,
    analyzedStories: 0, rawStories: 0, replayStories: 0, emailAttempts: 1 as const,
    emailOutcome: "unknown" as const, historyOutcome: "not_required" as const, finalizationReached: true,
    deliveryLedger,
  } };
  assert.deepEqual(parseCycleSnapshot(serializeCycleSnapshot(extended)), extended);
  assert.equal(parseCycleSnapshot(JSON.stringify(snapshot)).delivery, null);
  for (const malformed of [
    { ...deliveryLedger, recipient: "private@example.test" },
    { ...deliveryLedger, payload: "PRIVATE_PROVIDER_BODY" },
    { ...deliveryLedger, action: "private" },
    { ...deliveryLedger, knownDispatchCount: 3, uncertainSlotCount: 1 },
    { ...deliveryLedger, key: "daily-digest/not-a-date" },
    { ...deliveryLedger, reason: "x".repeat(1100) },
  ]) assert.throws(() => validateDeliveryLedgerObservation(malformed), /delivery ledger/i);
});

class Statement {
  constructor(private readonly db: Database.Database, private readonly sql: string, private readonly values: unknown[] = []) {}
  bind(...values: unknown[]) { return new Statement(this.db, this.sql, values); }
  private compiled() { const bound: unknown[] = []; const sql = this.sql.replace(/\?(\d+)/g, (_match, raw: string) => { bound.push(this.values[Number(raw) - 1]); return "?"; }); return { sql, bound }; }
  async first<T>() { const value=this.compiled(); return (this.db.prepare(value.sql).get(...value.bound) as T | undefined) ?? null; }
  async all<T>() { const value=this.compiled(); return { success: true, results: this.db.prepare(value.sql).all(...value.bound) as T[], meta: {} as D1Meta }; }
  async run() { const value=this.compiled(); const result = this.db.prepare(value.sql).run(...value.bound); return { success: true, results: [], meta: { changes: result.changes } as D1Meta }; }
}
class D1 { constructor(private readonly db: Database.Database) {} prepare(sql: string) { return new Statement(this.db, sql); } }

test("D1 telemetry preserves two same-day invocations and recovers ordered attempt evidence from a fresh instance", async () => {
  const database = new Database(":memory:");
  try {
    for (const file of ["0001_initial.sql", "0003_gemini_usage_model.sql", "0005_gemini_ambiguity_accounting.sql", "0006_gemini_timeout_admission.sql", "0008_monitoring_cycle_observability.sql"])
      database.exec(await readFile(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
    const d1 = new D1(database) as unknown as D1Database;
    const now = new Date("2026-10-22T08:00:02.000Z");
    const repository = new D1MonitoringTelemetry(d1, () => now);
    await repository.createCycle(start);
    const second = { ...start, cycleId: "855a313a-2168-4a8f-8f8e-621f91d47f9c", startedAt: "2026-10-22T08:00:00.250Z" };
    await repository.createCycle(second);
    await repository.checkpoint(start.cycleId, "sources_complete", snapshot);
    await assert.rejects(repository.completeCycle(start.cycleId, snapshot), /before delivery finalization/i);
    database.prepare("INSERT INTO gemini_usage(timestamp,provider,operation,request_count,input_tokens,output_tokens,total_tokens,model,accounting_status,accounting_through) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run("2026-10-22T08:00:01.000Z", "gemini", "analysis", 1, 0, 0, 0, "gemini-3.8-flash", "reserved", "2026-10-22T08:00:01.000Z");
    const id = (database.prepare("SELECT max(id) AS id FROM gemini_usage").get() as { id: number }).id;
    await repository.bindAttempt({ cycleId: start.cycleId, ordinal: 1 }, { id: `d1:${id}`, record: { id, timestamp: "2026-10-22T08:00:01.000Z", provider: "gemini", operation: "analysis", requestCount: 1, inputTokens: 0, outputTokens: 0, totalTokens: 0, model: "gemini-3.8-flash", accountingStatus: "reserved", accountingThrough: "2026-10-22T08:00:01.000Z" } });
    await repository.markDispatchIntent({ cycleId: start.cycleId, ordinal: 1 });
    await repository.recordEvidence({ cycleId: start.cycleId, ordinal: 1 }, { failureClass: "none", httpStatus: null, accountingError: false, observedAt: now.toISOString() });
    const recovered = await new D1MonitoringTelemetry(d1).readCycle(start.cycleId);
    assert.equal(recovered?.phase, "sources_complete");
    assert.deepEqual(recovered?.snapshot, snapshot);
    assert.deepEqual(recovered?.snapshot && {
      brave: recovered.snapshot.braveHealth,
      rss: recovered.snapshot.rssHealth,
      outage: recovered.snapshot.outage,
    }, { brave: "healthy", rss: "degraded", outage: false }, "source health survives without console evidence");
    assert.deepEqual(recovered?.attempts.map(item => [item.ordinal, item.dispatchStatus, item.failureClass]), [[1, "intent", "none"]]);
    assert.equal((database.prepare("SELECT count(*) AS count FROM monitoring_cycles").get() as { count: number }).count, 2);
    const finalSnapshot = { ...snapshot, delivery: { deliveryMode: "status_only" as const, deliveryReason: "no_eligible_stories" as const,
      analyzedStories: 0, rawStories: 0, replayStories: 0, emailAttempts: 1 as const, emailOutcome: "accepted" as const,
      historyOutcome: "not_required" as const, finalizationReached: true } };
    await repository.completeCycle(start.cycleId, finalSnapshot);
    assert.equal((await repository.readCycle(start.cycleId))?.phase, "completed");
    const contradictory = { ...snapshot, rssHealth: "healthy", rssDiagnostics: projectRssDiagnostics(rssMetrics, "degraded") };
    database.prepare("UPDATE monitoring_cycles SET snapshot_json=? WHERE cycle_id=?").run(JSON.stringify(contradictory), second.cycleId);
    await assert.rejects(new D1MonitoringTelemetry(d1).readCycle(second.cycleId), /snapshot/i,
      "persisted contradictory RSS health must fail strict adapter readback");
  } finally { database.close(); }
});
