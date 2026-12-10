// Mirrors /tactical/service-accounts (Tactical/ServiceAccounts.razor, BLK-21): likely service accounts among non-guest users, scored by
// naming (+3), no MFA, no manager, no org (department/job title), no licence, non-employee type (+1 each); candidates score >= 3.
const UID = "sg-tactical-service-accounts";

module.exports = {
  route: "/tactical/service-accounts",
  uid: UID,
  title: "Service Accounts",
  desc: "Service-account inventory & disposition: accounts classified as likely non-human via naming patterns (svc/sql/backup/sync/api…) and behavioural signals (no MFA, no manager/department, no licence, non-employee). Disable = enabled but dormant 180+ days; Harden = active without MFA; Keep = active with MFA.",
  note: "heuristic suggestions — confirm against the CMDB before acting; click a KPI or disposition bar to filter the candidates (variables Disposition / Confidence / MFA)",
  vars: [
    { name: "disposition", label: "Disposition", type: "custom", query: "All,Disable,Harden,Keep",
      options: ["All", "Disable", "Harden", "Keep"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 },
    { name: "confidence", label: "Confidence", type: "custom", query: "All,High,Medium",
      options: ["All", "High", "Medium"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 },
    { name: "mfa", label: "MFA", type: "custom", query: "All,Yes,No",
      options: ["All", "Yes", "No"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 }
  ],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const blank = (c) => `COALESCE(trim(${c}), '') = ''`;
    const CAND = `WITH mfa AS (SELECT DISTINCT lower(UserPrincipalName) AS k FROM MfaRegistrations WHERE ClientName = \${client:sqlstring} AND IsMfaRegistered = 1),
      f AS (SELECT DisplayName, UserPrincipalName, AccountEnabled, LastSignInDateTime,
          CASE WHEN ${X.isServiceName("UserPrincipalName")} OR ${X.isServiceName("DisplayName")} THEN 1 ELSE 0 END AS naming,
          CASE WHEN lower(UserPrincipalName) IN (SELECT k FROM mfa) THEN 1 ELSE 0 END AS hasMfa,
          CASE WHEN ${blank("ManagerUpn")} AND ${blank("ManagerDisplayName")} THEN 1 ELSE 0 END AS noManager,
          CASE WHEN ${blank("Department")} AND ${blank("JobTitle")} THEN 1 ELSE 0 END AS noOrg,
          CASE WHEN ${blank("AssignedLicenses")} OR AssignedLicenses = '[]' THEN 1 ELSE 0 END AS noLicense,
          CASE WHEN NOT ${blank("EmployeeType")} AND lower(EmployeeType) <> 'employee' THEN 1 ELSE 0 END AS notEmployee
        FROM Users WHERE ClientName = \${client:sqlstring} AND lower(COALESCE(UserType, '')) <> 'guest'),
      s AS (SELECT f.*, 3 * naming + (1 - hasMfa) + noManager + noOrg + noLicense + notEmployee AS Score FROM f),
      cand AS (SELECT s.*, CASE WHEN Score >= 5 THEN 'High' ELSE 'Medium' END AS Confidence,
          CASE WHEN AccountEnabled = 1 AND (LastSignInDateTime IS NULL OR julianday(LastSignInDateTime) < julianday('now', '-180 days')) THEN 'Disable'
               WHEN hasMfa = 0 THEN 'Harden' ELSE 'Keep' END AS Disposition,
          rtrim(CASE WHEN naming = 1 THEN 'naming, ' ELSE '' END || CASE WHEN hasMfa = 0 THEN 'no-mfa, ' ELSE '' END || CASE WHEN noManager = 1 THEN 'no-manager, ' ELSE '' END
            || CASE WHEN noOrg = 1 THEN 'no-org, ' ELSE '' END || CASE WHEN noLicense = 1 THEN 'no-license, ' ELSE '' END || CASE WHEN notEmployee = 1 THEN 'non-employee, ' ELSE '' END, ', ') AS Signals
        FROM s WHERE Score >= 3)`;
    const go = (v) => X.go(UID, { disposition: "All", confidence: "All", mfa: "All", ...v });
    const dispColors = { Disable: C.red, Harden: C.orange, Keep: C.green };
    return [
      L.row("Key metrics"),
      L.stat("Likely Service Accounts", `${CAND} SELECT COUNT(*) AS value FROM cand`, { w: 6, color: C.blue, drill: go({}) }),
      L.stat("High Confidence", `${CAND} SELECT COUNT(*) AS value FROM cand WHERE Confidence = 'High'`, { w: 6, steps: [[null, C.green], [1, C.orange]], drill: go({ confidence: "High" }) }),
      L.stat("Without MFA", `${CAND} SELECT COUNT(*) AS value FROM cand WHERE hasMfa = 0`, { w: 6, steps: [[null, C.green], [1, C.red]], drill: go({ mfa: "No" }) }),
      L.stat("Dormant (>180 d)", `${CAND} SELECT COUNT(*) AS value FROM cand WHERE Disposition = 'Disable'`, { w: 6, steps: [[null, C.green], [1, C.orange]], drill: go({ disposition: "Disable" }) }),
      L.row("Suggested disposition"),
      L.bar("Suggested Disposition", `${CAND} SELECT 'Accounts' AS "Disposition", SUM(Disposition = 'Disable') AS "Disable", SUM(Disposition = 'Harden') AS "Harden", SUM(Disposition = 'Keep') AS "Keep" FROM cand`,
        { w: 12, h: 8, horizontal: true, colors: dispColors, showValue: "always",
          drill: [{ title: "List Disable candidates", url: go({ disposition: "Disable" }) }, { title: "List Harden candidates", url: go({ disposition: "Harden" }) },
            { title: "List Keep candidates", url: go({ disposition: "Keep" }) }] }),
      L.text("Disposition rules", "**Disable** = enabled but no sign-in in 180+ days (dormant — reclaim & reduce attack surface).  \n**Harden** = active but no MFA registered (move to a managed identity / enforce phishing-resistant auth + Conditional Access).  \n**Keep** = active with MFA registered.  \nConfidence: **High** = score ≥ 5, **Medium** = 3–4 (naming hit = 3; each behavioural signal = 1). Heuristic suggestions — confirm against your CMDB before acting.", { w: 12, h: 8 }),
      L.row("Service-account candidates (Disposition = $disposition, Confidence = $confidence, MFA = $mfa)"),
      L.table("Service-Account Candidates", `${CAND} SELECT DisplayName AS "Name", UserPrincipalName AS "UPN", Confidence, Score, Signals,
          CASE hasMfa WHEN 1 THEN 'Yes' ELSE 'No' END AS "MFA", CASE AccountEnabled WHEN 1 THEN 'Yes' WHEN 0 THEN 'No' ELSE '—' END AS "Enabled",
          ${X.dt("LastSignInDateTime", 10)} AS "Last Sign-In", Disposition
        FROM cand WHERE (\${disposition:sqlstring} = 'All' OR Disposition = \${disposition:sqlstring})
          AND (\${confidence:sqlstring} = 'All' OR Confidence = \${confidence:sqlstring})
          AND (\${mfa:sqlstring} = 'All' OR (\${mfa:sqlstring} = 'Yes') = (hasMfa = 1))
        ORDER BY Score DESC, DisplayName COLLATE NOCASE`,
        { w: 24, h: 16, noValue: "✓ No likely service accounts detected.",
          cols: { Name: { width: 220 }, UPN: { width: 300, ...X.userLink() }, Confidence: { width: 100, badge: { High: C.orange, Medium: C.blue } }, Signals: { width: 300 },
            MFA: { width: 70, badge: { Yes: C.green, No: C.red } }, Disposition: { width: 110, badge: dispColors } } })
    ];
  }
};
