// Mirrors /coach/security-scores (Coach/SecurityScores.razor): "Security Scores by Subscription".
// Coach additions: subscription/control filters (drill targets from Coach Overview), score trend and
// "which controls moved since the baseline" so a coach can explain every change in the secure score.
const CL = `\${client:sqlstring}`;
const SUB = `(\${subscription:sqlstring} = 'All' OR SubscriptionId = \${subscription:sqlstring})`;
const CTRL = `(\${control:sqlstring} = 'All' OR ControlName = \${control:sqlstring})`;
const SINCE = `\${since:sqlstring}`;
const SCORES = `(SELECT * FROM SecurityScores s WHERE s.ClientName = ${CL} AND ${SUB}
  AND s.SyncedAt = (SELECT MAX(x.SyncedAt) FROM SecurityScores x WHERE x.ClientName = s.ClientName AND x.SubscriptionId = s.SubscriptionId))`;
// The app keeps the newest row per (ControlName, SubscriptionId) / (PolicyAssignmentId, SubscriptionId) across all sync history.
const CONTROLS = `(SELECT * FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY ControlName, SubscriptionId ORDER BY SyncedAt DESC) AS rn
  FROM ControlProfiles_History WHERE ClientName = ${CL} AND ${SUB} AND ${CTRL}) WHERE rn = 1)`;
const POLICIES = `(SELECT * FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY PolicyAssignmentId, SubscriptionId ORDER BY SyncedAt DESC) AS rn
  FROM PolicyCompliance_History WHERE ClientName = ${CL} AND ${SUB}) WHERE rn = 1)`;
// Baseline day: the previous recorded day (since = previous) or the last recorded day on/before the given date.
const CONTROL_CHANGES = `WITH days AS (SELECT DISTINCT substr(SyncedAt, 1, 10) AS Day FROM ControlProfiles_History WHERE ClientName = ${CL}),
    latest AS (SELECT MAX(Day) AS d FROM days),
    base AS (SELECT CASE WHEN ${SINCE} = 'previous' THEN (SELECT MAX(Day) FROM days WHERE Day < (SELECT d FROM latest))
                         ELSE (SELECT MAX(Day) FROM days WHERE Day <= ${SINCE}) END AS d),
    h AS (SELECT ControlName, SubscriptionId, CurrentScore, MaxScore, substr(SyncedAt, 1, 10) AS Day,
            ROW_NUMBER() OVER (PARTITION BY ControlName, SubscriptionId, substr(SyncedAt, 1, 10) ORDER BY SyncedAt DESC) AS rn
          FROM ControlProfiles_History WHERE ClientName = ${CL} AND ${SUB} AND ${CTRL}
            AND substr(SyncedAt, 1, 10) IN ((SELECT d FROM latest), (SELECT d FROM base))),
    cur AS (SELECT * FROM h WHERE rn = 1 AND Day = (SELECT d FROM latest)),
    prev AS (SELECT * FROM h WHERE rn = 1 AND Day = (SELECT d FROM base) AND (SELECT d FROM base) < (SELECT d FROM latest))
  SELECT x.Change, x.Control, COALESCE((SELECT MAX(SubscriptionName) FROM SecurityScores n WHERE n.ClientName = ${CL} AND n.SubscriptionId = x.Subscription), x.Subscription) AS Subscription,
    x.Before, x.Now, x.Points, x.Max, x.Subscription AS SubscriptionId FROM (SELECT CASE WHEN c.CurrentScore > p.CurrentScore THEN 'Improved' ELSE 'Declined' END AS Change, c.ControlName AS Control, c.SubscriptionId AS Subscription,
    ROUND(p.CurrentScore, 2) AS Before, ROUND(c.CurrentScore, 2) AS Now, ROUND(c.CurrentScore - p.CurrentScore, 2) AS Points, ROUND(c.MaxScore, 2) AS Max
    FROM cur c JOIN prev p ON p.ControlName = c.ControlName AND p.SubscriptionId = c.SubscriptionId WHERE ABS(c.CurrentScore - p.CurrentScore) > 0.001
  UNION ALL SELECT 'New control', c.ControlName, c.SubscriptionId, NULL, ROUND(c.CurrentScore, 2), NULL, ROUND(c.MaxScore, 2)
    FROM cur c WHERE EXISTS (SELECT 1 FROM prev) AND NOT EXISTS (SELECT 1 FROM prev p WHERE p.ControlName = c.ControlName AND p.SubscriptionId = c.SubscriptionId)
  UNION ALL SELECT 'Removed control', p.ControlName, p.SubscriptionId, ROUND(p.CurrentScore, 2), NULL, NULL, ROUND(p.MaxScore, 2)
    FROM prev p WHERE NOT EXISTS (SELECT 1 FROM cur c WHERE c.ControlName = p.ControlName AND c.SubscriptionId = p.SubscriptionId)
  ) x ORDER BY ABS(COALESCE(Points, 0)) DESC, Control`;

const box = (name, label, def = "All") => ({ name, label, type: "textbox", query: def, current: { text: def, value: def }, hide: 0 });

module.exports = {
  route: "/coach/security-scores",
  title: "Security Scores",
  desc: "Defender for Cloud secure score per subscription, every control profile ranked by score gap, what moved since the baseline, and the Azure Policy compliance summary.",
  note: "Click a subscription or control to filter; set Since to a date (e.g. the last coaching session) to explain the change since then.",
  time: { from: "now-180d", to: "now" },
  vars: [box("subscription", "Subscription (id)"), box("control", "Control"), box("since", "Since (yyyy-mm-dd or previous)", "previous")],
  panels: (L) => {
    const { C, dash } = L;
    const scoreSteps = [[null, C.red], [50, C.amber], [80, C.green]];
    const self = (extra) => dash("sg-coach-security-scores", { subscription: "${subscription}", control: "${control}", since: "${since}", ...extra });
    return [
      L.row("Secure Score by Subscription"),
      L.bargauge("Secure score by subscription", `SELECT COALESCE(SubscriptionName, SubscriptionId) || '  (' || printf('%.1f', CurrentScore) || ' / ' || printf('%.1f', MaxScore) || ')' AS Subscription,
          Percentage AS "Secure score" FROM ${SCORES} ORDER BY Subscription`,
        { w: 16, h: 7, max: 100, unit: "percent", steps: scoreSteps, mode: "lcd",
          drill: self({ control: "All" }), drillTitle: "Controls for these subscriptions",
          desc: "Latest secure score per subscription (current / max points). Green >= 80%, amber >= 50%, red below." }),
      L.stat("Subscriptions", `SELECT COUNT(*) AS value FROM ${SCORES}`, { w: 4, h: 7, color: C.blue, noValue: "0",
        drill: self({}), drillTitle: "Subscription detail below" }),
      L.stat("Average secure score", `SELECT AVG(Percentage) AS value FROM ${SCORES}`,
        { w: 4, h: 7, unit: "percent", decimals: 0, steps: scoreSteps, noValue: "No security score data available. Run a Coach sync from the Overview page.",
          drill: dash("sg-changes", { since: "${since}" }), drillTitle: "What changed across all tracked sets" }),

      L.row("Why did the score change?"),
      L.ts("Secure score over time", `WITH days AS (SELECT DISTINCT substr(SyncedAt, 1, 10) AS d FROM SecurityScores WHERE ClientName = ${CL}
            AND CAST(strftime('%s', SyncedAt) AS INTEGER) >= \${__from:date:seconds}),
          subs AS (SELECT DISTINCT SubscriptionId FROM SecurityScores WHERE ClientName = ${CL} AND ${SUB})
          SELECT CAST(strftime('%s', days.d) AS INTEGER) AS time, ROUND(AVG((SELECT s.Percentage FROM SecurityScores s
              WHERE s.ClientName = ${CL} AND s.SubscriptionId = subs.SubscriptionId AND s.MaxScore > 0 AND substr(s.SyncedAt, 1, 10) <= days.d
              ORDER BY s.SyncedAt DESC LIMIT 1)), 1) AS "Average secure score %"
          FROM days, subs GROUP BY days.d ORDER BY time`,
        { w: 9, h: 10, min: 0, max: 100, unit: "percent", color: C.cyan,
          drill: dash("sg-changes", { since: "${since}" }), drillTitle: "What changed",
          desc: "Daily secure score (last sync of each day, averaged across the selected subscriptions). Each subscription carries its last valid score forward; failed syncs that recorded 0 / 0 points are ignored." }),
      L.table("Control score changes since the baseline", CONTROL_CHANGES,
        { w: 15, h: 10, noValue: "No control score changes since the baseline (or no earlier sync to compare with)",
          cols: { Change: { width: 130, badge: { Improved: C.green, Declined: C.red, "New control": C.blue, "Removed control": C.grey } },
            Points: { width: 80, decimals: 2, steps: [[null, C.red], [0, C.green]] }, Before: { width: 75, decimals: 2 }, Now: { width: 75, decimals: 2 }, Max: { width: 70, decimals: 1 },
            Subscription: { width: 210, link: self({ subscription: '${__data.fields["SubscriptionId"]}' }), linkTitle: "Filter to this subscription" }, SubscriptionId: { hidden: true },
            Control: { link: self({ control: "${__value.raw}" }), linkTitle: "Filter to this control" } } }),

      L.row("Control Profiles"),
      L.table("Control Profiles — All Subscriptions", `SELECT ControlName AS Control, ROUND(CurrentScore, 1) AS Current, ROUND(MaxScore, 1) AS Max,
          CASE WHEN MaxScore > 0 THEN COALESCE(CurrentScore, 0) / MaxScore * 100 ELSE 0 END AS "Fill %",
          COALESCE((SELECT MAX(SubscriptionName) FROM SecurityScores n WHERE n.ClientName = ${CL} AND n.SubscriptionId = c.SubscriptionId), c.SubscriptionId) AS Subscription, c.SubscriptionId
        FROM ${CONTROLS} c ORDER BY COALESCE(MaxScore, 0) - COALESCE(CurrentScore, 0) DESC`,
        { w: 24, h: 14, noValue: "No security score data available. Run a Coach sync from the Overview page.",
          cols: { Control: { width: 460, link: self({ control: "${__value.raw}" }), linkTitle: "Filter to this control and show its changes" },
            Subscription: { link: self({ subscription: '${__data.fields["SubscriptionId"]}' }), linkTitle: "Filter to this subscription" }, SubscriptionId: { hidden: true },
            "Fill %": { gauge: [0, 100], gaugeSteps: scoreSteps, unit: "percent", decimals: 0, width: 220 } } }),
      L.row("Policy Compliance Summary"),
      L.gauge("Policy compliance", `SELECT CASE WHEN COUNT(*) > 0 THEN SUM(ComplianceState = 'Compliant') * 100.0 / COUNT(*) END AS value FROM ${POLICIES}`,
        { w: 6, h: 8, decimals: 0, steps: scoreSteps, drill: self({}), drillTitle: "Policy assignments listed alongside",
          desc: "Share of policy assignments (latest state per assignment and subscription) that are Compliant." }),
      L.table("Policy Compliance Summary", `SELECT PolicyAssignmentId AS "Policy Assignment", ComplianceState AS State, SubscriptionId AS Subscription,
          substr(EvaluationDate, 1, 10) AS Evaluated FROM ${POLICIES} ORDER BY State DESC, "Policy Assignment"`,
        { w: 18, h: 8, noValue: "No policy compliance data for this client",
          cols: { "Policy Assignment": { width: 520 }, State: { badge: { Compliant: C.green, NonCompliant: C.red, "Non-compliant": C.red }, width: 130 },
            Subscription: { link: self({ subscription: "${__value.raw}" }), linkTitle: "Filter to this subscription" } } })
    ];
  }
};
