// /vuln/recommendation/{RecommendationId} (Vuln/RecommendationDetail.razor) - canonical TVM recommendation drill target:
// uid sg-vuln-recommendation, variable recommendation = RecommendationId (All = every recommendation).
const { CL, ACTIVE } = require("./_vuln.js");
const { tvm } = require("../../scope.js");

const ALLREC = `'\${recommendation}' IN ('All', '')`;
const R = `Recommendations r WHERE r.ClientName = ${CL} AND (${ALLREC} OR r.RecommendationId = '\${recommendation}')`;

module.exports = {
  route: "/vuln/recommendation/{RecommendationId}",
  uid: "sg-vuln-recommendation",
  title: "Recommendation Detail",
  desc: "One Defender security recommendation (variable `recommendation` = RecommendationId): exposure, status, details, the TVM rows referencing it and related remediation tasks.",
  note: "related CVEs and tasks follow the app (TvmExports.RecommendationReference; tasks matched on product name)",
  vars: [{ name: "recommendation", label: "Recommendation ID", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C, SEV } = L;
    const cveLink = L.dash("sg-vuln-cve-explorer", { cve: "${__value.raw}", severity: "All", exploitable: "All" });
    const devLink = L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]}' });
    const self = L.dash("sg-vuln-recommendation", { recommendation: "${recommendation:percentencode}" });
    const recLink = L.dash("sg-vuln-recommendation", { recommendation: '${__data.fields["Recommendation ID"]:percentencode}' });
    return [
      L.row("Recommendation"),
      L.stat("Exposed Devices", `SELECT SUM(COALESCE(r.ExposedMachinesCount, 0)) AS value FROM ${R}`,
        { w: 6, color: C.orange, desc: "ExposedMachinesCount reported by Defender (sum when recommendation = All).",
          drill: L.dash("sg-vuln-recommendations"), drillTitle: "All recommendations by exposed devices" }),
      L.stat("Severity", `SELECT CASE WHEN ${ALLREC} THEN NULL ELSE COALESCE(MAX(r.SeverityScore), '—') END AS value FROM ${R}`,
        { w: 6, color: C.blue, colorMode: "value", fields: "/.*/", noValue: "—", drill: self, desc: "SeverityScore (not populated by the current Defender export for these tenants)." }),
      L.stat("Status", `SELECT CASE WHEN ${ALLREC} THEN NULL ELSE MAX(r.Status) END AS value FROM ${R}`,
        { w: 6, colorMode: "value", fields: "/.*/", noValue: "—", drill: self,
          defaults: { mappings: [{ type: "value", options: { Active: { color: C.orange, index: 0 }, Exception: { color: C.green, index: 1 } } }] } }),
      L.stat("Public Exploit", `SELECT CASE WHEN ${ALLREC} THEN NULL WHEN MAX(r.PublicExploit) = 'True' THEN 'Yes' ELSE 'No' END AS value FROM ${R}`,
        { w: 6, colorMode: "value", fields: "/.*/", noValue: "—", drill: self,
          defaults: { mappings: [{ type: "value", options: { Yes: { color: C.red, index: 0 }, No: { color: C.green, index: 1 } } }] } }),
      L.table("Details", `
        SELECT r.RecommendationName AS Recommendation, r.RecommendationId AS "Recommendation ID", r.RecommendationCategory AS Category, r.SubCategory AS "Sub-Category",
          r.Vendor, r.ProductName AS Product, r.RemediationType AS "Remediation Type", r.ExposedMachinesCount AS "Exposed Devices", r.Status,
          COALESCE(r.ActiveAlert, '—') AS "Active Alert", CASE WHEN r.PublicExploit = 'True' THEN 'Yes' ELSE '' END AS "Public Exploit"
        FROM ${R} ORDER BY r.ExposedMachinesCount DESC LIMIT 500`,
        { w: 24, h: 7, noValue: "Recommendation Not Found",
          cols: { Recommendation: { width: 380, link: recLink, linkTitle: "Open recommendation" }, "Recommendation ID": { width: 220 },
            Status: { width: 90, badge: { Active: C.orange, Exception: C.green } }, "Public Exploit": { width: 110, color: { Yes: C.red } } } }),

      L.row("Related vulnerabilities and remediation tasks"),
      L.stat("Related CVEs", `SELECT COUNT(DISTINCT t.CveId) AS value FROM ${tvm}
          AND t.RecommendationReference = \${recommendation:sqlstring}`,
        { w: 6, color: C.red, noValue: "Pick a recommendation", drill: self, desc: "Distinct CVEs on TVM rows referencing this recommendation." }),
      L.stat("Related devices (active, selected group)", `SELECT COUNT(DISTINCT t.DeviceId) AS value FROM ${tvm}
          AND t.RecommendationReference = \${recommendation:sqlstring}`,
        { w: 6, color: C.orange, noValue: "Pick a recommendation", drill: self, desc: "Active devices in the selected group with a TVM row referencing this recommendation." }),
      L.table("Related CVEs (top 50 TVM rows by CVSS)", `
        SELECT t.CveId AS "CVE ID", t.VulnerabilitySeverityLevel AS Severity, t.CvssScore AS CVSS, t.DeviceName AS Device, t.DeviceId AS "Device ID",
          TRIM(COALESCE(t.SoftwareVendor, '') || ' ' || COALESCE(t.SoftwareName, '') || ' ' || COALESCE(t.SoftwareVersion, '')) AS Software
        FROM ${tvm} AND t.RecommendationReference = \${recommendation:sqlstring} ORDER BY t.CvssScore DESC LIMIT 50`,
        { w: 24, h: 10, noValue: "No TVM rows reference this recommendation (configuration recommendations have none) — pick a software recommendation",
          cols: { "CVE ID": { width: 160, link: cveLink, linkTitle: "Open CVE" }, Severity: { width: 100, badge: SEV }, CVSS: { width: 70, decimals: 1 },
            Device: { width: 220, link: devLink, linkTitle: "Open device" }, "Device ID": { hidden: true } } }),
      L.table("Related Remediation Tasks (top 20 by created)", `
        SELECT rt.Title, rt.Status, rt.Priority, rt.TargetDevices AS "Target Devices", rt.FixedDevices AS Fixed, substr(rt.DueOn, 1, 10) AS Due,
          json_array(rt.TaskId, rt.Id) AS "Task key"
        FROM RemediationTasks rt WHERE rt.ClientName = ${CL}
          AND rt.RelatedComponent IN (SELECT r.ProductName FROM ${R} AND NOT ${ALLREC} AND r.ProductName <> '')
           OR (rt.ClientName = ${CL} AND rt.RecommendedProgram IN (SELECT r.ProductName FROM ${R} AND NOT ${ALLREC} AND r.ProductName <> ''))
        ORDER BY rt.CreatedOn DESC LIMIT 20`,
        { w: 24, h: 7, noValue: "No recorded remediation tasks match this recommendation's product.",
          desc: "These are product-name matches, not necessarily explicit recommendation-to-task relationships.",
          cols: { Title: { link: L.dash("sg-vuln-remediation-tasks", { status: "All", category: "All", priority: "All",
            task: '${__data.fields["Task key"]:percentencode}' }), linkTitle: "Show this task and its exposed-device evidence" },
            "Task key": { hidden: true }, Status: { width: 110, badge: { Completed: C.green, Active: C.orange } },
            Priority: { width: 90, badge: { High: C.red, Medium: C.orange, Low: C.blue } } } }),
    ];
  }
};
