// Mirrors /tactical/overview (Tactical/Overview.razor): Entra user counts, MFA-capable %, PIM and CA counts, user-type and licence summaries.
// Coach additions: every KPI and summary row drills into the dashboard that lists the underlying accounts, roles, policies or licences.
const W = `WHERE ClientName = \${client:sqlstring}`;

module.exports = {
  route: "/tactical/overview",
  title: "Tactical Overview",
  desc: "Identity estate at a glance for the selected client: users, members vs guests, MFA capability, PIM role assignments, Conditional Access policies and top licence products.",
  note: "Click any KPI or table row to open the list behind it.",
  panels: (L) => {
    const { C, dash } = L;
    const kpi = (title, sql, o) => L.stat(title, sql, { w: 4, h: 4, noValue: "0", ...o });
    const accounts = (segment) => dash("sg-tactical-entra-account-report", { segment });
    return [
      L.row("Key metrics"),
      kpi("Total Users", `SELECT COUNT(*) AS value FROM Users ${W}`, { color: C.blue,
        drill: [{ title: "Account report (all accounts)", url: accounts("All") }, { title: "Member directory", url: dash("sg-tactical-members", { status: "All", dept: "All" }) }] }),
      kpi("Members", `SELECT COUNT(*) AS value FROM Users ${W} AND UserType = 'Member'`, { color: C.cyan, drill: accounts("Members"), drillTitle: "List member accounts" }),
      kpi("Guests", `SELECT COUNT(*) AS value FROM Users ${W} AND UserType = 'Guest'`, { color: C.orange, drill: accounts("Guests"), drillTitle: "List guest accounts" }),
      kpi("MFA Capable", `SELECT CASE WHEN COUNT(*)=0 OR COUNT(CASE WHEN IsMfaCapable IN (0,1) THEN 1 END)=0 THEN NULL
          ELSE 100.0 * COUNT(CASE WHEN IsMfaCapable=1 THEN 1 END) / COUNT(*) END AS value FROM MfaRegistrations ${W}`,
        { unit: "percent", decimals: 0, steps: [[null, C.red], [80, C.green]], noValue: "No known capability states",
          desc: "MFA-capable share of observed registration records; unknown capability remains in the denominator and is not classified as explicitly not capable.",
          drill: [{ title: "Explicitly not MFA capable", url: dash("sg-tactical-mfa-domains", { domain: "All", domainKey: "All", mfa: "Not%20capable", low: "No" }) },
            { title: "Unknown capability", url: dash("sg-tactical-mfa-domains", { domain: "All", domainKey: "All", mfa: "Unknown", low: "No" }) },
            { title: "All observed records", url: dash("sg-tactical-mfa-domains", { domain: "All", domainKey: "All", mfa: "All", low: "No" }) }] }),
      kpi("PIM Role Assignments", `SELECT COUNT(*) AS value FROM PimRoleAssignments ${W}`, { color: C.purple,
        drill: dash("sg-tactical-role-assignments", { role: "All", type: "All", ptype: "All", principal: "All" }), drillTitle: "List role assignments and standing privileged access" }),
      kpi("CA Policies", `SELECT COUNT(*) AS value FROM ConditionalAccessPolicies ${W}`, { color: C.teal,
        drill: dash("sg-tactical-conditional-access", { state: "All", managed: "All", policy: "All" }), drillTitle: "List policies and baseline coverage gaps" }),
      L.row("Summary"),
      L.table("User Type Breakdown", `SELECT COALESCE(UserType, 'Unknown') AS "Type", COUNT(*) AS "Count",
          SUM(CASE WHEN AccountEnabled = 1 THEN 1 ELSE 0 END) AS "Enabled",
          CASE UserType WHEN 'Member' THEN 'Members' WHEN 'Guest' THEN 'Guests' ELSE 'All' END AS "Segment"
        FROM Users ${W} GROUP BY COALESCE(UserType, 'Unknown') ORDER BY COUNT(*) DESC`,
        { w: 12, h: 8, filterable: false, noValue: "No Tactical data yet. Run a Full Sync from Settings.",
          cols: { Type: { link: dash("sg-tactical-entra-account-report", { segment: '${__data.fields["Segment"]}' }), linkTitle: "List these accounts" }, Segment: { hidden: true } } }),
      L.table("License Products (Top 10)", `SELECT ProductTitle AS "Product", AssignedLicenses AS "Assigned", TotalLicenses AS "Total"
        FROM ProductList ${W} ORDER BY AssignedLicenses DESC LIMIT 10`,
        { w: 12, h: 8, filterable: false,
          cols: { Product: { width: 360, link: dash("sg-tactical-productlist", { product: "${__value.raw:percentencode}" }), linkTitle: "Open this product's licence detail" } } })
    ];
  }
};
