// /vuln/eos-operating-systems (Vuln/EosOperatingSystems.razor): active devices on an OS past Microsoft / Apple end of support (EosLookup.cs).
const { CL, ACTIVE, EOS_OS_DEVICES } = require("./_vuln.js");

module.exports = {
  route: "/vuln/eos-operating-systems",
  title: "EOS Operating Systems",
  desc: "Active devices running an operating system past its Microsoft / Apple end-of-support date (static lifecycle table of the app's EosLookup.cs).",
  note: "EosLookup rules translated to SQL GLOB patterns (first match wins; EOS once today > EOS date) · variable os filters the device list",
  vars: [{ name: "os", label: "EOS operating system", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const self = (o) => L.dash("sg-vuln-eos-operating-systems", { os: "All", ...o });
    return [
      L.row("End-of-support operating systems"),
      L.stat("Devices on EOS OS", `SELECT COUNT(*) AS value FROM ${EOS_OS_DEVICES}`,
        { w: 6, color: "#E02020", drill: self({}), drillTitle: "List the devices" }),
      L.stat("Distinct EOS Versions", `SELECT COUNT(DISTINCT OsLabel) AS value FROM ${EOS_OS_DEVICES}`, { w: 6, color: "#FFC107", drill: self({}), drillTitle: "EOS breakdown" }),
      L.stat("Total Devices", `SELECT COUNT(*) AS value FROM ActiveMachines WHERE ClientName = ${CL}`,
        { w: 6, color: "#2196F3", noValue: "No Device Data Available", desc: "Active devices.",
          drill: L.dash("sg-vuln-device-exposure", { scope: "Active" }), drillTitle: "List the active devices" }),
      L.stat("EOS Percentage", `SELECT 100.0 * (SELECT COUNT(*) FROM ${EOS_OS_DEVICES}) / NULLIF((SELECT COUNT(*) FROM ActiveMachines WHERE ClientName = ${CL}), 0) AS value`,
        { w: 6, unit: "percent", decimals: 1, steps: [[null, C.green], [10.0001, C.red]], desc: "Devices on EOS OS / active devices (red above 10%).", drill: self({}), drillTitle: "List the devices" }),
      L.table("EOS Operating System Breakdown (by device count)", `
        SELECT OsLabel AS "Operating System", MIN(OsVersion) AS Version, EosDate AS "EOS Date", COUNT(*) AS "Device Count"
        FROM ${EOS_OS_DEVICES} GROUP BY OsLabel, EosDate ORDER BY 4 DESC`,
        { w: 24, h: 8, noValue: "No End-of-Support Operating Systems Detected",
          desc: "Remediation list: upgrade or retire these devices. Click an OS to list its devices.",
          cols: { "Operating System": { width: 280, link: self({ os: "${__value.raw:percentencode}" }), linkTitle: "List the devices" }, "EOS Date": { width: 120 }, "Device Count": { width: 120 } } }),
      L.table("Devices Running EOS Operating Systems", `
        SELECT DeviceName AS Device, MachineId AS "Device ID", OsLabel AS "Operating System", OsVersion AS Version, EosDate AS "EOS Date",
          COALESCE(RbacGroupName, '') AS "RBAC Group", substr(LastSeen, 1, 10) AS "Last Seen"
        FROM ${EOS_OS_DEVICES} WHERE '\${os}' IN ('All', '') OR OsLabel = '\${os}' ORDER BY OsLabel, DeviceName`,
        { w: 24, h: 16, noValue: "No devices match the current filter criteria.",
          cols: { Device: { width: 260, link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]}' }), linkTitle: "Open device" }, "Device ID": { hidden: true },
            "EOS Date": { width: 110 }, "Last Seen": { width: 110 } } }),
    ];
  }
};
