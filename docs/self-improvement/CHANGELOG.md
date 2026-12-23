# Self-improvement changelog

## OpenAI Continuity V2 — human-approved local scope

The owner approved native historical-ambiguity eligibility and potential OpenAI spend within existing quotas. The new lane defaults to disabled. Independent review, verified resource fit and separate human release approval remain required. See the [V2 design](OPENAI_CONTINUITY_DESIGN_V2.md).

## 2026-11-26 — Reconcile published roadmap milestones

- Recorded Brave request bounds, Email Feedback MVP, and feedback privacy/release compatibility as merged and published on the verified GitHub `main` line. The entries below retain their original implementation-stage evidence.
- Recorded the reported local GitHub Actions and D1 Gateway feedback integration separately from the legacy Cloudflare digest. The [current project state](PROJECT_STATE.md#current-repository-and-release-state--2026-11-26) tracks feedback activation, Gateway CPU and payload limits, and scheduler cutover gates.
- Kept Claude Platform advisory and Worker version telemetry optional. Documentation only.

## 2026-11-12 — Prepare feedback privacy and release compatibility

- Added source-controlled Wrangler query-string redaction while preserving persistent scheduled logs, sampling, traces, Cron, D1, migration allowlist, bindings and quotas. Effective deployed/export privacy and sanitized-canary evidence remain open release gates.
- Added focused disabled/partial/complete feedback configuration evidence, exact local `0010` predecessor to `0011` migration proof, and strengthened historical/extended RSS snapshot compatibility and byte-bound coverage.
- Corrected the documented HTTP boundary: disabled deployments remain health-only; separately configured feedback deployments expose only approved confirmation routes, which cannot invoke monitoring or providers. Documented that old strict RSS readers are not automatically safe rollback targets after extended records.
- Local-only release preparation in `e6a842e`; awaiting independent review. Migration `0011` remains unapplied and feedback inactive. No publication, deployment, production D1, secret, email, monitoring or provider action occurred.

## 2026-11-12 — Implement bounded email feedback and deterministic preferences

- Added canonical signed per-story feedback capabilities and explicit scanner-safe confirmation routes without adding monitoring or provider HTTP behavior.
- Added unapplied migration `0011_email_feedback.sql` for immutable delivery bindings, current votes and bounded audit history; delivery/binding reservation and vote/audit transitions are atomic and fail closed.
- Added frozen per-card HTML/text controls plus conservative current-vote preference ranking limited to same-lane equal-score ties; raw stories remain topic-neutral and status-only messages have no controls.
- Local implementation only, awaiting independent Analyst review. Production origin, signing keys, query-log privacy, migration, rollback, publication and deployment remain separately gated.

## 2026-11-11 — Bound Brave request time and response bodies

- Added one five-second deadline covering Brave dispatch through bounded body read, strict UTF-8 decode and JSON parse; redirects remain manual/unfollowed and there is no retry or extra dispatch.
- Replaced unbounded response consumption with 262,144-byte success and 16,384-byte error caps, strict declared/streamed byte enforcement, non-blocking cancellation and fixed content-free failure categories.
- Preserved successful-header accounting, quota/query/freshness/first-five behavior and every downstream source/analyzer/email invariant. Added focused Node coverage and a loopback-only real Workerd proof; full and explicit recursive suites pass 841/841 with build/typecheck/all Workerd/dry-run/bundle/diff gates.
- Local implementation only; awaiting independent Analyst review. No publication, merge, deployment, migration, production D1, monitoring, email or provider action occurred.

## 2026-11-11 — Reconcile v1.0 roadmap and prepare bounded designs

- Superseded stale current-status labels while retaining historical records; recorded RSS subreasons as published, human-confirmed approved/CI-verified, not deployed, with a minimal compatible-reader rollback gate.
- Made Email Feedback + Preference Learning a required high-priority v1.0 feature; documented scanner-safe confirmation, bounded capability security, minimal D1 approach, immutable-payload implications and deterministic ranking.
- Prepared the next Brave request/body-bounds design and sequential RED → GREEN plan without implementing either feature.
- Incorporated the three accepted Claude proposals and combined CI maintenance; separated deferred scope. Human design review and separate Builder authorization remain required.

## 2026-11-11 — Add bounded RSS structural diagnostic subreasons

- Added a closed eleven-value structural subreason contract derived only from known RSS parser predicates, with typed collector propagation, strict producer projection, persisted snapshot validation, and independent scheduled-summary allowlisting. Arbitrary exception/feed text cannot enter the diagnostic field.
- Preserved malformed-XML `parse` precedence, every RSS acquisition/parser limit, historical v1 snapshots without the field, the 1,024-byte RSS diagnostic limit, and the 8,192-byte complete-snapshot limit. No schema or migration was added.
- Added parser-boundary, collector-isolation, telemetry corruption/compatibility, Batch checkpoint, scheduled-summary, and real Workerd/D1 restart/readback coverage. Full offline suite passes 821/821; build, typecheck, Workerd, Wrangler dry-run/bundle, and diff gates pass.
- Local implementation only in `cd507135589845ca2c365e47f71c6436af55f8a2`; awaiting independent review. Older strict exact-key readers may reject snapshots containing the extension, so compatible-reader rollback is a release prerequisite.

## 2026-11-10 — Correct RSS diagnostic integrity and final warning coverage

- Added persisted cross-field validation requiring non-null root RSS health to equal recorded nested diagnostic health, while preserving root-null partial snapshots, omission markers and historical rows without diagnostics.
- Routed final snapshot omissions through the cycle-scoped one-shot bounded warning reporter and proved the current maximum valid snapshot has sufficient budget for every valid RSS diagnostic envelope.
- Added direct validator, local D1, Workerd restart/readback and final snapshot warning regressions. Initial Analyst verdict remains historical; correction awaits focused independent re-review.

## 2026-11-10 — Persist bounded RSS diagnostics in cycle snapshots

- Added optional versioned RSS diagnostics to the existing monitoring snapshot JSON, with exact feed/reason allowlists, strict count/health/key validation, 1,024-byte field and unchanged 8,192-byte snapshot limits.
- Attached the evidence at source collection and retained it through Gemini timing, email-attempt, successful completion, and status-only finalization. Invalid optional producer evidence degrades to a bounded omission marker without changing candidate/provider/email behavior; persisted corruption and real checkpoint failures remain fail-closed.
- Added focused privacy/bounds/backward-compatibility tests and real isolated Workerd/D1 completion, restart, readback, legacy-row, and corrupt-row evidence. No migration or production action was added.

## 2026-11-09 — Make D1 release-safeguard proof reproducible

- Added an isolated real-Wrangler regression that constructs the exact production-shaped predecessor state required by migration `0007`, rather than treating an empty database as representative.
- Verified Wrangler-selected history through `0010`, exact ledger objects, preserved seeded data, no-op repeat application, and exclusion of both intentionally unapplied `0004` and a disposable synthetic `0011`.
- Reclassified the earlier Builder migration run as exploratory evidence and retained independent review as the readiness gate. Focused migration tests pass 5/5 and the full suite passes 802/802; no migration SQL or production configuration changed in this correction.

## 2026-11-06 — Add explicit D1 migration release allowlist

- Added a source-controlled Wrangler migration pattern that permits the existing production sequence through `0010_email_delivery_ledger.sql` while deliberately excluding `0004_x_discovery.sql` and all unreviewed future migrations.
- Added focused configuration coverage and isolated local Wrangler selection/application proof: `0010` applied, seeded data remained intact, `0004` and synthetic `0011` did not apply, and a repeated apply was a no-op.
- Recorded Idempotent Email Delivery as independently approved and locally merged at `06dd71b82fc72fe9b2cc717c725fd79840149ee4`, but not published, migrated, or deployed. Future migrations require an explicit allowlist extension and review.

## 2026-11-06 — Fence stale payload-conflict races

- Added an exact D1 conditional transition that lets a provider-confirmed conflict from a durable pending slot establish the no-send hold even after another claimant has reclaimed the lease.
- Made the conflict hold monotonic against later accepted outcomes, claim/retry admission and restart; invalid or unadmitted stale tokens cannot freeze a delivery, and already accepted deliveries cannot be downgraded.
- Added local D1 and Workerd restart regressions for reclaimed claims, late acceptance, invalid stale identity, zero additional transport, ordinary ambiguity recovery and existing slot/cutoff behavior. Focused 133/133 and full 800/800 passed with build and Worker typecheck.
- Runtime/test correction commit: `37293147ef38b8d4cc77d205881d7e04c02341e2`. Migration `0010` remains unchanged/unapplied; no production or provider action occurred.

## 2026-11-06 — Correct idempotent email delivery review findings

- Made `payload_conflict` a durable no-send integrity hold at the D1 claim and dispatch-admission boundaries; restart, lease expiry and concurrent/stale claimants cannot erase it or consume another slot.
- Added focused storage/finalizer regressions and extended the real Workerd harness for provider-accepted crash recovery, accepted-write and notification-repair uncertainty, provider key conflict/expiry, and 24 critical D1 adapter uncertainty cases.
- Verification passed: focused 130/130, full 797/797, build, Worker typecheck, all required Workerd harnesses, Wrangler dry-run bundle audit and diff checks. Runtime/test correction commit: `bd80a8d6b0123b2938ddec9956d6a849abb0cbf1`.
- Offline correction only. Migration `0010` remains unapplied; no push, merge, deployment, provider call, monitoring run or production D1 mutation occurred.

## 2026-11-06 — Implement idempotent scheduled email delivery

- Added a durable one-row-per-UTC-day email ledger with exact frozen payload identity, three fenced possible-dispatch slots, immutable first-admission +23-hour recovery cutoff, monotonic provider acceptance, and independent notification-history repair.
- Added typed bounded Resend outcomes, one-request-per-invocation scheduled finalization, strict recovery telemetry and real Workerd/D1 concurrency, restart, cutoff and late-success evidence.
- Added migration `0010_email_delivery_ledger.sql`; it is created and tested locally only, not applied. Full offline suite passed 794/794 with all required build/typecheck/Workerd/dry-run gates.
- Status is awaiting independent review. No merge, deployment, production D1 change, migration application or provider call occurred.

## 2026-10-27 — Defer Threads activation and continue roadmap

- Marked Threads **IMPLEMENTED / OFFLINE-TESTED / PRODUCTION ACTIVATION DEFERRED / EXTERNALLY BLOCKED BY META BUSINESS REQUIREMENTS** without removing or rewriting the implementation.
- Recorded the Meta business/App Review/token prerequisites and the later Cloudflare/release/natural-validation steps. Tester-mode success cannot set `THREADS_PUBLIC_SEARCH_APPROVED=true`.
- Moved Threads activation and combined-source proof to a parallel deferred track. Brave + RSS remain usable; Idempotent Email Delivery is now the next active buildable item and remains design-ready/awaiting human approval.
- Documentation only; no runtime, configuration, credential, provider, D1, migration, deployment, or production change.

## 2026-10-26 — Merge Threads discovery source

- Merged PR #37 reviewed head `e8ee22d6ac389b48eb19882653ad42e49122dd30` into `main` as normal merge commit `032a24f7eb5cd10469250d9e5e37646619ed3736`; CI `validate` and independent review passed.
- Source now contains the disabled official Threads keyword collector, deterministic 12/6/6 Brave/RSS/Threads retention, strict timestamp validation, bounded isolation, an explicit public-search activation gate, and the existing single analyzer/email finalization path with no additional LLM or email route.
- Threads remains **NOT CONFIGURED / NOT DEPLOYED**. Production remains source `bd2a3220611e5992b226e6cf7c0f9ec0b92c18ac`; no migration, production setting, credential, deployment, provider call, or D1 mutation accompanied the merge.

## 2026-10-25 — Threads discovery implementation ready for review

- Added a disabled-by-default, bounded official Threads keyword collector for the three approved topics and merged its validated observations into the existing Brave/RSS Batch pool.
- Added deterministic three-source retention/selection, successful-response outage semantics, failure isolation, pipeline attribution, strict optional scheduled/D1 telemetry, and source-controlled disabled Worker gates.
- Added loopback-only Workerd coverage and manual Meta approval/token-expiry/rotation/release instructions. No migration, production activation, credential, provider call, push, merge, or deployment occurred; independent Analyst review is next.

## 2026-10-25 — Deploy cross-provider analyzer failover

- Promoted the prepared Worker version `6a1dcef4-e5cc-414a-aa89-6bf194fa5b60` for source `bd2a3220611e5992b226e6cf7c0f9ec0b92c18ac` to 100% traffic as deployment `f0dbb968-a9b0-4719-9614-035571b1e917`; no build or upload occurred.
- Confirmed production D1 retains applied `0009_openai_fallback_usage.sql` while `0004_x_discovery.sql` remains intentionally unapplied. The deployed version binds `OPENAI_API_KEY`; no secret value was read or recorded.
- Cross-provider failover is **DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION**. The pre-promotion accounting read showed zero OpenAI accounting rows/dispatches, and the provider-free health endpoint returned `AI Agent Radar worker ready`; no monitoring invocation or provider call occurred.

## 2026-10-24 — Cross-provider analyzer failover implemented offline

- Added an exact fail-closed Gemini-exhaustion gate and one synchronous `gpt-6-luna` Batch attempt using the existing prepared prompt, shared validator and finalizer.
- Added fixed OpenAI fallback limits, durable D1 reservation/dispatch/exact-or-unknown accounting in unapplied migration `0009_openai_fallback_usage.sql`, and bounded optional scheduled telemetry.
- Added offline Node and real Workerd/D1 coverage. Workerd required native-fetch-compatible `redirect: "manual"`; redirects are still never followed and remain failures.
- Verification passed: focused failover tests 51/51, full suite 738/738, build, Worker typecheck, real Workerd OpenAI/Gemini telemetry and RSS harnesses, Wrangler dry-run/bundle audit, and diff checks.
- Review correction allowlists Responses reasoning output without accepting unknown/tool/refusal/ambiguous items, and defers `success`/`finalAnalyzer=openai` telemetry until authoritative Batch validation. Invalid application output remains exactly billed but reports bounded `invalid_response` with no successful final analyzer and no retry.
- Review-fix verification passed: focused cross-provider suite 120/120, full suite 743/743, build, Worker typecheck, all three Workerd harnesses, Wrangler dry-run/bundle audit, and diff checks.
- Implementation only: production remains `a1024cb72b1e08c7433e0f954da81f6283f106d3`; migration `0009` is unapplied, `OPENAI_API_KEY` is unprovisioned, and no provider/production action occurred.

## 2026-10-24 — Failover design approved and implementation planned

**CROSS-PROVIDER ANALYZER FAILOVER = DESIGN APPROVED / PLANNED / NOT IMPLEMENTED.** Human approved Gemini → one GPT-6 Luna → existing degraded delivery, with low reasoning, max_output_tokens=12,288 (including reasoning), and a pessimistic12,288+12,288=24,576 spending reservation. This is not a byte-to-token equivalence. [Finalized design](../superpowers/specs/2026-10-24-cross-provider-analyzer-failover-design.md); [five-task TDD implementation plan](../superpowers/plans/2026-10-24-cross-provider-analyzer-failover.md). Structured JSON shape supplements the authoritative shared Batch validator. Proposed0009 accounting migration is specified only in Markdown, not created/applied.

Failover remains the next active build item before Threads. Gemini Latency remains **DEPLOYED / NATURAL VALIDATION CYCLE 1 MIXED**; RSS BODY_LIMIT remains **DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION**. Production remains `a1024cb72b1e08c7433e0f954da81f6283f106d3`, Worker `6304ec6a-1fe0-425f-9e0c-3ebd7ba760fa`, deployment `cf8b0acd-1451-4706-b3c4-2040fbf1a60d`. Observation continues in parallel; no new natural evidence is claimed.

Documentation-only checkpoint: no runtime/test execution, migration creation/application, D1 access, provider inference/feed calls, credentials, push or deployment. Protected untracked SHA remains `67ebe90fdda67d9312f952cb477d38e5c78fff69396f8e4bbbc6bc6405d09a66`. Plan approval and later release permissions remain separate. Earlier dated design-only entries are historical; the actualization checkpoint remains in force.

## 2026-10-24 — Cross-provider analyzer failover designed

[Cross-provider design](../superpowers/specs/2026-10-24-cross-provider-analyzer-failover-design.md) is **DESIGNED / AWAITING HUMAN REVIEW**, next active build item before Threads. No implementation plan yet. Proposed Gemini → one GPT-6 Luna attempt → existing degraded finalizer requires all three Gemini503 attempts durably confirmed_zero, sufficient shared time and D1-backed OpenAI quota admission. Proposed new accounting migration is not created/applied; production zero-OpenAI policy is not activated or silently rewritten.

Local main baseline `aaa0543ab1b37f4e64a52231136d9787d8845ca5` preserved on design branch `codex/cross-provider-analyzer-failover-design`. Production source remains `a1024cb72b1e08c7433e0f954da81f6283f106d3`, Worker `6304ec6a-1fe0-425f-9e0c-3ebd7ba760fa`, deployment `cf8b0acd-1451-4706-b3c4-2040fbf1a60d`. Gemini: **DEPLOYED / NATURAL VALIDATION CYCLE 1 MIXED**; RSS: **DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION**. Natural validation continues in parallel, with source attribution. 0004 stays unapplied.

Read-only source inspection and official OpenAI documentation informed the design. No runtime tests were run for documentation-only work. No implementation, provider inference/feed call, D1 access, migration, secret change, push or deployment occurred. Protected untracked design stays excluded and byte-identical at `67ebe90fdda67d9312f952cb477d38e5c78fff69396f8e4bbbc6bc6405d09a66`. Backlog/Plan Actualization Checkpoint retained; historical entries below are not new verification claims.

## 2026-10-24 — RSS BODY_LIMIT reliability production release

- Deployed exact source `a1024cb72b1e08c7433e0f954da81f6283f106d3` as Worker `6304ec6a-1fe0-425f-9e0c-3ebd7ba760fa`, deployment `cf8b0acd-1451-4706-b3c4-2040fbf1a60d`, at `2026-10-24T08:19:22.895645Z` with 100% traffic.
- Verified unchanged Cron `0 8 * * *`, production D1 binding `9fb545e2-2f43-4922-8b21-2d79a8de9556`, source annotation, and exact ready health response. No migration was applied; `0004_x_discovery.sql` remains intentionally unapplied.
- RSS BODY_LIMIT Reliability is **DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION**. Gemini Latency Reliability remains **DEPLOYED / NATURAL VALIDATION CYCLE 1 MIXED**; cycle 1 ran on the preceding production source and did not demonstrate successful-Gemini latency.
- Release checks passed 713/713 tests, build, Worker typecheck, Wrangler dry-run, and `git diff --check`. No manual monitoring, provider, RSS, D1, or migration action occurred.

## 2026-10-23 — RSS BODY_LIMIT reliability implementation

**RSS BODY_LIMIT RELIABILITY = IMPLEMENTED / OFFLINE-TESTED / AWAITING INDEPENDENT REVIEW.** The feature branch changes only global RSS `bodyBytes` from `262144` to `1048576`; complete-document XML validation, sequential feeds, and every other acquisition/parser limit remain unchanged. Production remains on the deployed `262144`-byte source until a later explicit release approval.

[Design amendment](../superpowers/specs/2026-10-23-rss-body-limit-reliability-design.md) and [TDD plan](../superpowers/plans/2026-10-23-rss-body-limit-reliability.md) are implemented with exact-boundary, streaming, cancellation, full-document, structure, and isolation tests plus a local Workerd sequential safety gate. Focused Node RSS tests passed 23/23; focused RSS/Batch/Worker tests passed 82/82; the full suite passed 713/713; build, Worker typecheck, Workerd, and Wrangler dry-run gates passed. No new migration.

Local docs-only main baseline353c718a146252be47a2d6fbf926fdfbf3e81598 is preserved as the parent of branch codex/rss-body-limit-reliability. Production remains source223a1b90b9d64483b47717bd02a9d9c334fd3e0d, Worker b8f02106-f558-43a2-a428-529b2051512f, deployment44a6b945-07ba-4154-877a-433949ce4e5f. **Gemini Latency Reliability = DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION.**

**Release hold:** no RSS deployment2026-10-23. First validate2026-10-24 natural Cron from exact deployed Gemini-only source223a1b90b9d64483b47717bd02a9d9c334fd3e0d; a later separate explicit human approval is required to deploy RSS. Building/testing/review and later authorized push/merge may precede that gate; merge alone is not deployment approval. Future Cron has not been claimed as completed.

Implementation and offline verification only; no feed/provider call, D1/migration action, push, PR, merge or deployment. Protected untracked design remains byte-identical and excluded. Permanent Backlog/Plan Actualization Checkpoint remains in force. Older entries below retain their historical context.

## 2026-10-23 — Gemini latency reliability production release

- Deployed exact merged source `223a1b90b9d64483b47717bd02a9d9c334fd3e0d` to Worker version `b8f02106-f558-43a2-a428-529b2051512f`, deployment `44a6b945-07ba-4154-877a-433949ce4e5f`, created `2026-10-23T18:01:16.307406Z`, with 100% traffic.
- Verified unchanged Cron `0 8 * * *`, production D1 binding `9fb545e2-2f43-4922-8b21-2d79a8de9556`, source annotation and exact ready health response. No migration was applied; `0004_x_discovery.sql` remains intentionally unapplied.
- Status is **DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION**. No monitoring or provider call was manually invoked. Initial evidence window is 3 eligible natural cycles, extendable to at most 5 scheduled cycles if inconclusive; deployment alone does not prove improved latency, success rate or timeout resolution.

## 2026-10-23 — Gemini latency reliability implementation

- Added deterministic bounded candidate selection (maximum 24), compact prompt packing (maximum 12,288 bytes), and scheduled low-thinking Gemini input without changing the V2 provider/accounting state machine.
- Preserved the complete discovery pool and alias evidence for degraded fallback, replay and no-resend protection; selector and byte exclusions are tracked separately.
- Extended the existing 0008 cycle snapshot JSON compatibly with optional bounded latency evidence and added independently allowlisted scheduled serialization. No migration or configuration change was added.
- Offline implementation only: focused integration 231/231 and focused acceptance 350/350 passed; final release gates are recorded with the acceptance commit. No production/provider/D1 action occurred.

## 2026-10-23 — Production governance reconciliation before latency design

Production/main `4eb3cf049f222b1193d827b94b93f88196b03880`; Worker `04ffb752-0e5e-4e15-be37-26af010fa503`; deployment `309f3faf-72b7-4c09-bbd1-ad839efa2155`; production D1 `9fb545e2-2f43-4922-8b21-2d79a8de9556`. These are verified facts supplied by the human 2026-10-23 handoff, not a live production query by this task. Local main matches the supplied source.

Daily email guarantee, durable cycle telemetry, durable attempt telemetry and degraded email redesign are **COMPLETED / NATURALLY VALIDATED** (styling is deployed). Gemini Reliability V2 is **DEPLOYED / PARTIALLY NATURALLY VALIDATED**: timeout/accounting/fallback paths exercised, deployed 503 retry path not naturally exercised. Migration `0008_monitoring_cycle_observability.sql` is **APPLIED**; `0004_x_discovery.sql` remains intentionally **UNAPPLIED**, X disabled.

Natural cycle scheduled `2026-10-23T08:00:49.466Z`, completed `2026-10-23T08:03:06.914Z`; reported runtime ~136.4s (scheduled-to-completed wall interval 137.448s; execution start was not supplied). Brave healthy, 10/10, 50 results; RSS degraded, 2/4 feeds succeeded; 60 raw observations, 47 submitted candidates, 24,303 prompt bytes. One gemini-3.8-flash dispatch lasted 75.331s, ended timeout/transport_ambiguous, correctly no retry. Polished degraded email: one attempt, accepted.

- Reconciled five authoritative documents before latency design. Older entries below are historical evidence, not current release status. The measured timeout does not prove whether queueing, input, thinking or output generation dominated.
- Designed optimized synchronous Gemini: max 24 analysis candidates, deterministic source/query/feed/host diversity, <=12 KiB compact prompt and documented low thinking. Full-pool fallback unchanged; background and second-model fallback deferred. Bounded optional 0008 JSON telemetry extension, no new migration;3–5 natural cycles for later validation. New 13-item roadmap recorded. Public official documentation was read; no inference/provider operation performed.
- Documentation self-review/scoped whitespace and preservation checks only; runtime tests not run (docs-only). Design awaits human review; no implementation plan.
- Architecture/docs only on codex/gemini-latency-reliability-design; no runtime, provider, D1, migration, secret, deployment, push or merge action.

## 2026-10-22 — Gemini Reliability V2 implementation ready for review

- Implemented the approved closed V2 failure contract, durable D1 cycle/attempt telemetry, atomic accounting settlement, and bounded same-model retry policy: reviewed proven-zero 503 may reach three total dispatches; 429, timeout, ambiguity, malformed/semantic and accounting failures do not retry.
- Added failure-safe scheduled checkpoints/final outcomes, the approved degraded/status email design, and a deterministic bounded snippet cleaner while preserving one final email attempt, deterministic fallback, replay, discovery, quota and X-disabled behavior.
- Added unapplied migration `0008_monitoring_cycle_observability.sql`, marked **MIGRATION_READY_FOR_HUMAN_APPROVAL**. Disposable SQLite/local Workerd migration and restart evidence passed; no application or production D1 was queried or changed.
- Offline evidence passed: focused V2 254/254, Task 8 acceptance 23/23, Workerd regression, full suite 690/690, build, Worker typecheck, Wrangler dry-run, bundle audit and `git diff --check`.
- Implementation branch only: no provider call, monitoring cycle, production migration/D1 mutation, deployment, push, PR or merge. Production facts remain unchanged and release still requires independent review plus explicit human authorization.

## 2026-10-22 — Gemini Reliability V2 architecture and production actualization

- Architecture/docs only from main `0df2c2399c76b4c7c518119b6a8511a300ef9aee`, branch `codex/gemini-reliability-v2-design`. Added V2 spec; no implementation plan or runtime changes.
- Human production handoff supersedes prior review-pending deployment status: Worker `6129de15-115c-4f61-9a3b-488d26baf301`, deployment `77fbd332-da4a-4862-9608-78cb963883f9`. Natural 2026-10-22 degraded email: four raw fresh stories, zero replay, one acceptance, no resend/crash. Daily delivery guarantee COMPLETED / NATURALLY VALIDATED.
- Rows29/30 confirmed_zero with safe separate accounting prove deployed retry only partially: exact 429/503 is unknown, final summary not durable. Outage telemetry not fully naturally validated; low-score/timeout fallback not exercised.
- Designed conservative closed classification, max 3 only for proven-zero 503, bounded exponential jitter/shared time budget, additive D1 cycle/attempt evidence with atomic zero outcome and human migration gate. Current 429 evidence cannot prove a transient window. No quota changes.
- Priority2 reuses existing email design system and safely cleaned snippets. Rewrote exact ten-item roadmap and preserved/expanded the permanent five-document actualization checkpoint. Older entries below remain historical, not current release status.
- Validation: scoped documentation consistency and whitespace checks; runtime tests not run (documentation-only). Unrelated untracked design preserved byte-identically. No monitoring, provider, D1, migration, deployment, push or merge. Design awaits human review before implementation planning.

## 2026-10-21 — Daily digest reliability review corrections

- Preserved ineligible replay records as grouped alias/history evidence while excluding them from delivery representation, closing the notified-alias resend gap.
- Relabelled an otherwise-empty status digest as `discovery_unavailable` only when the existing Brave/RSS source-health contract reports a full operational outage.
- Added focused regressions for both Analyst blockers; provider, quota, retry, acquisition, replay eligibility and one-email behavior remain unchanged.
- No deployment, provider call, monitoring cycle, migration, D1 mutation, push, PR or merge occurred.

## 2026-10-21 — Daily digest reliability ready for review

- Added one final scheduled digest attempt across normal analyzed stories, deterministic degraded raw highlights and truthful status-only outcomes, retaining replay/no-resend and low-relevance behavior.
- Added one same-model retry only after reviewed 429/503 evidence durably settles `confirmed_zero`; the retry uses a separate reservation, 1000–1500 ms bounded backoff and the original shared 90-second deadline. Timeout and uncertain outcomes never retry.
- Added bounded allowlisted delivery/retry telemetry and preserved one-email, four-story, source, quota, accounting and privacy invariants.
- No deployment, provider call, monitoring cycle, migration, D1 mutation, push, PR or merge occurred.


## 2026-10-21 — Daily digest reliability architecture

- Documentation/design only; baseline `4fad7003c6619aa1fdee2b27c0f9cae219a9aa60`, branch `codex/daily-digest-reliability-design`.
- Designed one final normal/degraded/status email attempt; deterministic raw fallback preserves source/history safety and does not fabricate analysis. Proposed a later one-retry exception only after proven durable confirmed-zero 429/503, with separate accounting and a shared 90-second budget.
- Reordered backlog/plan to reliability first and retained the permanent actualization checkpoint. Current source/Worker facts come from the human handoff; new outage telemetry is deployed, not naturally validated. Earlier tracker priorities below are historical.
- Checks: documentation consistency/whitespace and scoped diff inspection; runtime tests not run (no runtime change). Preserved unrelated untracked files. No provider, monitoring, deployment, D1, migration, push or merge action. Design awaits human review; implementation and release are not performed.

## 2026-10-20 — Multi-source discovery outage signaling ready for review

- Added bounded scheduled Batch health states for Brave and RSS plus an explicit outage flag only when both operational sources are unavailable.
- Kept Brave quota denial distinct as `quota_blocked`; partial source failures are degraded, and successful empty acquisition is healthy rather than an outage.
- Preserved shared discovery, replay, Gemini/accounting, selection, and delivery behavior. No deployment, provider call, migration, D1 mutation, push, PR, or merge occurred.

## 2026-10-20 — Bounded Gemini provider-failure observability ready for review

- Added closed Batch telemetry for reviewed confirmed-zero Gemini failures: `resource_exhausted_429` and `unavailable_503`.
- Classification originates only at the existing structured-evidence/accounting boundary and is independently allowlisted by scheduled serialization; arbitrary provider content is not copied into metrics or logs.
- Preserved accounting, dispatch, retry/fallback, timeout, quota, Brave/RSS, replay, selection, and email behavior. No deployment, provider call, migration, D1 mutation, push, PR, or merge occurred.

## 2026-10-20 — Production documentation reconciled

- Updated governance/project tracking to the deployed source `f81d6ac0d24baa843e9140a20a1ff00e8f535377` and current scheduled Batch architecture.
- Marked P5 and RSS production work DONE, recorded the two proven RSS feeds and two bounded `body_limit` follow-ups, and set Threads as the next discovery-source task.
- Documented Batch-selected 1–10 delivery, the `It could be relevant` label below 7, exact Batch replay provenance, and legacy low-score replay exclusion.
- Clarified that X is disabled/deprecated with zero production dependency and unapplied migration `0004`, and that `runMonitoringCycle()` is retained but not scheduled in production.
- Review correction supersedes the historical P6/X Architect plan, distinguishes the pre-deployment `244862...` natural-cycle evidence from the later `f81d6ac...` deployment, and establishes a permanent tracker-actualization checkpoint before the next major roadmap item.
- Documentation only; no runtime, deployment, migration, D1, provider, monitoring, secret, or production mutation.

## 2026-10-10 — Gemini timeout admission ready for review

- Raised the end-to-end Gemini provider deadline to 90 seconds and made a timeout stop further Gemini dispatches in its monitoring cycle without retry, fallback, or invented token accounting.
- Added one shared UTC-day admission policy for timeout ambiguity across preflight, D1, and local JSON. Historical timeout rows remain durable and count as requests; protected non-timeout unresolved states remain fail-closed.
- Added pending migration `0006`, bounded incomplete-timeout accounting diagnostics, exact row-19 and cross-midnight coverage, and disabled-X/no-0004 runtime coverage.
- No deployment, production migration, D1 mutation, provider call, X activation, or production merge occurred.

## 2026-10-09 — Gemini hardening integrated with P6 source

- Converged the accepted P6 source lineage with the already deployed Gemini ambiguity-accounting hotfix while retaining both `0004_x_discovery.sql` and `0005_gemini_ambiguity_accounting.sql`.
- Production remains on hotfix Worker version `6ad65e76-9728-4a2d-aece-15903028ad01`; `0005` is applied, `0004` is not applied, P6/X remains inactive, `usage_unknown=1`, and row 17 remains preserved as legacy accounting.
- This source-only integration does not deploy, migrate, recover Gemini usage, enable X, or call any provider.

## 2026-10-08 — P6 selected-account X integration ready for review

- Added the human-approved five-account immutable-ID registry and a disabled-by-default, bounded X timeline acquisition path with strict normalization, durable conservative usage/cursor/inbox state, and no retries or pagination.
- Added application-owned X provenance across D1/JSON/replay, visible digest attribution, unified four-slot selection, P4 fallback exclusion, and bounded secret-free scheduled metrics.
- Review correction preserves Brave article content while unioning first validated X provenance for same-story observations, and wires durable post-ID resolution for Brave-observed X status URLs without degrading ordinary Brave discovery.
- Final review correction rejects malformed or ambiguous edit aliases and makes seven-day expiry plus the 350-pending payload cap atomic with page/cursor commits in both D1 and local JSON persistence.
- Added unapplied migration `0004`; no credentials, paid credits, live provider request, production migration, Cloudflare/D1 mutation, deployment, P7 work, or production merge occurred.

## 2026-10-08 — Gemini ambiguity-accounting hotfix ready for review

- Added explicit UTC accounting windows and durable `legacy`, `reserved`, `exact`, `confirmed_zero`, `transport_ambiguous`, and retired states without inventing token usage.
- Added D1-enforced single unresolved ownership, atomic admission checks, exact identity settlement, crash-safe blocking, and provider-free retirement after all active windows expire.
- Added migration `0005`, offline lineage evidence, and an incident-specific row-17 runbook whose only eventual mutation is the separately authorized legacy latch clear after `2026-11-01T00:00:00Z`.
- Preserved model ordering, retries/fallbacks, quotas, replay, Brave, Resend, Cron, and health-only HTTP behavior. P6/X is absent from this deployable production-based branch. No production action or provider call occurred.
- Analyst fixup added exact operator reconciliation for stranded reservations and durable interval accounting across final dispatch, retry, and fallback boundary crossings; no heuristic margin or guessed usage is used.

## 2026-10-07 — P5 Discovery Reliability ready for review

- Added the approved ten-query configuration: five interleaved targeted official-source queries and five broad AI/developer-topic queries, all using Brave weekly freshness for monitoring.
- Added a deterministic, bounded official-source pre-analysis opportunity alongside P3's existing Codex/Claude Code priority without changing relevance, trust, replay, quotas, provider behavior, or production configuration.
- No provider call, deployment, Cloudflare/configuration/secret change, D1 migration, or production merge occurred.

## 2026-10-06 — Gemini multi-model fallback ready for review

- Added a reviewed three-model, forward-only Gemini fallback with unchanged per-model 503 retries and conservative model-specific 429 classification.
- Added pre-dispatch exact-model usage reservation/settlement, nullable historical model attribution, migration `0003`, and cycle/provider-attempt observability.
- Preserved global usage limits, four logical analyses, replay's zero-Gemini behavior, Brave/Resend behavior, secrets, Cron, and production configuration. No provider call, migration application, deployment, or production merge occurred.

## 2026-10-06 — Proposal 1 bounded notification replay ready for review

- Added a 72-hour, activation-cutoff-protected, 100-row bounded lookup for analyzed but unnotified discoveries, using existing JSON/D1 discovery data without a migration.
- Fresh and replay candidates now share normalized identity, P3 ordering, the four-story digest cap, P4's current exact-host trust check, and ordinary notification history.
- Added aggregate secret-free replay observability. No provider limits, Cron, secrets, deployment, provider calls, P5, or production merge changed.

## 2026-09-20 — GOV-001 completed

- GOV-001 revision 2 was independently reviewed: Analyst result `PASS` at checkpoint `5137631f44f8888fd4690cad368592110bb396c1`.
- Architect decision: `ACCEPT`; cycle transitioned REVIEW → COMPLETE.
- No production behavior, Cloudflare/Cron/provider-limit, deployment, provider-call, or merge-to-`main` changes occurred.
- Recurring automation remains inactive.

## 2026-09-20 — GOV-001 revision 2 governance correction

- Corrected the valid plan-status declaration and added consistent `BLOCKED` semantics.
- Captured revision-1 Builder handoff evidence and preserved the separate revision-1 Analyst checkpoint/result.
- Recorded the human clarification that the empty unrelated `Без назви.md` was intentionally deleted and requires no preservation or recreation.
- Completed the Builder side of revision 2 at REVIEW; revision-2 Analyst and Architect decisions remain pending.
- No production behavior, Cloudflare/Cron, provider-limit, deployment, provider-call, merge, or automation changes occurred, per the Builder/human handoff evidence.

## 2026-09-20 — Permanent handoff protocol (GOV-001)

- Defined the Human → Architect → Builder → Analyst → Architect → Human handoff protocol and role-owned state machines.
- Established `self-improvement` as the experimental working branch; `main` remains production and human merge authority remains final.
- No production behavior changed, no deployment/provider call occurred, and no automation loop was activated.

## 2026-09-20 — Shared governance and memory bootstrap

- Created the shared governance/memory system: AGENTS.md, PROJECT_STATE.md, ARCHITECT.md, BUILDER.md, ANALYST.md, ARCHITECT_PLAN.md, ANALYST_REVIEW.md, DAILY_SUMMARY.md, and this CHANGELOG.md.
- Recorded the human-provided production baseline and locally inspected repository evidence, with verification provenance.
- Established Architect planning, Builder implementation, independent Analyst review, and explicit human approval for protected actions and production merges.
- Initial plan: EMPTY; no implementation work approved. Initial review: NOT STARTED. No autonomous self-improvement cycle has run.
- No production code or behavior changed. No Cloudflare configuration or Cron changes.
- No Brave, Gemini, Resend, or OpenAI provider calls were made as project execution or validation.
- No deployment. No autonomous branch created yet. No commit created.
- Preserved the pre-existing untracked `Без назви.md` outside the bootstrap scope.
