// Mirrors /tactical/directory-audits (Tactical/DirectoryAudits.razor): Entra ID directory audit events (DirectoryAudits), KPIs and the change timeline.
const UID = "sg-tactical-directory-audits";

module.exports = {
  route: "/tactical/directory-audits",
  uid: UID,
  title: "Directory Audits",
  desc: "Entra ID directory audit timeline: who changed what in the directory (the sync keeps the last 30 days).",
  note: "time picker = audit window (default 30 days, the app's sync window); click a KPI, category or initiator to filter the change list (variables Result / Category / Initiated by)",
  time: { from: "now-30d", to: "now" },
  vars: [
    { name: "result", label: "Result", type: "custom", query: "All,success,failure,timeout",
      options: ["All", "success", "failure", "timeout"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 },
    { name: "category", label: "Category", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "initiator", label: "Initiated by", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }
  ],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const A = `DirectoryAudits WHERE ${X.CL} AND ${X.inRange("ActivityDateTime")}`;
    const go = (v) => X.go(UID, { result: "All", category: "All", initiator: "All", ...v });
    const INIT = "COALESCE(NULLIF(InitiatedByUpn, ''), NULLIF(InitiatedByDisplayName, ''), '(unknown)')";
    const resultColors = { success: C.green, failure: C.red, timeout: C.orange };
    return [
      L.row("Audit events"),
      L.stat("Audit Events (30d)", `SELECT COUNT(*) AS value FROM ${A}`, { w: 6, color: C.blue, drill: go({}) }),
      L.stat("Success", `SELECT COUNT(*) AS value FROM ${A} AND lower(Result) = 'success'`, { w: 6, color: C.green, drill: go({ result: "success" }) }),
      L.stat("Failure", `SELECT COUNT(*) AS value FROM ${A} AND lower(Result) = 'failure'`, { w: 6, steps: [[null, C.green], [1, C.red]], drill: go({ result: "failure" }) }),
      L.stat("Categories", `SELECT COUNT(DISTINCT Category) AS value FROM ${A} AND Category IS NOT NULL`, { w: 6, color: C.cyan, drill: go({}), drillTitle: "See 'Events by category'" }),
      L.ts("Audit events per day", `SELECT (CAST(strftime('%s', ActivityDateTime) AS INTEGER) / 86400) * 86400 AS time,
          SUM(lower(Result) = 'success') AS "Success", SUM(lower(COALESCE(Result, '')) <> 'success') AS "Not success"
        FROM ${A} GROUP BY 1 ORDER BY 1`,
        { w: 12, h: 9, bars: true, stacked: true, colors: { Success: C.green, "Not success": C.red }, drill: [{ title: "Failed directory changes", url: go({ result: "failure" }) }] }),
      L.bar("Events by category", `SELECT COALESCE(Category, '(none)') AS "Category", SUM(lower(Result) = 'success') AS "Success", SUM(lower(COALESCE(Result, '')) <> 'success') AS "Not success"
        FROM ${A} GROUP BY 1 ORDER BY COUNT(*) DESC`,
        { w: 12, h: 9, horizontal: true, stacked: true, colors: { Success: C.green, "Not success": C.red },
          drill: [{ title: "Filter the change list to this category", url: go({ category: "${__data.fields.Category:percentencode}" }) }] }),
      L.row("Who changed what"),
      L.table("Top initiators", `SELECT ${INIT} AS "Initiated By", InitiatedByType AS "Type", COUNT(*) AS "Events", SUM(lower(COALESCE(Result, '')) <> 'success') AS "Not success",
          COUNT(DISTINCT ActivityDisplayName) AS "Distinct activities", ${X.dt("MAX(ActivityDateTime)")} AS "Last activity"
        FROM ${A} GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 50`,
        { w: 12, h: 10, cols: { "Initiated By": { width: 260, link: go({ initiator: "${__value.raw:percentencode}" }), linkTitle: "Filter the change list to this initiator" },
          "Not success": { steps: [[null, C.grey], [1, C.red]] } } }),
      L.table("Top activities", `SELECT ActivityDisplayName AS "Activity", Category, COUNT(*) AS "Events", SUM(lower(COALESCE(Result, '')) <> 'success') AS "Not success"
        FROM ${A} GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 50`,
        { w: 12, h: 10, cols: { Activity: { width: 300 }, Category: { link: go({ category: "${__value.raw:percentencode}" }), linkTitle: "Filter by category" },
          "Not success": { steps: [[null, C.grey], [1, C.red]] } } }),
      L.row("Directory changes (Result = $result, Category = $category, Initiated by = $initiator)"),
      L.table("Directory Changes (newest 1,000)", `SELECT ${X.dt("ActivityDateTime")} AS "When", ActivityDisplayName AS "Activity", Category, COALESCE(Result, '—') AS "Result",
          ResultReason AS "Reason", InitiatedByDisplayName AS "Initiated By", InitiatedByUpn AS "Initiator UPN", InitiatedByType AS "Type", TargetResources AS "Targets", LoggedByService AS "Service"
        FROM ${A} AND (\${result:sqlstring} = 'All' OR lower(Result) = lower(\${result:sqlstring}))
          AND (\${category:sqlstring} = 'All' OR COALESCE(Category, '(none)') = \${category:sqlstring})
          AND (\${initiator:sqlstring} = 'All' OR ${INIT} = \${initiator:sqlstring})
        ORDER BY ActivityDateTime DESC LIMIT 1000`,
        { w: 24, h: 18, noValue: "No audit data yet — run a Full Sync (or the Directory Audits target). Requires AuditLog.Read.All.",
          cols: { When: { width: 140 }, Activity: { width: 240 }, Result: { width: 90, badge: resultColors }, "Initiator UPN": { width: 240, ...X.userLink() },
            Targets: { width: 320 }, Reason: { width: 160 } } })
    ];
  }
};
