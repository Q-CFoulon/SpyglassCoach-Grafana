const CL = "${client:sqlstring}";
const group = (column = "MachineGroups") =>
  `(\${machinegroup:sqlstring} = 'All' OR ${column} = \${machinegroup:sqlstring})`;
const active = `(SELECT MachineId FROM ActiveMachines WHERE ClientName = ${CL})`;
// Keep groups first so All can seek (client, group, device) instead of scanning every client row.
const tvm = `(SELECT DISTINCT MachineGroups AS scopedMachineGroup FROM TvmExports
  WHERE ClientName = ${CL} AND ${group()}) tvm_groups CROSS JOIN TvmExports t
  WHERE t.ClientName = ${CL} AND t.MachineGroups IS tvm_groups.scopedMachineGroup AND t.DeviceId IN ${active}`;
const exploit = `t.ExploitabilityLevel IN ('ExploitIsPublic','ExploitIsVerified','ExploitIsInKit')`;
// For All, stop at each active device's first matching row; selective groups retain the group-first plan.
const tvmDeviceCount = (predicate = "1=1") => `SELECT CASE WHEN \${machinegroup:sqlstring} = 'All' THEN (
  SELECT COUNT(*) FROM (SELECT DISTINCT MachineId FROM ActiveMachines WHERE ClientName = ${CL}) a
  WHERE EXISTS (SELECT 1 FROM TvmExports t WHERE t.ClientName = ${CL} AND t.DeviceId = a.MachineId
    AND ${group("t.MachineGroups")} AND (${predicate}))
) ELSE (SELECT COUNT(DISTINCT t.DeviceId) FROM ${tvm} AND (${predicate})) END AS value`;
const groupVar = {
  name: "machinegroup", label: "CVE device group", type: "query",
  datasource: { type: "frser-sqlite-datasource", uid: "spyglass-sqlite" },
  query: `SELECT 'All' AS value UNION SELECT DISTINCT MachineGroups FROM TvmExports WHERE ClientName = ${CL} AND MachineGroups IS NOT NULL ORDER BY 1`,
  refresh: 1, current: { text: "All", value: "All" }, options: [], multi: false, includeAll: false
};
module.exports = { CL, group, active, tvm, exploit, tvmDeviceCount, groupVar };
