// Mirrors /tactical/inactive-accounts (Tactical/InactiveAccounts.razor, SAW NR-7): inactive enabled members (>90 d without interactive sign-in),
// stale guests (>120 d), guests on personal e-mail domains, and inactive members by mail domain.
const UID = "sg-tactical-inactive-accounts";
const U = `Users WHERE ClientName = \${client:sqlstring}`;
// DomainOf(): MailDomainSuffix, else the domain of Mail (or UPN when Mail is empty), else '(unknown)'.
const DOMAIN = `COALESCE(NULLIF(MailDomainSuffix, ''), CASE WHEN instr(COALESCE(NULLIF(Mail, ''), UserPrincipalName), '@') > 0
    THEN substr(COALESCE(NULLIF(Mail, ''), UserPrincipalName), instr(COALESCE(NULLIF(Mail, ''), UserPrincipalName), '@') + 1) ELSE '(unknown)' END)`;
const INACTIVE_MEMBER = `lower(UserType) = 'member' AND AccountEnabled = 1 AND (LastSignInDateTime IS NULL OR julianday(LastSignInDateTime) < julianday('now', '-90 days'))`;
const GUEST = "lower(UserType) = 'guest'";
const STALE_GUEST = `${GUEST} AND (LastSignInDateTime IS NULL OR julianday(LastSignInDateTime) < julianday('now', '-120 days'))`;
const PERSONAL = ["gmail.com", "googlemail.com", "hotmail.com", "hotmail.co.uk", "outlook.com", "live.com", "live.ca", "aol.com", "icloud.com", "me.com",
  "yahoo.com", "yahoo.co.jp", "ymail.com", "proton.me", "protonmail.com", "bellsouth.net", "comcast.net", "msn.com", "gmx.com"];
const PERSONAL_GUEST = `${GUEST} AND lower(${DOMAIN}) IN (${PERSONAL.map((d) => `'${d}'`).join(", ")})`;

module.exports = {
  route: "/tactical/inactive-accounts",
  uid: UID,
  title: "Inactive Accounts",
  desc: "Inactive & stale account cleanup: enabled members with no interactive sign-in in 90+ days (disable/cleanup, licence reclaim), guests with no sign-in in 120+ days (expire/remove) and guests on consumer e-mail domains (higher exfiltration risk).",
  note: "each KPI's accounts are the table of the same name below; click a domain bar to filter the inactive-member list (variable Domain), a UPN for the user detail",
  vars: [{ name: "domain", label: "Domain", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const self = (domain = "All") => X.go(UID, { domain });
    const ROW = `DisplayName AS "Name", UserPrincipalName AS "UPN", ${DOMAIN} AS "Domain"`;
    const LAST = `${X.dt("LastSignInDateTime", 10)} AS "Last Sign-In", CAST(julianday('now') - julianday(LastSignInDateTime) AS INTEGER) AS "Days Inactive"`;
    const daysCol = (warn) => ({ steps: [[null, C.orange], [warn, C.red]] });
    return [
      L.row("Key metrics"),
      L.stat("Inactive Members (>90 d)", `SELECT COUNT(*) AS value FROM ${U} AND ${INACTIVE_MEMBER}`, { w: 6, steps: [[null, C.green], [1, C.orange]], drill: self(),
        desc: "Enabled member accounts with no interactive sign-in in 90+ days (never-signed-in included). Listed in 'Inactive Members'." }),
      L.stat("Total Guests", `SELECT COUNT(*) AS value FROM ${U} AND ${GUEST}`, { w: 6, color: C.blue, drill: X.go("sg-tactical-entra-account-report", { segment: "Guests" }) }),
      L.stat("Stale Guests (>120 d)", `SELECT COUNT(*) AS value FROM ${U} AND ${STALE_GUEST}`, { w: 6, steps: [[null, C.green], [1, C.orange]], drill: self() }),
      L.stat("Personal-Domain Guests", `SELECT COUNT(*) AS value FROM ${U} AND ${PERSONAL_GUEST}`, { w: 6, steps: [[null, C.green], [1, C.red]], drill: self() }),
      L.row("Inactive members"),
      L.bar("Inactive Members by Mail Domain (Top 10)", `SELECT ${DOMAIN} AS "Domain", COUNT(*) AS "Inactive members" FROM ${U} AND ${INACTIVE_MEMBER} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
        { w: 8, h: 12, horizontal: true, color: C.orange, legend: false, drill: [{ title: "Filter the inactive-member list to this domain", url: self("${__data.fields.Domain:percentencode}") }] }),
      L.table("Inactive Members (Domain = $domain)", `SELECT ${ROW}, CASE OnPremisesSyncEnabled WHEN 1 THEN 'Yes' WHEN 0 THEN 'No' ELSE '—' END AS "On-Prem Synced", ${LAST},
          CASE WHEN COALESCE(trim(AssignedLicenses), '') NOT IN ('', '[]') THEN 'Yes' ELSE 'No' END AS "Licensed"
        FROM ${U} AND ${INACTIVE_MEMBER} AND (\${domain:sqlstring} = 'All' OR ${DOMAIN} = \${domain:sqlstring})
        ORDER BY 3 COLLATE NOCASE, 1 COLLATE NOCASE`,
        { w: 16, h: 12, noValue: "✓ No inactive members.",
          desc: "Enabled member accounts with no interactive sign-in in 90+ days. Candidates for disable/cleanup (licence reclaim + attack-surface reduction). Empty 'Last Sign-In' = never signed in.",
          cols: { Name: { width: 200 }, UPN: { width: 280, ...X.userLink() }, "Days Inactive": daysCol(180), Licensed: { width: 80, color: { Yes: C.orange } } } }),
      L.row("Guests"),
      L.table("Stale Guests", `SELECT ${ROW}, ${LAST}, ExternalUserState AS "Invite State", ${X.dt("CreatedDateTime", 10)} AS "Created"
        FROM ${U} AND ${STALE_GUEST} ORDER BY 3 COLLATE NOCASE, 1 COLLATE NOCASE`,
        { w: 12, h: 12, noValue: "✓ No stale guests.", desc: "Guest accounts with no sign-in in 120+ days. Expire/remove per the guest-lifecycle policy.",
          cols: { UPN: { width: 260, ...X.userLink() }, "Days Inactive": daysCol(365) } }),
      L.table("High-Risk Guests — Personal Email Domains", `SELECT ${ROW}, ${LAST}
        FROM ${U} AND ${PERSONAL_GUEST} ORDER BY 3 COLLATE NOCASE, 1 COLLATE NOCASE`,
        { w: 12, h: 12, noValue: "✓ No personal-domain guests.",
          desc: "Guests invited on consumer e-mail domains (gmail, hotmail, outlook, aol, icloud, yahoo, …): higher data-exfiltration risk — consider blocking personal domains via tenant sharing settings.",
          cols: { UPN: { width: 260, ...X.userLink() }, Domain: { width: 120, color: Object.fromEntries(PERSONAL.map((d) => [d, C.red])) } } })
    ];
  }
};
