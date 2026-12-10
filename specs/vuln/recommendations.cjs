// /vuln/recommendations (Vuln/Recommendations.razor): Defender TVM security recommendations, remediation list.
const { CL, choiceVar } = require("./_vuln.js");

const F = `ClientName = ${CL} AND ('\${severity}' = 'All' OR SeverityScore = '\${severity}') AND ('\${category}' IN ('All', '') OR RecommendationCategory = '\${category}')`;

module.exports = {
  route: "/vuln/recommendations",
  title: "Security Recommendations",
  desc: "Defender for Endpoint security recommendations prioritized by exposed device count; click a recommendation for its detail (related CVEs, devices, tasks).",
  note: "SeverityScore is empty in the current Defender export for every client, so the severity filter / Critical / High KPIs are 0 (same as the app)",
  vars: [choiceVar("severity", "Severity", ["All", "Critical", "High", "Medium", "Low"]),
    { name: "category", label: "Category", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const self = (o) => L.dash("sg-vuln-recommendations", { severity: "${severity}", category: "${category}", ...o });
    return [
      L.row("Recommendations"),
      L.stat("Total Recommendations", `SELECT COUNT(*) AS value FROM Recommendations WHERE ${F}`,
        { w: 8, color: C.blue, drill: self({}), drillTitle: "List (table below)" }),
      L.stat("Critical", `SELECT COUNT(*) AS value FROM Recommendations WHERE ${F} AND SeverityScore = 'Critical'`,
        { w: 8, steps: [[null, C.green], [1, C.red]], drill: self({ severity: "Critical" }), drillTitle: "List the critical recommendations" }),
      L.stat("High", `SELECT COUNT(*) AS value FROM Recommendations WHERE ${F} AND SeverityScore = 'High'`,
        { w: 8, steps: [[null, C.green], [1, C.amber]], drill: self({ severity: "High" }), drillTitle: "List the high recommendations" }),
      L.bar("Recommendations by Category", `SELECT RecommendationCategory AS Category, COUNT(*) AS Recommendations FROM Recommendations
          WHERE ${F} AND RecommendationCategory IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`,
        { w: 24, h: 7, horizontal: true, color: C.blue, legend: false,
          drill: self({ category: '${__data.fields["Category"]:percentencode}' }), drillTitle: "Filter the list to this category" }),
      L.table("Recommendations (by exposed devices)", `
        SELECT RecommendationName AS Recommendation, RecommendationId AS "Recommendation ID", RecommendationCategory AS Category, SubCategory AS "Sub-Category",
          ExposedMachinesCount AS "Exposed Devices", SeverityScore AS Severity, RemediationType AS Remediation, Status,
          CASE WHEN PublicExploit = 'True' THEN '✔' ELSE '' END AS Exploit, Vendor, ProductName AS Product
        FROM Recommendations WHERE ${F} ORDER BY ExposedMachinesCount DESC`,
        { w: 24, h: 16, noValue: "No recommendations for this client",
          cols: { Recommendation: { width: 420, link: L.dash("sg-vuln-recommendation", { recommendation: '${__data.fields["Recommendation ID"]}' }), linkTitle: "Open recommendation" },
            "Recommendation ID": { hidden: true }, "Exposed Devices": { width: 130, steps: [[null, C.green], [1, C.amber], [25, C.orange], [100, C.red]] },
            Severity: { width: 90, badge: L.SEV }, Status: { width: 100, badge: { Active: C.orange, Exception: C.green } }, Exploit: { width: 70, color: { "✔": C.red } } } }),
    ];
  }
};
