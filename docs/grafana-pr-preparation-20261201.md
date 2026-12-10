# Grafana PR Preparation: 2026-12-01

## Status

This is a repair and decision queue, not a merge approval. The user approved shared canonical collection evidence and publication of verified repairs. Focused fixes were committed and pushed to the existing PR branches. No PRs were merged or approved. Production data, live collectors and live dashboards were not changed.

The December 1 refresh found 38 still-empty PRs in the reviewed range. PRs #263, #279 and #285 are merged; do not reimplement their work. PRs #266 and #267 now contain prerequisite work rather than empty investigations.

Published repairs pass local tests: #282 has 27 passing watermark/runtime tests and a complete app result of 230 passed with 4 skipped; #283 has 21 passing Python tests; #284 has 19 passing Python tests. The #277 wording correction is also published. None of these results certifies all PRs as merge-ready.

The recorded #277, #283 and #284 gate snapshot has five successful checks per PR and requires independent review. PR #282 is now mergeable at `1833c4f`, preserves concurrent commit `b93d462`, and has no unresolved review threads. Fresh #282 CI is running; independent review remains required. None of the PRs was approved or merged.

Automatic closing relationships to issues #175, #181, #182 and #183 were removed from these partial deliveries and all four issues remain open. The broader dashboard acceptance criteria are not closed by the focused repairs.

## Dependency Order

This is recommended repair order, not a claim that the PR branches form a declared stack.

1. Preserve merged #279 collection-state interpretation and #285 source-specific recovery behavior. Use existing source logs and canonical application tables; dashboards must not collect copies of one another's output.
2. Obtain fresh CI and independent review for [PR #282: Endpoint Watermarks](https://github.com/Quisitive/SpyglassCoachDashboard/pull/282). The source fixes, successful-empty evidence and isolated runtime gate are published; downstream consumers must still preserve scope and unknown-state semantics.
3. Repair [PR #276: Historical Snapshot Manifests](https://github.com/Quisitive/SpyglassCoachDashboard/pull/276) against trustworthy collection outcomes. Fresh inventory must not certify missing vulnerability collection; absent historical rows must not imply remediation.
4. Integrate the minimized evidence profiles from [PR #266: Sync Log Prerequisites](https://github.com/Quisitive/SpyglassCoachDashboard/pull/266) and [PR #267: Settings Evidence](https://github.com/Quisitive/SpyglassCoachDashboard/pull/267). Reuse provenance rules, not a universal raw-table export. Preserve both workflow gates when resolving overlapping edits.
5. Repair #283 and #284 validation tooling independently of the collectors. Coordinate #197 certification with the exact source, dashboard artifact, selected scope and authoritative query inventory.
6. Implement empty dashboard PRs from shared read-only projections after their specific data gaps are closed. Build, reconcile and render the exact artifacts before requesting independent review.

## Published Repairs

### PR #282: Collection Watermarks

Worktree: `C:\Apps\SpyglassCoachDashboard-PR282`, branch `repair/pr282-watermarks`.

Published focused repair: `008a685`.

Published approved-contract documentation: `691231f`.

Published completion: main integration `5f64dde` and concurrent-change integration `1833c4f`.

- Sort attempts by recorded attempt time rather than insertion ID.
- Preserve older targeted successes and endpoints beyond 500 unrelated log rows.
- Bound only invalid-attempt counting to the recent 500 source-log rows.
- Exclude copied Vulnerability Prioritization Workshop (`Vpw`) aggregate statuses.
- Ignore numeric diagnostic metadata, including string-valued domain counts.
- Successful-empty score evidence is recorded in existing source logs without adding a feed, table or score-data copy. Unknown current counts remain null, and history is separate from the current attempt.
- All 27 watermark/runtime tests pass. The complete app suite passed 230 tests with 4 unavailable-sample skips; MCP passed 30 tests, migration tooling passed 4, and SkillGen is current.
- The real application test host returned HTTP 200 from three APIs and six selected page routes using a temporary fictional SQLite database, with cleanup verified. The startup fixture no longer depends on a shared in-memory connection.

Remaining gates: fresh GitHub CI and independent review. Live vendor-portal comparison and Grafana deployment validation were not performed; the fixture results do not certify them. The unsafe hardcoded validation script was not run against production, and no installed service was restarted or redeployed.

### PR #283: Drill Contract Checker

Worktree: `C:\Apps\SpyglassCoachDashboard-PR283`, branch `repair/pr283-contracts`.

Published focused repair: `42285fa`.

- Preserve quoted C# expressions when scanning interpolated URLs.
- Check every dynamic segment, including segments after literal prefixes.
- Require a complete expression to be encoded; partial encoding is rejected.
- Handle HTML-escaped separators and exclude commented route declarations.
- Remove the four generated Python cache files introduced by this PR and add ignore rules.
- All 21 migration-script tests pass, including the existing real-tree contract test.

Scope limitation: this remains a conservative checker for supported literal URL forms, not a complete C# or Razor parser. Variable-built URLs and runtime authorization are not certified.

### PR #284: Release Manifest Gate

Worktree: `C:\Apps\SpyglassCoachDashboard-PR284`, branch `repair/pr284-manifest`.

Published focused repair: `c55f354`.

- Reject duplicate artifact basenames rather than silently discarding an artifact.
- Require explicit query/version identifiers and finite, nonnegative timings within the two-second budget.
- Require all six scenario states for each declared artifact/query/version group.
- Require an explicit boolean `passed` field. A `failed` feed scenario may pass its expected-error assertion; an actual failed assertion may not certify the release.
- Preserve `artifact_sha256` on every emitted query result.
- Remove the four generated Python cache files introduced by this PR and add ignore rules.
- All 19 migration-script tests pass, including CLI and malformed-input cases.

The result schema now requires `passed: true` for a successful scenario assertion. Producers must emit this field before consuming the new contract. The manifest does not supply an authoritative query roster, tenant roster, performance measurements or live captures by itself. Keep issue #183 open until the complete release gate passes.

### PR #277: Scenario Evidence Documentation

Worktree: `C:\Apps\SpyglassCoachDashboard-PR277`, branch `repair/pr277-docs`.

Published focused repair: `c40d03a`.

The input-availability heading and Probability row now distinguish collected incident snapshots from retained outcome history and validated exploit outcomes needed for backtesting. Design-only status is preserved. Markdown pre-edit review completed; the patch passes `git diff --check`.

Do not close implementation issue #175 merely by merging this documentation. Verify GitHub closing relationships independently of wording in the body.

## Empty PR Data Contracts

The sources below are candidates from the existing local inventory and PR intent, not certified data availability or final KPI semantics. Reconcile them against current application code and collector outcomes before implementation. Each dashboard must disclose metric grain, denominator, scope, freshness, list caps and missing-data behavior.

- [PR #198: Trend Analysis](https://github.com/Quisitive/SpyglassCoachDashboard/pull/198): reuse `SecurityScores`; depend on score-family watermarks and valid observation history. Do not mix tenant and cloud score families or graph a failed zero/zero observation as a genuine score.
- [PR #199: Secure Score Analysis](https://github.com/Quisitive/SpyglassCoachDashboard/pull/199): reuse `SecurityScores`, `ControlProfiles`, `SecurityAssessments` and `PostureSnapshots`. Establish source family and historical denominator before certifying trends.
- [PR #200: Defender Coverage](https://github.com/Quisitive/SpyglassCoachDashboard/pull/200): reuse `AzureResources` and `DefenderPlans`. Define the eligible-resource denominator and distinguish an uncollected plan feed from an unprotected resource.
- [PR #201: Security Alerts](https://github.com/Quisitive/SpyglassCoachDashboard/pull/201): reuse `DefenderForCloudAlerts`. Require subscription-level collection completeness so a failed subscription cannot appear as zero alerts.
- [PR #203: Sentinel Health](https://github.com/Quisitive/SpyglassCoachDashboard/pull/203): reuse `SentinelPlaybooks` and `SentinelStats`. Add source-specific outcome and historical evidence where missing; zero failed runs is not proof of successful collection.
- [PR #204: Subscriptions](https://github.com/Quisitive/SpyglassCoachDashboard/pull/204): reuse `AzureSubscriptions` and resource inventory. Preserve Resource Graph collection outcomes separately from resource counts.
- [PR #205: Inventory](https://github.com/Quisitive/SpyglassCoachDashboard/pull/205): reuse `AzureResources`. Reconcile distinct resource IDs within tenant/subscription scope; do not create another resource collector for this dashboard.
- [PR #207: Network Exposure](https://github.com/Quisitive/SpyglassCoachDashboard/pull/207): reuse `AzureNetworkExposures`. Preserve exposure type, resource identity and subscription coverage; do not equate public configuration with verified reachability.
- [PR #208: Vulnerability Exposure](https://github.com/Quisitive/SpyglassCoachDashboard/pull/208): reuse `TvmExports`, `Vulnerabilities` and active-device scope. Do not filter current-state exposure rows to only their maximum update timestamp.
- [PR #209: Top Risks](https://github.com/Quisitive/SpyglassCoachDashboard/pull/209): reuse scoped exposure, `Recommendations` and `RemediationTasks`. Use observed ranking inputs and confirmed references rather than inventing a predictive risk score.
- [PR #210: Device Health](https://github.com/Quisitive/SpyglassCoachDashboard/pull/210): reuse `Machines` and `DeviceVulnerabilitySummaries`. Align the counted device set and detail roster, including active-device and group filters.
- [PR #212: PIM Governance](https://github.com/Quisitive/SpyglassCoachDashboard/pull/212): reuse `PimRoleAssignments`. Confirm principal, role, assignment type and schedule semantics before labeling assignments permanent. Do not infer permanence from a missing expiry alone.
- [PR #213: Conditional Access Coverage](https://github.com/Quisitive/SpyglassCoachDashboard/pull/213): reuse `ConditionalAccessPolicies` and `SignInLogs`. Policy configuration is not equivalent to observed effective enforcement; define exclusions and applicability.
- [PR #214: License Utilization](https://github.com/Quisitive/SpyglassCoachDashboard/pull/214): reuse `LicenseAssignments` and `ProductList`. Define purchased versus assigned denominators and missing SKU mappings without treating unknown licensing as unused capacity.
- [PR #215: MFA Scorecard](https://github.com/Quisitive/SpyglassCoachDashboard/pull/215): reuse `MfaRegistrations`, `PostureSnapshots`, `RiskDetections` and `RiskyUsers`. Decide whether the headline counts registration records, distinct users or administrators. Keep unknown states and historical capture dates separate.
- [PR #216: Compliance Coverage](https://github.com/Quisitive/SpyglassCoachDashboard/pull/216): reuse `RegulatoryCompliance`. Group standards with subscription/resource identifiers, not display name alone; reconcile all in-scope subscriptions.
- [PR #217: Incident Response](https://github.com/Quisitive/SpyglassCoachDashboard/pull/217): reuse `SecurityIncidents`. Define tenant and time-window scope; missing collection must not be shown as a safe zero.
- [PR #219: Change Drift](https://github.com/Quisitive/SpyglassCoachDashboard/pull/219): reuse `DirectoryAudits` and `SignInLogs`. Align displayed windows and KPI queries. Before/after claims require retained comparable observations, not timestamps alone.
- [PR #220: Incident Watchlist](https://github.com/Quisitive/SpyglassCoachDashboard/pull/220): reuse `SecurityIncidents` and retained incident outcomes. Keep watchlist criteria explicit and share incident ingestion with the response report.
- [PR #221: Incident MTTR](https://github.com/Quisitive/SpyglassCoachDashboard/pull/221): reuse incident records and the transition-history work in #278. Define reopen handling and start/resolve clocks before calculating mean time to resolution.
- [PR #222: OS Remediation](https://github.com/Quisitive/SpyglassCoachDashboard/pull/222): reuse `PostureSnapshots`, `RemediationTasks` and `RemediationTaskExposedDevices`. Do not infer historical remediation from current task state or change the device denominator silently.
- [PR #223: Incident-Device Correlation](https://github.com/Quisitive/SpyglassCoachDashboard/pull/223): reuse `SecurityIncidents`, `Machines` and verified incident-entity relationships from #278. A remediation task/device link is not itself an incident/device link; do not correlate by display name.
- [PR #225: Benchmark](https://github.com/Quisitive/SpyglassCoachDashboard/pull/225): reuse approved `PostureSnapshots` and `ZtAssessments`, with consented cohort evaluation from #280. Cohort size, freshness and privacy guards must precede cross-tenant aggregates.
- [PR #226: Posture Trend](https://github.com/Quisitive/SpyglassCoachDashboard/pull/226): reuse `PostureSnapshots` and #276 completeness manifests. Comparable baselines must retain their original scope; unavailable baselines remain unavailable.
- [PR #227: Identity Risk](https://github.com/Quisitive/SpyglassCoachDashboard/pull/227): reuse `RiskDetections`, `RiskyUsers`, `RiskySignIns` and `RiskyServicePrincipals`. Use stable tenant-scoped identifiers and source-specific collection outcomes.
- [PR #228: Identity Protection](https://github.com/Quisitive/SpyglassCoachDashboard/pull/228): share the identity-risk projections rather than duplicate ingestion. Decide the distinct operational question served by this page versus #227.
- [PR #230: Risk Policy Impact](https://github.com/Quisitive/SpyglassCoachDashboard/pull/230): reuse `ConditionalAccessPolicies`, `RiskyUsers` and `RiskySignIns`. Actual policy impact needs applicability or evaluation evidence; configuration joins alone cannot establish causal risk reduction.
- [PR #231: MFA Coverage](https://github.com/Quisitive/SpyglassCoachDashboard/pull/231): reuse `MfaRegistrations` and the agreed #215 population contract. Registration is not proof of enforcement or whole-tenant completeness.
- [PR #232: MFA Registration Summary](https://github.com/Quisitive/SpyglassCoachDashboard/pull/232): reuse the same registration projection as #215/#231. Preserve unknown registration/admin states and reconcile uncapped population totals with rosters.
- [PR #233: Guest Accounts](https://github.com/Quisitive/SpyglassCoachDashboard/pull/233): reuse `Users` and `GuestSponsors`. Join by stable guest identifiers; missing sponsor collection is not proof that no sponsor exists.
- [PR #234: External Sharing](https://github.com/Quisitive/SpyglassCoachDashboard/pull/234): reuse `SharePointSharingConfigs`. Label configured sharing capability separately from observed sharing events; a site configuration feed cannot certify actual exposure.
- [PR #236: Certificate Health](https://github.com/Quisitive/SpyglassCoachDashboard/pull/236): reuse `EntraAppCredentials`. Export metadata only, never credential values. Define expiry clocks and ownership joins before classifying risk.
- [PR #237: Email Threats](https://github.com/Quisitive/SpyglassCoachDashboard/pull/237): reuse `EmailThreats`. Declare feed coverage and observation window; missing feed permissions must remain distinct from zero detected threats.
- [PR #239: Sensitivity Labels](https://github.com/Quisitive/SpyglassCoachDashboard/pull/239): reuse `SensitivityLabels`. Label catalog availability does not establish label deployment or content coverage; additional usage evidence needs a demonstrated gap and collection owner.
- [PR #240: Compliance Alerts](https://github.com/Quisitive/SpyglassCoachDashboard/pull/240): reuse `ComplianceAlerts`. Preserve collection status, observed alert states and timestamp semantics; verify endpoint availability before adding a collector.
- [PR #242: SAW Overview](https://github.com/Quisitive/SpyglassCoachDashboard/pull/242): reuse `PostureSnapshots` and approved workshop context. Do not add a separate security-score sync or imply a snapshot is an approved workshop narrative.
- [PR #243: Identity Posture](https://github.com/Quisitive/SpyglassCoachDashboard/pull/243): reuse `Users`, `MfaRegistrations`, `ConditionalAccessPolicies` and `PimRoleAssignments`. Share identity contracts with #212/#213/#215 and disclose incompatible capture times.
- [PR #244: Maturity](https://github.com/Quisitive/SpyglassCoachDashboard/pull/244): reuse `VrmAssessments`, capability scores, pillar weights, roadmap items and tooling snapshots. Select one client-owned assessment; never combine versions or infer an assessment from unrelated telemetry.

## Decisions

The user explicitly approved the shared evidence-contract principles and commits/pushes without merging. These approvals do not establish full implementation or resolve the remaining source-policy and metric decisions.

1. Approved: one shared evidence contract, with one collection owner per feed and read-only dashboard projections. Target fields include tenant, source, attempt identity, outcome, successful row count including zero, separate collection/observation clocks and scope version.
2. Which repository owns the long-term Grafana generator and artifact contracts: `SecurityReporting-Spyglass`, this application repository, or an explicitly coordinated split? Do not create two collectors or incompatible dashboard identities across repositories.
3. What freshness and retention policy is approved for each source family? Do not silently reuse the score-specific three-day rule for every feed.
4. Implement score-specific collection counts and cutoffs, including successful zero-row results, within the approved canonical evidence contract. Do not infer them from score rows. This remains unfinished #282/#276 completeness work.
5. Approved: commit and push verified local repairs to their existing PR branches without merging. Independent review, current CI and all remaining runtime/data gates still apply.

Metric decisions also remain for #215/#231/#232 population scope, #212 assignment permanence, #228's distinction from #227, #230 policy impact, and #225 consented peer cohorts. Missing update-ring and update-assessment feeds remain under #83 and #84; inventory is not a substitute.

## Acceptance Gates

- [ ] Integrate with current main without dropping merged source-recovery or collection-state behavior.
- [ ] Verify metric definitions, denominators, null handling and comparable history against current application code.
- [ ] Validate tenant isolation, duplicate identifiers, empty collections, failures, stale inputs and partial subscription coverage with fictional fixtures.
- [ ] Validate the authoritative query inventory against the exact generated artifact and snapshot, including selected drill states and the two-second budget.
- [ ] Render and exercise approved Grafana artifacts in an authorized environment. Production runtime and portal tests were not performed in this repair batch.
- [ ] Preserve independent review and required CI; resolve review threads only after verified fixes are published.
- [ ] Remove automatic issue-closing relationships from partial prerequisite PRs where full dashboard acceptance remains open. PR #267 currently requires review of its #166 closing relationship.