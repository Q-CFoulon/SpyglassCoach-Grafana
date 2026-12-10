// /vuln/misconfigurations (Vuln/Misconfigurations.razor): device security misconfigurations on active devices.
const { CL, ACTIVE, choiceVar } = require("./_vuln.js");

const KEY = "json_array(m.ConfigurationId, m.ConfigurationName, m.ConfigurationCategory, m.ConfigurationSubcategory)";
const M = `Misconfigurations m WHERE m.ClientName = ${CL}
  AND ((\${device:sqlstring} = 'All' AND m.DeviceId IN (${ACTIVE}))
    OR (\${device:sqlstring} <> 'All' AND m.DeviceId = \${device:sqlstring}))
  AND (\${configuration:sqlstring} = 'All' OR ${KEY} = \${configuration:sqlstring})`;
const CATEGORY = `(\${category:sqlstring} IN ('All', '') OR m.ConfigurationCategory = \${category:sqlstring})`;
const VF = `(\${compliant:sqlstring} = 'All'
    OR (\${compliant:sqlstring} = 'Yes' AND m.IsCompliant = 'True')
    OR (\${compliant:sqlstring} = 'No' AND COALESCE(m.IsCompliant, '') <> 'True')
    OR (\${compliant:sqlstring} = 'Actionable' AND m.IsCompliant = 'False' AND m.IsApplicable = 'True'))
  AND ${CATEGORY}`;

module.exports = {
  route: "/vuln/misconfigurations",
  title: "Misconfigurations",
  desc: "Device security misconfigurations detected by Defender for Endpoint: compliance summary, configuration groups and device evidence.",
  note: "All devices means the active fleet; a selected device ID includes that device even if inactive. Non-Compliant includes non-applicable and unknown states; Actionable means explicitly non-compliant and applicable.",
  vars: [choiceVar("compliant", "Compliant", ["All", "No", "Yes", "Actionable"]),
    { name: "category", label: "Category", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "device", label: "Device ID (All = active fleet)", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "configuration", label: "Configuration row key", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const self = (o) => L.dash("sg-vuln-misconfigurations", { compliant: "All", category: "All",
      device: "${device:percentencode}", configuration: "${configuration:percentencode}", ...o });
    const configurationLink = self({ compliant: "Actionable", category: "${category:percentencode}",
      configuration: '${__data.fields["Configuration key"]:percentencode}' });
    return [
      L.row("Compliance summary"),
      L.stat("Non-Compliant", `SELECT COUNT(*) AS value FROM ${M} AND COALESCE(m.IsCompliant, '') <> 'True'`,
        { w: 6, h: 5, color: C.red, drill: self({ compliant: "No" }), drillTitle: "List the non-compliant items" }),
      L.stat("Compliant", `SELECT COUNT(*) AS value FROM ${M} AND m.IsCompliant = 'True'`,
        { w: 6, h: 5, color: C.green, drill: self({ compliant: "Yes" }), drillTitle: "List the compliant items" }),
      L.stat("Total", `SELECT COUNT(*) AS value FROM ${M}`, { w: 6, h: 5, color: C.blue, drill: self({}), drillTitle: "List all items" }),
      L.stat("Non-compliant & applicable", `SELECT COUNT(*) AS value FROM ${M} AND m.IsCompliant = 'False' AND m.IsApplicable = 'True'`,
        { w: 6, h: 5, color: C.orange, desc: "Subset of Non-Compliant that Defender marks applicable - the actionable part (listed in 'Configurations to fix').",
          drill: self({ compliant: "Actionable" }), drillTitle: "List the non-compliant applicable items" }),
      L.bar("By Category", `SELECT m.ConfigurationCategory AS Category, COUNT(*) AS Items FROM ${M} AND m.ConfigurationCategory IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`,
        { w: 24, h: 8, horizontal: true, color: C.orange, legend: false, desc: "Misconfiguration records (device x configuration) per category, active devices.",
          drill: self({ category: '${__data.fields["Category"]:percentencode}' }), drillTitle: "Filter the lists to this category" }),

      L.row("Remediation list"),
      L.table("Configurations to fix (non-compliant and applicable, by affected devices)", `
        SELECT m.ConfigurationId AS "Configuration ID", m.ConfigurationName AS Configuration, m.ConfigurationCategory AS Category, m.ConfigurationSubcategory AS "Sub-Category",
          COUNT(DISTINCT m.DeviceId) AS "Affected devices", GROUP_CONCAT(DISTINCT m.OsPlatform) AS "OS", ${KEY} AS "Configuration key"
        FROM ${M} AND m.IsCompliant = 'False' AND m.IsApplicable = 'True' AND ${CATEGORY}
        GROUP BY m.ConfigurationId, m.ConfigurationName, m.ConfigurationCategory, m.ConfigurationSubcategory ORDER BY 5 DESC`,
        { w: 24, h: 12, noValue: "No non-compliant applicable configuration",
          desc: "Open a configuration or its affected-device count to see its exact grouped evidence and distinct devices.",
          cols: { "Configuration ID": { width: 140 }, Configuration: { width: 480, link: configurationLink, linkTitle: "Show this configuration" },
            "Affected devices": { width: 140, steps: [[null, C.green], [1, C.amber], [25, C.orange], [100, C.red]],
              link: configurationLink, linkTitle: "Show these affected devices" }, "Configuration key": { hidden: true } } }),
      L.table("Affected devices (selected configuration, max 2,000)", `
        SELECT COALESCE(MAX(m.DeviceName), m.DeviceId) AS Device, m.DeviceId AS "Device ID", COUNT(*) AS "Source records"
        FROM ${M} AND \${configuration:sqlstring} <> 'All' AND m.IsCompliant = 'False' AND m.IsApplicable = 'True' AND ${CATEGORY}
        GROUP BY m.DeviceId ORDER BY Device LIMIT 2000`,
        { w: 24, h: 9, noValue: "Select a configuration, or no affected devices match the selected scope.",
          desc: "One row per distinct affected device for the selected actionable configuration; duplicate source records are counted separately.",
          cols: { Device: { width: 240, link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]:percentencode}' }), linkTitle: "Open device" },
            "Device ID": { width: 180 } } }),
      L.table("Misconfigurations (device x configuration, max 2,000)", `
        SELECT m.DeviceName AS Device, m.DeviceId AS "Device ID", m.ConfigurationId AS "Configuration ID", m.ConfigurationName AS Configuration, m.ConfigurationCategory AS Category,
          m.ConfigurationSubcategory AS "Sub-Category", CASE WHEN m.IsCompliant = 'True' THEN 'Yes' ELSE 'No' END AS Compliant,
          CASE WHEN m.IsApplicable = 'True' THEN 'Yes' ELSE 'No' END AS Applicable, m.OsPlatform AS OS, ${KEY} AS "Configuration key"
        FROM ${M} AND ${VF} ORDER BY m.DeviceName LIMIT 2000`,
        { w: 24, h: 16, noValue: "No misconfiguration records for this client and filter",
          cols: { Device: { width: 240, link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]:percentencode}' }), linkTitle: "Open device" }, "Device ID": { hidden: true },
            Configuration: { link: self({ compliant: "${compliant:percentencode}", category: "${category:percentencode}",
              configuration: '${__data.fields["Configuration key"]:percentencode}' }), linkTitle: "Filter to this configuration" },
            "Configuration key": { hidden: true },
            Compliant: { width: 100, badge: { Yes: C.green, No: C.red } }, Applicable: { width: 100 } } }),
    ];
  }
};
