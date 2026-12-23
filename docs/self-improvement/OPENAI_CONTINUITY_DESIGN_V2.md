# AI_RADAR_OPENAI_CONTINUITY_DESIGN_V2

Version 2.0 · Human-approved for isolated Builder implementation. Supersedes the earlier continuity proposal. Production release and activation require separate human approval.

Target main `cfdd56c81664932c530624910a8878cdfc8a1e18`. The physical checkout is a divergent, dirty `b81364eab7d4ecfc7b18ae13a3f7f61fd4a8628f`. Review the pinned source, including PR #42, before deriving a patch. Local governance records describe older milestones. The review findings addressed here are those supplied in the V2 request. No production state or test result is asserted.

## Decision and scope

Give one native scheduled invocation exclusive authority over a UTC day and one analyzer route. When the only known Gemini admission failure is one verified prior-day ambiguous HTTP 400, optionally run the existing Luna batch instead. This does **nothing** to restore Gemini eligibility. Row 87 and all historical evidence remain untouched. Unknown tokens stay unknown. Neither HTTP status nor a zero placeholder proves zero usage.

Keep the standard Gemini path and its separate exhausted-503 exception. Use the existing D1 tables from 0002, 0008 and 0009 and the existing Gemini ledger. No migration, new service, new credentials, new scheduler, new model, replay endpoint or cleanup job. Restrict V2 to native scheduled D1 execution. The gateway/Node runner cannot opt into this exception.

The human owner approved this narrow eligibility amendment, local Builder implementation and potential OpenAI charges within the existing quota ceilings. Separate production release and activation gates still apply. Keep the existing six limits and key requirements. Only the exact string `OPENAI_HISTORICAL_GEMINI_CONTINUITY_ENABLED=true` enables the extra path. Missing, invalid or false disables it. The switch never relaxes the 503 proof or disables native ownership checks. No request parameter, environment override from a caller, or persisted snapshot grants authority.

## 1. Durable admission

Generate a fresh canonical lowercase UUID C **before** admission. S is the immutable scheduled event ISO UTC timestamp with milliseconds, D its UTC date and logical delivery date. Reject any disagreement, invalid round trip, stale or future event. Bind values, never SQL text supplied by a caller. SQL below is a design template. Named parameters stand for bound positional D1 values. Uppercase predicate names below denote inline SQL expansions, never booleans from a prior read. N means strftime('%Y-%m-%dT%H:%M:%fZ','now') in that statement.

Use one ordinary ABORT-on-conflict statement. The existing marker is the unique serialization point even when two UUIDs differ. Materialize eligibility once before producing both rows. Do not use IGNORE, REPLACE, two independent inserts or a batch in which a zero-row first statement can still create an owner.

~~~sql
WITH gate AS MATERIALIZED (
  SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now') AS t
  WHERE :d=date('now') AND date(:s)=:d AND substr(:s,1,10)=:d
    AND :s<=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    AND NOT EXISTS (SELECT 1 FROM controlled_execution_locks
      WHERE name='github-batch:admit:'||:d
         OR (name>='radar:v2:'||:d||':' AND name<'radar:v2:'||:d||';'))
    AND NOT EXISTS (SELECT 1 FROM monitoring_cycles WHERE cycle_id=:c)
), keys(k) AS (
  VALUES ('github-batch:admit:'||:d),
         ('radar:v2:'||:d||':'||:c||':pending')
)
INSERT INTO controlled_execution_locks(name,created_at)
SELECT k,t FROM gate CROSS JOIN keys
RETURNING name,created_at
~~~

Require direct success, two changes, both exact distinct keys in either order and identical valid database timestamp T on D. Only that live invocation holds (D,C,S,T). No recovery from rereading locks. Zero rows confer no fresh authority. Only a confirmed existing daily key on a valid duplicate permits PR #42 frozen-delivery recovery, otherwise hold. Exceptions, lost replies, malformed results, orphan owners and inconsistent keys stop work. Never synthesize an owner for an old marker. If cycle creation or the source checkpoint fails, no analyzer may run. Preserve existing status-only delivery where already authorized. No lock release, lease expiry, same-day restart or owner takeover. Retain both rows. Terminal cycle phase or date rollover invalidates use without another write.

Use these internally constructed names K(m) = 'radar:v2:' || D || ':' || C || ':' || m. Only pending, gemini, historical:<H> and luna503 are valid. H is the positive decimal historical usage ID selected by validated preflight. Compare entire keys, never use a prefix as proof. Bind :k to K(expected mode). LIVE(:k) expands to

~~~sql
:d=date('now') AND date(:s)=:d AND date(:t)=:d
AND EXISTS (SELECT 1 FROM controlled_execution_locks
            WHERE name='github-batch:admit:'||:d AND created_at=:t)
AND EXISTS (SELECT 1 FROM controlled_execution_locks
            WHERE name=:k AND created_at=:t)
AND NOT EXISTS (SELECT 1 FROM controlled_execution_locks
                WHERE name>='radar:v2:'||:d||':' AND name<'radar:v2:'||:d||';'
                  AND name<>:k)
AND EXISTS (SELECT 1 FROM monitoring_cycles
            WHERE cycle_id=:c AND scheduled_at=:s AND date(started_at)=:d
              AND phase='sources_complete' AND completed_at IS NULL)
~~~

The binary range includes the exact colon-delimited day namespace. Require a validated fixed-format day and UUID, no wildcard matching. The immutable cycle row binds S. Only the acknowledged creator may carry the context into the analysis code. A UUID, database row or caller-selected mode alone is insufficient.

## 2. Selection and proofs

After sources_complete and preparation of a nonempty batch, reuse validated configuration, quota and usage preflight. A generic usage_unknown reason is insufficient. Internally classify a single candidate H from the same usage read and valid reason set. Reject unavailable, malformed or conflicting data. Preserve bounded existing usage reads. Never remove H from calculations. If preflight cannot establish exclusive cause, keep today's degraded path.

Use exactly these transitions, each via its own fixed SQL variant. No generic caller-specified destination. A failed transition ends analysis. Never change lanes on failure.

| Expected → new | Additional SQL guard |
|---|---|
| pending → gemini | EMPTY_G AND NO_O AND G_OK(0,0) |
| pending → historical:H | NO_O AND HIST(H), enabled only |
| gemini → luna503 | NO_O AND THREE, only after existing in-memory exhaustion proof |

~~~sql
UPDATE controlled_execution_locks SET name=:new
WHERE name=:k AND created_at=:t AND (LIVE(:k)) AND (transition_guard)
RETURNING name,created_at
~~~

Require one acknowledged exact replacement with unchanged T. The modes are mutually exclusive. No reverse transition, no historical transition from gemini, no retry after a lost response. The subsequent guarded reservations revalidate mode and evidence. A crash between selection and reservation consumes the day without a provider request.

NO_O and EMPTY_G respectively mean

~~~sql
NOT EXISTS (SELECT 1 FROM openai_fallback_usage
 WHERE cycle_id=:c OR (scheduled_at>=:day AND scheduled_at<:tomorrow)
                   OR (reserved_at>=:day AND reserved_at<:tomorrow))
~~~

~~~sql
NOT EXISTS (SELECT 1 FROM monitoring_gemini_attempts WHERE cycle_id=:c)
AND NOT EXISTS (SELECT 1 FROM gemini_usage WHERE timestamp>=:day)
~~~

Use DB UTC midnight ISO milliseconds for :day and :tomorrow, derived in SQL. The second check covers a Gemini reservation before telemetry binding. For an existing Luna reservation replace NO_O with the same exclusion of every **other** row using AND attempt_id<>:attempt outside the parenthesized OR.

### Gemini admission predicate G_OK(h,u)

Use the entire pinned D1GeminiUsageStore.reserveRequest WHERE clause, including configuration validation before binding, positive request guard, latch, timestamp validity, future-row rejection, retired-window checks, timeout checks and all six strict quota comparisons. Replace **only** the outstanding-row exclusion with

~~~sql
NOT EXISTS (SELECT 1 FROM gemini_usage g
 WHERE (g.accounting_status='reserved' AND g.id<>:u)
    OR (g.accounting_status='transport_ambiguous'
        AND (g.ambiguity_reason IS NULL OR g.ambiguity_reason<>'timeout')
        AND g.id<>:h))
AND NOT EXISTS (SELECT 1 FROM gemini_usage
 WHERE accounting_status='transport_ambiguous' AND ambiguity_reason='timeout'
   AND accounting_through>=:day)
~~~

Zero denotes no exception, require positive ledger IDs and reject invalid IDs. Only final checks for the exact current Gemini reservation U exclude U from the six pre-reservation SUM inputs (g.id<>:u), since that one request already occupies capacity. Never exclude H from request or token sums. Preserve the existing validated daily, Monday-weekly and monthly overlap rule timestamp < end AND accounting_through >= start. For each window both SUM(request_count) and SUM(total_tokens), coalesced to zero, must be below their respective limits before this reservation. Preserve current record validation and fail on any other admission blocker. This detects other **known** limits. Historical unknown usage means true Gemini headroom cannot be proven. The exception authorizes zero Gemini expenditure.

HIST(H) = EMPTY_G AND G_OK(H,0) AND the following, binding the same H, prior cycle, ordinal, model, start and through at each check. Capture the full tuple from an indexed lookup before the transition if absent from the existing read. No substitute evidence or latest-row selection.

~~~sql
EXISTS (
 SELECT 1 FROM gemini_usage g
 JOIN monitoring_gemini_attempts a ON a.usage_id=g.id
 JOIN monitoring_cycles p ON p.cycle_id=a.cycle_id
 WHERE g.id=:h AND g.id>0 AND g.provider='gemini' AND g.operation='analysis'
 AND g.request_count=1 AND g.model=:hm AND g.timestamp=:hs
 AND g.accounting_through=:ht AND g.timestamp<=g.accounting_through
 AND g.accounting_through<:day AND g.accounting_status='transport_ambiguous'
 AND g.ambiguity_reason='response_usage_unavailable'
 AND g.input_tokens=0 AND g.output_tokens=0 AND g.total_tokens=0
 AND g.settled_at IS NULL AND g.retired_at IS NULL
 AND a.cycle_id=:hc AND a.cycle_id<>:c AND a.ordinal=:ho
 AND a.model=g.model AND a.started_at=g.timestamp
 AND a.dispatch_status='observed' AND a.http_status=400
 AND a.failure_class='unclassified_http_error' AND a.accounting_error=0
 AND a.accounting_status='transport_ambiguous' AND a.settlement_status='unresolved'
 AND a.ended_at=g.accounting_through AND a.ended_at<:day
 AND p.phase='completed' AND p.scheduled_at<:day
 AND p.completed_at>=a.ended_at AND p.completed_at<:day)
~~~

Canonicalize and validate historical timestamps before binding. Reject missing or contradictory evidence. Row 87 in cycle 28dbbcf0-ff70-4d00-9d30-1ebb34d4915a is a candidate only. No hardcoded eligibility, reconciliation, retirement, latch change or production inspection.

### Existing 503 route

THREE is the pinned d1OpenAIFallbackUsageStore.ts proof SQL in full, with its cycle parameter rebound to C, plus PREFIX(3). Preserve its latch=0 and global absence of reserved or transport_ambiguous Gemini rows, even old timeouts. Keep the live context checks for no timeout, exhausted, exactly three ordered matching provider failure classes and confirmed-zero outcomes. PREFIX(n) requires

~~~sql
(SELECT count(*) FROM monitoring_gemini_attempts a
 JOIN gemini_usage g ON g.id=a.usage_id
 WHERE a.cycle_id=:c AND a.ordinal BETWEEN 1 AND :n
 AND a.dispatch_status='observed' AND a.http_status=503
 AND a.failure_class='unavailable_503' AND a.accounting_error=0
 AND a.accounting_status='confirmed_zero' AND a.settlement_status='settled'
 AND g.provider='gemini' AND g.operation='analysis' AND g.request_count=1
 AND g.model=a.model AND g.timestamp=a.started_at AND date(g.timestamp)=:d
 AND g.accounting_status='confirmed_zero'
 AND ((a.ordinal<3 AND a.retry_decision='retry' AND a.retry_reason='retryable_503')
   OR (a.ordinal=3 AND a.retry_decision='stop' AND a.retry_reason='max_attempts')))=:n
~~~

The composite PK and unique usage_id prove ordinal coverage. Never manufacture a Gemini attempt, exhausted context, retry or first-start timestamp to enter historical continuity.

## 3. Reciprocal write enforcement

All native production constructors require the admitted context. Do not retain an optional unfenced path for missing telemetry, alternate dependency injection or flag-off execution. Scope legacy gateway adapters separately. A read validates evidence but cannot confer a dispatch right. Use the same SQL fragment builders for reservation and final checks.

### Gemini

For ordinal j in 1..3 use only K(gemini), n=j-1. Retain the current INSERT SELECT and RETURNING id,timestamp. Its WHERE is G_OK(0,0) AND LIVE(K(gemini)) AND NO_O AND PREFIX(n) AND

~~~sql
:j BETWEEN 1 AND 3 AND :n=:j-1
AND (SELECT count(*) FROM monitoring_gemini_attempts WHERE cycle_id=:c)=:n
AND (SELECT count(*) FROM gemini_usage WHERE timestamp>=:day)=:n
~~~

Only a directly acknowledged returned U and timestamp R may enter bindAttempt. A reservation without a binding remains protected. Never attach a row found by scanning. Use the existing attempt columns with INSERT SELECT guarded by the same live owner, NO_O, PREFIX(n), cycle count n, day count j, and U_MATCH below. Require one exact acknowledgement. The global reserved-row exclusion and daily count protect the insert-to-bind gap. No Luna transition is possible across it.

~~~sql
EXISTS (SELECT 1 FROM gemini_usage g WHERE g.id=:u AND g.id>0
 AND g.timestamp=:r AND date(g.timestamp)=:d AND g.model=:model
 AND g.provider='gemini' AND g.operation='analysis' AND g.request_count=1
 AND g.accounting_status='reserved' AND g.accounting_through=:r
 AND g.input_tokens=0 AND g.output_tokens=0 AND g.total_tokens=0
 AND g.ambiguity_reason IS NULL AND g.settled_at IS NULL AND g.retired_at IS NULL)
~~~

Move all asynchronous retry/deadline preparation ahead of the final Gemini intent write. Require the exact acknowledged reservation and binding. Execute

~~~sql
UPDATE monitoring_gemini_attempts SET dispatch_status='intent',updated_at=N
WHERE cycle_id=:c AND ordinal=:j AND usage_id=:u AND model=:model
 AND started_at=:r AND dispatch_status='not_dispatched'
 AND settlement_status='pending' AND accounting_status='reserved'
 AND accounting_error=0 AND ended_at IS NULL AND retry_decision='not_evaluated'
 AND :j BETWEEN 1 AND 3 AND :n=:j-1
 AND (SELECT count(*) FROM monitoring_gemini_attempts WHERE cycle_id=:c)=:j
 AND (SELECT count(*) FROM gemini_usage WHERE timestamp>=:day)=:j
 AND (LIVE(K(gemini))) AND (NO_O) AND (PREFIX(n))
 AND (U_MATCH) AND (G_OK(0,U))
RETURNING cycle_id,ordinal,usage_id,model,started_at,dispatch_status
~~~

Gemini observed remains **after** fetch starts. Record it against the same tuple and prior intent. A failed observation prevents retry or fallback. Never suppress recording of actual usage because the date rolled over or a fence changed. Preserve existing atomic evidence settlement. Remove any path that settles confirmed_zero merely because intent acknowledgement failed.

### Luna

Use two distinct internal callers with fixed predicates. Historical uses K(historical:H) and HIST(H). Exhaustion uses K(luna503) and THREE. Define LANE as LIVE(the corresponding key) AND the corresponding proof. Never use a permissive OR between proofs. Both callers use the same consumed guard set before reserve, single random attempt ID A, ledger, limits, native fetch, parser, settlement and selection pipeline.

Reserve with the unchanged 0009 column values and d1OpenAIFallbackUsageStore.reserve INSERT SELECT. Replace its proof with LANE AND NO_O AND c.scheduled_at=:s while retaining c.cycle_id=:c, all existing exclusions and six budget comparisons. Require the exact acknowledged C,A,S,reserved_at R. No attempt-ID regeneration. For both later writes use O_GUARD = LANE AND the following AND O_BUDGET.

~~~sql
cycle_id=:c AND attempt_id=:attempt AND scheduled_at=:s AND reserved_at=:r
AND date(reserved_at)=:d AND model='gpt-6-luna' AND request_count=1
AND reserved_input=12288 AND reserved_output=12288 AND reserved_total=24576
AND state='reserved' AND settled_at IS NULL AND budget_anomaly=0
AND input_tokens IS NULL AND output_tokens IS NULL AND total_tokens IS NULL
AND accounting_through BETWEEN reserved_at AND N
AND NOT EXISTS (SELECT 1 FROM openai_fallback_usage o
 WHERE o.attempt_id<>:attempt AND
 (o.cycle_id=:c OR (o.scheduled_at>=:day AND o.scheduled_at<:tomorrow)
  OR (o.reserved_at>=:day AND o.reserved_at<:tomorrow)
  OR o.state IN ('reserved','unknown') OR o.budget_anomaly=1))
~~~

O_BUDGET repeats each of the pinned six reserve comparisons including this reservation **once**. For W = UTC day, Monday week, calendar month respectively, use this predicate three times, with the appropriate bound limits and SQL window starts. At reserve use +1 and +24576, at both updates use +0 and +0. Keep the existing extra daily request filter reserved_at<:tomorrow. A cancelled row still counts as a request.

~~~sql
(SELECT coalesce(sum(request_count),0) FROM openai_fallback_usage
 WHERE accounting_through>=W AND (:is_daily=0 OR reserved_at<:tomorrow))
 + request_delta <= request_limit_W
AND (SELECT coalesce(sum(CASE state WHEN 'exact' THEN total_tokens
 WHEN 'cancelled_pre_dispatch' THEN 0 ELSE reserved_total END),0)
 FROM openai_fallback_usage WHERE accounting_through>=W)
 + token_delta <= token_limit_W
~~~

Use the daily filter only for the daily expression, even when two windows start together (bind :is_daily to 1 for day and 0 for week and month). Limits cannot exceed 1/7/31 requests and 24,576/172,032/761,856 tokens. Invalid or missing settings deny. No borrowing between providers.

~~~sql
UPDATE openai_fallback_usage
SET dispatch_status='intent',started_at=N,accounting_through=N
WHERE dispatch_status='not_dispatched' AND started_at IS NULL AND (O_GUARD)
RETURNING cycle_id,attempt_id,scheduled_at,reserved_at,started_at,dispatch_status
~~~

~~~sql
UPDATE openai_fallback_usage
SET dispatch_status='observed',accounting_through=N
WHERE dispatch_status='intent' AND started_at=:acknowledged_start
 AND started_at BETWEEN reserved_at AND N AND (O_GUARD)
RETURNING cycle_id,attempt_id,scheduled_at,reserved_at,started_at,dispatch_status
~~~

The second CAS is the last Luna dispatch authority. Existing observed here is conservative pre-fetch evidence, never proof of provider receipt. Do not use the store's read-after-error transition helper for either write.

## 4. Acknowledgements, timing and delivery

Every authority write requires the successful response from that invocation's original statement with exactly one changed row and matching RETURNING tuple, except the two-row admission. Validate all database-generated fields. No retry, reread-to-success, duplicate continuation or saved permit. Errors, zero rows, unexpected counts, response loss and mismatches confer no authority. A loser must never cancel or settle another writer's reservation. Leave uncertain rows protected for existing reconciliation. Terminal accounting readback can verify evidence only.

Prepare the request before the last CAS. Check the original monotonic deadline before reserve, intent and final authorization, and synchronously just after the last acknowledgement. Reject invalid clocks, aborted signals, UTC rollover and exhausted time. Gemini keeps existing retry and 90-second deadline semantics. Require at least 30 seconds remaining in the original 110-second cycle for Luna. The 503 path also requires 30 seconds remaining in the original 90-second Gemini window. Historical has no Gemini timer. Preserve 15-second Luna timeout and 131,072-byte response limit. Immediately consume the one-shot acknowledgement and invoke fetch with no intervening await, deferred job or retry. A post-grant abort leaves conservative durable state. D1 and HTTP cannot commit atomically. Accept a missed analysis rather than any second send. After possible dispatch retain exact validated usage or protected unknown/reserved evidence. No automatic replay or cross-provider retry.

At monitor.ts's prepared-batch branch, dispatch healthy Gemini via analyzeBatchWithFailover. For an eligible blocked preflight call **analyzeHistoricalContinuity(batch, ownedContext, lunaDependencies)** directly. Its dependency type excludes primary, Gemini client, retry and Gemini reservation callbacks. Reuse a private Luna-only tail. Permit only read-only Gemini evidence checks. No simulated failure. On denial use existing degraded selection. Rejoin validated output once, retaining source integrity, score threshold, replay, dedupe, maximum four stories, one immutable daily payload, accepted associations, feedback and Resend idempotency. Never reanalyze on delivery recovery.

Keep new reason codes exclusively in one bounded scheduled log event with cycle ID, mode, outcome and denial category. No prompts, payloads, tokens, raw errors or provider bodies. No changed CycleSnapshotV1 fields, HTTP output, gateway responses or email diagnostics. Omit optional 503-specific analyzerFailover metadata for historical execution. Keep truthful existing batch and ledger fields. Ownership keys are operational authority only.

## 5. Compatibility and release gates

The pinned native Worker and gateway use the same daily key. Old readers see the same timestamp and existing schemas. Extra names are invisible to exact-key lookups. Old writers do not enforce the new owner. Logical compatibility depends on serialized cutover. No mixed writers, gradual split, pre-PR #42 rollback or reliance on a flag change to revoke an in-flight grant.

1. Independently review policy and spend, SQL and offline evidence. Verify every deployed scheduler, gateway and rollback candidate uses the exact key, same D1, no lock cleanup or broad lock enumeration, and accepts both old and V2 snapshots. Reject an unverified writer. Confirm the actual active scheduler before any release. A Node-only deployment cannot activate this native-only design.
2. With separate human approval, quiesce the outgoing scheduler and drain delayed events, running jobs, gateway calls, provider reservations and unsettled delivery attempts. Keep the historical ambiguity. Hold on uncertain live authority. Preserve the day's marker and frozen delivery. Do not force a second run.
3. Deploy reviewed native code disabled only after resource and compatibility gates. Activate only one scheduler at the next clean UTC day. Preserve 08:00 UTC. Separately approve enablement after disabled-path evidence. Observe the first natural eligible cycle for zero Gemini calls, at most one Luna call and one daily delivery. No manual dispatch.
4. To stop continuity, disable for future invocations and drain. To roll back, repeat quiescence and cut over on a clean day to a tested PR #42-compatible release. Preserve all locks and ledgers. Existing reserved/unknown Luna rows must still block Luna. No deleting markers, replaying analysis, reissuing a frozen message or correcting row 87. If any reader or writer fails compatibility, hold and roll forward.

**Resource gate.** One extra lock row per admitted day, no extra admission round trip. One conditional mode update per analyzed cycle, one more for 503 conversion, at most one indexed historical proof lookup. Reuse existing reservation and intent operations. Predicate scans still cost D1 rows. Consolidate equivalent sums with conditional aggregation if measured necessary. Measure baseline versus V2 CPU, D1 statements, rows read/written, external calls and elapsed time on normal, maximum historical, three-503 and denied paths with full source fanout and large frozen recovery. Check worst case against current Workers Free limits including the whole invocation. No Free fit is assumed from local timing. If native execution cannot fit, block native activation. No paid upgrade, new infrastructure or silent switch to an unfenced runner. Luna may incur a billed request on every eligible day within existing ceilings.

## 6. Builder sequence and independent acceptance

After authorization only, work from the pinned clean main lineage. Each task begins with failing offline tests, then the narrow change and focused rerun.

1. src/services/dailyAdmission.ts, src/worker.ts and a small shared src/services/analyzerOwnership.ts. Test real isolated workerd D1 admission, owner CAS, exact identities and cross-version contention.
2. src/services/geminiUsageGuard.ts, d1GeminiUsageStore.ts, d1MonitoringTelemetry.ts, monitoringTelemetry.ts and src/tools/llm/gemini.ts. Propagate required context through the existing tracker interfaces. Prove reservation, binding, final intent, settlement and retry exclusion.
3. src/services/d1OpenAIFallbackUsageStore.ts, batchAnalyzerFailover.ts, monitor.ts and Worker configuration types. Add dedicated historical path, shared guarded Luna tail and scheduled-only logging. Reuse src/tools/llm/openaiFallback.ts unchanged unless synchronous preparation must be separated. No change to migration, delivery or provider schema.
4. Extend focused test suites and add test/openAIContinuity.test.ts. Run full offline regression, typechecks and Worker bundle checks. Analyst independently reviews exact commit, statement bindings, statement counts, fault outcomes, compatibility and resource evidence.

### Mandatory fault matrix

- Race two distinct UUIDs, identical UUIDs, two schedules on one date, old marker versus V2 in both orders, and gateway versus native. Exactly one winner. Force a second-key constraint error and prove whole-statement rollback. Test stale event, date rollover, missing marker, duplicate owners, wrong T/S/C, completed phase, failed telemetry and lost admission reply.
- Race both mode transitions and stale same-cycle callbacks. Inject a crash after selection, after Gemini reserve before bind, after bind and between each later write. Change ownership, date, latch, quota, attempt identity and competing ledger state between reads and writes. Assert no unauthorized dispatch or same-day reacquisition.
- Historical positive fixture matching row 87, plus individually changed ID, timestamps, model, cycle, HTTP class, error bit, incomplete cycle, same-day ambiguity, active timeout, extra unresolved row, invalid configuration, independent quota exhaustion, unreadable state and disabled flag. Positive case has zero Gemini calls or writes and one Luna request. Compare historical evidence byte-for-byte before and after.
- Normal success, one/two 503s, wrong third status, duplicate usage, wrong ordinal, missing retry decision, timeout, 429, accounting failure and exact three confirmed 503s. Only exact exhaustion converts. A current-cycle ambiguous 400 cannot convert.
- For each grant including both final writes inject failure before commit, commit then lost reply, zero changes, mismatched returned tuple, successful reread and duplicate callback. Losing invocation sends nothing even if reread matches. Concurrent winner sends at most once. Crash after final acknowledgement and after HTTP start. No cancellation of a winner, synthesized zero, automatic retry or restart send.
- Test exact quota boundaries and self-counting across UTC day/week/month, 30-second equality and one millisecond short, lost time during CAS, invalid output and unknown Luna usage. Verify degraded delivery, duplicate-day frozen recovery, identical payload/idempotency key and accepted-delivery suppression.
- Run old readers on V2 fixtures and V2 on old markers, including rollback with pending Luna evidence. Assert unchanged snapshot validator, no new persisted diagnostics, no HTTP trigger and no real network. Capture measured budgets and before/after database deltas. Any unproven safety condition blocks activation.

**Disposition.** Local implementation, the narrow eligibility amendment, and potential spend within existing limits have human approval. Exact implementation and evidence require independent Analyst review. Production deployment, activation, schema changes and live validation require separate authorization.
