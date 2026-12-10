# Settings Grafana Requirements

Review target: [SpyglassCoachDashboard PR #267](https://github.com/Quisitive/SpyglassCoachDashboard/pull/267), implementing [issue #166](https://github.com/Quisitive/SpyglassCoachDashboard/issues/166).

## Review Baseline

On 2026-11-25 the PR is draft, has no changed files, and reports missing dashboard, data-source and drill contracts. CodeQL passed; CI requires approval. These facts do not certify an implementation or justify closing issue #166.

At the review baseline, the local builder generated `/settings` through `specs/_evidence.js`, using the cached inventory. Its sources were `ClientContextNotes`, `SyncLogs` and `SyncSchedules`, without `Clients`. The dedicated `specs/system/settings.cjs` now adds client resolution and recorded status, latest per-type attempts and paginated evidence. This remains evidence-only, not complete application Settings parity. `SyncSchedules` is global and must never be represented as client-owned collection evidence.

## Required Data Contract

| Surface | Available source | Required interpretation and gaps |
| --- | --- | --- |
| Client identity and status | `Clients.Id`, `Name`, `TenantId`, `CloudEnvironment`, `LastSyncAt`, `LastSyncStatus` | Resolve a selected client unambiguously. Last sync status is an application observation, not proof that every feed is healthy. Do not expose credentials or assume names are immutable tenant identifiers. |
| Collection attempts | `SyncLogs`, scoped by `ClientName` | Preserve exact record identity and recorded status. Specify start/end semantics, partial failures and source/feed coverage from verified application code. A successful attempt is not proof of completeness. |
| Scheduler configuration | `SyncSchedules` | Global configuration only. A configured or enabled schedule is not evidence that a selected client's feed ran successfully. Client schedule applicability requires an explicit relationship. |
| Client context | `ClientContextNotes`, scoped by `ClientName` | Exact note drill, status, source and recorded timestamps. Restrict sensitive free text and exported content according to authorization. |
| Dashboard provenance | `SnapshotInfo.BuiltAt`, `ActiveCutoff` | Show snapshot watermark independently of source observation and collection timestamps. Grafana refresh does not refresh the source snapshot. |
| Per-feed coverage | No completeness contract established | Require expected feed catalog, client applicability, run ID, source watermark, completion state, row counts, truncation/pagination and sanitized failure classification. Missing evidence remains unknown. |
| Permissions and connection health | No safe verified feed established | Require sanitized permission/consent checks with checked-at timestamp and client/tenant identity. Never query secret stores or infer permissions from an old successful sync. |

## Grafana Requirements

1. Provision a versioned dashboard definition and the `frser-sqlite-datasource` data source with UID `spyglass-sqlite`, matching `lib.cjs`. Mount only an approved read-only snapshot, not the writable application database.
2. Resolve a single selected client before client queries. Apply client ownership predicates in every query and join. Grafana variables and SQL escaping are not authorization: customer access needs server-enforced tenant isolation, such as separate authorized data sources/snapshots or an authenticated tenant-scoped API.
3. Keep client, device group, time range and applicable filters in every supported drill. Explicitly label Settings/tenant-level evidence as not device-group-scoped and current snapshot evidence as not filtered by the historical time picker where that is true.
4. Define each metric's population, denominator, deduplication, source, observation time, collection status and list cap. A count drill must use the identical population and filters; a capped list must disclose its cap and offer authorized complete retrieval or pagination.
5. Link headline counts to matching evidence, then to exact stable records or verified entity IDs. Never join customers or entities by display name alone. Global scheduler records need a separately labeled administrative view.
6. Preserve missing, stale, failed, partial and unknown states. Zero rows may mean zero stored observations, not zero risk or a healthy client. Freshness thresholds require a feed-specific policy, including timezone and reference clock.
7. Publish snapshots atomically with schema/version validation and collection provenance. Record snapshot identity and query/definition version in approved exports. Retain the prior valid snapshot when refresh fails; show its age and failed-refresh state.
8. Allow only read-only evidence viewing in Grafana. Client creation, credentials, sync execution, schedule edits and other writes stay in authenticated application/API workflows with separate authorization and audit.

## Verification And Merge Gates

- [ ] PR contains the intended implementation and a reviewable diff; source ownership and toolkit integration location are agreed.
- [ ] Settings application controls and stored status semantics are compared with the source, with an explicit parity matrix and unsupported operations.
- [ ] Synthetic multi-client tests cover identical entity IDs, missing clients, invalid filters, quotes/URL characters, missing timestamps, failed/partial syncs, global schedules and empty sources.
- [ ] Every headline count reconciles with its complete filtered evidence and exact-record drill. Cross-client and unsupported-parameter tests pass.
- [ ] Tests distinguish current data from historical picker state and tenant-level data from selected device-group state.
- [ ] Live Grafana provisioning, data-source access, client switching, browser rendering and representative drills are verified against the same snapshot. Record versions and non-sensitive results.
- [ ] Required application build/test/security checks pass on the final PR SHA; a maintainer approves CI execution where required.
- [ ] Payload is reviewed for customer records, credentials, raw errors, snapshots and generated sensitive artifacts. Tenant authorization is tested outside dashboard variables.
- [ ] Remaining dependencies are either satisfied or explicitly excluded without claiming complete application parity. Issue #166 stays open until its acceptance criteria are met.
- [ ] Only after these gates pass: update PR evidence, remove draft status and obtain required reviews. Do not merge as part of this review.

## Current Disposition

The initial empty draft was not ready for merge. A standalone definition, synthetic regression test, read-only snapshot verifier, CI gate and detailed source/parity contract were published to PR #267 in commit `c35a035ca96e13512bf97536ec59e1fd9834e73d`. The isolated worktree is `C:/Apps/SpyglassCoachDashboard-PR267`. The PR title and description now reflect the delivered work, and the automatic issue-closing reference was removed.

Pagination reconciles all 506 fictional sync rows across two pages; exact records, source filters and selected-client ownership are tested. The existing read-only snapshot passed 3 client contexts, 92 query executions and 9 complete population reconciliations, maximum query time 33 ms. The latest-attempt query was changed to a scoped window-function pass after the original correlated lookup failed the two-second budget.

The `grafana-settings` CI job and JavaScript CodeQL passed on the published commit. At the final check, application CI and C# CodeQL were still pending; Python CodeQL failed at Perform CodeQL Analysis with no confirmed root cause from the reviewed excerpts. Automatic Dependency Submission failed to upload its snapshot after HTTP errors, and a rerun request returned HTTP 500. A follow-up status comment was rejected with HTTP 502; the implementation commit and requirements description were already published successfully.

Local Grafana 13.3.1 and the expected SQLite data source are available, but anonymous Viewer access cannot create/write dashboards and no API token was configured. No dashboard was published or browser-rendered there. An authorized operator must provision the definition and validate rendering/client drills, production tenant authorization, snapshot refresh/provenance, sensitive-note handling and expected-feed completeness/freshness. Do not equate dashboard filters with access control or recorded Success with complete feed coverage.

**Previous disposition, before the merge-readiness continuation:** PR remained draft pending live validation and final-head CI. No customer records, credentials, snapshots or reports were committed, and no branch protection or approval gate was bypassed.

## Merge-Readiness Continuation

- Published commit `8686b427968d2718da8ba3c357ec321f4fa46541`. Application CI and the expanded Grafana contract/fixture/reconciliation job passed on this head.
- Provisioned a separate fictional-only Grafana 13.3.1 instance with SQLite plugin 4.0.6 at `http://127.0.0.1:3301/d/sg-settings`. The original instance was not modified. Inspected read-only root/mounts, loopback binding and Viewer-only access; no production credentials were used.
- Verified desktop 1440 x 1100 and mobile 390 x 844 rendering, encoded client context, actual failed/unknown status rendering, client switching, colliding note IDs, empty clients, all-page retrieval and exact records from page two. No uncaught page errors were seen in the final desktop check.
- Live Grafana query-API verification passed all 9 complete population reconciliations across the 3 fictional clients. Fixture generation and read-only reconciliation are now repeatable CI steps.
- Fixed a live-discovered defect where a headline drill cleared a selected record and widened the evidence population. The corrected definition and regression tests preserve the record filter.
- The documented deliverable remains an authorized-operator evidence foundation, not customer-facing authorization or complete-health certification. Issue #166 remains open for its full acceptance criteria. Production feed/authorization/rollout prerequisites remain explicit deployment restrictions.
- Removed draft status after final-head CI passed. GitHub reports `MERGEABLE`, `isDraft: false`, `REVIEW_REQUIRED`, and merge state `BLOCKED`.
- Active repository rules require one approving review and resolved review threads. No reviews or requests were present at the final check. No approval was fabricated and no rule was bypassed.

**Current disposition:** implementation and live validation are complete for the documented operator-evidence scope; PR #267 is ready for independent review. An authorized independent reviewer must approve before GitHub permits merge. It has not been merged.

## Artifact-Discovery Follow-Up

- Published `570819a3b0a00e1623df6154228eb6458b459ebd`, adding `grafana/README.md` to the PR as the review entry point and clarifying definition/contract locations in the source documentation.
- Confirmed on GitHub that the exact commit contains the JSON, contract document, artifact index and all four fixture/verification scripts. The older missing-definition report is superseded; an old/default-branch checkout is not the PR branch.
- Confirmed the live loopback-only test environment is healthy and serves the 18-panel definition. Remote reviewers must reproduce it locally; port 3301 is not a remotely hosted service.
- Kept the Python inventory row for `Settings.razor` as `NotStarted`: it tracks the administration-page Python port, not delivery of the separate Grafana evidence view.
- Updated the stale PR comment with commit-pinned links and current verification evidence. Requested independent review from repository maintainer `alonsorobles`; GitHub confirms the request.
- All six checks passed on `570819a`: application CI, the Grafana job, all three CodeQL jobs and dependency submission. The PR remains out of draft, conflict-free and subject to the required independent approval.
