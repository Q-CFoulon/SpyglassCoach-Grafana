// What changed between a baseline and the latest data: KPI movement plus the New / Resolved items behind each KPI.
// Baseline: variable `since` = 'previous' (previous recorded day) or a date yyyy-mm-dd (e.g. the last coaching session).
const CL = "${client:sqlstring}";
const SINCE = "${since:sqlstring}";
// Baseline day for a table with a Day column (or an expression giving the day).
const baseDay = (table, day = "Day") => `(SELECT CASE WHEN ${SINCE} = 'previous'
    THEN (SELECT d FROM (SELECT DISTINCT ${day} AS d FROM ${table} WHERE ClientName = ${CL} ORDER BY d DESC LIMIT 1 OFFSET 1))
    ELSE (SELECT MAX(${day}) FROM ${table} WHERE ClientName = ${CL} AND ${day} <= ${SINCE}) END)`;
const lastDay = (table, day = "Day") => `(SELECT MAX(${day}) FROM ${table} WHERE ClientName = ${CL})`;
// New/Resolved diff of a Hist* set on key; cols = select list (without Change).
const diff = (table, key, cols, calendar = table) => `
  WITH b AS (SELECT ${baseDay(calendar)} AS Day), l AS (SELECT ${lastDay(calendar)} AS Day),
  cur AS (SELECT * FROM ${table} WHERE ClientName = ${CL} AND Day = (SELECT Day FROM l)),
  prev AS (SELECT * FROM ${table} WHERE ClientName = ${CL} AND Day = (SELECT Day FROM b) AND (SELECT Day FROM b) < (SELECT Day FROM l))
  SELECT 'New' AS Change, ${cols} FROM cur WHERE (SELECT Day FROM b) IS NOT NULL
    AND (SELECT Day FROM b) < (SELECT Day FROM l) AND ${key} NOT IN (SELECT ${key} FROM prev)
  UNION ALL SELECT 'Resolved' AS Change, ${cols} FROM prev WHERE ${key} NOT IN (SELECT ${key} FROM cur)`;
const count = (table, key, change, calendar = table) => `WITH x AS (${diff(table, key, key, calendar)})
  SELECT CASE WHEN ${baseDay(calendar)} IS NULL OR ${baseDay(calendar)} >= ${lastDay(calendar)} THEN NULL
    ELSE (SELECT COUNT(*) FROM x WHERE Change = '${change}') END AS value`;
const detailFilter = tracked => `(\${change:sqlstring} = 'All' OR Change = \${change:sqlstring}) AND (${tracked})`;
const cveSet = `(SELECT * FROM HistCves WHERE \${tracked:sqlstring} IN ('All','CVEs')
  OR (\${tracked:sqlstring}='CriticalCVEs' AND Severity='Critical')
  OR (\${tracked:sqlstring}='ExploitableCVEs' AND Exploitable=1)
  OR (\${tracked:sqlstring}='NoFixCVEs' AND NoFix=1))`;
const period = (table) => `SELECT ${baseDay(table)} AS "Baseline", ${lastDay(table)} AS "Latest",
  (SELECT COUNT(DISTINCT Day) FROM ${table} WHERE ClientName = ${CL}) AS "Days recorded"`;

module.exports = {
  uid: "sg-changes",
  route: "/changes",
  title: "What Changed",
  desc: "What moved between the baseline and the latest data, and exactly which items appeared or were fixed. Set **Since** to `previous` (last recorded day) or a date such as your last coaching session.",
  note: "CVE history retains legacy UnassignedGroup scope. Detail filters do not change the full-set KPI cards. Missing baselines are unavailable, not zero changes. Empty whole-set days still require collection manifests (#176).",
  vars: [{ name: "since", label: "Since (yyyy-mm-dd or previous)", type: "textbox", query: "previous", current: { text: "previous", value: "previous" }, hide: 0 },
    { name: "change", label: "Detail change", type: "custom", query: "All,New,Resolved", current: { text: "All", value: "All" }, hide: 0 },
    { name: "tracked", label: "Detail tracked set", type: "custom", query: "All,CVEs,CriticalCVEs,ExploitableCVEs,NoFixCVEs,HighRiskDevices,StaleDevices,AdminsNoMfa,Assessments", current: { text: "All", value: "All" }, hide: 0 },
    { name: "historyCve", label: "Historical CVE context", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  time: { from: "now-90d", to: "now" },
  panels: (L) => {
    const { C, SEV, dash } = L;
    const chg = { New: C.red, Resolved: C.green };
    const newRes = (title, table, key, tracked, calendar = table) => [
      L.stat(`${title}: new`, count(table, key, "New", calendar), { w: 3, h: 4, color: C.red, steps: [[null, C.grey], [1, C.red]], noValue: "No comparable baseline",
        drill: dash("sg-changes", { since: "${since:percentencode}", change: "New", tracked }), drillTitle: "Show the exact new items" }),
      L.stat(`${title}: resolved`, count(table, key, "Resolved", calendar), { w: 3, h: 4, steps: [[null, C.grey], [1, C.green]], noValue: "No comparable baseline",
        drill: dash("sg-changes", { since: "${since:percentencode}", change: "Resolved", tracked }), drillTitle: "Show the exact disappeared items (not proof of remediation)" })
    ];
    const PS = "PostureSnapshots";
    const kpiRow = (o, label, col, lowerIsBetter) => `SELECT ${o} AS o, '${label}' AS Metric, b.${col} AS Baseline, l.${col} AS Latest, ROUND(l.${col} - b.${col}, 1) AS Change,
      CASE WHEN l.${col} IS NULL OR b.${col} IS NULL THEN 'unknown' WHEN l.${col} = b.${col} THEN 'no change'
        WHEN (l.${col} < b.${col}) = ${lowerIsBetter ? 1 : 0} THEN 'better' ELSE 'worse' END AS Direction FROM l, b`;
    return [
      L.row("KPI movement (PostureSnapshots)"),
      L.table("KPI movement: baseline vs latest snapshot", `
        WITH l AS (SELECT * FROM ${PS} WHERE ClientName = ${CL} ORDER BY SnapshotDate DESC,CapturedAt DESC,Id DESC LIMIT 1),
        b AS (SELECT * FROM ${PS} WHERE ClientName = ${CL} AND SnapshotDate = ${baseDay(PS, "SnapshotDate")}
          ORDER BY CapturedAt DESC,Id DESC LIMIT 1)
        SELECT Metric, Baseline, Latest, Change, Direction FROM (
          ${kpiRow(1, "Posture Index", "PostureIndex", false)} UNION ALL ${kpiRow(2, "Cloud Secure Score %", "SecureScorePct", false)}
          UNION ALL ${kpiRow(3, "Device Safety %", "DeviceSafetyPct", false)} UNION ALL ${kpiRow(4, "Critical Vulnerabilities", "CriticalVulns", true)}
          UNION ALL ${kpiRow(5, "Exploitable Vulnerabilities", "ExploitableVulns", true)} UNION ALL ${kpiRow(6, "Total Vulnerabilities", "TotalVulns", true)}
          UNION ALL ${kpiRow(7, "High-Risk Devices", "HighRiskDevices", true)} UNION ALL ${kpiRow(8, "Stale Devices", "StaleDevices", true)}
          UNION ALL ${kpiRow(9, "Admins Without MFA", "AdminsWithoutMfa", true)} UNION ALL ${kpiRow(10, "MFA Registered %", "MfaRegisteredPct", false)}
          UNION ALL ${kpiRow(11, "Policy Compliance %", "PolicyCompliancePct", false)} UNION ALL ${kpiRow(12, "Standing Privileged Roles", "StandingPrivileged", true)}
          UNION ALL ${kpiRow(13, "Open Incidents", "OpenIncidents", true)} UNION ALL ${kpiRow(14, "Certificates Expiring (30d)", "CertsExpiring30d", true)}
        ) ORDER BY o`,
        { w: 16, h: 13, filterable: false, noValue: "No baseline snapshot on or before the Since date",
          cols: { Metric: { width: 260 }, Direction: { badge: { better: C.green, worse: C.red, unknown: C.grey, "no change": "transparent" } } } }),
      L.table("Comparison window", `SELECT ${baseDay(PS, "SnapshotDate")} AS "Baseline snapshot", ${lastDay(PS, "SnapshotDate")} AS "Latest snapshot"`, { w: 8, h: 3, filterable: false }),
      L.text("How to read this", `* **Since = previous** compares with the last recorded day; type a date (e.g. your last coaching session) to see everything since then.
* Each section lists **items** that entered (*New*) or left (*Resolved*) the selected set. A CVE may remain exposed after leaving a severity or exploitability subset; disappearance alone is not proof of remediation.
* CVE history retains **UnassignedGroup** scope. Click a CVE for its historical observations; current fleet context is separate.
* Item history is recorded on every refresh (\`Update-Grafana.ps1\`); refresh daily for day-by-day change tracking.`, { w: 8, h: 10 }),

      L.row("Vulnerabilities (org-scoped, active devices)"),
      ...newRes("CVEs", "HistCves", "CveId", "CVEs"),
      ...newRes("Critical CVEs", "(SELECT * FROM HistCves WHERE Severity = 'Critical')", "CveId", "CriticalCVEs", "HistCves"),
      ...newRes("Exploitable CVEs", "(SELECT * FROM HistCves WHERE Exploitable = 1)", "CveId", "ExploitableCVEs", "HistCves"),
      ...newRes("No-fix CVEs", "(SELECT * FROM HistCves WHERE NoFix = 1)", "CveId", "NoFixCVEs", "HistCves"),
      L.table("CVE changes", `SELECT * FROM (${diff(cveSet, "CveId", `CveId AS CVE, Severity, CASE Exploitable WHEN 1 THEN 'Yes' ELSE '' END AS Exploitable,
          CASE NoFix WHEN 1 THEN 'No fix' ELSE '' END AS "Fix", Devices AS "Devices affected", Software`, "HistCves")})
        WHERE (\${change:sqlstring} = 'All' OR Change = \${change:sqlstring})
        ORDER BY Change, CASE Severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END, "Devices affected" DESC`,
        { w: 24, h: 11, sortBy: ["Devices affected", true], noValue: "No CVE changes in this window (or only one day of CVE history so far)",
          desc: "New and resolved mean entering or leaving the selected CVE set; a CVE can remain exposed after a severity, exploitability or fix-status change.",
          cols: { Change: { width: 100, badge: chg }, CVE: { width: 170, link: dash("sg-changes", { since: "${since:percentencode}", historyCve: "${__value.raw:percentencode}" }), linkTitle: "Historical CVE observations" },
            Severity: { width: 110, color: SEV }, Exploitable: { width: 110, color: { Yes: C.red } }, Fix: { width: 90, color: { "No fix": C.orange } } } }),
      L.table("Historical CVE observations", `SELECT Day,CveId AS CVE,Severity,Exploitable,NoFix,Devices,Software FROM HistCves
        WHERE ClientName=${CL} AND \${historyCve:sqlstring}<>'All' AND CveId=\${historyCve:sqlstring} ORDER BY Day`,
        { h: 8, noValue: "Select a historical CVE. Missing observations are not evidence of remediation.",
          links: [{ title: "Current CVE context (not historical exposure)", url: dash("sg-vuln-cve-explorer", { cve: "${historyCve:percentencode}", machinegroup: "UnassignedGroup" }) }] }),

      L.row("Devices"),
      ...newRes("High-risk devices", "HistHighRiskDevices", "MachineId", "HighRiskDevices"),
      ...newRes("Stale devices", "HistStaleDevices", "MachineId", "StaleDevices"),
      L.table("High-risk and stale device changes", `
        SELECT * FROM (SELECT Change, 'High risk' AS "List", MachineId, DeviceName AS Device, OsPlatform AS OS, ExposureLevel AS Exposure, LastSeen AS "Last seen"
                       FROM (${diff("HistHighRiskDevices", "MachineId", "MachineId, DeviceName, OsPlatform, ExposureLevel, LastSeen")})
          UNION ALL SELECT Change, 'Stale', MachineId, DeviceName, OsPlatform, HealthStatus, LastSeen
                       FROM (${diff("HistStaleDevices", "MachineId", "MachineId, DeviceName, OsPlatform, HealthStatus, LastSeen")}))
        WHERE ${detailFilter(`\${tracked:sqlstring}='All'
          OR (\${tracked:sqlstring}='HighRiskDevices' AND List='High risk')
          OR (\${tracked:sqlstring}='StaleDevices' AND List='Stale')`)}
        ORDER BY Change, "List", Device`,
        { w: 12, h: 10, noValue: "No device changes in this window",
          cols: { Change: { width: 95, badge: chg }, MachineId: { hidden: true },
            Device: { link: dash("sg-vuln-device", { device: '${__data.fields["MachineId"]}' }), linkTitle: "Open device" } } }),

      L.row("Identity"),
      ...newRes("Admins without MFA", "HistAdminsNoMfa", "UserPrincipalName", "AdminsNoMfa"),
      L.table("Admins without MFA: changes", `SELECT * FROM (${diff("HistAdminsNoMfa", "UserPrincipalName", "UserPrincipalName AS UPN, UserDisplayName AS Name")})
        WHERE ${detailFilter(`\${tracked:sqlstring} IN ('All','AdminsNoMfa')`)} ORDER BY Change, UPN`,
        { w: 12, h: 10, noValue: "No change in admins without MFA",
          cols: { Change: { width: 95, badge: chg }, UPN: { link: dash("sg-tactical-user", { upn: "${__value.raw}" }), linkTitle: "Open user" } } }),

      L.row("Defender for Cloud recommendations (unhealthy assessments)"),
      ...newRes("Unhealthy assessments", "HistUnhealthyAssessments", "AssessmentId", "Assessments"),
      L.ts("Unhealthy assessments per day", `SELECT CAST(strftime('%s', Day) AS INTEGER) AS time, COUNT(*) AS "Unhealthy assessments", SUM(Resources) AS "Unhealthy resources"
        FROM HistUnhealthyAssessments WHERE ClientName = ${CL} AND CAST(strftime('%s', Day) AS INTEGER) >= \${__from:date:seconds} GROUP BY Day ORDER BY Day`,
        { w: 18, h: 7, colors: { "Unhealthy assessments": C.orange, "Unhealthy resources": C.red },
          drill: dash("sg-changes", { since: "${since:percentencode}", tracked: "Assessments", change: "All" }) }),
      L.table("Assessment changes", `SELECT * FROM (${diff("HistUnhealthyAssessments", "AssessmentId",
          "AssessmentId, DisplayName AS Recommendation, Severity, Category, Resources AS \"Unhealthy resources\"")})
        WHERE ${detailFilter(`\${tracked:sqlstring} IN ('All','Assessments')`)}
        ORDER BY Change, CASE Severity WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END, "Unhealthy resources" DESC`,
        { w: 24, h: 10, noValue: "No assessment changes in this window",
          cols: { Change: { width: 95, badge: chg }, AssessmentId: { hidden: true }, Severity: { width: 100, color: SEV },
            Recommendation: { link: dash("sg-coach-recommendations", { assessment: '${__data.fields["AssessmentId"]}' }), linkTitle: "Open recommendation" } } }),

      L.row("Microsoft Secure Score controls"),
      L.table("Secure Score control score changes", `
        WITH h AS (SELECT * FROM GraphSecureScoreControls_History WHERE ClientName = ${CL}),
        lb AS (SELECT MAX(SyncedAt) AS s FROM h),
        bb AS (SELECT MAX(SyncedAt) AS s FROM h WHERE substr(SyncedAt,1,10) <= ${baseDay("GraphSecureScoreControls_History", "substr(SyncedAt,1,10)")}),
        cur AS (SELECT ControlName, ControlCategory, Score FROM h WHERE SyncedAt = (SELECT s FROM lb)),
        prev AS (SELECT ControlName, Score FROM h WHERE SyncedAt = (SELECT s FROM bb))
        SELECT COALESCE((SELECT MAX(gp.Title) FROM GraphSecureScoreProfiles gp WHERE gp.ClientName=${CL} AND gp.ControlName = cur.ControlName), cur.ControlName) AS Control,
          cur.ControlCategory AS Category, prev.Score AS Baseline, cur.Score AS Latest, ROUND(cur.Score - prev.Score, 2) AS Change,
          (SELECT MAX(gp.MaxScore) FROM GraphSecureScoreProfiles gp WHERE gp.ClientName=${CL} AND gp.ControlName = cur.ControlName) AS "Max score",
          (SELECT MAX(gp.UserImpact) FROM GraphSecureScoreProfiles gp WHERE gp.ClientName=${CL} AND gp.ControlName = cur.ControlName) AS "User impact"
        FROM cur JOIN prev ON prev.ControlName = cur.ControlName WHERE ABS(cur.Score - prev.Score) > 0.001 ORDER BY Change`,
        { w: 24, h: 9, noValue: "No Secure Score control moved in this window",
          cols: { Change: { steps: [[null, C.red], [0, C.green]] }, Control: { width: 420 } } }),

      L.row("Coverage of change history"),
      L.table("History available", `SELECT 'CVEs' AS "Tracked set", ${baseDay("HistCves")} AS Baseline, ${lastDay("HistCves")} AS Latest, (SELECT COUNT(DISTINCT Day) FROM HistCves WHERE ClientName = ${CL}) AS "Days recorded"
        UNION ALL SELECT 'High-risk devices', ${baseDay("HistHighRiskDevices")}, ${lastDay("HistHighRiskDevices")}, (SELECT COUNT(DISTINCT Day) FROM HistHighRiskDevices WHERE ClientName = ${CL})
        UNION ALL SELECT 'Stale devices', ${baseDay("HistStaleDevices")}, ${lastDay("HistStaleDevices")}, (SELECT COUNT(DISTINCT Day) FROM HistStaleDevices WHERE ClientName = ${CL})
        UNION ALL SELECT 'Admins without MFA', ${baseDay("HistAdminsNoMfa")}, ${lastDay("HistAdminsNoMfa")}, (SELECT COUNT(DISTINCT Day) FROM HistAdminsNoMfa WHERE ClientName = ${CL})
        UNION ALL SELECT 'Unhealthy assessments', ${baseDay("HistUnhealthyAssessments")}, ${lastDay("HistUnhealthyAssessments")}, (SELECT COUNT(DISTINCT Day) FROM HistUnhealthyAssessments WHERE ClientName = ${CL})`,
        { w: 24, h: 6, filterable: false, noValue: "No history recorded yet" })
    ];
  }
};
