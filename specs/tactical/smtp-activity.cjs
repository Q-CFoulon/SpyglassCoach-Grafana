// Mirrors /tactical/smtp-activity (Tactical/SmtpActivity.razor, FR-23.1): SMTP AUTH account inventory from SignInLogs (ClientAppUsed contains "smtp"),
// risk-rated: human account = High, service account (naming heuristic) with failures = Medium, clean service account = Low.
const UID = "sg-tactical-smtp-activity";

module.exports = {
  route: "/tactical/smtp-activity",
  uid: UID,
  title: "SMTP Auth Activity",
  desc: "Accounts authenticating via SMTP AUTH (legacy mail submission). SMTP AUTH bypasses Conditional Access and is a common credential-stuffing target. Human accounts using SMTP AUTH are high-risk — migrate to OAuth 2.0 or disable SMTP AUTH per mailbox.",
  note: "time picker = sign-in window (default 7 days); click a KPI or risk level to filter the account grid (variables Risk / MFA); the app lists the first 3 source IPs in sync order, here ordered by first use",
  time: { from: "now-7d", to: "now" },
  vars: [
    { name: "risk", label: "Risk", type: "custom", query: "All,High,Medium,Low",
      options: ["All", "High", "Medium", "Low"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 },
    { name: "mfa", label: "MFA registered", type: "custom", query: "All,Yes,No",
      options: ["All", "Yes", "No"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 }
  ],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const SMTP = `${X.SIGNINS} AND ClientAppUsed IS NOT NULL AND instr(lower(ClientAppUsed), 'smtp') > 0 AND UserPrincipalName IS NOT NULL`;
    const ROWS = `WITH s AS (SELECT UserPrincipalName, lower(UserPrincipalName) AS k, IpAddress, CreatedDateTime, CASE WHEN ${X.IS_FAILED} THEN 1 ELSE 0 END AS failed FROM ${SMTP}),
      ips AS (SELECT k, IpAddress, ROW_NUMBER() OVER (PARTITION BY k ORDER BY MIN(CreatedDateTime), IpAddress) AS rn, COUNT(*) OVER (PARTITION BY k) AS n
              FROM s WHERE COALESCE(trim(IpAddress), '') <> '' GROUP BY k, IpAddress),
      ipl AS (SELECT k, group_concat(IpAddress, ', ') || CASE WHEN MAX(n) > 3 THEN ' +' || (MAX(n) - 3) || ' more' ELSE '' END AS SourceIps
              FROM (SELECT * FROM ips WHERE rn <= 3 ORDER BY k, rn) GROUP BY k),
      mfa AS (SELECT DISTINCT lower(UserPrincipalName) AS k FROM MfaRegistrations WHERE ClientName = \${client:sqlstring} AND IsMfaRegistered = 1),
      g AS (SELECT MIN(UserPrincipalName) AS Upn, k, COUNT(*) AS SignIns, SUM(failed) AS Failures, MAX(CreatedDateTime) AS LastSeen FROM s GROUP BY k),
      r AS (SELECT g.*, ipl.SourceIps, CASE WHEN g.k IN (SELECT k FROM mfa) THEN 1 ELSE 0 END AS HasMfa,
              CASE WHEN ${X.isServiceName("g.Upn")} THEN 1 ELSE 0 END AS Svc FROM g LEFT JOIN ipl ON ipl.k = g.k),
      acc AS (SELECT r.*, CASE WHEN Svc = 0 THEN 'High' WHEN Failures > 0 THEN 'Medium' ELSE 'Low' END AS Risk FROM r)`;
    const go = (risk, mfa = "All") => X.go(UID, { risk, mfa });
    const events = (vars) => X.go("sg-tactical-sign-in-logs", { outcome: "All", clientapp: "smtp", upn: "All", country: "All", ...vars });
    const riskColors = { High: "#E02020", Medium: C.orange, Low: "#4CAF50" };
    return [
      L.row("SMTP AUTH"),
      L.stat("Accounts Using SMTP AUTH", `${ROWS} SELECT COUNT(*) AS value FROM acc`, { w: 6, steps: [[null, C.green], [1, C.red]], drill: go("All") }),
      L.stat("Total SMTP AUTH Sign-Ins", `SELECT COUNT(*) AS value FROM ${SMTP}`, { w: 6, color: C.orange, drill: events({}) }),
      L.stat("Failed SMTP AUTH Sign-Ins", `SELECT COUNT(*) AS value FROM ${SMTP} AND ${X.IS_FAILED}`, { w: 6, steps: [[null, C.green], [1, C.red]], drill: events({ outcome: "Failed" }) }),
      L.stat("SMTP AUTH Accounts Without MFA", `${ROWS} SELECT COUNT(*) AS value FROM acc WHERE HasMfa = 0`, { w: 6, steps: [[null, C.green], [1, C.red]], drill: go("All", "No") }),
      L.row("Risk distribution"),
      L.table("Risk Distribution", `${ROWS} SELECT v.Risk AS "Risk Level", v.Criteria, (SELECT COUNT(*) FROM acc WHERE acc.Risk = v.Risk) AS "Accounts"
        FROM (SELECT 1 AS o, 'High' AS Risk, 'Human account using SMTP AUTH' AS Criteria UNION ALL SELECT 2, 'Medium', 'Service account with sign-in failures'
              UNION ALL SELECT 3, 'Low', 'Service account, no failures') v ORDER BY v.o`,
        { w: 12, h: 6, filterable: false, cols: { "Risk Level": { width: 110, badge: riskColors, link: go("${__value.raw}"), linkTitle: "List these accounts" },
          Criteria: { width: 300 }, Accounts: { link: go("${__data.fields[\"Risk Level\"]}"), linkTitle: "List these accounts" } } }),
      L.pie("Accounts by risk", `${ROWS} SELECT Risk AS label, COUNT(*) AS value FROM acc GROUP BY Risk ORDER BY CASE Risk WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END`,
        { w: 12, h: 6, colors: riskColors, drill: [{ title: "List accounts at this risk", url: go("${__field.displayName}") }] }),
      L.row("SMTP AUTH account detail (Risk = $risk, MFA = $mfa)"),
      L.table("SMTP AUTH Account Detail", `${ROWS} SELECT Upn AS "UPN", SignIns AS "Sign-Ins", Failures, SourceIps AS "Source IPs", ${X.dt("LastSeen")} AS "Last Seen",
          CASE HasMfa WHEN 1 THEN 'Yes' ELSE 'No' END AS "MFA Registered", CASE Svc WHEN 1 THEN 'Service' ELSE 'Human' END AS "Account Type", Risk
        FROM acc WHERE (\${risk:sqlstring} = 'All' OR Risk = \${risk:sqlstring}) AND (\${mfa:sqlstring} = 'All' OR (\${mfa:sqlstring} = 'Yes') = (HasMfa = 1))
        ORDER BY CASE Risk WHEN 'High' THEN 3 WHEN 'Medium' THEN 2 ELSE 1 END DESC, SignIns DESC`,
        { w: 24, h: 14, noValue: "✓ No SMTP AUTH sign-ins detected in the synced window.",
          cols: { UPN: { width: 300, ...X.userLink() }, "Sign-Ins": { link: events({ upn: "${__data.fields.UPN:percentencode}" }), linkTitle: "Show these sign-ins" },
            Failures: { steps: [[null, C.grey], [1, C.red]], link: events({ upn: "${__data.fields.UPN:percentencode}", outcome: "Failed" }), linkTitle: "Show the failed sign-ins" },
            "Source IPs": { width: 300 }, "MFA Registered": { width: 120, badge: { Yes: C.green, No: "#E02020" } },
            "Account Type": { width: 110, color: { Service: C.cyan, Human: C.orange } }, Risk: { width: 90, badge: riskColors } } }),
      L.text("Remediation Guidance", "Disable SMTP AUTH per mailbox via the Exchange Admin Center and migrate line-of-business apps to OAuth 2.0 modern authentication.  \nPowerShell: `Get-CASMailbox | Where-Object {$_.SmtpClientAuthenticationDisabled -eq $false}`", { w: 24, h: 3 })
    ];
  }
};
