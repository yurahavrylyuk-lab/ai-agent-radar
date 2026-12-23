import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { RSS_FEEDS } from "../src/config/rssSources.js";
import { runScheduledMonitoring, type RadarWorkerEnv, type ScheduledCycleSummary } from "../src/worker.js";
import { createProductionEmailDeliveryDatabase, SqliteD1 } from "./fixtures/emailDeliveryD1.js";

function environment(DB: SqliteD1): RadarWorkerEnv {
  return {
    DB: DB as unknown as D1Database,
    BRAVE_SEARCH_API_KEY: "synthetic", GEMINI_API_KEY: "synthetic", RESEND_API_KEY: "synthetic",
    NOTIFICATION_EMAIL: "digest@example.test",
    BRAVE_DAILY_SEARCH_LIMIT: "10", BRAVE_WEEKLY_SEARCH_LIMIT: "100", BRAVE_MONTHLY_SEARCH_LIMIT: "350",
    GEMINI_DAILY_REQUEST_LIMIT: "5", GEMINI_WEEKLY_REQUEST_LIMIT: "20", GEMINI_MONTHLY_REQUEST_LIMIT: "50",
    GEMINI_DAILY_TOKEN_LIMIT: "10000", GEMINI_WEEKLY_TOKEN_LIMIT: "50000", GEMINI_MONTHLY_TOKEN_LIMIT: "100000",
    X_DISCOVERY_ENABLED: "false", THREADS_DISCOVERY_ENABLED: "false",
  };
}

function pinFixtureClock(t: TestContext, timestamp: string): void {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(timestamp) });
  const prepare = SqliteD1.prototype.prepare;
  t.mock.method(SqliteD1.prototype, "prepare", function (this: SqliteD1, sql: string) {
    return prepare.call(this, sql.replaceAll("'now'", `'${new Date().toISOString()}'`));
  });
}

function fixtureProviders(t: TestContext, loseResponse = false) {
  const counts = { brave: 0, rss: 0, gemini: 0, resend: 0 };
  const accepted = new Map<string, string>();
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === "api.search.brave.com") {
      counts.brave++;
      return Response.json({ web: { results: [{ title: "Synthetic AI development tool", url: "https://example.test/ai-tool", description: "Synthetic discovery." }] } });
    }
    if (url.hostname === "generativelanguage.googleapis.com") {
      counts.gemini++;
      return Response.json({ output_text: JSON.stringify({ schemaVersion: 1, stories: [{
        candidateId: "c001", relevanceScore: 8, category: "developer_tool", name: "Synthetic tool",
        summary: "Fixture summary.", whyItMatters: "Exercises delivery.", educationalValue: "Exercises ranking.",
        technologies: ["AI"], projectOpportunities: ["Implement a fixture."],
      }] }), usage: { total_input_tokens: 9, total_output_tokens: 4, total_tokens: 13 } });
    }
    if (url.hostname === "api.resend.com") {
      counts.resend++;
      const key = new Headers(init?.headers).get("idempotency-key")!;
      const body = String(init?.body);
      assert.match(key, /^daily-digest\//);
      if (accepted.has(key)) assert.equal(accepted.get(key), body);
      else accepted.set(key, body);
      if (loseResponse) { loseResponse = false; throw new Error("Synthetic acceptance response lost"); }
      return Response.json({ id: "synthetic-acceptance" });
    }
    const feed = RSS_FEEDS.find(feed => feed.endpoint === url.href);
    assert.ok(feed, "Unexpected provider endpoint");
    counts.rss++;
    return new Response(`<rss version="2.0"><channel><item><title>Synthetic RSS</title><link>https://${feed.articleHostnames[0]}/synthetic</link></item></channel></rss>`);
  });
  return { counts, accepted };
}

test("competing same-day scheduled invocations share one durable claim; restart recovers frozen bytes", async t => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  const providers = fixtureProviders(t, true);
  pinFixtureClock(t, "2026-11-25T23:59:00.000Z");
  const scheduledAt = new Date("2026-11-25T08:00:00.000Z");
  const summaries: ScheduledCycleSummary[] = [];
  const deps = { scheduledAt, logInfo: (summary: ScheduledCycleSummary) => summaries.push(summary) };
  try {
    await Promise.all([runScheduledMonitoring(environment(d1), deps), runScheduledMonitoring(environment(d1), deps)]);
    assert.deepEqual(providers.counts, { brave: 10, rss: 4, gemini: 1, resend: 1 });
    assert.equal(sqlite.prepare("SELECT count(*) AS count FROM controlled_execution_locks").get()!.count, 2);
    assert.equal(sqlite.prepare("SELECT count(*) AS count FROM monitoring_cycles").get()!.count, 1);
    assert.deepEqual(sqlite.prepare("SELECT state, mode FROM email_deliveries").all(), [{ state: "ambiguous", mode: "normal" }]);
    // A fresh store represents a restarted Worker; persisted authority remains in D1.
    const restarted = new SqliteD1(sqlite);
    t.mock.timers.setTime(new Date("2026-11-26T00:01:00.000Z").getTime());
    assert.equal((await runScheduledMonitoring(environment(restarted), deps)).delivery?.emailOutcome, "accepted");
    assert.equal((await runScheduledMonitoring(environment(restarted), deps)).delivery?.emailAttempts, 0);
    assert.deepEqual(providers.counts, { brave: 10, rss: 4, gemini: 1, resend: 2 });
    assert.equal(providers.accepted.size, 1);
    assert.deepEqual(sqlite.prepare("SELECT request_count, total_tokens FROM gemini_usage WHERE accounting_status='exact'").all(),
      [{ request_count: 1, total_tokens: 13 }]);
    const admitted = summaries.find(summary => summary.dailyAdmission === "admitted");
    assert.deepEqual(admitted?.batch?.geminiResponseDiagnostics, [{
      ordinal: 1, httpStatus: 200, providerErrorCategory: null, apiVersion: "v1beta", model: "gemini-3.8-flash",
      responseParsing: "parsed", usageAvailable: true,
    }]);
    const stored = sqlite.prepare("SELECT snapshot_json FROM monitoring_cycles").get() as { snapshot_json: string };
    assert.deepEqual(JSON.parse(stored.snapshot_json).latency.attemptTimings, admitted?.batch?.latency?.attemptTimings);
    assert.doesNotMatch(stored.snapshot_json, /geminiResponseDiagnostics|responseDiagnostics|responseParsing/);
    assert.deepEqual(summaries.map(summary => summary.dailyAdmission).sort(),
      ["admitted", "duplicate_recovery", "duplicate_recovery", "held_before_freeze"]);
  } finally { sqlite.close(); }
});

test("lost admission acknowledgement fails closed and UTC-day keys remain distinct", async t => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  pinFixtureClock(t, "2026-11-25T23:59:59.999Z");
  const providers = fixtureProviders(t);
  const summaries: ScheduledCycleSummary[] = [];
  const run = (store: SqliteD1, date: string) => runScheduledMonitoring(environment(store), {
    scheduledAt: new Date(date), logInfo: summary => summaries.push(summary),
  });
  try {
    for (const date of ["2026-11-25T23:59:59.999Z", "2026-11-26T00:00:00.000Z"]) {
      t.mock.timers.setTime(new Date(date).getTime());
      d1.inject({ pattern: /INSERT INTO controlled_execution_locks/, phase: "after" });
      await assert.rejects(run(d1, date));
      const restarted = new SqliteD1(sqlite);
      await run(restarted, date);
      assert.equal(restarted.calls.run, 0);
      assert.equal(restarted.calls.first + restarted.calls.all + restarted.calls.batch, 3);
    }
    assert.deepEqual(sqlite.prepare("SELECT name FROM controlled_execution_locks ORDER BY name").all(),
      [{ name: "github-batch:admit:2026-11-25" }, { name: "github-batch:admit:2026-11-26" },
        { name: sqlite.prepare("SELECT name FROM controlled_execution_locks WHERE name LIKE 'radar:v2:2026-11-25:%:pending'").get()!.name },
        { name: sqlite.prepare("SELECT name FROM controlled_execution_locks WHERE name LIKE 'radar:v2:2026-11-26:%:pending'").get()!.name }]);
    assert.deepEqual(summaries.map(summary => summary.dailyAdmission), ["held_before_freeze", "held_before_freeze"]);
    assert.deepEqual(providers.counts, { brave: 0, rss: 0, gemini: 0, resend: 0 });
    assert.equal(sqlite.prepare("SELECT count(*) AS count FROM email_deliveries").get()!.count, 0);
  } finally { sqlite.close(); }
});

test("stale and future scheduled dates without frozen authority initiate no fresh work", async t => {
  const { d1, sqlite } = await createProductionEmailDeliveryDatabase();
  // Deliberately use a database clock different from the Worker clock.
  pinFixtureClock(t, "2026-11-25T12:00:00.000Z");
  const originalPrepare = d1.prepare.bind(d1);
  d1.prepare = (sql: string) => originalPrepare(sql.replaceAll("'now'", "'2026-11-26T12:00:00.000Z'"));
  const providers = fixtureProviders(t);
  const summaries: ScheduledCycleSummary[] = [];
  try {
    for (const scheduledAt of [new Date("2026-11-25T08:00:00.000Z"), new Date("2026-11-27T08:00:00.000Z")]) {
      await runScheduledMonitoring(environment(d1), { scheduledAt, logInfo: summary => summaries.push(summary) });
    }
    assert.deepEqual(providers.counts, { brave: 0, rss: 0, gemini: 0, resend: 0 });
    for (const table of ["controlled_execution_locks", "monitoring_cycles", "email_deliveries"]) {
      assert.equal(sqlite.prepare(`SELECT count(*) AS count FROM ${table}`).get()!.count, 0);
    }
    assert.deepEqual(summaries.map(summary => summary.dailyAdmission), ["held_before_freeze", "held_before_freeze"]);
  } finally { sqlite.close(); }
});
