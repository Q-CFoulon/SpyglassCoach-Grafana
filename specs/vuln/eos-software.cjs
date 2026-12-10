// /vuln/eos-software (Vuln/EosSoftware.razor): software past its vendor end-of-support date (all synced devices, as the app).
const { CL } = require("./_vuln.js");

const EOS = `SoftwareInventory s WHERE s.ClientName = ${CL} AND s.EndOfSupportDate IS NOT NULL AND s.EndOfSupportDate < date('now')`;
const VF = `('\${software}' IN ('All', '') OR s.SoftwareName = '\${software}')`;

module.exports = {
  route: "/vuln/eos-software",
  title: "End-of-Support Software",
  desc: "Software installations that have passed their vendor end-of-support date and no longer receive security updates.",
  note: "EOS = EndOfSupportDate before today (UTC), as the app · not active-filtered (the app's page is not) · variable software filters the device list",
  vars: [{ name: "software", label: "Software", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const self = (o) => L.dash("sg-vuln-eos-software", { software: "All", ...o });
    return [
      L.row("End-of-support software"),
      L.stat("EOS Software Instances", `SELECT COUNT(*) AS value FROM ${EOS}`,
        { w: 6, color: "#E02020", noValue: "0", drill: self({}), drillTitle: "List the EOS installs" }),
      L.stat("Affected Devices", `SELECT COUNT(DISTINCT s.DeviceId) AS value FROM ${EOS}`, { w: 6, color: "#FFC107", drill: self({}), drillTitle: "List the EOS installs" }),
      L.stat("Distinct EOS Products", `SELECT COUNT(*) AS value FROM (SELECT DISTINCT s.SoftwareVendor, s.SoftwareName, s.SoftwareVersion FROM ${EOS})`,
        { w: 6, color: "#2196F3", drill: self({}), drillTitle: "EOS breakdown" }),
      L.stat("EOS Percentage", `SELECT 100.0 * (SELECT COUNT(*) FROM ${EOS}) / NULLIF((SELECT COUNT(*) FROM SoftwareInventory WHERE ClientName = ${CL}), 0) AS value`,
        { w: 6, unit: "percent", decimals: 1, steps: [[null, C.green], [10.0001, C.red]], noValue: "No Software Inventory Data Available", drill: self({}),
          desc: "EOS instances / all software inventory records of the client (red above 10%)." }),
      L.table("EOS Software Breakdown (by device count)", `
        SELECT s.SoftwareVendor AS Vendor, s.SoftwareName AS Software, s.SoftwareVersion AS Version, substr(s.EndOfSupportDate, 1, 10) AS "EOS Date",
          MAX(COALESCE(s.NumberOfWeaknesses, 0)) AS Weaknesses, COUNT(DISTINCT s.DeviceId) AS "Device Count"
        FROM ${EOS} GROUP BY s.SoftwareVendor, s.SoftwareName, s.SoftwareVersion, s.EndOfSupportDate ORDER BY 6 DESC`,
        { w: 24, h: 12, noValue: "No End-of-Support Software Detected",
          desc: "Remediation list: upgrade or remove these products. Click a product to list its devices.",
          cols: { Software: { width: 280, link: self({ software: "${__value.raw:percentencode}" }), linkTitle: "List the devices" }, "EOS Date": { width: 110 },
            Weaknesses: { width: 110, steps: [[null, C.green], [1, C.amber], [10, C.orange], [50, C.red]] }, "Device Count": { width: 120 } } }),
      L.table("EOS Software by Device", `
        SELECT s.DeviceName AS Device, s.DeviceId AS "Device ID", s.SoftwareVendor AS Vendor, s.SoftwareName AS Software, s.SoftwareVersion AS Version,
          COALESCE(s.NumberOfWeaknesses, 0) AS Weaknesses, substr(s.EndOfSupportDate, 1, 10) AS "EOS Date",
          CAST(julianday(date('now')) - julianday(substr(s.EndOfSupportDate, 1, 10)) AS INTEGER) AS "Days Past EOS"
        FROM ${EOS} AND ${VF} ORDER BY s.SoftwareVendor, s.SoftwareName, s.DeviceName`,
        { w: 24, h: 16, noValue: "No software matches the current filter criteria.",
          cols: { Device: { width: 240, link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]}' }), linkTitle: "Open device" }, "Device ID": { hidden: true },
            Weaknesses: { width: 100 }, "EOS Date": { width: 110 }, "Days Past EOS": { width: 120, steps: [[null, C.amber], [365, C.orange], [1095, C.red]] } } }),
    ];
  }
};
