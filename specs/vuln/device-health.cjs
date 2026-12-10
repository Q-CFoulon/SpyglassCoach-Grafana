// /vuln/device-health (Vuln/DeviceHealth.razor): MDE onboarding coverage, sensor health, Defender AV mode / update status (all synced devices).
const { CL, choiceVar } = require("./_vuln.js");

// One row per synced device with the page's derived labels (NormalizeOnboarding, IsServer, Humanize, IsAvActive, IsUpToDate).
const X = `(SELECT m.MachineId, COALESCE(m.ComputerDnsName, m.MachineId) AS DeviceName, COALESCE(m.OsPlatform, 'Unknown') AS OsPlatform,
    CASE WHEN COALESCE(m.DeviceType, '') LIKE '%Server%' OR COALESCE(m.OsPlatform, '') LIKE '%Server%' THEN 'Server' ELSE 'Endpoint' END AS Class,
    CASE LOWER(TRIM(COALESCE(m.OnboardingStatus, ''))) WHEN 'onboarded' THEN 'Onboarded' WHEN 'canbeonboarded' THEN 'Can be onboarded'
      WHEN 'can be onboarded' THEN 'Can be onboarded' WHEN 'unsupported' THEN 'Unsupported' WHEN 'insufficientinfo' THEN 'Insufficient info'
      WHEN 'insufficient info' THEN 'Insufficient info' WHEN '' THEN 'Unknown' ELSE TRIM(m.OnboardingStatus) END AS Onboarding,
    CASE WHEN TRIM(COALESCE(m.HealthStatus, '')) = '' THEN 'Unknown' WHEN m.HealthStatus = 'NoSensorDataImpairedCommunication' THEN 'No Sensor Data Impaired Communication'
      WHEN m.HealthStatus = 'NoSensorData' THEN 'No Sensor Data' WHEN m.HealthStatus = 'ImpairedCommunication' THEN 'Impaired Communication' ELSE m.HealthStatus END AS Health,
    CASE WHEN m.HealthStatus = 'Active' COLLATE NOCASE THEN 1 ELSE 0 END AS IsActive,
    CASE WHEN m.FirstSeen >= datetime('now', '-7 days') THEN 1 ELSE 0 END AS New7d,
    CASE WHEN a.DeviceId IS NULL THEN 'None' WHEN TRIM(a.AvMode) = 'Active' COLLATE NOCASE THEN 'Active' ELSE 'Issue' END AS Av,
    COALESCE(a.AvMode, '—') AS AvMode,
    CASE WHEN a.DeviceId IS NULL THEN '—'
      WHEN (TRIM(a.AvSignatureUpToDate) = 'true' COLLATE NOCASE OR TRIM(a.AvSignatureUpToDate) = '1')
       AND (TRIM(a.AvEngineUpToDate) = 'true' COLLATE NOCASE OR TRIM(a.AvEngineUpToDate) = '1')
       AND (TRIM(a.AvPlatformUpToDate) = 'true' COLLATE NOCASE OR TRIM(a.AvPlatformUpToDate) = '1') THEN 'Up to Date' ELSE 'Update Issue' END AS UpdateStatus,
    m.LastSeen, m.FirstSeen
  FROM Machines m LEFT JOIN DeviceAvHealth a ON a.ClientName = m.ClientName AND a.DeviceId = m.MachineId COLLATE NOCASE
  WHERE m.ClientName = ${CL}) x`;
const VARS = `('\${onboarding}' = 'All' OR x.Onboarding = '\${onboarding}') AND ('\${class}' = 'All' OR x.Class = '\${class}')
  AND ('\${active}' = 'All' OR x.IsActive = 1) AND ('\${new7d}' = 'All' OR x.New7d = 1) AND ('\${os}' IN ('All', '') OR x.OsPlatform LIKE '%' || '\${os}' || '%')
  AND ('\${health}' IN ('All', '') OR x.Health = '\${health}') AND ('\${av}' = 'All' OR x.Av = '\${av}') AND ('\${update}' = 'All' OR x.UpdateStatus = '\${update}')`;

module.exports = {
  route: "/vuln/device-health",
  title: "Device Health",
  desc: "Defender for Endpoint onboarding coverage, sensor health, and Defender Antivirus mode / update status across the managed device fleet (every synced device, as the app).",
  note: "every KPI filters the Device Inventory via the variables · AV mode is reported numerically by the AV feed ('0'/'1'), so the app's 'Active' test classes every device as AV Mode Issue",
  vars: [choiceVar("onboarding", "Onboarding", ["All", "Onboarded", "Can be onboarded", "Insufficient info", "Unsupported", "Unknown"]),
    choiceVar("class", "Class", ["All", "Endpoint", "Server"]), choiceVar("active", "Health = Active", ["All", "Active"]), choiceVar("new7d", "First seen in 7 days", ["All", "Yes"]),
    { name: "os", label: "OS contains", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "health", label: "Sensor health", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    choiceVar("av", "AV mode", ["All", "Active", "Issue", "None"]), choiceVar("update", "Update status", ["All", "Up to Date", "Update Issue", "—"])],
  panels: (L) => {
    const { C } = L;
    const RESET = { onboarding: "All", class: "All", active: "All", new7d: "All", os: "All", health: "All", av: "All", update: "All" };
    const self = (o) => L.dash("sg-vuln-device-health", { ...RESET, ...o });
    const k = (title, where, color, drill, w = 4) => L.stat(title, `SELECT COUNT(*) AS value FROM ${X} WHERE ${where}`,
      { w, h: 3, color, drill: self(drill), drillTitle: `List: ${title}`, valueSize: 32 });
    return [
      L.row("All devices - onboarding status"),
      k("Onboarded", "x.Onboarding = 'Onboarded'", "#1A6B50", { onboarding: "Onboarded" }),
      k("Can be onboarded", "x.Onboarding = 'Can be onboarded'", "#1A5276", { onboarding: "Can be onboarded" }),
      k("Insufficient info", "x.Onboarding = 'Insufficient info'", "#566573", { onboarding: "Insufficient info" }),
      k("Unsupported", "x.Onboarding = 'Unsupported'", "#C0392B", { onboarding: "Unsupported" }),
      k("New Servers (7d)", "x.Class = 'Server' AND x.New7d = 1", "#7D3C98", { class: "Server", new7d: "Yes" }),
      k("Total", "1 = 1", "#117A8B", {}),
      L.row("Endpoints and servers"),
      k("All Endpoints", "x.Class = 'Endpoint'", "#1A5276", { class: "Endpoint" }, 3),
      k("Endpoints Active", "x.Class = 'Endpoint' AND x.IsActive = 1", "#1A6B50", { class: "Endpoint", active: "Active" }, 3),
      k("Endpoints Onboarded", "x.Class = 'Endpoint' AND x.Onboarding = 'Onboarded'", "#117A8B", { class: "Endpoint", onboarding: "Onboarded" }, 3),
      k("Endpoints Can be onboarded", "x.Class = 'Endpoint' AND x.Onboarding = 'Can be onboarded'", "#566573", { class: "Endpoint", onboarding: "Can be onboarded" }, 3),
      k("All Servers", "x.Class = 'Server'", "#1A5276", { class: "Server" }, 3),
      k("Servers Active", "x.Class = 'Server' AND x.IsActive = 1", "#1A6B50", { class: "Server", active: "Active" }, 3),
      k("Windows Servers", "x.Class = 'Server' AND x.OsPlatform LIKE '%Windows%'", "#2471A3", { class: "Server", os: "Windows" }, 3),
      k("Linux Servers", "x.Class = 'Server' AND x.OsPlatform LIKE '%Linux%'", "#B9770E", { class: "Server", os: "Linux" }, 3),
      L.row("Sensor health and Defender Antivirus"),
      L.bargauge("Sensor Health Status", `SELECT x.Health AS Health, COUNT(*) AS Devices FROM ${X} GROUP BY 1 ORDER BY 2 DESC`,
        { w: 9, h: 9, color: C.cyan, desc: "Defender sensor reporting state. Inactive / impaired / no-sensor-data devices may have gaps in protection telemetry.",
          drill: self({ health: '${__data.fields["Health"]:percentencode}' }), drillTitle: "List these devices" }),
      L.table("MDE Device Health - AV Mode and Update Status", `
        SELECT 'AV Mode' AS Measure, SUM(x.Av = 'Active') AS Active, SUM(x.Av = 'Issue') AS Issue, SUM(x.Av <> 'None') AS Total,
          SUM(x.Av = 'Active' AND x.Class = 'Server') AS "Servers Active", SUM(x.Av = 'Issue' AND x.Class = 'Server') AS "Servers Issue",
          SUM(x.Av = 'Active' AND x.Class = 'Endpoint') AS "Endpoints Active", SUM(x.Av = 'Issue' AND x.Class = 'Endpoint') AS "Endpoints Issue" FROM ${X}
        UNION ALL SELECT 'Update Status (signature + engine + platform current)', SUM(x.UpdateStatus = 'Up to Date'), SUM(x.UpdateStatus = 'Update Issue'), SUM(x.Av <> 'None'),
          SUM(x.UpdateStatus = 'Up to Date' AND x.Class = 'Server'), SUM(x.UpdateStatus = 'Update Issue' AND x.Class = 'Server'),
          SUM(x.UpdateStatus = 'Up to Date' AND x.Class = 'Endpoint'), SUM(x.UpdateStatus = 'Update Issue' AND x.Class = 'Endpoint') FROM ${X}`,
        { w: 15, h: 5, filterable: false, noValue: "No Defender Antivirus telemetry yet. Run a Device Health sync.",
          desc: "Devices reporting AV telemetry (DeviceTvmInfoGathering). 'Up to Date' requires signature, engine and platform versions all current. Use the drill links to list the devices.",
          links: [{ title: "List AV mode issues", url: self({ av: "Issue" }) }, { title: "List update issues", url: self({ update: "Update Issue" }) }],
          cols: { Measure: { width: 330 }, Issue: { steps: [[null, C.green], [1, C.red]] }, "Servers Issue": { steps: [[null, C.green], [1, C.red]] },
            "Endpoints Issue": { steps: [[null, C.green], [1, C.red]] } } }),
      k("AV Mode Issue", "x.Av = 'Issue'", "#C0392B", { av: "Issue" }, 5),
      k("Update Issue", "x.UpdateStatus = 'Update Issue'", "#C0392B", { update: "Update Issue" }, 5),
      k("AV Active", "x.Av = 'Active'", "#1A6B50", { av: "Active" }, 5),
      L.row("Device inventory"),
      L.table("Device Inventory (filtered by the variables)", `
        SELECT x.DeviceName AS "Device Name", x.MachineId AS "Machine ID", x.OsPlatform AS "OS Platform", x.Class, x.Onboarding, x.Health, x.AvMode AS "AV Mode",
          x.UpdateStatus AS "Update Status", substr(x.LastSeen, 1, 10) AS "Last Seen", substr(x.FirstSeen, 1, 10) AS "First Seen"
        FROM ${X} WHERE ${VARS} ORDER BY x.DeviceName`,
        { w: 24, h: 16, noValue: "No device data for this client. Run a Vulnerability or full sync to populate the device inventory.",
          cols: { "Device Name": { width: 260, link: L.dash("sg-vuln-device", { device: '${__data.fields["Machine ID"]}' }), linkTitle: "Open device" }, "Machine ID": { hidden: true },
            Health: { width: 170, color: { Active: C.green, Inactive: C.red, "No Sensor Data": C.orange, "Impaired Communication": C.orange, "No Sensor Data Impaired Communication": C.orange } },
            "Update Status": { width: 120, badge: { "Up to Date": C.green, "Update Issue": C.red } }, Class: { width: 90 } } }),
      L.row("What changed: stale devices"),
      L.table("Changes since previous snapshot (stale devices)", `
        WITH d AS (SELECT DISTINCT Day FROM HistStaleDevices WHERE ClientName = ${CL} ORDER BY Day DESC LIMIT 2),
             cur AS (SELECT * FROM HistStaleDevices WHERE ClientName = ${CL} AND Day = (SELECT MAX(Day) FROM d)),
             prev AS (SELECT * FROM HistStaleDevices WHERE ClientName = ${CL} AND Day = (SELECT MIN(Day) FROM d) AND (SELECT COUNT(*) FROM d) = 2)
        SELECT 'New stale' AS Change, DeviceName AS "Device Name", MachineId AS "Machine ID", OsPlatform AS "OS Platform", HealthStatus AS Health, substr(LastSeen, 1, 10) AS "Last Seen"
          FROM cur WHERE EXISTS (SELECT 1 FROM prev) AND MachineId NOT IN (SELECT MachineId FROM prev)
        UNION ALL SELECT 'No longer stale', DeviceName, MachineId, OsPlatform, HealthStatus, substr(LastSeen, 1, 10) FROM prev WHERE MachineId NOT IN (SELECT MachineId FROM cur)`,
        { w: 24, h: 8, noValue: "No change recorded yet (history starts 2026-11-21; a day is added per refresh)",
          desc: "HistStaleDevices (= PostureSnapshots.StaleDevices) between the two most recent recorded days.",
          links: [{ title: "What changed (all sets)", url: L.dash("sg-changes", { since: "previous" }) }],
          cols: { Change: { width: 140, badge: { "New stale": C.red, "No longer stale": C.green } },
            "Device Name": { width: 260, link: L.dash("sg-vuln-device", { device: '${__data.fields["Machine ID"]}' }), linkTitle: "Open device" }, "Machine ID": { hidden: true } } }),
    ];
  }
};
