// Mirrors /coach/recommendations (Coach/Recommendations.razor): Defender for Cloud security recommendations.
// App logic: latest sync batch only (SecurityAssessments already holds only the latest batch), Status = 'Unhealthy',
// one row per assessment x resource, KPIs = row counts per severity, top-10 categories, ordered by DisplayName.
// Coach additions: per-recommendation remediation list, what changed since the previous snapshot, trend, drill-down.
const CL = `\${client:sqlstring}`;
const SEL = `(\${severity:sqlstring} = 'All' OR Severity = \${severity:sqlstring})
  AND (\${category:sqlstring} = 'All' OR Category = \${category:sqlstring})
  AND (\${assessment:sqlstring} = 'All' OR AssessmentId = \${assessment:sqlstring})`;
const OPEN = `FROM SecurityAssessments WHERE ClientName = ${CL} AND Status = 'Unhealthy' AND ${SEL}`;
const HIST = `HistUnhealthyAssessments WHERE ClientName = ${CL} AND ${SEL}`;
const SEV_ORDER = `CASE Severity WHEN 'High' THEN 3 WHEN 'Medium' THEN 2 WHEN 'Low' THEN 1 ELSE 0 END`;
const pick = (name, label, values) => ({ name, label, type: "custom", query: values.join(","),
  options: values.map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: values[0], value: values[0] }, hide: 0 });
const box = (name, label) => ({ name, label, type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 });

module.exports = {
  route: "/coach/recommendations",
  title: "Recommendations",
  desc: "Defender for Cloud — Security Recommendations: open (unhealthy) assessments from the latest sync, what to fix first, and what changed since the previous snapshot.",
  note: "Filters: Severity, Category and Recommendation (AssessmentId) narrow every panel. Click any KPI, bar or recommendation to drill in; set them back to All to reset.",
  time: { from: "now-180d", to: "now" },
  vars: [pick("severity", "Severity", ["All", "High", "Medium", "Low"]), box("category", "Category"), box("assessment", "Recommendation (AssessmentId)")],
  panels: (L) => {
    const { C, SEV, dash } = L;
    const self = (extra) => dash("sg-coach-recommendations", { severity: "${severity}", category: "${category}", assessment: "${assessment}", ...extra });
    const sevStat = (sev) => L.stat(`${sev} Severity`, `SELECT COUNT(*) AS value ${OPEN} AND Severity = '${sev}'`,
      { w: 4, h: 4, color: SEV[sev], drill: self({ severity: sev }), drillTitle: `Show the ${sev.toLowerCase()} severity items`,
        desc: `Open ${sev.toLowerCase()} severity assessment results (one per affected resource), as counted by the app.` });
    return [
      L.row("Open recommendations"),
      sevStat("High"), sevStat("Medium"), sevStat("Low"),
      L.stat("Recommendations", `SELECT COUNT(DISTINCT AssessmentId) AS value ${OPEN}`,
        { w: 4, h: 4, color: C.blue, drill: self({}), drillTitle: "Show the remediation list",
          desc: "Distinct recommendations with at least one unhealthy resource." }),
      L.stat("Resources affected", `SELECT COUNT(DISTINCT ResourceId) AS value ${OPEN}`,
        { w: 4, h: 4, color: C.purple, drill: self({}), drillTitle: "Show the affected resources" }),
      L.stat("Net change since previous snapshot", `WITH d AS (SELECT DISTINCT Day FROM HistUnhealthyAssessments WHERE ClientName = ${CL} ORDER BY Day DESC LIMIT 2)
          SELECT CASE WHEN (SELECT COUNT(*) FROM d) < 2 THEN NULL ELSE
            (SELECT COALESCE(SUM(Resources), 0) FROM ${HIST} AND Day = (SELECT MAX(Day) FROM d))
          - (SELECT COALESCE(SUM(Resources), 0) FROM ${HIST} AND Day = (SELECT MIN(Day) FROM d)) END AS value`,
        { w: 4, h: 4, steps: [[null, C.green], [1, C.red]], noValue: "No previous snapshot",
          drill: dash("sg-changes", { since: "previous" }), drillTitle: "What changed across all tracked sets",
          desc: "Change in unhealthy resource results between the two most recent recorded days. Red = posture got worse. Details in 'What changed' below." }),

      L.row("Where the work is"),
      Object.assign(L.bar("Recommendations by Category (Top 10)", `SELECT Category, COUNT(*) AS Open ${OPEN} AND Category IS NOT NULL
          GROUP BY Category ORDER BY Open DESC LIMIT 10`,
        { w: 12, h: 9, horizontal: true, color: C.teal, legend: false,
          drill: self({ category: '${__data.fields["Category"]}' }), drillTitle: "Filter to this category" })),
      L.ts("Open recommendations over time", `SELECT CAST(strftime('%s', Day) AS INTEGER) AS time, NULLIF(SUM(CASE WHEN Severity = 'High' THEN Resources ELSE 0 END), 0) AS High,
            NULLIF(SUM(CASE WHEN Severity = 'Medium' THEN Resources ELSE 0 END), 0) AS Medium, NULLIF(SUM(CASE WHEN Severity = 'Low' THEN Resources ELSE 0 END), 0) AS Low
          FROM ${HIST} AND CAST(strftime('%s', Day) AS INTEGER) >= \${__from:date:seconds}
          GROUP BY Day ORDER BY Day`,
        { w: 12, h: 9, colors: { High: SEV.High, Medium: SEV.Medium, Low: SEV.Low },
          drill: dash("sg-changes", { since: "previous" }), drillTitle: "What changed",
          desc: "Unhealthy resource results per day by severity. Syncs before early Aug 2026 did not store the affected resource, so earlier days show as a gap, not zero." }),

      L.row("Remediation list — what to fix first"),
      L.table("Recommendations to remediate (worst first)", `WITH first AS (SELECT AssessmentId, MIN(Day) AS FirstDay FROM HistUnhealthyAssessments
            WHERE ClientName = ${CL} GROUP BY AssessmentId)
          SELECT a.AssessmentId, a.DisplayName AS Recommendation, a.Severity, a.Category,
            COUNT(DISTINCT a.ResourceId) AS Resources, COUNT(DISTINCT a.SubscriptionId) AS Subscriptions,
            CAST(julianday('now') - julianday(f.FirstDay) AS INTEGER) AS "Days open (tracked)"
          FROM (SELECT * ${OPEN}) a LEFT JOIN first f ON f.AssessmentId = a.AssessmentId
          GROUP BY a.AssessmentId, a.DisplayName, a.Severity, a.Category
          ORDER BY CASE a.Severity WHEN 'High' THEN 3 WHEN 'Medium' THEN 2 WHEN 'Low' THEN 1 ELSE 0 END DESC, Resources DESC, Recommendation`,
        { w: 24, h: 11, noValue: "No assessment data available. Run a sync from the Overview page.",
          cols: { AssessmentId: { hidden: true }, Severity: { width: 90, badge: SEV }, Category: { width: 150 }, Resources: { width: 100 },
            Subscriptions: { width: 120 }, "Days open (tracked)": { width: 170, steps: [[null, C.green], [30, C.amber], [90, C.red]] },
            Recommendation: { link: self({ assessment: '${__data.fields["AssessmentId"]}' }), linkTitle: "Show affected resources and history" } } }),
      L.table("Selected recommendation — description", `SELECT DisplayName AS Recommendation, Description ${OPEN}
          AND \${assessment:sqlstring} <> 'All' GROUP BY DisplayName LIMIT 1`,
        { w: 24, h: 5, wrap: true, cellHeight: "lg", noValue: "Click a recommendation above to see its description, affected resources and history.",
          cols: { Recommendation: { width: 320 } } }),

      L.row("What changed since the previous snapshot"),
      L.table("New / resolved / changed recommendations", `WITH d AS (SELECT DISTINCT Day FROM HistUnhealthyAssessments WHERE ClientName = ${CL} ORDER BY Day DESC LIMIT 2),
          cur AS (SELECT * FROM ${HIST} AND Day = (SELECT MAX(Day) FROM d)),
          prev AS (SELECT * FROM ${HIST} AND Day = (SELECT MIN(Day) FROM d) AND (SELECT COUNT(*) FROM d) = 2)
        SELECT 'New' AS Change, c.AssessmentId, c.DisplayName AS Recommendation, c.Severity, c.Category, 0 AS "Before", c.Resources AS "Now"
          FROM cur c WHERE EXISTS (SELECT 1 FROM prev) AND c.AssessmentId NOT IN (SELECT AssessmentId FROM prev)
        UNION ALL SELECT 'Resolved', p.AssessmentId, p.DisplayName, p.Severity, p.Category, p.Resources, 0
          FROM prev p WHERE p.AssessmentId NOT IN (SELECT AssessmentId FROM cur)
        UNION ALL SELECT CASE WHEN c.Resources > p.Resources THEN 'Worse' ELSE 'Better' END, c.AssessmentId, c.DisplayName, c.Severity, c.Category, p.Resources, c.Resources
          FROM cur c JOIN prev p ON p.AssessmentId = c.AssessmentId WHERE c.Resources <> p.Resources
        ORDER BY 1, 4`,
        { w: 24, h: 9, noValue: "No changes between the two most recent snapshots",
          cols: { AssessmentId: { hidden: true }, Change: { width: 90, badge: { New: C.red, Worse: C.orange, Better: C.teal, Resolved: C.green } },
            Severity: { width: 90, badge: SEV }, Before: { width: 80 }, Now: { width: 80 },
            Recommendation: { link: self({ assessment: '${__data.fields["AssessmentId"]}' }), linkTitle: "Show affected resources and history" } } }),

      L.row("All open recommendations (one row per affected resource)"),
      L.table("All Open Recommendations", `SELECT DisplayName AS Recommendation, Category, Severity, Status,
          REPLACE(ResourceId, RTRIM(ResourceId, REPLACE(ResourceId, '/', '')), '') AS Resource, SubscriptionId AS Subscription, ResourceId AS "Resource ID", AssessmentId
          ${OPEN} ORDER BY DisplayName, ${SEV_ORDER} DESC LIMIT 5000`,
        { w: 24, h: 14, noValue: "No assessment data available. Run a sync from the Overview page.",
          cols: { AssessmentId: { hidden: true }, Severity: { width: 90, badge: SEV }, Status: { width: 100 }, Category: { width: 140 }, Resource: { width: 220 },
            Recommendation: { link: self({ assessment: '${__data.fields["AssessmentId"]}' }), linkTitle: "Filter to this recommendation" } } }),
    ];
  }
};
