// Mirrors /tactical/role-assignments (Tactical/RoleAssignments.razor): PIM role assignments (PimRoleAssignments), active vs eligible,
// role summary ordered by total, principal grid. Coach additions: standing (permanent active) privileged access to remediate,
// assignments started / expiring in the last/next 30 days, and drill-down by role, assignment type and principal.
const UID = "sg-tactical-role-assignments";
const CL = `\${client:sqlstring}`;
const SEL = `(\${role:sqlstring} = 'All' OR RoleDisplayName = \${role:sqlstring})
  AND (\${type:sqlstring} = 'All' OR AssignmentType = \${type:sqlstring})
  AND (\${ptype:sqlstring} = 'All' OR PrincipalType = \${ptype:sqlstring})
  AND (\${principal:sqlstring} = 'All' OR PrincipalDisplayName = \${principal:sqlstring})`;
const R = `FROM PimRoleAssignments WHERE ClientName = ${CL} AND ${SEL}`;
// Roles Microsoft flags as privileged; standing (non-expiring, active) assignment to these is the main PIM finding.
const PRIV = ["Global Administrator", "Privileged Role Administrator", "Privileged Authentication Administrator", "Security Administrator",
  "Conditional Access Administrator", "Exchange Administrator", "SharePoint Administrator", "User Administrator", "Application Administrator",
  "Cloud Application Administrator", "Authentication Administrator", "Intune Administrator", "Hybrid Identity Administrator", "Billing Administrator"];
const IS_PRIV = `RoleDisplayName IN (${PRIV.map((r) => `'${r}'`).join(", ")})`;
const STANDING = `AssignmentType = 'Active' AND (EndDateTime IS NULL OR EndDateTime = '' OR substr(EndDateTime, 1, 4) >= '9999')`;
const pick = (name, label, values) => ({ name, label, type: "custom", query: values.join(","),
  options: values.map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: values[0], value: values[0] }, hide: 0 });
const box = (name, label) => ({ name, label, type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 });

module.exports = {
  route: "/tactical/role-assignments",
  uid: UID,
  title: "PIM Role Assignments",
  desc: "Entra ID Privileged Identity Management: who holds which directory role, active vs eligible, and standing privileged access to remediate.",
  note: "Filters (Role, Assignment, Principal type, Principal) narrow every panel. Click a KPI, bar or row to drill in; set filters back to All to reset.",
  vars: [box("role", "Role"), pick("type", "Assignment", ["All", "Active", "Eligible"]), pick("ptype", "Principal type", ["All", "User", "Group", "ServicePrincipal"]),
    box("principal", "Principal")],
  panels: (L) => {
    const { C, dash } = L;
    const self = (extra) => dash(UID, { role: "${role}", type: "${type}", ptype: "${ptype}", principal: "${principal}", ...extra });
    return [
      L.row("Key metrics"),
      L.stat("Total Assignments", `SELECT COUNT(*) AS value ${R}`, { w: 4, color: C.blue, drill: self({ type: "All" }), drillTitle: "Show all assignments" }),
      L.stat("Active", `SELECT COUNT(*) AS value ${R} AND AssignmentType = 'Active'`, { w: 4, color: C.green, drill: self({ type: "Active" }), drillTitle: "Show active assignments" }),
      L.stat("Eligible", `SELECT COUNT(*) AS value ${R} AND AssignmentType = 'Eligible'`, { w: 4, color: C.cyan, drill: self({ type: "Eligible" }), drillTitle: "Show eligible (just-in-time) assignments" }),
      L.stat("Unique Roles", `SELECT COUNT(DISTINCT RoleDisplayName) AS value ${R}`, { w: 4, color: C.purple, drill: self({ role: "All" }), drillTitle: "Show every role" }),
      L.stat("Standing Privileged Access", `SELECT COUNT(*) AS value ${R} AND ${IS_PRIV} AND ${STANDING}`,
        { w: 4, steps: [[null, C.green], [1, C.orange], [10, C.red]], drill: self({ type: "Active" }), drillTitle: "Show active assignments (see the remediation list below)",
          desc: "Active, non-expiring assignments to privileged roles (Global Admin, Privileged Role Admin, Security Admin, …). Best practice is to make these eligible through PIM, except break-glass accounts." }),
      L.stat("Global Administrators", `SELECT COUNT(*) AS value ${R} AND RoleDisplayName = 'Global Administrator'`,
        { w: 4, steps: [[null, C.green], [6, C.orange]], drill: self({ role: "Global Administrator" }), drillTitle: "Show Global Administrator assignments",
          desc: "All Global Administrator assignments (active and eligible). Microsoft recommends fewer than five." }),
      L.row("Roles"),
      L.bar("Assignments by Role (Top 15)", `SELECT COALESCE(RoleDisplayName, 'Unknown') AS "Role", SUM(AssignmentType = 'Active') AS "Active", SUM(AssignmentType = 'Eligible') AS "Eligible"
        ${R} GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 15`,
        { w: 14, h: 10, horizontal: true, stacked: true, labelMax: 40, colors: { Active: C.green, Eligible: C.cyan },
          drill: [{ title: "Filter to this role", url: self({ role: "${__data.fields.Role:percentencode}" }) }] }),
      L.table("Role Summary", `SELECT COALESCE(RoleDisplayName, 'Unknown') AS "Role", SUM(AssignmentType = 'Active') AS "Active", SUM(AssignmentType = 'Eligible') AS "Eligible",
          COUNT(*) AS "Total", CASE WHEN ${IS_PRIV} THEN 'Yes' ELSE '' END AS "Privileged"
        ${R} GROUP BY 1 ORDER BY COUNT(*) DESC`,
        { w: 10, h: 10, cols: { Role: { width: 240, link: self({ role: "${__value.raw:percentencode}" }), linkTitle: "Filter to this role" },
          Privileged: { width: 90, badge: { Yes: C.orange } } } }),
      L.row("Remediate — standing privileged access"),
      L.table("Active, non-expiring assignments to privileged roles", `SELECT PrincipalDisplayName AS "Principal", PrincipalType AS "Type", RoleDisplayName AS "Role",
          COALESCE(MemberType, '') AS "Member type", substr(StartDateTime, 1, 10) AS "Since",
          CAST(julianday('now') - julianday(substr(StartDateTime, 1, 10)) AS INTEGER) AS "Days standing",
          CASE WHEN PrincipalType = 'User' THEN 'Make eligible in PIM (keep only break-glass accounts active)'
               WHEN PrincipalType = 'Group' THEN 'Use a PIM for Groups eligible membership'
               ELSE 'Review: service principal with a privileged directory role' END AS "Action"
        ${R} AND ${IS_PRIV} AND ${STANDING} ORDER BY CASE RoleDisplayName WHEN 'Global Administrator' THEN 0 WHEN 'Privileged Role Administrator' THEN 1 ELSE 2 END, "Days standing" DESC`,
        { w: 24, h: 9, noValue: "No standing privileged assignments — every privileged role is eligible or time-bound.",
          cols: { Principal: { width: 260, link: self({ principal: "${__value.raw:percentencode}" }), linkTitle: "Show every role this principal holds" },
            Role: { width: 230, link: self({ role: "${__value.raw:percentencode}" }), linkTitle: "Show everyone in this role" },
            "Days standing": { steps: [[null, "text"], [90, C.orange], [365, C.red]] }, Action: { width: 380 } } }),
      L.row("What changed"),
      L.table("Started in the last 30 days", `SELECT substr(StartDateTime, 1, 10) AS "Started", PrincipalDisplayName AS "Principal", PrincipalType AS "Type",
          RoleDisplayName AS "Role", AssignmentType AS "Assignment", substr(EndDateTime, 1, 10) AS "Ends"
        ${R} AND julianday(substr(StartDateTime, 1, 10)) >= julianday('now', '-30 days') ORDER BY StartDateTime DESC`,
        { w: 12, h: 8, noValue: "No role assignments started in the last 30 days.",
          desc: "New role assignments (from StartDateTime). Removed assignments are not kept by the sync, so only additions are visible here.",
          cols: { Principal: { link: self({ principal: "${__value.raw:percentencode}" }) }, Assignment: { badge: { Active: C.green, Eligible: C.cyan } } } }),
      L.table("Expiring in the next 30 days", `SELECT substr(EndDateTime, 1, 10) AS "Ends", PrincipalDisplayName AS "Principal", PrincipalType AS "Type",
          RoleDisplayName AS "Role", AssignmentType AS "Assignment"
        ${R} AND EndDateTime IS NOT NULL AND EndDateTime <> '' AND julianday(substr(EndDateTime, 1, 10)) BETWEEN julianday('now') AND julianday('now', '+30 days')
        ORDER BY EndDateTime`,
        { w: 12, h: 8, noValue: "No assignments expire in the next 30 days.",
          cols: { Principal: { link: self({ principal: "${__value.raw:percentencode}" }) }, Assignment: { badge: { Active: C.green, Eligible: C.cyan } } } }),
      L.row("All assignments"),
      L.table("Role assignments", `SELECT PrincipalDisplayName AS "Principal", PrincipalType AS "Principal Type", RoleDisplayName AS "Role", AssignmentType AS "Assignment",
          COALESCE(MemberType, '') AS "Member type", substr(StartDateTime, 1, 10) AS "Start", substr(EndDateTime, 1, 10) AS "End"
        ${R} ORDER BY RoleDisplayName, PrincipalDisplayName`,
        { w: 24, h: 14, noValue: "No PIM role assignments for this client. Run a Full Sync from Settings.",
          cols: { Principal: { width: 280, link: self({ principal: "${__value.raw:percentencode}" }), linkTitle: "Show every role this principal holds" },
            Role: { width: 260, link: self({ role: "${__value.raw:percentencode}" }), linkTitle: "Show everyone in this role" },
            Assignment: { width: 110, badge: { Active: C.green, Eligible: C.cyan } } } })
    ];
  }
};
