// /vuln/device-exposure (Vuln/DeviceExposure.razor): device risk and exposure levels.
const { CL, ACTIVE, choiceVar } = require("./_vuln.js");

const KQ = `Machines m WHERE m.ClientName = ${CL} AND m.MachineId IN (${ACTIVE})`;
const TF = `m.ClientName = ${CL} AND ('\${scope}' = 'All' OR m.MachineId IN (${ACTIVE}))
  AND ('\${risk}' IN ('All', '') OR m.RiskScore = '\${risk}')
  AND ('\${exposure}' IN ('All', '') OR m.ExposureLevel = '\${exposure}' OR ('\${exposure}' = 'Exposed' AND m.ExposureLevel IS NOT NULL AND m.ExposureLevel NOT IN ('', 'None')))
  AND ('\${os}' IN ('All', '') OR (CASE WHEN TRIM(COALESCE(m.OsPlatform, '')) = '' THEN 'Unknown' ELSE m.OsPlatform END) = '\${os}')`;
const ORDERED = (col) => `SELECT s.k AS "${col}", COALESCE(c.n, 0) AS value FROM
  (SELECT 'High' AS k, 1 AS o UNION ALL SELECT 'Medium', 2 UNION ALL SELECT 'Low', 3 UNION ALL SELECT 'None', 4) s
  JOIN (SELECT m.${col === "Risk" ? "RiskScore" : "ExposureLevel"} AS k, COUNT(*) AS n FROM ${KQ} GROUP BY 1) c ON c.k = s.k ORDER BY s.o`;
const HIST = (pick) => `
  WITH d AS (SELECT DISTINCT Day FROM HistHighRiskDevices WHERE ClientName = ${CL} ORDER BY Day DESC LIMIT 2),
       cur AS (SELECT * FROM HistHighRiskDevices WHERE ClientName = ${CL} AND Day = (SELECT MAX(Day) FROM d)),
       prev AS (SELECT * FROM HistHighRiskDevices WHERE ClientName = ${CL} AND Day = (SELECT MIN(Day) FROM d) AND (SELECT COUNT(*) FROM d) = 2)
  ${pick}`;

module.exports = {
  route: "/vuln/device-exposure",
  title: "Device Exposure & Risk Levels",
  desc: "Defender risk score and exposure level of the active fleet (KPIs and charts), with the device list (all synced devices by default, as the app).",
  note: "variables: scope (All devices / Active), risk, exposure (Exposed = any level but None), os - set by clicking a KPI, a slice or an OS bar · OS / RBAC / name slicers not reproduced (use the table column filters)",
  vars: [choiceVar("scope", "Devices", ["All", "Active"]), choiceVar("risk", "Risk", ["All", "High", "Medium", "Low", "Informational", "None"]),
    choiceVar("exposure", "Exposure", ["All", "Exposed", "High", "Medium", "Low", "None"]),
    { name: "os", label: "OS platform", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const RISK = { High: "#f44336", Medium: "#ff9800", Low: "#4caf50", None: "#9e9e9e", Informational: C.grey };
    const self = (o) => L.dash("sg-vuln-device-exposure", { scope: "Active", risk: "All", exposure: "All", os: "All", ...o });
    const devLink = L.dash("sg-vuln-device", { device: '${__data.fields["Machine ID"]}' });
    const riskKpi = (r) => L.stat(`${r} Risk`, `SELECT COUNT(*) AS value FROM ${KQ} AND m.RiskScore = '${r}'`,
      { w: 4, color: RISK[r], noValue: "0", drill: self({ risk: r }), drillTitle: `List the active ${r}-risk devices` });
    return [
      L.row("Active fleet"),
      L.stat("Total Devices", `SELECT COUNT(*) AS value FROM ${KQ}`,
        { w: 4, color: C.blue, desc: "Active devices (HealthStatus Active, seen in 30 days).", drill: self({}), drillTitle: "List the active devices" }),
      riskKpi("High"), riskKpi("Medium"), riskKpi("Low"), riskKpi("Informational"), riskKpi("None"),
      L.pie("Risk Score Distribution", ORDERED("Risk"), { w: 12, h: 8, legendTable: true, colors: RISK,
        desc: "Active devices by Defender risk score (High / Medium / Low / None, as the app's chart).", drill: self({ risk: "${__field.name}" }), drillTitle: "List these devices" }),
      L.pie("Exposure Level Distribution", ORDERED("Exposure"), { w: 12, h: 8, legendTable: true, colors: RISK,
        desc: "Active devices by Defender exposure level.", drill: self({ exposure: "${__field.name}" }), drillTitle: "List these devices" }),

      L.row("Devices"),
      L.table("Devices (newest last seen first)", `
        SELECT COALESCE(m.ComputerDnsName, m.MachineId) AS "Device Name", m.MachineId AS "Machine ID", m.OsPlatform AS "OS Platform", m.RiskScore AS "Risk Score",
          m.ExposureLevel AS "Exposure Level", m.HealthStatus AS "Health Status", m.RbacGroupName AS "Device Group", substr(m.LastSeen, 1, 16) AS "Last Seen"
        FROM Machines m WHERE ${TF} ORDER BY m.LastSeen DESC`,
        { w: 24, h: 16, noValue: "No devices for this client and filter",
          desc: "scope = All lists every synced device (the app's table is not active-filtered); KPI / slice clicks switch to the active fleet.",
          cols: { "Device Name": { width: 240, link: devLink, linkTitle: "Open device" }, "Machine ID": { hidden: true },
            "Risk Score": { width: 110, badge: RISK }, "Exposure Level": { width: 120, badge: RISK },
            "Health Status": { width: 140, color: { Active: C.green, Inactive: C.red } }, "Last Seen": { width: 140 } } }),

      L.row("What changed: high-risk devices"),
      L.table("Changes since previous snapshot (high-risk devices)", HIST(`
        SELECT 'New' AS Change, DeviceName AS "Device Name", MachineId AS "Machine ID", OsPlatform AS "OS Platform", ExposureLevel AS "Exposure Level",
          HealthStatus AS "Health Status", substr(LastSeen, 1, 16) AS "Last Seen" FROM cur WHERE EXISTS (SELECT 1 FROM prev) AND MachineId NOT IN (SELECT MachineId FROM prev)
        UNION ALL SELECT 'Resolved', DeviceName, MachineId, OsPlatform, ExposureLevel, HealthStatus, substr(LastSeen, 1, 16) FROM prev WHERE MachineId NOT IN (SELECT MachineId FROM cur)`),
        { w: 16, h: 8, noValue: "No change recorded yet (history starts 2026-11-21; a day is added per refresh)",
          desc: "HistHighRiskDevices (= PostureSnapshots.HighRiskDevices) between the two most recent recorded days.",
          links: [{ title: "What changed (all sets)", url: L.dash("sg-changes", { since: "previous" }) }],
          cols: { Change: { width: 90, badge: { New: C.red, Resolved: C.green } }, "Device Name": { width: 220, link: devLink, linkTitle: "Open device" }, "Machine ID": { hidden: true } } }),
      L.table("High-risk devices on the latest recorded day", HIST(`
        SELECT DeviceName AS "Device Name", MachineId AS "Machine ID", OsPlatform AS "OS Platform", ExposureLevel AS "Exposure Level", Day AS Recorded FROM cur ORDER BY DeviceName`),
        { w: 8, h: 8, noValue: "No high-risk devices recorded",
          cols: { "Device Name": { link: devLink, linkTitle: "Open device" }, "Machine ID": { hidden: true } } }),
    ];
  }
};
