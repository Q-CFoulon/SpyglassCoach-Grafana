// /vuln/exposure-score (Vuln/ExposureScore.razor): Defender exposure score for the organization and per device group.
const { CL } = require("./_vuln.js");

module.exports = {
  route: "/vuln/exposure-score",
  title: "Exposure Score",
  desc: "Defender for Endpoint exposure score of the organization (lower is better) and its breakdown by device group, with the daily trend from posture snapshots.",
  note: "0 – 39 Low exposure · 40 – 69 Medium · 70 – 100 High",
  panels: (L) => {
    const { C } = L;
    const steps = [[null, "#4caf50"], [40, "#ff9800"], [70, "#f44336"]];
    const g = L.gauge("Organization Exposure Score", `SELECT Score AS value FROM ExposureScoreOrg WHERE ClientName = ${CL} ORDER BY SyncedAt DESC LIMIT 1`,
      { w: 8, h: 8, unit: "none", decimals: 1, steps,
        drill: L.dash("sg-vuln-device-exposure", { scope: "Active", exposure: "High" }), drillTitle: "Devices driving exposure (High exposure level)" });
    g.fieldConfig.defaults.noValue = "No data — run a sync first.";
    return [
      L.row("Organization"),
      g,
      L.stat("Last updated", `SELECT CAST(strftime('%s', Time) AS INTEGER) * 1000 AS value FROM ExposureScoreOrg WHERE ClientName = ${CL} ORDER BY SyncedAt DESC LIMIT 1`,
        { w: 6, h: 8, unit: "dateTimeAsLocal", color: C.grey, colorMode: "value", noValue: "—",
          drill: L.dash("sg-system-data-quality") }),
      L.text("Score Interpretation", `<span style="color:#4caf50">●</span> **0 – 39**: Low Exposure  \n<span style="color:#ff9800">●</span> **40 – 69**: Medium Exposure  \n<span style="color:#f44336">●</span> **70 – 100**: High Exposure  \n\nThe score reflects how exposed devices are to known vulnerabilities and misconfigurations; remediate via [Security Recommendations](/d/sg-vuln-recommendations?var-client=\${client}).`,
        { w: 10, h: 8 }),
      L.row("Device groups and trend"),
      L.table("Exposure Score by Device Group", `SELECT COALESCE(MachineGroup, '(organization)') AS "Device Group", Score, Score AS Level
          FROM ExposureScoreDeviceGroups WHERE ClientName = ${CL} ORDER BY Score DESC`,
        { w: 12, h: 8, filterable: false, noValue: "No device-group scores",
          cols: { "Device Group": { link: L.dash("sg-vuln-cve-explorer", { machinegroup: "${__value.raw:percentencode}" }) },
            Score: { width: 90, decimals: 1, steps, bg: false }, Level: { gauge: [0, 100], gaugeSteps: steps, decimals: 1 } } }),
      L.ts("Exposure score trend", `SELECT CAST(strftime('%s', SnapshotDate) AS INTEGER) AS time, ExposureScore AS "Exposure score"
          FROM PostureSnapshots WHERE ClientName = ${CL} AND CAST(strftime('%s', SnapshotDate) AS INTEGER) >= \${__from:date:seconds} ORDER BY SnapshotDate`,
        { w: 12, h: 8, min: 0, max: 100, color: C.orange, desc: "PostureSnapshots.ExposureScore (daily).",
          drill: L.dash("sg-changes", { since: "previous" }), drillTitle: "What changed (sg-changes)" }),
    ];
  }
};
