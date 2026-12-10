# Spyglass Coach → Grafana: dashboard plan and assessment

Source: Spyglass Coach app (http://localhost:5000, repo `Quisitive/SpyglassCoachDashboard`), 8 nav sections, 115 pages, all backed by
`C:\ProgramData\SpyglassSecurityReports\reports.db` (SQLite, 99 tables). Target: Grafana at http://127.0.0.1:3300, one dashboard per app page,
same KPIs/filters/thresholds as the razor code, plus coach-grade drill-down.

## 1. How every page is assessed

| Question | How it is answered | Effect |
|---|---|---|
| What data does the page read? | Tables referenced by the razor page and the service classes it injects | Defines the SQL and the snapshot tables needed |
| Is there data, for which clients? | Row counts per client in the snapshot | Pages with no data are still built (schema-correct) and marked *no data synced* |
| Is it a data view or a tool? | Markers in the page: edit/save actions, AI calls, deck/document generation, external web calls | Data views → dashboard. Edit/save, AI, deck export, external web → GitHub issue (webpage or service work), with a dashboard for any read-only part |
| Which drill-downs does it need? | Entities the page lists (device, CVE, user, incident, assessment, recommendation) and KPIs that trend | Click-through to the item list, item detail dashboards, and *What Changed* |

## 2. Approach by page type

| Type | Grafana build | Pages |
|---|---|---|
| **Dashboard** | SQL panels against the read-only snapshot; client dropdown; page filters as variables | see inventory |
| **Dashboard (no data synced yet)** | Built from the schema so it lights up when the sync starts; noted in the header | 5 |
| **Dashboard + issue** (SAW editors, Settings) | Dashboard for what the page shows; issue for editing/saving (needs a web front end that writes to the app DB or its API) | 6 |
| **Partial** (SAW builder, SAW deck, VPW deck builder) | Dashboard for the data feeding the deck; issue for AI generation / PowerPoint export | 3 |
| **Issue only** (VPW patch notes) | Pulls Microsoft patch notes from the web at view time; no stored data | 1 |

## 3. Cross-cutting standards (apply to every dashboard)

1. **Fidelity:** same filters as the razor/service code: latest sync batch, active devices (Active + seen ≤ 30 days), org-scoped TVM rows, distinct CVE/device counts, the app's thresholds and severity order.
2. **Drill-down:** every KPI/chart clicks through to the items it counts (counts reconcile); every entity row links to its detail dashboard; trending KPIs link to *What Changed*.
3. **Page filters:** the app's page-level filters (e.g. *CVE Device Group* on Coach Overview, severity, status) become Grafana variables.
4. **Quality gates:** every query runs for every client with 0 failures and < 2 s (`tools\validate.py`); dashboards pass the kit's JSON check; key numbers are spot-checked against the app; each section is reviewed in the browser.
5. **Empty states:** the app's wording; never a silent blank panel.

## 4. New dashboards that the app doesn't have (drill-down targets)

| Dashboard | uid | Purpose |
|---|---|---|
| What Changed | `sg-changes` | KPI movement + New/Resolved CVEs, devices, admins without MFA, Defender recommendations, Secure Score controls since any date |
| User Detail | `sg-tactical-user` | Everything about one user: profile, MFA, sign-ins, risk, roles, licences, audits |
| Device Detail | `sg-vuln-device` | One device: CVEs, software, misconfigurations, owner, health (app route `/vuln/device/{id}`) |
| Recommendation Detail | `sg-vuln-recommendation` | One TVM recommendation: affected devices and CVEs (app route `/vuln/recommendation/{id}`) |
| CVE Explorer (filtered) | `sg-vuln-cve-explorer` | Any CVE list by severity / exploitability, or one CVE |

## 5. Sequencing

| Wave | Scope | Why first |
|---|---|---|
| 0 | Framework: snapshot + change history, generator, validator, drill-down helpers, reference dashboard (Executive Summary), What Changed | Everything else depends on it |
| 1 (parallel) | One author per section group: Coach + Azure + System · CISO Reports · Vulnerability (owns device/CVE/recommendation detail) · Tactical A (owns incidents) · Tactical B (owns user detail) · SAW + Presentations | Sections share no files; detail-dashboard owners fixed up front so links resolve |
| 2 | Integration: full build, validation of all sections, upload, cross-section link check (every drill target exists), browser review per section, inventory refresh | Catches broken links and layout issues between authors |
| 3 | GitHub issues for tool pages and gaps; README; commit toolkit (no data) to `SecurityReporting-Spyglass` | Hand-off |

## 6. Data-driven limits (known up front)

* Tables with no rows for any client: `SensitivityLabels`, `DomainHealthRecords`, `TenantDomains`, `ComplianceAlerts`, `RemediationTasks`, `RemediationTaskExposedDevices`, `BrowserExtensions`, `SharedMailboxes`, `EndpointSecurityPolicies`, `SawWorkspaceItems`, `SawClientAliases`.
* Several Azure/Defender-for-Cloud tables exist for only 2 of 3 clients (e.g. `RegulatoryCompliance`, `AzureNetworkExposures`), so some pages are empty for one client, as they are in the app.
* Item-level history for CVEs/devices/MFA starts 2026-11-21 (daily refresh at 06:30 extends it); Defender for Cloud assessment history goes back to June 2026.
