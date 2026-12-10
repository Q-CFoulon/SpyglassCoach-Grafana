const S = require("../../scope.js");

const UID = "sg-reports-top-risks";
const CLASS = "${riskClass:sqlstring}";
const VALID_CVE = `t.CveId IS NOT NULL AND TRIM(t.CveId)<>'' AND LOWER(TRIM(t.CveId))<>'all'`;
const RISKS = `WITH risk AS (
  SELECT t.CveId,COUNT(DISTINCT t.DeviceId) AS Devices,MAX(t.CvssScore) AS CVSS,
    COALESCE(MAX(t.VulnerabilitySeverityLevel='Critical'),0) AS Critical,
    COALESCE(MAX(${S.exploit}),0) AS Exploitable,
    COALESCE(MAX(LOWER(t.SecurityUpdateAvailable)='true'),0) AS UpdateAvailable,
    MAX(t.SyncedAt) AS ObservedAt
  FROM ${S.tvm} AND t.CveId IS NOT NULL AND t.CveId<>'' GROUP BY t.CveId HAVING ${VALID_CVE})`;
const FILTER = `(${CLASS}='All' OR (${CLASS}='Critical' AND Critical=1)
  OR (${CLASS}='Exploitable' AND Exploitable=1) OR (${CLASS}='UpdateAvailable' AND UpdateAvailable=1))`;

module.exports = {
  route: "/reports/top-risks",
  uid: UID,
  title: "Top Risks and Actions",
  implementation: "analytical",
  sources: ["TvmExports", "Recommendations", "RemediationTasks"],
  desc: "Observed CVE exposure, explicitly referenced recommendations and recorded remediation tasks.",
  note: "Exposure uses active devices in the selected group. Tasks are client-wide; collection completeness and application parity are not established.",
  vars: [{
    name: "riskClass", label: "Observed CVE group", type: "custom",
    query: "All,Critical,Exploitable,UpdateAvailable",
    options: ["All", "Critical", "Exploitable", "UpdateAvailable"].map((value, i) =>
      ({ text: value, value, selected: i === 0 })),
    current: { text: "All", value: "All" }, hide: 0
  }],
  panels: L => {
    const self = riskClass => L.dash(UID, { riskClass });
    const count = predicate => `SELECT COUNT(*) AS value FROM (
      SELECT t.CveId FROM ${S.tvm} AND t.CveId IS NOT NULL AND t.CveId<>'' AND (${predicate})
      GROUP BY t.CveId HAVING ${VALID_CVE})`;
    const card = (title, predicate, riskClass, color) => L.stat(title, count(predicate), {
      w: 6, color, drill: self(riskClass), drillTitle: "Show the matching CVE evidence",
      desc: "Distinct keyed CVEs in the selected client and device group. Cards are client/group-wide and reset the CVE-group filter."
    });
    const cveLink = L.dash("sg-vuln-cve-explorer", { cve: "${__value.raw:percentencode}", severity: "All", exploitable: "All" });
    return [
      L.text("How to use this view", "CVE rows are ordered by observed exploitability, critical severity, affected devices and CVSS. This is a transparent triage order, not a financial risk score or prediction. An observed update may apply to only some records. Unknown exploit/update states are not treated as proof of safety. Empty collections do not establish that the tenant is safe.", { h: 4 }),
      L.row("Observed CVE priorities"),
      card("Observed keyed CVEs", "1=1", "All", L.C.blue),
      card("Critical CVEs", "t.VulnerabilitySeverityLevel='Critical'", "Critical", L.C.red),
      card("CVEs with observed exploits", S.exploit, "Exploitable", L.C.orange),
      card("CVEs with an observed update", "LOWER(t.SecurityUpdateAvailable)='true'", "UpdateAvailable", L.C.cyan),
      L.table("Prioritized CVEs (all matching records)", `${RISKS}
        SELECT CveId AS CVE,CASE Critical WHEN 1 THEN 'Observed' ELSE 'Not observed' END AS "Critical",
          CASE Exploitable WHEN 1 THEN 'Observed' ELSE 'Not confirmed' END AS "Exploit",
          Devices AS "Affected devices",CVSS,
          CASE UpdateAvailable WHEN 1 THEN 'Observed available' ELSE 'Not confirmed' END AS "Security update",
          ObservedAt AS "Latest recorded sync",CveId AS "What if"
        FROM risk WHERE ${FILTER}
        ORDER BY Exploitable DESC,Critical DESC,Devices DESC,CVSS DESC,CveId`,
        { h: 13, noValue: "No matching keyed CVEs. Check collection status and the selected filters.",
          desc: "Uncapped distinct CVEs on active devices. Blank and reserved CVE identifiers cannot safely link to a CVE detail.",
          cols: { CVE: { link: cveLink, linkTitle: "Current CVE and affected-device evidence" },
            "What if": { link: L.dash("sg-reports-what-if", { scenarioCve: "${__value.raw:percentencode}", scenarioCve2: "All" }),
              linkTitle: "Model removal of this CVE" } } }),
      L.row("Recorded actions (all CVE groups)"),
      L.table("Recommendations explicitly referenced by scoped CVE records", `WITH exposed AS (
          SELECT t.RecommendationReference AS RecommendationId,COUNT(DISTINCT t.CveId) AS CVEs,
            COUNT(DISTINCT t.DeviceId) AS Devices
          FROM ${S.tvm} AND ${VALID_CVE} AND t.RecommendationReference IS NOT NULL
            AND TRIM(t.RecommendationReference)<>'' AND LOWER(TRIM(t.RecommendationReference))<>'all'
          GROUP BY t.RecommendationReference),
        known AS (SELECT RecommendationId,MAX(RecommendationName) AS Name,MAX(Status) AS Status,
            MAX(RemediationType) AS RemediationType FROM Recommendations
          WHERE ClientName=${S.CL} AND RecommendationId IS NOT NULL GROUP BY RecommendationId HAVING COUNT(*)=1)
        SELECT k.RecommendationId AS "Recommendation ID",k.Name AS Recommendation,k.Status,
          k.RemediationType AS "Recorded action",e.CVEs AS "Referenced CVEs",e.Devices AS "Affected devices"
        FROM exposed e JOIN known k ON k.RecommendationId=e.RecommendationId
        ORDER BY e.Devices DESC,e.CVEs DESC,k.RecommendationId`,
        { h: 9, noValue: "No uniquely matched recorded recommendations for the scoped CVE evidence.",
          desc: "Includes all CVE groups in the selected device group, regardless of the observed CVE group filter. The stored reference must exactly match one same-client recommendation; duplicate or missing matches are not inferred.",
          cols: { "Recommendation ID": { link: L.dash("sg-vuln-recommendation", { recommendation: "${__value.raw:percentencode}" }),
            linkTitle: "Recorded recommendation and related evidence" } } }),
      L.table("Active remediation tasks (client-wide, top 100)", `SELECT Title,Priority,Status,
          substr(DueOn,1,10) AS Due,TargetDevices AS "Provider target devices",FixedDevices AS "Provider fixed devices",
          json_array(TaskId,Id) AS "Task key"
        FROM RemediationTasks WHERE ClientName=${S.CL} AND Status='Active'
        ORDER BY CASE Priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 WHEN 'Low' THEN 2 ELSE 3 END,DueOn,Id LIMIT 100`,
        { h: 8, noValue: "No active tasks observed; the task feed may be empty.",
          desc: "Client-wide provider tasks are not automatically related to the scoped CVEs. Provider target/fixed counts may differ from linked device evidence.",
          cols: { Title: { link: L.dash("sg-vuln-remediation-tasks", { status: "All", category: "All", priority: "All",
            task: '${__data.fields["Task key"]:percentencode}' }), linkTitle: "Open this recorded task" },
            "Task key": { hidden: true } } })
    ];
  }
};
