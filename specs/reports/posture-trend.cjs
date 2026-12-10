const changes = require("./what-changed.cjs");
const CL = "${client:sqlstring}";
const RANGE = `CAST(strftime('%s',SnapshotDate) AS INTEGER)
  BETWEEN \${__from:date:seconds} AND \${__to:date:seconds}`;
const DAILY = `WITH ranked AS (
  SELECT *,ROW_NUMBER() OVER (PARTITION BY SnapshotDate ORDER BY CapturedAt DESC,Id DESC) AS n
  FROM PostureSnapshots WHERE ClientName=${CL} AND ${RANGE})
  SELECT * FROM ranked WHERE n=1`;

module.exports = {
  route: "/reports/posture-trend",
  uid: "sg-reports-posture-trend",
  title: "Posture Trend and QBR",
  implementation: "analytical",
  sources: ["PostureSnapshots"],
  desc: "Recorded daily posture observations and a selected baseline for quarterly reviews.",
  note: "Daily app snapshots retain their original scope, not the current CVE device-group filter. Missing history and observations are not zero.",
  vars: [{ name: "since", label: "Baseline (previous or yyyy-mm-dd)", type: "textbox",
    query: "previous", current: { text: "previous", value: "previous" }, hide: 0 }],
  time: { from: "now-180d", to: "now" },
  panels: L => {
    const changeLink = L.dash("sg-changes", { since: "${since:percentencode}", tracked: "All", change: "All", historyCve: "All" });
    const comparison = changes.panels(L).find(p => p.title === "KPI movement: baseline vs latest snapshot");
    if (!comparison) throw new Error("What Changed is missing its posture comparison query.");
    const trend = (title, fields, options) => {
      const p = L.ts(title, `SELECT CAST(strftime('%s',SnapshotDate) AS INTEGER) AS time,${fields}
        FROM (${DAILY}) ORDER BY SnapshotDate`, {
        ...options,
        drill: L.dash("sg-changes", { since: "${__value.time:date:YYYY-MM-DD}", tracked: "All", change: "All", historyCve: "All" }),
        drillTitle: "Compare this recorded day with the latest",
        desc: "The latest capture on each recorded day is shown. Missing or incomplete days cannot be interpreted as no change."
      });
      p.fieldConfig.defaults.custom.spanNulls = false;
      p.links = [{ title: "Explore the selected baseline", url: changeLink, targetBlank: false }];
      return p;
    };
    return [
      L.text("Reading this QBR", "The charts follow the time picker; the comparison uses the latest recorded day and the selected baseline, even if outside the chart window. App snapshots keep their original collection and device-group scope. A missing day, empty item history, or a difference from current telemetry is not proof of remediation.", { h: 4 }),
      L.row("Posture over time"),
      trend("Posture and security scores", `PostureIndex AS "Posture index",SecureScorePct AS "Cloud secure score %",
        DeviceSafetyPct AS "Device safety %"`, { w: 12, h: 8, min: 0, max: 100 }),
      trend("Recorded vulnerability exposure", `CriticalVulns AS "Critical CVEs",ExploitableVulns AS "Exploitable CVEs",
        TotalVulns AS "Total CVEs"`, { w: 12, h: 8, colors: { "Critical CVEs": L.C.red, "Exploitable CVEs": L.C.orange } }),
      trend("Recorded identity exposure", `AdminsWithoutMfa AS "Admins without MFA",
        StandingPrivileged AS "Standing privileged roles"`, { w: 12, h: 7 }),
      trend("Recorded MFA and policy observations", `MfaRegisteredPct AS "MFA registered %",
        PolicyCompliancePct AS "Policy compliance %"`, { w: 12, h: 7, unit: "percent", min: 0, max: 100 }),
      L.row("Baseline versus latest"),
      L.table("QBR KPI movement", comparison.targets[0].queryText, {
        h: 12, noValue: "No comparable posture baseline for this client and selection.",
        desc: "Uses the same daily capture and baseline query as What Changed. Item-history calendars can differ from posture snapshot days.",
        links: [{ title: "Explore recorded item changes for this baseline", url: changeLink }],
        cols: { Direction: { badge: { better: L.C.green, worse: L.C.red, unknown: L.C.grey, "no change": "transparent" } } }
      }),
      L.table("Recorded snapshots in the chart window", `SELECT SnapshotDate AS "Snapshot day",CapturedAt AS "Captured (UTC)",
          PostureIndex AS "Posture index",CriticalVulns AS "Critical CVEs",ExploitableVulns AS "Exploitable CVEs",
          AdminsWithoutMfa AS "Admins without MFA",MfaRegisteredPct AS "MFA registered %"
        FROM (${DAILY}) ORDER BY SnapshotDate DESC`,
        { h: 10, noValue: "No recorded posture snapshots in this time window.",
          desc: "One latest-captured snapshot per recorded day. Missing days and collection completeness are not inferred.",
          cols: { "Snapshot day": { link: L.dash("sg-changes", { since: "${__value.raw:percentencode}",
            tracked: "All", change: "All", historyCve: "All" }), linkTitle: "Compare this day with the latest" } } }),
      L.table("History coverage", `SELECT COUNT(DISTINCT SnapshotDate) AS "Recorded days",COUNT(*) AS "Snapshot rows",
          MIN(SnapshotDate) AS "First recorded day",MAX(SnapshotDate) AS "Last recorded day",
          'Missing days and empty item sets need collection manifests' AS Interpretation
        FROM PostureSnapshots WHERE ClientName=${CL} AND ${RANGE}`,
        { h: 4, links: [{ title: "Collection status", url: L.dash("sg-system-data-quality") }],
          desc: "Coverage describes stored rows, not a guarantee of complete or comparable collection." })
    ];
  }
};
