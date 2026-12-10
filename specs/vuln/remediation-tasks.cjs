// /vuln/remediation-tasks (Vuln/RemediationTasks.razor): Defender vulnerability-management remediation tasks.
const { CL, choiceVar } = require("./_vuln.js");

const T = `ClientName = ${CL} AND (\${task:sqlstring} = 'All' OR json_array(TaskId, Id) = \${task:sqlstring})`;
const F = `${T} AND (\${status:sqlstring} = 'All' OR Status = \${status:sqlstring} OR (\${status:sqlstring} = 'Overdue' AND Status = 'Active' AND DueOn IS NOT NULL AND DueOn < strftime('%Y-%m-%dT%H:%M:%S', 'now')))
  AND (\${category:sqlstring} = 'All' OR Category = \${category:sqlstring}) AND (\${priority:sqlstring} = 'All' OR Priority = \${priority:sqlstring})`;

module.exports = {
  route: "/vuln/remediation-tasks",
  title: "Remediation Tasks",
  desc: "Defender remediation tasks (requested fixes) with status, priority, target vs fixed devices and due dates; overdue = active and past due.",
  note: "Task selection identifies one snapshot record; exposed-device evidence depends on its recorded Task ID and a populated feed.",
  vars: [choiceVar("status", "Status", ["All", "Active", "Completed", "Overdue"]), choiceVar("category", "Category", ["All", "Software", "SecurityConfiguration"]),
    choiceVar("priority", "Priority", ["All", "High", "Medium", "Low"]),
    { name: "task", label: "Task record key", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const self = (s) => L.dash("sg-vuln-remediation-tasks", { status: s, category: "All", priority: "All", task: "${task:percentencode}" });
    const taskLink = L.dash("sg-vuln-remediation-tasks", { status: "All", category: "All", priority: "All",
      task: '${__data.fields["Task key"]:percentencode}' });
    const k = (title, cond, color, s) => L.stat(title, `SELECT COUNT(*) AS value FROM RemediationTasks WHERE ${T}${cond}`,
      { w: 6, color, drill: self(s), drillTitle: `List: ${title}` });
    return [
      L.row("Tasks"),
      k("Total Tasks", "", C.blue, "All"),
      k("Active", " AND Status = 'Active'", C.orange, "Active"),
      k("Completed", " AND Status = 'Completed'", C.green, "Completed"),
      L.stat("Overdue", `SELECT COUNT(*) AS value FROM RemediationTasks WHERE ${T} AND Status = 'Active' AND DueOn IS NOT NULL
          AND DueOn < strftime('%Y-%m-%dT%H:%M:%S', 'now')`,
        { w: 6, steps: [[null, C.green], [1, C.red]], drill: self("Overdue"), drillTitle: "List the overdue tasks" }),
      L.table("Tasks (newest first)", `
        SELECT Title, Status, Priority, Category, Type, TargetDevices AS "Target Devices", FixedDevices AS "Fixed Devices",
          100.0 * COALESCE(FixedDevices, 0) / NULLIF(TargetDevices, 0) AS "Fixed %", substr(CreatedOn, 1, 10) AS Created, substr(DueOn, 1, 10) AS Due,
          CASE WHEN Status = 'Active' AND DueOn < strftime('%Y-%m-%dT%H:%M:%S', 'now') THEN 'Overdue' ELSE '' END AS Overdue,
          RelatedComponent AS Component, RequesterEmail AS Requester, TaskId AS "Task ID", json_array(TaskId, Id) AS "Task key"
        FROM RemediationTasks WHERE ${F} ORDER BY CreatedOn DESC`,
        { w: 24, h: 14, noValue: "No remediation tasks match the selected client and filters; the feed may be empty.",
          desc: "Target and fixed device counts are provider-reported; linked exposed-device records may be incomplete or differ.",
          cols: { Title: { width: 340, link: taskLink, linkTitle: "Show this task and its exposed-device evidence" },
            Status: { width: 100, badge: { Active: C.orange, Completed: C.green } }, Priority: { width: 90, badge: { High: C.red, Medium: C.orange, Low: C.blue } },
            "Fixed %": { width: 120, gauge: [0, 100], decimals: 0 }, Overdue: { width: 90, badge: { Overdue: C.red } },
            "Task ID": { width: 180 }, "Task key": { hidden: true } } }),
      L.table("Exposed devices of the listed tasks (max 2,000)", `
        SELECT e.TaskTitle AS Task, e.DeviceName AS Device, e.DeviceId AS "Device ID", e.RemediationStatus AS "Remediation status", substr(e.StatusUpdateTime, 1, 10) AS Updated,
          e.OsPlatform AS OS, e.RbacGroupName AS "Device group"
        FROM RemediationTaskExposedDevices e WHERE e.ClientName = ${CL} AND e.TaskId IN (SELECT TaskId FROM RemediationTasks WHERE ${F}) ORDER BY e.TaskTitle, e.DeviceName LIMIT 2000`,
        { w: 24, h: 10, noValue: "No linked exposed-device records; a recorded Task ID and synced evidence are required.",
          desc: "Rows are joined by client and Task ID. An absent feed or missing Task ID does not prove that no devices are exposed.",
          cols: { Device: { width: 240, link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]:percentencode}' }), linkTitle: "Open device" }, "Device ID": { hidden: true } } }),
    ];
  }
};
