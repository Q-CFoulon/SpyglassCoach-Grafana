const CL = "${client:sqlstring}";
const FOCUS = "${identityFocus:sqlstring}";
const IDENTITY = "${identity:sqlstring}";
const USABLE_UPN = column => `${column} IS NOT NULL AND TRIM(${column})<>'' AND LOWER(TRIM(${column}))<>'all'`;
const ROSTER = `WITH user_keys AS (
    SELECT LOWER(UserPrincipalName) AS UPNKey,MAX(UserPrincipalName) AS UPN,MAX(DisplayName) AS Name,MAX(EntraId) AS EntraId
    FROM Users WHERE ClientName=${CL} AND ${USABLE_UPN("UserPrincipalName")}
    GROUP BY LOWER(UserPrincipalName) HAVING COUNT(*)=1),
  id_keys AS (
    SELECT LOWER(EntraId) AS IdKey FROM Users WHERE ClientName=${CL}
      AND EntraId IS NOT NULL AND TRIM(EntraId)<>'' AND LOWER(TRIM(EntraId))<>'all'
    GROUP BY LOWER(EntraId) HAVING COUNT(*)=1),
  mfa AS (
    SELECT LOWER(UserPrincipalName) AS UPNKey,COUNT(*) AS Records,
      COUNT(CASE WHEN IsMfaRegistered=1 THEN 1 END) AS Registered,
      COUNT(CASE WHEN IsMfaRegistered=0 THEN 1 END) AS Unregistered,MAX(SyncedAt) AS SyncedAt
    FROM MfaRegistrations WHERE ClientName=${CL} AND ${USABLE_UPN("UserPrincipalName")}
    GROUP BY LOWER(UserPrincipalName)),
  risk AS (
    SELECT LOWER(UserPrincipalName) AS UPNKey,COUNT(*) AS Records,
      COUNT(CASE WHEN LOWER(RiskState) IN ('atrisk','confirmedcompromised') AND COALESCE(IsDeleted,0)=0 THEN 1 END) AS ActiveRisk,
      MAX(SyncedAt) AS SyncedAt
    FROM RiskyUsers WHERE ClientName=${CL} AND ${USABLE_UPN("UserPrincipalName")}
    GROUP BY LOWER(UserPrincipalName)),
  roles AS (
    SELECT p.PrincipalId,COUNT(*) AS Assignments,COUNT(CASE WHEN p.AssignmentType='Active' THEN 1 END) AS ActiveAssignments,
      MAX(p.SyncedAt) AS SyncedAt
    FROM PimRoleAssignments p JOIN id_keys i ON i.IdKey=LOWER(p.PrincipalId)
    WHERE p.ClientName=${CL} AND LOWER(p.PrincipalType)='user' GROUP BY p.PrincipalId),
  roster AS (
    SELECT u.UPN,u.Name,u.EntraId,CASE WHEN i.IdKey IS NULL THEN 0 ELSE 1 END AS UniqueId,
      CASE WHEN m.Records IS NULL THEN 'Missing' WHEN m.Records<>1 THEN 'Ambiguous'
        WHEN m.Registered=1 THEN 'Registered' WHEN m.Unregistered=1 THEN 'Not registered' ELSE 'Unknown' END AS MfaState,
      COALESCE(r.Records,0) AS RiskRecords,COALESCE(r.ActiveRisk,0) AS ActiveRisk,
      CASE WHEN i.IdKey IS NOT NULL THEN COALESCE(p.Assignments,0) END AS RoleAssignments,
      CASE WHEN i.IdKey IS NOT NULL THEN COALESCE(p.ActiveAssignments,0) END AS ActiveRoles,
      m.SyncedAt AS MfaSync,r.SyncedAt AS RiskSync,p.SyncedAt AS RoleSync
    FROM user_keys u LEFT JOIN id_keys i ON i.IdKey=LOWER(u.EntraId)
      LEFT JOIN mfa m ON m.UPNKey=u.UPNKey LEFT JOIN risk r ON r.UPNKey=u.UPNKey
      LEFT JOIN roles p ON p.PrincipalId=u.EntraId)`;
const FILTER = `(${IDENTITY}='All' OR LOWER(UPN)=LOWER(${IDENTITY})) AND
  (${FOCUS}='All' OR (${FOCUS}='ActiveRisk' AND ActiveRisk>0)
    OR (${FOCUS}='UnregisteredMfa' AND MfaState='Not registered')
    OR (${FOCUS}='UnknownMfa' AND MfaState IN ('Missing','Ambiguous','Unknown'))
    OR (${FOCUS}='RiskAndUnregistered' AND ActiveRisk>0 AND MfaState='Not registered')
    OR (${FOCUS}='RiskAndActiveRole' AND ActiveRisk>0 AND ActiveRoles>0))`;

module.exports = {
  route: "/reports/linked-risk",
  uid: "sg-reports-linked-risk",
  title: "Linked Identity Risk",
  implementation: "analytical",
  sources: ["Users", "RiskyUsers", "MfaRegistrations", "PimRoleAssignments"],
  desc: "Observed identity risk, MFA registration and explicitly user-typed PIM assignments linked through verified same-client identities.",
  note: "Current observed records only; no inferred group memberships, attack paths, causal relationships or tenant-wide coverage.",
  vars: [
    { name: "identityFocus", label: "Identity evidence group", type: "custom",
      query: "All,ActiveRisk,UnregisteredMfa,UnknownMfa,RiskAndUnregistered,RiskAndActiveRole",
      options: ["All", "ActiveRisk", "UnregisteredMfa", "UnknownMfa", "RiskAndUnregistered", "RiskAndActiveRole"]
        .map((value, i) => ({ text: value, value, selected: i === 0 })),
      current: { text: "All", value: "All" }, hide: 0 },
    { name: "identity", label: "Selected user UPN", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }
  ],
  panels: L => {
    const self = (identityFocus, identity = "All") => L.dash("sg-reports-linked-risk", { identityFocus, identity });
    const card = (title, predicate, focus, color) => L.stat(title, `${ROSTER} SELECT COUNT(*) AS value FROM roster WHERE ${predicate}`, {
      w: 4, color, drill: self(focus), drillTitle: "Show the matching identity records",
      desc: "Distinct same-client users with a unique, usable UPN. Cards are client-wide and reset the detail filters."
    });
    return [
      L.text("Identity linking limits", "Only a unique same-client UPN links risk and MFA records to a user. Role assignments additionally require a unique recorded Entra ID and an exact principal-ID match. Missing or duplicate MFA records are unknown, not unregistered. Observed active role type is not proof of effective access; group-based assignments and historical state are not reconstructed.", { h: 5 }),
      L.row("Observed identity combinations"),
      card("Users with a unique UPN", "1=1", "All", L.C.blue),
      card("Users with observed active risk", "ActiveRisk>0", "ActiveRisk", L.C.red),
      card("Explicitly unregistered MFA", "MfaState='Not registered'", "UnregisteredMfa", L.C.orange),
      card("Unknown or ambiguous MFA", "MfaState IN ('Missing','Ambiguous','Unknown')", "UnknownMfa", L.C.grey),
      card("Active risk and unregistered MFA", "ActiveRisk>0 AND MfaState='Not registered'", "RiskAndUnregistered", L.C.red),
      card("Active risk and recorded active roles", "ActiveRisk>0 AND ActiveRoles>0", "RiskAndActiveRole", L.C.orange),
      L.table("Linked identity records (all matching users)", `${ROSTER}
        SELECT Name,UPN,UPN AS "Current user",MfaState AS "MFA registration",
          CASE WHEN ActiveRisk>0 THEN 'Active risk observed' WHEN RiskRecords>0 THEN 'No active state recorded'
            ELSE 'No matching risk record' END AS "Risk observation",
          RoleAssignments AS "Recorded user role assignments",ActiveRoles AS "Recorded active roles",
          MfaSync AS "MFA sync",RiskSync AS "Risk sync",RoleSync AS "Role sync"
        FROM roster WHERE ${FILTER}
        ORDER BY ActiveRisk DESC,CASE MfaState WHEN 'Not registered' THEN 0 WHEN 'Registered' THEN 2 ELSE 1 END,UPN`,
        { h: 14, noValue: "No matching unique users. Check collection status, selection and identifier quality.",
          desc: "Uncapped unique-user roster. Zero recorded roles is not proof of no access; missing feeds and group-based assignments are not resolved.",
          cols: { UPN: { link: self("${identityFocus:percentencode}", "${__value.raw:percentencode}"), linkTitle: "Select this user's evidence" },
            "Current user": { link: L.dash("sg-tactical-user", { upn: "${__value.raw:percentencode}" }), linkTitle: "Current account context" } } }),
      L.table("Selected user's recorded role assignments", `${ROSTER}
        SELECT r.UPN,p.RoleDisplayName AS Role,p.AssignmentType AS Assignment,p.MemberType AS "Member type",
          p.StartDateTime AS "Recorded start",p.EndDateTime AS "Recorded end"
        FROM roster r JOIN PimRoleAssignments p ON p.ClientName=${CL} AND p.PrincipalId=r.EntraId
          AND LOWER(p.PrincipalType)='user'
        WHERE ${IDENTITY}<>'All' AND ${FILTER} AND r.UniqueId=1
        ORDER BY p.RoleDisplayName,p.AssignmentType`,
        { h: 8, noValue: "Select a unique user; no role rows or no confirmed ID may also mean collection is incomplete.",
          desc: "Uses the same unique-ID, client, principal-type and exact-ID conditions as the role counts above. Assignment type Active is not a real-time authorization check." }),
      L.table("Identity-link and collection quality", `WITH keys AS (
          SELECT LOWER(UserPrincipalName) AS UPNKey FROM Users WHERE ClientName=${CL} AND ${USABLE_UPN("UserPrincipalName")}
          GROUP BY LOWER(UserPrincipalName) HAVING COUNT(*)=1)
        SELECT (SELECT COUNT(*) FROM Users u WHERE u.ClientName=${CL} AND
            NOT EXISTS (SELECT 1 FROM keys k WHERE k.UPNKey=LOWER(u.UserPrincipalName))) AS "User records without a unique usable UPN",
          (SELECT COUNT(*) FROM RiskyUsers r WHERE r.ClientName=${CL}
            AND LOWER(r.RiskState) IN ('atrisk','confirmedcompromised') AND COALESCE(r.IsDeleted,0)=0
            AND NOT EXISTS (SELECT 1 FROM keys k WHERE k.UPNKey=LOWER(r.UserPrincipalName))) AS "Active-risk records without a unique user match",
          (SELECT COUNT(*) FROM MfaRegistrations m WHERE m.ClientName=${CL}
            AND NOT EXISTS (SELECT 1 FROM keys k WHERE k.UPNKey=LOWER(m.UserPrincipalName))) AS "MFA records without a unique user match",
          (SELECT MAX(SyncedAt) FROM Users WHERE ClientName=${CL}) AS "Users sync",
          (SELECT MAX(SyncedAt) FROM MfaRegistrations WHERE ClientName=${CL}) AS "MFA sync",
          (SELECT MAX(SyncedAt) FROM RiskyUsers WHERE ClientName=${CL}) AS "Risk sync",
          (SELECT MAX(SyncedAt) FROM PimRoleAssignments WHERE ClientName=${CL}) AS "Roles sync"`,
        { h: 5, links: [{ title: "Collection status", url: L.dash("sg-system-data-quality") }],
          desc: "Unmatched rows are excluded from linked-user counts, not asserted to be safe." })
    ];
  }
};
