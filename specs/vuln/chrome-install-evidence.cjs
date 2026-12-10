// /vuln/chrome-install-evidence (Vuln/ChromeInstallEvidence.razor): Chrome x86 / x64 launch evidence per device.
const { CL, choiceVar } = require("./_vuln.js");

module.exports = {
  route: "/vuln/chrome-install-evidence",
  title: "Chrome Install Evidence",
  desc: "Chrome process telemetry distinguishing x86, x64, mixed, and unknown launch evidence. It complements software inventory when patch tooling targets only one Chrome architecture.",
  note: "variable arch filters the grid (set by the KPIs)",
  vars: [choiceVar("arch", "Architecture", ["All", "x86", "x64", "mixed", "unknown"])],
  panels: (L) => {
    const { C } = L;
    const ARCH = { x86: C.orange, x64: C.green, mixed: C.blue, unknown: C.grey };
    const k = (title, a) => L.stat(title, `SELECT COUNT(*) AS value FROM ChromeInstallEvidence WHERE ClientName = ${CL} AND LOWER(DetectedArchitecture) = '${a}'`,
      { w: 6, color: ARCH[a], drill: L.dash("sg-vuln-chrome-install-evidence", { arch: a }), drillTitle: `List the ${a} devices` });
    return [
      L.row("Launch evidence by architecture"),
      k("x86 Evidence", "x86"), k("x64 Evidence", "x64"), k("Mixed Evidence", "mixed"), k("Unknown", "unknown"),
      L.table("Chrome install evidence (by launches)", `
        SELECT DeviceName AS Device, DeviceId AS "Device ID", DetectedArchitecture AS Architecture, TotalLaunchCount AS Launches, X86LaunchCount AS X86,
          X64LaunchCount AS X64, UnknownLaunchCount AS Unknown, substr(FirstSeen, 1, 10) AS "First Seen", substr(LastSeen, 1, 10) AS "Last Seen",
          FolderPaths AS "Folder Paths", UserAccounts AS "User Accounts"
        FROM ChromeInstallEvidence WHERE ClientName = ${CL} AND ('\${arch}' = 'All' OR LOWER(DetectedArchitecture) = '\${arch}')
        ORDER BY TotalLaunchCount DESC`,
        { w: 24, h: 16, noValue: "No Chrome install evidence for this client",
          cols: { Device: { width: 260, link: L.dash("sg-vuln-device", { device: '${__data.fields["Device ID"]}' }), linkTitle: "Open device" }, "Device ID": { hidden: true },
            Architecture: { width: 110, badge: ARCH }, Launches: { width: 90 }, X86: { width: 70 }, X64: { width: 70 }, Unknown: { width: 80 } } }),
    ];
  }
};
