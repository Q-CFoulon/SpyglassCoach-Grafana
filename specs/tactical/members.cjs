// Mirrors /tactical/members (Tactical/Members.razor): Entra member users (UserType = 'Member'), KPI cards, top-10 departments, member grid.
const UID = "sg-tactical-members";
const M = `Users WHERE ClientName = \${client:sqlstring} AND UserType = 'Member'`;
const STALE = `(LastSignInDateTime IS NOT NULL AND julianday(LastSignInDateTime) < julianday('now', '-90 days'))`;
// Drill filters (status / dept variables) applied to the member grid so it reconciles with each KPI.
const FILTER = `(\${status:sqlstring} = 'All'
    OR (\${status:sqlstring} = 'Enabled' AND AccountEnabled = 1)
    OR (\${status:sqlstring} = 'Disabled' AND COALESCE(AccountEnabled, 0) <> 1)
    OR (\${status:sqlstring} = 'Stale' AND ${STALE})
    OR (\${status:sqlstring} = 'Synced' AND OnPremisesSyncEnabled = 1))
  AND (\${dept:sqlstring} = 'All' OR COALESCE(Department, '(none)') = \${dept:sqlstring})`;

module.exports = {
  route: "/tactical/members",
  uid: UID,
  title: "Members",
  desc: "Entra ID member user inventory and account status: totals, enabled/disabled, stale (>90 days since last sign-in) and departments.",
  note: "click a KPI or department to filter the member grid (variables Status / Department); click a UPN for the user detail",
  vars: [
    { name: "status", label: "Status", type: "custom", query: "All,Enabled,Disabled,Stale,Synced",
      options: ["All", "Enabled", "Disabled", "Stale", "Synced"].map((v, i) => ({ text: v, value: v, selected: i === 0 })),
      current: { text: "All", value: "All" }, hide: 0 },
    { name: "dept", label: "Department", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }
  ],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const drill = (status) => X.go(UID, { status, dept: "All" });
    return [
      L.row("Member accounts"),
      L.stat("Total Members", `SELECT COUNT(*) AS value FROM ${M}`, { w: 5, color: C.blue, drill: drill("All") }),
      L.stat("Enabled", `SELECT COUNT(*) AS value FROM ${M} AND AccountEnabled = 1`, { w: 5, color: C.green, drill: drill("Enabled") }),
      L.stat("Disabled", `SELECT COUNT(*) AS value FROM ${M} AND COALESCE(AccountEnabled, 0) <> 1`, { w: 5, color: C.red, drill: drill("Disabled") }),
      L.stat("Stale (>90 days)", `SELECT COUNT(*) AS value FROM ${M} AND ${STALE}`, { w: 5, color: C.orange, drill: drill("Stale"),
        desc: "Members whose last interactive sign-in is older than 90 days (members that never signed in are not counted, as in the app)." }),
      L.stat("On-Prem Synced", `SELECT COUNT(*) AS value FROM ${M} AND OnPremisesSyncEnabled = 1`, { w: 4, color: C.teal, drill: drill("Synced") }),
      L.row("Departments"),
      L.bar("Members by Department (Top 10)", `SELECT COALESCE(Department, '(none)') AS "Department", COUNT(*) AS "Count", SUM(AccountEnabled = 1) AS "Enabled"
        FROM ${M} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
        { w: 12, h: 9, horizontal: true, colors: { Count: C.blue, Enabled: C.green },
          drill: [{ title: "Filter the member grid to this department", url: X.go(UID, { status: "All", dept: "${__data.fields.Department:percentencode}" }) }] }),
      L.table("Members by Department (Top 10)", `SELECT COALESCE(Department, '(none)') AS "Department", COUNT(*) AS "Count", SUM(AccountEnabled = 1) AS "Enabled"
        FROM ${M} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
        { w: 12, h: 9, filterable: false, cols: { Department: { width: 260, link: X.go(UID, { status: "All", dept: "${__value.raw:percentencode}" }), linkTitle: "Filter the member grid" } } }),
      L.row("Member users"),
      L.table("Member Users (filtered by Status = $status, Department = $dept)", `SELECT DisplayName AS "Name", UserPrincipalName AS "UPN", Department, JobTitle AS "Job Title",
          CompanyName AS "Company", CASE WHEN AccountEnabled = 1 THEN 'Yes' ELSE 'No' END AS "Enabled", ${X.dt("LastSignInDateTime", 10)} AS "Last Sign-In",
          CAST(julianday('now') - julianday(LastSignInDateTime) AS INTEGER) AS "Days Since Sign-In", City, Country
        FROM ${M} AND ${FILTER} ORDER BY DisplayName COLLATE NOCASE`,
        { w: 24, h: 16, noValue: "No member data yet — run a Full Sync from Settings to populate the Tactical dashboard.",
          cols: { Name: { width: 200 }, UPN: { width: 280, ...X.userLink() }, Enabled: { width: 90, badge: { Yes: C.green, No: C.red } },
            "Days Since Sign-In": { width: 140, steps: [[null, C.green], [90, C.orange], [180, C.red]] } } })
    ];
  }
};
