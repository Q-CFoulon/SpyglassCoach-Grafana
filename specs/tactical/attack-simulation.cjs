// Mirrors /tactical/attack-simulation (Tactical/AttackSimulation.razor): Defender for Office 365 attack simulation training campaigns.
// Coach additions: campaign / technique filters, per-campaign compromise vs report rates, campaigns needing follow-up, recent launches.
// The sync stores campaign totals only (no per-user results), so "who clicked" stays in the Defender portal (see ISSUES.md D6).
const UID = "sg-tactical-attack-simulation";
const CL = `\${client:sqlstring}`;
const SEL = `(\${campaign:sqlstring} = 'All' OR DisplayName = \${campaign:sqlstring})
  AND (\${technique:sqlstring} = 'All' OR AttackTechnique = \${technique:sqlstring})`;
const W = `WHERE ClientName = ${CL} AND ${SEL}`;
const RATE = (col) => `CASE WHEN TargetedUserCount > 0 THEN 100.0 * ${col} / TargetedUserCount ELSE 0 END`;
const box = (name, label) => ({ name, label, type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 });

module.exports = {
  route: "/tactical/attack-simulation",
  uid: UID,
  title: "Attack Simulation Training",
  desc: "Microsoft Defender for Office 365 attack simulation training campaigns: users targeted, compromised (clicked/entered credentials) and reported the phish.",
  note: "Filters (Campaign, Technique) narrow every panel; click a KPI, bar or campaign to drill in. Per-user results (who clicked) are not synced — open the campaign in the Defender portal.",
  vars: [box("campaign", "Campaign"), box("technique", "Technique")],
  panels: (L) => {
    const { C, dash } = L;
    const self = (extra) => dash(UID, { campaign: "${campaign}", technique: "${technique}", ...extra });
    const empty = "No attack simulation campaigns found for this client. Run an Attack Simulation sync from Settings to populate this view.";
    const portal = "https://security.microsoft.com/attacksimulator?viewid=simulations";
    return [
      L.row("Key metrics"),
      L.stat("Campaigns", `SELECT COUNT(*) AS value FROM AttackSimulations ${W}`, { w: 4, color: C.blue, drill: self({ campaign: "All" }), drillTitle: "Show all campaigns" }),
      L.stat("Users Targeted", `SELECT COALESCE(SUM(TargetedUserCount), 0) AS value FROM AttackSimulations ${W}`, { w: 4, color: C.cyan,
        drill: [{ title: "Open the simulations in the Defender portal (per-user results)", url: portal }] }),
      L.stat("Compromised", `SELECT COALESCE(SUM(CompromisedUserCount), 0) AS value FROM AttackSimulations ${W}`, { w: 4, steps: [[null, C.green], [1, C.red]],
        drill: [{ title: "Open the simulations in the Defender portal (who was compromised)", url: portal }] }),
      L.stat("Compromise Rate", `SELECT CASE WHEN SUM(TargetedUserCount) > 0 THEN 100.0 * SUM(CompromisedUserCount) / SUM(TargetedUserCount) END AS value FROM AttackSimulations ${W}`,
        { w: 4, unit: "percent", decimals: 1, noValue: "—", steps: [[null, C.green], [5, C.orange], [15, C.red]], drill: self({}), drillTitle: "See campaigns needing follow-up",
          desc: "Compromised ÷ targeted across the selected campaigns. Industry guidance: aim for under 5 %." }),
      L.stat("Reported Phish", `SELECT COALESCE(SUM(ReportedUserCount), 0) AS value FROM AttackSimulations ${W}`, { w: 4, color: C.green,
        drill: [{ title: "Open the simulations in the Defender portal", url: portal }] }),
      L.stat("Report Rate", `SELECT CASE WHEN SUM(TargetedUserCount) > 0 THEN 100.0 * SUM(ReportedUserCount) / SUM(TargetedUserCount) END AS value FROM AttackSimulations ${W}`,
        { w: 4, unit: "percent", decimals: 1, noValue: "—", steps: [[null, C.red], [20, C.orange], [50, C.green]], drill: self({}), drillTitle: "See per-campaign rates",
          desc: "Reported ÷ targeted. A rising report rate is the main sign the training is working." }),
      L.row("Campaign results"),
      L.bar("Compromise vs report rate per campaign", `SELECT DisplayName AS "Campaign", ${RATE("CompromisedUserCount")} AS "Compromised %", ${RATE("ReportedUserCount")} AS "Reported %"
        FROM AttackSimulations ${W} ORDER BY LaunchDateTime`,
        { w: 14, h: 9, unit: "percent", decimals: 1, colors: { "Compromised %": C.red, "Reported %": C.green }, labelMax: 30,
          desc: "Oldest campaign on the left. Compromised % should fall and Reported % rise over time.",
          drill: [{ title: "Filter to this campaign", url: self({ campaign: "${__data.fields.Campaign:percentencode}" }) }] }),
      L.table("Follow-up needed (campaigns with compromised users)", `SELECT DisplayName AS "Campaign", AttackTechnique AS "Technique", CompromisedUserCount AS "Compromised",
          ${RATE("CompromisedUserCount")} AS "Compromise %", substr(LaunchDateTime, 1, 10) AS "Launched",
          CASE WHEN ${RATE("CompromisedUserCount")} >= 15 THEN 'Assign training + repeat campaign' WHEN CompromisedUserCount > 0 THEN 'Assign training to compromised users' END AS "Action"
        FROM AttackSimulations ${W} AND CompromisedUserCount > 0 ORDER BY "Compromise %" DESC`,
        { w: 10, h: 9, noValue: "No campaign had compromised users.",
          cols: { Campaign: { width: 220, link: self({ campaign: "${__value.raw:percentencode}" }), linkTitle: "Filter to this campaign" },
            "Compromise %": { unit: "percent", decimals: 1, steps: [[null, C.orange], [15, C.red]] } } }),
      L.row("What changed"),
      L.table("Launched or completed in the last 30 days", `SELECT substr(COALESCE(CompletionDateTime, LaunchDateTime), 1, 10) AS "Date",
          CASE WHEN CompletionDateTime IS NOT NULL AND julianday(substr(CompletionDateTime, 1, 10)) >= julianday('now', '-30 days') THEN 'Completed' ELSE 'Launched' END AS "Change",
          DisplayName AS "Campaign", COALESCE(Status, 'unknown') AS "Status", TargetedUserCount AS "Targeted", CompromisedUserCount AS "Compromised", ReportedUserCount AS "Reported"
        FROM AttackSimulations ${W} AND (julianday(substr(LaunchDateTime, 1, 10)) >= julianday('now', '-30 days')
          OR julianday(substr(CompletionDateTime, 1, 10)) >= julianday('now', '-30 days')) ORDER BY 1 DESC`,
        { w: 24, h: 6, noValue: "No campaign launched or completed in the last 30 days.",
          cols: { Change: { width: 100, badge: { Completed: C.green, Launched: C.blue } }, Campaign: { width: 320, link: self({ campaign: "${__value.raw:percentencode}" }) },
            Compromised: { steps: [[null, "text"], [1, C.red]] } } }),
      L.row("Campaigns"),
      L.table("Campaigns (latest launch first)", `SELECT DisplayName AS "Campaign", COALESCE(Status, 'unknown') AS "Status", AttackTechnique AS "Technique",
          TargetedUserCount AS "Targeted", CompromisedUserCount AS "Compromised", ReportedUserCount AS "Reported",
          ${RATE("CompromisedUserCount")} AS "Compromise %",
          CASE WHEN IsAutomated = 1 THEN 'Yes' ELSE 'No' END AS "Automated",
          substr(LaunchDateTime, 1, 10) AS "Launched", substr(CompletionDateTime, 1, 10) AS "Completed"
        FROM AttackSimulations ${W} ORDER BY LaunchDateTime DESC`,
        { w: 24, h: 12, noValue: empty,
          cols: { Campaign: { width: 380, link: self({ campaign: "${__value.raw:percentencode}" }), linkTitle: "Filter to this campaign" },
            Status: { width: 110, badge: { succeeded: C.green, completed: C.green, running: C.blue, scheduled: C.orange, failed: C.red, cancelled: C.grey } },
            Technique: { link: self({ technique: "${__value.raw:percentencode}" }), linkTitle: "Filter to this technique" },
            Compromised: { steps: [[null, "text"], [1, C.red]] }, "Compromise %": { unit: "percent", decimals: 1 } } })
    ];
  }
};
