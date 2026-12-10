// /vuln/overview (Vuln/Overview.razor): Defender for Endpoint vulnerability overview for the active fleet.
const { CL, ACTIVE, TVM, EXPL } = require("./_vuln.js");

module.exports = {
  route: "/vuln/overview",
  title: "Vulnerability Overview",
  desc: "Defender for Endpoint - current-sync vulnerability posture of the active fleet (HealthStatus Active, seen in 30 days; org-scoped TVM rows; CVEs deduplicated), plus the daily-snapshot trend.",
  note: "OS / RBAC-group slicers of the app are not reproduced (whole active fleet)",
  time: { from: "now-90d", to: "now" },
  panels: (L) => {
    const { C, SEV } = L;
    const cves = (o = {}) => L.dash("sg-vuln-cve-explorer", o);
    const cveLink = L.dash("sg-vuln-cve-explorer", { cve: "${__value.raw}" });
    const kpi = (title, sql, o) => L.stat(title, sql, { w: 6, h: 4, ...o });
    return [
      L.row("Current snapshot - active devices only, CVEs deduplicated"),
      kpi("Active Devices", `SELECT COUNT(*) AS value FROM ActiveMachines WHERE ClientName = ${CL}`,
        { color: C.blue, desc: "Current sync - active fleet only (HealthStatus = Active and LastSeen within 30 days).",
          drill: L.dash("sg-vuln-device-exposure", { scope: "Active" }), drillTitle: "List the active devices" }),
      kpi("Total CVEs", `SELECT COUNT(DISTINCT t.CveId) AS value FROM ${TVM}`,
        { color: C.red, desc: "Unique CVEs - current sync.", drill: cves(), drillTitle: "List these CVEs" }),
      kpi("Critical CVEs", `SELECT COUNT(DISTINCT t.CveId) AS value FROM ${TVM} AND t.VulnerabilitySeverityLevel = 'Critical'`,
        { color: C.orange, desc: "Unique Critical - current sync.", drill: cves({ severity: "Critical" }), drillTitle: "List the critical CVEs" }),
      kpi("Exploitable CVEs", `SELECT COUNT(DISTINCT t.CveId) AS value FROM ${TVM} AND ${EXPL}`,
        { steps: [[null, C.green], [1, C.red]], desc: "Public exploit available (ExploitIsPublic / ExploitIsVerified / ExploitIsInKit) - current sync.",
          drill: cves({ exploitable: "Yes" }), drillTitle: "List the exploitable CVEs" }),
      kpi("Avg CVSS Score", `SELECT AVG(t.CvssScore) AS value FROM ${TVM} AND t.CvssScore IS NOT NULL`,
        { color: C.cyan, decimals: 1, desc: "Mean CVSS across all TVM rows on active devices - current sync.", drill: cves(), drillTitle: "List the CVEs (by CVSS)" }),
      kpi("Avg Days to Remediate", `SELECT AVG(julianday(StatusLastModifiedOn) - julianday(CreatedOn)) AS value FROM RemediationTasks
        WHERE ClientName = ${CL} AND Status = 'Completed' AND CreatedOn IS NOT NULL AND StatusLastModifiedOn IS NOT NULL`,
        { color: C.cyan, noValue: "—", desc: "Mean days from CreatedOn to StatusLastModifiedOn over completed remediation tasks (No completed tasks shows —).",
          drill: L.dash("sg-vuln-remediation-tasks", { status: "Completed" }), drillTitle: "List the completed remediation tasks" }),
      kpi("Avg Vulnerability Age (days)", `SELECT AVG(julianday('now') - julianday(t.FirstSeenTimestamp)) AS value FROM ${TVM} AND t.FirstSeenTimestamp IS NOT NULL`,
        { color: C.cyan, noValue: "—", desc: "Mean time present in environment (days since FirstSeenTimestamp) - current sync.",
          drill: cves(), drillTitle: "List the CVEs (affected devices show first seen)" }),
      kpi("OS Remediation Success %", `SELECT 100.0 * SUM(COALESCE(FixedDevices, 0)) / NULLIF(SUM(TargetDevices), 0) AS value FROM RemediationTasks
        WHERE ClientName = ${CL} AND Status = 'Active' AND Title LIKE '%(OS and built-in%' AND TargetDevices > 0`,
        { unit: "percent", decimals: 0, color: C.cyan, noValue: "—",
          desc: "FixedDevices / TargetDevices across ACTIVE remediation tasks titled '(OS and built-in ...' (No active OS tasks shows —).",
          drill: L.dash("sg-vuln-remediation-tasks", { status: "Active" }), drillTitle: "List the active remediation tasks" }),

      L.row("Exposure score and severity distribution"),
      (() => {
        const g = L.gauge("Organization Exposure Score", `SELECT Score AS value FROM ExposureScoreOrg WHERE ClientName = ${CL} ORDER BY SyncedAt DESC LIMIT 1`,
          { w: 7, h: 8, unit: "none", decimals: 1, steps: [[null, C.green], [40, C.orange], [70, C.red]],
            desc: "Current sync - lower is better (0-39 low, 40-69 medium, 70-100 high).",
            drill: L.dash("sg-vuln-exposure-score"), drillTitle: "Exposure score by device group" });
        g.fieldConfig.defaults.noValue = "No exposure data — run a sync first.";
        return g;
      })(),
      L.pie("Severity Distribution", `SELECT s.Severity, COALESCE(c.n, 0) AS value FROM
          (SELECT 'Critical' AS Severity, 1 AS o UNION ALL SELECT 'High', 2 UNION ALL SELECT 'Medium', 3 UNION ALL SELECT 'Low', 4) s
          LEFT JOIN (SELECT t.VulnerabilitySeverityLevel AS sev, COUNT(DISTINCT t.CveId) AS n FROM ${TVM} AND t.VulnerabilitySeverityLevel IS NOT NULL GROUP BY 1) c
          ON c.sev = s.Severity ORDER BY s.o`,
        { w: 9, h: 8, legendTable: true, colors: { Critical: SEV.Critical, High: SEV.High, Medium: SEV.Medium, Low: SEV.Low },
          desc: "Unique CVEs - active devices - current sync. Click a slice to list those CVEs.",
          drill: cves({ severity: "${__field.name}" }), drillTitle: "List the CVEs of this severity" }),
      L.stat("Data as of", `SELECT CAST(strftime('%s', MAX(SyncedAt)) AS INTEGER) * 1000 AS value FROM TvmExports WHERE ClientName = ${CL}`,
        { w: 8, h: 8, unit: "dateTimeFromNow", color: C.grey, colorMode: "value", noValue: "No vulnerability data yet",
          desc: "SyncedAt of the current TvmExports batch. TVM tables are full-replace: one batch per client.",
          drill: L.dash("sg-system-data-quality") }),

      L.row("Top vulnerabilities"),
      L.table("Top Vulnerabilities by CVSS (Top 50)", `
        WITH top AS (SELECT t.CveId, COUNT(DISTINCT t.DeviceId) AS Devices, MAX(t.CvssScore) AS MaxCvss FROM ${TVM} GROUP BY t.CveId ORDER BY MaxCvss DESC LIMIT 50)
        SELECT v.CveId AS "CVE ID", v.Severity, v.CvssScore AS CVSS, top.Devices AS "Exposed Devices",
          CASE WHEN v.PublicExploit = 1 THEN 'Yes' ELSE 'No' END AS "Public Exploit", substr(v.PublishedOn, 1, 10) AS Published, v.Name
        FROM top JOIN Vulnerabilities v ON v.ClientName = ${CL} AND v.CveId = top.CveId ORDER BY v.CvssScore DESC`,
        { w: 24, h: 12, noValue: "No data — run a sync first.",
          desc: "Current sync - active devices - deduplicated. Ranking by the highest TVM CVSS, metadata from the Vulnerabilities KB (as the app).",
          cols: { "CVE ID": { width: 160, link: cveLink, linkTitle: "Open CVE" }, Severity: { width: 100, badge: SEV }, CVSS: { width: 70, decimals: 1 },
            "Exposed Devices": { width: 130 }, "Public Exploit": { width: 120, color: { Yes: C.red, No: C.grey } }, Published: { width: 110 } } }),
      L.table("Known Exploited Vulnerabilities (Public Exploit) - top 20 by CVSS", `
        WITH ex AS (SELECT t.CveId, COUNT(DISTINCT t.DeviceId) AS Devices FROM ${TVM} AND ${EXPL} GROUP BY t.CveId)
        SELECT v.CveId AS "CVE ID", v.Severity, v.CvssScore AS CVSS, v.EpssScore AS EPSS, ex.Devices AS "Exposed Devices",
          substr(v.PublishedOn, 1, 10) AS Published, v.Name
        FROM ex JOIN Vulnerabilities v ON v.ClientName = ${CL} AND v.CveId = ex.CveId ORDER BY v.CvssScore DESC LIMIT 20`,
        { w: 24, h: 10, noValue: "No CVEs with a confirmed public exploit on active devices",
          desc: "Vulnerabilities with confirmed public exploits — prioritize these for remediation. Full list: Exploitable CVEs KPI.",
          links: [{ title: "All exploitable CVEs", url: cves({ exploitable: "Yes" }) }],
          cols: { "CVE ID": { width: 160, link: cveLink, linkTitle: "Open CVE" }, Severity: { width: 100, badge: SEV }, CVSS: { width: 70, decimals: 1 },
            EPSS: { width: 80, decimals: 4 }, "Exposed Devices": { width: 130 }, Published: { width: 110 } } }),

      L.row("Vulnerability trend (daily snapshots) and what changed"),
      L.ts("Vulnerability Trend", `SELECT CAST(strftime('%s', SnapshotDate) AS INTEGER) AS time, ActiveDevices AS "Active Devices", TotalVulns AS "Total CVEs",
          CriticalVulns AS "Critical CVEs", ExploitableVulns AS "Exploitable CVEs"
        FROM PostureSnapshots WHERE ClientName = ${CL} AND SchemaVersion = 2
          AND CAST(strftime('%s', SnapshotDate) AS INTEGER) >= \${__from:date:seconds} ORDER BY SnapshotDate`,
        { w: 16, h: 9, colors: { "Active Devices": C.blue, "Total CVEs": C.purple, "Critical CVEs": SEV.Critical, "Exploitable CVEs": C.orange },
          desc: "PostureSnapshots (one row per client per UTC day, SchemaVersion 2 only, as the app). Default window 90 days.",
          drill: L.dash("sg-changes", { since: "previous" }), drillTitle: "What changed (sg-changes)" }),
      L.stat("New CVEs since previous snapshot", `
        WITH d AS (SELECT DISTINCT Day FROM HistCves WHERE ClientName = ${CL} ORDER BY Day DESC LIMIT 2),
             cur AS (SELECT CveId FROM HistCves WHERE ClientName = ${CL} AND Day = (SELECT MAX(Day) FROM d)),
             prev AS (SELECT CveId FROM HistCves WHERE ClientName = ${CL} AND Day = (SELECT MIN(Day) FROM d) AND (SELECT COUNT(*) FROM d) = 2)
        SELECT CASE WHEN EXISTS (SELECT 1 FROM prev) THEN (SELECT COUNT(*) FROM cur WHERE CveId NOT IN (SELECT CveId FROM prev)) END AS value`,
        { w: 4, h: 9, steps: [[null, C.green], [1, C.red]], noValue: "1 snapshot day", desc: "HistCves: CVEs on the latest recorded day that were not present the previous recorded day.",
          drill: L.dash("sg-changes", { since: "previous" }), drillTitle: "What changed (sg-changes)" }),
      L.stat("Resolved CVEs since previous snapshot", `
        WITH d AS (SELECT DISTINCT Day FROM HistCves WHERE ClientName = ${CL} ORDER BY Day DESC LIMIT 2),
             cur AS (SELECT CveId FROM HistCves WHERE ClientName = ${CL} AND Day = (SELECT MAX(Day) FROM d)),
             prev AS (SELECT CveId FROM HistCves WHERE ClientName = ${CL} AND Day = (SELECT MIN(Day) FROM d) AND (SELECT COUNT(*) FROM d) = 2)
        SELECT CASE WHEN EXISTS (SELECT 1 FROM prev) THEN (SELECT COUNT(*) FROM prev WHERE CveId NOT IN (SELECT CveId FROM cur)) END AS value`,
        { w: 4, h: 9, color: C.green, noValue: "1 snapshot day", desc: "HistCves: CVEs present the previous recorded day that are gone on the latest day.",
          drill: L.dash("sg-changes", { since: "previous" }), drillTitle: "What changed (sg-changes)" }),
      L.table("Changes since previous snapshot (CVEs)", `
        WITH d AS (SELECT DISTINCT Day FROM HistCves WHERE ClientName = ${CL} ORDER BY Day DESC LIMIT 2),
             cur AS (SELECT * FROM HistCves WHERE ClientName = ${CL} AND Day = (SELECT MAX(Day) FROM d)),
             prev AS (SELECT * FROM HistCves WHERE ClientName = ${CL} AND Day = (SELECT MIN(Day) FROM d) AND (SELECT COUNT(*) FROM d) = 2)
        SELECT * FROM (SELECT 'New' AS Change, CveId AS "CVE ID", Severity, CASE WHEN Exploitable = 1 THEN 'Yes' ELSE 'No' END AS Exploitable,
          Devices AS "Devices", Software, Day AS "Recorded" FROM cur WHERE EXISTS (SELECT 1 FROM prev) AND CveId NOT IN (SELECT CveId FROM prev)
        UNION ALL SELECT 'Resolved', CveId, Severity, CASE WHEN Exploitable = 1 THEN 'Yes' ELSE 'No' END, Devices, Software, Day
          FROM prev WHERE CveId NOT IN (SELECT CveId FROM cur)
        ) ORDER BY Change, CASE Severity WHEN 'Critical' THEN 4 WHEN 'High' THEN 3 WHEN 'Medium' THEN 2 WHEN 'Low' THEN 1 ELSE 0 END DESC, Devices DESC`,
        { w: 24, h: 10, noValue: "No change recorded yet (history starts 2026-11-21; a day is added per refresh)",
          desc: "Diff of HistCves (org-scoped CVEs on active devices, reconciles with PostureSnapshots) between the two most recent recorded days.",
          cols: { Change: { width: 90, badge: { New: C.red, Resolved: C.green } }, "CVE ID": { width: 160, link: cveLink, linkTitle: "Open CVE" },
            Severity: { width: 100, badge: SEV }, Exploitable: { width: 100, color: { Yes: C.red, No: C.grey } }, Devices: { width: 90 } } }),
    ];
  }
};
