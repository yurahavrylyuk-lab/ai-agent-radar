import { runScheduledMonitoring, type RadarWorkerEnv, type ScheduledCycleSummary } from "../../src/worker.js";
import { acquireOwnedScheduledDay, acquireScheduledDay } from "../../src/services/dailyAdmission.js";
import { handleBatchGateway } from "../../src/batchGatewayWorker.js";
import { D1EmailDeliveryLedger } from "../../src/services/d1EmailDeliveryLedger.js";
import { deliveryIdentity, freezeDelivery, serializeFrozenDeliveryContent } from "../../src/services/emailDeliveryLedger.js";
import { RSS_FEEDS } from "../../src/config/rssSources.js";

const limits = {
  BRAVE_DAILY_SEARCH_LIMIT: "10", BRAVE_WEEKLY_SEARCH_LIMIT: "100", BRAVE_MONTHLY_SEARCH_LIMIT: "350",
  GEMINI_DAILY_REQUEST_LIMIT: "5", GEMINI_WEEKLY_REQUEST_LIMIT: "20", GEMINI_MONTHLY_REQUEST_LIMIT: "50",
  GEMINI_DAILY_TOKEN_LIMIT: "10000", GEMINI_WEEKLY_TOKEN_LIMIT: "50000", GEMINI_MONTHLY_TOKEN_LIMIT: "100000",
  OPENAI_DAILY_REQUEST_LIMIT: "1", OPENAI_WEEKLY_REQUEST_LIMIT: "7", OPENAI_MONTHLY_REQUEST_LIMIT: "31",
  OPENAI_DAILY_TOKEN_LIMIT: "24576", OPENAI_WEEKLY_TOKEN_LIMIT: "172032", OPENAI_MONTHLY_TOKEN_LIMIT: "761856",
};

const recipient = "digest@example.test";
const dayOf = (value: Date) => value.toISOString().slice(0, 10);
const gatewayKey = "a".repeat(64);

function instrument(raw: D1Database) {
  const totals = { calls: 0, statements: 0, rowsRead: 0, rowsWritten: 0 };
  const handles = new WeakMap<object, D1PreparedStatement>();
  const record = (result: D1Result) => {
    totals.statements += 1;
    totals.rowsRead += result.meta.rows_read;
    totals.rowsWritten += result.meta.rows_written;
    return result;
  };
  const statement = (item: D1PreparedStatement) => {
    const read = async () => { totals.calls++; return record(await item.all()); };
    const f = {
      bind: (...args: unknown[]) => statement(item.bind(...args)),
      all: read,
      first: async (column?: string) => {
        const row = (await read()).results[0] as Record<string, unknown> | undefined;
        return column ? row?.[column] ?? null : row ?? null;
      },
      run: async () => { totals.calls++; return record(await item.run()); },
    };
    handles.set(f, item);
    return f;
  };
  return {
    totals,
    db: {
      prepare: (sql: string) => statement(raw.prepare(sql)),
      batch: async (statements: object[]) => {
        totals.calls++;
        return (await raw.batch(statements.map(item => handles.get(item)!))).map(record);
      },
      withSession: () => {
        const session = raw.withSession("first-primary");
        return { prepare: (sql: string) => statement(session.prepare(sql)) };
      },
    } as unknown as D1Database,
  };
}

async function seedHistory(db: D1Database, day: string) {
  const cycleId = "28dbbcf0-ff70-4d00-9d30-1ebb34d4915a";
  const start = day + "T08:00:00.000Z", request = day + "T08:01:37.000Z", end = day + "T08:01:38.863Z";
  const complete = day + "T08:01:39.000Z", model = "gemini-3.8-flash";
  await db.batch([
    db.prepare(`INSERT INTO monitoring_cycles(cycle_id,scheduled_at,started_at,updated_at,completed_at,phase,snapshot_json)
      VALUES(?1,?2,?2,?3,?3,'completed','{}')`).bind(cycleId, start, complete),
    db.prepare(`INSERT INTO gemini_usage(id,timestamp,provider,operation,request_count,input_tokens,output_tokens,total_tokens,model,accounting_status,accounting_through)
      VALUES(87,?1,'gemini','analysis',1,0,0,0,?2,'reserved',?1)`).bind(request, model),
    db.prepare(`INSERT INTO monitoring_gemini_attempts(cycle_id,ordinal,usage_id,model,started_at,updated_at,
      dispatch_status,accounting_status,accounting_error,settlement_status,retry_decision,retry_reason)
      VALUES(?1,1,87,?2,?3,?3,'not_dispatched','reserved',0,'pending','not_evaluated','none')`).bind(cycleId, model, request),
    db.prepare("UPDATE monitoring_gemini_attempts SET dispatch_status='intent' WHERE usage_id=87"),
    db.prepare("UPDATE monitoring_gemini_attempts SET dispatch_status='observed' WHERE usage_id=87"),
    db.prepare("UPDATE gemini_usage SET accounting_status='transport_ambiguous',ambiguity_reason='response_usage_unavailable',accounting_through=?1 WHERE id=87").bind(end),
    db.prepare(`UPDATE monitoring_gemini_attempts SET accounting_status='transport_ambiguous',settlement_status='unresolved',
      ended_at=?1,updated_at=?1,failure_class='unclassified_http_error',http_status=400 WHERE usage_id=87`).bind(end),
  ]);
}

async function seedLargeFrozen(db: D1Database, now: Date) {
  const identity = deliveryIdentity(now);
  const content = { from: "AI Agent Radar <onboarding@resend.dev>", subject: "Synthetic digest", text: '"'.repeat(45_000), html: "x" };
  content.html += "x".repeat(278_528 - new TextEncoder().encode(serializeFrozenDeliveryContent(identity, content)).byteLength);
  const frozen = await freezeDelivery({ mode: "status_only", reason: "no_eligible_stories", cycleDate: identity.scheduledAt, items: [] },
    identity, content, recipient);
  if (!await acquireScheduledDay(db, identity.logicalDate) || (await new D1EmailDeliveryLedger(db).reserve(frozen)).kind !== "committed") {
    throw new Error("Could not seed the synthetic frozen payload.");
  }
}

function syntheticFetch(mode: string, counts: { brave: number; rss: number; gemini: number; luna: number; email: number }) {
  const output = JSON.stringify({ schemaVersion: 1, stories: [{
    candidateId: "c001", relevanceScore: 8, category: "developer_tool", name: "Synthetic AI development tool",
    summary: "Fixture summary.", whyItMatters: "Exercises delivery.", educationalValue: "Exercises ranking.",
    technologies: ["AI"], projectOpportunities: ["Implement a fixture."],
  }] });
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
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
      return mode === "503" ? Response.json({ error: { status: "UNAVAILABLE" } }, { status: 503 }) :
        Response.json({ output_text: output, usage: { total_input_tokens: 9, total_output_tokens: 4, total_tokens: 13 } });
    }
    if (url.hostname === "api.openai.com") {
      counts.luna++;
      return Response.json({ status: "completed", usage: { input_tokens: 9, output_tokens: 4, total_tokens: 13 },
        output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: output }] }] });
    }
    if (url.hostname === "api.resend.com") {
      counts.email++;
      if (mode === "recovery" && String(init?.body).length < 270_000) throw new Error("Large frozen payload was not replayed.");
      return Response.json({ id: "synthetic-acceptance" });
    }
    throw new Error("Fixture forbids external traffic.");
  };
}

export default {
  async fetch(request: Request, { DB }: { DB: D1Database }): Promise<Response> {
    const mode = new URL(request.url).pathname.slice(1);
    const now = new Date();
    const day = dayOf(now);
    if (mode === "race") {
      const gateway = () => handleBatchGateway(new Request("https://gateway.example.test/v1/batch", {
        method: "POST", headers: { authorization: `Bearer ${gatewayKey}` },
        body: JSON.stringify({ op: "daily.admit", args: [day] }),
      }), { DB, BATCH_GATEWAY_KEY: gatewayKey }).then(result => result.json<{ value: boolean }>());
      const native = () => acquireOwnedScheduledDay(DB, day, crypto.randomUUID(), now.toISOString());
      const results = await Promise.all([native(), native(), gateway(), gateway()]);
      return Response.json(results.map(result => "kind" in result ? result.kind === "owned" : result.value));
    }
    if (mode.startsWith("historical") || mode === "denied") await seedHistory(DB, dayOf(new Date(now.getTime() - 172_800_000)));
    if (mode === "historical-max") await DB.prepare(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<2047)
      INSERT INTO gemini_usage(id,timestamp,provider,operation,request_count,input_tokens,output_tokens,total_tokens,model,accounting_status,accounting_through,settled_at)
      SELECT 1000+i,'2020-01-02T00:00:00.000Z','gemini','analysis',1,1,1,2,'gemini-3.8-flash','exact',
        '2020-01-02T00:00:01.000Z','2020-01-02T00:00:01.000Z' FROM n`).run();
    if (mode === "recovery") await seedLargeFrozen(DB, now);
    const { db, totals } = instrument(DB);
    const counts = { brave: 0, rss: 0, gemini: 0, luna: 0, email: 0 };
    const upstream = globalThis.fetch;
    try {
      globalThis.fetch = syntheticFetch(mode, counts);
      const env: RadarWorkerEnv = { DB: db, ...limits, BRAVE_SEARCH_API_KEY: "synthetic", GEMINI_API_KEY: "synthetic",
        OPENAI_API_KEY: "synthetic", RESEND_API_KEY: "synthetic", NOTIFICATION_EMAIL: recipient,
        OPENAI_HISTORICAL_GEMINI_CONTINUITY_ENABLED: mode.startsWith("historical") ? "true" : undefined };
      const start = performance.now();
      let summary: ScheduledCycleSummary | undefined;
      const result = await runScheduledMonitoring(env, { scheduledAt: now, logInfo: value => { summary = value; } });
      return Response.json({ counts, ...totals, elapsedMs: performance.now() - start, delivery: result.delivery?.emailOutcome,
        ownership: summary?.analyzerOwnership });
    } finally { globalThis.fetch = upstream; }
  },
};
