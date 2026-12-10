const S = require("../scope.js");
const E = require("./_evidence.js");
const CL = S.CL;
const ENGAGEMENT = "${engagement:sqlstring}";
const SAW_CHILDREN = ["SawContentItems", "SawQuarterMetrics", "SawTopicSlides"];
const SAW_CONTEXT = ["SawEngagements", ...SAW_CHILDREN, "SawCustomerProfiles", "SawClientDatapoints"];
const VRM_CONTEXT = ["VrmAssessments", "VrmCapabilityScores", "VrmPillarWeights", "VrmRoadmapItems", "VrmToolingSnapshots"];
const recordContext = (table, selector) => {
  const selected = `e.ClientName=${CL} AND (${selector}='All' OR CAST(e.Id AS TEXT)=${selector})`;
  return { selected, valid: `(${selector}='All' OR EXISTS (SELECT 1 FROM ${table} e WHERE ${selected}))` };
};
const WINDOW = col => `CAST(strftime('%s', ${col}) AS INTEGER) BETWEEN \${__from:date:seconds} AND \${__to:date:seconds}`;
const CVES = `WITH exposed AS (
  SELECT t.CveId, MAX(t.CvssScore) AS CVSS, MAX(${S.exploit}) AS Exploitable,
    COUNT(DISTINCT t.DeviceId) AS Devices,
    MAX(t.SecurityUpdateAvailable = 'true') AS UpdateAvailable,
    MAX(t.VulnerabilitySeverityLevel = 'Critical') AS Critical
  FROM ${S.tvm} GROUP BY t.CveId)`;
const cveLink = L => L.dash("sg-vuln-cve-explorer", { cve: "${__value.raw:percentencode}", severity: "All", exploitable: "All" });
const deviceLink = L => L.dash("sg-vuln-device", { device: "${__value.raw:percentencode}" });
const activeRisk = `RiskState IN ('atRisk','confirmedCompromised') AND COALESCE(IsDeleted,0)=0`;
function vulnerabilities(L) {
  const go = extra => L.dash("sg-vuln-cve-explorer", { cve: "All", severity: "All", exploitable: "All", ...extra });
  return [
    L.row("Current vulnerability exposure (active devices, selected group)"),
    L.stat("Distinct critical CVEs", `SELECT COUNT(DISTINCT t.CveId) AS value FROM ${S.tvm} AND t.VulnerabilitySeverityLevel='Critical'`,
      { w: 6, color: L.C.red, drill: go({ severity: "Critical" }) }),
    L.stat("Distinct exploitable CVEs", `SELECT COUNT(DISTINCT t.CveId) AS value FROM ${S.tvm} AND ${S.exploit}`,
      { w: 6, color: L.C.orange, drill: go({ exploitable: "Yes" }) }),
    L.stat("Distinct exposed devices", S.tvmDeviceCount(),
      { w: 6, drill: go({}), desc: "Direct observed CVE exposure, not a transitive attack-graph blast radius." }),
    L.stat("Distinct CVEs", `SELECT COUNT(DISTINCT t.CveId) AS value FROM ${S.tvm}`, { w: 6, drill: go({}) }),
    L.table("Prioritization evidence (top 500, exploit then affected devices)", `${CVES}
      SELECT e.CveId AS CVE, e.Critical, e.Exploitable, e.Devices, e.CVSS, v.EpssScore AS EPSS,
        CASE e.UpdateAvailable WHEN 1 THEN 'Observed available' ELSE 'Not confirmed' END AS "Security update"
      FROM exposed e LEFT JOIN Vulnerabilities v ON v.ClientName=${CL} AND v.CveId=e.CveId
      ORDER BY e.Exploitable DESC, e.Critical DESC, e.Devices DESC, e.CVSS DESC, e.CveId LIMIT 500`,
      { h: 12, cols: { CVE: { link: cveLink(L) }, EPSS: { decimals: 4 } },
        desc: "Transparent ordering, not a proprietary risk score. EPSS is a provider observation, not predicted customer loss." }),
    L.table("Direct affected-device blast radius (top 500)", `SELECT t.DeviceId AS "Device ID", MAX(t.DeviceName) AS Device,
        COUNT(DISTINCT t.CveId) AS CVEs, COUNT(DISTINCT CASE WHEN ${S.exploit} THEN t.CveId END) AS Exploitable,
        COUNT(DISTINCT CASE WHEN t.VulnerabilitySeverityLevel='Critical' THEN t.CveId END) AS Critical
      FROM ${S.tvm} GROUP BY t.DeviceId ORDER BY Exploitable DESC, Critical DESC, CVEs DESC, t.DeviceId LIMIT 500`,
      { h: 12, cols: { "Device ID": { link: deviceLink(L) } },
        desc: "Deduplicated devices and CVEs. Do not sum per-CVE device counts as a fleet blast radius." })
  ];
}
function evidenceAvailability(L, tables, uid, contextName, valid, filterFor, scopeFor) {
  const rows = tables.map(table => `SELECT '${table}' AS "Evidence source",'${scopeFor(table)}' AS Scope,
      CASE WHEN NOT ${valid} THEN NULL ELSE COUNT(*) END AS "Recorded rows",
      CASE WHEN NOT ${valid} THEN 'Invalid selection' WHEN COUNT(*)=0 THEN 'No records observed' ELSE 'Records observed' END AS Status
    FROM ${E.source(table)} AND (${filterFor(table)})`).join(" UNION ALL ");
  return L.table("Workshop evidence availability (not approval)", rows, {
    h: 7, noValue: "No evidence availability information.",
    desc: "Counts cover the selected client and workshop context, regardless of record or evidence-table filters. They indicate recorded rows, not completeness, approval or customer-deck readiness.",
    cols: { "Evidence source": { link: L.dash(uid, {
      evidenceTable: '${__value.raw:percentencode}', record: "All", severity: "All", status: "All",
      [contextName]: `\${${contextName}:percentencode}`
    }), linkTitle: "Show this context's source records" } }
  });
}
function sawContext(L) {
  const uid = E.uidOf("/saw/evidence-pack");
  const { selected, valid } = recordContext("SawEngagements", ENGAGEMENT);
  const filterFor = table => `${valid}` + (table === "SawEngagements" ?
    ` AND (${ENGAGEMENT}='All' OR CAST(t.Id AS TEXT)=${ENGAGEMENT})` :
    SAW_CHILDREN.includes(table) ? ` AND EXISTS (SELECT 1 FROM SawEngagements e WHERE e.Id=t.EngagementId AND e.ClientName=${CL})
      AND (${ENGAGEMENT}='All' OR CAST(t.EngagementId AS TEXT)=${ENGAGEMENT})` : "");
  return [
    L.table("Workshop context selection", `SELECT CASE WHEN ${ENGAGEMENT}='All'
        THEN 'All recorded engagements - general evidence, not a merged customer deck'
        WHEN EXISTS (SELECT 1 FROM SawEngagements e WHERE ${selected})
        THEN 'Selected recorded engagement - telemetry remains current to the pinned snapshot'
        ELSE 'Engagement not found for this client - do not use as an engagement briefing' END AS Selection,
        (SELECT COUNT(*) FROM SawEngagements e WHERE ${selected}) AS "Selected engagements",
        (SELECT BuiltAt FROM SnapshotInfo) AS "Telemetry snapshot (UTC)",
        'Client profiles/datapoints are current recorded inputs; workshop dates do not time-travel telemetry' AS Interpretation`,
      { h: 5, links: [{ title: "Selected workshop engagement records", url: L.dash(uid, {
        evidenceTable: "SawEngagements", record: "All", severity: "All", status: "All", engagement: "${engagement:percentencode}"
      }) }] }),
    L.table("Workshop reference quality (client-wide)", SAW_CHILDREN.map(table =>
      `SELECT '${table}' AS Source,COUNT(*) AS "Missing or cross-client engagement references" FROM "${table}" t
        WHERE t.ClientName=${CL} AND NOT EXISTS (
          SELECT 1 FROM SawEngagements e WHERE e.Id=t.EngagementId AND e.ClientName=${CL})`).join(" UNION ALL "),
      { h: 5, desc: "Client-wide counts regardless of engagement selection. Invalid references are excluded from scoped workshop evidence, not silently treated as valid context." }),
    evidenceAvailability(L, SAW_CONTEXT, uid, "engagement", valid, filterFor,
      table => ["SawCustomerProfiles", "SawClientDatapoints"].includes(table) ? "Client-wide input" : "Engagement"),
    ...SAW_CONTEXT.flatMap(table => {
      return E.tablePanels(L, table, uid, {
        filter: filterFor(table), linkVars: { engagement: "${engagement:percentencode}" },
        ...(table === "SawEngagements" ? { cols: { Title: {
          link: L.dash(uid, { engagement: '${__data.fields["Record ID"]:percentencode}', evidenceTable: "All", record: "All", severity: "All", status: "All" }),
          linkTitle: "Open this workshop's scoped evidence"
        } } } : {})
      });
    })
  ];
}
function vrmContext(L) {
  const uid = E.uidOf("/presentations/vpw-evidence-pack");
  const assessment = "${assessment:sqlstring}";
  const { selected, valid } = recordContext("VrmAssessments", assessment);
  const filterFor = table => `${valid} AND (${assessment}='All' OR CAST(t.${table === "VrmAssessments" ? "Id" : "AssessmentId"} AS TEXT)=${assessment})`;
  return [
    L.table("VRM assessment context selection", `SELECT CASE WHEN ${assessment}='All'
        THEN 'All recorded assessments - general evidence, not a merged maturity assessment'
        WHEN EXISTS (SELECT 1 FROM VrmAssessments e WHERE ${selected})
        THEN 'Selected recorded assessment - telemetry remains current to the pinned snapshot'
        ELSE 'Assessment not found for this client - do not use as an assessment briefing' END AS Selection,
        (SELECT COUNT(*) FROM VrmAssessments e WHERE ${selected}) AS "Selected assessments",
        (SELECT BuiltAt FROM SnapshotInfo) AS "Telemetry snapshot (UTC)",
        'Maturity, weights, tooling and roadmap are recorded inputs, not inferred coverage or remediation forecasts' AS Interpretation`,
      { h: 5, links: [{ title: "Selected assessment records", url: L.dash(uid, {
        evidenceTable: "VrmAssessments", record: "All", severity: "All", status: "All", assessment: "${assessment:percentencode}"
      }) }] }),
    evidenceAvailability(L, VRM_CONTEXT, uid, "assessment", valid, filterFor, () => "Assessment"),
    ...VRM_CONTEXT.flatMap(table => E.tablePanels(L, table, uid, {
      filter: filterFor(table),
      linkVars: { assessment: "${assessment:percentencode}" },
      ...(table === "VrmAssessments" ? { cols: { "Assessment Name": {
        link: L.dash(uid, { assessment: '${__data.fields["Record ID"]:percentencode}', evidenceTable: "All", record: "All", severity: "All", status: "All" }),
        linkTitle: "Open this assessment's scoped evidence"
      } } } : {})
    }))
  ];
}
function mfa(L) {
  const list = population => L.dash("sg-reports-mfa-scorecard", { evidenceTable: "MfaRegistrations", record: "All", mfaPopulation: population });
  return [
    L.row("Identity control exposure"),
    L.stat("MFA registered (observed population)", `SELECT ROUND(100.0*SUM(IsMfaRegistered=1)/NULLIF(COUNT(*),0),1) AS value
      FROM MfaRegistrations WHERE ClientName=${CL}`, { unit: "percent", noValue: "Not collected", drill: list("All"),
      desc: "Denominator is observed MFA registration records, not every enabled tenant user." }),
    L.stat("Admins without registered MFA", `SELECT CASE WHEN COUNT(*)=0 THEN NULL
      ELSE COUNT(CASE WHEN IsAdmin=1 AND IsMfaRegistered=0 THEN 1 END) END AS value FROM MfaRegistrations
      WHERE ClientName=${CL}`, { color: L.C.red, noValue: "Not collected", drill: list("AdminWithoutMfa") }),
    L.table("Admins without MFA (complete observed list)", `SELECT UserPrincipalName AS UPN, UserDisplayName AS Name, MethodsRegistered AS Methods
      FROM MfaRegistrations WHERE ClientName=${CL} AND IsAdmin=1 AND IsMfaRegistered=0 ORDER BY UserPrincipalName`,
      { h: 8, cols: { UPN: { link: L.dash("sg-tactical-user", { upn: "${__value.raw:percentencode}" }) } },
        noValue: "No observed admins without MFA; check collection completeness." })
  ];
}
function posture(L) {
  return [
    L.row("Daily app posture history (scope may differ from current CVEs)"),
    L.ts("Recorded posture and MFA", `SELECT CAST(strftime('%s',SnapshotDate) AS INTEGER) AS time,
        PostureIndex AS "Posture index", MfaRegisteredPct AS "MFA registered %"
      FROM PostureSnapshots WHERE ClientName=${CL} AND ${WINDOW("SnapshotDate")} ORDER BY SnapshotDate`,
      { min: 0, max: 100, drill: L.dash("sg-changes", { since: "previous" }),
        desc: "Historical app aggregates retain their original scope. Never compare an all-group current CVE count with a legacy daily count as a remediation delta." })
  ];
}
function scoreTrend(L) {
  return [
    L.row("Cloud secure score observations"),
    L.ts("Last valid score carried forward per subscription", `WITH days AS (
        SELECT DISTINCT substr(SyncedAt,1,10) AS Day FROM SecurityScores WHERE ClientName=${CL} AND ${WINDOW("SyncedAt")}),
      subs AS (SELECT DISTINCT SubscriptionId FROM SecurityScores WHERE ClientName=${CL}),
      valuesByDay AS (SELECT d.Day,s.SubscriptionId,
        (SELECT 100.0*CurrentScore/NULLIF(MaxScore,0) FROM SecurityScores x WHERE x.ClientName=${CL}
          AND x.SubscriptionId=s.SubscriptionId AND x.MaxScore>0 AND substr(x.SyncedAt,1,10)<=d.Day
          ORDER BY x.SyncedAt DESC,x.Id DESC LIMIT 1) AS Pct FROM days d CROSS JOIN subs s)
      SELECT CAST(strftime('%s',Day) AS INTEGER) AS time, AVG(Pct) AS "Mean last valid cloud score %"
      FROM valuesByDay GROUP BY Day ORDER BY Day`,
      { unit: "percent", min: 0, max: 100, drill: L.dash("sg-coach-security-scores"),
        desc: "Mean of last valid subscription observations, not current failed-sync zeros. Stale observations are carried forward, not new improvements." }),
    L.table("Invalid cloud score observations (latest 100)", `SELECT SubscriptionName, SyncedAt, CurrentScore, MaxScore
      FROM SecurityScores WHERE ClientName=${CL} AND (MaxScore IS NULL OR MaxScore<=0) ORDER BY SyncedAt DESC LIMIT 100`,
      { h: 6, links: [{ title: "Collection status", url: L.dash("sg-system-data-quality") }],
        noValue: "No invalid score observations in the stored history" })
  ];
}
function domainPanels(L, tables) {
  return [
    ...(tables.includes("TvmExports") ? vulnerabilities(L) : []),
    ...(tables.includes("MfaRegistrations") ? mfa(L) : []),
    ...(tables.includes("PostureSnapshots") ? posture(L) : []),
    ...(tables.includes("SecurityScores") ? scoreTrend(L) : [])
  ];
}
const scenarioCve = "${scenarioCve:sqlstring}";
const scenarioCve2 = "${scenarioCve2:sqlstring}";
const remainingCritical = `t.VulnerabilitySeverityLevel='Critical'
  AND NOT EXISTS (SELECT 1 FROM requested q WHERE q.CveId=t.CveId)`;
const scenarioDeviceCount = predicate => `SELECT COUNT(*) FROM
  (SELECT DISTINCT MachineId FROM ActiveMachines WHERE ClientName=${CL}) a
  WHERE CASE WHEN \${machinegroup:sqlstring}='All' THEN EXISTS (
    SELECT 1 FROM TvmExports t WHERE t.ClientName=${CL} AND t.DeviceId=a.MachineId AND (${predicate})
  ) ELSE EXISTS (
    SELECT 1 FROM TvmExports t WHERE t.ClientName=${CL} AND t.MachineGroups=\${machinegroup:sqlstring}
      AND t.DeviceId=a.MachineId AND (${predicate})
  ) END`;
const WHAT_IF = `WITH requested AS (SELECT ${scenarioCve} AS CveId UNION SELECT ${scenarioCve2}
    WHERE LOWER(TRIM(${scenarioCve2}))<>'all'),
  selected_pairs AS MATERIALIZED (
    SELECT t.DeviceId,t.CveId FROM requested q CROSS JOIN TvmExports t
    WHERE t.CveId=q.CveId AND t.ClientName=${CL} AND ${S.group("t.MachineGroups")}
      AND t.DeviceId IN ${S.active} AND TRIM(${scenarioCve})<>'' AND LOWER(TRIM(${scenarioCve}))<>'all'
      AND TRIM(${scenarioCve2})<>'' GROUP BY t.DeviceId,t.CveId),
  validity AS (
    SELECT CASE WHEN TRIM(${scenarioCve})='' OR LOWER(TRIM(${scenarioCve}))='all'
        OR TRIM(${scenarioCve2})='' OR EXISTS (SELECT 1 FROM requested q
          WHERE NOT EXISTS (SELECT 1 FROM selected_pairs s WHERE s.CveId=q.CveId)) THEN 0 ELSE 1 END AS Valid,
      CASE WHEN TRIM(${scenarioCve})='' OR LOWER(TRIM(${scenarioCve}))='all'
          THEN 'Unavailable: select an observed first CVE'
        WHEN TRIM(${scenarioCve2})='' THEN 'Unavailable: select a second CVE or All'
        WHEN EXISTS (SELECT 1 FROM requested q WHERE NOT EXISTS (SELECT 1 FROM selected_pairs s WHERE s.CveId=q.CveId))
          THEN 'Unavailable: a selected CVE is not observed in this scope'
        ELSE 'Hypothetical: complete removal of the selected CVE set from every affected device' END AS Scenario),
  selected AS (SELECT DISTINCT DeviceId FROM selected_pairs),
  residual AS (
    SELECT t.DeviceId,t.CveId,MAX(t.CvssScore) AS CriticalCvss
    FROM selected s CROSS JOIN TvmExports t
    WHERE t.ClientName=${CL} AND t.DeviceId=s.DeviceId AND ${S.group("t.MachineGroups")}
      AND ${remainingCritical} GROUP BY t.DeviceId,t.CveId)`;
const whatIfQuery = `${WHAT_IF}
  SELECT Scenario,
    CASE WHEN Valid=1 THEN (SELECT COUNT(*) FROM selected) END AS "Direct affected devices",
    CASE WHEN Valid=1 THEN (SELECT COUNT(*) FROM selected_pairs) END AS "Device-CVE pairs removed",
    CASE WHEN Valid=1 THEN (${scenarioDeviceCount("t.VulnerabilitySeverityLevel='Critical'")}) END AS "Critical devices before",
    CASE WHEN Valid=1 THEN (${scenarioDeviceCount(remainingCritical)}) END AS "Critical devices after",
    CASE WHEN Valid=1 THEN (SELECT COUNT(*) FROM selected s WHERE EXISTS (
      SELECT 1 FROM TvmExports t WHERE t.ClientName=${CL} AND t.DeviceId=s.DeviceId
        AND ${S.group("t.MachineGroups")} AND ${remainingCritical})) END AS "Affected devices still critical"
  FROM validity`;
const safeId = column => `${column} IS NOT NULL AND TRIM(${column})<>'' AND LOWER(TRIM(${column}))<>'all'`;
function future() {
  const L = require("../lib.cjs");
  return [
    {
      route: "/reports/risk-exposure", title: "Risk Exposure and Direct Blast Radius", implementation: "analytical", sources: ["TvmExports", "RiskyUsers", "AttackPathEntityChokePoints"],
      desc: "Current, deduplicated exposure with recorded graph choke points. Direct exposure is not a transitive graph simulation.",
      vars: E.vars(L),
      panels: L => [
        ...vulnerabilities(L),
        L.stat("Observed active-risk identities", `SELECT COUNT(DISTINCT lower(UserPrincipalName)) AS value FROM RiskyUsers
          WHERE ClientName=${CL} AND ${activeRisk}`, { drill: L.dash("sg-tactical-identity-risk", { evidenceTable: "RiskyUsers" }), color: L.C.red }),
        L.table("Recorded attack-path choke points (not full graph)", `SELECT EntityKind, NodeId, EntityName, NodeType, PathCount,
          IncomingPaths, OutgoingPaths, AccountUpn, TopIssues FROM AttackPathEntityChokePoints
          WHERE ClientName=${CL} ORDER BY PathCount DESC,NodeId LIMIT 500`,
          { cols: { AccountUpn: { link: L.dash("sg-tactical-user", { upn: "${__value.raw:percentencode}" }) } },
            desc: "Path counts are provider observations. They must not be summed as unique impacted identities, assets or paths." }),
        L.text("Analysis limits", "Transitive blast radius, business loss, policy what-if and risk forecasts need graph edges, asset/business mappings, historical observations and validated models. Unknown is not zero.", { h: 3 })
      ]
    },
    {
      route: "/reports/what-if", title: "What If - Remove CVEs", implementation: "analytical", sources: ["TvmExports"],
      desc: "A deterministic, read-only counterfactual using the current exposure set; not a prediction or a remediation action.",
      vars: [L.drillVar("scenarioCve", "First hypothetical CVE"), L.drillVar("scenarioCve2", "Second CVE (All = none)")],
      panels: L => [
        L.text("Assumptions", "Assume complete removal of one or two selected CVEs from all affected active devices in the selected group. Both selected CVEs must be observed; duplicate selections count once. Other CVEs, including records without usable CVE IDs, remain unchanged. No exploit probability, loss estimate, score forecast, outage estimate or graph propagation is implied.", { h: 4 }),
        L.table("Scenario outcome", whatIfQuery, { h: 5, links: [{ title: "Source exposure", url: L.dash("sg-vuln-cve-explorer", { cve: "${scenarioCve:percentencode}" }) }] }),
        L.table("Selected device and CVE pairs (all matching records)", `${WHAT_IF}
          SELECT s.DeviceId AS "Device ID",s.CveId AS CVE FROM selected_pairs s
          CROSS JOIN validity v WHERE v.Valid=1 ORDER BY s.DeviceId,s.CveId`,
          { h: 9, noValue: "Select one or two observed CVEs.",
            desc: "Distinct device/CVE pairs, including IDs that cannot safely link to a device dashboard. This list reconciles with the scenario pair count.",
            cols: { CVE: { link: cveLink(L) } } }),
        L.table("Selected devices with navigable IDs", `${WHAT_IF}
          SELECT DeviceId AS "Device ID" FROM selected CROSS JOIN validity v
          WHERE v.Valid=1 AND ${safeId("DeviceId")} ORDER BY DeviceId`,
          { h: 7, noValue: "No selected devices with usable recorded IDs.",
            desc: "Blank or reserved IDs are excluded from this link list, but remain visible in the selected pair evidence.",
            cols: { "Device ID": { link: deviceLink(L) } } }),
        L.table("Residual critical exposure on affected devices (top 500)", `${WHAT_IF}
          SELECT r.DeviceId AS "Device ID",r.CveId AS CVE,r.CriticalCvss AS CVSS
          FROM residual r CROSS JOIN validity v WHERE v.Valid=1
            AND r.DeviceId IN (SELECT DeviceId FROM selected) AND ${safeId("r.DeviceId")} AND ${safeId("r.CveId")}
          ORDER BY CVSS DESC,r.DeviceId,r.CveId LIMIT 500`,
          { h: 9, desc: "Known identifiers only; unresolved identifier evidence appears separately. Lists are capped at 500.",
            cols: { "Device ID": { link: deviceLink(L) }, CVE: { link: cveLink(L) } } }),
        L.table("Residual critical exposure without navigable IDs (top 500)", `${WHAT_IF}
          SELECT r.DeviceId AS "Recorded device ID",r.CveId AS "Recorded CVE ID",r.CriticalCvss AS CVSS
          FROM residual r CROSS JOIN validity v WHERE v.Valid=1 AND r.DeviceId IN (SELECT DeviceId FROM selected)
            AND (NOT (${safeId("r.DeviceId")}) OR NOT (${safeId("r.CveId")}))
          ORDER BY r.DeviceId,r.CveId LIMIT 500`,
          { h: 6, noValue: "No unresolved identifiers in the affected-device residual evidence.",
            desc: "Missing or reserved identifiers remain in the residual model but are not linked to broad All filters." })
      ]
    },
    {
      route: "/system/data-quality", title: "Data Quality and Reconciliation", implementation: "analytical",
      sources: ["Clients", "SyncLogs", "SecurityScores", "PostureSnapshots", "TvmExports", "Machines"],
      desc: "Collection freshness, failed observations and explicit current-versus-historical scope differences.",
      vars: [],
      panels: L => [
        L.table("Collection status", `SELECT Name AS Client,LastSyncAt,LastSyncStatus,
            (SELECT BuiltAt FROM SnapshotInfo) AS "Grafana snapshot built (UTC)",
            ROUND((julianday('now')-julianday((SELECT BuiltAt FROM SnapshotInfo)))*24,1) AS "Snapshot age hours"
          FROM Clients WHERE Name=${CL}`, { h: 4, links: [{ title: "Sync evidence", url: L.dash("sg-sync-log") }] }),
        L.table("CVE current versus daily aggregate (not necessarily same scope)", `${CVES}
          SELECT (SELECT COUNT(*) FROM exposed) AS "Current distinct CVEs (selected group)",
            (SELECT COUNT(*) FROM exposed WHERE Critical=1) AS "Current critical CVEs",
            p.TotalVulns AS "Daily total (original scope)",p.CriticalVulns AS "Daily critical (original scope)",
            p.CapturedAt AS "Daily captured (UTC)",(SELECT MAX(SyncedAt) FROM TvmExports WHERE ClientName=${CL}) AS "TVM sync (UTC)",
            'Different scope or collection time is not proof of remediation' AS Interpretation
          FROM (SELECT * FROM PostureSnapshots WHERE ClientName=${CL} ORDER BY SnapshotDate DESC,Id DESC LIMIT 1) p`,
          { h: 5, links: [{ title: "Current CVEs", url: L.dash("sg-vuln-cve-explorer") }, { title: "Daily history", url: L.dash("sg-reports-posture-trend") }] }),
        L.table("Latest collection attempts (50)", `SELECT StartedAt,CompletedAt,Status,SyncType,RecordsSynced,DataQualityWarning
          FROM SyncLogs WHERE ClientName=${CL} ORDER BY StartedAt DESC LIMIT 50`, { h: 10,
          links: [{ title: "Sync details", url: L.dash("sg-sync-log") }] }),
        ...scoreTrend(L)
      ]
    },
    ...["saw", "vpw"].map(kind => ({
      route: kind === "saw" ? "/saw/evidence-pack" : "/presentations/vpw-evidence-pack",
      title: kind === "saw" ? "Solution Alignment Workshop Evidence" : "Vulnerability Prioritization Workshop Evidence",
      implementation: "analytical",
      sources: kind === "saw" ? ["MfaRegistrations", "SecurityScores", "PostureSnapshots", ...SAW_CONTEXT] :
        ["TvmExports", "Recommendations", "AttackPathEntityChokePoints", ...VRM_CONTEXT],
      vars: [...E.vars(L), L.drillVar(kind === "saw" ? "engagement" : "assessment",
        kind === "saw" ? "Workshop engagement ID (All = general evidence)" : "VRM assessment ID (All = general evidence)")],
      desc: "Refreshable workshop facts and drill-through. Export the same panel queries with tools\\export_workshop.cjs; no manual recomputation.",
      panels: L => [
        L.text("Evidence to deck workflow", "The local exporter pins one snapshot and renders facts, query provenance and drill links in JSON/CSV/HTML and an original-theme PowerPoint evidence draft. It does not invent business goals or approvals, or produce an approved customer template. Select a SAW engagement or VPW assessment to reuse recorded context without mixing versions. Telemetry remains current to the snapshot, not historical as of the workshop/assessment date. Approved rendering and operational delivery remain tracked requirements.", { h: 5 }),
        ...(kind === "saw" ? [...mfa(L), ...scoreTrend(L), ...posture(L),
          ...sawContext(L)] :
          [...vulnerabilities(L), ...vrmContext(L),
            ...["Recommendations", "AttackPathEntityChokePoints"].flatMap(t => E.tablePanels(L, t, E.uidOf("/presentations/vpw-evidence-pack"),
              { linkVars: { assessment: "${assessment:percentencode}" } }))])
      ]
    }))
  ];
}
module.exports = { domainPanels, future, whatIfQuery, CVES, vulnerabilities, mfa };
