// Mirrors /tactical/legacy-auth-signins (Tactical/LegacyAuthSignIns.razor, FR-5.10): sign-ins whose ClientAppUsed is outside the modern set
// (Browser, Mobile Apps and Desktop clients), grouped by account + protocol, plus the SMTP AUTH detail.
const UID = "sg-tactical-legacy-auth-signins";

module.exports = {
  route: "/tactical/legacy-auth-signins",
  uid: UID,
  title: "Legacy Auth Sign-ins",
  desc: "Sign-ins using legacy/basic-auth protocols (IMAP, POP, SMTP, MAPI, ActiveSync, \"Other clients\") in the synced sign-in window. Legacy auth bypasses MFA and is the primary password-spray surface — disable per account or block via a Conditional Access policy.",
  note: "time picker = sign-in window (default 7 days); click a KPI or protocol to filter, a UPN for the user detail, a sign-in count for the raw events",
  time: { from: "now-7d", to: "now" },
  vars: [{ name: "protocol", label: "Protocol", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const BASE = `${X.SIGNINS} AND ClientAppUsed IS NOT NULL AND UserPrincipalName IS NOT NULL`;
    const LEG = `${BASE} AND ${X.IS_LEGACY}`;
    const SMTP = `${LEG} AND instr(lower(ClientAppUsed), 'smtp') > 0`;
    const self = (protocol) => X.go(UID, { protocol });
    const events = (vars) => X.go("sg-tactical-sign-in-logs", { outcome: "Legacy", clientapp: "All", upn: "All", country: "All", ...vars });
    return [
      L.row("Legacy authentication"),
      L.stat("Accounts Using Legacy Auth", `SELECT COUNT(DISTINCT UserPrincipalName) AS value FROM ${LEG}`, { w: 6, steps: [[null, C.green], [1, C.red]], drill: self("All") }),
      L.stat("Legacy Sign-Ins (window)", `SELECT COUNT(*) AS value FROM ${LEG}`, { w: 6, color: C.orange, drill: events({}) }),
      L.stat("Distinct Protocols", `SELECT COUNT(DISTINCT ClientAppUsed) AS value FROM ${LEG}`, { w: 6, color: C.cyan, drill: self("All") }),
      L.stat("Total Sign-Ins Analyzed", `SELECT COUNT(*) AS value FROM ${BASE}`, { w: 6, color: C.grey,
        drill: X.go("sg-tactical-sign-in-logs", { outcome: "All", clientapp: "All", upn: "All", country: "All" }) }),
      L.bar("Legacy sign-ins by protocol", `SELECT ClientAppUsed AS "Protocol", COUNT(*) AS "Sign-ins", COUNT(DISTINCT UserPrincipalName) AS "Accounts"
        FROM ${LEG} GROUP BY 1 ORDER BY 2 DESC`,
        { w: 8, h: 10, horizontal: true, colors: { "Sign-ins": C.orange, Accounts: C.red }, drill: [{ title: "Filter the grid to this protocol", url: self("${__data.fields.Protocol:percentencode}") }] }),
      L.table("Legacy sign-ins by account and protocol (Protocol = $protocol)", `SELECT UserPrincipalName AS "UPN", ClientAppUsed AS "Client App / Protocol", COUNT(*) AS "Sign-Ins",
          SUM(${X.IS_FAILED}) AS "Failures", ${X.dt("MAX(CreatedDateTime)")} AS "Last Seen"
        FROM ${LEG} AND (\${protocol:sqlstring} = 'All' OR ClientAppUsed = \${protocol:sqlstring})
        GROUP BY UserPrincipalName, ClientAppUsed ORDER BY 3 DESC`,
        { w: 16, h: 10, noValue: "No legacy-auth sign-ins found in the synced window.",
          desc: "Grouped by account and client-app/protocol. A high sign-in count indicates active reliance. Click the count to see the individual sign-ins.",
          cols: { UPN: { width: 300, ...X.userLink() }, "Client App / Protocol": { width: 200, link: self("${__value.raw:percentencode}"), linkTitle: "Filter by protocol" },
            "Sign-Ins": { link: events({ upn: "${__data.fields.UPN:percentencode}", clientapp: "${__data.fields[\"Client App / Protocol\"]:percentencode}" }), linkTitle: "Show these sign-ins" },
            Failures: { steps: [[null, C.grey], [1, C.red]] } } }),
      L.row("SMTP AUTH detail"),
      L.text("", "SMTP Authenticated sign-ins are listed separately because SMTP AUTH bypasses MFA in Exchange Online, even for MFA-registered accounts. Microsoft began disabling SMTP AUTH by default for new tenants in 2023 — verify per-mailbox SMTP AUTH is disabled for every account here that does not require it (see **SMTP Activity** for the risk-rated inventory).", { w: 12, h: 4 }),
      L.stat("SMTP AUTH Sign-Ins", `SELECT COUNT(*) AS value FROM ${SMTP}`, { w: 6, h: 4, steps: [[null, C.green], [1, C.red]], drill: events({ clientapp: "smtp" }) }),
      L.stat("Distinct Accounts", `SELECT COUNT(DISTINCT UserPrincipalName) AS value FROM ${SMTP}`, { w: 6, h: 4, steps: [[null, C.green], [1, C.orange]],
        drill: X.go("sg-tactical-smtp-activity", { risk: "All" }) })
    ];
  }
};
