// /vuln/browser-extensions (Vuln/BrowserExtensions.razor): browser extension inventory and risky permissions (three tabs -> three tables).
const { CL, choiceVar } = require("./_vuln.js");

module.exports = {
  route: "/vuln/browser-extensions",
  title: "Browser Extensions",
  desc: "Browser extensions can request broad permissions (access to all sites, disabling malware protections) and are a common supply-chain risk. Inventory of installed extensions cross-referenced with the MDE extension permission knowledge base.",
  note: "Risk filters both feeds using their respective risk fields. Group selection scopes inventory; ID/browser selection scopes inventory and permissions.",
  vars: [choiceVar("risk", "Risk", ["All", "High", "Medium", "Low"]),
    { name: "extension", label: "Extension group key", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "identity", label: "Extension ID/browser key", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const RISK = { High: C.red, Medium: C.orange, Low: C.green, Unknown: C.grey };
    const self = (o) => L.dash("sg-vuln-browser-extensions", { risk: "All", extension: "All", identity: "All", ...o });
    const none = "No browser extension data yet. Run a Browser Extensions sync from Settings to populate this report.";
    const RF = (col) => `(\${risk:sqlstring} = 'All' OR ${col} = \${risk:sqlstring})`;
    const groupKey = "json_array(ExtensionName, ExtensionVendor, BrowserName, ExtensionRisk)";
    const identityKey = "json_array(ExtensionId, BrowserName)";
    const identityFilter = `(\${identity:sqlstring} = 'All' OR (ExtensionId IS NOT NULL AND TRIM(ExtensionId) <> '' AND ${identityKey} = \${identity:sqlstring}))`;
    const inventoryFilter = `${RF("ExtensionRisk")} AND (\${extension:sqlstring} = 'All' OR ${groupKey} = \${extension:sqlstring}) AND ${identityFilter}`;
    const groupLink = self({ extension: '${__data.fields["Extension group key"]:percentencode}' });
    const identityLink = self({ identity: '${__data.fields["Extension identity"]:percentencode}' });
    return [
      L.row("Extensions"),
      L.stat("Total Extensions", `SELECT COUNT(DISTINCT ExtensionId) AS value FROM BrowserExtensions WHERE ClientName = ${CL}`,
        { w: 6, color: C.blue, drill: self({}), drillTitle: "Extension summary" }),
      L.stat("High-Risk Extensions", `SELECT COUNT(DISTINCT ExtensionId) AS value FROM BrowserExtensions WHERE ClientName = ${CL} AND ExtensionRisk = 'High'`,
        { w: 6, steps: [[null, C.green], [1, C.red]], drill: self({ risk: "High" }), drillTitle: "List the high-risk extensions" }),
      L.stat("Devices With Extensions", `SELECT COUNT(DISTINCT DeviceId) AS value FROM BrowserExtensions WHERE ClientName = ${CL}`,
        { w: 6, color: C.cyan, drill: self({}), drillTitle: "Per-device detail" }),
      L.stat("High-Risk Permissions", `SELECT COUNT(DISTINCT PermissionId) AS value FROM BrowserExtensionPermissions WHERE ClientName = ${CL} AND PermissionRisk LIKE '%High%'`,
        { w: 6, steps: [[null, C.green], [1, C.orange]], drill: self({ risk: "High" }), drillTitle: "List the high-risk permissions" }),
      L.table("Extension Summary (by devices)", `
        SELECT ExtensionName AS Extension, ExtensionVendor AS Vendor, BrowserName AS Browser, COALESCE(ExtensionRisk, 'Unknown') AS Risk,
          COUNT(DISTINCT DeviceId) AS Devices, ${groupKey} AS "Extension group key"
        FROM BrowserExtensions WHERE ClientName = ${CL} AND ${inventoryFilter} GROUP BY ExtensionName, ExtensionVendor, BrowserName, ExtensionRisk ORDER BY Devices DESC`,
        { w: 24, h: 10, noValue: none, desc: "Open a group or device count to see the same name/vendor/browser/risk group and its distinct devices.",
          cols: { Extension: { link: groupLink, linkTitle: "Show this extension group" }, Risk: { width: 90, badge: RISK },
            Devices: { width: 90, link: groupLink, linkTitle: "Show these devices" }, "Extension group key": { hidden: true } } }),
      L.table("Devices for selected extension group (max 2,000)", `
        SELECT COALESCE(MAX(DeviceName), DeviceId) AS Device, DeviceId AS "Device ID", COUNT(*) AS "Source records"
        FROM BrowserExtensions WHERE ClientName = ${CL} AND \${extension:sqlstring} <> 'All' AND ${inventoryFilter} AND DeviceId IS NOT NULL
        GROUP BY DeviceId ORDER BY Device LIMIT 2000`,
        { w: 24, h: 8, noValue: "Select an extension group, or no devices match the selected scope.",
          desc: "One row per distinct device; duplicate inventory rows are counted separately.",
          cols: { Device: { link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]:percentencode}' }), linkTitle: "Open device" } } }),
      L.table("Per-Device Extension Detail", `
        SELECT DeviceName AS Device, DeviceId AS "Device ID", BrowserName AS Browser, ExtensionName AS Extension, ExtensionVersion AS Version, COALESCE(ExtensionRisk, 'Unknown') AS Risk,
          CASE WHEN IsActivated = 1 THEN 'Yes' WHEN IsActivated = 0 THEN 'No' ELSE 'Unknown' END AS Activated, MachineGroup AS "Machine Group", substr(InstallationTime, 1, 10) AS Installed,
          ${identityKey} AS "Extension identity"
        FROM BrowserExtensions WHERE ClientName = ${CL} AND ${inventoryFilter} ORDER BY DeviceName, ExtensionName LIMIT 2000`,
        { w: 24, h: 10, noValue: "No per-device extension records for this client.",
          desc: "Open an extension to match inventory and permissions by recorded extension ID and browser; missing IDs cannot be matched.",
          cols: { Device: { width: 220, link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]:percentencode}' }), linkTitle: "Open device" }, "Device ID": { hidden: true },
            Extension: { link: identityLink, linkTitle: "Show this extension ID and browser" }, "Extension identity": { hidden: true },
            Risk: { width: 90, badge: RISK }, Activated: { width: 90, badge: { Yes: C.green, No: C.grey } } } }),
      L.table("Extension Permissions (Risky Permissions)", `
        SELECT ExtensionName AS Extension, BrowserName AS Browser, PermissionName AS Permission, PermissionDescription AS Description,
          COALESCE(PermissionRisk, 'Unknown') AS "Permission Risk", IsPermissionRequired AS "Required?", ${identityKey} AS "Extension identity"
        FROM BrowserExtensionPermissions WHERE ClientName = ${CL} AND (\${risk:sqlstring} = 'All' OR PermissionRisk LIKE '%' || \${risk:sqlstring} || '%') AND ${identityFilter}
        ORDER BY CASE WHEN PermissionRisk LIKE '%High%' THEN 0 ELSE 1 END, ExtensionName`,
        { w: 24, h: 10, wrap: true, noValue: "No permission knowledge-base records match the selected scope.",
          desc: "Open an extension to match inventory by recorded ID and browser. Missing IDs cannot be matched; group selection alone does not filter this table.",
          cols: { Extension: { link: identityLink, linkTitle: "Show inventory for this ID and browser" },
            "Extension identity": { hidden: true }, "Permission Risk": { width: 130, badge: RISK } } }),
    ];
  }
};
