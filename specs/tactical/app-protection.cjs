// Mirrors /tactical/app-protection (Tactical/AppProtection.razor): Intune MAM app-protection policies (ManagedAppPolicies).
const UID = "sg-tactical-app-protection";
const P = `ManagedAppPolicies WHERE ClientName = \${client:sqlstring}`;
const STALE = `(LastModifiedDateTime IS NOT NULL AND julianday(LastModifiedDateTime) < julianday('now', '-180 days'))`;
const PLATFORM_COLORS = { iOS: "#1F60C4", Android: "#3D8B40", Windows: "#3274D9", Multi: "#8F3BB8", Unknown: "#6E7079" };

module.exports = {
  route: "/tactical/app-protection",
  uid: UID,
  title: "App Protection",
  desc: "Mobile app-protection (Intune MAM) policies: platform coverage and stale policies (not modified for more than 180 days).",
  note: "click a KPI to filter the policy grid (variable Filter)",
  vars: [{ name: "filter", label: "Filter", type: "custom", query: "All,iOS,Android,Stale",
    options: ["All", "iOS", "Android", "Stale"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const go = (filter) => X.go(UID, { filter });
    return [
      L.row("Policies"),
      L.stat("Total Policies", `SELECT COUNT(*) AS value FROM ${P}`, { w: 6, color: C.blue, drill: go("All") }),
      L.stat("iOS", `SELECT COUNT(*) AS value FROM ${P} AND lower(Platform) = 'ios'`, { w: 6, color: C.cyan, drill: go("iOS") }),
      L.stat("Android", `SELECT COUNT(*) AS value FROM ${P} AND lower(Platform) = 'android'`, { w: 6, color: C.green, drill: go("Android") }),
      L.stat("Stale (>180d)", `SELECT COUNT(*) AS value FROM ${P} AND ${STALE}`, { w: 6, steps: [[null, C.grey], [1, C.orange]], drill: go("Stale") }),
      L.row("App-protection policies (Filter = $filter)"),
      L.table("App-Protection Policies", `SELECT DisplayName AS "Policy", PolicyType AS "Type", COALESCE(Platform, 'Unknown') AS "Platform",
          ${X.dt("CreatedDateTime", 10)} AS "Created", ${X.dt("LastModifiedDateTime", 10)} AS "Last Modified",
          CAST(julianday('now') - julianday(LastModifiedDateTime) AS INTEGER) AS "Days Since Change", Version, Description
        FROM ${P} AND (\${filter:sqlstring} = 'All' OR (\${filter:sqlstring} = 'iOS' AND lower(Platform) = 'ios')
          OR (\${filter:sqlstring} = 'Android' AND lower(Platform) = 'android') OR (\${filter:sqlstring} = 'Stale' AND ${STALE}))
        ORDER BY DisplayName COLLATE NOCASE`,
        { w: 24, h: 10, noValue: "No app-protection policy data yet — run a Full Sync (or the App Protection target). Requires DeviceManagementApps.Read.All.",
          cols: { Policy: { width: 280 }, Platform: { width: 110, badge: PLATFORM_COLORS }, "Days Since Change": { steps: [[null, C.green], [180, C.orange]] },
            Description: { width: 400 } } })
    ];
  }
};
