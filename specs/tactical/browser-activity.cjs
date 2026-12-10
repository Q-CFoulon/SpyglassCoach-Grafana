// Mirrors /tactical/browser-activity (Tactical/BrowserActivity.razor, FR-5.20/5.21). Tab 1 "Activity": browser brand/version distribution from the MDE
// software inventory (SoftwareInventory). Tab 2 "Risk & Currency": browser CVEs from TVM with the selected active-device/group scope.
const UID = "sg-tactical-browser-activity";
const { tvm } = require("../../scope.js");
const KW = ["chrome", "chromium", "edge", "firefox", "safari", "opera", "brave", "vivaldi", "internet explorer"];
const IS_BROWSER = "(" + KW.map((k) => `SoftwareName LIKE '%${k}%'`).join(" OR ") + ")"; // LIKE is case-insensitive (ASCII), like the app's OrdinalIgnoreCase
const has = (k) => `instr(lower(SoftwareName), '${k}') > 0`;
const REST = "substr(SoftwareName, instr(SoftwareName, ' ') + 1)";
// NormalizeBrowserBrand()
const BRAND = `CASE WHEN ${has("chrome")} AND NOT ${has("edge")} AND NOT ${has("chromium")} THEN 'Chrome' WHEN ${has("edge")} THEN 'Edge'
  WHEN ${has("chromium")} THEN 'Chromium' WHEN ${has("firefox")} THEN 'Firefox' WHEN ${has("safari")} THEN 'Safari' WHEN ${has("opera")} THEN 'Opera'
  WHEN ${has("brave")} THEN 'Brave' WHEN ${has("internet explorer")} THEN 'Internet Explorer'
  WHEN instr(SoftwareName, ' ') = 0 THEN SoftwareName
  ELSE substr(SoftwareName, 1, instr(SoftwareName, ' ') - 1) || ' ' || CASE WHEN instr(${REST}, ' ') = 0 THEN ${REST} ELSE substr(${REST}, 1, instr(${REST}, ' ') - 1) END END`;
const SEV_RANK = (c) => `CASE ${c} WHEN 'Critical' THEN 4 WHEN 'High' THEN 3 WHEN 'Medium' THEN 2 WHEN 'Low' THEN 1 ELSE 0 END`;

module.exports = {
  route: "/tactical/browser-activity",
  uid: UID,
  title: "Browser Activity",
  desc: "Browser brand/version distribution from the MDE software inventory (per-device installations) and browser versions with known CVEs (TVM export).",
  note: "the app's two tabs are two sections here; 'Exploit Available' ignores NoExploit as well as NoKnownExploit/ExploitIsUnverified (the app only excludes the latter two, which flags every TVM row); click a brand/version/severity to filter (variables Browser / Version / Severity), a device for its detail page",
  vars: [
    { name: "brand", label: "Browser", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "version", label: "Version", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "severity", label: "Worst severity", type: "custom", query: "All,Critical,High,Medium,Low",
      options: ["All", "Critical", "High", "Medium", "Low"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 }
  ],
  panels: (L) => {
    const { C, SEV } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const go = (v) => X.go(UID, { brand: "All", version: "All", severity: "All", ...v });
    const BV = `(\${brand:sqlstring} = 'All' OR Brand = \${brand:sqlstring}) AND (\${version:sqlstring} = 'All' OR Version = \${version:sqlstring})`;
    const INV = `WITH b AS (SELECT DeviceId, DeviceName, ${BRAND} AS Brand, COALESCE(SoftwareVersion, 'Unknown') AS Version, SyncedAt
        FROM SoftwareInventory WHERE ClientName = \${client:sqlstring} AND COALESCE(SoftwareName, '') <> '' AND ${IS_BROWSER}),
      r AS (SELECT Brand, Version, COUNT(DISTINCT DeviceId) AS Devices, MAX(SyncedAt) AS LastSeen FROM b GROUP BY Brand, Version)`;
    // Device joins keep t outer so SQLite indexes the small version aggregate g, not raw TVM rows.
    const TVM = `WITH t AS MATERIALIZED (SELECT DeviceId, DeviceName, ${BRAND} AS Brand, COALESCE(SoftwareVersion, 'Unknown') AS Version, CveId, VulnerabilitySeverityLevel AS Sev,
          CvssScore, ExploitabilityLevel FROM ${tvm} AND COALESCE(SoftwareName, '') <> '' AND ${IS_BROWSER}),
      g AS (SELECT Brand, Version, COUNT(DISTINCT CveId) AS CveCount, COALESCE(MAX(CvssScore), 0) AS MaxCvss,
          CASE WHEN SUM(lower(Sev) = 'critical') > 0 THEN 'Critical' WHEN SUM(lower(Sev) = 'high') > 0 THEN 'High' WHEN SUM(lower(Sev) = 'medium') > 0 THEN 'Medium'
               WHEN SUM(lower(Sev) = 'low') > 0 THEN 'Low' ELSE 'Unknown' END AS Worst,
          MAX(CASE WHEN COALESCE(ExploitabilityLevel, '') <> '' AND lower(ExploitabilityLevel) NOT IN ('noknownexploit', 'exploitisunverified', 'noexploit') THEN 1 ELSE 0 END) AS HasExploit,
          COUNT(DISTINCT DeviceId) AS Devices
        FROM t GROUP BY Brand, Version HAVING COUNT(DISTINCT CveId) > 0)`;
    const sevColors = { Critical: SEV.Critical, High: SEV.High, Medium: SEV.Medium, Low: SEV.Low, Unknown: SEV.None };
    return [
      L.row("Activity"),
      L.stat("Most Used Browser", `${INV} SELECT Brand AS value FROM r GROUP BY Brand ORDER BY SUM(Devices) DESC LIMIT 1`,
        { w: 8, color: C.cyan, fields: "/.*/", textMode: "value", noValue: "-", drill: go({}), desc: "By device count." }),
      L.stat("Devices with Browser Data", `${INV} SELECT COUNT(DISTINCT DeviceId) AS value FROM b`, { w: 8, color: "#00B4D8", drill: go({}),
        desc: "MDE-inventoried devices with a tracked browser — listed in 'Devices by browser version'." }),
      L.stat("Distinct Versions", `${INV} SELECT COUNT(DISTINCT Version) AS value FROM r`, { w: 8, color: "#7E57C2", drill: go({}), desc: "Unique browser versions observed — rows of 'Browser Detail'." }),
      L.pie("Browser Brand Distribution", `${INV} SELECT Brand AS label, SUM(Devices) AS value FROM r GROUP BY Brand ORDER BY 2 DESC LIMIT 8`,
        { w: 8, h: 9, legendTable: true, colors: { Chrome: "#00B4D8", Edge: "#7E57C2", Firefox: "#FF8C00" },
          drill: [{ title: "Filter by this browser", url: go({ brand: "${__field.displayName:percentencode}" }) }] }),
      L.bar("Top 10 Browser Versions by Device Count", `${INV} SELECT Brand || ' ' || CASE WHEN Version IN ('N/A', 'Unknown', '') OR instr(Version, '.') = 0 THEN Version
            ELSE substr(Version, 1, instr(Version, '.') - 1) || '.' || CASE WHEN instr(substr(Version, instr(Version, '.') + 1), '.') = 0 THEN substr(Version, instr(Version, '.') + 1)
            ELSE substr(substr(Version, instr(Version, '.') + 1), 1, instr(substr(Version, instr(Version, '.') + 1), '.') - 1) END END AS "Version",
            Devices AS "Devices", Brand AS "Brand", Version AS "Full version"
          FROM r ORDER BY Devices DESC LIMIT 10`,
        { w: 16, h: 9, color: C.cyan, legend: false,
          overrides: [{ matcher: { id: "byName", options: "Brand" }, properties: [{ id: "custom.hideFrom", value: { viz: true, legend: true, tooltip: false } }] }],
          drill: [{ title: "Devices on this version", url: go({ brand: "${__data.fields.Brand:percentencode}", version: "${__data.fields[\"Full version\"]:percentencode}" }) }] }),
      L.table("Browser Detail (Browser = $brand)", `${INV} SELECT Brand AS "Browser", Version, Devices, ROUND(100.0 * Devices / (SELECT SUM(Devices) FROM r), 1) AS "Share %",
          ${X.dt("LastSeen", 10)} AS "Last Seen" FROM r WHERE (\${brand:sqlstring} = 'All' OR Brand = \${brand:sqlstring}) ORDER BY Devices DESC`,
        { w: 12, h: 12, noValue: "No browser inventory data yet — run a Vulnerability sync to populate the MDE Software Inventory.",
          cols: { Browser: { width: 100, link: go({ brand: "${__value.raw:percentencode}" }), linkTitle: "Filter by browser" },
            Version: { width: 170, link: go({ brand: "${__data.fields.Browser:percentencode}", version: "${__value.raw:percentencode}" }), linkTitle: "Devices on this version" },
            "Share %": { unit: "percent", decimals: 1 } } }),
      L.table("Devices by browser version (Browser = $brand, Version = $version)", `${INV} SELECT DeviceName AS "Device", Brand AS "Browser", Version, ${X.dt("SyncedAt", 10)} AS "Last Seen", DeviceId AS "Machine Id"
          FROM b WHERE ${BV} ORDER BY DeviceName COLLATE NOCASE, Brand, Version`,
        { w: 12, h: 12, noValue: "No browser inventory data yet",
          cols: { Device: { width: 200, link: L.dash("sg-vuln-device", { device: "${__data.fields[\"Machine Id\"]}" }), linkTitle: "Open device detail" }, "Machine Id": { width: 120 } } }),
      L.row("Risk & Currency"),
      L.stat("Risky Browser Versions", `${TVM} SELECT COUNT(*) AS value FROM g`, { w: 8, color: "#E02020", drill: go({}), desc: "Versions with at least 1 CVE — rows of 'Browser Version Risk Detail'." }),
      L.stat("Devices on Risky Versions", `${TVM} SELECT COUNT(DISTINCT t.DeviceId) AS value FROM t CROSS JOIN g ON g.Brand = t.Brand AND g.Version = t.Version`,
        { w: 8, color: "#FF8C00", drill: go({}), desc: "Distinct devices running a risky browser version — listed in 'Devices on risky browser versions'." }),
      L.stat("Critical / High CVEs", `${TVM} SELECT SUM(CveCount) AS value FROM g WHERE Worst IN ('Critical', 'High')`,
        { w: 8, color: "#7E57C2", drill: [{ title: "Critical versions", url: go({ severity: "Critical" }) }, { title: "High versions", url: go({ severity: "High" }) }],
          desc: "Sum of CVE counts over browser versions whose worst severity is Critical or High (as the app)." }),
      L.bar("CVE Severity by Browser", `${TVM}, br AS (SELECT Brand FROM g GROUP BY Brand ORDER BY SUM(${SEV_RANK("Worst")}) DESC LIMIT 8)
          SELECT br.Brand AS "Browser", SUM(CASE WHEN g.Worst = 'Critical' THEN CveCount ELSE 0 END) AS "Critical", SUM(CASE WHEN g.Worst = 'High' THEN CveCount ELSE 0 END) AS "High",
            SUM(CASE WHEN g.Worst = 'Medium' THEN CveCount ELSE 0 END) AS "Medium", SUM(CASE WHEN g.Worst = 'Low' THEN CveCount ELSE 0 END) AS "Low"
          FROM br JOIN g ON g.Brand = br.Brand GROUP BY br.Brand ORDER BY SUM(${SEV_RANK("g.Worst")}) DESC`,
        { w: 10, h: 9, colors: { Critical: "#E02020", High: "#FF8C00", Medium: "#00B4D8", Low: "#4CAF50" },
          drill: [{ title: "Filter the risk detail to this browser", url: go({ brand: "${__data.fields.Browser:percentencode}" }) }] }),
      L.table("Risk Summary (CVEs by worst severity of the version)", `${TVM} SELECT v.s AS "Severity", COALESCE((SELECT SUM(CveCount) FROM g WHERE Worst = v.s), 0) AS "CVEs",
          (SELECT COUNT(*) FROM g WHERE Worst = v.s) AS "Versions"
        FROM (SELECT 1 AS o, 'Critical' AS s UNION ALL SELECT 2, 'High' UNION ALL SELECT 3, 'Medium' UNION ALL SELECT 4, 'Low') v ORDER BY v.o`,
        { w: 14, h: 9, filterable: false, desc: "Browser versions from the MDE software inventory cross-referenced against CVE data; only versions with at least one matched CVE count.",
          cols: { Severity: { width: 120, badge: sevColors, link: go({ severity: "${__value.raw}" }), linkTitle: "Filter the risk detail" } } }),
      L.table("Browser Version Risk Detail (Browser = $brand, Severity = $severity)", `${TVM},
          top AS (SELECT t.Brand,t.Version,MIN(t.CveId) AS CveId FROM t JOIN g ON g.Brand=t.Brand AND g.Version=t.Version
            WHERE COALESCE(t.CvssScore,0)=g.MaxCvss GROUP BY t.Brand,t.Version)
        SELECT g.Brand AS "Browser", g.Version, g.Worst AS "Severity", g.CveCount AS "CVE Count", ROUND(g.MaxCvss, 1) AS "Max CVSS",
          CASE g.HasExploit WHEN 1 THEN 'Yes' ELSE 'No' END AS "Exploit Available", g.Devices, top.CveId AS "Top CVE"
        FROM g LEFT JOIN top ON top.Brand = g.Brand AND top.Version = g.Version
        WHERE (\${brand:sqlstring} = 'All' OR g.Brand = \${brand:sqlstring}) AND (\${severity:sqlstring} = 'All' OR g.Worst = \${severity:sqlstring})
        ORDER BY ${SEV_RANK("g.Worst")} DESC, g.MaxCvss DESC`,
        { w: 24, h: 12, noValue: "No browser CVE matches found — run a Vulnerability sync (TVM export) and check that browsers appear in the software inventory.",
          cols: { Browser: { width: 100 }, Version: { width: 170, link: go({ brand: "${__data.fields.Browser:percentencode}", version: "${__value.raw:percentencode}" }), linkTitle: "Devices on this version" },
            Severity: { width: 100, badge: sevColors }, "Max CVSS": { steps: [[null, C.grey], [7, C.orange], [9, C.red]] },
            "Exploit Available": { width: 130, badge: { Yes: C.red } },
            "Top CVE": { width: 160, link: L.dash("sg-vuln-cve-explorer", { cve: "${__value.raw}", severity: "All", exploitable: "All" }), linkTitle: "Open CVE" } } }),
      L.table("Devices on risky browser versions (Browser = $brand, Version = $version)", `${TVM}
        SELECT t.DeviceName AS "Device", t.Brand AS "Browser", t.Version, COUNT(DISTINCT t.CveId) AS "CVEs", ROUND(MAX(t.CvssScore), 1) AS "Max CVSS",
          SUM(lower(t.Sev) = 'critical') AS "Critical rows", t.DeviceId AS "Machine Id"
        FROM t CROSS JOIN g ON g.Brand = t.Brand AND g.Version = t.Version
        WHERE (\${brand:sqlstring} = 'All' OR t.Brand = \${brand:sqlstring}) AND (\${version:sqlstring} = 'All' OR t.Version = \${version:sqlstring})
          AND (\${severity:sqlstring} = 'All' OR g.Worst = \${severity:sqlstring})
        GROUP BY t.DeviceId, t.DeviceName, t.Brand, t.Version ORDER BY 5 DESC, 4 DESC`,
        { w: 24, h: 12, noValue: "No devices on risky browser versions",
          cols: { Device: { width: 220, link: L.dash("sg-vuln-device", { device: "${__data.fields[\"Machine Id\"]}" }), linkTitle: "Open device detail" },
            "Max CVSS": { steps: [[null, C.grey], [7, C.orange], [9, C.red]] }, "Critical rows": { hidden: true } } })
    ];
  }
};
