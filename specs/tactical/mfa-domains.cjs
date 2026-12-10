// Mirrors /tactical/mfa-domains (Tactical/MfaDomains.razor): MfaRegistrations grouped by mail domain (Users.MailDomainSuffix, else the UPN domain).
const UID = "sg-tactical-mfa-domains";
// Domain resolution as the razor page: Users.MailDomainSuffix (or the user's UPN domain) when the UPN is a known user, else the MFA row's UPN domain.
const R = (X) => `(SELECT m.*, COALESCE(NULLIF(COALESCE(u.MailDomainSuffix, CASE WHEN u.UserPrincipalName IS NOT NULL THEN ${X.upnDomain("u.UserPrincipalName")} END), ''),
      ${X.upnDomain("m.UserPrincipalName")}) AS Domain
    FROM MfaRegistrations m
    LEFT JOIN (SELECT UserPrincipalName, MailDomainSuffix FROM Users WHERE ClientName = \${client:sqlstring} GROUP BY UserPrincipalName) u ON u.UserPrincipalName = m.UserPrincipalName
    WHERE m.ClientName = \${client:sqlstring})`;
const D = (X) => `(SELECT Domain, COUNT(*) AS Total, COUNT(CASE WHEN IsMfaCapable=1 THEN 1 END) AS Capable,
    COUNT(CASE WHEN IsMfaCapable=0 THEN 1 END) AS NotCapable,
    COUNT(CASE WHEN IsMfaCapable IS NULL OR IsMfaCapable NOT IN (0,1) THEN 1 END) AS UnknownCapable,
    SUM(IsMfaRegistered = 1) AS Registered, SUM(IsPasswordlessCapable = 1) AS Passwordless,
    CASE WHEN COUNT(CASE WHEN IsMfaCapable IN (0,1) THEN 1 END)=0 THEN NULL
      ELSE 100.0 * COUNT(CASE WHEN IsMfaCapable=1 THEN 1 END) / COUNT(*) END AS Pct FROM ${R(X)} GROUP BY Domain)`;
const UPN_LINK = `CASE WHEN UserPrincipalName IS NOT NULL AND TRIM(UserPrincipalName)<>''
  AND LOWER(TRIM(UserPrincipalName))<>'all' THEN UserPrincipalName END`;

module.exports = {
  route: "/tactical/mfa-domains",
  uid: UID,
  title: "MFA by Domain",
  desc: "MFA-capable coverage per mail domain (MfaRegistrations joined to Users for the mail domain). Bars: ≥80% low risk, ≥50% medium, else critical.",
  note: "Capability percentages use observed registration records, including unknown states in the denominator. Unknown capability is not explicitly not capable.",
  vars: [
    { name: "domain", label: "Domain", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "domainKey", label: "Exact recorded domain (or All)", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "mfa", label: "MFA", type: "custom", query: "All,Capable,Not capable,Unknown",
      options: ["All", "Capable", "Not capable", "Unknown"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 },
    { name: "low", label: "Only domains < 80%", type: "custom", query: "No,Yes",
      options: ["No", "Yes"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "No", value: "No" }, hide: 0 }
  ],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const go = (v) => X.go(UID, { domain: "All", domainKey: "All", mfa: "All", low: "No", ...v });
    const steps = [[null, "#E02020"], [50, C.orange], [80, "#4CAF50"]];
    return [
      L.row("Coverage"),
      L.stat("Total Users", `SELECT COUNT(*) AS value FROM MfaRegistrations WHERE ClientName = \${client:sqlstring}`,
        { w: 6, color: C.blue, drill: go({}), desc: "Observed MFA registration records, not deduplicated users or the whole tenant." }),
      L.stat("Mail Domains", `SELECT COUNT(*) AS value FROM ${D(X)}`, { w: 6, color: C.cyan, drill: go({}) }),
      L.stat("Overall MFA Capable", `SELECT CASE WHEN COUNT(*)=0 OR COUNT(CASE WHEN IsMfaCapable IN (0,1) THEN 1 END)=0 THEN NULL
          ELSE 100.0 * COUNT(CASE WHEN IsMfaCapable=1 THEN 1 END) / COUNT(*) END AS value
        FROM MfaRegistrations WHERE ClientName = \${client:sqlstring}`,
        { w: 6, unit: "percent", decimals: 0, steps: [[null, C.red], [80, C.green]], noValue: "No known capability states",
          desc: "MFA-capable records divided by all observed registration records, including unknown capability; not tenant-wide coverage.",
          drill: [{ title: "Explicitly not MFA capable", url: go({ mfa: "Not capable" }) }, { title: "MFA-capable records", url: go({ mfa: "Capable" }) },
            { title: "Unknown capability", url: go({ mfa: "Unknown" }) }] }),
      L.stat("Domains < 80% MFA", `SELECT CASE WHEN COUNT(*)=0 OR COUNT(Pct)=0 THEN NULL
          ELSE COUNT(CASE WHEN Pct<80 THEN 1 END) END AS value FROM ${D(X)}`,
        { w: 6, color: C.orange, noValue: "No comparable domains", drill: go({ low: "Yes" }) }),
      L.row("By domain"),
      L.bargauge("MFA Capable % by Domain (Top 10 by users)", `SELECT Domain || ' (' || Total || ')' AS "Domain", Pct AS "MFA %" FROM ${D(X)} ORDER BY Total DESC LIMIT 10`,
        { w: 10, h: 12, max: 100, unit: "percent", decimals: 0, steps, drill: go({ mfa: "Not capable" }),
          drillTitle: "All explicitly not-capable records (not this domain)",
          desc: "The bar link is client-wide. Use the domain summary table to select an exact recorded domain." }),
      L.table("Domain MFA Summary", `SELECT Domain AS "Mail Domain",json_array(Domain) AS "Domain key", Total AS "Users", Capable AS "MFA Capable", ROUND(Pct, 0) AS "MFA %",
          Registered AS "Registered", Passwordless AS "Passwordless", NotCapable AS "Not Capable",UnknownCapable AS "Unknown Capability"
        FROM ${D(X)} WHERE (\${low:sqlstring} = 'No' OR Pct < 80) ORDER BY Total DESC`,
        { w: 14, h: 12, desc: "Counts are registration records. Unknown capability is not included in the explicitly not-capable count.",
          cols: { "Mail Domain": { width: 220, link: go({ domainKey: '${__data.fields["Domain key"]:percentencode}' }), linkTitle: "List this recorded domain's users" },
          "Domain key": { hidden: true },
          "MFA %": { width: 150, unit: "percent", gauge: [0, 100], gaugeSteps: steps },
          "Not Capable": { steps: [[null, C.grey], [1, C.red]], link: go({ domainKey: '${__data.fields["Domain key"]:percentencode}', mfa: "Not capable" }), linkTitle: "Explicitly not MFA capable" },
          "Unknown Capability": { link: go({ domainKey: '${__data.fields["Domain key"]:percentencode}', mfa: "Unknown" }), linkTitle: "Unknown MFA capability" } } }),
      L.row("Users (Domain = $domain, MFA = $mfa)"),
      L.table("Users", `SELECT UserDisplayName AS "Name", UserPrincipalName AS "UPN", ${UPN_LINK} AS "UPN for link", Domain AS "Mail Domain",
          CASE WHEN IsMfaCapable = 1 THEN 'Yes' WHEN IsMfaCapable = 0 THEN 'No' ELSE 'Unknown' END AS "MFA Capable", CASE WHEN IsMfaRegistered = 1 THEN 'Yes' WHEN IsMfaRegistered = 0 THEN 'No' ELSE 'Unknown' END AS "Registered",
          CASE WHEN IsPasswordlessCapable = 1 THEN 'Yes' WHEN IsPasswordlessCapable = 0 THEN 'No' ELSE 'Unknown' END AS "Passwordless", CASE WHEN IsAdmin = 1 THEN 'Yes' WHEN IsAdmin = 0 THEN 'No' ELSE 'Unknown' END AS "Admin",
          replace(replace(replace(MethodsRegistered, '[', ''), ']', ''), '"', '') AS "Methods Registered"
        FROM ${R(X)} WHERE (\${domain:sqlstring} = 'All' OR Domain = \${domain:sqlstring})
          AND (\${domainKey:sqlstring} = 'All' OR json_array(Domain) = \${domainKey:sqlstring})
          AND (\${mfa:sqlstring} = 'All' OR (\${mfa:sqlstring} = 'Capable' AND IsMfaCapable = 1)
            OR (\${mfa:sqlstring} = 'Not capable' AND IsMfaCapable = 0)
            OR (\${mfa:sqlstring} = 'Unknown' AND (IsMfaCapable IS NULL OR IsMfaCapable NOT IN (0,1))))
          AND (\${low:sqlstring} = 'No' OR Domain IN (SELECT Domain FROM ${D(X)} WHERE Pct < 80))
        ORDER BY IsAdmin DESC, IsMfaCapable, UserDisplayName COLLATE NOCASE`,
        { w: 24, h: 16, noValue: "No MFA domain data yet — run a Full Sync from Settings to populate the Tactical dashboard.",
          cols: { UPN: { width: 280, ...X.userLink("UPN for link") }, "UPN for link": { hidden: true }, "MFA Capable": { width: 110, badge: { Yes: C.green, No: C.red, Unknown: C.grey } },
            Registered: { width: 100, color: { Yes: C.green, No: C.red } }, Admin: { width: 80, color: { Yes: C.orange } }, "Methods Registered": { width: 420 } } }),
      L.row("Remediation: admins without MFA"),
      L.stat("Admins Without MFA", `SELECT CASE WHEN COUNT(*)=0 THEN NULL ELSE COUNT(CASE WHEN IsAdmin=1 AND IsMfaRegistered=0 THEN 1 END) END AS value
        FROM MfaRegistrations WHERE ClientName = \${client:sqlstring}`,
        { w: 4, h: 8, steps: [[null, C.green], [1, C.red]], noValue: "Not collected", drill: [
          { title: "Current unregistered admin records", url: L.dash("sg-reports-mfa-scorecard", { evidenceTable: "MfaRegistrations", record: "All", mfaPopulation: "AdminWithoutMfa" }) },
          { title: "Recorded admin changes", url: L.dash("sg-changes", { since: "previous", tracked: "AdminsNoMfa", change: "All" }) }],
          desc: "Explicitly unregistered admin records; unknown registration states are separate in the MFA scorecard. Daily snapshot counts may differ by capture time." }),
      L.table("Admins without MFA (fix first)", `SELECT UserDisplayName AS "Name", UserPrincipalName AS "UPN", ${UPN_LINK} AS "UPN for link", ${X.upnDomain("UserPrincipalName")} AS "Domain",
          CASE WHEN IsMfaCapable = 1 THEN 'Yes' WHEN IsMfaCapable = 0 THEN 'No' ELSE 'Unknown' END AS "MFA Capable", CASE WHEN IsSsprRegistered = 1 THEN 'Yes' WHEN IsSsprRegistered = 0 THEN 'No' ELSE 'Unknown' END AS "SSPR Registered",
          replace(replace(replace(MethodsRegistered, '[', ''), ']', ''), '"', '') AS "Methods Registered"
        FROM MfaRegistrations WHERE ClientName = \${client:sqlstring} AND IsAdmin = 1 AND IsMfaRegistered = 0 ORDER BY UserDisplayName COLLATE NOCASE`,
        { w: 12, h: 8, noValue: "No explicitly unregistered admins observed; check collection status and unknowns.", cols: { UPN: { width: 300, ...X.userLink("UPN for link") }, "UPN for link": { hidden: true } } }),
      L.table("Changes since previous snapshot (admins without MFA)", `WITH d AS (SELECT DISTINCT Day FROM HistAdminsNoMfa WHERE ClientName = \${client:sqlstring} ORDER BY Day DESC LIMIT 2),
          cur AS (SELECT * FROM HistAdminsNoMfa WHERE ClientName = \${client:sqlstring} AND Day = (SELECT MAX(Day) FROM d)),
          prev AS (SELECT * FROM HistAdminsNoMfa WHERE ClientName = \${client:sqlstring} AND Day = (SELECT MIN(Day) FROM d) AND (SELECT COUNT(*) FROM d) = 2)
        SELECT 'New' AS "Change", UserPrincipalName AS "UPN", UserDisplayName AS "Name", Day AS "Seen" FROM cur WHERE EXISTS (SELECT 1 FROM prev) AND UserPrincipalName NOT IN (SELECT UserPrincipalName FROM prev)
        UNION ALL SELECT 'Resolved', UserPrincipalName, UserDisplayName, Day FROM prev WHERE UserPrincipalName NOT IN (SELECT UserPrincipalName FROM cur)`,
        { w: 8, h: 8, noValue: "No change since the previous snapshot (history starts 2026-11-21)",
          desc: "Diff of HistAdminsNoMfa between the two most recent recorded days.",
          cols: { Change: { width: 90, badge: { New: C.red, Resolved: C.green } }, UPN: { width: 260, ...X.userLink() } } })
    ];
  }
};
