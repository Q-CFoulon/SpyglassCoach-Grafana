// /vuln/missing-updates (Vuln/MissingUpdates.razor): TVM rows where a security update is available but not installed (active, org-scoped).
const { TVM, sevRank, choiceVar } = require("./_vuln.js");
const { tvmDeviceCount } = require("../../scope.js");

const FILTER = `t.SecurityUpdateAvailable = 'true' AND (\${severity:sqlstring} = 'All' OR t.VulnerabilitySeverityLevel = \${severity:sqlstring})
  AND (\${device:sqlstring} IN ('All', '') OR t.DeviceId = \${device:sqlstring})`;
const Q = `${TVM} AND ${FILTER}`;

module.exports = {
  route: "/vuln/missing-updates",
  title: "Missing Updates",
  desc: "Devices with known vulnerabilities where a security update is available but not yet installed (active devices, org-scoped TVM rows).",
  note: "variables severity / device (MachineId) filter everything · OS / RBAC / name slicers not reproduced (use the column filters)",
  vars: [choiceVar("severity", "Severity", ["All", "Critical", "High", "Medium", "Low"]),
    { name: "device", label: "Device (MachineId)", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C, SEV } = L;
    const self = (o) => L.dash("sg-vuln-missing-updates", { severity: "${severity:percentencode}", device: "${device:percentencode}", ...o });
    const devLink = L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]:percentencode}' });
    const cveLink = L.dash("sg-vuln-cve-explorer", { cve: "${__value.raw}", severity: "All", exploitable: "All" });
    return [
      L.row("Missing security updates"),
      L.stat("Missing Updates", `SELECT COUNT(*) AS value FROM ${Q}`,
        { w: 6, h: 5, color: "#f44336", desc: "TVM rows (device x CVE x software) with SecurityUpdateAvailable = true.", drill: self({}), drillTitle: "List (table below)" }),
      L.stat("Affected Devices", tvmDeviceCount(FILTER),
        { w: 6, h: 5, color: "#ff9800", drill: self({}), drillTitle: "Show update records for affected devices",
          desc: "Distinct active devices in the selected scope; the update detail can contain multiple rows per device." }),
      L.bar("Missing updates by severity", `SELECT s.k AS Severity, COALESCE(c.n, 0) AS "Missing updates" FROM
          (SELECT 'Critical' AS k, 1 AS o UNION ALL SELECT 'High', 2 UNION ALL SELECT 'Medium', 3 UNION ALL SELECT 'Low', 4) s
          LEFT JOIN (SELECT t.VulnerabilitySeverityLevel AS k, COUNT(*) AS n FROM ${Q} GROUP BY 1) c ON c.k = s.k ORDER BY s.o`,
        { w: 12, h: 5, horizontal: true, legend: false, color: C.red,
          drill: self({ severity: '${__data.fields["Severity"]}' }), drillTitle: "Filter to this severity" }),

      L.row("Remediation list"),
      L.table("Updates to deploy (by affected devices)", `
        SELECT TRIM(COALESCE(t.SoftwareVendor, '') || ' ' || COALESCE(t.SoftwareName, '')) AS Software, t.RecommendationReference AS Recommendation,
          COUNT(DISTINCT t.DeviceId) AS "Affected devices", COUNT(DISTINCT t.CveId) AS CVEs,
          CASE MAX(${sevRank("t.VulnerabilitySeverityLevel")}) WHEN 4 THEN 'Critical' WHEN 3 THEN 'High' WHEN 2 THEN 'Medium' WHEN 1 THEN 'Low' ELSE '' END AS "Highest severity",
          MAX(t.CvssScore) AS "Max CVSS", COUNT(DISTINCT t.SoftwareVersion) AS "Versions installed"
        FROM ${Q} GROUP BY 1, 2 ORDER BY 3 DESC, 4 DESC LIMIT 500`,
        { w: 24, h: 12, noValue: "No missing security updates on active devices",
          desc: "Missing-update rows grouped by software / Defender recommendation: what to patch first.",
          cols: { Software: { width: 280 }, Recommendation: { width: 300, link: L.dash("sg-vuln-recommendation", { recommendation: "${__value.raw}" }), linkTitle: "Open recommendation" },
            "Affected devices": { width: 130, steps: [[null, C.green], [1, C.amber], [25, C.orange], [100, C.red]] }, CVEs: { width: 80 },
            "Highest severity": { width: 130, badge: SEV }, "Max CVSS": { width: 90, decimals: 1 } } }),
      L.table("Missing Updates (top 2,000 by CVSS)", `
        SELECT t.DeviceName AS Device, t.DeviceId AS "Device ID", t.OsPlatform AS OS, t.CveId AS CVE, t.VulnerabilitySeverityLevel AS Severity, t.CvssScore AS CVSS,
          TRIM(COALESCE(t.SoftwareVendor, '') || ' ' || COALESCE(t.SoftwareName, '') || ' ' || COALESCE(t.SoftwareVersion, '')) AS Software, t.SecurityUpdateAvailable AS "Update Available"
        FROM ${Q} ORDER BY t.CvssScore DESC LIMIT 2000`,
        { w: 24, h: 16, noValue: "No missing security updates on active devices",
          cols: { Device: { width: 230, link: devLink, linkTitle: "Open device" }, "Device ID": { hidden: true }, CVE: { width: 150, link: cveLink, linkTitle: "Open CVE" },
            Severity: { width: 95, badge: SEV }, CVSS: { width: 70, decimals: 1 }, "Update Available": { width: 120 } } }),
    ];
  }
};
