// Mirrors /tactical/device-compliance (Tactical/DeviceCompliance.razor): Intune managed devices (ManagedDevices) and their compliance state.
const UID = "sg-tactical-device-compliance";
const MD = `ManagedDevices WHERE ClientName = \${client:sqlstring}`;
const STATE_COLORS = { compliant: "#3D8B40", noncompliant: "#C4162A", inGracePeriod: "#E0752D", conflict: "#E0752D", error: "#E0752D", unknown: "#6E7079" };

module.exports = {
  route: "/tactical/device-compliance",
  uid: UID,
  title: "Device Compliance",
  desc: "Intune-managed device compliance status across all platforms (latest sync).",
  note: "click a KPI, slice or bar to filter the device grid (variables State / OS); Intune device ids are not MDE machine ids, so rows link to the primary user rather than the MDE device page",
  vars: [
    { name: "state", label: "Compliance state", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "os", label: "OS", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }
  ],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const go = (state, os = "All") => X.go(UID, { state, os });
    return [
      L.row("Compliance"),
      L.stat("Total Devices", `SELECT COUNT(*) AS value FROM ${MD}`, { w: 6, color: C.blue, drill: go("All") }),
      L.stat("Compliant", `SELECT COUNT(*) AS value FROM ${MD} AND lower(ComplianceState) = 'compliant'`, { w: 6, color: C.green, drill: go("compliant") }),
      L.stat("Non-Compliant", `SELECT COUNT(*) AS value FROM ${MD} AND lower(ComplianceState) = 'noncompliant'`, { w: 6, steps: [[null, C.green], [1, C.red]], drill: go("noncompliant") }),
      L.stat("Compliance Rate", `SELECT 100.0 * SUM(lower(ComplianceState) = 'compliant') / NULLIF(COUNT(*), 0) AS value FROM ${MD}`,
        { w: 6, unit: "percent", decimals: 0, color: C.cyan, noValue: "0%", drill: [{ title: "Devices that are not compliant", url: go("noncompliant") }] }),
      L.row("Breakdown"),
      L.pie("Devices by Compliance State", `SELECT COALESCE(ComplianceState, 'unknown') AS label, COUNT(*) AS value FROM ${MD} GROUP BY 1 ORDER BY 2 DESC`,
        { w: 8, h: 9, colors: STATE_COLORS, legendTable: true, drill: [{ title: "Filter devices by this state", url: go("${__field.displayName:percentencode}") }] }),
      L.bar("Devices by OS and state", `SELECT COALESCE(OperatingSystem, 'Unknown') AS "OS", SUM(lower(ComplianceState) = 'compliant') AS "Compliant",
          SUM(lower(ComplianceState) = 'noncompliant') AS "Non-compliant", SUM(lower(COALESCE(ComplianceState, '')) NOT IN ('compliant', 'noncompliant')) AS "Other"
        FROM ${MD} GROUP BY 1 ORDER BY COUNT(*) DESC`,
        { w: 16, h: 9, stacked: true, colors: { Compliant: C.green, "Non-compliant": C.red, Other: C.grey },
          drill: [{ title: "Filter devices by this OS", url: go("All", "${__data.fields.OS:percentencode}") }] }),
      L.row("Managed devices (State = $state, OS = $os)"),
      L.table("Managed Devices (latest check-in first)", `SELECT DeviceName AS "Device", UserPrincipalName AS "User", OperatingSystem AS "OS", OsVersion AS "OS Version",
          COALESCE(ComplianceState, 'unknown') AS "Compliance", Ownership, Manufacturer, Model, ${X.dt("LastSyncDateTime")} AS "Last Check-In",
          CAST(julianday('now') - julianday(LastSyncDateTime) AS INTEGER) AS "Days Since Check-In",
          CASE IsEncrypted WHEN 1 THEN 'Yes' WHEN 0 THEN 'No' END AS "Encrypted"
        FROM ${MD} AND (\${state:sqlstring} = 'All' OR lower(COALESCE(ComplianceState, 'unknown')) = lower(\${state:sqlstring}))
          AND (\${os:sqlstring} = 'All' OR COALESCE(OperatingSystem, 'Unknown') = \${os:sqlstring})
        ORDER BY LastSyncDateTime DESC`,
        { w: 24, h: 16, noValue: "No managed device data yet — run a Full Sync (or the Intune target). Requires DeviceManagementManagedDevices.Read.All.",
          cols: { Device: { width: 200 }, User: { width: 260, ...X.userLink() }, Compliance: { width: 130, badge: STATE_COLORS },
            "Days Since Check-In": { steps: [[null, C.green], [30, C.orange], [90, C.red]] }, Encrypted: { width: 90, color: { Yes: C.green, No: C.red } } } })
    ];
  }
};
