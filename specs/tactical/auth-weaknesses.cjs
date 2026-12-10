// Mirrors /tactical/auth-weaknesses (Tactical/AuthWeaknesses.razor, SAW NR-6): phone/SMS-only MFA users (slide 36) + legacy-auth sign-ins (slide 35).
const UID = "sg-tactical-auth-weaknesses";
// IsPhoneOnly(): MethodsRegistered JSON array is non-empty and EVERY method contains sms|phone|mobile|voice (case-insensitive).
const PHONE = "(instr(lower(j.value), 'sms') > 0 OR instr(lower(j.value), 'phone') > 0 OR instr(lower(j.value), 'mobile') > 0 OR instr(lower(j.value), 'voice') > 0)";
const REG = `MfaRegistrations m WHERE m.ClientName = \${client:sqlstring} AND m.IsMfaRegistered = 1`;
const SMS_ONLY = `${REG} AND json_valid(m.MethodsRegistered)
  AND EXISTS (SELECT 1 FROM json_each(m.MethodsRegistered) j WHERE trim(COALESCE(j.value, '')) <> '')
  AND NOT EXISTS (SELECT 1 FROM json_each(m.MethodsRegistered) j WHERE trim(COALESCE(j.value, '')) <> '' AND NOT ${PHONE})`;

module.exports = {
  route: "/tactical/auth-weaknesses",
  uid: UID,
  title: "Auth Weaknesses",
  desc: "Legacy authentication and SMS-only MFA: users whose only registered methods are phone-based (push them to Microsoft Authenticator or passwordless) and accounts signing in with legacy/basic-auth protocols.",
  note: "legacy sign-ins follow the time picker (default 7 days = the synced sign-in window); click a KPI for the items, a UPN for the user detail",
  time: { from: "now-7d", to: "now" },
  vars: [{ name: "domain", label: "Domain", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const LEG = `${X.SIGNINS} AND ClientAppUsed IS NOT NULL AND UserPrincipalName IS NOT NULL AND ${X.IS_LEGACY}`;
    const self = (domain = "All") => X.go(UID, { domain });
    const legacy = X.go("sg-tactical-legacy-auth-signins", { protocol: "All" });
    return [
      L.row("Key metrics"),
      L.stat("Phone/SMS-Only Users", `SELECT COUNT(*) AS value FROM ${SMS_ONLY}`, { w: 6, steps: [[null, C.green], [1, C.orange]], drill: self() }),
      L.stat("of registered users", `SELECT 100.0 * (SELECT COUNT(*) FROM ${SMS_ONLY}) / NULLIF((SELECT COUNT(*) FROM ${REG}), 0) AS value`,
        { w: 6, unit: "percent", decimals: 1, color: C.cyan, noValue: "0%", drill: self(), desc: "Share of MFA-registered users whose only methods are phone-based." }),
      L.stat("Accounts Using Legacy Auth", `SELECT COUNT(DISTINCT UserPrincipalName) AS value FROM ${LEG}`, { w: 6, steps: [[null, C.green], [1, C.red]], drill: legacy }),
      L.stat("Legacy Sign-Ins (window)", `SELECT COUNT(*) AS value FROM ${LEG}`, { w: 6, color: C.orange,
        drill: X.go("sg-tactical-sign-in-logs", { outcome: "Legacy", clientapp: "All", upn: "All", country: "All" }) }),
      L.row("Phone/SMS-only users"),
      L.bar("Phone/SMS-only users by domain", `SELECT ${X.upnDomain("m.UserPrincipalName")} AS "Domain", COUNT(*) AS "Users" FROM ${SMS_ONLY} GROUP BY 1 ORDER BY 2 DESC LIMIT 15`,
        { w: 8, h: 11, horizontal: true, color: C.orange, drill: [{ title: "Filter the list to this domain", url: self("${__data.fields.Domain:percentencode}") }] }),
      L.table("Phone/SMS-Only Users (Domain = $domain)", `SELECT COALESCE(m.UserDisplayName, '') AS "Name", m.UserPrincipalName AS "UPN", ${X.upnDomain("m.UserPrincipalName")} AS "Domain",
          COALESCE(m.DefaultMfaMethod, '') AS "Default Method", (SELECT group_concat(j.value, ', ') FROM json_each(m.MethodsRegistered) j) AS "Methods Registered",
          CASE WHEN m.IsAdmin = 1 THEN 'Yes' ELSE 'No' END AS "Admin"
        FROM ${SMS_ONLY} AND (\${domain:sqlstring} = 'All' OR ${X.upnDomain("m.UserPrincipalName")} = \${domain:sqlstring})
        ORDER BY 3, 1 COLLATE NOCASE`,
        { w: 16, h: 11, noValue: "✓ No phone/SMS-only users found.",
          desc: "Users whose only registered authentication methods are phone-based (SMS/voice/mobile). Heuristic: every registered method is phone-based.",
          cols: { UPN: { width: 300, ...X.userLink() }, "Methods Registered": { width: 260 }, Admin: { width: 70, badge: { Yes: C.red } } } }),
      L.row("Legacy authentication sign-ins"),
      L.table("Legacy Authentication Sign-Ins", `SELECT UserPrincipalName AS "UPN", ClientAppUsed AS "Client App / Protocol", COUNT(*) AS "Sign-Ins", ${X.dt("MAX(CreatedDateTime)")} AS "Last Seen"
        FROM ${LEG} GROUP BY UserPrincipalName, ClientAppUsed ORDER BY 3 DESC`,
        { w: 24, h: 12, noValue: "✓ No legacy-auth sign-ins in the synced window.",
          desc: "Sign-ins using legacy/basic-auth protocols (IMAP, POP, SMTP, MAPI, ActiveSync, 'Other clients'). Disable per account or block via CA.",
          cols: { UPN: { width: 320, ...X.userLink() }, "Client App / Protocol": { width: 220, link: X.go("sg-tactical-legacy-auth-signins", { protocol: "${__value.raw:percentencode}" }), linkTitle: "Legacy auth by protocol" },
            "Sign-Ins": { link: X.go("sg-tactical-sign-in-logs", { outcome: "Legacy", upn: "${__data.fields.UPN:percentencode}", clientapp: "${__data.fields[\"Client App / Protocol\"]:percentencode}", country: "All" }), linkTitle: "Show these sign-ins" } } })
    ];
  }
};
