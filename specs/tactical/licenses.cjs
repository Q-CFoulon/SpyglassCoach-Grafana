// Mirrors /tactical/licenses (Tactical/Licenses.razor): licence assignments (LicenseAssignments), direct vs group-based, top-15 SKUs, detail grid.
const UID = "sg-tactical-licenses";
const A = `LicenseAssignments WHERE ClientName = \${client:sqlstring}`;
const FILTER = `(\${sku:sqlstring} = 'All' OR SkuId = \${sku:sqlstring} OR COALESCE(SkuDisplayName, SkuId) = \${sku:sqlstring})
  AND (\${path:sqlstring} = 'All' OR (\${path:sqlstring} = 'Direct' AND AssignmentPath = 'Direct') OR (\${path:sqlstring} = 'Group' AND COALESCE(AssignmentPath, '') <> 'Direct'))`;

module.exports = {
  route: "/tactical/licenses",
  uid: UID,
  title: "Licenses",
  desc: "Microsoft 365 licence assignments — direct vs group-based — per user and SKU.",
  note: "KPIs and SKU rows filter the detail grids (variables SKU / Assignment); 'Group-Based' counts every non-Direct path, as the app does",
  vars: [
    { name: "sku", label: "SKU", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "path", label: "Assignment", type: "custom", query: "All,Direct,Group",
      options: ["All", "Direct", "Group"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 }
  ],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const go = (path, sku = "All") => X.go(UID, { sku, path });
    return [
      L.row("Assignments"),
      L.stat("Total Assignments", `SELECT COUNT(*) AS value FROM ${A}`, { w: 6, color: C.blue, drill: go("All") }),
      L.stat("Unique Users", `SELECT COUNT(DISTINCT UserPrincipalName) AS value FROM ${A}`, { w: 6, color: C.cyan, drill: go("All"),
        desc: "Distinct UPNs holding at least one licence — listed in 'Licensed users' below." }),
      L.stat("Direct", `SELECT COUNT(*) AS value FROM ${A} AND AssignmentPath = 'Direct'`, { w: 6, color: C.green, drill: go("Direct") }),
      L.stat("Group-Based", `SELECT COUNT(*) AS value FROM ${A} AND COALESCE(AssignmentPath, '') <> 'Direct'`, { w: 6, color: C.purple, drill: go("Group") }),
      L.row("SKU summary"),
      L.bar("Assignments by SKU (Top 15)", `SELECT COALESCE(SkuDisplayName, SkuId) AS "SKU", SUM(AssignmentPath = 'Direct') AS "Direct", SUM(COALESCE(AssignmentPath, '') <> 'Direct') AS "Group"
        FROM ${A} GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 15`,
        { w: 12, h: 11, horizontal: true, stacked: true, colors: { Direct: C.blue, Group: C.purple },
          drill: [{ title: "Filter the detail grid to this SKU", url: go("All", "${__data.fields.SKU:percentencode}") }] }),
      L.table("Assignments by SKU (Top 15)", `SELECT COALESCE(SkuDisplayName, SkuId) AS "SKU", COUNT(*) AS "Assignments", SUM(AssignmentPath = 'Direct') AS "Direct",
          SUM(COALESCE(AssignmentPath, '') <> 'Direct') AS "Group"
        FROM ${A} GROUP BY 1 ORDER BY 2 DESC LIMIT 15`,
        { w: 12, h: 11, filterable: false, cols: { SKU: { width: 300, link: go("All", "${__value.raw:percentencode}"), linkTitle: "Filter the detail grid to this SKU" } } }),
      L.row("Details (SKU = $sku, Assignment = $path)"),
      L.table("License Assignment Details", `SELECT DisplayName AS "Name", UserPrincipalName AS "UPN", COALESCE(SkuDisplayName, SkuId) AS "SKU",
          COALESCE(AssignmentPath, 'Unknown') AS "Assignment", COALESCE(State, 'Unknown') AS "State", SkuId AS "SKU ID"
        FROM ${A} AND ${FILTER} ORDER BY DisplayName COLLATE NOCASE, 3`,
        { w: 16, h: 16, noValue: "No license assignment data yet — run a Full Sync from Settings to populate the Tactical dashboard.",
          cols: { UPN: { width: 280, ...X.userLink() }, Assignment: { width: 110, badge: { Direct: C.blue } },
            State: { width: 100, badge: { Active: C.green, Enabled: C.green, Unknown: C.grey } } } }),
      L.table("Licensed users (unique)", `SELECT UserPrincipalName AS "UPN", COUNT(*) AS "Assignments", SUM(AssignmentPath = 'Direct') AS "Direct"
        FROM ${A} AND ${FILTER} GROUP BY UserPrincipalName ORDER BY 2 DESC, 1`,
        { w: 8, h: 16, cols: { UPN: { width: 260, ...X.userLink() } } })
    ];
  }
};
