// /vuln/software-inventory (Vuln/SoftwareInventory.razor): per-device software inventory on active devices.
const { CL, ACTIVE, choiceVar } = require("./_vuln.js");

const S = `SoftwareInventory s WHERE s.ClientName = ${CL} AND s.DeviceId IN (${ACTIVE})`;
const VF = `('\${vendor}' IN ('All', '') OR s.SoftwareVendor = '\${vendor}') AND ('\${weak}' = 'All' OR s.NumberOfWeaknesses > 0)`;

module.exports = {
  route: "/vuln/software-inventory",
  title: "Software Inventory",
  desc: "Software installed on active devices with weakness counts and end-of-support status; top vendors by weakness count.",
  note: "variables vendor / weak filter the grid (set by the vendor bars and KPIs) · grid capped at the top 2,000 rows by weaknesses",
  vars: [{ name: "vendor", label: "Vendor", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    choiceVar("weak", "With weaknesses", ["All", "Yes"])],
  panels: (L) => {
    const { C } = L;
    const self = (o) => L.dash("sg-vuln-software-inventory", { vendor: "All", weak: "All", ...o });
    return [
      L.row("Software on active devices"),
      L.stat("Total Software", `SELECT COUNT(*) AS value FROM ${S}`, { w: 8, color: C.blue, desc: "Software records (device x product x version) on active devices.",
        drill: self({}), drillTitle: "List the software" }),
      L.stat("Vendors", `SELECT COUNT(DISTINCT s.SoftwareVendor) AS value FROM ${S} AND s.SoftwareVendor IS NOT NULL`,
        { w: 8, color: C.navy, desc: "Distinct software vendors on active devices (the app's export KPI counts only its top-10 vendor list).", drill: self({}), drillTitle: "List the software" }),
      L.stat("With Weaknesses", `SELECT COUNT(*) AS value FROM ${S} AND s.SoftwareVendor IS NOT NULL AND s.NumberOfWeaknesses > 0`,
        { w: 8, steps: [[null, C.green], [1, "#ff9800"]], desc: "Software records with at least one known weakness.", drill: self({ weak: "Yes" }), drillTitle: "List the software with weaknesses" }),
      L.bargauge("Top Vendors by Weakness Count", `SELECT s.SoftwareVendor AS Vendor, SUM(COALESCE(s.NumberOfWeaknesses, 0)) AS Weaknesses FROM ${S} AND s.SoftwareVendor IS NOT NULL
          GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
        { w: 24, h: 9, color: "#ff9800", desc: "Sum of NumberOfWeaknesses per vendor across active devices (top 10).",
          drill: self({ vendor: '${__data.fields["Vendor"]:percentencode}', weak: "Yes" }), drillTitle: "List this vendor's software" }),
      L.table("Software (top 2,000 by weaknesses)", `
        SELECT s.DeviceName AS Device, s.DeviceId AS "Device ID", s.SoftwareVendor AS Vendor, s.SoftwareName AS Software, s.SoftwareVersion AS Version,
          s.NumberOfWeaknesses AS Weaknesses, CASE WHEN s.EndOfSupportStatus = 1 THEN 'EOS' ELSE '' END AS "EOS Status", substr(s.EndOfSupportDate, 1, 10) AS "EOS Date"
        FROM ${S} AND ${VF} ORDER BY s.NumberOfWeaknesses DESC LIMIT 2000`,
        { w: 24, h: 16, noValue: "No software inventory for this client",
          cols: { Device: { width: 240, link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]}' }), linkTitle: "Open device" }, "Device ID": { hidden: true },
            Vendor: { width: 160, link: self({ vendor: "${__value.raw:percentencode}" }), linkTitle: "Filter to this vendor" },
            Weaknesses: { width: 110, steps: [[null, C.green], [1, C.amber], [10, C.orange], [50, C.red]] }, "EOS Status": { width: 90, badge: { EOS: C.red } }, "EOS Date": { width: 110 } } }),
    ];
  }
};
