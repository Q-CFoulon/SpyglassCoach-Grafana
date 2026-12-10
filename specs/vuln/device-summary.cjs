// /vuln/device-summary (Vuln/DeviceSummary.razor): per-device vulnerability summary (DeviceVulnerabilitySummaries, active devices).
const { CL, ACTIVE, TVM, choiceVar } = require("./_vuln.js");

const DV = `DeviceVulnerabilitySummaries d WHERE d.ClientName = ${CL} AND d.DeviceId IN (${ACTIVE})`;

module.exports = {
  route: "/vuln/device-summary",
  title: "Device Vulnerability Summary",
  desc: "Per-device vulnerability summary of the active fleet: CVE count, max CVSS, criticality (Exploitable / Critical / ...), owner and status; plus the OS mix of exposed devices.",
  note: "variable criticality filters the grid (set by the KPIs)",
  vars: [choiceVar("criticality", "Vulnerability Criticality", ["All", "Exploitable", "Critical", "High", "Medium", "Low"])],
  panels: (L) => {
    const { C } = L;
    const CRIT = { Exploitable: C.red, Critical: L.SEV.Critical, High: C.orange, Medium: C.blue, Low: C.green };
    const self = (v) => L.dash("sg-vuln-device-summary", { criticality: v });
    return [
      L.row("Active fleet"),
      L.stat("Total Devices", `SELECT COUNT(*) AS value FROM ${DV}`, { w: 6, color: C.navy, drill: self("All"), drillTitle: "List all devices" }),
      L.stat("Total CVEs", `SELECT COUNT(DISTINCT t.CveId) AS value FROM ${TVM}`,
        { w: 6, color: C.purple, drill: L.dash("sg-vuln-cve-explorer", { cve: "All", severity: "All", exploitable: "All" }), drillTitle: "List the CVEs" }),
      L.stat("Critical Devices", `SELECT COUNT(*) AS value FROM ${DV} AND d.VulnerabilityCriticality = 'Critical'`,
        { w: 6, steps: [[null, C.green], [1, "#D4A017"]], drill: self("Critical"), drillTitle: "List the critical devices" }),
      L.stat("Exploitable Devices", `SELECT COUNT(*) AS value FROM ${DV} AND d.VulnerabilityCriticality = 'Exploitable'`,
        { w: 6, steps: [[null, C.green], [1, "#C0392B"]], drill: self("Exploitable"), drillTitle: "List the exploitable devices" }),
      L.bargauge("OS Distribution (exposed devices)", `SELECT CASE WHEN TRIM(COALESCE(m.OsPlatform, '')) = '' THEN 'Unknown' ELSE m.OsPlatform END AS OS, COUNT(*) AS Devices
          FROM Machines m WHERE m.ClientName = ${CL} AND m.MachineId IN (${ACTIVE}) AND m.ExposureLevel IS NOT NULL AND m.ExposureLevel NOT IN ('', 'None')
          GROUP BY 1 ORDER BY 2 DESC`,
        { w: 24, h: 8, color: C.cyan, desc: "Devices with a Defender exposure level, grouped by operating system.",
          drill: L.dash("sg-vuln-device-exposure", { scope: "Active", exposure: "Exposed", os: '${__data.fields["OS"]:percentencode}' }), drillTitle: "List these devices" }),
      L.table("Device Vulnerability Summary", `
        SELECT d.DeviceId AS "Device ID", d.DeviceName AS "Device Name", d.PrimaryUser AS "Primary User", d.Department, d.VulnerabilityCriticality AS "Vulnerability Criticality",
          d.CveCount AS "CVE Count", d.MaxCvss AS "Max CVSS", d.DeviceOs AS "Device OS", d.DeviceType AS "Device Type",
          substr(d.DateFirstDetected, 1, 10) AS "Date First Detected", substr(d.DateLastDetected, 1, 10) AS "Date Last Detected", d.Status,
          d.RiskAcceptance AS "Risk Acceptance", d.AssetCriticality AS "Asset Criticality", d.DataType AS "Data Type", d.Location
        FROM ${DV} AND ('\${criticality}' = 'All' OR d.VulnerabilityCriticality = '\${criticality}') ORDER BY d.DateLastDetected DESC`,
        { w: 24, h: 16, noValue: "No device vulnerability summary for this client",
          cols: { "Device ID": { width: 120 }, "Device Name": { width: 240, link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]}' }), linkTitle: "Open device" },
            "Vulnerability Criticality": { width: 150, badge: CRIT }, "CVE Count": { width: 90, steps: [[null, C.green], [1, C.amber], [100, C.orange], [500, C.red]] },
            "Max CVSS": { width: 90, decimals: 1 } } }),
    ];
  }
};
