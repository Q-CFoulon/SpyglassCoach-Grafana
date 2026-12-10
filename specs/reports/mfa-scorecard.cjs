const E = require("../_evidence.js");
const A = require("../_analysis.js");
const L = require("../../lib.cjs");
const UID = "sg-reports-mfa-scorecard";
const CL = "${client:sqlstring}";
const POPULATION = "${mfaPopulation:sqlstring}";
const page = E.catalog.find(item => item.route === "/reports/mfa-scorecard");
if (!page) throw new Error("The MFA scorecard is missing from the cached route inventory.");
const evidence = E.make(page);
const populations = ["All", "Registered", "NotRegistered", "Unknown", "AdminWithoutMfa", "AdminUnknown", "AdminStatusUnknown"];
const unknown = alias => `(${alias}.IsMfaRegistered IS NULL OR ${alias}.IsMfaRegistered NOT IN (0,1))`;
const unknownAdmin = alias => `(${alias}.IsAdmin IS NULL OR ${alias}.IsAdmin NOT IN (0,1))`;
const populationFilter = alias => `(${POPULATION}='All'
  OR (${POPULATION}='Registered' AND ${alias}.IsMfaRegistered=1)
  OR (${POPULATION}='NotRegistered' AND ${alias}.IsMfaRegistered=0)
  OR (${POPULATION}='Unknown' AND ${unknown(alias)})
  OR (${POPULATION}='AdminWithoutMfa' AND ${alias}.IsAdmin=1 AND ${alias}.IsMfaRegistered=0)
  OR (${POPULATION}='AdminUnknown' AND ${alias}.IsAdmin=1 AND ${unknown(alias)})
  OR (${POPULATION}='AdminStatusUnknown' AND ${unknownAdmin(alias)}))`;
const scopedRows = `r.ClientName=${CL} AND (\${evidenceTable:sqlstring} IN ('All','MfaRegistrations'))
  AND (\${record:sqlstring}='All' OR CAST(r.Id AS TEXT)=\${record:sqlstring}) AND ${populationFilter("r")}`;

module.exports = {
  ...evidence,
  title: "MFA Scorecard",
  desc: "Observed MFA registration records, explicit unknowns, recorded history and client-scoped evidence.",
  note: "Client-wide snapshot records, not all enabled tenant users. Daily posture snapshots and current registration records can differ; application parity is not verified.",
  vars: [...evidence.vars, { name: "mfaPopulation", label: "MFA evidence population", type: "custom",
    query: populations.join(","), options: populations.map((value, i) => ({ text: value, value, selected: i === 0 })),
    current: { text: "All", value: "All" }, hide: 0 }],
  panels: () => {
    const go = (population, extra = {}) => L.dash(UID, { evidenceTable: "MfaRegistrations", record: "All",
      severity: "All", status: "All", mfaPopulation: population, ...extra });
    const count = predicate => `SELECT CASE WHEN COUNT(*)=0 THEN NULL
      ELSE COUNT(CASE WHEN ${predicate} THEN 1 END) END AS value FROM MfaRegistrations r WHERE r.ClientName=${CL}`;
    const card = (title, predicate, population, options = {}) => L.stat(title, count(predicate),
      { w: 4, noValue: "Not collected", drill: go(population), ...options });
    return [
      L.text("Reading this scorecard", "Cards count stored registration **records** for the selected client, not distinct users or the whole tenant. The population and record controls filter the detailed lists, not the client-wide cards. Unknown registration is separate from explicitly unregistered. A missing collection is not a safe zero.", { h: 4 }),
      L.row("Current observed registration"),
      L.stat("Observed registration records", `SELECT COUNT(*) AS value FROM MfaRegistrations WHERE ClientName=${CL}`,
        { w: 4, color: L.C.blue, drill: go("All") }),
      L.stat("Registered % of observed records", `SELECT CASE
          WHEN COUNT(*)=0 OR COUNT(CASE WHEN r.IsMfaRegistered IN (0,1) THEN 1 END)=0 THEN NULL
          ELSE ROUND(100.0*COUNT(CASE WHEN r.IsMfaRegistered=1 THEN 1 END)/COUNT(*),1) END AS value
        FROM MfaRegistrations r WHERE r.ClientName=${CL}`,
        { w: 4, unit: "percent", noValue: "No known registration states", drill: go("All"),
          desc: "Registered records divided by all observed records, including records with unknown registration state. It is not tenant-wide coverage." }),
      card("Registered records", "r.IsMfaRegistered=1", "Registered", { color: L.C.green }),
      card("Explicitly unregistered records", "r.IsMfaRegistered=0", "NotRegistered", { color: L.C.orange }),
      card("Unknown registration records", unknown("r"), "Unknown", { color: L.C.grey }),
      card("Admins without registered MFA", "r.IsAdmin=1 AND r.IsMfaRegistered=0", "AdminWithoutMfa", { color: L.C.red }),
      card("Admins with unknown registration", `r.IsAdmin=1 AND ${unknown("r")}`, "AdminUnknown", { color: L.C.grey }),
      card("Unknown admin status records", unknownAdmin("r"), "AdminStatusUnknown", { color: L.C.grey }),
      L.table("Registration collection context", `SELECT COUNT(*) AS "Observed records",MAX(r.SyncedAt) AS "Latest recorded sync",
          COUNT(CASE WHEN ${unknown("r")} THEN 1 END) AS "Unknown registration records",
          CASE WHEN COUNT(*)=0 THEN 'No registration records; check collection status'
            WHEN COUNT(CASE WHEN ${unknown("r")} THEN 1 END)>0 THEN 'Unknown registration states require investigation'
            ELSE 'Observed records only; tenant completeness is not established' END AS Interpretation
        FROM MfaRegistrations r WHERE r.ClientName=${CL}`,
        { w: 20, h: 4, links: [{ title: "Collection status", url: L.dash("sg-system-data-quality") }] }),
      L.table("Daily posture snapshot versus current records", `SELECT p.SnapshotDate AS "Snapshot day",p.CapturedAt AS "Snapshot captured",
          p.AdminsWithoutMfa AS "Daily admins without MFA",p.MfaRegisteredPct AS "Daily MFA registered %",
          (SELECT COUNT(*) FROM MfaRegistrations r WHERE r.ClientName=${CL} AND r.IsAdmin=1 AND r.IsMfaRegistered=0) AS "Current explicit admin records",
          (SELECT MAX(SyncedAt) FROM MfaRegistrations WHERE ClientName=${CL}) AS "Current registration sync",
          'Different capture times or source definitions are not proof of remediation' AS Interpretation
        FROM (SELECT 1) x LEFT JOIN (SELECT * FROM PostureSnapshots WHERE ClientName=${CL}
          ORDER BY SnapshotDate DESC,CapturedAt DESC,Id DESC LIMIT 1) p ON 1=1`,
        { h: 5, links: [{ title: "Recorded admin changes", url: L.dash("sg-changes", { since: "previous", tracked: "AdminsNoMfa", change: "All" }) }],
          desc: "The daily app snapshot and current registration records are separate observations; missing snapshot values remain unknown." }),
      L.row("Matching registration evidence"),
      L.table("MFA registration records (all matching rows)", `SELECT r.Id AS "Record ID",r.UserPrincipalName AS UPN,r.UserDisplayName AS Name,
          CASE WHEN r.IsMfaRegistered=1 THEN 'Registered' WHEN r.IsMfaRegistered=0 THEN 'Not registered' ELSE 'Unknown' END AS Registration,
          CASE WHEN r.IsAdmin=1 THEN 'Yes' WHEN r.IsAdmin=0 THEN 'No' ELSE 'Unknown' END AS Admin,
          CASE WHEN r.IsMfaCapable=1 THEN 'Yes' WHEN r.IsMfaCapable=0 THEN 'No' ELSE 'Unknown' END AS "MFA capable",
          r.MethodsRegistered AS Methods,r.SyncedAt AS "Recorded sync"
        FROM MfaRegistrations r WHERE ${scopedRows}
        ORDER BY CASE r.IsAdmin WHEN 1 THEN 0 WHEN 0 THEN 1 ELSE 2 END,
          CASE r.IsMfaRegistered WHEN 0 THEN 0 WHEN 1 THEN 1 ELSE 2 END,r.UserPrincipalName COLLATE NOCASE,r.Id`,
        { h: 12, noValue: "No matching records. Check collection status and the selected filters.",
          desc: "Uncapped matching records. The record link narrows to the exact snapshot row; use confirmed user matches for current account details.",
          cols: { "Record ID": { link: go("${mfaPopulation:percentencode}", { record: "${__value.raw:percentencode}" }), linkTitle: "Open this exact registration record" },
            Registration: { badge: { Registered: L.C.green, "Not registered": L.C.red, Unknown: L.C.grey } },
            Admin: { color: { Yes: L.C.orange, Unknown: L.C.grey } } } }),
      L.table("Confirmed current user matches", `WITH known AS (
          SELECT LOWER(UserPrincipalName) AS UPN FROM Users WHERE ClientName=${CL}
            AND UserPrincipalName IS NOT NULL AND TRIM(UserPrincipalName)<>'' AND LOWER(TRIM(UserPrincipalName))<>'all'
          GROUP BY LOWER(UserPrincipalName) HAVING COUNT(*)=1)
        SELECT r.Id AS "Record ID",r.UserPrincipalName AS UPN,r.UserDisplayName AS Name
        FROM MfaRegistrations r JOIN known u ON u.UPN=LOWER(r.UserPrincipalName)
        WHERE ${scopedRows} ORDER BY r.UserPrincipalName COLLATE NOCASE,r.Id`,
        { h: 8, noValue: "No unique current user matches for the selected registration records.",
          desc: "Only a unique same-client UPN match links to current user context; missing or ambiguous users remain in the registration evidence above.",
          cols: { UPN: { link: L.dash("sg-tactical-user", { upn: "${__value.raw:percentencode}" }), linkTitle: "Current user details" } } }),
      ...A.domainPanels(L, ["PostureSnapshots"]),
      ...E.tablesOf(page).flatMap(table => E.tablePanels(L, table, UID, {
        linkVars: { mfaPopulation: "${mfaPopulation:percentencode}" },
        ...(table === "MfaRegistrations" ? { filter: populationFilter("t"), cols: { "User Principal Name": {} } } : {})
      }))
    ];
  }
};
