# Spyglass Coach → Grafana: issues log

## 2026-11-23 continuation

- Inventoried all 115 cached application routes, entity details and five additional analytical/workshop views: **124 definitions plus Home**.
- Created **75 per-dashboard feature requests** (#97–#171) and **13 cross-cutting gap issues** (#96, #172–#183). The exact route-to-issue mapping is in `tools\feature-requests.json`.
- New fallback views are explicitly **evidence-only**, not certified reproductions of every application KPI. The patch-note dashboard is a **blocked-feed explanation**, not a working feed.
- The live overview uses **All device groups**. Current CVE queries and links now expose/preserve that variable. The local snapshot reproduced the live critical/exploitable CVE headline values; legacy historical aggregates cannot be silently compared to that broader scope.
- Saved dashboards: **6,811 query executions**, **546 reconciliations**, no SQL/count-detail failures, **five queries over the two-second limit**. The link audit reports **no broken dashboard targets**, 95% KPI/chart drill coverage and 93% table-link coverage. Coverage is not proof of semantic equivalence.
- Source-level query optimizations and scoped CVE severity fixes passed **18 focused checks**, with measured maximum latency **1,703 ms**. A subsequent build was denied, so saved JSON does **not** include those final source changes.
- Permission blockers: separate source-repository access, Grafana service probing/publication, final rebuild and bulk client-data export. Do not claim source parity, live deployment or completed briefing delivery.
- Workshop exporter now renders JSON, CSV, printable HTML and an original-theme draft PowerPoint with pinned snapshot/dashboard/query hashes, caps and review status. **Six workshop packs passed all-format in-memory validation** (23 SAW and 14 VPW queries per client), without exporting client data. Earlier checks did not exercise CSV and therefore missed a recursive formatter bug, which is now fixed.
- Continuation added 42 missing KPI/chart drill links across ten authored dashboards; **268 source drill/history checks passed**. Counts and detail rows use selected recorded-day scopes; unknown comparable baselines remain unavailable. Saved JSON and its audit were not regenerated.
- A new Insight timing check failed at **2,681 ms**. A single-pass latest-subscription aggregation preserved the posture calculation and passed **21 focused checks**, with maximum measured latency **1,828 ms**.
- Synthetic tests verified CSV/HTML escaping, reproducible draft PowerPoint bytes, ZIP/XML/relationship integrity, immutable artifact checksums, per-pack atomic pointers, staging/pointer failure behavior and tamper rejection. Real Office opening/rendering remains unverified.
- Client-specific opt-in scheduling passed mocked argument/default/partial-refresh checks; no real scheduler tasks were registered. All requested packs render before publication begins, but publication is atomic **per pack**, not across both workshops. Approved templates, encryption/authorization, retention and operational delivery remain #172/#173.
- Incremental PR publication was attempted, but branch creation was denied. **No branch, commit or PR was created**; the local progress document is not a published release.
- Publishing the latest progress comment to existing issue #172 was denied for lack of specific authorization. No continuation progress comments were posted; the verified results above are local records only.

### Resumption — local progress, no publication

- Git checkout is now available on `main`, but no remote is configured. Scratch material is excluded from publication alongside snapshots, generated dashboards and briefings. No progress branch, commit or PR was published.
- Reproduced the Insight regression and changed the shared TVM scope to drive stored groups before indexed active-device lookups. Coach, vulnerability helpers and browser queries reuse it; NULL-group rows remain included in All.
- Completed **31 source correctness cases** with matching current-snapshot counts and focused NULL-group/duplicate-CVE/inactive-device/tenant-boundary fixtures.
- The latest performance suite **failed**: Missing Updates **2,086 ms**, browser-device details **2,401 ms**. #183 remains open; the earlier 21-check timing pass is historical, not current certification.
- Rechecked **268 source drill/history contracts** and **six saved-output workshop all-format packs** successfully. No rebuild, source access, Grafana publication, customer export or scheduled registration was performed.
- The authorization form returned unavailable-user responses, not approval. An independent attempt to install a presentation reader in isolated session storage was denied; no external reader was installed and Office rendering remains unverified.

### Latest live reassessment and source-only workshop aggregation

- All **115 live sidebar routes** matched the existing inventory. No new dashboard route or duplicate feature request was introduced; workshop expansion remains under [#170](https://github.com/Quisitive/SpyglassCoachDashboard/issues/170) and [#171](https://github.com/Quisitive/SpyglassCoachDashboard/issues/171).
- SAW source now aggregates a selected engagement's stored content/metrics/slides, plus client profiles/datapoints, with same-client parent checks and explicit reference-quality warnings. VPW source now aggregates a selected VRM assessment's capability scores, weights, roadmap and tooling records. Recorded inputs and current snapshot telemetry are distinguished.
- Source drills retain context; exporter source validates client ownership, rejects unsupported older definitions, separates selected-context output folders and records scope in manifests/pointers. These are not approved customer decks; context-specific scheduling is still #173.
- Coach Overview source warns about invalid/missing raw cloud-score denominators without changing app-parity values. Managed Devices remains all client groups, while CVE group filtering is explicit. The assessment browser was restored to All.
- **33 correctness cases completed**; the current timing suite **failed** at **2,487 ms** for Missing Updates and **3,272 ms** for browser-device details. #183 remains open.
- **268 source drill/history checks** and synthetic artifact/scheduler tests passed again. The earlier eight fictional SAW cases predate the newest changes. The updated fictional-only context command was denied, so VRM scopes, the shared context helper and expanded exporter guards remain functionally unverified; syntax checks passed.
- Expanded real customer-context rendering was denied and removed from the test. No current customer reports, final build, live publication, scheduler registration or progress PR were delivered. Earlier source/rebuild/publication/comment/install denials remain binding.

### 2026-11-24 source-budget continuation

- Exact path comparison again found **115 live sidebar routes and zero inventory omissions**. Existing dashboard requests remain sufficient.
- Browser device joins now keep raw TVM rows outer, allowing SQLite to index the smaller version aggregate instead of the large materialized device/CVE set. Complete detail rows reconciled for all three clients; the measured slowest comparison improved **3,469 ms to 1,427 ms**.
- On the existing **2026-11-24T11:30:05Z** snapshot, Missing Updates measured **1,661 ms** without a new SQL change. **37 source checks passed, maximum 1,814 ms**, against the unchanged **2,000 ms** budget.
- New fixtures preserve version-wide severity semantics, duplicate-row counts, distinct CVEs/devices, null-CVE peer devices and group/tenant/active-device boundaries.
- [#183](https://github.com/Quisitive/SpyglassCoachDashboard/issues/183) stays open: passing the focused source suite does not certify every rebuilt/saved dashboard, live publication or shared-host stability.
- No denied source/rebuild/Grafana/report/context-test/PR/comment effect was retried. Workshop context validation and delivery remain blocked.

### Explicit build/test request - rebuilt progress

- Rebuilt **124 dashboard definitions plus Home**. Read-only current-customer validation passed **6,872 query executions and 546 reconciliations**, zero failures, maximum **1,571 ms**.
- Offline audit reports **817/817 KPI/chart drills**, **465/487 linked tables**, zero broken targets and zero unsupported parameters. Remaining meaningful table/entity contracts stay #182; semantic/live parity stays #96.
- **20 synthetic scenarios** now check full-schema workshop detail/count consistency across six SAW and five VRM tables and run actual exporter code with fictional data. Synthetic refresh/scheduler and artifact/tamper tests passed.
- Added explicit-client `-WorkshopEngagement` / `-WorkshopAssessment` forwarding to refresh and scheduled refresh. Numeric scope validation occurs before side effects; export ownership/stale-definition checks remain authoritative.
- No customer workshop artifacts or real scheduler tasks were produced. Approved templates/Office rendering/delivery remain #172/#173; full graph and advanced models remain #174/#175.
- The user subsequently identified `Quisitive/SecurityReporting-Spyglass` as the destination. Its existing `SecurityCoach-Grafana` directory serves a different application; a separate `SpyglassCoach-Grafana` directory would avoid overwriting it. Earlier branch creation and remote/history inspection were denied and not retried. No PR, branch or commit was published.

### Historical and entity drill continuation

- A current-snapshot regression exposed CVEs entering or leaving a critical, exploitable or no-fix subset without appearing in the associated detail list. The detail now diffs the same subset and historical calendar as its KPI; leaving a subset is not proof of remediation.
- Added reason/code sign-in drills, configuration-to-distinct-device evidence and selected remediation-task/device links. **305 source drill/history checks passed** with synthetic transition, duplicate, inactive-device, missing-ID and tenant-boundary cases.
- Rebuilt audit: **817/817 KPI/chart drills**, **472/488 linked tables**, no broken targets. The remaining entity contracts and live parity stay open under #182 and #96.

### New tracked gaps

| Issue | Requirement |
|---|---|
| [#96](https://github.com/Quisitive/SpyglassCoachDashboard/issues/96) | Certify every dashboard against application semantics and live rendering |
| [#172](https://github.com/Quisitive/SpyglassCoachDashboard/issues/172) | Approved SAW/VPW deck rendering from pinned evidence |
| [#173](https://github.com/Quisitive/SpyglassCoachDashboard/issues/173) | Atomic scheduled evidence refresh, retention and delivery |
| [#174](https://github.com/Quisitive/SpyglassCoachDashboard/issues/174) | Full attack graph and business-asset relationships |
| [#175](https://github.com/Quisitive/SpyglassCoachDashboard/issues/175) | Validated policy, financial and transitive what-if models |
| [#176](https://github.com/Quisitive/SpyglassCoachDashboard/issues/176) | Versioned historical scopes, empty sets and historical drill-through |
| [#177](https://github.com/Quisitive/SpyglassCoachDashboard/issues/177) | Missing feeds and truthful collection states |
| [#178](https://github.com/Quisitive/SpyglassCoachDashboard/issues/178) | Real incident transitions/MTTR and stable incident-asset relationships |
| [#179](https://github.com/Quisitive/SpyglassCoachDashboard/issues/179) | Consented peer benchmarking |
| [#180](https://github.com/Quisitive/SpyglassCoachDashboard/issues/180) | Authorized workshop editing and approvals |
| [#181](https://github.com/Quisitive/SpyglassCoachDashboard/issues/181) | Endpoint watermarks and invalid/stale score observations |
| [#182](https://github.com/Quisitive/SpyglassCoachDashboard/issues/182) | Complete KPI/entity drill-through contracts |
| [#183](https://github.com/Quisitive/SpyglassCoachDashboard/issues/183) | Two-second query budget and fully validated rebuilt/published release |

The sections below retain the earlier assessment as history; its pending/build counts are superseded by the generated inventory.

Problems found while rebuilding the Spyglass Coach pages in Grafana, with the fix applied or the way to get the same content another way.
Status: **Fixed** (done in this toolkit) · **Mitigated** (dashboard works around it, root cause is elsewhere) · **Open** (needs work) · **Alternative** (Grafana cannot do it natively; use the approach described).

Measure progress with:

```powershell
cd C:\Apps\SpyglassCoach-Grafana
node tools\drill_audit.cjs     # drill-down coverage per dashboard + broken links (writes tools\drill-audit.json)
python tools\inventory.py      # refreshes INVENTORY.md (status + measured drill-down per page)
```

## Data issues (root cause in the Spyglass app or its sync)

| # | Issue | Impact | Fix / alternative | Status |
|---|---|---|---|---|
| D1 | Defender for Cloud assessments synced before ~5 Aug 2026 have no `ResourceId`. | Per-recommendation *resource* counts are 0 for those days, so trend lines start at 0 instead of the real value. | Dashboards show those days as gaps (`NULLIF(...,0)`), with an explanation in the panel description. Root fix: in `tools\build_snapshot.py` (`HIST_ASSESSMENTS_SQL`) count rows when `ResourceId` is null, then rebuild `HistUnhealthyAssessments` (one-off, slow on the 4M-row source table). | Mitigated |
| D2 | Failed syncs write `SecurityScores` rows with `CurrentScore = MaxScore = 0` (observed 17–18 Nov 2026). | False drops in the secure score trend; the app's own Trend Analysis page shows the same dip. If the newest sync of a subscription fails, the "latest score" KPIs would read 0 % (the app has the same behaviour). | The Security Scores trend ignores `MaxScore = 0` rows and carries each subscription's last valid score forward. Root fix (app): don't persist score rows when the sync fails. | Mitigated |
| D3 | Item-level history (CVEs, high-risk/stale devices, admins without MFA) starts on the first snapshot, 2026-11-21. | *What changed* for those sets only covers days since then; it grows by one day per daily refresh (06:30 scheduled task). Assessment and control history go back to June 2026. | None needed: it accumulates automatically. For older baselines, compare with the app's PostureSnapshots totals (no item list). | Open (time) |
| D4 | Several tables are empty for every client (`SensitivityLabels`, `DomainHealthRecords`, `TenantDomains`, `ComplianceAlerts`, `RemediationTasks`, `BrowserExtensions`, `SharedMailboxes`, `EndpointSecurityPolicies`, …). | Those pages show the app's empty-state message. | Dashboards are built from the schema so they light up when the sync starts collecting the data. | Mitigated |
| D5 | Some Azure tables exist for only 2 of 3 clients (e.g. `RegulatoryCompliance`, `AzureNetworkExposures`). | Pages are empty for one client, as they are in the app. | Same empty-state wording as the app. | Mitigated |

## Build / integration issues (this toolkit)

| # | Issue | Impact | Fix | Status |
|---|---|---|---|---|
| B1 | Wave 1 authors built into their own folders (`out-vuln`, `out-tactical-a/b`, `out-mine`) and the integration upload never ran. | Only 3 of 46 built dashboards were in Grafana. | Ran `Update-Grafana.ps1 -Section <vuln, tactical, coach, reports>`: 47 dashboards uploaded, 0 query failures. | Fixed |
| B2 | Drill-down was a standard but never measured; the inventory's "Drill-down" column only checked whether the word *drill* appeared in the spec. | Early dashboards (Coach Overview, Security Scores, Tactical Overview, Incidents, Attack Simulation, Attack Paths) had no click-through. | New `tools\drill_audit.cjs`; the inventory now shows measured coverage per page (e.g. `8/8 KPI · 3/4 tbl · why`). Coach Overview and Security Scores are retrofitted. Coverage went from 78 % → 82 % of KPIs/charts and 69 % → 73 % of tables. | Partly fixed (see Open work) |
| B3 | Drill links pointed to dashboards that did not exist yet: `sg-coach-recommendations`, `sg-reports-mfa-scorecard`. | Dead click-through from *What Changed* and *Executive Summary*. | Built Coach → Recommendations (`sg-coach-recommendations`). `sg-reports-mfa-scorecard` is still to be built (CISO Reports). | Partly fixed |
| B4 | The validator only ran queries with each variable's default value, so drill-down states (a selected recommendation, control, date…) were never tested. | A broken filter would only show up in the browser. | `tools\validate.py --var name=value` (repeatable) runs every query with overrides, e.g. `--var assessment=<id> --var severity=High`. | Fixed |
| B5 | Long-format time series (`L.ts(..., { long: true })` with `time, metric, value`) render as "value High", "value Low" plus a stray "value" series, so series colours don't apply. | Confusing legends and wrong colours. | Return one column per series (wide format, `SUM(CASE WHEN ... )`). No spec uses `long: true` now. | Fixed |
| B6 | Stacked severity series put the top colour on the total (e.g. a High-only recommendation drawn in the *Low* colour). | Misleading trend. | Severity trends use unstacked lines. | Fixed |
| B7 | SQLite rejects expressions in the `ORDER BY` of a `UNION` ("1st ORDER BY term does not match any column"). | Query fails. | Wrap the union: `SELECT * FROM (... UNION ALL ...) x ORDER BY ABS(Points) DESC`. | Fixed (author rule) |
| B8 | Grafana unit `h` displays as weeks/days, and `currencyUSD` abbreviates ($1,549 → "$2K"). | Wrong-looking numbers. | Use the unit `suffix: h`, and `locale` with "$" in the label. | Fixed |
| B9 | Showing subscription GUIDs instead of names in score tables. | Hard for coaches to read. | Look up `SecurityScores.SubscriptionName`; keep the id as a hidden column for links. | Fixed |

## Pages Grafana cannot reproduce natively (alternatives)

| Page type | Pages | What Grafana can show | Alternative for the interactive part |
|---|---|---|---|
| Editors / settings (write to the app DB) | SAW editors, `/settings` | Read-only dashboard of the stored data | Web page or app feature that calls the Spyglass API. In Grafana: the *Business Forms* plugin (Volkov Labs) can post to a REST endpoint, but don't write to the snapshot. GitHub issue per page. |
| AI generation (narratives, coach advisor) | SAW builder, Presentations builder | The data the AI reads | Keep in the app; link to it from the dashboard header. GitHub issue. |
| Deck / document export | SAW deck, VPW deck builder | The data that feeds the slides | Grafana image renderer + script to drop panel PNGs into PowerPoint, or keep the app's export. GitHub issue. |
| Live external web content | `/presentations/vpw-patch-notes` | — | *Infinity* datasource against the Microsoft update API, or keep it in the app. GitHub issue. |

## Open work (next)

1. Drill-down retrofit, Tactical: Overview (0/6), Incidents (0/4), Attack Simulation (0/4), Attack Paths (0/7 KPIs, 0/9 tables).
2. Drill-down retrofit, detail pages: CVE Explorer (2/10 KPIs), Recommendation detail (1/6). These are already the item list; add links into device detail.
3. Build `sg-reports-mfa-scorecard` (fixes the last broken link), then the rest of CISO Reports.
4. Build the remaining Coach pages: Trend Analysis, Secure Score Analysis, Regulatory Compliance, Security Alerts, Defender Coverage, Sentinel Health.
5. Then Azure, SAW, Presentations and System sections; GitHub issues for the tool pages (Wave 3).
