# AI Agent Radar project state

## OpenAI Continuity V2 — Human-approved scope

The human owner approved local implementation of [OpenAI Continuity V2](OPENAI_CONTINUITY_DESIGN_V2.md) against GitHub main `cfdd56c81664932c530624910a8878cdfc8a1e18`. Approval covers the narrow historical-ambiguity OpenAI eligibility and potential API expenditure within the existing configured OpenAI quotas. Historical continuity remains disabled by default. Production deployment, enablement, migrations, manual dispatch and billing changes are separate gates. Row 87 and all accounting evidence are outside mutation scope.

## Current repository and release state — 2026-11-26

Local and GitHub `main` were verified at `6d6b4121e3075d8985d0dc2dd48983893e4b83b4`. The dated entries below preserve original evidence and status at each checkpoint. This section supersedes their earlier current-state labels.

### Published milestones

- **Brave Request Timeout + Bounded Response — merged and published.** Merge `9518c26d4224cf6c7d2e4ca1b6e4b8ba0d13e15b` includes the bounded transport, tests and v1 roadmap. The earlier Architect handoff records human-reported approval and CI verification.
- **Email Feedback + Preference Learning MVP — merged and published, activation pending.** Merge `8e0783bf4a9e1a41efc01c4efe498c8592ff6c8d` includes signed per-article controls, the confirmation/voting implementation and migration `0011_email_feedback.sql`. The earlier project-state record attests to independent approval and CI verification.
- **Feedback privacy and release compatibility preparation — merged and published.** Merge `6d6b4121e3075d8985d0dc2dd48983893e4b83b4` includes query-string redaction in source and local migration, disabled-mode and rollback-reader compatibility evidence. Merge ancestry was verified. A separate Analyst verdict and fresh CI results for this milestone were outside this verification.

### Newer local development line

The human report identifies `codex/v1-1-feedback` at `8fe4b79ff55dc38642be90867682648f83d7ec52`. That commit integrates feedback with the GitHub Actions Batch runner and authenticated D1 Gateway. The local branch and commit were verified and the commit is outside published `main` ancestry. Reported validation is **83/83 focused**, **1036/1036 offline**, and a complete synthetic feedback and daily digest cycle. These are implementation results from the human report, without a fresh test run or independent review here. Publication, merge and deployment of this local line have not been reported.

### Production and remaining release gates

The existing Cloudflare legacy scheduler remains the reported production digest path. The GitHub Actions Batch runner and D1 Gateway are a separate development line. The exact current Cloudflare Worker version, deployment and production migration ledger were outside this check. Feedback activation remains pending.

- Prove hosted Gateway compatibility with Workers Free CPU limits and resolve the large frozen-payload storage boundary.
- Verify the production migration ledger and obtain separate approval to apply `0011`.
- Configure the approved HTTPS feedback origin and signing secrets, then verify effective log redaction at all applicable sinks before issuing links.
- Confirm exclusive scheduler ownership for any cutover and preserve the legacy digest until that cutover is approved.

Claude Platform remains advisory. Worker version telemetry remains an optional future proposal pending separate approval. See the [backlog](../../backlog.md) and [plan](../../plan.md) for the active roadmap.

## 2026-11-12 — V1 release privacy and compatibility preparation ready for review

Email Feedback + Preference Learning is independently approved, merged, published and CI-verified on main `8e0783bf4a9e1a41efc01c4efe498c8592ff6c8d`; production activation remains separately gated. Local commit `e6a842e` on `feature/v1-release-preparation-privacy-compatibility` adds source-controlled `observability.redact_query_string: true` while retaining persistent sampled logs and disabled traces, plus focused release compatibility evidence. This source setting does not prove effective Cloudflare/export privacy; deployed configuration, every applicable external sink and a sanitized-canary check remain mandatory before activation.

Disabled feedback configuration remains health-only and performs no feedback-specific D1 access. Representative partial configurations fail before feedback side effects; complete synthetic configuration activates only the approved feedback routes and preserves canonical signing, one-email/provider limits and exact frozen recovery. Isolated installed-Wrangler evidence constructs the exact migration ledger through `0010`, preserves discovery and accepted-delivery data, identifies only `0011` as pending, excludes `0004` and a synthetic future migration, applies `0011`, verifies its tables/indexes/triggers and proves repeat apply/list are no-ops.

The current RSS reader accepts historical snapshots without diagnostics, historical v1 structure outcomes without subreason, all approved structural subreasons and both bounded unavailable markers, while rejecting corrupt fields, invalid subreason placement and oversize snapshots. Once extended RSS records exist, an older strict reader is not automatically rollback-safe. Status: **LOCAL IMPLEMENTATION / OFFLINE-TESTED / AWAITING INDEPENDENT ANALYST REVIEW / NOT PUSHED / NOT MERGED / NOT DEPLOYED / FEEDBACK INACTIVE**. Migration `0011` remains unapplied; no production D1, secret, monitoring, email or provider action occurred.

## 2026-11-12 — Email Feedback + Preference Learning MVP ready for independent review

The human-approved six-task design is implemented locally on `feature/email-feedback-preferences-mvp` from architecture checkpoint `df4c3daf7a85dcd0b0e83015acf6aff8ad19d0a6` and published-main baseline `9518c26d4224cf6c7d2e4ca1b6e4b8ba0d13e15b`. Newly prepared actual story cards receive Relevant and Not relevant actions in HTML and text; status-only messages do not. Thirty-day canonical HMAC capabilities are bound to immutable delivery/story/slot/rating identity, and raw tokens persist only in the already-required frozen payload. Feedback tables store digests.

Migration `0011_email_feedback.sql` adds immutable delivered-story bindings, current vote and bounded audit tables. New payload plus up to four bindings reserve atomically; voting requires an accepted delivery and exact payload/story/digest match. GET/HEAD are read-only; POST requires HTTPS, fixed configured origin, exact Origin, signed short-lived revision nonce and a bounded streamed form. Current votes feed a neutral-by-default 90-day/latest-400 profile with minimum five observations, net difference three and adjustment bounded to ±0.5; only equal-score, same-lane analyzed positions can move. No eligibility, score, provider, quota, replay, one-email or frozen-recovery rule changes.

Status: **LOCAL IMPLEMENTATION / AWAITING INDEPENDENT ANALYST REVIEW / NOT PUBLISHED / NOT MERGED / NOT DEPLOYED / NOT ACTIVATED**. `0011` is not applied. Exact production HTTPS origin, active/retiring signing-key provisioning, Cloudflare query-log/export privacy verification, compatible rollback proof, independent review, publication and release approval remain blocking production gates. No production D1, secret, monitoring, email or provider action occurred.

## 2026-11-11 — Brave request bounds ready for independent review

The human-approved Brave design and five-task TDD plan are implemented locally on `feature/radar-v1-roadmap-brave-bounds` from approved documentation commit `25e6cb7748245dab1320f95229685a9e5672212f` and main baseline `e97440a99d918e7df905e4b22f5560c9649d6620`. The transport now has one five-second deadline from dispatch through body/decode/parse, a 262,144-byte success cap, a 16,384-byte error cap, strict UTF-8/JSON/shape validation, manual unfollowed redirects, fixed content-free errors and best-effort non-blocking stream cancellation.

Quota admission, ten-query order, one request/query, no retries/pagination, successful-header usage accounting, five-position mapping, freshness, candidate selection and all downstream RSS/Gemini/Luna/email behavior remain unchanged. The known residual accounting boundary also remains: pre-header and non-success dispatches have no new reservation ledger, while any observed successful 2xx starts exactly one durable write before body acceptance and candidates remain blocked until it succeeds.

Offline evidence passes: focused Brave/usage/monitoring tests, Batch/Worker regressions, full and explicit-recursive test inventories (841/841 each), build, Worker typecheck, six loopback/local-D1 Workerd harnesses including the new actual five-second Brave proof, Wrangler dry-run, bundle/dependency audit and diff checks. Status is **IMPLEMENTED / OFFLINE-TESTED / AWAITING INDEPENDENT ANALYST REVIEW / NOT PUBLISHED / NOT MERGED / NOT DEPLOYED / NOT NATURALLY VALIDATED**. No provider, monitoring, email, production D1 or migration action occurred.

## 2026-11-11 — V1.0 roadmap reconciled; architecture only (historical handoff)

Current source baseline is `e97440a99d918e7df905e4b22f5560c9649d6620`, verified as local main and live GitHub main. The human supersedes the earlier 61-character transcription with protected SHA-256 `67ebe90fdda67d9312f952cb477d38e5c78fff69396f8e4bbbc6bc6405d09a66`; the actual file matches.

RSS Structural Subreasons: **INDEPENDENTLY APPROVED / MERGED / PUBLISHED / CI VERIFIED (human evidence) / NOT DEPLOYED / NOT NATURALLY VALIDATED**. The prior implementation/review-pending entries below are historical. Supplied November 11 evidence established RSS Diagnostic Persistence and email/accounting operation; production has not been queried in this task. Old production snapshots and pending-migration labels below must not be treated as current remote D1 inspection.

Authoritative v1.0 order: RSS compatible-reader release gate → Brave transport/body bounds → required high-priority Email Feedback + Preference Learning MVP → evidence-led RSS structural correction → cross-source event dedupe → bounded logs-only failure diagnostics → combined Workerd CI/nested-test/Node24-typings maintenance → final stabilization and seven natural daily cycles without unresolved critical delivery/accounting failure. See [plan](../../plan.md) and [backlog](../../backlog.md) for scope, deferred items and design links.

Three accepted Claude proposals are included from the human brief: bounded failure-cause diagnostics, nested test discovery, Node24 typings. Autopilot is advisory only. Threads activation, X, broad refactoring/limit restructuring, autonomous upgrades, advanced preference optimization and telemetry-degraded continuity are outside the critical path.

This was the pre-implementation stage. The Brave Builder task is now complete locally as recorded above. Feedback still requires explicit public-route/security, D1 migration selection/application, secret and signed-link frozen-payload retention decisions. Existing health-only HTTP and all production safeguards remain authoritative until a separately approved release.

## 2026-11-11 — RSS structural subreasons ready for independent review

The human-approved five-task RSS Structural Subreasons design is implemented locally on `feature/rss-structural-subreasons` from baseline `d9573439542421b65d1a6d807c97f724c3b7252e`. The existing persisted `reason: "structure"` outcome may now carry one optional exact allowlisted parser-predicate code; historical v1 snapshots without the field remain valid, while unknown, malformed, non-structure, expanded, or private-text values fail closed or are omitted at the optional producer boundary.

Parser acceptance, failure precedence, feeds, request count, timeout/body/XML limits, sequential acquisition, candidate behavior, Gemini/Luna accounting, email delivery, Cron, bindings, and schemas are unchanged. Malformed XML remains `parse`; the oversized irrelevant-content case remains rejected as `structure/text_limit`. Focused tests pass 134/134, full tests pass 821/821, and build, Worker typecheck, RSS/Gemini/email Workerd harnesses, real local Workerd/D1 restart/readback, Wrangler dry-run/bundle audit, and diff checks pass.

Status is **IMPLEMENTED / OFFLINE-TESTED / AWAITING INDEPENDENT ANALYST REVIEW / NOT MERGED / NOT PUBLISHED / NOT DEPLOYED / NOT NATURALLY VALIDATED**. The optional v1 field is backward-readable by the new code, but an older strict exact-key production reader may reject an extended record; a future release must therefore retain a compatible-reader rollback version. No migration or production/provider action occurred.

## 2026-11-10 — RSS diagnostic persistence Analyst corrections ready for re-review

Initial independent review returned `AI_RADAR_RSS_DIAGNOSTICS_CHANGES_REQUIRED`. The correction now rejects any persisted snapshot whose non-null root `rssHealth` contradicts a recorded nested diagnostic health; omission markers and root-null partial/error snapshots remain valid. Real local D1 and Workerd restart/readback tests prove contradictory persisted JSON cannot bypass the strict adapter parser.

Final snapshot creation now passes every diagnostic omission through the same cycle-scoped one-shot warning reporter. Current maximum valid snapshot shape has more than the complete 1,024-byte RSS diagnostic envelope plus key overhead available under the unchanged 8,192-byte cap, proving `snapshot_budget` is presently latent; its closed warning reason is nevertheless one-shot tested at the final snapshot boundary. Focused tests pass 123/123; full tests pass 810/810; RSS, Gemini/RSS telemetry and email Workerd harnesses, build, Worker typecheck, Wrangler dry-run and diff checks pass. Status remains **LOCAL / UNMERGED / UNPUBLISHED / UNDEPLOYED / AWAITING FOCUSED INDEPENDENT RE-REVIEW**. No production action occurred.

## 2026-11-10 — RSS diagnostic persistence ready for independent review

The human-approved five-task design is implemented locally on `feature/rss-diagnostic-persistence` from baseline `7b47919e9527dc7a52d4c50b161f39dd067ec7ad`. The optional versioned `CycleSnapshotV1.rssDiagnostics` contract retains only approved feed IDs, allowlisted outcomes, optional validated HTTP status, bounded elapsed time, aggregate health/counts, or the bounded `invalid_metrics` / `snapshot_budget` omission marker. Per-field evidence is capped at 1,024 bytes inside the unchanged 8,192-byte cycle snapshot.

Collection candidates, provider behavior, email delivery, quotas, Cron, bindings, and schemas are unchanged. Invalid optional diagnostics preserve a valid cycle while genuine snapshot/D1 integrity failures retain existing fail-closed behavior. Local Workerd/D1 evidence proves source/final replacement, restart/readback, legacy-row compatibility, and strict corrupt-row rejection. Focused tests pass 121/121; full tests pass 808/808; build, Worker typecheck, RSS/Gemini/email Workerd harnesses, Wrangler dry-run, and diff checks pass. Status is **IMPLEMENTED / OFFLINE-TESTED / AWAITING INDEPENDENT ANALYST REVIEW / NOT MERGED / NOT PUBLISHED / NOT DEPLOYED / NOT NATURALLY VALIDATED**. No migration, production D1, monitoring, provider, email, push, or deployment action occurred.

## 2026-11-09 — D1 safeguard verification correction ready for review

The Analyst accepted the migration allowlist but demonstrated that an empty local database is not production-shaped: `0007_row22_exact_recovery.sql` intentionally fails without its exact historical row-22 precondition. The 2026-11-06 Builder application narrative below is therefore classified as exploratory execution evidence rather than reproducible committed regression coverage.

The correction adds a real installed-Wrangler test with temporary configuration and isolated local persistence. It applies approved migrations through `0006`, inserts the exact historical row 22 plus an unchanged-data sentinel, applies `0007` through `0009`, proves `0010` is the only pending allowlisted migration, applies `0010`, inspects the actual `d1_migrations` history and email-ledger objects, verifies the sentinel, excludes `0004`/X objects and synthetic `0011`, and proves repeat application is a no-op. Focused migration tests pass 5/5; the full suite passes 802/802. Status is **CORRECTED / OFFLINE-TESTED / AWAITING FOCUSED INDEPENDENT REVIEW**, not production-approved. No production D1, deployment, provider, monitoring, or GitHub action occurred.

## 2026-11-06 — Local email-delivery merge and D1 release safeguard

**Source-control authority:** Idempotent Email Delivery is independently Analyst-approved and locally merged into `main` at `06dd71b82fc72fe9b2cc717c725fd79840149ee4`; local merge verification passed 800/800 tests. GitHub publication is not authorized. Migration `0010_email_delivery_ledger.sql` remains unapplied, production is unchanged, and no provider or monitoring action accompanied the merge.

**Release safeguard:** the D1 binding now has an explicit migration allowlist for `0001`, `0002`, `0003`, and `0005` through `0010`. It excludes intentionally unapplied `0004_x_discovery.sql` and excludes future migrations until their names are explicitly reviewed and added. Isolated local Wrangler proof selected and applied the approved sequence through `0010`, preserved seeded data, omitted both `0004` and a synthetic future migration, and reported no migrations on repeat. This safeguard is local and awaiting independent Analyst review; no remote D1 migration or deployment occurred. The next roadmap item remains Brave Request Timeout + Bounded Response.

## 2026-11-06 — Final payload-conflict concurrency correction ready for re-review

**Source-control status only:** commit `37293147ef38b8d4cc77d205881d7e04c02341e2` on `codex/idempotent-email-delivery-implementation` closes the two remaining payload-conflict races. A genuine provider conflict tied to the exact durable pending slot and frozen payload can atomically establish the hold after claim reclamation, while unadmitted tokens fail closed. Once established, the same conditional storage boundary prevents a stale accepted outcome from clearing the hold; ordinary non-conflict late acceptance and ambiguity recovery remain unchanged.

RED reproduced both defects in the real local D1 adapter. GREEN passed focused 133/133, full 800/800, build, Worker typecheck, and the email Workerd/D1 restart harness. The Workerd proof includes reclaimed-owner fencing, unchanged one-slot evidence, zero recovery transport calls, late-acceptance rejection, and restart persistence; the existing 24 uncertainty cases were not redesigned. Migration `0010` is unchanged and unapplied. No push, merge, deployment, provider call, monitoring run, production D1 mutation, or other production action occurred. Status remains **IMPLEMENTED / OFFLINE-TESTED / AWAITING FOCUSED INDEPENDENT ANALYST RE-REVIEW**.

## 2026-11-06 — Idempotent Email Delivery Analyst corrections ready for re-review

**Source-control status only:** the two IMPORTANT findings against reviewed commit `6bd81ad250eeccae60c46959d9473585de8883af` are corrected in commit `bd80a8d6b0123b2938ddec9956d6a849abb0cbf1` on `codex/idempotent-email-delivery-implementation`. A durable `payload_conflict` can no longer be reclaimed or admitted for another dispatch, including after restart/concurrency; ordinary non-conflict ambiguity remains recoverable.

The local Workerd harness now proves provider acceptance followed by a Worker crash before accepted-state persistence, exact same-key/body replay without a second provider-created email, committed accepted-state response loss, restart repair of accepted notification history with zero new provider calls, payload-conflict restart blocking, provider key expiry, and the separate intent-before-fetch crash boundary. It also runs 24 adapter cases over real local Workerd D1 for reservation, claim, dispatch admission, ambiguous outcome, accepted/provider-ID outcome, and notification reconciliation: not committed vs committed-response-lost, each with readable vs unavailable authoritative reread. The injected D1 API-boundary loss is a faithful local-runtime adapter test; it does not claim to reproduce Cloudflare's remote network transport itself.

Verification passed: focused 130/130, full 797/797, build, Worker typecheck, email/Gemini/OpenAI/RSS/Threads Workerd harnesses, Wrangler dry-run bundle audit, diff and scoped secret checks. Migration `0010` remains unapplied; no push, merge, deployment, provider call, production D1 mutation, or monitoring action occurred. Status remains **IMPLEMENTED / OFFLINE-TESTED / AWAITING INDEPENDENT ANALYST RE-REVIEW**.

## 2026-11-06 — Idempotent Email Delivery ready for independent review

**Source-control status only:** Idempotent Email Delivery is implemented and offline-tested on its feature branch, awaiting independent Analyst review. It adds migration `0010_email_delivery_ledger.sql`, a durable scheduled-email ledger, frozen Resend request identity/body recovery, fenced bounded dispatch admission, accepted-history reconciliation, bounded telemetry, and a loopback-only Workerd recovery harness. Verification passed: focused 59/59, full 794/794, build, Worker typecheck, all required Workerd regressions, Wrangler dry-run bundle audit and diff check.

Production remains unchanged. Migration0010 is not applied; the branch is not merged or deployed; no provider or natural monitoring action occurred. A future authorized release must use an untouched logical UTC day outside old in-flight invocations, preserve the same Resend account/recipient, fail closed if the ledger is unavailable, never clear stale ambiguity, and retain only ledger-aware rollback versions after activation. Next implementation work remains Brave Request Timeout + Bounded Response, but has not started.

## 2026-10-27 — Threads activation deferred; engineering roadmap unblocked

**THREADS = IMPLEMENTED / OFFLINE-TESTED / PRODUCTION ACTIVATION DEFERRED / EXTERNALLY BLOCKED BY META BUSINESS REQUIREMENTS.** The merged official Threads implementation and its offline/review evidence remain valid and do not require reimplementation. The tester account demonstrated `threads_basic`, `threads_keyword_search`, Meta OAuth, and retrieval of the public tester post; the reviewer website and App Review screencast were completed. None of that establishes approval for public cross-user production search.

The human has paused Meta Business Portfolio/domain/website/verification and public-search App Review work. Production Threads gates remain disabled; no production token or activation is recorded. Threads activation plus Brave + RSS + Threads production proof move to a parallel deferred/external-gate track. Brave + RSS remain the usable discovery sources, and the active roadmap continues with Idempotent Email Delivery. That design remains **DESIGN READY / AWAITING HUMAN APPROVAL**; no implementation plan, SQL, or runtime implementation is claimed.

Resume Threads from activation/release—not implementation—only after the prerequisite checklist in `backlog.md` and `plan.md` is satisfied. In particular, `THREADS_PUBLIC_SEARCH_APPROVED=true` requires actual Meta approval and must not be inferred from tester-mode success or App Review submission. No runtime, production, provider, D1, credential, or Cloudflare action accompanies this documentation decision.

## 2026-10-26 — Threads discovery merged to main; production unchanged

**THREADS DISCOVERY = MERGED TO MAIN / OFFLINE-TESTED / INDEPENDENTLY REVIEWED / NOT CONFIGURED / NOT DEPLOYED.** PR #37 merged reviewed head `e8ee22d6ac389b48eb19882653ad42e49122dd30` through normal merge commit `032a24f7eb5cd10469250d9e5e37646619ed3736` at `2026-10-26T08:05:04Z`. CI run `40288463290` (`validate`) succeeded. Final evidence: 763/763 tests plus passing build, Worker typecheck, Workerd, Wrangler dry-run, and bundle audit. Independent review returned `FINAL_APPROVE`; the remote implementation branch was deleted, leaving `origin/main` and `origin/self-improvement`.

The merged source adds the disabled-by-default, public-approval-gated official Threads keyword collector: three bounded queries and at most 15 observations, strict timestamp validation, bounded source isolation, deterministic 12/6/6 Brave/RSS/Threads retention, and the existing shared one-analyzer/one-email pipeline. It adds no migration and does not activate X or `0004_x_discovery.sql`.

Production remains unchanged at source `bd2a3220611e5992b226e6cf7c0f9ec0b92c18ac`, Worker `6a1dcef4-e5cc-414a-aa89-6bf194fa5b60`, deployment `f0dbb968-a9b0-4719-9614-035571b1e917`, with 100% traffic and Cron `0 8 * * *`. Threads is absent from that deployed source and has no production feature/public-approval configuration or secret. Remaining gates are Meta app/public keyword-search approval, secure production token preparation, production configuration, an inspected undeployed version, explicit deployment approval, natural validation, and combined Brave + RSS + Threads proof. That proof is first in roadmap order but blocked on activation; Idempotent Email Delivery is the next immediately actionable engineering item.

## 2026-10-25 — Cross-provider analyzer failover production deployment

Cross-provider analyzer failover is **DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION**. The existing Worker version `6a1dcef4-e5cc-414a-aa89-6bf194fa5b60`, annotated with source `bd2a3220611e5992b226e6cf7c0f9ec0b92c18ac`, was promoted to 100% traffic as deployment `f0dbb968-a9b0-4719-9614-035571b1e917` at `2026-10-25T08:31:00.482237Z`. The prior version is no longer active. This was a version promotion only: no Worker build or upload occurred.

Production D1 `9fb545e2-2f43-4922-8b21-2d79a8de9556` retains applied migration `0009_openai_fallback_usage.sql`; `0004_x_discovery.sql` remains intentionally unapplied. The deployed version binds `OPENAI_API_KEY` without recording its value. The final pre-promotion accounting read found zero `openai_fallback_usage` rows and zero recorded OpenAI dispatches. Cron remains `0 8 * * *`; the provider-free health endpoint returned exactly `AI Agent Radar worker ready`. No monitoring/Cron invocation or provider call was made, so the new failover path has not yet been naturally exercised. Gemini Reliability V2 and RSS BODY_LIMIT retain their prior status; X remains disabled. Older entries below remain historical point-in-time records.

## 2026-10-24 — Cross-provider analyzer failover implementation checkpoint

Cross-provider analyzer failover is **IMPLEMENTED / OFFLINE-TESTED / AWAITING RE-REVIEW**, not deployed. Source now permits one synchronous native-fetch `gpt-6-luna` attempt only after all three Gemini V2 attempts are durably `unavailable_503` and `confirmed_zero`, D1 grants the single reservation, configured OpenAI request/token limits pass, and the shared cycle-time gate remains safe. The review correction allowlists the known-safe Responses reasoning auxiliary while requiring exactly one assistant `output_text`, and publishes OpenAI analyzer success only after the strict shared result validator passes. Validation failures retain exact provider accounting, report bounded `invalid_response`/no final analyzer, and use the unchanged degraded fallback and one-email finalizer.

Migration `0009_openai_fallback_usage.sql` is present and **UNAPPLIED**. `OPENAI_API_KEY` is **NOT PROVISIONED**. Production remains source `a1024cb72b1e08c7433e0f954da81f6283f106d3`, Worker `6304ec6a-1fe0-425f-9e0c-3ebd7ba760fa`, deployment `cf8b0acd-1451-4706-b3c4-2040fbf1a60d`; no production query or mutation was performed by this implementation. The optional bounded analyzer-failover snapshot extension requires a compatible-reader rollback check before release. Natural cap/failover evidence is pending a separately authorized release. Older dated entries below are historical where superseded.

## 2026-10-24 — Failover design approved and implementation planned

**CROSS-PROVIDER ANALYZER FAILOVER = DESIGN APPROVED / PLANNED / NOT IMPLEMENTED.** Human approved Gemini → one GPT-6 Luna → existing degraded delivery, with low reasoning, max_output_tokens=12,288 (including reasoning), and a pessimistic12,288+12,288=24,576 spending reservation. This is not a byte-to-token equivalence. [Finalized design](../superpowers/specs/2026-10-24-cross-provider-analyzer-failover-design.md); [five-task TDD implementation plan](../superpowers/plans/2026-10-24-cross-provider-analyzer-failover.md). Structured JSON shape supplements the authoritative shared Batch validator. Proposed0009 accounting migration is specified only in Markdown, not created/applied.

Failover remains the next active build item before Threads. Gemini Latency remains **DEPLOYED / NATURAL VALIDATION CYCLE 1 MIXED**; RSS BODY_LIMIT remains **DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION**. Production remains `a1024cb72b1e08c7433e0f954da81f6283f106d3`, Worker `6304ec6a-1fe0-425f-9e0c-3ebd7ba760fa`, deployment `cf8b0acd-1451-4706-b3c4-2040fbf1a60d`. Observation continues in parallel; no new natural evidence is claimed.

Documentation-only checkpoint: no runtime/test execution, migration creation/application, D1 access, provider inference/feed calls, credentials, push or deployment. Protected untracked SHA remains `67ebe90fdda67d9312f952cb477d38e5c78fff69396f8e4bbbc6bc6405d09a66`. Plan approval and later release permissions remain separate. Earlier dated design-only entries are historical; the actualization checkpoint remains in force.

## 2026-10-24 — Cross-provider analyzer failover designed

[Cross-provider design](../superpowers/specs/2026-10-24-cross-provider-analyzer-failover-design.md) is **DESIGNED / AWAITING HUMAN REVIEW**, next active build item before Threads. No implementation plan yet. Proposed Gemini → one GPT-6 Luna attempt → existing degraded finalizer requires all three Gemini503 attempts durably confirmed_zero, sufficient shared time and D1-backed OpenAI quota admission. Proposed new accounting migration is not created/applied; production zero-OpenAI policy is not activated or silently rewritten.

Local main baseline `aaa0543ab1b37f4e64a52231136d9787d8845ca5` preserved on design branch `codex/cross-provider-analyzer-failover-design`. Production source remains `a1024cb72b1e08c7433e0f954da81f6283f106d3`, Worker `6304ec6a-1fe0-425f-9e0c-3ebd7ba760fa`, deployment `cf8b0acd-1451-4706-b3c4-2040fbf1a60d`. Gemini: **DEPLOYED / NATURAL VALIDATION CYCLE 1 MIXED**; RSS: **DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION**. Natural validation continues in parallel, with source attribution. 0004 stays unapplied.

Read-only source inspection and official OpenAI documentation informed the design. No runtime tests were run for documentation-only work. No implementation, provider inference/feed call, D1 access, migration, secret change, push or deployment occurred. Protected untracked design stays excluded and byte-identical at `67ebe90fdda67d9312f952cb477d38e5c78fff69396f8e4bbbc6bc6405d09a66`. Backlog/Plan Actualization Checkpoint retained; historical entries below are not new verification claims.

## 2026-10-24 — RSS BODY_LIMIT production release

Production now runs exact source `a1024cb72b1e08c7433e0f954da81f6283f106d3`, Worker version `6304ec6a-1fe0-425f-9e0c-3ebd7ba760fa`, deployment `cf8b0acd-1451-4706-b3c4-2040fbf1a60d`, created `2026-10-24T08:19:22.895645Z`, with 100% traffic. Source annotation, Cron `0 8 * * *`, D1 binding `DB` to `9fb545e2-2f43-4922-8b21-2d79a8de9556`, and exact health response `AI Agent Radar worker ready` were verified. No migration or D1 mutation occurred; `0004_x_discovery.sql` remains intentionally unapplied.

**RSS BODY_LIMIT Reliability = DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION.** The deployed limit is 1 MiB; all other reviewed RSS safeguards remain unchanged. **Gemini Latency Reliability = DEPLOYED / NATURAL VALIDATION CYCLE 1 MIXED.** Cycle 1 ran on preceding source `223a1b90b9d64483b47717bd02a9d9c334fd3e0d`: 24 submitted candidates, 11,191 prompt bytes, low thinking, three reviewed `unavailable_503` attempts settled `confirmed_zero`, no timeout or ambiguity, one degraded email accepted, and 55.441-second runtime. Successful-Gemini latency is not yet naturally validated. Subsequent evidence must identify the new source boundary. No manual monitoring, provider, or RSS call occurred during release.

This section is current production authority; older entries below remain historical point-in-time records.

## 2026-10-23 — RSS BODY_LIMIT reliability implementation

**RSS BODY_LIMIT RELIABILITY = IMPLEMENTED / OFFLINE-TESTED / AWAITING INDEPENDENT REVIEW.** The feature branch changes only global RSS `bodyBytes` from `262144` to `1048576`; complete-document XML validation, sequential feeds, and every other acquisition/parser limit remain unchanged. Production remains on the deployed `262144`-byte source until a later explicit release approval.

[Design amendment](../superpowers/specs/2026-10-23-rss-body-limit-reliability-design.md) and [TDD plan](../superpowers/plans/2026-10-23-rss-body-limit-reliability.md) are implemented with exact-boundary, streaming, cancellation, full-document, structure, and isolation tests plus a local Workerd sequential safety gate. Focused Node RSS tests passed 23/23; focused RSS/Batch/Worker tests passed 82/82; the full suite passed 713/713; build, Worker typecheck, Workerd, and Wrangler dry-run gates passed. No new migration.

Local docs-only main baseline353c718a146252be47a2d6fbf926fdfbf3e81598 is preserved as the parent of branch codex/rss-body-limit-reliability. Production remains source223a1b90b9d64483b47717bd02a9d9c334fd3e0d, Worker b8f02106-f558-43a2-a428-529b2051512f, deployment44a6b945-07ba-4154-877a-433949ce4e5f. **Gemini Latency Reliability = DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION.**

**Release hold:** no RSS deployment2026-10-23. First validate2026-10-24 natural Cron from exact deployed Gemini-only source223a1b90b9d64483b47717bd02a9d9c334fd3e0d; a later separate explicit human approval is required to deploy RSS. Building/testing/review and later authorized push/merge may precede that gate; merge alone is not deployment approval. Future Cron has not been claimed as completed.

Implementation and offline verification only; no feed/provider call, D1/migration action, push, PR, merge or deployment. Protected untracked design remains byte-identical and excluded. Permanent Backlog/Plan Actualization Checkpoint remains in force. Older entries below retain their historical context.

## Authority and verification provenance

This file is the durable source of truth for the production baseline, architecture, limits, safety rules, and approval boundaries. Update it only with verified evidence and the required authorization; distinguish intended changes from deployed facts.

Production source `223a1b90b9d64483b47717bd02a9d9c334fd3e0d`; Worker `b8f02106-f558-43a2-a428-529b2051512f`; deployment `44a6b945-07ba-4154-877a-433949ce4e5f` created `2026-10-23T18:01:16.307406Z`; production D1 `9fb545e2-2f43-4922-8b21-2d79a8de9556`. Post-release Wrangler metadata verified the source annotation, 100% traffic and unchanged D1 binding. Deployment output verified Cron `0 8 * * *`; the health endpoint returned exactly `AI Agent Radar worker ready`.

Daily email guarantee, durable cycle telemetry, durable attempt telemetry and degraded email redesign are **COMPLETED / NATURALLY VALIDATED** (styling is deployed). Gemini Reliability V2 is **DEPLOYED / PARTIALLY NATURALLY VALIDATED**: timeout/accounting/fallback paths exercised, deployed 503 retry path not naturally exercised. Migration `0008_monitoring_cycle_observability.sql` is **APPLIED**; `0004_x_discovery.sql` remains intentionally **UNAPPLIED**, X disabled.

Natural cycle scheduled `2026-10-23T08:00:49.466Z`, completed `2026-10-23T08:03:06.914Z`; reported runtime ~136.4s (scheduled-to-completed wall interval 137.448s; execution start was not supplied). Brave healthy, 10/10, 50 results; RSS degraded, 2/4 feeds succeeded; 60 raw observations, 47 submitted candidates, 24,303 prompt bytes. One gemini-3.8-flash dispatch lasted 75.331s, ended timeout/transport_ambiguous, correctly no retry. Polished degraded email: one attempt, accepted.

Gemini latency reliability is **DEPLOYED / AWAITING NATURAL PRODUCTION VALIDATION**. It deterministically selects at most 24 candidates from the unchanged bounded discovery pool, compacts the prompt to at most 12,288 bytes, uses scheduled low thinking, and records bounded optional latency evidence in the already-applied 0008 snapshot JSON. The full original pool and aliases remain authoritative for degraded fallback and no-resend evidence. No migration or D1 mutation accompanied deployment. No provider or monitoring call was manually invoked; the next 3 eligible natural Cron cycles, extendable to at most 5 scheduled cycles if inconclusive, are the authorized evidence window. No claim is made yet that latency improved, the timeout is fixed, or Gemini success rate changed.

The previously verified 2026-10-20 natural cycle ran earlier, from `2026-10-20T08:00:49.466Z` through `2026-10-20T08:01:22.310Z`, on source `244862880eb35300532cf75917d2936668d39409` and Worker version `eec530db-ffea-4a96-9d0e-73439610f923`. It completed 10/10 Brave searches; GitHub Changelog and Chrome for Developers RSS succeeded; OpenAI and Cloudflare AI reached `body_limit`; and five valid RSS candidates entered the shared pool. Gemini ended `provider_failed` with `confirmed_zero`, so no digest/email was produced. This cycle production-proved the RSS native-fetch receiver fix, not the later low-relevance deployment.

P5, Batch Gemini, and RSS discovery are production-proven. Migration `0004_x_discovery.sql` remains intentionally unapplied and X is disabled/deprecated with zero production dependency. The Gemini accounting incident is resolved: `usage_unknown=0`, rows 19 and 21 remain historical timeout ambiguity evidence, and row 22 is the exact-identity recovered `confirmed_zero` record.

Bootstrap date: 2026-09-20. The human-provided production handoff supplies the verified production checkpoint, deployed Worker version, and controlled-test discovery below. Local read-only inspection confirmed HEAD/history, Worker entry point, configured providers/limits, Cron, pre-analysis discovery deduplication, and relevance threshold. This bootstrap did not query Cloudflare, inspect live D1 data, or repeat the production test; deployment facts remain attributed to the handoff.

## Project and purpose

- Project: AI Agent Radar.
- Repository: `ai-agent-radar`.
- Autonomous monitoring discovers useful developments across AI/ML, AI agents and products, model releases, programming, IT/infrastructure, developer tools, and development workflows while preserving API, framework, SDK, MCP, open-source, major-update, and AI-industry coverage.
- Core analysis question: “What can someone learn or build because this exists?”

## Production architecture

```text
Cloudflare Cron
→ Cloudflare Worker
→ multi-query Brave Search + bounded RSS discovery
→ shared canonical URL/history deduplication
→ bounded pool (maximum 50 candidates / 32 KiB prompt)
→ normally one Gemini batch dispatch; at most three after reviewed 503 with durable confirmed-zero settlement
→ valid analyzed selections persist in D1; raw fallback does not fabricate analysis
→ normal / degraded / status-only finalizer (maximum four stories)
→ at most one Resend attempt
→ D1 notification history
```

- Worker entry point: `src/worker.ts`; Cloudflare configuration: `wrangler.jsonc`.
- Autonomous production schedule: `0 8 * * *` UTC, once daily at 08:00 UTC.
- Public HTTP fetch returns only `AI Agent Radar worker ready`.
- HTTP requests must never trigger monitoring. There is no manual monitoring endpoint.
- Each completed scheduled run emits a bounded durable D1 cycle/attempt record plus a supplementary structured, secret-free console summary with aggregate counts and bounded outcome status details. It excludes source URLs and content, redacts configured secret values and email addresses, and truncates error text.
- The current scheduled Batch path collects Brave/RSS and prepares the bounded shared pool before Gemini availability checking. Admission failure prevents Gemini dispatch; eligible replay remains available. The older pre-discovery preflight description belongs to the retained legacy path.
- Each cycle performs one bounded recent-discovery lookup so an analyzed but unnotified discovery can re-enter the shared digest without Brave rediscovery or Gemini re-analysis. Replay adds no provider request and does not create a second email.
- The scheduled Batch path records isolated Brave/RSS acquisition failures and preserves successful results; Brave quota denial stops further Brave requests. All-source failure is observable through source-health telemetry. Legacy all-search-failed exception behavior is not the scheduled Batch policy.
- No automatic full-cycle retries.
- The production Batch Gemini path performs normally one and at most three provider dispatches for the fresh batch after reviewed 503 with durable confirmed-zero settlement and can return at most four selected stories for the single digest. The current deployed source retains the low-relevance behavior introduced at `f81d6ac` and permits scores 1–10 and labels a selected score below 7 with `It could be relevant`; natural low-score delivery has not yet been demonstrated by the supplied evidence.
- `runMonitoringCycle()` is the retained legacy per-story path. It is not invoked by the production schedule and is not removed by this documentation reconciliation.

## Providers

- Search: Brave Search.
- Analysis: Google Gemini through the reviewed ordered pool `gemini-3.8-flash`, `gemini-3.6-flash`, and `gemini-3.5-flash-lite`. Runtime environment input cannot add, remove, or reorder models; `GEMINI_MODEL` is deprecated and ignored. The production scheduled Batch Gemini path uses `gemini-3.8-flash`, normally one dispatch, with at most two same-model retries only after reviewed 503 and durable confirmed_zero; no model fallback. One 90s envelope has a 75s Gemini cutoff; delays 1500–2000ms then3000–4000ms. 429, timeout, transport and accounting uncertainty never retry. The pool remains restricted to approved included Free Tier capacity; paid fallback is disabled.
- Email: Resend.
- Historical discovery integration: P6 X selected-account polling is implemented but disabled. Production activation is abandoned/deprecated; no X credential or migration activation is planned on the active roadmap.
- Discovery roadmap: Brave and RSS are active in production; Threads is merged but unconfigured and undeployed. Combined Brave + RSS + Threads proof is blocked on activation, while Idempotent Email Delivery is the next immediately actionable engineering item; see backlog.md.
- OpenAI: not used in the cloud production execution path. Local legacy tooling/dependencies do not authorize inclusion in the deployed Worker runtime.

## RSS production checkpoint

RSS discovery is implemented and deployed. The registry contains exactly four approved first-party feeds (OpenAI News, GitHub Changelog, Cloudflare AI, and Chrome for Developers) in fixed order. Collection remains bounded to five configured feeds, five item positions per feed, one request with no retry or redirect, a 5-second request-through-body deadline, and 256 KiB per feed. Failures are isolated from Brave and expose only bounded allowlisted telemetry. The Workerd native-fetch receiver issue is fixed by injecting a receiver-safe wrapper.

Brave and RSS observations enter the same canonical URL/history/notification deduplication path before deterministic interleaving into the 50-candidate, 32 KiB prompt. The scheduled path retains four stories and one email maximum; deployed V2 retry permits at most three same-model Gemini dispatches under its503 confirmed-zero gate. The implementation adds no D1 schema or migration, does not use X or migration `0004`, and does not add Threads behavior.

Production evidence from the natural 2026-10-20 cycle proved that GitHub Changelog and Chrome for Developers succeeded and valid RSS candidates entered the shared Gemini pool. OpenAI and Cloudflare AI reached the bounded `body_limit`; those feeds remain follow-up reliability work. This evidence does not claim all four feeds are fully healthy.

## Limits

Maximum per autonomous monitoring cycle:

- Brave: up to 10 requests (one per `MONITORING_QUERIES` entry; the quota guard stops the loop early if a daily/weekly/monthly limit is reached).
- Batch prompt: at most 50 submitted candidates and 32 KiB (`32,768` bytes).
- Gemini: normally one fresh-batch dispatch, at most three under the reviewed 503 confirmed-zero retry gate, returning at most four selected stories; known/duplicate URLs do not enter the submitted batch.
- Gemini provider attempts: three maximum for scheduled Batch, separate durable reservations/settlements and unchanged quota guards. Timeout/transport ambiguity never retries. Legacy multi-model retry is not scheduled authority. V2 max 3 is deployed.
- Resend: 1 email.
- OpenAI: current production remains 0 calls. The reviewed-but-not-deployed source permits at most one `gpt-6-luna` call only after the exact Gemini/D1/quota/timing failover gate; it adds no SDK retry or second OpenAI attempt.
- X: 0 calls. The implementation remains disabled and its production activation is deprecated.

Approved repository Brave request limits for P2:

- Daily: 10.
- Weekly: 100.
- Monthly: 350.

Cloudflare production uses the approved Brave limits: daily 10, weekly 100, monthly 350.

Configured Gemini request limits:

- Daily: 5.
- Weekly: 20.
- Monthly: 50.

Configured Gemini token limits:

- Daily: 10,000.
- Weekly: 30,000.
- Monthly: 100,000.

These are ceilings, not consumption targets. Provider quota changes require explicit human approval.

## Deduplication and relevance

- Discovery deduplication happens before Gemini.
- Known discovery: update `lastSeenAt`; no Gemini request.
- New discoveries may enter the single bounded Gemini batch; at most four validated stories are accepted for delivery.
- Notification identity: normalized URL + notification channel.
- A previously notified discovery must not generate another email.
- Scheduled Batch delivery accepts Gemini-selected stories with scores from 1–10. A selected score below 7 is delivered with `It could be relevant`; scores at or above 7 retain normal rendering.
- Fresh Batch selections persist exact optional provenance `batchSelectionProvenance?: { kind: "batch" }`. Replay permits a low-score story only when this marker is present and valid. Legacy low-score records without the marker remain ineligible, although all bounded aliases still contribute notification-history evidence so an ineligible record can prevent a duplicate resend without becoming a delivery representative.
- The retained legacy `runMonitoringCycle()` path keeps its existing score-7 normal eligibility and P4 trusted-source fallback behavior; it is not the production scheduled path.
- Replay candidates use immutable `firstSeenAt` and must be both within 72 hours of the cycle-start instant and on/after the immutable activation cutoff `2026-10-06T16:00:00Z`. Discovery lookup is newest-first with normalized-URL tie-breaking, capped at 100 with no pagination. Fresh and replay candidates deduplicate by normalized URL, use one P3-ranked four-story pool, and produce at most one digest. Stored relevance is unchanged.
- In the retained legacy per-story path, P4 adds one bounded fallback exception after notification-history filtering: only when zero fresh-or-replay, unsent analyses meet the normal threshold, up to four below-threshold candidates from currently human-approved exact hostnames may be sent in one digest labelled `It could be relevant`. Trust is rechecked at replay time. This rule does not gate scheduled Batch selections.
- The versioned fallback trust registry is static and provider-independent. It uses exact HTTP(S) hostname equality only; it infers no parent, subdomain, or `www` trust. Unknown, malformed, unsupported, credentialed, address-based, or non-default-port sources fail closed. Trust does not change stored Gemini relevance or normal eligibility.
- In the retained legacy per-story path, P3 gives unique unseen Brave candidates with explicit Codex or Claude Code matches a bounded deterministic priority signal before analysis slots are assigned. At most two of four positions are reserved by this signal; generic candidates retain stable search order and fill remaining slots, while preferred candidates may use otherwise-empty positions.
- P3 digest ordering gives Codex and Claude Code discoveries a deterministic bounded priority signal without mutating stored Gemini relevance. In the scheduled Batch path this ordering does not exclude selected stories below 7.
- P3 topic coverage includes AI/ML (including Gemini, GPT, and open-source models), IT/infrastructure (cloud, DevOps, Kubernetes, networking, and security advisories), programming releases, and developer tools/workflows (IDEs, CLI, CI/CD, code review, productivity tooling, techniques, and tutorials).
- P5 is DONE. The implemented multi-query Brave path keeps the ten-query/ten-request ceiling, applies `freshness: "pw"`, and interleaves five targeted official-source queries (OpenAI, Anthropic, Google AI, GitHub Blog, Microsoft) with five broad queries. Its observations join RSS before the shared Batch candidate cap and deduplication rules.
- P6's historical implementation polls only the five approved X user IDs and retains its reviewed bounds, normalization, provenance, and fallback exclusions. It is disabled, its activation is deprecated, and it is not part of the active production source roadmap.

## Persistence

Production persistence uses Cloudflare D1 for:

- Discoveries.
- Notifications.
- Brave usage.
- Gemini usage.
- Gemini usage state.
- Bounded monitoring_cycles and monitoring_gemini_attempts telemetry (migration 0008 applied).
- Historical P6 X tables would exist only if `0004_x_discovery.sql` were applied; that migration is intentionally unapplied.

Gemini usage migration `0003_gemini_usage_model.sql` adds nullable exact-model attribution. Production has applied `0005_gemini_ambiguity_accounting.sql`, `0006_gemini_timeout_admission.sql`, the exact-identity `0007_row22_exact_recovery.sql`, and `0008_monitoring_cycle_observability.sql`; `0004_x_discovery.sql` remains intentionally unapplied. Migration 0006 permits a safe new reservation after a timeout ambiguity's UTC day without rewriting the ambiguity. Migration 0007 recovered only the proven non-dispatched row 22 to `confirmed_zero` and restored the generic transition protection in the same migration. Historical Gemini rows remain durable and continue to count in their applicable accounting windows.

New dispatches use explicit UTC calendar-day, Monday-start-week, and calendar-month accounting. A D1-atomic conditional insert admits at most one exact-model `reserved` request after rechecking the legacy latch, unresolved ownership, cycle allowance, and all request/token ceilings. Exact provider usage settles `reserved -> exact`; reviewed retry/fallback non-2xx responses settle `reserved -> confirmed_zero`; timeout, network, unreadable usage, and settlement uncertainty remain durably unresolved without guessed tokens. Structured reservations do not toggle the legacy latch.

Every structured Gemini request persists an accounting interval from reservation timestamp through `accounting_through`; request count and exact tokens apply conservatively to every UTC window that interval overlaps. This closes dispatch-boundary crossings without a timing margin or token estimate. A stranded `reserved` row requires exact operator reconciliation to `transport_ambiguous` after termination proof. Non-timeout ambiguity remains blocked until separately reviewed retirement outside all active accounting windows. A valid timeout ambiguity blocks through its `accounting_through` UTC day, remains durable with unknown token accounting, and may coexist with a new reservation beginning the next UTC day subject to every normal quota and safety guard. A retired row blocks again if clock rollback makes its interval active. See `GEMINI_ACCOUNTING_RECOVERY.md`.

The same discoveries table supplies the bounded replay lookup; Proposal 1 adds no migration, retry table, or delivery-attempt table. A successful ordinary notification-history record excludes all later replay. A failed email send writes no success record and can be considered again until expiry. The accepted send-before-history-write ambiguity remains: provider acceptance followed by history failure can allow a later duplicate delivery.

Versioned D1 migrations live in `migrations/`. Local development also supports JSON persistence. Local JSON is not part of the deployed Worker runtime.

## Secrets and bundle safety

Secrets are Cloudflare Worker secret bindings. Record binding names only, never values:

- `BRAVE_SEARCH_API_KEY`.
- `GEMINI_API_KEY`.
- `RESEND_API_KEY`.
- `NOTIFICATION_EMAIL`.
- No X credential is required or planned while the deprecated X integration remains disabled.

Never commit Brave, Gemini, Resend, or X credentials, the notification email address, temporary authentication secrets, or deployment credentials. Do not copy secrets into plans, reviews, summaries, logs, or validation output.

P6/X production activation is abandoned/deprecated. `0004_x_discovery.sql` remains intentionally unapplied, X stays disabled with zero production dependency, and no X credential or paid provider capacity is authorized. The replacement source roadmap is Brave + RSS + Threads.

The production Worker bundle must not include local JSON persistence, Node filesystem modules, dotenv, or an OpenAI SDK/cloud package dependency. The bounded failover uses native Worker `fetch` only. Production must not expose a public/manual monitoring endpoint.

## Gemini blocked-state recovery

`usage_unknown` remains the fail-closed latch for legacy/unattributed uncertainty and corruption; it is never cleared automatically. The accounting incident is resolved and production currently has `usage_unknown=0`. Row 17 remains unchanged legacy evidence. Rows 19 and 21 remain durable timeout ambiguities with unknown token usage, but they do not block admission after their respective `accounting_through` UTC days. Row 22 is `confirmed_zero` only because its exact identity and persisted pre-dispatch evidence were recovered through migration 0007; generic ambiguity clearing remains forbidden. Do not reinterpret historical zero placeholders as proven token usage or make a provider request merely to test availability.

## Production checkpoints

### Historical verified deployment — 2026-10-20 (superseded by current handoff above)

- Source: `f81d6ac0d24baa843e9140a20a1ff00e8f535377`.
- Worker version: `dd57f18a-7443-431d-b6bb-ae4d5ece4d8f`.
- Deployment ID: `33a93550-71fc-4753-8c2d-d2a1d405d460`.
- Deployment timestamp: `2026-10-20T08:27:08.479492Z`.
- Traffic: 100%.
- Cron: `0 8 * * *`.
- D1 database ID: `9fb545e2-2f43-4922-8b21-2d79a8de9556`.
- Health: `AI Agent Radar worker ready`.
- Low-relevance Batch behavior: **DEPLOYED / awaiting natural-cycle validation**. No natural Cron completion is attributed to this source yet.

### Historical verified natural cycle before that deployment

- Source: `244862880eb35300532cf75917d2936668d39409`.
- Worker version: `eec530db-ffea-4a96-9d0e-73439610f923`.
- Invocation: `2026-10-20T08:00:49.466Z` through `2026-10-20T08:01:22.310Z`.
- Brave: 10/10.
- RSS: GitHub Changelog and Chrome for Developers succeeded; OpenAI and Cloudflare AI reached `body_limit`; five valid RSS candidates entered the shared pool.
- Gemini/delivery: `provider_failed` / `confirmed_zero`; no digest and no email.
- Verdict: the RSS native-fetch receiver fix was production-proven. This cycle did not exercise the later `f81d6ac` low-relevance deployment.

### Earlier Batch proof

The natural `2026-10-16` scheduled cycle proved the Batch Gemini production path end to end: 10 successful Brave searches returned 50 observations, one `gemini-3.8-flash` batch dispatch settled exactly, four fresh stories were persisted and delivered in one digest, and the cycle completed with zero failures.

Important history, oldest first:

- `b158141` — chore: establish AI Agent Radar repository.
- `83a4dcd` — feat: style AI Agent Radar email notifications.
- `3734369` — refactor: prepare persistence for cloud deployment.
- `9262e17` — feat: add Cloudflare Worker and D1 foundation.
- `8701767` — feat: configure Cloudflare D1 production environment.
- `a429286` — test: verify controlled cloud monitoring execution.
- `be1c03a` — feat: enable daily AI Agent Radar monitoring.

Production Worker version reported at the end of Step 8.5:

`8ba41688-d29d-42ae-8bcf-bc5f56ce9cf2`

## First verified production discovery

- Name: Microsoft Agent Framework Updates.
- Category: `framework`.
- Relevance: 8.
- Source: Releases · microsoft/agent-framework.
- Source URL: https://github.com/microsoft/agent-framework/releases.

The controlled production test reported in the handoff verified:

```text
Brave → Gemini → D1 discovery → relevance gate → Resend → D1 notification
```

## Self-improvement governance

- Architect plans changes, analyzes architecture, selects one bounded improvement, writes Builder instructions, reviews Analyst feedback, and decides ACCEPT / REVISE / REJECT / HUMAN REVIEW.
- Builder implements only Architect-approved scope, runs required tests/build/typecheck, works on the experimental branch, and never merges into `main`.
- Analyst independently checks correctness, architecture, security, regressions, API limits, cost, D1 integrity, and Git cleanliness; returns findings without directly fixing implementation.
- `main` = production.
- `self-improvement` = experimental autonomous work; it exists at governance checkpoint `3a6946fe07ea3838488c789cba4c69718b2ed328`.
- Nothing merges into `main` without explicit human approval. Architect acceptance and Analyst PASS are not merge or deployment permission.

Explicit human approval is required for autonomous changes to:

- `main` branch.
- Production secrets.
- Cloudflare resource creation/deletion.
- Destructive D1 migrations.
- Production Cron schedule.
- Provider quota limits.
- Authentication/security boundaries.
- GitHub automation affecting production.
- Deployment credentials.
- Merge policy.
- Self-improvement governance rules.

## Bootstrap status and local baseline

- This task is explicitly authorized documentation/governance setup only; it does not authorize future governance changes.
- GOV-001 revision 1 completed at Builder commit `71751da70ac15767fe1356dece3d719ee7f460a4` and was reviewed as `REVISE` in Analyst checkpoint `846392643d039f5304e118d7c87fb91c2a1aaed1`; the revision-1 Architect decision is `REVISE`.
- GOV-001 is COMPLETE at final revision 2. Accepted Builder commit `ab23e28d6d7e8c3a2d55ded8f81a5ce53e4d7744` received Analyst `PASS` at checkpoint `5137631f44f8888fd4690cad368592110bb396c1`; final Architect decision: `ACCEPT`.
- `3a6946fe07ea3838488c789cba4c69718b2ed328` is the original governance baseline and branch starting checkpoint, not the current `self-improvement` tip.
- The Analyst historically observed that `Без назви.md` was absent during revision-1 review. The human owner later clarified that they intentionally deleted the empty, unrelated file after the Builder handoff. That resolves the uncertainty; its absence is not a Builder failure and it has no preservation, checksum, or recreation requirement.
- No autonomous production change is authorized by GOV-001.
- Deployed production checkpoint remains `be1c03a`; no deployment occurred during governance setup.
- Older README statements about a future Worker or pushing checkpoints to `main` do not override this verified production state or AGENTS.md approval boundaries.
