// Reference spec: mirrors /reports/executive-summary (ExecutiveSummary.razor). Source: PostureSnapshots (one row per client per UTC day)
// plus the item lists behind each KPI (same filters as SnapshotService.cs, so list counts reconcile with the KPIs).
const CL = "${client:sqlstring}";
const { group } = require("../../scope.js");
const LATEST = `(SELECT * FROM PostureSnapshots WHERE ClientName = ${CL} ORDER BY SnapshotDate DESC, CapturedAt DESC, Id DESC LIMIT 1)`;
const PREV = `(SELECT * FROM PostureSnapshots WHERE ClientName = ${CL}
  AND SnapshotDate < (SELECT MAX(SnapshotDate) FROM PostureSnapshots WHERE ClientName = ${CL})
  ORDER BY SnapshotDate DESC, CapturedAt DESC, Id DESC LIMIT 1)`;
const TVM_ORG = `FROM TvmExports t WHERE t.ClientName = ${CL} AND ${group("t.MachineGroups")}
  AND t.DeviceId IN (SELECT MachineId FROM ActiveMachines WHERE ClientName = ${CL})`;

module.exports = {
  route: "/reports/executive-summary",
  title: "Executive Summary",
  note: "KPIs come from the app's daily posture snapshot; Remediation focus lists use the latest sync, so counts can differ when a sync ran after the snapshot (compare times in the Snapshot table)",
  desc: "Security posture headline for the selected client: composite posture index, cloud secure score, device safety, key risk KPIs and the snapshot trend. **Click any number** to see the items behind it; **Remediation focus** lists what to fix.",
  panels: (L) => {
    const { C, dash } = L;
    const CHANGES = dash("sg-changes", { since: "previous" });
    const kpi = (title, col, o) => L.stat(title, `SELECT ${col} AS value FROM ${LATEST}`, { w: 6, h: 4, ...o });
    const delta = (title, col, lowerIsBetter) => L.stat(`${title} vs prior`,
      `SELECT l.${col} - p.${col} AS value FROM ${LATEST} l, ${PREV} p`,
      { w: 6, h: 2, colorMode: "value", noValue: "no prior snapshot", decimals: 1, valueSize: 18, drill: CHANGES, drillTitle: "What changed since the prior snapshot",
        steps: lowerIsBetter ? [[null, C.green], [0.01, C.red]] : [[null, C.red], [0, C.grey], [0.01, C.green]] });
    return [
      L.row("Overall posture"),
      L.gauge("Posture Index", `SELECT PostureIndex AS value FROM ${LATEST}`, { w: 8, h: 7, decimals: 0, steps: [[null, C.red], [40, C.orange], [70, C.green]],
        desc: "Composite 0-100 index computed by the app's SnapshotService.", drill: CHANGES, drillTitle: "What changed" }),
      L.gauge("Cloud Secure Score", `SELECT SecureScorePct AS value FROM ${LATEST}`, { w: 8, h: 7, decimals: 0,
        drill: dash("sg-coach-recommendations", { assessment: "All" }), drillTitle: "Unhealthy Defender for Cloud recommendations" }),
      L.gauge("Device Safety", `SELECT CASE WHEN TotalDevices = 0 THEN NULL ELSE DeviceSafetyPct END AS value FROM ${LATEST}`, { w: 8, h: 7, decimals: 0,
        desc: "Share of active devices without high risk. Empty when there is no Defender for Endpoint data.",
        drill: dash("sg-vuln-device-exposure"), drillTitle: "Device exposure" }),
      kpi("Critical Vulnerabilities", "CriticalVulns", { steps: [[null, C.green], [1, C.red]],
        drill: dash("sg-vuln-cve-explorer", { severity: "Critical", cve: "All" }), drillTitle: "Critical CVEs on active devices" }),
      kpi("Admins Without MFA", "AdminsWithoutMfa", { steps: [[null, C.green], [1, C.orange]],
        drill: dash("sg-reports-mfa-scorecard", { evidenceTable: "MfaRegistrations", record: "All", mfaPopulation: "AdminWithoutMfa" }),
        drillTitle: "Current admin registration evidence", desc: "The KPI is a daily snapshot; current registration evidence may have a different capture time." }),
      kpi("High-Risk Devices", "HighRiskDevices", { steps: [[null, C.green], [1, C.red]],
        drill: dash("sg-vuln-device-exposure"), drillTitle: "Device exposure" }),
      kpi("Policy Compliance", "PolicyCompliancePct", { unit: "percent", decimals: 0, steps: [[null, C.red], [40, C.orange], [70, C.green]],
        drill: dash("sg-coach-security-scores"), drillTitle: "Policy compliance detail" }),
      delta("Critical vulns", "CriticalVulns", true), delta("Admins without MFA", "AdminsWithoutMfa", true),
      delta("High-risk devices", "HighRiskDevices", true), delta("Policy compliance %", "PolicyCompliancePct", false),

      L.row("Remediation focus (the items behind the KPIs)"),
      L.table("Critical CVEs on active devices", `SELECT t.CveId AS CVE, MAX(t.CvssScore) AS CVSS,
          CASE WHEN MAX(t.ExploitabilityLevel IN ('ExploitIsPublic','ExploitIsVerified','ExploitIsInKit')) = 1 THEN 'Yes' ELSE '' END AS Exploitable,
          COUNT(DISTINCT t.DeviceId) AS Devices, MAX(t.SoftwareVendor || ' ' || t.SoftwareName) AS Software,
          CASE WHEN MAX(t.SecurityUpdateAvailable = 'false') = 1 THEN 'No fix' ELSE 'Update available' END AS Fix
        ${TVM_ORG} AND t.VulnerabilitySeverityLevel = 'Critical' GROUP BY t.CveId ORDER BY Exploitable DESC, Devices DESC, CVSS DESC`,
        { w: 12, h: 10, sortBy: ["Devices", true], desc: "Distinct critical CVEs on active, org-scoped devices (the Critical Vulnerabilities KPI).",
          cols: { CVE: { width: 160, link: dash("sg-vuln-cve-explorer", { cve: "${__value.raw}", severity: "All" }), linkTitle: "Open CVE" },
            Exploitable: { width: 100, color: { Yes: C.red } }, Fix: { width: 130, color: { "No fix": C.orange, "Update available": C.green } }, Devices: { width: 80 } } }),
      L.table("High-risk devices", `SELECT MachineId, ComputerDnsName AS Device, OsPlatform AS OS, ExposureLevel AS Exposure, HealthStatus AS Health,
          CAST(julianday('now') - julianday(LastSeen) AS INTEGER) AS "Days since seen"
        FROM Machines WHERE ClientName = ${CL} AND RiskScore = 'High' ORDER BY "Days since seen"`,
        { w: 12, h: 10, desc: "Defender for Endpoint devices with RiskScore = High (the High-Risk Devices KPI).",
          cols: { MachineId: { hidden: true }, Device: { link: dash("sg-vuln-device", { device: '${__data.fields["MachineId"]}' }), linkTitle: "Open device" },
            Exposure: { color: { High: C.red, Medium: C.orange, Low: C.amber } }, Health: { color: { Active: C.green, Inactive: C.grey } } } }),
      L.table("Admins without MFA", `SELECT UserPrincipalName AS UPN, UserDisplayName AS Name, MethodsRegistered AS "Methods registered", DefaultMfaMethod AS "Default method"
        FROM MfaRegistrations WHERE ClientName = ${CL} AND IsAdmin = 1 AND IsMfaRegistered = 0 ORDER BY UPN`,
        { w: 12, h: 8, noValue: "All admins are MFA registered",
          cols: { UPN: { link: dash("sg-tactical-user", { upn: "${__value.raw}" }), linkTitle: "Open user" } } }),
      L.table("Non-compliant Azure policies (latest evaluation)", `SELECT PolicyAssignmentId AS "Policy assignment", COUNT(DISTINCT ResourceId) AS "Non-compliant resources",
          COUNT(DISTINCT SubscriptionId) AS Subscriptions, MAX(EvaluationDate) AS "Last evaluated"
        FROM PolicyCompliance WHERE ClientName = ${CL} AND ComplianceState <> 'Compliant' GROUP BY PolicyAssignmentId ORDER BY 2 DESC`,
        { w: 12, h: 8, noValue: "No Azure Policy evaluations synced for this client", desc: "Drives the Policy Compliance KPI (compliant / all evaluated resources).",
          cols: { "Policy assignment": { wrap: true } } }),

      L.row("Posture trend"),
      L.ts("Posture Index", `SELECT CAST(strftime('%s', SnapshotDate) AS INTEGER) AS time, PostureIndex AS "Posture Index"
        FROM PostureSnapshots WHERE ClientName = ${CL} AND CAST(strftime('%s', SnapshotDate) AS INTEGER) >= \${__from:date:seconds} ORDER BY SnapshotDate`,
        { w: 12, h: 8, min: 0, max: 100, color: C.cyan, drill: CHANGES, drillTitle: "What changed" }),
      L.ts("Critical Vulnerabilities", `SELECT CAST(strftime('%s', SnapshotDate) AS INTEGER) AS time, CriticalVulns AS "Critical vulns", ExploitableVulns AS "Exploitable vulns"
        FROM PostureSnapshots WHERE ClientName = ${CL} AND CAST(strftime('%s', SnapshotDate) AS INTEGER) >= \${__from:date:seconds} ORDER BY SnapshotDate`,
        { w: 12, h: 8, colors: { "Critical vulns": C.red, "Exploitable vulns": C.orange }, drill: CHANGES, drillTitle: "What changed" }),

      L.row("Posture scorecard"),
      L.table("Posture scorecard (latest vs previous snapshot)", `
        WITH l AS ${LATEST}, p AS ${PREV}
        SELECT m.Metric, m.Current, m.Previous, ROUND(m.Current - m.Previous, 1) AS Change FROM (
          SELECT 1 o, 'Posture Index' Metric, l.PostureIndex Current, p.PostureIndex Previous FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 2, 'Cloud Secure Score %', l.SecureScorePct, p.SecureScorePct FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 3, 'Device Safety %', l.DeviceSafetyPct, p.DeviceSafetyPct FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 4, 'MFA Registered %', l.MfaRegisteredPct, p.MfaRegisteredPct FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 5, 'Policy Compliance %', l.PolicyCompliancePct, p.PolicyCompliancePct FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 6, 'Critical Vulnerabilities', l.CriticalVulns, p.CriticalVulns FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 7, 'Exploitable Vulnerabilities', l.ExploitableVulns, p.ExploitableVulns FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 8, 'Total Vulnerabilities', l.TotalVulns, p.TotalVulns FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 9, 'High-Risk Devices', l.HighRiskDevices, p.HighRiskDevices FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 10, 'Stale Devices', l.StaleDevices, p.StaleDevices FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 11, 'Admins Without MFA', l.AdminsWithoutMfa, p.AdminsWithoutMfa FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 12, 'Standing Privileged Roles', l.StandingPrivileged, p.StandingPrivileged FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 13, 'Conditional Access Enabled', l.CaEnabled, p.CaEnabled FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 14, 'Open Incidents', l.OpenIncidents, p.OpenIncidents FROM l LEFT JOIN p ON 1
          UNION ALL SELECT 15, 'Certificates Expiring (30d)', l.CertsExpiring30d, p.CertsExpiring30d FROM l LEFT JOIN p ON 1
        ) m ORDER BY m.o`,
        { w: 24, h: 12, filterable: false, cols: { Metric: { width: 320 } }, links: [{ title: "What changed", url: CHANGES }] }),
      L.table("Snapshot", `SELECT SnapshotDate AS "Snapshot date", CapturedAt AS "KPI snapshot captured (UTC)",
        (SELECT MAX(SyncedAt) FROM TvmExports WHERE ClientName = ${CL}) AS "Latest vulnerability sync (UTC)",
        (SELECT MAX(SyncedAt) FROM Machines WHERE ClientName = ${CL}) AS "Latest device sync (UTC)",
        TotalDevices AS "Total devices", ActiveDevices AS "Active devices",
        (SELECT COUNT(*) FROM PostureSnapshots WHERE ClientName = ${CL}) AS "Snapshots on file" FROM ${LATEST}`, { w: 24, h: 3, filterable: false })
    ];
  }
};
