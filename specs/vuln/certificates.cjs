// /vuln/certificates (Vuln/Certificates.razor): MDE certificate inventory aggregated by thumbprint.
const { CL, choiceVar } = require("./_vuln.js");

// One row per thumbprint (as the app); Exp = days until expiry.
const CERTS = `(SELECT Thumbprint, MAX(IssuedTo) AS IssuedTo, MAX(IssuedBy) AS IssuedBy, MAX(ExpirationDate) AS ExpirationDate,
    julianday(MAX(ExpirationDate)) - julianday('now') AS Exp, MAX(SignatureAlgorithm) AS SignatureAlgorithm, MAX(KeySize) AS KeySize,
    MAX(SubjectType) AS SubjectType, COUNT(DISTINCT DeviceId) AS DeviceCount FROM Certificates WHERE ClientName = ${CL} GROUP BY Thumbprint) c`;
const WEAK = `(c.SignatureAlgorithm LIKE '%sha1%' OR c.SignatureAlgorithm LIKE '%md5%')`;
const EF = (exp, weak) => `('\${expiry}' = 'All' OR ('\${expiry}' = 'Expired' AND ${exp} < 0) OR ('\${expiry}' = '30d' AND ${exp} BETWEEN 0 AND 30)
  OR ('\${expiry}' = '90d' AND ${exp} BETWEEN 0 AND 90) OR ('\${expiry}' = 'Due30' AND ${exp} <= 30) OR ('\${expiry}' = 'Weak' AND ${weak}))`;
const TF = column => `(\${thumbprint:sqlstring}='All' OR ${column}=\${thumbprint:sqlstring})`;

module.exports = {
  route: "/vuln/certificates",
  title: "Certificate Inventory",
  desc: "MDE certificate inventory (certificateAssessmentByMachine) aggregated by thumbprint: expired, expiring and weak-signature certificates across the managed device fleet.",
  note: "KPI cards cover the client population; expiry and thumbprint variables filter the detail lists. Raw install rows and distinct certificates/devices are separate measures.",
  vars: [choiceVar("expiry", "Expiry", ["All", "Expired", "30d", "90d", "Due30", "Weak"]),
    { name: "thumbprint", label: "Certificate thumbprint (or All)", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const self = (v) => L.dash("sg-vuln-certificates", { expiry: v, thumbprint: "All" });
    const none = "No certificate inventory synced yet. Run a full sync (MDE certificate assessment) to populate this page.";
    return [
      L.row("Certificates"),
      L.stat("Unique Certificates", `SELECT COUNT(*) AS value FROM ${CERTS}`, { w: 3, color: C.teal, noValue: "0", drill: self("All"), drillTitle: "List all certificates" }),
      L.stat("Device installs", `SELECT COUNT(*) AS value FROM Certificates WHERE ClientName = ${CL}`, { w: 3, color: C.teal, drill: self("All"), desc: "Raw rows: one per device x certificate x path, enumerated in the raw install evidence list (capped at 2,000)." }),
      L.stat("Expired", `SELECT COUNT(*) AS value FROM ${CERTS} WHERE c.Exp < 0`,
        { w: 3, steps: [[null, C.green], [1, L.SEV.Critical]], desc: "Past expiration date.", drill: self("Expired"), drillTitle: "List the expired certificates" }),
      L.stat("Expiring ≤ 30d", `SELECT COUNT(*) AS value FROM ${CERTS} WHERE c.Exp BETWEEN 0 AND 30`,
        { w: 3, steps: [[null, C.green], [1, C.red]], desc: "Renew now.", drill: self("30d"), drillTitle: "List the certificates expiring within 30 days" }),
      L.stat("Expiring ≤ 90d", `SELECT COUNT(*) AS value FROM ${CERTS} WHERE c.Exp BETWEEN 0 AND 90`,
        { w: 3, steps: [[null, C.green], [1, C.orange]], desc: "Plan renewal.", drill: self("90d"), drillTitle: "List the certificates expiring within 90 days" }),
      L.stat("Weak Signature", `SELECT COUNT(*) AS value FROM ${CERTS} WHERE ${WEAK}`,
        { w: 3, steps: [[null, C.green], [1, C.red]], desc: "SHA-1 / MD5 signed.", drill: self("Weak"), drillTitle: "List the weak-signature certificates" }),
      L.stat("Devices Affected", `SELECT COUNT(DISTINCT DeviceId) AS value FROM Certificates WHERE ClientName = ${CL} AND ExpirationDate IS NOT NULL
          AND julianday(ExpirationDate) <= julianday('now', '+30 days')`,
        { w: 3, steps: [[null, C.green], [1, C.orange]], desc: "Devices holding expired or expiring (≤ 30d) certificate installs.", drill: self("Due30"), drillTitle: "List these devices" }),
      L.stat("Last synced", `SELECT CAST(strftime('%s', MAX(SyncedAt)) AS INTEGER) * 1000 AS value FROM Certificates WHERE ClientName = ${CL}`,
        { w: 3, unit: "dateTimeFromNow", color: C.grey, colorMode: "value", noValue: "—", drill: L.dash("sg-system-data-quality") }),
      L.table("Certificates by Expiry (soonest first)", `
        SELECT c.IssuedTo AS "Issued To", c.IssuedBy AS "Issued By", substr(c.ExpirationDate, 1, 10) AS Expires, CAST(ROUND(c.Exp) AS INTEGER) AS "Days left",
          c.SignatureAlgorithm AS Signature, c.KeySize AS "Key Size", c.SubjectType AS "Subject Type", c.DeviceCount AS Devices, c.Thumbprint
        FROM ${CERTS} WHERE ${EF("c.Exp", WEAK)} AND ${TF("c.Thumbprint")} ORDER BY c.ExpirationDate IS NULL, julianday(c.ExpirationDate)`,
        { w: 24, h: 14, noValue: none,
          cols: { "Days left": { width: 100, steps: [[null, L.SEV.Critical], [0, C.red], [30.0001, C.orange], [90.0001, C.green]], bg: true },
            Signature: { width: 120, color: { sha1RSA: C.red, md5RSA: C.red } }, Devices: { width: 90 }, Expires: { width: 110 },
            Thumbprint: { link: L.dash("sg-vuln-certificates", { expiry: "${expiry:percentencode}", thumbprint: "${__value.raw:percentencode}" }) } } }),
      L.table("Devices holding the filtered certificates", `
        SELECT MAX(x.DeviceName) AS Device, x.DeviceId AS "Device ID", COUNT(DISTINCT x.Thumbprint) AS Certificates, MIN(substr(x.ExpirationDate, 1, 10)) AS "Soonest expiry",
          SUM(julianday(x.ExpirationDate) < julianday('now')) AS "Expired installs", MAX(x.RbacGroupName) AS "Device group"
        FROM Certificates x WHERE x.ClientName = ${CL} AND ${TF("x.Thumbprint")} AND ${EF("(julianday(x.ExpirationDate) - julianday('now'))", "(x.SignatureAlgorithm LIKE '%sha1%' OR x.SignatureAlgorithm LIKE '%md5%')")}
        GROUP BY x.DeviceId ORDER BY 4`,
        { w: 24, h: 10, noValue: none,
          cols: { Device: { width: 260, link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]}' }), linkTitle: "Open device" }, "Device ID": { hidden: true },
            "Expired installs": { steps: [[null, C.green], [1, C.red]] } } }),
      L.table("Raw certificate install evidence (first 2,000)", `SELECT x.Id AS "Record ID",x.DeviceId AS "Device ID",x.DeviceName AS Device,
          x.Thumbprint,x.Path,x.ExpirationDate AS Expires,x.SignatureAlgorithm AS Signature,x.SyncedAt
        FROM Certificates x WHERE x.ClientName=${CL} AND ${TF("x.Thumbprint")}
          AND ${EF("(julianday(x.ExpirationDate)-julianday('now'))", "(x.SignatureAlgorithm LIKE '%sha1%' OR x.SignatureAlgorithm LIKE '%md5%')")}
        ORDER BY x.Id LIMIT 2000`, { h: 12, noValue: none, cols: {
          "Device ID": { link: L.dash("sg-vuln-device", { device: "${__value.raw:percentencode}" }) },
          Thumbprint: { link: L.dash("sg-vuln-certificates", { expiry: "${expiry:percentencode}", thumbprint: "${__value.raw:percentencode}" }) }
        } }),
    ];
  }
};
