// Mirrors /tactical/sign-in-logs (Tactical/SignInLogs.razor): Entra ID sign-in events (SignInLogs), KPIs and the event grid (newest first).
const UID = "sg-tactical-sign-in-logs";
const OUTCOMES = ["All", "Success", "Failed", "Risky", "CA Blocked", "Legacy"];

module.exports = {
  route: "/tactical/sign-in-logs",
  uid: UID,
  title: "Sign-In Logs",
  desc: "Entra ID sign-in events for the selected time range (the sync keeps roughly the last 7 days): failures, risky (medium/high) and Conditional-Access-blocked sign-ins.",
  note: "time picker = sign-in window (default 7 days, matching the app's 7-day sync); KPIs and failure-reason rows filter the event grid",
  time: { from: "now-7d", to: "now" },
  vars: [
    { name: "outcome", label: "Outcome", type: "custom", query: OUTCOMES.join(","),
      options: OUTCOMES.map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 },
    { name: "clientapp", label: "Client app contains", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "upn", label: "User (UPN)", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "country", label: "Country code", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "failurekey", label: "Failure reason and code", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }
  ],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const S = X.SIGNINS;
    const go = (outcome) => X.go(UID, { outcome, clientapp: "All", upn: "All", country: "All", failurekey: "All" });
    const failureLink = X.go(UID, { outcome: "Failed", clientapp: "All", upn: "All", country: "All",
      failurekey: '${__data.fields["Failure key"]:percentencode}' });
    const FILTER = `(\${outcome:sqlstring} = 'All' OR (\${outcome:sqlstring} = 'Success' AND NOT ${X.IS_FAILED}) OR (\${outcome:sqlstring} = 'Failed' AND ${X.IS_FAILED})
        OR (\${outcome:sqlstring} = 'Risky' AND ${X.IS_RISKY}) OR (\${outcome:sqlstring} = 'CA Blocked' AND ${X.IS_CA_BLOCKED})
        OR (\${outcome:sqlstring} = 'Legacy' AND ClientAppUsed IS NOT NULL AND ${X.IS_LEGACY}))
      AND (\${clientapp:sqlstring} = 'All' OR instr(lower(ClientAppUsed), lower(\${clientapp:sqlstring})) > 0)
      AND (\${upn:sqlstring} = 'All' OR lower(UserPrincipalName) = lower(\${upn:sqlstring}))
      AND (\${country:sqlstring} = 'All' OR COALESCE(CountryOrRegion, '') = \${country:sqlstring} OR (\${country:sqlstring} = '(unknown)' AND COALESCE(CountryOrRegion, '') = ''))
      AND (\${failurekey:sqlstring} = 'All' OR json_array(StatusErrorCode, COALESCE(StatusFailureReason, 'Error ' || StatusErrorCode)) = \${failurekey:sqlstring})`;
    return [
      L.row("Sign-ins"),
      L.stat("Sign-Ins (7d)", `SELECT COUNT(*) AS value FROM ${S}`, { w: 6, color: C.blue, drill: go("All"), desc: "All sign-ins in the selected time range." }),
      L.stat("Failed", `SELECT COUNT(*) AS value FROM ${S} AND ${X.IS_FAILED}`, { w: 6, color: C.red, drill: go("Failed"), desc: "StatusErrorCode non-zero." }),
      L.stat("Risky", `SELECT COUNT(*) AS value FROM ${S} AND ${X.IS_RISKY}`, { w: 6, color: C.orange, drill: go("Risky"), desc: "Risk level medium or high." }),
      L.stat("CA Blocked", `SELECT COUNT(*) AS value FROM ${S} AND ${X.IS_CA_BLOCKED}`, { w: 6, color: C.cyan, drill: go("CA Blocked"), desc: "Conditional Access status = failure." }),
      L.ts("Sign-ins per hour", `SELECT (CAST(strftime('%s', CreatedDateTime) AS INTEGER) / 3600) * 3600 AS time,
          SUM(NOT ${X.IS_FAILED}) AS "Success", SUM(${X.IS_FAILED}) AS "Failed"
        FROM ${S} GROUP BY 1 ORDER BY 1`,
        { w: 24, h: 7, bars: true, stacked: true, colors: { Success: C.green, Failed: C.red }, drill: [{ title: "Failed sign-ins", url: go("Failed") }] }),
      L.row("Top failing accounts and apps"),
      L.table("Top failing users", `SELECT UserPrincipalName AS "UPN", COUNT(*) AS "Failed", COUNT(DISTINCT IpAddress) AS "Source IPs",
          COUNT(DISTINCT CountryOrRegion) AS "Countries", ${X.dt("MAX(CreatedDateTime)")} AS "Last Failure"
        FROM ${S} AND ${X.IS_FAILED} GROUP BY UserPrincipalName ORDER BY 2 DESC LIMIT 25`,
        { w: 12, h: 9, noValue: "No failed sign-ins in the window",
          cols: { UPN: { width: 280, ...X.userLink() }, Failed: { link: X.go(UID, { outcome: "Failed", clientapp: "All", upn: "${__data.fields.UPN:percentencode}", country: "All", failurekey: "All" }), linkTitle: "List these failures" } } }),
      L.table("Failure reasons", `SELECT COALESCE(StatusFailureReason, 'Error ' || StatusErrorCode) AS "Failure reason", StatusErrorCode AS "Code", COUNT(*) AS "Sign-ins",
          COUNT(DISTINCT UserPrincipalName) AS "Users", json_array(StatusErrorCode, COALESCE(StatusFailureReason, 'Error ' || StatusErrorCode)) AS "Failure key"
        FROM ${S} AND ${X.IS_FAILED} GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 25`,
        { w: 12, h: 9, noValue: "No failed sign-ins in the window",
          desc: "Open a reason or count to see the events for this exact reason and error-code pair. The event list is capped at 1,000.",
          cols: { "Failure reason": { width: 380, link: failureLink, linkTitle: "List these sign-ins" },
            "Sign-ins": { link: failureLink, linkTitle: "List these sign-ins" }, "Failure key": { hidden: true } } }),
      L.row("Sign-in events (Outcome = $outcome, Client app = $clientapp, User = $upn, Country = $country)"),
      L.table("Sign-In Events (newest 1,000)", `SELECT ${X.dt("CreatedDateTime")} AS "When", UserPrincipalName AS "User", AppDisplayName AS "Application", ClientAppUsed AS "Client App",
          IpAddress AS "IP", CountryOrRegion AS "Country", City,
          CASE WHEN ${X.IS_FAILED} THEN 'Error ' || StatusErrorCode ELSE 'Success' END AS "Status", StatusFailureReason AS "Failure Reason",
          COALESCE(ConditionalAccessStatus, '—') AS "Conditional Access", RiskLevel AS "Risk"
        FROM ${S} AND ${FILTER} ORDER BY CreatedDateTime DESC LIMIT 1000`,
        { w: 24, h: 18, noValue: "No sign-in data yet — run a Full Sync (or the Sign-In Logs target). Requires AuditLog.Read.All.",
          cols: { When: { width: 140 }, User: { width: 260, ...X.userLink() }, Status: { width: 110, color: { Success: C.green } },
            "Conditional Access": { width: 140, badge: { success: C.green, failure: C.red, notApplied: C.grey } },
            Risk: { width: 80, badge: { high: C.red, medium: C.orange, low: C.amber } }, "Failure Reason": { width: 300 } } })
    ];
  }
};
