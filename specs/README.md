# Authoring Spyglass Coach Grafana specs

## Current continuation workflow

`build.cjs` retains authored specs and supplies explicit evidence-only fallbacks for every missing cached app route through `specs/_evidence.js`.
New analytical/workshop views are in `specs/_analysis.js`. Evidence-only is **not** certified application KPI parity.
The cached catalog is used because access to the separate source repository was blocked.

```powershell
node build.cjs --out out-assessment
node tools\verify_dashboards.cjs
node tools\test_query_fixes.cjs
node tools\test_drill_contracts.cjs
node tools\test_verify_dashboards.cjs
node tools\test_issue_blockers.cjs
node tools\test_dashboard_features.cjs
node tools\test_dashboard_feature_snapshots.cjs
node tools\test_workshop_artifacts.cjs
node tools\test_workshop_context.cjs
node tools\drill_audit.cjs --offline --out out-assessment
node tools\export_workshop.cjs --check
node tools\refresh_inventory.cjs
```

Use `node tools\verify_dashboards.cjs --out out-assessment --results out-assessment\validation-results.json` to keep verification results with a specific build. Unsupported drill parameters fail verification. The Node-based SQLite tests were run on Node 22.22.0.
The live drill audit uses anonymous access or the optional `GRAFANA_API_TOKEN` environment variable; do not put credentials in the command line or repository. A failed live check returns a nonzero exit status; use `--offline` for an explicitly offline audit.
The local Grafana startup script grants anonymous Viewer access on loopback. Treat the snapshot and every dashboard as sensitive; this setup is not a tenant isolation or production access-control design.
The commands above are workflow documentation, not authorization to retry denied builds, tests or customer rendering.
`test_issue_blockers.cjs` uses an in-memory fictional dataset and requires no customer snapshot.
The MFA scorecard counts observed registration records, separates unknown registration and admin states, and filters its uncapped roster with `mfaPopulation`.
Its daily posture snapshot and current registration evidence have separate capture times; a mismatch is not proof of remediation.
MFA domain rows use `domainKey` for exact domain selection and distinguish unknown capability from explicitly not capable; the domain chart link remains client-wide.
Top Risks orders keyed CVEs by observed exploitability, critical severity, affected devices and CVSS; linked recommendations require a unique same-client recorded reference.
Recommendations cover all CVE groups in the selected device group, regardless of the CVE-group filter; remediation tasks are client-wide.
Posture Trend uses the same baseline query as What Changed and retains the daily snapshots' original scope, not the current group filter.
Linked Identity Risk requires a unique same-client UPN for MFA/risk and a unique Entra ID plus exact principal-ID match for user-typed role assignments.
The CVE what-if accepts one or two observed CVEs, deduplicates device/CVE pairs and retains unknown CVE IDs as residual exposure; it does not simulate graph propagation.
It seeks selected CVEs and affected devices instead of grouping the whole exposure table for each panel; the source snapshot must have SQLite 3.35+.
`test_dashboard_features.cjs` uses fictional in-memory records; `test_dashboard_feature_snapshots.cjs` reads the latest snapshot without writing or exporting customer data and checks reconciliation and the 2,000 ms budget.
Workshop evidence availability reports scoped row counts, not approval, completeness or readiness for a customer deck.
Attack-path node links select the recorded node ID and kind for the selected day. A user link requires one same-client UPN match in the current inventory.
Device links remain unavailable until the collector supplies `EntityIds.MdeMachineId`; an exposure graph `NodeId` is a different identifier.
Recorded-node change counts compare the latest entity batch for each recorded day and are unavailable when a batch, node ID or entity kind is missing.
Entering or leaving the recorded choke-point set is not proof of graph-wide change or remediation.
The comparison queries use SQLite 3.35 or later for `AS MATERIALIZED`; verify the deployed datasource supports it.
An approved export requires an explicit `--client` argument; do not run bulk customer exports.
The exporter produces JSON/CSV/printable HTML and an abbreviated original-theme PowerPoint evidence draft, not an approved customer deck or automatically approved narrative.
It pins time to the snapshot watermark, records snapshot/dashboard/query hashes, marks capped lists and never writes to source/snapshot databases.
`--check` executes the queries and renders **every format in memory**, including CSV and PowerPoint, without publishing client files.
Publication uses immutable content-hashed versions with checksums and an atomic `latest.json` pointer under `briefings\<client-key>\<workshop>`.
Atomicity is per workshop pack, not across both workshops or the entire refresh job. Consumers must read the version named by the pointer, not legacy loose files.
All requested packs are rendered before publication begins. Failed staging/pointer writes leave that pack's previous pointer unchanged.
Synthetic tests cover escaping, deterministic ZIP/XML relationships, failed writes, tampering and mocked scheduling; real Office opening/rendering remains unverified.

Workshop source supports SAW `--engagement` and VPW `--assessment` (default `All`). Select an explicit owning client for a non-All context, including in `--check` mode.
Selected contexts require rebuilt dashboard definitions declaring the corresponding variable; older outputs are rejected rather than silently ignoring selection.
Selected exports use hashed `engagement-<hash>` or `assessment-<hash>` subdirectories beneath the workshop folder; manifests/pointers carry variables.
SAW aggregates same-client engagement children plus recorded client profiles/datapoints. VPW aggregates client-owned VRM assessments and their capability scores, weights, roadmap and tooling.
All is general evidence, not a merged customer deck. Recorded dates do not make current snapshot telemetry historical as of the workshop/assessment.
`tablePanels` optional `filter`, `linkVars` and `cols` keep count/detail filters and context-preserving links consistent. Reuse the parent-client scope rather than trusting a supplied record ID.
After the explicit build/test request, 20 synthetic scenarios passed with full-schema count/detail reconciliation across six SAW and five VRM tables and actual exporter code against fictional data.
Customer-context report rendering remains separately blocked, including in-memory `--check`; no current customer reports were generated.

Refresh requires an explicit Grafana credential: pass `-Credential (Get-Credential)` or use a Windows-protected `.clixml` file.
Create the file outside the repository with `Get-Credential | Export-Clixml -LiteralPath 'C:\Secure\grafana.clixml'`, restrict access to the scheduled-task user, and never commit it.
Windows protects the password for the exporting user on that machine; recreate the file if the task identity or machine changes. The username and file path are not secret-protected.
After authorizing a specific client's exports, a full refresh or data-only refresh can opt in with `Update-Grafana.ps1 -CredentialPath 'C:\Secure\grafana.clixml' -WorkshopClient 'Approved client'`.
Scheduled refresh requires the same-user protected file and can opt in with `Register-ScheduledRefresh.ps1 -CredentialPath 'C:\Secure\grafana.clixml' -WorkshopClient 'Approved client' -TaskName 'Spyglass approved client refresh'`.
Use a separate task name to avoid unintentionally replacing an existing task. Default scheduling exports no workshop data; partial-section refreshes reject workshop export.
Both scripts accept optional `-WorkshopEngagement '1' -WorkshopAssessment '2'` for recorded IDs owned by the explicit `-WorkshopClient`.
Only `All` or numeric IDs are accepted; selected IDs without a client fail before side effects. IDs reach the exporter literally, where ownership and rebuilt-definition support are validated.
Scheduling/refresh forwarding and no-export defaults passed isolated mocks; no real task was registered.
The scheduler uses the full `out` dashboard directory, which must contain rebuilt workshop definitions. No customer-export jobs were registered or run in this session.
Approved templates, Office rendering, authorization/encryption, retention and operational delivery remain tracked in #172/#173.
The explicit request enabled rebuilding 124 definitions plus Home. Offline verification passed 6,872 current-customer query executions and 546 reconciliations, zero failures, maximum 1,571 ms.
Live publication and client report export remain separate gates. Use `node tools\refresh_inventory.cjs out-assessment --preserve-notes` to refresh structured/table inventory without discarding recorded context.

Current vulnerability views default to **All device groups**. Reuse `scope.js` and its group variable; `L.dash` preserves URL-encoded client/group context.
Its TVM scope enumerates stored groups before indexed active-device lookups, keeping the existing `(ClientName, MachineGroups, DeviceId)` index usable for All.
The `IS` group comparison intentionally preserves NULL-group rows in All; selected groups, raw row multiplicity and tenant boundaries are unchanged.
Coach, vulnerability helpers and browser queries share this scope. Source correctness checks cover its NULL-group and duplicate-CVE cases.
Browser device joins use `CROSS JOIN` to keep raw TVM rows outer and let SQLite index the smaller version aggregate, avoiding a large automatic index on the raw rows.
The 2026-11-24 source suite passed 37 checks, maximum 1,814 ms, with the 2,000 ms threshold unchanged. It used the existing snapshot built at 2026-11-24T11:30:05Z.
Fixtures cover version-wide severity, duplicate CVEs, identical names, null-CVE peer devices and group/tenant/active-device boundaries. Focused source success is not a saved/rebuilt/live release certificate; #183 remains open.
Coach Overview labels raw app-parity score semantics and warns about invalid/missing cloud denominators. Managed-device totals remain all selected-client groups, independently of CVE group filtering.
Historical `HistCves` and daily app posture metrics retain the original scope. Label them and do not interpret a scope change as remediation.
Historical CVE details diff the selected full, critical, exploitable or no-fix set against the same recorded-day calendar as its KPI. Entering or leaving a subset can be a classification change rather than a new or remediated CVE.
Sign-in failure links preserve the exact reason/code pair and time range; reason text in copied URLs should be treated as sensitive.
Configuration links preserve the complete grouped key, client and device scope. All devices means the active fleet; selecting a specific device includes its recorded rows even if inactive. Affected-device counts are distinct, while detail rows can contain duplicate source records.
Remediation-task links select a snapshot record using its Task ID and row ID. Keys may become stale after refresh; a missing Task ID or empty exposed-device feed does not prove absence of exposure. Provider-reported target/fixed counts may differ from linked evidence.
Build output is non-destructive: it overwrites named generated files, never recursively deletes a directory. Use the output index as the authoritative list.

Each app page (`@page "/route"` in `C:\Apps\_src\SpyglassCoachDashboard\src\SpyglassSecurityReports\Components\Pages\**`) becomes **one spec file**:
`specs/<section>/<route-slug>.cjs`. `node build.cjs` turns specs into Grafana dashboards (`out/`), `python tools/validate.py` runs every query for every client, `Update-Grafana.ps1` uploads.

Reference implementation: `specs/reports/executive-summary.cjs`. Read it first.

## Spec shape

```js
module.exports = {
  route: "/coach/overview",          // exact @page route of the razor page (used for the uid and the header)
  title: "Coach Overview",           // same title as the app's nav item
  desc: "One sentence on what the page answers.",
  note: "optional caveat shown in the header",
  time: { from: "now-180d", to: "now" },   // optional; only matters for trend panels
  panels: (L) => [ L.row("Section"), L.stat(...), L.table(...), ... ]
};
```

Layout is automatic: panels flow left-to-right on a 24-column grid (`w`, `h` options), `L.row(title)` starts a new section. Mirror the app page's order: banner/KPIs first, then charts, then detail tables.

## Helpers (`lib.cjs`)

| Helper | Use | Key options |
|---|---|---|
| `L.stat(title, sql, o)` | KPI card; SQL returns one row, one numeric column | `w,h, unit ('percent','none','short','currencyUSD','dateTimeFromNow'), decimals, color, steps [[null,C.green],[1,C.red]], colorMode ('background'|'value'), noValue, desc` |
| `L.gauge(title, sql, o)` | 0-100 score gauge | `steps, min, max, unit` |
| `L.table(title, sql, o)` | detail grid | `cols: { Col: { width, unit, color:{Value:colour}, badge:{Value:colour}, steps, bg:true, gauge:[0,100], link:'url ${__value.raw}', wrap, hidden, name } }, sortBy:['Col',true], wrap, cellHeight, noValue` |
| `L.bar(title, sql, o)` | first column = category text, other columns = numeric series | `horizontal, stacked, colors:{Series:colour}, color, unit, legend:false` |
| `L.pie(title, sql, o)` | donut: rows of (label, value) | `colors:{Label:colour}, legendTable, pie:true` |
| `L.ts(title, sql, o)` | trend; SQL returns `time` (unix seconds INTEGER) + numeric columns | `colors, min, max, unit, stacked, bars, long:true` (time,metric,value long format) |
| `L.bargauge(title, sql, o)` | ranked bars: rows of (label, value) | `max, unit, steps, color` |
| `L.text(title, markdown, o)` | explanatory text / callouts | `w,h` |
| `L.row(title)` | section header | |

Colours: `L.C.cyan/blue/navy/purple/green/red/orange/amber/grey/teal/pink`, severity map `L.SEV` (Critical/High/Medium/Low/Informational).

## SQL rules (SQLite, read-only snapshot `data/spyglass-*.db`)

* Always filter by the selected client: `WHERE ClientName = ${client:sqlstring}` (the `Clients` table uses `Name`). In a JS template literal write `\${client:sqlstring}`.
* **Current state** tables already contain only each client's latest sync batch, so no `MAX(SyncedAt)` sub-query is needed. This includes the append-only tables `SecurityAssessments`, `ControlProfiles`, `PolicyCompliance`, `GraphSecureScoreControls`, `GraphSecureScoreProfiles`, `AttackPath*`. Full history for trend panels: `ControlProfiles_History`, `PolicyCompliance_History`, `GraphSecureScoreControls_History`, `AttackPath*_History`, plus the trend tables `PostureSnapshots` (daily), `SecurityScores`, `GraphSecureScores`, `AttackPathSnapshots`, `EntraAccountSnapshots`, `CloudDiscoverySnapshots`, `VrmToolingSnapshots`, `SyncLogs`; `SecurityAssessmentsDaily(ClientName, Day, Status, Severity, Assessments)` replaces the 4M-row assessment history.
* **Active devices**: join/filter with `ActiveMachines(ClientName, MachineId)`. Current TVM views use the explicit selected-group filter from `scope.js` (All by default), plus the active-device set. Count CVEs with `COUNT(DISTINCT CveId)` and devices with `COUNT(DISTINCT DeviceId)`. Do not assume older historical aggregates share this scope.
* `Vulnerabilities` only holds CVEs exposed in the fleet (catalogue rows with no exposure were dropped).
* Times are ISO-8601 TEXT. For time series: `CAST(strftime('%s', col) AS INTEGER) AS time` and filter with `CAST(strftime('%s', col) AS INTEGER) >= ${__from:date:seconds}` (escape as `\${__from:date:seconds}` inside JS template literals; never use `$__unixEpochFrom()`, the plugin does not support it). For "days ago": `CAST(julianday('now') - julianday(col) AS INTEGER)`.
* Column aliases are the visible headers: alias every column with a readable name (`AS "Last seen"`). Order tables the way the app does; cap huge tables with `LIMIT 500` (state the cap in the title, e.g. "top 500 by CVSS").
* Keep each query under ~2 s (the validator flags slow ones). Prefer `IN (SELECT ...)` over correlated sub-queries on big tables (`TvmExports` 860k rows).
* Schema: `tools/schema.txt` (source DB; the snapshot has the same columns minus `Clients.ClientId`, plus the derived tables above). Inspect data with `python -c "import sqlite3;..."` against the newest `data/spyglass-*.db` (read-only).
* Never select secrets; there are none in the snapshot, but don't add columns like tokens if you find them.

## Fidelity bar ("Quisitive quality")

* Reproduce the page's **logic** from the razor `@code` block: same filters, thresholds, severity ordering, buckets and derived KPIs. Don't invent metrics. When the page computes something in C# you can't express in SQL, approximate faithfully and say so in `note`.
* Use the app's labels for KPIs/tables, severity colours (`L.SEV`), and the app's empty-state wording when the data is empty (`noValue`).
* Pages that are interactive tools (AI generation, editors, wizards, deck export, settings) are **not** dashboards: don't write a spec; list them in your report with a one-line reason and what a webpage/issue would need.
* Pages whose tables are empty for every client (e.g. `SensitivityLabels`, `DomainHealthRecords`, `RemediationTasks`, `ComplianceAlerts`, `BrowserExtensions`, `SharedMailboxes`, `TenantDomains`, `EndpointSecurityPolicies`) still get a spec built from the schema, with `note: "No data synced yet for any client"`.

## Drill-down (required: coaches use these tactically)

Every number must explain itself. A coach clicking a KPI, bar, slice or row should land on the **items behind it** and from there on the **item detail**.

1. **Every KPI / gauge / bar / pie gets `drill:`** pointing at the list of items it counts, filtered the same way, e.g.
   `L.stat("Critical CVEs", sql, { drill: L.dash("sg-vuln-cve-explorer", { severity: "Critical" }) })`.
   If the list is a table on the same dashboard, still add the drill to the dedicated detail dashboard when one exists. The list's row count must reconcile with the KPI (same filters).
2. **Every row that names an entity links to that entity's detail dashboard** via `cols: { Col: { link: L.dash(uid, { var: "${__value.raw}" }) } }` (or `${__data.fields["Column"]}` to pass another column). Canonical targets (build them if they are yours, link to them otherwise — the uid is stable even before the dashboard exists):

   | Entity | Detail dashboard uid | Variable(s) | Owner |
   |---|---|---|---|
   | Device | `sg-vuln-device` | `device` = MachineId | vuln |
   | CVE list / single CVE | `sg-vuln-cve-explorer` | `cve` (CveId or All), `severity` (All/Critical/High/Medium/Low), `exploitable` (All/Yes) | vuln |
   | Security recommendation (TVM) | `sg-vuln-recommendation` | `recommendation` = RecommendationId | vuln |
   | User | `sg-tactical-user` | `upn` = UserPrincipalName | tactical B (with members) |
   | Incident | `sg-tactical-incidents` | `incident` = IncidentId or All | tactical A |
   | Defender for Cloud assessment | `sg-coach-recommendations` | `assessment` = AssessmentId or All, `severity` | coach |
   | What changed (all tracked sets) | `sg-changes` | `since` = yyyy-mm-dd or `previous` | owner of the framework |

   Detail dashboards declare their variables with `vars: [L.drillVar("device", "Device")]` (text box, default `All`) and filter with
   `('${device}' = 'All' OR MachineId = '${device}')` (in template literals escape: `\${device}`).
3. **What changed / why**: for any KPI that trends, add a "Changes since previous snapshot" table (New / Resolved items) using the history tables, and link the KPI's delta to `sg-changes`:
   * `HistCves(ClientName, Day, CveId, Severity, Exploitable, NoFix, Devices, Software)` — org-scoped CVEs on active devices (reconciles with PostureSnapshots.CriticalVulns / TotalVulns / ExploitableVulns / ZeroDayVulns)
   * `HistHighRiskDevices(ClientName, Day, MachineId, DeviceName, OsPlatform, ExposureLevel, HealthStatus, LastSeen)` (= HighRiskDevices)
   * `HistStaleDevices(ClientName, Day, MachineId, DeviceName, OsPlatform, HealthStatus, LastSeen)` (= StaleDevices)
   * `HistAdminsNoMfa(ClientName, Day, UserPrincipalName, UserDisplayName)` (= AdminsWithoutMfa)
   * `HistUnhealthyAssessments(ClientName, Day, AssessmentId, DisplayName, Severity, Category, Resources)` — backfilled from June 2026
   * plus the app's own history: `ControlProfiles_History`, `PolicyCompliance_History`, `GraphSecureScoreControls_History`, `AttackPath*_History`, `SecurityScores`, `PostureSnapshots`.
   Hist* sets other than assessments start on the first snapshot (2026-11-21) and gain a day per refresh. Diff pattern (previous recorded day vs latest):
   ```sql
   WITH d AS (SELECT DISTINCT Day FROM HistCves WHERE ClientName = ${client:sqlstring} ORDER BY Day DESC LIMIT 2),
        cur AS (SELECT * FROM HistCves WHERE ClientName = ${client:sqlstring} AND Day = (SELECT MAX(Day) FROM d)),
        prev AS (SELECT * FROM HistCves WHERE ClientName = ${client:sqlstring} AND Day = (SELECT MIN(Day) FROM d) AND (SELECT COUNT(*) FROM d) = 2)
   SELECT 'New' AS Change, CveId, Severity, Devices FROM cur WHERE EXISTS (SELECT 1 FROM prev) AND CveId NOT IN (SELECT CveId FROM prev)
   UNION ALL SELECT 'Resolved', CveId, Severity, Devices FROM prev WHERE CveId NOT IN (SELECT CveId FROM cur)
   ```
4. **Remediation lists** are first-class: wherever the app shows "what to fix" (recommendations, unhealthy assessments, missing updates, admins without MFA, stale devices, risky users, failing policies), include a sortable table with severity/impact, affected count, and a link to the entity detail.

## Workflow (several authors work in parallel: always use your own section)

```powershell
cd C:\Apps\SpyglassCoach-Grafana
node build.cjs --section coach --out out-coach                     # build only your section
python tools\validate.py --out out-coach                           # run every query for every client
python tools\validate.py --out out-coach --only executive --verbose  # row counts per client per panel
.\Update-Grafana.ps1 -Section coach                                # build + validate + upload your section to Grafana
```

Use a separate named output directory for a full offline build. A full `Update-Grafana.ps1` refresh creates a new snapshot and uploads dashboards; run it only against an authorized environment with explicit credentials.
Grafana: `http://127.0.0.1:3300/d/<uid>?var-client=<client>` (uid = `sg-` + route slug, e.g. `sg-coach-overview`). Use the configured credentials for the instance.

Every spec must validate with 0 failures. Panels empty for **all** clients need a reason (no data synced) or a fix.
