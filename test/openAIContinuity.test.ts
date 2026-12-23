import assert from "node:assert/strict";
import test from "node:test";
import { acquireOwnedScheduledDay, acquireScheduledDay } from "../src/services/dailyAdmission.js";
import { createProductionEmailDeliveryDatabase, SqliteD1 } from "./fixtures/emailDeliveryD1.js";

import type Database from "better-sqlite3";
import { D1MonitoringTelemetry } from "../src/services/d1MonitoringTelemetry.js";
import { AnalyzerOwnership, identifyHistoricalAttempt } from "../src/services/analyzerOwnership.js";
import { D1GeminiUsageStore } from "../src/services/d1GeminiUsageStore.js";
import { analyzeHistoricalContinuity, historicalLunaTimingAllowed } from "../src/services/batchAnalyzerFailover.js";
import { ownedHistoricalLunaStore } from "../src/services/d1OpenAIFallbackUsageStore.js";
import { RSS_FEEDS } from "../src/config/rssSources.js";
import { createWorkerPersistence, runScheduledMonitoring, type RadarWorkerEnv, type ScheduledCycleSummary } from "../src/worker.js";

const testCycle = "6d46738d-d269-4f9a-9f8f-1f615340fea8";
const otherCycle = "6d46738d-d269-4f9a-9f8f-1f615340fea9";
const scheduled = "2026-12-21T08:00:00.000Z";
const clock = "2026-12-21T08:01:00.000Z";
const day = scheduled.slice(0, 10);

function pinScheduledClock(t: import("node:test").TestContext): void {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(clock) });
  const prepare = SqliteD1.prototype.prepare;
  t.mock.method(SqliteD1.prototype, "prepare", function (this: SqliteD1, sql: string) {
    return prepare.call(this, sql.replaceAll("'now'", `'${new Date().toISOString()}'`));
  });
}

function pinDatabaseClock(d1: SqliteD1, now = clock): void {
  const prepare = d1.prepare.bind(d1);
  d1.prepare = (sql: string) => prepare(sql.replaceAll("'now'", `'${now}'`));
}

test("V2 day admission issues exactly one owned tuple, with recovery-only for the duplicate", async () => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  pinDatabaseClock(d1);
  try {
    const db = d1 as unknown as D1Database;
    const results = await Promise.all([testCycle, otherCycle].map(id => acquireOwnedScheduledDay(db, day, id, scheduled)));
    assert.equal(results.filter(result => result.kind === "owned").length, 1);
    assert.equal(results.filter(result => result.kind === "duplicate").length, 1);
    const rows = sqlite.prepare("SELECT name,created_at FROM controlled_execution_locks ORDER BY name").all();
    assert.deepEqual(rows, [{ name: `github-batch:admit:${day}`, created_at: clock },
      { name: `radar:v2:${day}:${testCycle}:pending`, created_at: clock }]);
  } finally { sqlite.close(); }
});

test("a failed owner insert rolls back both rows and a lost acknowledgement cannot reacquire", async () => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  pinDatabaseClock(d1);
  try {
    const db = d1 as unknown as D1Database;
    sqlite.exec(`CREATE TRIGGER reject_test_owner BEFORE INSERT ON controlled_execution_locks
      WHEN NEW.name LIKE 'radar:v2:%' BEGIN SELECT RAISE(ABORT, 'fixture conflict'); END`);
    await assert.rejects(acquireOwnedScheduledDay(db, day, testCycle, scheduled));
    assert.deepEqual(sqlite.prepare("SELECT name FROM controlled_execution_locks").all(), []);
    sqlite.exec("DROP TRIGGER reject_test_owner");
    d1.inject({ pattern: /INSERT INTO controlled_execution_locks/, phase: "after" });
    await assert.rejects(acquireOwnedScheduledDay(db, day, testCycle, scheduled));
    assert.equal((await acquireOwnedScheduledDay(db, day, otherCycle, scheduled)).kind, "duplicate");
  } finally { sqlite.close(); }
});


const geminiLimits = { dailyRequests: 5, weeklyRequests: 20, monthlyRequests: 50, dailyTokens: 10_000, weeklyTokens: 50_000, monthlyTokens: 100_000 };
const openaiLimits = { dailyRequests: 1, weeklyRequests: 7, monthlyRequests: 31, dailyTokens: 24_576, weeklyTokens: 172_032, monthlyTokens: 761_856 };
const historicalCycle = "28dbbcf0-ff70-4d00-9d30-1ebb34d4915a";
const historicalTimestamp = "2026-12-16T08:01:37.000Z";
const historicalThrough = "2026-12-16T08:01:38.863Z";
const geminiModel = "gemini-3.8-flash";

function historicalRow(sqlite: Database.Database, http = 400) {
  sqlite.prepare(`INSERT INTO monitoring_cycles(cycle_id,scheduled_at,started_at,updated_at,completed_at,phase,snapshot_json)
    VALUES(?,?,?,?,?,'completed','{}')`).run(historicalCycle, "2026-12-16T08:00:00.000Z", "2026-12-16T08:00:00.000Z",
    "2026-12-16T08:01:39.000Z", "2026-12-16T08:01:39.000Z");
  sqlite.prepare(`INSERT INTO gemini_usage(id,timestamp,provider,operation,request_count,input_tokens,output_tokens,total_tokens,model,accounting_status,accounting_through)
    VALUES(87,?,'gemini','analysis',1,0,0,0,?,'reserved',?)`).run(historicalTimestamp, geminiModel, historicalTimestamp);
  sqlite.prepare(`INSERT INTO monitoring_gemini_attempts(cycle_id,ordinal,usage_id,model,started_at,updated_at,
    dispatch_status,accounting_status,accounting_error,settlement_status,retry_decision,retry_reason)
    VALUES(?,1,87,?,?,?,'not_dispatched','reserved',0,'pending','not_evaluated','none')`)
    .run(historicalCycle, geminiModel, historicalTimestamp, historicalTimestamp);
  for (const stage of ["intent", "observed"]) sqlite.prepare("UPDATE monitoring_gemini_attempts SET dispatch_status=? WHERE usage_id=87").run(stage);
  sqlite.prepare("UPDATE gemini_usage SET accounting_status='transport_ambiguous',ambiguity_reason='response_usage_unavailable',accounting_through=? WHERE id=87").run(historicalThrough);
  sqlite.prepare(`UPDATE monitoring_gemini_attempts SET accounting_status='transport_ambiguous',settlement_status='unresolved',
    ended_at=?,updated_at=?,failure_class='unclassified_http_error',http_status=? WHERE usage_id=87`).run(historicalThrough, historicalThrough, http);
}

async function ownedFixture(d1: SqliteD1) {
  const db = d1 as unknown as D1Database;
  const admission = await acquireOwnedScheduledDay(db, day, testCycle, scheduled);
  assert.equal(admission.kind, "owned");
  if (admission.kind !== "owned") throw new Error("Missing test ownership");
  const owner = admission.owner;
  const telemetry = new D1MonitoringTelemetry(db, () => new Date(clock));
  await telemetry.createCycle({ cycleId: testCycle, scheduledAt: scheduled, startedAt: clock, sourceSha: null, workerVersion: null });
  const created = await telemetry.readCycle(testCycle);
  await telemetry.checkpoint(testCycle, "sources_complete", created!.snapshot);
  return { owner, db, ownership: new AnalyzerOwnership(db, owner, true), telemetry };
}

test("V2 shares the daily serialization key with the previous scheduler in both orders", async () => {
  for (const oldFirst of [true, false]) {
    const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
    pinDatabaseClock(d1);
    try {
      const db = d1 as unknown as D1Database;
      if (oldFirst) {
        assert.equal(await acquireScheduledDay(db, day), true);
        assert.equal((await acquireOwnedScheduledDay(db, day, testCycle, scheduled)).kind, "duplicate");
      } else {
        assert.equal((await acquireOwnedScheduledDay(db, day, testCycle, scheduled)).kind, "owned");
        assert.equal(await acquireScheduledDay(db, day), false);
      }
    } finally { sqlite.close(); }
  }
});

test("only one Gemini intent acknowledgement and no Luna conversion during the reserve-to-bind gap", async () => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  pinDatabaseClock(d1);
  try {
    const { ownership } = await ownedFixture(d1);
    const transition = await Promise.all([ownership.selectGemini(geminiLimits), ownership.selectGemini(geminiLimits)]);
    assert.deepEqual(transition.sort(), [false, true]);
    const record = { timestamp: clock, provider: "gemini", operation: "analysis", model: geminiModel, requestCount: 1,
      inputTokens: 0, outputTokens: 0, totalTokens: 0 } as const;
    const reserve = await ownership.reserveGemini(1, record, { limits: geminiLimits, cycleRequestsRemaining: 3 });
    // A competing actor's unacknowledged view cannot convert or reserve.
    const competing = new AnalyzerOwnership(d1 as unknown as D1Database, ownership.owner);
    assert.equal(await competing.selectLuna503(), false);
    await assert.rejects(ownership.reserveGemini(1, record, { limits: geminiLimits, cycleRequestsRemaining: 3 }));
    await ownership.bindGemini(1, reserve);
    const attempts = await Promise.allSettled([ownership.authorizeGemini(1, reserve, geminiLimits), ownership.authorizeGemini(1, reserve, geminiLimits)]);
    assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
    assert.deepEqual(sqlite.prepare("SELECT dispatch_status,accounting_status FROM monitoring_gemini_attempts").get(),
      { dispatch_status: "intent", accounting_status: "reserved" });
  } finally { sqlite.close(); }
});

for (const stage of ["before", "after"] as const) {
  for (const operation of ["lane", "gemini reserve", "gemini bind", "gemini intent", "luna reserve", "luna intent", "luna observed"] as const) {
    test(`${stage} fault at ${operation} cannot grant or reissue authority`, async t => {
      const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
      pinScheduledClock(t);
      const isHistorical = operation.startsWith("luna");
      if (isHistorical) historicalRow(sqlite);
      const pattern = {
        lane: /UPDATE controlled_execution_locks SET name/,
        "gemini reserve": /INSERT INTO gemini_usage/,
        "gemini bind": /INSERT INTO monitoring_gemini_attempts/,
        "gemini intent": /UPDATE monitoring_gemini_attempts SET dispatch_status='intent'/,
        "luna reserve": /INSERT INTO openai_fallback_usage/,
        "luna intent": /UPDATE openai_fallback_usage\s+SET dispatch_status='intent'/,
        "luna observed": /UPDATE openai_fallback_usage\s+SET dispatch_status='observed'/,
      }[operation];
      d1.inject({ pattern, phase: stage });
      const calls = fixtureProviders(t);
      try {
        await runScheduledMonitoring(environment(d1, isHistorical), { scheduledAt: new Date(scheduled), logInfo: () => {} });
        const restart = new SqliteD1(sqlite);
        pinDatabaseClock(restart);
        await runScheduledMonitoring(environment(restart, isHistorical), { scheduledAt: new Date(scheduled), logInfo: () => {} });
        assert.equal(calls.gemini + calls.openai, 0);
        assert.equal(calls.email, 1);
        assert.equal(sqlite.prepare("SELECT count(*) AS n FROM gemini_usage WHERE id<>87 AND timestamp>=? AND accounting_status='confirmed_zero'").get(day + "T00:00:00.000Z")!.n, 0);
        if (operation === "gemini intent" && stage === "after") {
          assert.deepEqual(sqlite.prepare("SELECT dispatch_status,accounting_status FROM monitoring_gemini_attempts WHERE usage_id<>87").get(),
            { dispatch_status: "intent", accounting_status: "reserved" });
        }
        if (operation === "luna observed" && stage === "after") {
          assert.deepEqual(sqlite.prepare("SELECT dispatch_status,state FROM openai_fallback_usage").get(), { dispatch_status: "observed", state: "reserved" });
        }
      } finally { sqlite.close(); }
    });
  }
}

function environment(d1: SqliteD1, enable = false): RadarWorkerEnv {
  return {
    DB: d1 as unknown as D1Database, BRAVE_SEARCH_API_KEY: "synthetic", GEMINI_API_KEY: "synthetic",
    RESEND_API_KEY: "synthetic", OPENAI_API_KEY: "synthetic", NOTIFICATION_EMAIL: "digest@example.test",
    BRAVE_DAILY_SEARCH_LIMIT: "10", BRAVE_WEEKLY_SEARCH_LIMIT: "100", BRAVE_MONTHLY_SEARCH_LIMIT: "350",
    GEMINI_DAILY_REQUEST_LIMIT: "5", GEMINI_WEEKLY_REQUEST_LIMIT: "20", GEMINI_MONTHLY_REQUEST_LIMIT: "50",
    GEMINI_DAILY_TOKEN_LIMIT: "10000", GEMINI_WEEKLY_TOKEN_LIMIT: "50000", GEMINI_MONTHLY_TOKEN_LIMIT: "100000",
    OPENAI_DAILY_REQUEST_LIMIT: "1", OPENAI_WEEKLY_REQUEST_LIMIT: "7", OPENAI_MONTHLY_REQUEST_LIMIT: "31",
    OPENAI_DAILY_TOKEN_LIMIT: "24576", OPENAI_WEEKLY_TOKEN_LIMIT: "172032", OPENAI_MONTHLY_TOKEN_LIMIT: "761856",
    OPENAI_HISTORICAL_GEMINI_CONTINUITY_ENABLED: enable ? "true" : undefined,
    X_DISCOVERY_ENABLED: "false", THREADS_DISCOVERY_ENABLED: "false",
  };
}

function fixtureProviders(t: import("node:test").TestContext, gemini = 200, loseEmail = false, loseLuna = false) {
  const counts = { brave: 0, rss: 0, gemini: 0, openai: 0, email: 0 };
  const frozen = new Map<string, string>();
  const output = JSON.stringify({ schemaVersion: 1, stories: [{
    candidateId: "c001", relevanceScore: 8, category: "developer_tool", name: "Synthetic AI development tool",
    summary: "Fixture summary.", whyItMatters: "Exercises delivery.", educationalValue: "Exercises ranking.",
    technologies: ["AI"], projectOpportunities: ["Implement a fixture."],
  }] });
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === "api.search.brave.com") {
      counts.brave++;
      return Response.json({ web: { results: Array.from({ length: 5 }, (_, i) => ({
        title: "Synthetic AI development tool", url: `https://example.test/tool-${counts.brave}-${i}`, description: "Synthetic discovery.",
      })) } });
    }
    const feed = RSS_FEEDS.find(feed => feed.endpoint === url.href);
    if (feed) {
      counts.rss++;
      return new Response(`<rss version="2.0"><channel>${Array.from({ length: 5 }, (_, i) => `<item><title>Synthetic RSS</title><link>https://${feed.articleHostnames[0]}/synthetic-${i}</link></item>`).join("")}</channel></rss>`);
    }
    if (url.hostname === "generativelanguage.googleapis.com") {
      counts.gemini++;
      return gemini === 200 ? Response.json({ output_text: output, usage: { total_input_tokens: 9, total_output_tokens: 4, total_tokens: 13 } })
        : Response.json({ error: { status: gemini === 503 ? "UNAVAILABLE" : "INVALID_ARGUMENT", message: "provider canary" } }, { status: gemini });
    }
    if (url.hostname === "api.openai.com") {
      counts.openai++;
      assert.equal(JSON.parse(String(init?.body)).model, "gpt-6-luna");
      if (loseLuna) throw new Error("Synthetic provider response lost");
      return Response.json({ status: "completed", usage: { input_tokens: 9, output_tokens: 4, total_tokens: 13 },
        output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: output }] }] });
    }
    assert.equal(url.hostname, "api.resend.com");
    counts.email++;
    const key = new Headers(init?.headers).get("idempotency-key")!;
    const body = String(init?.body);
    if (frozen.has(key)) assert.equal(frozen.get(key), body);
    else frozen.set(key, body);
    if (loseEmail && counts.email === 1) throw new Error("Synthetic email acknowledgement lost");
    return Response.json({ id: "synthetic-acceptance" });
  });
  return Object.assign(counts, { frozen });
}

for (const [mode, history, enable, gemini, expectedGemini, expectedOpenAI] of [
  ["normal", false, false, 200, 1, 0],
  ["historical", true, true, 200, 0, 1],
  ["disabled", true, false, 200, 0, 0],
  ["three-503", false, true, 503, 3, 1],
  ["same-cycle-400", false, true, 400, 1, 0],
] as const) {
  test(`complete synthetic ${mode} cycle preserves provider limits and frozen delivery`, async t => {
    const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
    pinScheduledClock(t);
    if (history) historicalRow(sqlite);
    const providers = fixtureProviders(t, gemini, mode === "historical");
    const logs: ScheduledCycleSummary[] = [];
    const snapshots = () => [
      sqlite.prepare("SELECT * FROM gemini_usage WHERE id=87").get(),
      sqlite.prepare("SELECT * FROM monitoring_gemini_attempts WHERE usage_id=87").get(),
      sqlite.prepare("SELECT * FROM monitoring_cycles WHERE cycle_id=?").get(historicalCycle),
    ];
    const historicalBefore = snapshots();
    try {
      const writtenBefore = (sqlite.prepare("SELECT total_changes() n").get() as { n: number }).n;
      const cpuBefore = process.cpuUsage(), elapsedBefore = performance.now();
      const result = await runScheduledMonitoring(environment(d1, enable), { scheduledAt: new Date(scheduled), logInfo: log => logs.push(log) });
      const cpu = process.cpuUsage(cpuBefore);
      t.diagnostic(JSON.stringify({ mode, cpuMs: (cpu.user + cpu.system) / 1000, elapsedMs: performance.now() - elapsedBefore,
        calls: d1.calls.first + d1.calls.all + d1.calls.run + d1.calls.batch,
        sqlStatements: d1.calls.first + d1.calls.all + d1.calls.run + d1.calls.batchStatements.reduce((n, count) => n + count, 0),
        mutatedRows: (sqlite.prepare("SELECT total_changes() n").get() as { n: number }).n - writtenBefore,
        providers: [providers.brave, providers.rss, providers.gemini, providers.openai, providers.email] }));
      assert.deepEqual([providers.brave, providers.rss, providers.gemini, providers.openai, providers.email], [10, 4, expectedGemini, expectedOpenAI, 1]);
      assert.deepEqual(snapshots(), historicalBefore);
      assert.equal(sqlite.prepare("SELECT count(*) AS n FROM openai_fallback_usage").get()!.n, expectedOpenAI);
      if (expectedOpenAI) assert.deepEqual(sqlite.prepare("SELECT state,dispatch_status,total_tokens FROM openai_fallback_usage").get(),
        { state: "exact", dispatch_status: "observed", total_tokens: 13 });
      if (mode === "historical") {
        assert.equal(result.batch?.analyzerFailover, undefined);
        assert.equal(logs[0]?.analyzerOwnership?.mode, "historical");
        assert.equal(logs[0]?.analyzerOwnership?.outcome, "success");
        assert.equal(result.delivery?.emailOutcome, "unknown");
      }
      const restart = new SqliteD1(sqlite);
      pinDatabaseClock(restart);
      const recovery = await runScheduledMonitoring(environment(restart, enable), { scheduledAt: new Date(scheduled), logInfo: () => {} });
      assert.equal(recovery.delivery?.emailOutcome, "accepted");
      assert.deepEqual([providers.gemini, providers.openai, providers.email, providers.frozen.size],
        [expectedGemini, expectedOpenAI, mode === "historical" ? 2 : 1, 1]);
      assert.equal(sqlite.prepare("SELECT count(*) n FROM monitoring_cycles WHERE scheduled_at=?").get(scheduled)!.n, 1);
      const snapshot = sqlite.prepare("SELECT snapshot_json FROM monitoring_cycles WHERE scheduled_at=?").get(scheduled)!.snapshot_json;
      assert.doesNotMatch(String(snapshot), /analyzerOwnership|provider canary|geminiResponseDiagnostics/);
    } finally { sqlite.close(); }
  });
}

test("historical time boundary retains exactly 30 seconds; elapsed CAS time cannot authorize a fetch", () => {
  assert.equal(historicalLunaTimingAllowed(80_000, 0), true);
  assert.equal(historicalLunaTimingAllowed(80_001, 0), false);
  assert.equal(historicalLunaTimingAllowed(-1, 0), false);
  assert.equal(historicalLunaTimingAllowed(Number.NaN, 0), false);
});

test("historical and healthy lane selectors cannot both acknowledge", async () => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  pinDatabaseClock(d1);
  historicalRow(sqlite);
  try {
    const { ownership, db, owner } = await ownedFixture(d1);
    const healthy = new AnalyzerOwnership(db, owner);
    const record = (await new D1GeminiUsageStore(db).getUsageData()).records.find(row => row.id === 87)!;
    const evidence = (await identifyHistoricalAttempt(db, record))!;
    const results = await Promise.all([ownership.selectHistorical(evidence, geminiLimits), healthy.selectGemini(geminiLimits)]);
    assert.deepEqual(results, [true, false]);
    await assert.rejects(healthy.authorizeGemini(1, { id: "d1:87", record: { ...record, model: geminiModel } }, geminiLimits));
    const store = ownedHistoricalLunaStore(db, ownership, evidence, geminiLimits);
    const reservation = await store.reserve(testCycle, openaiLimits);
    assert.ok(reservation);
    await assert.rejects(store.markIntent({ ...reservation }));
    await store.markIntent(reservation);
    const intentRace = await Promise.allSettled([store.markObserved(reservation), store.markObserved(reservation)]);
    assert.equal(intentRace.filter(result => result.status === "fulfilled").length, 1);
  } finally { sqlite.close(); }
});

for (const [description, corrupt] of [
  ["missing marker", (db: Database.Database) => db.prepare("DELETE FROM controlled_execution_locks WHERE name=?").run("github-batch:admit:" + day)],
  ["competing owner", (db: Database.Database) => db.prepare("INSERT INTO controlled_execution_locks VALUES(?,?)").run(
    `radar:v2:${day}:${otherCycle}:pending`, clock)],
  ["wrong timestamp", (db: Database.Database) => db.prepare("UPDATE controlled_execution_locks SET created_at=? WHERE name LIKE 'radar:v2:%'").run(scheduled)],
  ["ended cycle", (db: Database.Database) => db.prepare("UPDATE monitoring_cycles SET phase='completed',completed_at=? WHERE cycle_id=?").run(clock, testCycle)],
  ["unknown latch", (db: Database.Database) => db.prepare("UPDATE gemini_usage_state SET usage_unknown=1 WHERE id=1").run()],
] as const) {
  test(`final Gemini intent rejects ${description} introduced after binding`, async () => {
    const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
    pinDatabaseClock(d1);
    try {
      const { ownership } = await ownedFixture(d1);
      assert.equal(await ownership.selectGemini(geminiLimits), true);
      const record = { timestamp: clock, provider: "gemini", operation: "analysis", model: geminiModel, requestCount: 1,
        inputTokens: 0, outputTokens: 0, totalTokens: 0 } as const;
      const reserve = await ownership.reserveGemini(1, record, { limits: geminiLimits, cycleRequestsRemaining: 3 });
      await ownership.bindGemini(1, reserve);
      corrupt(sqlite);
      await assert.rejects(ownership.authorizeGemini(1, reserve, geminiLimits));
      assert.deepEqual(sqlite.prepare("SELECT dispatch_status,accounting_status FROM monitoring_gemini_attempts").get(),
        { dispatch_status: "not_dispatched", accounting_status: "reserved" });
    } finally { sqlite.close(); }
  });
}

for (const [description, edit, openai] of [
  ["wrong HTTP proof", (db: Database.Database) => db.prepare("UPDATE monitoring_gemini_attempts SET http_status=429 WHERE usage_id=87").run(), openaiLimits],
  ["unlinked error classification", (db: Database.Database) => db.prepare("UPDATE monitoring_gemini_attempts SET failure_class='response_invalid' WHERE usage_id=87").run(), openaiLimits],
  ["accounting error", (db: Database.Database) => db.prepare("UPDATE monitoring_gemini_attempts SET accounting_error=1 WHERE usage_id=87").run(), openaiLimits],
  ["different end instant", (db: Database.Database) => db.prepare("UPDATE monitoring_gemini_attempts SET ended_at=? WHERE usage_id=87").run(historicalTimestamp), openaiLimits],
  ["OpenAI quota short of one reservation", (_db: Database.Database) => {}, { ...openaiLimits, dailyTokens: 24_575 }],
] as const) {
  test(`historical lane denies ${description} without modifying historical usage`, async t => {
    const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
    pinScheduledClock(t);
    historicalRow(sqlite);
    edit(sqlite);
    const calls = fixtureProviders(t);
    const before = sqlite.prepare("SELECT * FROM gemini_usage WHERE id=87").get();
    try {
      await runScheduledMonitoring({ ...environment(d1, true), OPENAI_DAILY_TOKEN_LIMIT: String(openai.dailyTokens) },
        { scheduledAt: new Date(scheduled), logInfo: () => {} });
      assert.equal(calls.gemini + calls.openai, 0);
      assert.equal(calls.email, 1);
      assert.deepEqual(sqlite.prepare("SELECT * FROM gemini_usage WHERE id=87").get(), before);
      assert.equal(sqlite.prepare("SELECT count(*) n FROM openai_fallback_usage").get()!.n, 0);
    } finally { sqlite.close(); }
  });
}

test("time consumed by the final Luna CAS denies provider dispatch with the ledger held", async t => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  pinScheduledClock(t);
  historicalRow(sqlite);
  try {
    const { owner, db, ownership } = await ownedFixture(d1);
    const record = (await new D1GeminiUsageStore(db).getUsageData()).records.find(row => row.id === 87)!;
    const evidence = (await identifyHistoricalAttempt(db, record))!;
    const store = ownedHistoricalLunaStore(db, ownership, evidence, geminiLimits);
    let elapsed = 79_999, calls = 0;
    await assert.rejects(analyzeHistoricalContinuity({ prompt: "synthetic", candidates: [], promptBytes: 9, sizeExcluded: 0, truncationStage: "initial" }, owner, {
      store: {
        reserve: store.reserve.bind(store), markIntent: store.markIntent.bind(store),
        markObserved: async reservation => { await store.markObserved(reservation); elapsed = 80_001; },
        settleExact: store.settleExact.bind(store), markUnknown: store.markUnknown.bind(store),
      },
      apiKey: "synthetic", limits: openaiLimits, cycleStartedAtMonotonic: 0, monotonicNow: () => elapsed,
      selectHistorical: () => ownership.selectHistorical(evidence, geminiLimits),
      consumed: { consumed: false }, requestLuna: async () => { calls++; throw new Error("fixture must not dispatch"); },
    }), /deadline/);
    assert.equal(calls, 0);
    assert.deepEqual(sqlite.prepare("SELECT state,dispatch_status FROM openai_fallback_usage").get(), { state: "reserved", dispatch_status: "observed" });
  } finally { sqlite.close(); }
});

test("invalid or orphan day ownership cannot authorize duplicate recovery", async () => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  pinDatabaseClock(d1);
  try {
    const db = d1 as unknown as D1Database;
    assert.equal((await acquireOwnedScheduledDay(db, day, testCycle, "2026-12-21T08:01:00.001Z")).kind, "held");
    sqlite.prepare("INSERT INTO controlled_execution_locks VALUES(?,?)").run(`radar:v2:${day}:bad:pending`, clock);
    assert.equal((await acquireOwnedScheduledDay(db, day, testCycle, scheduled)).kind, "held");
    sqlite.prepare("INSERT INTO controlled_execution_locks VALUES(?,?)").run(`github-batch:admit:${day}`, clock);
    assert.equal((await acquireOwnedScheduledDay(db, day, testCycle, scheduled)).kind, "held");
  } finally { sqlite.close(); }
});

test("Gemini final authority cannot cross the database UTC boundary", async () => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  const prepare = d1.prepare.bind(d1);
  let now = clock;
  d1.prepare = (sql: string) => prepare(sql.replaceAll("'now'", `'${now}'`));
  try {
    const { ownership } = await ownedFixture(d1);
    assert.equal(await ownership.selectGemini(geminiLimits), true);
    const record = { timestamp: clock, provider: "gemini", operation: "analysis", model: geminiModel, requestCount: 1,
      inputTokens: 0, outputTokens: 0, totalTokens: 0 } as const;
    const reserve = await ownership.reserveGemini(1, record, { limits: geminiLimits, cycleRequestsRemaining: 3 });
    await ownership.bindGemini(1, reserve);
    now = "2026-12-22T00:00:00.000Z";
    await assert.rejects(ownership.authorizeGemini(1, reserve, geminiLimits));
    assert.deepEqual(sqlite.prepare("SELECT dispatch_status,accounting_status FROM monitoring_gemini_attempts").get(),
      { dispatch_status: "not_dispatched", accounting_status: "reserved" });
  } finally { sqlite.close(); }
});

function alterNextAcknowledgement(d1: SqliteD1, pattern: RegExp, mode: "zero" | "tuple") {
  const prepare = d1.prepare.bind(d1);
  let pending = true;
  d1.prepare = (sql: string) => {
    const statement = prepare(sql);
    if (!pattern.test(sql)) return statement;
    const bind = statement.bind.bind(statement);
    statement.bind = (...values: unknown[]) => {
      const bound = bind(...values);
      const all = bound.all.bind(bound);
      bound.all = async <T>() => {
        const response = await all<T>();
        if (!pending || response.results.length === 0) return response;
        pending = false;
        if (mode === "zero") return { ...response, meta: { ...response.meta, changes: 0 }, results: [] };
        return { ...response, results: response.results.map(row => {
          const object = row as Record<string, unknown>;
          return { ...object, [Object.keys(object)[0]!]: "wrong identity" } as T;
        }) };
      };
      return bound;
    };
    return statement;
  };
  return () => !pending;
}

for (const [label, matcher, historical] of [
  ["day admission", /INSERT INTO controlled_execution_locks/, false],
  ["lane select", /UPDATE controlled_execution_locks SET name/, false],
  ["Gemini reserve", /INSERT INTO gemini_usage/, false],
  ["Gemini bind", /INSERT INTO monitoring_gemini_attempts/, false],
  ["Gemini intent", /UPDATE monitoring_gemini_attempts SET dispatch_status='intent'/, false],
  ["Luna reserve", /INSERT INTO openai_fallback_usage/, true],
  ["Luna intent", /UPDATE openai_fallback_usage\s+SET dispatch_status='intent'/, true],
  ["Luna observed", /UPDATE openai_fallback_usage\s+SET dispatch_status='observed'/, true],
] as const) {
  for (const mode of ["zero", "tuple"] as const) {
    test(`a ${mode} reply after ${label} commits confers no provider authority`, async t => {
      const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
      pinScheduledClock(t);
      if (historical) historicalRow(sqlite);
      const corrupted = alterNextAcknowledgement(d1, matcher, mode);
      const calls = fixtureProviders(t);
      try {
        const result = runScheduledMonitoring(environment(d1, historical), { scheduledAt: new Date(scheduled), logInfo: () => {} });
        if (mode === "tuple" && label === "day admission") await assert.rejects(result, /acknowledgement/);
        else await result;
        assert.equal(corrupted(), true);
        assert.equal(calls.gemini + calls.openai, 0);
        const restart = new SqliteD1(sqlite);
        await runScheduledMonitoring(environment(restart, historical), { scheduledAt: new Date(scheduled), logInfo: () => {} });
        assert.equal(calls.gemini + calls.openai, 0);
        assert.equal(calls.email, label === "day admission" ? 0 : 1);
      } finally { sqlite.close(); }
    });
  }
}

test("failed source checkpoint never runs an analyzer even with historical evidence", async t => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  pinScheduledClock(t);
  historicalRow(sqlite);
  const calls = fixtureProviders(t);
  d1.inject({ pattern: /UPDATE monitoring_cycles SET phase/, phase: "before" });
  try {
    await runScheduledMonitoring(environment(d1, true), { scheduledAt: new Date(scheduled), logInfo: () => {} });
    assert.equal(calls.gemini + calls.openai, 0);
    assert.equal(calls.email, 1);
    assert.equal(sqlite.prepare("SELECT count(*) n FROM openai_fallback_usage").get()!.n, 0);
  } finally { sqlite.close(); }
});

test("Gemini usage is settled when the observation acknowledgement is lost after fetch starts", async t => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  pinScheduledClock(t);
  const calls = fixtureProviders(t);
  d1.inject({ pattern: /UPDATE monitoring_gemini_attempts SET dispatch_status='observed'/, phase: "after" });
  try {
    await runScheduledMonitoring(environment(d1, true), { scheduledAt: new Date(scheduled), logInfo: () => {} });
    assert.equal(calls.gemini, 1);
    assert.equal(calls.openai, 0);
    assert.deepEqual(sqlite.prepare(`SELECT a.dispatch_status,a.accounting_error,g.accounting_status,g.total_tokens
      FROM monitoring_gemini_attempts a JOIN gemini_usage g ON g.id=a.usage_id`).get(),
      { dispatch_status: "observed", accounting_error: 1, accounting_status: "exact", total_tokens: 13 });
  } finally { sqlite.close(); }
});

test("a lost Luna provider response preserves unknown usage and the next eligible day still cannot spend", async t => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  pinScheduledClock(t);
  historicalRow(sqlite);
  const calls = fixtureProviders(t, 200, false, true);
  try {
    await runScheduledMonitoring(environment(d1, true), { scheduledAt: new Date(scheduled), logInfo: () => {} });
    const first = sqlite.prepare("SELECT state,dispatch_status,total_tokens FROM openai_fallback_usage").all();
    assert.deepEqual(first, [{ state: "unknown", dispatch_status: "observed", total_tokens: null }]);
    t.mock.timers.setTime(new Date("2026-12-22T08:01:00.000Z").getTime());
    await runScheduledMonitoring(environment(new SqliteD1(sqlite), true), { scheduledAt: new Date("2026-12-22T08:00:00.000Z"), logInfo: () => {} });
    assert.deepEqual(sqlite.prepare("SELECT state,dispatch_status,total_tokens FROM openai_fallback_usage").all(), first);
    assert.deepEqual([calls.gemini, calls.openai, calls.email], [0, 1, 2]);
  } finally { sqlite.close(); }
});

test("historical transitions bind the exact past ledger and attempt identity", async () => {
  for (const edit of [
    { id: 88 }, { timestamp: "2026-12-16T08:01:36.000Z" }, { accountingThrough: "2026-12-16T08:01:39.000Z" },
    { model: "gemini-3.6-flash" as const }, { cycleId: otherCycle }, { ordinal: 2 as const },
  ]) {
    const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
    pinDatabaseClock(d1);
    historicalRow(sqlite);
    try {
      const { db, ownership } = await ownedFixture(d1);
      const record = (await new D1GeminiUsageStore(db).getUsageData()).records.find(row => row.id === 87)!;
      const evidence = (await identifyHistoricalAttempt(db, record))!;
      assert.equal(await ownership.selectHistorical({ ...evidence, ...edit }, geminiLimits), false);
      assert.equal(await ownership.selectHistorical(evidence, geminiLimits), false, "denied lane cannot resume");
    } finally { sqlite.close(); }
  }
});
