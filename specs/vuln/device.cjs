// /vuln/device/{DeviceId} (Vuln/DeviceDetail.razor) - canonical device drill target: uid sg-vuln-device, variable device = MachineId (All = active fleet).
const { CL, ACTIVE, EXPL, choiceVar } = require("./_vuln.js");
const { group } = require("../../scope.js");

const ALLDEV = `\${device:sqlstring} IN ('All', '')`;
// The selected device (any health state, as the app), or the whole active fleet when device = All.
const D = `SELECT MachineId FROM Machines WHERE ClientName = ${CL} AND ((${ALLDEV} AND MachineId IN (${ACTIVE})) OR MachineId = \${device:sqlstring})`;
const SEVF = `('\${severity}' = 'All' OR t.VulnerabilitySeverityLevel = '\${severity}' OR ('\${severity}' = 'MedLow' AND t.VulnerabilitySeverityLevel IN ('Medium', 'Low')))`;
const TV = `TvmExports t WHERE t.ClientName = ${CL} AND ${group("t.MachineGroups")} AND t.DeviceId IN (${D})`;

module.exports = {
  route: "/vuln/device/{DeviceId}",
  uid: "sg-vuln-device",
  title: "Device Details",
  desc: "One device (variable `device` = MDE MachineId): identity, owner, risk summary, org-scoped vulnerabilities, software and configuration gaps. With device = All the panels cover the whole active fleet.",
  note: "risk summary counts every org-scoped TVM row of the device (the app counts its top-500 rows)",
  vars: [
    { name: "device", label: "Device (MachineId)", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { ...choiceVar("severity", "Severity", ["All", "Critical", "High", "Medium", "Low", "MedLow"]) },
  ],
  panels: (L) => {
    const { C, SEV } = L;
    const self = (o) => L.dash("sg-vuln-device", { device: "${device}", severity: "${severity}", ...o });
    const devLink = L.dash("sg-vuln-device", { device: '${__data.fields["Machine ID"]}', severity: "All" });
    const cveLink = L.dash("sg-vuln-cve-explorer", { cve: "${__value.raw}", severity: "All", exploitable: "All" });
    const sevStat = (title, cond, color, sev) => L.stat(title, `SELECT COUNT(*) AS value FROM ${TV} AND ${cond}`,
      { w: 4, h: 4, steps: [[null, C.green], [1, color]], drill: self({ severity: sev }), drillTitle: `List the ${title} vulnerabilities` });
    return [
      L.row("Device information"),
      L.table("Device Information", `
        SELECT COALESCE(m.ComputerDnsName, m.MachineId) AS Device, m.MachineId AS "Machine ID", m.OsPlatform AS "OS Platform", m.OsVersion AS "OS Version",
          m.OsBuild AS "OS Build", m.HealthStatus AS "Health Status", m.RiskScore AS Risk, m.ExposureLevel AS Exposure, m.RbacGroupName AS "Device Group",
          m.MachineTags AS Tags, substr(m.LastSeen, 1, 16) AS "Last Seen", substr(m.FirstSeen, 1, 16) AS "First Seen",
          o.OwnerDisplayName AS Owner, o.OwnerUpn AS "Owner UPN"
        FROM Machines m LEFT JOIN (SELECT DeviceId, MAX(OwnerDisplayName) AS OwnerDisplayName, MAX(OwnerUpn) AS OwnerUpn FROM DeviceOwners WHERE ClientName = ${CL} GROUP BY DeviceId) o
          ON o.DeviceId IN (m.MachineId, m.AadDeviceId)
        WHERE m.ClientName = ${CL} AND m.MachineId IN (${D}) ORDER BY m.ComputerDnsName LIMIT 500`,
        { w: 24, h: 6, noValue: "Device not found.",
          desc: "Machines row of the device (any health state) with its owner from DeviceOwners (matched on the Entra device id; the app matches MachineId, which never hits). device = All lists the active fleet (max 500).",
          cols: { Device: { width: 220, link: devLink, linkTitle: "Open this device" }, "Machine ID": { width: 140 },
            Risk: { width: 90, badge: { High: C.red, Medium: C.orange, Low: C.green, Informational: C.grey, None: C.grey } },
            Exposure: { width: 90, badge: { High: C.red, Medium: C.orange, Low: C.green, None: C.grey } },
            "Health Status": { width: 120, color: { Active: C.green, Inactive: C.red } },
            "Owner UPN": { link: L.dash("sg-tactical-user", { upn: "${__value.raw}" }), linkTitle: "Open user" } } }),

      L.row("Risk summary (org-scoped TVM rows)"),
      sevStat("Critical", "t.VulnerabilitySeverityLevel = 'Critical'", SEV.Critical, "Critical"),
      sevStat("High", "t.VulnerabilitySeverityLevel = 'High'", SEV.High, "High"),
      sevStat("Med/Low", "t.VulnerabilitySeverityLevel IN ('Medium', 'Low')", SEV.Medium, "MedLow"),
      L.stat("Distinct CVEs", `SELECT COUNT(DISTINCT t.CveId) AS value FROM ${TV}`,
        { w: 4, h: 4, color: C.blue, drill: self({ severity: "All" }), drillTitle: "List all vulnerabilities" }),
      L.stat("Exploitable CVEs", `SELECT COUNT(DISTINCT t.CveId) AS value FROM ${TV} AND ${EXPL}`,
        { w: 4, h: 4, steps: [[null, C.green], [1, C.red]], drill: self({ severity: "All" }), drillTitle: "List the vulnerabilities (Exploitability column)" }),
      L.stat("Missing security updates", `SELECT COUNT(*) AS value FROM ${TV} AND t.SecurityUpdateAvailable = 'true'`,
        { w: 4, h: 4, steps: [[null, C.green], [1, C.orange]], drill: L.dash("sg-vuln-missing-updates", { device: "${device}" }), drillTitle: "Missing updates of this device" }),

      L.table("Vulnerabilities (top 500 by CVSS)", `
        SELECT t.DeviceName AS Device, t.CveId AS "CVE ID", t.VulnerabilitySeverityLevel AS Severity, t.CvssScore AS CVSS,
          TRIM(COALESCE(t.SoftwareVendor, '') || ' ' || COALESCE(t.SoftwareName, '') || ' ' || COALESCE(t.SoftwareVersion, '')) AS Software,
          t.SecurityUpdateAvailable AS "Update Available", t.ExploitabilityLevel AS Exploitability, t.RecommendationReference AS Recommendation,
          substr(t.FirstSeenTimestamp, 1, 10) AS "First seen"
        FROM ${TV} AND ${SEVF} ORDER BY t.CvssScore DESC LIMIT 500`,
        { w: 24, h: 12, noValue: "No vulnerability records found for this device.",
          cols: { Device: { width: 200 }, "CVE ID": { width: 150, link: cveLink, linkTitle: "Open CVE" }, Severity: { width: 95, badge: SEV }, CVSS: { width: 65, decimals: 1 },
            "Update Available": { width: 120 }, Exploitability: { width: 140, color: { ExploitIsPublic: C.red, ExploitIsVerified: C.red, ExploitIsInKit: C.red } },
            Recommendation: { width: 240, link: L.dash("sg-vuln-recommendation", { recommendation: "${__value.raw}" }), linkTitle: "Open recommendation" },
            "First seen": { width: 100 } } }),

      L.row("Software and configuration"),
      L.table("Software inventory (top 500 by weaknesses)", `
        SELECT s.DeviceName AS Device, s.DeviceId AS "Device ID", s.SoftwareVendor AS Vendor, s.SoftwareName AS Software, s.SoftwareVersion AS Version,
          s.NumberOfWeaknesses AS Weaknesses, CASE WHEN s.EndOfSupportDate < date('now') THEN 'EOS' ELSE '' END AS EOS, substr(s.EndOfSupportDate, 1, 10) AS "EOS Date"
        FROM SoftwareInventory s WHERE s.ClientName = ${CL} AND s.DeviceId IN (${D}) ORDER BY s.NumberOfWeaknesses DESC LIMIT 500`,
        { w: 12, h: 12, noValue: "No software inventory for this device",
          cols: { Device: { link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]:percentencode}' }), linkTitle: "Open device" },
            "Device ID": { hidden: true }, Weaknesses: { width: 100, steps: [[null, C.green], [1, C.orange], [10, C.red]] }, EOS: { width: 60, badge: { EOS: C.red } }, "EOS Date": { width: 100 } } }),
      L.table("Non-compliant applicable configurations (max 500)", `
        SELECT m.DeviceName AS Device, m.DeviceId AS "Device ID", m.ConfigurationName AS Configuration, m.ConfigurationCategory AS Category, m.ConfigurationSubcategory AS "Sub-Category",
          json_array(m.ConfigurationId, m.ConfigurationName, m.ConfigurationCategory, m.ConfigurationSubcategory) AS "Configuration key"
        FROM Misconfigurations m WHERE m.ClientName = ${CL} AND m.DeviceId IN (${D}) AND m.IsCompliant = 'False' AND m.IsApplicable = 'True'
        ORDER BY m.ConfigurationCategory, m.ConfigurationName LIMIT 500`,
        { w: 12, h: 12, noValue: "No non-compliant applicable configuration for this device", wrap: true,
          desc: "Open a configuration to see the same device and configuration records, including for a selected inactive device.",
          cols: { Configuration: { link: L.dash("sg-vuln-misconfigurations", { compliant: "Actionable", category: "All",
            device: '${__data.fields["Device ID"]:percentencode}', configuration: '${__data.fields["Configuration key"]:percentencode}' }),
            linkTitle: "Open this device's configuration evidence" }, "Device ID": { hidden: true }, "Configuration key": { hidden: true } } }),
      L.table("Defender AV health and Intune compliance", `
        SELECT COALESCE(m.ComputerDnsName, m.MachineId) AS Device, a.AvMode AS "AV Mode", a.AvSignatureUpToDate AS "Signature up to date",
          a.AvEngineUpToDate AS "Engine up to date", a.AvPlatformUpToDate AS "Platform up to date", a.AvSignatureVersion AS "Signature version",
          md.ComplianceState AS "Intune compliance", md.UserPrincipalName AS "Intune user", substr(md.LastSyncDateTime, 1, 16) AS "Intune last sync"
        FROM Machines m
          LEFT JOIN DeviceAvHealth a ON a.ClientName = m.ClientName AND a.DeviceId = m.MachineId
          LEFT JOIN ManagedDevices md ON md.ClientName = m.ClientName AND m.AadDeviceId IS NOT NULL AND md.AzureAdDeviceId = m.AadDeviceId
        WHERE m.ClientName = ${CL} AND m.MachineId IN (${D}) ORDER BY 1 LIMIT 500`,
        { w: 24, h: 6, noValue: "Device not found.",
          desc: "DeviceAvHealth (advanced hunting) and Intune ManagedDevices joined on Entra device id, as the Compliance vs Vulnerability Gap page does.",
          cols: { "AV Mode": { color: { Active: C.green } }, "Intune compliance": { badge: { compliant: C.green, noncompliant: C.red, inGracePeriod: C.orange, unknown: C.grey } },
            "Intune user": { link: L.dash("sg-tactical-user", { upn: "${__value.raw}" }), linkTitle: "Open user" } } }),
    ];
  }
};
