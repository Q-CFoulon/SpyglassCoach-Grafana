// Canonical user detail dashboard (drill-down target sg-tactical-user, variable upn). Not an app page: it gathers everything Spyglass holds about one
// account — Users, MfaRegistrations, SignInLogs, RiskyUsers / RiskDetections / RiskySignIns, PimRoleAssignments, LicenseAssignments, DirectoryAudits.
const UID = "sg-tactical-user";

module.exports = {
  route: "/tactical/user",
  uid: UID,
  title: "User Detail",
  desc: "Everything Spyglass knows about one account: profile, MFA registration, sign-ins, identity risk, privileged roles, licences and directory changes. Opened from any UPN link; type a UPN in the User box (All = every user, lists capped).",
  note: "UPN match is case-insensitive; sign-in panels follow the time picker (default 30 days)",
  time: { from: "now-30d", to: "now" },
  vars: [{ name: "upn", label: "User (UPN)", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C, SEV } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const U = "(${upn:sqlstring} = 'All' OR (TRIM(${upn:sqlstring}) <> '' AND lower(UserPrincipalName) = lower(${upn:sqlstring})))";
    const S = `${X.SIGNINS} AND ${U}`;
    const logs = (o) => X.go("sg-tactical-sign-in-logs", { outcome: o, clientapp: "All", upn: "${upn:percentencode}", country: "All", failurekey: "All" });
    const riskColors = { high: C.red, medium: C.orange, low: C.amber, none: C.grey, hidden: C.grey };
    const self = "${__value.raw:percentencode}";
    return [
      L.row("Profile"),
      L.table("Account", `SELECT DisplayName AS "Name", UserPrincipalName AS "UPN", UserType AS "Type", CASE WHEN AccountEnabled = 1 THEN 'Enabled' ELSE 'Disabled' END AS "State",
          CASE WHEN OnPremisesSyncEnabled = 1 THEN 'Synced' ELSE 'Cloud' END AS "Provenance", Department, JobTitle AS "Job Title", CompanyName AS "Company",
          COALESCE(ManagerDisplayName, ManagerUpn) AS "Manager", EmployeeType AS "Employee Type", City, Country, Mail,
          CASE WHEN COALESCE(trim(AssignedLicenses), '') NOT IN ('', '[]') THEN 'Yes' ELSE 'No' END AS "Licensed",
          ${X.dt("CreatedDateTime", 10)} AS "Created", ${X.dt("LastSignInDateTime")} AS "Last Interactive", ${X.dt("LastNonInteractiveSignInDateTime")} AS "Last Non-Interactive",
          ${X.dt("LastPasswordChangeDateTime", 10)} AS "Password Changed", ExternalUserState AS "Guest Invite State"
        FROM Users WHERE ClientName = \${client:sqlstring} AND ${U} ORDER BY DisplayName COLLATE NOCASE LIMIT 500`,
        { w: 24, h: 6, noValue: "No Entra user with this UPN for the selected client",
          desc: "With User = All this lists users (first 500): click a UPN to open that user.",
          cols: { Name: { width: 180 }, UPN: { width: 260, link: L.dash(UID, { upn: self }), linkTitle: "Open this user" }, State: { width: 90, badge: { Enabled: C.green, Disabled: C.red } } } }),
      L.row("Sign-ins (time range)"),
      L.stat("Sign-ins", `SELECT COUNT(*) AS value FROM ${S}`, { w: 4, color: C.blue, drill: logs("All") }),
      L.stat("Failed", `SELECT COUNT(*) AS value FROM ${S} AND ${X.IS_FAILED}`, { w: 4, steps: [[null, C.green], [1, C.red]], drill: logs("Failed") }),
      L.stat("Risky (medium/high)", `SELECT COUNT(*) AS value FROM ${S} AND ${X.IS_RISKY}`, { w: 4, steps: [[null, C.green], [1, C.orange]], drill: logs("Risky") }),
      L.stat("CA Blocked", `SELECT COUNT(*) AS value FROM ${S} AND ${X.IS_CA_BLOCKED}`, { w: 4, steps: [[null, C.green], [1, C.orange]], drill: logs("CA Blocked") }),
      L.stat("Legacy-auth sign-ins", `SELECT COUNT(*) AS value FROM ${S} AND ClientAppUsed IS NOT NULL AND ${X.IS_LEGACY}`, { w: 4, steps: [[null, C.green], [1, C.red]], drill: logs("Legacy") }),
      L.stat("Countries", `SELECT COUNT(DISTINCT CountryOrRegion) AS value FROM ${S} AND COALESCE(CountryOrRegion, '') <> ''`, { w: 4, color: C.cyan, drill: logs("All") }),
      L.table("Sign-ins (newest 200)", `SELECT ${X.dt("CreatedDateTime")} AS "When", UserPrincipalName AS "User", AppDisplayName AS "Application", ClientAppUsed AS "Client App", IpAddress AS "IP",
          CountryOrRegion AS "Country", City, CASE WHEN ${X.IS_FAILED} THEN 'Error ' || StatusErrorCode ELSE 'Success' END AS "Status", StatusFailureReason AS "Failure Reason",
          ConditionalAccessStatus AS "Conditional Access", RiskLevel AS "Risk", CASE IsInteractive WHEN 1 THEN 'Yes' ELSE 'No' END AS "Interactive"
        FROM ${S} ORDER BY CreatedDateTime DESC LIMIT 200`,
        { w: 24, h: 10, noValue: "No sign-ins in the selected time range",
          cols: { User: { width: 240, link: L.dash(UID, { upn: self }), linkTitle: "Open this user" }, Status: { width: 110, color: { Success: C.green } },
            "Conditional Access": { badge: { success: C.green, failure: C.red, notApplied: C.grey } }, Risk: { width: 80, badge: riskColors } } }),
      L.row("MFA & identity risk"),
      L.table("MFA registration", `SELECT UserPrincipalName AS "UPN", CASE WHEN IsMfaRegistered = 1 THEN 'Yes' WHEN IsMfaRegistered = 0 THEN 'No' ELSE 'Unknown' END AS "MFA Registered",
          CASE WHEN IsMfaCapable = 1 THEN 'Yes' WHEN IsMfaCapable = 0 THEN 'No' ELSE 'Unknown' END AS "MFA Capable",
          CASE WHEN IsPasswordlessCapable = 1 THEN 'Yes' WHEN IsPasswordlessCapable = 0 THEN 'No' ELSE 'Unknown' END AS "Passwordless",
          CASE WHEN IsSsprRegistered = 1 THEN 'Yes' WHEN IsSsprRegistered = 0 THEN 'No' ELSE 'Unknown' END AS "SSPR",
          CASE WHEN IsAdmin = 1 THEN 'Yes' WHEN IsAdmin = 0 THEN 'No' ELSE 'Unknown' END AS "Admin", DefaultMfaMethod AS "Default Method",
          replace(replace(replace(MethodsRegistered, '[', ''), ']', ''), '"', '') AS "Methods Registered"
        FROM MfaRegistrations WHERE ClientName = \${client:sqlstring} AND ${U} ORDER BY IsAdmin DESC, IsMfaRegistered LIMIT 500`,
        { w: 12, h: 7, noValue: "No MFA registration record for this UPN",
          cols: { UPN: { width: 220, link: L.dash(UID, { upn: self }) }, "MFA Registered": { badge: { Yes: C.green, No: C.red, Unknown: C.grey } }, "MFA Capable": { color: { Yes: C.green, No: C.red, Unknown: C.grey } },
            Admin: { color: { Yes: C.orange, Unknown: C.grey } }, "Methods Registered": { width: 320 } } }),
      L.table("Identity risk (Entra ID Protection)", `SELECT UserPrincipalName AS "UPN", RiskLevel AS "Risk Level", RiskState AS "Risk State", RiskDetail AS "Detail",
          ${X.dt("RiskLastUpdatedDateTime")} AS "Last Updated"
        FROM RiskyUsers WHERE ClientName = \${client:sqlstring} AND ${U} AND COALESCE(IsDeleted, 0) = 0
        ORDER BY CASE lower(RiskLevel) WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END, RiskLastUpdatedDateTime DESC LIMIT 500`,
        { w: 12, h: 7, noValue: "Not flagged as a risky user",
          cols: { UPN: { width: 220, link: L.dash(UID, { upn: self }) }, "Risk Level": { badge: riskColors }, Detail: { width: 220 } } }),
      L.table("Risk detections", `SELECT ${X.dt("COALESCE(ActivityDateTime, DetectedDateTime)")} AS "When", UserPrincipalName AS "UPN", RiskEventType AS "Risk Event", RiskLevel AS "Level",
          RiskState AS "State", Source, IpAddress AS "IP", CountryOrRegion AS "Country", City
        FROM RiskDetections WHERE ClientName = \${client:sqlstring} AND ${U} ORDER BY COALESCE(ActivityDateTime, DetectedDateTime) DESC LIMIT 200`,
        { w: 12, h: 7, noValue: "No risk detections", cols: { UPN: { width: 200, link: L.dash(UID, { upn: self }) }, Level: { badge: riskColors } } }),
      L.table("Risky sign-ins (Identity Protection)", `SELECT ${X.dt("CreatedDateTime")} AS "When", UserPrincipalName AS "UPN", AppDisplayName AS "Application", IpAddress AS "IP",
          RiskLevel AS "Level", RiskState AS "State", RiskDetail AS "Detail", Status
        FROM RiskySignIns WHERE ClientName = \${client:sqlstring} AND ${U} ORDER BY CreatedDateTime DESC LIMIT 200`,
        { w: 12, h: 7, noValue: "No risky sign-ins", cols: { UPN: { width: 200, link: L.dash(UID, { upn: self }) }, Level: { badge: riskColors } } }),
      L.row("Access: privileged roles & licences"),
      L.table("Privileged role assignments (PIM)", `SELECT u.UserPrincipalName AS "UPN", p.RoleDisplayName AS "Role", p.AssignmentType AS "Assignment", p.MemberType AS "Member Type",
          ${X.dt("p.StartDateTime", 10)} AS "Start", COALESCE(${X.dt("p.EndDateTime", 10)}, 'permanent') AS "End"
        FROM PimRoleAssignments p JOIN Users u ON u.ClientName = p.ClientName AND u.EntraId = p.PrincipalId
        WHERE p.ClientName = \${client:sqlstring} AND (\${upn:sqlstring} = 'All' OR (TRIM(\${upn:sqlstring}) <> '' AND lower(u.UserPrincipalName) = lower(\${upn:sqlstring})))
        ORDER BY 1, 2 LIMIT 500`,
        { w: 12, h: 8, noValue: "No privileged role assignments",
          cols: { UPN: { width: 220, link: L.dash(UID, { upn: self }) }, Role: { width: 220 }, End: { color: { permanent: C.orange } } } }),
      L.table("Licences", `SELECT UserPrincipalName AS "UPN", COALESCE(SkuDisplayName, SkuId) AS "SKU", AssignmentPath AS "Assignment", State
        FROM LicenseAssignments WHERE ClientName = \${client:sqlstring} AND ${U} ORDER BY 1, 2 LIMIT 500`,
        { w: 12, h: 8, noValue: "No licences assigned",
          cols: { UPN: { width: 220, link: L.dash(UID, { upn: self }) },
            SKU: { width: 260, link: X.go("sg-tactical-licenses", { sku: "${__value.raw:percentencode}", path: "All" }), linkTitle: "Everyone with this SKU" } } }),
      L.row("Directory changes by or about this user"),
      L.table("Directory audit events (newest 200, initiated by the user or naming them as a target)", `SELECT ${X.dt("a.ActivityDateTime")} AS "When", a.ActivityDisplayName AS "Activity",
          a.Category, a.Result, CASE WHEN lower(a.InitiatedByUpn) = lower(\${upn:sqlstring}) THEN 'Initiated' ELSE 'Target' END AS "Role",
          COALESCE(a.InitiatedByUpn, a.InitiatedByDisplayName) AS "Initiated By", a.TargetResources AS "Targets"
        FROM DirectoryAudits a WHERE a.ClientName = \${client:sqlstring} AND (\${upn:sqlstring} = 'All' OR (TRIM(\${upn:sqlstring}) <> '' AND (lower(a.InitiatedByUpn) = lower(\${upn:sqlstring})
          OR instr(lower(a.TargetResources), lower(\${upn:sqlstring})) > 0
          OR a.TargetResources = (SELECT DisplayName FROM Users WHERE ClientName = \${client:sqlstring} AND lower(UserPrincipalName) = lower(\${upn:sqlstring}) LIMIT 1))))
        ORDER BY a.ActivityDateTime DESC LIMIT 200`,
        { w: 24, h: 10, noValue: "No directory audit events for this user",
          desc: "Matches the initiator UPN, the UPN inside the target list, or a target equal to the user's display name.",
          cols: { Activity: { width: 240 }, Result: { width: 90, badge: { success: C.green, failure: C.red } }, Role: { width: 90 }, Targets: { width: 360 } } })
    ];
  }
};
