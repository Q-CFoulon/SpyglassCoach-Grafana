# Grafana dashboard implementation progress

This draft records local implementation progress. It is not an implementation-code release or a claim that dashboards have been deployed.
Customer records, database snapshots, source queries and generated dashboard artifacts are intentionally not included.

## 2026-11-24 PR readiness reassessment

- PR #5 is a draft with no changed files; this local toolkit has not been published to its branch.
- Built 124 dashboards plus Home to a separate ignored output directory. The latest full snapshot verification did not pass: 17 query executions exceeded the two-second budget, maximum 8,139 ms; zero unsupported drill parameters were found. A dedicated feature suite also exceeded the budget. The focused source suite passed 48 checks, maximum 1,595 ms; it does not cover every slow query.
- Offline link audit: 813/813 KPI/chart drills, 481/499 tables linked and no broken targets. Structural link coverage is not semantic or live-browser certification.
- Synthetic priority-dashboard, feature, workshop-context and artifact/scheduler checks passed, as did 332 drill/history checks. Office rendering remains unverified.
- The verifier now fails for unsupported drill parameters, and the live link audit uses anonymous or explicitly configured bearer-token access rather than a hard-coded credential. A failed live check returns failure. Both gates have isolated regression tests.
- No customer reports, live Grafana changes, scheduler registrations, GitHub commits or PR updates were made. Source parity, device-ID mapping, performance stability, live validation, payload sanitization and publication remain separate gates.

## Inventory and feature tracking

- All 115 cached application routes are inventoried.
- There are 124 dashboard definitions plus Home: 49 existing authored views, 69 new evidence-only views, five new analytical/workshop views and one missing-feed placeholder.
- There are 75 per-dashboard feature requests and 13 cross-cutting gap issues in `Quisitive/SpyglassCoachDashboard`.
- Evidence-only views are not certified reproductions of application-specific KPIs, thresholds or UX.

## Verified local progress

- Current CVE dashboards expose and preserve the selected device-group scope.
- Historical CVE change counts use a shared recorded-day calendar; a missing comparable baseline is unavailable rather than zero changes.
- New/resolved item drill links preserve the selected baseline and tracked set.
- Historical CVE observations are separated from current fleet context.
- Recorded attack-path totals, node mix, flows and entity evidence share a selected historical snapshot day.
- Graph path volume is explicitly a prioritization heuristic, not a prediction of unique blast radius or remediation impact.
- Certificate install evidence distinguishes raw install rows from unique certificates and devices.
- The remaining KPI/chart drill gaps in the ten affected authored views have source-level links.

## Validation

- The earlier saved-output suite executed 6,811 queries and 546 reconciliation checks. Five queries exceeded the two-second budget.
- Subsequent source-query fixes passed 18 focused checks, with maximum measured latency of 1.703 seconds.
- A later Insight regression measured 2.681 seconds. A single-pass subscription aggregation preserved posture values and passed 21 focused checks with maximum measured latency of 1.828 seconds.
- The continuation passed 268 source drill/history checks, including selected historical dates and missing-baseline behavior.
- Six SAW/VPW evidence packs now pass all-format in-memory validation: JSON, CSV, printable HTML and an original-theme draft PowerPoint. Earlier query checks missed a recursive CSV formatter bug, now fixed.
- Synthetic tests passed for CSV/HTML escaping, deterministic PowerPoint ZIP/XML/relationships, immutable checksums, atomic per-pack pointers, failed staging/pointer writes and tamper rejection.
- Mocked scheduling tests verified no default customer exports, explicit client argument quoting and partial-refresh rejection. No real tasks were registered.
- Real Office opening/rendering, customer template approval and operational report delivery remain unverified. No customer reports were exported.
- Earlier saved JSON was not regenerated after the final source changes; these source-test results do not certify that older generated artifacts.

## Latest live assessment and workshop source additions

- Reassessed all **115 live sidebar routes**; every route matches the existing inventory. The nine non-sidebar entries are detail/planned analytical targets. No new dashboard request was necessary.
- Restored the assessment browser's original All device groups. CVE group filtering and all-client managed-device totals are explicitly distinguished.
- Added a raw cloud-score denominator warning to Coach Overview source. Undefined denominators are not validated risk estimates; primary app-parity numeric semantics remain unchanged.
- SAW source now selects an engagement, validates same-client parent relationships, reuses stored client datapoints and preserves engagement across drills.
- VPW source now selects a VRM assessment and aggregates its capability scores, pillar weights, roadmap and tooling records without mixing assessment versions.
- Export source adds client-owned context selectors, stale-definition rejection, context-partitioned output and scope in manifests/pointers. All is general evidence, not a merged customer deck. Recorded context is separate from current snapshot telemetry. Feature requests [#170](https://github.com/Quisitive/SpyglassCoachDashboard/issues/170) and [#171](https://github.com/Quisitive/SpyglassCoachDashboard/issues/171) already cover these additions.
- Latest query run completed **33 correctness cases**, including two fictional denominator cases, but **failed** the two-second threshold: Missing Updates **2,487 ms**, browser-device details **3,272 ms**.
- **268 drill/history checks** and synthetic artifact/scheduler tests passed again. Eight fictional SAW cases passed before the latest shared-helper/VRM edits. The updated fictional-only context test was denied; new VRM scopes and exporter guards remain functionally unverified. Syntax checks passed.
- A broader customer-context rendering test was separately denied and removed. No current customer reports were rendered or exported. No final rebuild, live publication, scheduling, progress commit or PR occurred.

## 2026-11-24 source-budget continuation

- Compared the full live sidebar path set with the inventory: **115 routes, zero unmatched**; no additional feature request was needed.
- Inspected the existing read-only snapshot built at **2026-11-24T11:30:05Z**. No snapshot or dashboard rebuild was performed.
- Fixed browser device joins that built an automatic index over raw TVM rows; the planner now indexes the smaller version aggregate. Full device-detail results matched for all three clients.
- The measured slowest comparison improved **3,469 ms to 1,427 ms**. Missing Updates measured **1,661 ms** on this snapshot without a new source change.
- Added four focused scope/severity/duplicate/null-CVE fixtures. **All 37 permitted source query/performance checks passed, maximum 1,814 ms**, against the unchanged two-second threshold.
- These results supersede the earlier source timing failure only for this focused run. [#183](https://github.com/Quisitive/SpyglassCoachDashboard/issues/183) remains open for full rebuilt/live certification and timing stability.
- Workshop context tests, final rebuilding, live publication, customer exports and progress PR publication remain denied and were not retried.

## Latest explicitly requested build/test progress

- Rebuilt **124 dashboard definitions plus Home**. Current-customer read-only verification passed **6,872 query executions, 546 reconciliations, zero failures**, maximum **1,571 ms**.
- Offline links: **817/817 KPI/chart drills (100%)**, **465/487 linked tables (95%)**, zero broken targets and zero unsupported parameters.
- **20 synthetic workshop scenarios** passed with full-schema detail/count checks across six SAW and five VRM tables, plus actual exporter execution against fictional data.
- Refresh/scheduler source now supports selected SAW engagement and VPW assessment IDs under an explicit client. Isolated forwarding/default/rejection mocks and artifact/tamper tests passed; no real tasks or customer report files were produced.
- Earlier rebuild/context-test blocks are superseded only for these successful requested actions. Live publication, approved delivery and repository publication remain separate gates.

## Draft progress PR details - not published

**Proposed title:** Add scoped workshop evidence and reconciled Grafana dashboards

**Proposed body:** Build the current dashboard inventory, preserve count-reconciled drills and automate reuse of stored SAW/VRM context. Add client-owned context selectors to refresh/scheduler wiring and validate them with synthetic data. Offline validation passed 6,872 customer-data query executions and 546 reconciliations; synthetic context and artifact tests passed. No customer records, snapshots, generated reports or runtime logs belong in the PR payload.

References: #96, #170, #171, #172, #173, #182 and #183 in `Quisitive/SpyglassCoachDashboard`. Do not close them based solely on local validation. Draft status is appropriate because live rendering, approvals and remaining table/model contracts are not complete.

The user subsequently identified `Quisitive/SecurityReporting-Spyglass` as the destination. Its existing `SecurityCoach-Grafana` directory is a toolkit for a different application; a separate `SpyglassCoach-Grafana` directory is proposed to avoid overwriting it. Earlier branch creation and remote-URL/history inspection were denied and not retried. No branch, commit or PR was published.

## Latest drill reconciliation continuation

- Corrected historical CVE subset transitions to reconcile the KPI and its item list; leaving a severity, exploitability or fix-status subset does not imply remediation.
- Added exact sign-in reason/code, configuration/device and remediation-task/device drills. **305 source drill/history checks passed**, including synthetic tenant, duplicate, missing-ID and inactive-device cases.
- Rebuilt offline audit: **817/817 KPI/chart drills**, **472/488 linked tables**, no broken targets. Full rebuilt-output verification and live Grafana rendering are separate.

## Delivery gates

Still required:

1. Authorized access for complete application-source parity checks.
2. Live Grafana publication/rendering and full application-semantic validation; the requested local rebuild/offline validation now passed.
3. Explicit authorized client scope before workshop customer-data export.
4. Approved workshop template rendering, atomic scheduling/delivery and operational validation.
5. Full graph/business relationships and validated models before transitive blast radius, policy what-if, financial forecasts or peer benchmarking.
6. Repository/branch publication. Earlier branch creation was denied and has not been retried; no branch, commit or PR exists from this attempt.
7. Authorization to publish continuation issue comments. The attempted progress comment on #172 was denied; latest progress is recorded locally only.
8. Real customer-context format/Office validation and operational delivery; the requested synthetic context/exporter suite now passed.

Publication primitives are atomic per workshop pack, not across both workshops or an entire refresh job. They do not establish encryption, retention or approval policy.

## Resumption status

- A local Git checkout exists on `main`; no remote is configured. No progress commit or PR was published, and local scratch material is excluded from publication.
- Shared current-CVE queries now use stored-group-driven active-device index lookups, preserving NULL groups in All and the original client/row scope.
- All 31 source correctness cases completed, including count reconciliation and fictional edge cases. **The timing suite failed:** Missing Updates 2.086 seconds and browser-device details 2.401 seconds. The two-second release budget remains unfulfilled.
- The 268 drill/history checks and six saved-output workshop all-format checks passed again. Generated dashboards were not rebuilt.
- The unavailable authorization response did not grant permission to retry denied actions. An isolated presentation-reader install was also denied; Office opening/rendering remains unverified.

Related application issues:

- [Application parity](https://github.com/Quisitive/SpyglassCoachDashboard/issues/96)
- [SAW/VPW deck rendering](https://github.com/Quisitive/SpyglassCoachDashboard/issues/172)
- [Scheduled evidence refresh](https://github.com/Quisitive/SpyglassCoachDashboard/issues/173)
- [Full graph relationships](https://github.com/Quisitive/SpyglassCoachDashboard/issues/174)
- [Historical collection manifests](https://github.com/Quisitive/SpyglassCoachDashboard/issues/176)
- [Drill contracts](https://github.com/Quisitive/SpyglassCoachDashboard/issues/182)
- [Latency and validated release](https://github.com/Quisitive/SpyglassCoachDashboard/issues/183)
