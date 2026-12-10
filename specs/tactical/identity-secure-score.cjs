// Mirrors /tactical/identity-secure-score (Tactical/IdentitySecureScore.razor, FR-5.19): Microsoft 365 tenant Secure Score via Graph
// (GraphSecureScores history + GraphSecureScoreControls latest snapshot). Control titles / max scores from GraphSecureScoreProfiles.
const UID = "sg-tactical-identity-secure-score";
const REC = `GraphSecureScores WHERE ClientName = \${client:sqlstring}`;
const ORD = "julianday(COALESCE(CreatedDateTime, SyncedAt))";
const LATEST = `(SELECT * FROM ${REC} ORDER BY ${ORD} DESC LIMIT 1)`;
const PREV = `(SELECT * FROM ${REC} ORDER BY ${ORD} DESC LIMIT 1 OFFSET 1)`;
const CTRL = `(SELECT c.ControlCategory, c.ControlName, c.Score, p.Title, p.MaxScore, p.Service, p.UserImpact, p.ImplementationCost, p.Tier, p.ActionType, p.Remediation
  FROM GraphSecureScoreControls c LEFT JOIN GraphSecureScoreProfiles p ON p.ClientName = c.ClientName AND p.ControlName = c.ControlName
  WHERE c.ClientName = \${client:sqlstring})`;

module.exports = {
  route: "/tactical/identity-secure-score",
  uid: UID,
  title: "Secure Score",
  desc: "Microsoft Secure Score (M365 tenant score via Microsoft Graph) — the score security.microsoft.com reports, distinct from the Defender-for-Cloud subscription score: current/max/percentage, delta vs the previous snapshot, trend and the per-control breakdown (latest snapshot).",
  note: "trend follows the time picker (default 30 days ≈ the app's last 30 snapshots); control titles, max score and remediation come from the Secure Score control profiles; click a category to filter the controls (variable Category)",
  time: { from: "now-30d", to: "now" },
  vars: [{ name: "category", label: "Category", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const self = (category = "All") => X.go(UID, { category });
    const pctSteps = [[null, C.red], [50, C.orange], [70, C.green]];
    return [
      L.row("Score"),
      L.stat("Current Score", `SELECT CurrentScore AS value FROM ${LATEST}`, { w: 6, decimals: 0, color: C.blue, noValue: "No Secure Score data yet", drill: self() }),
      L.stat("Max Possible Score", `SELECT MaxScore AS value FROM ${LATEST}`, { w: 6, decimals: 0, color: C.grey, drill: self() }),
      L.stat("Score Percentage", `SELECT Percentage AS value FROM ${LATEST}`, { w: 6, unit: "percent", decimals: 1, steps: pctSteps, drill: self() }),
      L.stat("Delta (vs prev snapshot)", `SELECT l.CurrentScore - p.CurrentScore AS value FROM ${LATEST} l, ${PREV} p`,
        { w: 6, decimals: 1, steps: [[null, C.red], [0, C.green]], noValue: "0", drill: [{ title: "What changed (control score changes below / all tracked sets)", url: L.dash("sg-changes", { since: "previous" }) }] }),
      L.ts("Score Trend", `SELECT CAST(strftime('%s', COALESCE(CreatedDateTime, SyncedAt)) AS INTEGER) AS time, CurrentScore AS "Score", MaxScore AS "Max"
        FROM ${REC} AND CAST(strftime('%s', COALESCE(CreatedDateTime, SyncedAt)) AS INTEGER) >= \${__from:date:seconds} ORDER BY ${ORD}`,
        { w: 16, h: 8, colors: { Score: "#42a5f5", Max: C.grey }, decimals: 0, drill: [{ title: "What changed (control score diff below / all tracked sets)", url: L.dash("sg-changes", { since: "previous" }) }] }),
      L.bar("Score by control category (latest)", `SELECT COALESCE(ControlCategory, '(none)') AS "Category", ROUND(SUM(Score), 1) AS "Score", ROUND(SUM(MaxScore) - SUM(Score), 1) AS "Points available"
        FROM ${CTRL} GROUP BY 1 ORDER BY 2 DESC`,
        { w: 8, h: 8, stacked: true, horizontal: true, colors: { Score: C.green, "Points available": C.orange }, decimals: 1,
          drill: [{ title: "Show this category's controls", url: self("${__data.fields.Category:percentencode}") }] }),
      L.stat("Identity control score", `SELECT ROUND(SUM(Score), 1) AS value FROM ${CTRL} WHERE ControlCategory = 'Identity'`, { w: 6, h: 3, decimals: 1, color: C.purple, drill: self("Identity"),
        desc: "Sum of the Identity-category control scores in the latest snapshot (the app passes this to its AI context)." }),
      L.stat("Identity points available", `SELECT ROUND(SUM(MaxScore) - SUM(Score), 1) AS value FROM ${CTRL} WHERE ControlCategory = 'Identity'`, { w: 6, h: 3, decimals: 1, color: C.orange, drill: self("Identity") }),
      L.stat("Controls not at max", `SELECT COUNT(*) AS value FROM ${CTRL} WHERE Score < MaxScore`, { w: 6, h: 3, color: C.orange, drill: self() }),
      L.stat("Controls in latest snapshot", `SELECT COUNT(*) AS value FROM ${CTRL}`, { w: 6, h: 3, color: C.grey, drill: self() }),
      L.row("Control Category Breakdown (latest snapshot, Category = $category)"),
      L.table("Controls (remediation list: biggest point gap first)", `SELECT ControlCategory AS "Category", ControlName AS "Control", Title, ROUND(Score, 2) AS "Score", MaxScore AS "Max",
          ROUND(MaxScore - Score, 2) AS "Points available", ROUND(100.0 * Score / NULLIF(MaxScore, 0), 0) AS "Achieved", Service, UserImpact AS "User impact",
          ImplementationCost AS "Cost", Tier
        FROM ${CTRL} WHERE (\${category:sqlstring} = 'All' OR ControlCategory = \${category:sqlstring})
        ORDER BY (MaxScore - Score) DESC, ControlCategory, ControlName`,
        { w: 24, h: 14, noValue: "No control breakdown yet.",
          desc: "The app lists Category / Control / Score ordered by category; sort by any column here. Points available = max − score.",
          cols: { Category: { width: 100, link: self("${__value.raw}"), linkTitle: "Filter by category" }, Control: { width: 260 }, Title: { width: 380 },
            Achieved: { width: 120, unit: "percent", gauge: [0, 100], gaugeSteps: pctSteps }, "Points available": { steps: [[null, C.grey], [0.01, C.orange]] } } }),
      L.row("What changed"),
      L.table("Changes since previous snapshot (control scores)", `WITH s AS (SELECT DISTINCT SyncedAt FROM GraphSecureScoreControls_History WHERE ClientName = \${client:sqlstring} ORDER BY SyncedAt DESC LIMIT 2),
          cur AS (SELECT * FROM GraphSecureScoreControls_History WHERE ClientName = \${client:sqlstring} AND SyncedAt = (SELECT MAX(SyncedAt) FROM s)),
          prev AS (SELECT * FROM GraphSecureScoreControls_History WHERE ClientName = \${client:sqlstring} AND SyncedAt = (SELECT MIN(SyncedAt) FROM s) AND (SELECT COUNT(*) FROM s) = 2)
        SELECT CASE WHEN p.ControlName IS NULL THEN 'New control' WHEN c.Score > p.Score THEN 'Improved' ELSE 'Regressed' END AS "Change",
          c.ControlCategory AS "Category", c.ControlName AS "Control", (SELECT Title FROM GraphSecureScoreProfiles g WHERE g.ClientName = \${client:sqlstring} AND g.ControlName = c.ControlName) AS "Title",
          ROUND(p.Score, 2) AS "Previous", ROUND(c.Score, 2) AS "Latest", ROUND(c.Score - COALESCE(p.Score, 0), 2) AS "Delta"
        FROM cur c LEFT JOIN prev p ON p.ControlName = c.ControlName
        WHERE EXISTS (SELECT 1 FROM prev) AND (p.ControlName IS NULL OR abs(c.Score - p.Score) > 0.0001)
        UNION ALL SELECT 'Removed control', p.ControlCategory, p.ControlName, NULL, ROUND(p.Score, 2), NULL, ROUND(-p.Score, 2)
        FROM prev p WHERE p.ControlName NOT IN (SELECT ControlName FROM cur)
        ORDER BY 7`,
        { w: 24, h: 9, noValue: "No control score changed between the two most recent syncs",
          desc: "Diff of GraphSecureScoreControls_History between the two most recent syncs — explains the score delta.",
          cols: { Change: { width: 140, badge: { Improved: C.green, Regressed: C.red, "New control": C.blue, "Removed control": C.grey } }, Control: { width: 260 }, Title: { width: 380 },
            Delta: { steps: [[null, C.red], [0, C.green]] } } }),
      L.row("Snapshot history"),
      L.table("Snapshot History", `SELECT ${X.dt("COALESCE(CreatedDateTime, SyncedAt)", 10)} AS "Date", ROUND(CurrentScore, 0) AS "Score", ROUND(MaxScore, 0) AS "Max",
          ROUND(Percentage, 1) AS "%", ActiveUserCount AS "Active Users", LicensedUserCount AS "Licensed Users", ${X.dt("SyncedAt")} AS "Synced"
        FROM ${REC} ORDER BY ${ORD} DESC`,
        { w: 24, h: 10, noValue: "No score history yet.", cols: { "%": { unit: "percent", steps: pctSteps } } })
    ];
  }
};
