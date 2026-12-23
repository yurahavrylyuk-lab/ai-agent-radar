import { isApprovedGeminiModel, type ApprovedGeminiModel } from "../config/geminiModels.js";
import type { GeminiUsageLimits } from "./geminiUsageGuard.js";
import type { GeminiUsageAdmission, GeminiUsageRecord, GeminiUsageReservation } from "./geminiUsageTracker.js";

const canonicalUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function isCanonicalInstant(value: unknown): value is string {
  return typeof value === "string" && iso.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value;
}

export const databaseNow = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
export const dayStart = "strftime('%Y-%m-%dT00:00:00.000Z','now')";
export const tomorrow = "strftime('%Y-%m-%dT00:00:00.000Z','now','+1 day')";
export const weekStart = "strftime('%Y-%m-%dT00:00:00.000Z','now','-'||((CAST(strftime('%w','now') AS INTEGER)+6)%7)||' days')";
export const monthStart = "strftime('%Y-%m-01T00:00:00.000Z','now')";
const nextWeek = "strftime('%Y-%m-%dT00:00:00.000Z','now','+'||(7-((CAST(strftime('%w','now') AS INTEGER)+6)%7))||' days')";
const nextMonth = "strftime('%Y-%m-01T00:00:00.000Z','now','+1 month')";

export class AuthorityBindings {
  readonly values: unknown[] = [];
  bind(value: unknown): string {
    return "?" + this.values.push(value);
  }
  async write<Row>(db: D1Database, sql: string): Promise<Row[]> {
    const result = await db.prepare(sql).bind(...this.values).all<Row>();
    if (!result.success || !Array.isArray(result.results) || result.meta?.changes !== result.results.length) {
      throw new Error("Analyzer authority acknowledgement was invalid.");
    }
    return result.results;
  }
}

export interface OwnedScheduledCycle {
  readonly day: string;
  readonly cycleId: string;
  readonly scheduledAt: string;
  readonly admittedAt: string;
}
const acknowledgedOwners = new WeakMap<OwnedScheduledCycle, D1Database>();
type OwnerMode = "pending" | "gemini" | "luna503" | `historical:${number}`;
const dailyKey = (day: string) => `github-batch:admit:${day}`;
const ownerKey = (day: string, cycleId: string, mode: OwnerMode) => `radar:v2:${day}:${cycleId}:${mode}`;

export type ScheduledAdmission =
  | { kind: "owned"; owner: OwnedScheduledCycle }
  | { kind: "duplicate" | "held" };

function ownerRange(day: string): string {
  return `name>='radar:v2:'||${day}||':' AND name<'radar:v2:'||${day}||';'`;
}

function validExistingOwner(name: string | null, day: string): boolean {
  if (name === null) return true;
  const [namespace, version, date, cycle, mode, historicalId, extra] = name.split(":");
  if (namespace !== "radar" || version !== "v2" || date !== day || !cycle || !canonicalUuid.test(cycle) || extra !== undefined) return false;
  if (mode === "historical" && historicalId !== undefined) {
    const id = Number(historicalId);
    return Number.isSafeInteger(id) && id > 0 && String(id) === historicalId;
  }
  return historicalId === undefined && (mode === "pending" || mode === "gemini" || mode === "luna503");
}

export async function acquireOwnedScheduledDay(db: D1Database, day: string, cycleId: string, scheduledAt: string): Promise<ScheduledAdmission> {
  if (!canonicalUuid.test(cycleId) || !isCanonicalInstant(scheduledAt) || scheduledAt.slice(0, 10) !== day) return { kind: "held" };
  const b = new AuthorityBindings();
  const d = b.bind(day), c = b.bind(cycleId), s = b.bind(scheduledAt);
  const marker = dailyKey(day), pending = ownerKey(day, cycleId, "pending");
  const rows = await b.write<{ name: string; created_at: string }>(db, `
    WITH gate AS MATERIALIZED (
      SELECT ${databaseNow} AS t
      WHERE ${d}=date('now') AND date(${s})=${d} AND substr(${s},1,10)=${d} AND ${s}<=${databaseNow}
      AND NOT EXISTS (SELECT 1 FROM controlled_execution_locks WHERE name='github-batch:admit:'||${d} OR (${ownerRange(d)}))
      AND NOT EXISTS (SELECT 1 FROM monitoring_cycles WHERE cycle_id=${c})
    ), keys(k) AS (VALUES ('github-batch:admit:'||${d}), ('radar:v2:'||${d}||':'||${c}||':pending'))
    INSERT INTO controlled_execution_locks(name,created_at)
    SELECT k,t FROM gate CROSS JOIN keys RETURNING name,created_at`);
  if (rows.length === 0) {
    // This read can authorize only an existing frozen delivery recovery, even after the UTC day rolls over.
    const duplicate = await db.prepare(`SELECT m.created_at,
      (SELECT name FROM controlled_execution_locks WHERE ${ownerRange("?2")}) AS owner_name
      FROM controlled_execution_locks m
      WHERE m.name=?1 AND date(?3)=?2 AND ?3<=${databaseNow}
        AND (SELECT count(*) FROM controlled_execution_locks WHERE ${ownerRange("?2")})<=1
        AND NOT EXISTS (SELECT 1 FROM controlled_execution_locks
          WHERE ${ownerRange("?2")} AND created_at<>m.created_at)`)
      .bind(marker, day, scheduledAt).first<{ created_at: string; owner_name: string | null }>();
    return { kind: duplicate && isCanonicalInstant(duplicate.created_at) && duplicate.created_at.slice(0, 10) === day &&
      validExistingOwner(duplicate.owner_name, day) ? "duplicate" : "held" };
  }
  const admittedAt = rows[0]?.created_at;
  if (rows.length !== 2 || !isCanonicalInstant(admittedAt) || admittedAt.slice(0, 10) !== day || admittedAt < scheduledAt ||
    !rows.every(row => row.created_at === admittedAt) || !rows.some(row => row.name === marker) || !rows.some(row => row.name === pending)) {
    throw new Error("Daily monitoring ownership acknowledgement was invalid.");
  }
  const owner = Object.freeze({ day, cycleId, scheduledAt, admittedAt });
  acknowledgedOwners.set(owner, db);
  return { kind: "owned", owner };
}

export function requireOwnedDatabase(owner: OwnedScheduledCycle, db: D1Database): void {
  if (acknowledgedOwners.get(owner) !== db) throw new Error("Scheduled analyzer ownership was not acknowledged.");
}

export function bindOwner(b: AuthorityBindings, owner: OwnedScheduledCycle, mode: OwnerMode) {
  return {
    d: b.bind(owner.day), c: b.bind(owner.cycleId), s: b.bind(owner.scheduledAt), t: b.bind(owner.admittedAt),
    k: b.bind(ownerKey(owner.day, owner.cycleId, mode)),
  };
}

type OwnerParameters = ReturnType<typeof bindOwner>;

export function liveOwner({ d, c, s, t, k }: OwnerParameters): string {
  return `${d}=date('now') AND date(${s})=${d} AND date(${t})=${d}
    AND EXISTS (SELECT 1 FROM controlled_execution_locks WHERE name='github-batch:admit:'||${d} AND created_at=${t})
    AND EXISTS (SELECT 1 FROM controlled_execution_locks WHERE name=${k} AND created_at=${t})
    AND NOT EXISTS (SELECT 1 FROM controlled_execution_locks WHERE ${ownerRange(d)} AND name<>${k})
    AND EXISTS (SELECT 1 FROM monitoring_cycles WHERE cycle_id=${c} AND scheduled_at=${s}
      AND date(started_at)=${d} AND phase='sources_complete' AND completed_at IS NULL)`;
}

export const lunaDayConflict = (cycle: string) =>
  `(cycle_id=${cycle} OR (scheduled_at>=${dayStart} AND scheduled_at<${tomorrow})
    OR (reserved_at>=${dayStart} AND reserved_at<${tomorrow}))`;
export const noLuna = (cycle: string) => `NOT EXISTS (SELECT 1 FROM openai_fallback_usage WHERE ${lunaDayConflict(cycle)})`;
const emptyGemini = (cycle: string) => `NOT EXISTS (SELECT 1 FROM monitoring_gemini_attempts WHERE cycle_id=${cycle})
  AND NOT EXISTS (SELECT 1 FROM gemini_usage WHERE timestamp>=${dayStart})`;

export function geminiPrefix({ c, d }: OwnerParameters, count: string): string {
  return `(SELECT count(*) FROM monitoring_gemini_attempts a JOIN gemini_usage g ON g.id=a.usage_id
    WHERE a.cycle_id=${c} AND a.ordinal BETWEEN 1 AND ${count}
    AND a.dispatch_status='observed' AND a.http_status=503 AND a.failure_class='unavailable_503' AND a.accounting_error=0
    AND a.accounting_status='confirmed_zero' AND a.settlement_status='settled'
    AND g.provider='gemini' AND g.operation='analysis' AND g.request_count=1
    AND g.model=a.model AND g.timestamp=a.started_at AND date(g.timestamp)=${d} AND g.accounting_status='confirmed_zero'
    AND ((a.ordinal<3 AND a.retry_decision='retry' AND a.retry_reason='retryable_503')
      OR (a.ordinal=3 AND a.retry_decision='stop' AND a.retry_reason='max_attempts')))=${count}`;
}

export function exhaustedGemini(p: OwnerParameters): string {
  return `(SELECT count(*) FROM monitoring_gemini_attempts a JOIN gemini_usage g ON g.id=a.usage_id
    WHERE a.cycle_id=${p.c} AND a.ordinal BETWEEN 1 AND 3 AND a.failure_class='unavailable_503' AND a.http_status=503
    AND a.accounting_status='confirmed_zero' AND a.accounting_error=0 AND a.settlement_status='settled'
    AND a.dispatch_status='observed' AND g.id=a.usage_id AND g.model=a.model AND g.timestamp=a.started_at
    AND g.accounting_status='confirmed_zero' AND g.request_count=1)=3
    AND EXISTS (SELECT 1 FROM monitoring_gemini_attempts WHERE cycle_id=${p.c} AND ordinal=3 AND retry_decision='stop' AND retry_reason='max_attempts')
    AND EXISTS (SELECT 1 FROM gemini_usage_state WHERE id=1 AND usage_unknown=0)
    AND NOT EXISTS (SELECT 1 FROM gemini_usage WHERE accounting_status IN ('reserved','transport_ambiguous'))
    AND ${geminiPrefix(p, "3")}`;
}

const limitsOf = (limits: GeminiUsageLimits) => [limits.dailyRequests, limits.weeklyRequests, limits.monthlyRequests,
  limits.dailyTokens, limits.weeklyTokens, limits.monthlyTokens];

export function geminiQuotaAllowed(b: AuthorityBindings, limits: GeminiUsageLimits, h = "0", u = "0", remaining = 1): string {
  const values = limitsOf(limits);
  if (!values.every(value => Number.isSafeInteger(value) && value > 0) || !Number.isSafeInteger(remaining) || remaining <= 0) {
    throw new Error("Gemini quota parameters are invalid.");
  }
  const quota = [
    [dayStart, tomorrow], [weekStart, nextWeek], [monthStart, nextMonth],
  ].flatMap(([start, end], index) => ["request_count", "total_tokens"].map((column, field) =>
    `(SELECT coalesce(sum(${column}),0) FROM gemini_usage WHERE id<>${u}
      AND timestamp<${end} AND coalesce(accounting_through,timestamp)>=${start})<${b.bind(values[index + field * 3])}`));
  return `${b.bind(remaining)}>0 AND EXISTS (SELECT 1 FROM gemini_usage_state WHERE id=1 AND usage_unknown=0)
    AND NOT EXISTS (SELECT 1 FROM gemini_usage g WHERE (g.accounting_status='reserved' AND g.id<>${u})
      OR (g.accounting_status='transport_ambiguous' AND (g.ambiguity_reason IS NULL OR g.ambiguity_reason<>'timeout') AND g.id<>${h}))
    AND NOT EXISTS (SELECT 1 FROM gemini_usage WHERE accounting_status='transport_ambiguous'
      AND ambiguity_reason='timeout' AND accounting_through>=${dayStart})
    AND NOT EXISTS (SELECT 1 FROM gemini_usage WHERE strftime('%s',timestamp) IS NULL
      OR accounting_through IS NULL OR strftime('%s',accounting_through) IS NULL OR accounting_through<timestamp
      OR (settled_at IS NOT NULL AND (strftime('%s',settled_at) IS NULL OR settled_at<timestamp))
      OR (retired_at IS NOT NULL AND (strftime('%s',retired_at) IS NULL OR retired_at<timestamp)))
    AND NOT EXISTS (SELECT 1 FROM gemini_usage WHERE timestamp>${databaseNow})
    AND NOT EXISTS (SELECT 1 FROM gemini_usage WHERE accounting_status='retired_outside_accounting_windows'
      AND (accounting_through>=${dayStart} OR accounting_through>=${weekStart} OR accounting_through>=${monthStart}))
    AND ${quota.join(" AND ")}`;
}

export interface HistoricalGeminiEvidence {
  id: number;
  model: ApprovedGeminiModel;
  timestamp: string;
  accountingThrough: string;
  cycleId: string;
  ordinal: 1 | 2 | 3;
}

export async function identifyHistoricalAttempt(db: D1Database, record: GeminiUsageRecord): Promise<HistoricalGeminiEvidence | null> {
  if (!Number.isSafeInteger(record.id) || record.id! <= 0 || !isApprovedGeminiModel(record.model) ||
    !isCanonicalInstant(record.timestamp) || !isCanonicalInstant(record.accountingThrough)) return null;
  const attempt = await db.prepare("SELECT cycle_id,ordinal FROM monitoring_gemini_attempts WHERE usage_id=?1")
    .bind(record.id).first<{ cycle_id: string; ordinal: 1 | 2 | 3 }>();
  if (!attempt || !canonicalUuid.test(attempt.cycle_id) || ![1, 2, 3].includes(attempt.ordinal)) return null;
  return { id: record.id!, model: record.model, timestamp: record.timestamp,
    accountingThrough: record.accountingThrough, cycleId: attempt.cycle_id, ordinal: attempt.ordinal };
}

export function historicalGemini(b: AuthorityBindings, p: OwnerParameters, evidence: HistoricalGeminiEvidence, limits: GeminiUsageLimits): string {
  const h = b.bind(evidence.id), model = b.bind(evidence.model), started = b.bind(evidence.timestamp), through = b.bind(evidence.accountingThrough);
  const prior = b.bind(evidence.cycleId), ordinal = b.bind(evidence.ordinal);
  return `${emptyGemini(p.c)} AND ${geminiQuotaAllowed(b, limits, h)}
    AND EXISTS (SELECT 1 FROM gemini_usage g JOIN monitoring_gemini_attempts a ON a.usage_id=g.id
      JOIN monitoring_cycles p ON p.cycle_id=a.cycle_id
      WHERE g.id=${h} AND g.id>0 AND g.provider='gemini' AND g.operation='analysis'
      AND g.request_count=1 AND g.model=${model} AND g.timestamp=${started} AND g.accounting_through=${through}
      AND g.timestamp<=g.accounting_through AND g.accounting_through<${dayStart}
      AND g.accounting_status='transport_ambiguous' AND g.ambiguity_reason='response_usage_unavailable'
      AND g.input_tokens=0 AND g.output_tokens=0 AND g.total_tokens=0 AND g.settled_at IS NULL AND g.retired_at IS NULL
      AND a.cycle_id=${prior} AND a.cycle_id<>${p.c} AND a.ordinal=${ordinal}
      AND a.model=g.model AND a.started_at=g.timestamp AND a.dispatch_status='observed' AND a.http_status=400
      AND a.failure_class='unclassified_http_error' AND a.accounting_error=0
      AND a.accounting_status='transport_ambiguous' AND a.settlement_status='unresolved'
      AND a.ended_at=g.accounting_through AND a.ended_at<${dayStart} AND p.phase='completed' AND p.scheduled_at<${dayStart}
      AND p.completed_at>=a.ended_at AND p.completed_at<${dayStart})`;
}

export class AnalyzerOwnership {
  private mode: OwnerMode | "closed" = "pending";
  private transitioning = false;
  private readonly geminiReservationsRequested = new Set<number>();
  private readonly geminiAcks = new WeakMap<GeminiUsageReservation, { ordinal: number; stage: "reserved" | "bound" | "intent" }>();

  constructor(private readonly db: D1Database, readonly owner: OwnedScheduledCycle, private readonly historicalEnabled = false) {
    requireOwnedDatabase(owner, db);
  }

  requireMode(mode: OwnerMode): void {
    if (this.mode !== mode || this.transitioning) throw new Error("Analyzer lane was not acknowledged.");
  }

  private async transition(from: OwnerMode, to: OwnerMode, proof: (b: AuthorityBindings, p: OwnerParameters) => string): Promise<boolean> {
    if (this.mode !== from || this.transitioning) return false;
    this.transitioning = true;
    try {
      const b = new AuthorityBindings();
      const p = bindOwner(b, this.owner, from);
      const target = ownerKey(this.owner.day, this.owner.cycleId, to);
      const rows = await b.write<{ name: string; created_at: string }>(this.db, `UPDATE controlled_execution_locks SET name=${b.bind(target)}
        WHERE name=${p.k} AND created_at=${p.t} AND ${liveOwner(p)} AND ${noLuna(p.c)} AND (${proof(b, p)})
        RETURNING name,created_at`);
      if (rows.length === 0) {
        this.mode = "closed";
        return false;
      }
      if (rows.length !== 1 || rows[0]?.name !== target || rows[0].created_at !== this.owner.admittedAt) {
        throw new Error("Analyzer lane acknowledgement was invalid.");
      }
      this.mode = to;
      return true;
    } catch (error) {
      this.mode = "closed";
      throw error;
    } finally { this.transitioning = false; }
  }

  selectGemini(limits: GeminiUsageLimits): Promise<boolean> {
    return this.transition("pending", "gemini", (b, p) => `${emptyGemini(p.c)} AND ${geminiQuotaAllowed(b, limits)}`);
  }

  selectHistorical(evidence: HistoricalGeminiEvidence, limits: GeminiUsageLimits): Promise<boolean> {
    if (!this.historicalEnabled) return Promise.resolve(false);
    return this.transition("pending", `historical:${evidence.id}`, (b, p) => historicalGemini(b, p, evidence, limits));
  }

  selectLuna503(): Promise<boolean> {
    return this.transition("gemini", "luna503", (_b, p) => exhaustedGemini(p));
  }

  private geminiAttempt(b: AuthorityBindings, ordinal: number) {
    if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > 3) throw new Error("Gemini ordinal is invalid.");
    const p = bindOwner(b, this.owner, "gemini");
    const j = b.bind(ordinal), n = b.bind(ordinal - 1);
    const common = `${liveOwner(p)} AND ${noLuna(p.c)} AND ${geminiPrefix(p, n)} AND ${j} BETWEEN 1 AND 3 AND ${n}=${j}-1`;
    const cycleCount = `(SELECT count(*) FROM monitoring_gemini_attempts WHERE cycle_id=${p.c})`;
    const dayCount = `(SELECT count(*) FROM gemini_usage WHERE timestamp>=${dayStart})`;
    return { ...p, j, n, common, cycleCount, dayCount };
  }

  async reserveGemini(ordinal: number, record: GeminiUsageRecord & { model: ApprovedGeminiModel }, admission: GeminiUsageAdmission): Promise<GeminiUsageReservation> {
    this.requireMode("gemini");
    if (!isApprovedGeminiModel(record.model) || record.provider !== "gemini" || record.operation !== "analysis" ||
      record.requestCount !== 1 || record.inputTokens !== 0 || record.outputTokens !== 0 || record.totalTokens !== 0 ||
      !isCanonicalInstant(record.timestamp)) throw new Error("Gemini reservation identity is invalid.");
    const b = new AuthorityBindings();
    const p = this.geminiAttempt(b, ordinal);
    if (this.geminiReservationsRequested.has(ordinal)) throw new Error("Gemini reservation authority was consumed.");
    this.geminiReservationsRequested.add(ordinal);
    const rows = await b.write<{ id: number; timestamp: string }>(this.db, `INSERT INTO gemini_usage
      (timestamp,provider,operation,request_count,input_tokens,output_tokens,total_tokens,model,accounting_status,accounting_through)
      SELECT ${databaseNow},'gemini','analysis',1,0,0,0,${b.bind(record.model)},'reserved',${databaseNow}
      WHERE ${p.common} AND ${p.cycleCount}=${p.n} AND ${p.dayCount}=${p.n}
      AND ${geminiQuotaAllowed(b, admission.limits, "0", "0", admission.cycleRequestsRemaining)}
      RETURNING id,timestamp`);
    const row = rows[0];
    if (rows.length !== 1 || !row || !Number.isSafeInteger(row.id) || row.id <= 0 ||
      !isCanonicalInstant(row.timestamp) || row.timestamp.slice(0, 10) !== this.owner.day || row.timestamp < this.owner.admittedAt) {
      throw new Error("Gemini reservation was not acknowledged.");
    }
    const reservation = Object.freeze({ id: `d1:${row.id}`, record: Object.freeze({
      ...record, id: row.id, timestamp: row.timestamp, accountingThrough: row.timestamp, accountingStatus: "reserved" as const,
    }) });
    this.geminiAcks.set(reservation, { ordinal, stage: "reserved" });
    return reservation;
  }

  private consumeGemini(reservation: GeminiUsageReservation, ordinal: number, stage: "reserved" | "bound" | "intent"): void {
    const ack = this.geminiAcks.get(reservation);
    if (ack?.ordinal !== ordinal || ack.stage !== stage) throw new Error("Gemini attempt authority was not acknowledged.");
    this.geminiAcks.delete(reservation);
  }

  private reservation(b: AuthorityBindings, reservation: GeminiUsageReservation) {
    const { id, timestamp, model } = reservation.record;
    if (!Number.isSafeInteger(id) || id! <= 0 || reservation.id !== `d1:${id}` ||
      !isCanonicalInstant(timestamp) || timestamp.slice(0, 10) !== this.owner.day || !isApprovedGeminiModel(model)) {
      throw new Error("Gemini reservation identity is invalid.");
    }
    const u = b.bind(id), r = b.bind(timestamp), m = b.bind(model);
    return { u, r, m, match: `EXISTS (SELECT 1 FROM gemini_usage g WHERE g.id=${u} AND g.id>0
      AND g.timestamp=${r} AND date(g.timestamp)=date('now') AND g.model=${m}
      AND g.provider='gemini' AND g.operation='analysis' AND g.request_count=1 AND g.accounting_status='reserved'
      AND g.accounting_through=${r} AND g.input_tokens=0 AND g.output_tokens=0 AND g.total_tokens=0
      AND g.ambiguity_reason IS NULL AND g.settled_at IS NULL AND g.retired_at IS NULL)` };
  }

  private async verifyAttempt(b: AuthorityBindings, sql: string, ordinal: number, reservation: GeminiUsageReservation, stage: string) {
    const rows = await b.write<{ cycle_id: string; ordinal: number; usage_id: number; model: string; started_at: string; dispatch_status: string }>(
      this.db, sql + " RETURNING cycle_id,ordinal,usage_id,model,started_at,dispatch_status");
    const row = rows[0];
    if (rows.length !== 1 || row?.cycle_id !== this.owner.cycleId || row.ordinal !== ordinal || row.usage_id !== reservation.record.id ||
      row.model !== reservation.record.model || row.started_at !== reservation.record.timestamp || row.dispatch_status !== stage) {
      throw new Error("Gemini dispatch evidence was not acknowledged.");
    }
  }

  async bindGemini(ordinal: number, reservation: GeminiUsageReservation): Promise<void> {
    this.requireMode("gemini");
    this.consumeGemini(reservation, ordinal, "reserved");
    const b = new AuthorityBindings();
    const p = this.geminiAttempt(b, ordinal);
    const { u, r, m, match } = this.reservation(b, reservation);
    await this.verifyAttempt(b, `INSERT INTO monitoring_gemini_attempts
      (cycle_id,ordinal,usage_id,model,started_at,updated_at,dispatch_status,failure_class,http_status,accounting_status,accounting_error,settlement_status,retry_decision,retry_reason)
      SELECT ${p.c},${p.j},${u},${m},${r},${r},'not_dispatched','none',NULL,'reserved',0,'pending','not_evaluated','none'
      WHERE ${p.common} AND ${p.cycleCount}=${p.n} AND ${p.dayCount}=${p.j} AND ${match}`, ordinal, reservation, "not_dispatched");
    this.geminiAcks.set(reservation, { ordinal, stage: "bound" });
  }

  async authorizeGemini(ordinal: number, reservation: GeminiUsageReservation, limits: GeminiUsageLimits): Promise<void> {
    this.requireMode("gemini");
    this.consumeGemini(reservation, ordinal, "bound");
    const b = new AuthorityBindings();
    const p = this.geminiAttempt(b, ordinal);
    const { u, r, m, match } = this.reservation(b, reservation);
    await this.verifyAttempt(b, `UPDATE monitoring_gemini_attempts SET dispatch_status='intent',updated_at=${databaseNow}
      WHERE cycle_id=${p.c} AND ordinal=${p.j} AND usage_id=${u} AND model=${m} AND started_at=${r}
      AND dispatch_status='not_dispatched' AND settlement_status='pending' AND accounting_status='reserved'
      AND accounting_error=0 AND ended_at IS NULL AND retry_decision='not_evaluated'
      AND ${p.common} AND ${p.cycleCount}=${p.j} AND ${p.dayCount}=${p.j} AND ${match}
      AND ${geminiQuotaAllowed(b, limits, "0", u)}`, ordinal, reservation, "intent");
    this.geminiAcks.set(reservation, { ordinal, stage: "intent" });
  }

  async observeGemini(ordinal: number, reservation: GeminiUsageReservation): Promise<void> {
    this.consumeGemini(reservation, ordinal, "intent");
    const b = new AuthorityBindings();
    const { u, r, m } = this.reservation(b, reservation);
    await this.verifyAttempt(b, `UPDATE monitoring_gemini_attempts SET dispatch_status='observed',updated_at=${databaseNow}
      WHERE cycle_id=${b.bind(this.owner.cycleId)} AND ordinal=${b.bind(ordinal)} AND usage_id=${u} AND model=${m}
      AND started_at=${r} AND dispatch_status='intent' AND settlement_status='pending' AND accounting_status='reserved'`,
      ordinal, reservation, "observed");
  }
}
