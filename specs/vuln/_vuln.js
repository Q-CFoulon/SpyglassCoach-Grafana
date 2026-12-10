// Shared SQL fragments for the vuln section (not a spec: build.cjs only loads *.cjs).
// Mirrors Services/ActiveDeviceQuery.cs + ExploitabilityQuery.cs + EosLookup.cs of the Spyglass app.
const CL = "${client:sqlstring}";
const { tvm: TVM } = require("../../scope.js");
const ACTIVE = `SELECT MachineId FROM ActiveMachines WHERE ClientName = ${CL}`;
// Org-scoped ("Affects this organization") TVM rows on active devices; alias t.
const EXPL = `t.ExploitabilityLevel IN ('ExploitIsPublic', 'ExploitIsVerified', 'ExploitIsInKit')`;
const sevRank = (col) => `CASE ${col} WHEN 'Critical' THEN 4 WHEN 'High' THEN 3 WHEN 'Medium' THEN 2 WHEN 'Low' THEN 1 ELSE 0 END`;
const ACTIVE_MACHINES = `Machines m WHERE m.ClientName = ${CL} AND m.MachineId IN (${ACTIVE})`;

// EosLookup.cs as SQL: first matching entry wins, EOS only once today > EOS date (macOS patterns are case-sensitive '^macOS').
const eosCase = (p, v) => {
  const vv = `REPLACE(${v}, '''', '')`;
  const e = [
    [`${p} GLOB 'Windows7*'`, "2020-01-14", "Windows 7"],
    [`${p} = 'Windows8'`, "2016-01-12", "Windows 8"],
    [`${p} GLOB 'WindowsCE*'`, "2013-10-08", "Windows CE"],
    [`${p} = 'Windows' AND ${v} GLOB 'NT4*'`, "2004-12-31", "Windows NT 4.0"],
    [`${p} GLOB 'WindowsXP*'`, "2014-04-08", "Windows XP"],
    [`${p} GLOB 'WindowsVista*'`, "2017-04-11", "Windows Vista"],
    [`${p} = 'Windows10' AND ${vv} IN ('1507','1511','1607','1703','1709','1803','1809','1903','1909','2004','20H2','21H1')`, "2023-06-13", "Windows 10 (pre-22H2)"],
    [`${p} = 'Windows10' AND ${vv} = '21H2'`, "2024-06-11", "Windows 10 21H2"],
    [`${p} = 'Windows10' AND ${vv} = '22H2'`, "2025-10-14", "Windows 10 22H2"],
    [`${p} = 'Windows11' AND ${vv} = '21H2'`, "2024-10-08", "Windows 11 21H2"],
    [`${p} GLOB 'WindowsServer2003*'`, "2015-07-14", "Windows Server 2003"],
    [`${p} = 'WindowsServer2008'`, "2020-01-14", "Windows Server 2008"],
    [`${p} GLOB 'WindowsServer2008R2*'`, "2020-01-14", "Windows Server 2008 R2"],
    [`${p} = 'WindowsServer2012'`, "2023-10-10", "Windows Server 2012"],
    [`${p} GLOB 'WindowsServer2012R2*'`, "2023-10-10", "Windows Server 2012 R2"],
    [`${p} GLOB 'WindowsServer2016*'`, "2027-01-12", "Windows Server 2016"],
    [`${p} GLOB 'WindowsServer2019*'`, "2029-01-09", "Windows Server 2019"],
    [`${p} GLOB 'WindowsServer2022*'`, "2031-10-14", "Windows Server 2022"],
    [`${p} GLOB 'macOS*' AND (${v} GLOB '10.[6789]*' OR ${v} GLOB '10.1[012]*')`, "2020-11-12", "macOS (pre-Catalina)"],
    [`${p} GLOB 'macOS*' AND ${v} GLOB '10.15*'`, "2022-09-12", "macOS Catalina"],
    [`${p} GLOB 'macOS*' AND ${v} GLOB '11.*'`, "2023-09-26", "macOS Big Sur"],
    [`${p} GLOB 'macOS*' AND ${v} GLOB '12.*'`, "2024-09-16", "macOS Monterey"],
    [`${p} GLOB 'macOS*' AND ${v} GLOB '13.*'`, "2025-09-15", "macOS Ventura"],
    [`${p} GLOB 'macOS*' AND ${v} GLOB '14.*'`, "2026-09-15", "macOS Sonoma"],
  ];
  return {
    date: `CASE ${e.map(([w, d]) => `WHEN ${w} THEN '${d}'`).join(" ")} END`,
    label: `CASE ${e.map(([w, , l]) => `WHEN ${w} THEN '${l}'`).join(" ")} END`,
  };
};
// Active devices on a past-EOS OS: columns MachineId, DeviceName, OsPlatform, OsVersion, RbacGroupName, LastSeen, OsLabel, EosDate.
const EOS_OS_DEVICES = (() => {
  const c = eosCase("m.OsPlatform", "m.OsVersion");
  return `(SELECT * FROM (SELECT m.MachineId, COALESCE(m.ComputerDnsName, m.MachineId) AS DeviceName, m.OsPlatform, m.OsVersion, m.RbacGroupName,
    m.LastSeen, ${c.label} AS OsLabel, ${c.date} AS EosDate FROM ${ACTIVE_MACHINES}) WHERE EosDate IS NOT NULL AND EosDate < date('now'))`;
})();

// Custom (dropdown) variable for detail dashboards, default All.
const choiceVar = (name, label, values, def = "All") => ({
  name, label, type: "custom", query: values.join(","), current: { text: def, value: def },
  options: values.map((v) => ({ text: v, value: v, selected: v === def })), hide: 0, multi: false, includeAll: false
});

module.exports = { CL, ACTIVE, TVM, EXPL, sevRank, ACTIVE_MACHINES, eosCase, EOS_OS_DEVICES, choiceVar };
