// Mirrors /coach/overview (Coach/Overview.razor): "Executive Summary — Secure Score Overview".
const CL = `\${client:sqlstring}`;
const { tvm } = require("../../scope.js");
// SecurityScores is append-only: latest row per subscription (app: GroupBy SubscriptionId -> OrderByDescending SyncedAt -> First).
const SCORES = `(SELECT * FROM (SELECT s.*,
  ROW_NUMBER() OVER (PARTITION BY SubscriptionId ORDER BY SyncedAt DESC, Id DESC) AS latest
  FROM SecurityScores s WHERE s.ClientName = ${CL}) WHERE latest = 1)`;
const EXPOSURE = `(SELECT Score FROM ExposureScoreOrg WHERE ClientName = ${CL} ORDER BY SyncedAt DESC LIMIT 1)`;
const TVM = `FROM ${tvm}`;
const EXPLOITABLE = `ExploitabilityLevel IN ('ExploitIsPublic', 'ExploitIsVerified', 'ExploitIsInKit')`;
const RECS = `((SELECT COUNT(*) FROM SecurityAssessments WHERE ClientName = ${CL} AND Status = 'Unhealthy')
  + (SELECT COUNT(*) FROM Recommendations WHERE ClientName = ${CL} AND Status = 'Active'))`;
// Posture index = average of available signals: cloud secure score % (if any subscription) and device safety (100 - exposure, clamped).
const SIGNALS = `(SELECT n, cloud, ex, (CASE WHEN n > 0 THEN 1 ELSE 0 END) + (CASE WHEN ex IS NOT NULL THEN 1 ELSE 0 END) AS k,
    (CASE WHEN n > 0 THEN cloud ELSE 0 END) + (CASE WHEN ex IS NOT NULL THEN MAX(0, MIN(100, 100 - ex)) ELSE 0 END) AS total
  FROM (SELECT COUNT(*) AS n, AVG(Percentage) AS cloud, ${EXPOSURE} AS ex FROM ${SCORES}))`;

module.exports = {
  route: "/coach/overview",
  title: "Coach Overview",
  desc: "Executive Summary — Secure Score Overview: posture index fused from the Defender for Cloud secure score and the MDE device exposure score, headline KPIs, secure score by subscription and the controls with the biggest gaps.",
  panels: (L) => {
    const { C, dash } = L;
    const scoreSteps = [[null, C.red], [50, C.amber], [80, C.green]];
    const banner = L.stat("Insight", `SELECT CASE
        WHEN s.k = 0 THEN 'No posture data yet — Sync Defender for Cloud and Defender for Endpoint to calculate the security posture index.'
        ELSE (CASE WHEN s.total / s.k >= 80 THEN 'Strong security posture' WHEN s.total / s.k >= 50 THEN 'Security posture needs attention' ELSE 'Security posture at risk' END)
          || ' — Posture index of ' || CAST(ROUND(s.total / s.k) AS INTEGER) || ' from '
          || TRIM((CASE WHEN s.n > 0 THEN 'cloud secure score ' || CAST(ROUND(s.cloud) AS INTEGER) || '%' ELSE '' END)
               || (CASE WHEN s.n > 0 AND s.ex IS NOT NULL THEN ' and ' ELSE '' END)
               || (CASE WHEN s.ex IS NOT NULL THEN 'device exposure ' || CAST(ROUND(s.ex) AS INTEGER) || '/100' ELSE '' END))
          || '. ' || printf('%,d', v.crit) || ' critical and ' || printf('%,d', v.expl) || ' exploitable vulnerabilities across '
          || printf('%,d', (SELECT COUNT(*) FROM ActiveMachines WHERE ClientName = ${CL})) || ' devices, with ' || printf('%,d', ${RECS}) || ' open recommendations.'
        END AS Insight
      FROM ${SIGNALS} s,
        (SELECT COUNT(DISTINCT CASE WHEN VulnerabilitySeverityLevel = 'Critical' THEN CveId END) AS crit,
                COUNT(DISTINCT CASE WHEN ${EXPLOITABLE} THEN CveId END) AS expl ${TVM}) v`,
      { w: 18, h: 3, fields: "/^Insight$/", textMode: "value", valueSize: 16, color: C.blue,
        drill: dash("sg-system-data-quality"), drillTitle: "Inspect the observations and collection quality",
        noValue: "Awaiting data — run a sync to populate the security posture summary." });
    banner.fieldConfig.defaults.mappings = [
      ["^Strong", C.green], ["^Security posture needs", C.amber], ["^Security posture at risk", C.red], ["^No posture", C.blue]
    ].map(([pattern, color], i) => ({ type: "regex", options: { pattern: `${pattern}.*`, result: { color, index: i } } }));
    return [
      L.row("Security Posture"),
      L.gauge("Posture Index", `SELECT CASE WHEN k > 0 THEN total / k END AS value FROM ${SIGNALS}`,
        { w: 8, h: 7, decimals: 0, unit: "none", steps: scoreSteps, drill: dash("sg-changes", { since: "previous" }), drillTitle: "What changed and why",
          desc: "App-parity average of cloud secure score % and device safety (100 - exposure). Raw provider inputs can lack valid denominators; inspect the quality flags before treating this as validated risk analysis." }),
      L.gauge("Defender for Cloud Secure Score", `SELECT AVG(Percentage) AS value FROM ${SCORES}`,
        { w: 8, h: 7, decimals: 0, steps: scoreSteps, drill: dash("sg-coach-security-scores"), drillTitle: "Secure score by subscription and control", desc: "Raw app-parity average across latest subscription observations. A zero with MaxScore zero is not a valid normalized score; inspect the denominator warning and valid-history view." }),
      L.gauge("Device Exposure Score", `SELECT ${EXPOSURE} AS value`,
        { w: 8, h: 7, decimals: 0, unit: "none", steps: [[null, C.green], [33.001, C.amber], [66.001, C.red]], drill: dash("sg-vuln-exposure-score"), drillTitle: "Exposure score trend and drivers",
          desc: "MDE organisation exposure score: 0 = lowest risk, 100 = highest risk. Empty when there is no MDE data yet." }),
      L.table("Cloud score denominators (raw app-parity inputs)", `SELECT COUNT(*) AS "Latest subscription observations",
          COALESCE(SUM(COALESCE(MaxScore,0)<=0),0) AS "Undefined denominators",
          CASE WHEN COUNT(*)=0 THEN 'Not collected - no cloud score observations'
            WHEN SUM(COALESCE(MaxScore,0)<=0)>0 THEN 'Raw inputs include undefined denominators - app-parity gauges are not validated risk estimates'
            ELSE 'Denominators present - score validity and feed freshness still require checking' END AS Interpretation
        FROM ${SCORES}`, { h: 4, cols: { "Undefined denominators": { steps: [[null, C.green], [1, C.red]] }, Interpretation: { wrap: true } },
          links: [{ title: "Invalid observations and collection quality", url: dash("sg-system-data-quality") },
            { title: "Secure score history and controls", url: dash("sg-coach-security-scores") }] }),
      banner,
      L.stat("Last synced", `SELECT MAX(t) AS "Last synced" FROM (SELECT MAX(SyncedAt) AS t FROM ${SCORES} UNION ALL SELECT MAX(SyncedAt) FROM Machines WHERE ClientName = ${CL})`,
        { w: 6, h: 3, fields: "/.*/", textMode: "value", valueSize: 20, color: C.grey, noValue: "—",
          drill: dash("sg-system-data-quality"), drillTitle: "Collection timestamps and status" }),
      L.row("Key indicators"),
      L.stat("Critical Vulnerabilities", `SELECT COUNT(DISTINCT CveId) AS value ${TVM} AND VulnerabilitySeverityLevel = 'Critical'`,
        { w: 6, h: 4, color: L.SEV.Critical, drill: dash("sg-vuln-cve-explorer", { severity: "Critical", exploitable: "All", cve: "All" }), drillTitle: "List the critical CVEs", desc: "Distinct critical CVEs across the reporting fleet (active devices)." }),
      L.stat("Exploitable CVEs", `SELECT COUNT(DISTINCT CveId) AS value ${TVM} AND ${EXPLOITABLE}`,
        { w: 6, h: 4, color: L.SEV.High, drill: dash("sg-vuln-cve-explorer", { severity: "All", exploitable: "Yes", cve: "All" }), drillTitle: "List the exploitable CVEs", desc: "Distinct CVEs with a public exploit available (public, verified or in exploit kit) on active devices." }),
      L.stat("Managed Devices", `SELECT COUNT(*) AS value FROM ActiveMachines WHERE ClientName = ${CL}`,
        { w: 6, h: 4, color: C.cyan, drill: dash("sg-vuln-device-health", { active: "Active" }), drillTitle: "List the active devices", desc: "All device groups for this client: HealthStatus Active and seen within 30 days. The CVE device-group filter does not narrow this fleet denominator." }),
      L.stat("Open Recommendations", `SELECT ${RECS} AS value`,
        { w: 6, h: 4, color: L.SEV.Medium, drill: [{ title: "Cloud: Defender for Cloud recommendations", url: dash("sg-coach-recommendations") }, { title: "Endpoint: MDE security recommendations", url: dash("sg-vuln-recommendations") }], desc: "Cloud + endpoint: unhealthy Defender for Cloud assessments (latest batch) plus active MDE security recommendations." }),
      L.row("Secure Score by Subscription"),
      L.table("Secure Score by Subscription", `SELECT COALESCE(SubscriptionName, SubscriptionId) AS Subscription, ROUND(CurrentScore, 1) AS "Current Score",
          ROUND(MaxScore, 1) AS "Max Score", Percentage, SyncedAt AS "Last Synced", SubscriptionId FROM ${SCORES} ORDER BY Subscription`,
        { w: 24, h: 7, noValue: "No Coach data yet — sync data from Azure Security Center to populate the Coach dashboard.",
          cols: { Percentage: { gauge: [0, 100], gaugeSteps: scoreSteps, unit: "percent", decimals: 0, width: 260 }, SubscriptionId: { hidden: true },
            Subscription: { width: 320, link: dash("sg-coach-security-scores", { subscription: '${__data.fields["SubscriptionId"]}' }), linkTitle: "Controls and score changes for this subscription" } } }),
      L.row("Controls Needing Attention"),
      L.table("Controls Needing Attention (Lowest Scores)", `SELECT ControlName AS Control, ROUND(CurrentScore, 1) AS Current, ROUND(MaxScore, 1) AS Max,
          ROUND(COALESCE(MaxScore, 0) - COALESCE(CurrentScore, 0), 1) AS Gap, SubscriptionId AS Subscription
        FROM ControlProfiles WHERE ClientName = ${CL} AND MaxScore > 0 ORDER BY CurrentScore / MaxScore LIMIT 15`,
        { w: 24, h: 12, noValue: "No control profiles synced for this client",
          cols: { Control: { width: 420, link: dash("sg-coach-security-scores", { control: "${__value.raw}", subscription: '${__data.fields["Subscription"]}' }), linkTitle: "Control detail and score changes" }, Gap: { steps: [[null, C.green], [0.05, C.amber], [1, C.red]] } } })
    ];
  }
};
