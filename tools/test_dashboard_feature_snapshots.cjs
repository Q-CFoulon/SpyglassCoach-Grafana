const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const Q = require("./query_runtime.cjs");
const L = require("../lib.cjs");
const S = require("../scope.js");
const E = require("../specs/_evidence.js");
const A = require("../specs/_analysis.js");
const risks = require("../specs/reports/top-risks.cjs");
const posture = require("../specs/reports/posture-trend.cjs");
const changes = require("../specs/reports/what-changed.cjs");
const identity = require("../specs/reports/linked-risk.cjs");
const scenario = A.future().find(spec => spec.route === "/reports/what-if");
const workshops = A.future().filter(spec => ["/saw/evidence-pack", "/presentations/vpw-evidence-pack"].includes(spec.route));
const db = new DatabaseSync(Q.snapshotPath(), { readOnly: true });
const clients = db.prepare("SELECT Name FROM Clients ORDER BY Name").all().map(row => row.Name);
const defaults = spec => ({ machinegroup: "All", ...Object.fromEntries((spec.vars || []).map(v => [v.name, v.current.value])) });
const panel = (spec, title) => {
  const found = spec.panels(L).find(p => p.title === title && p.targets?.[0]?.queryText);
  assert.ok(found, `Missing query panel: ${title}`);
  return found;
};
let queries = 0, checks = 0, scenarios = 0, maxMs = 0;
const slow = new Map();
const timed = (p, client, state) => {
  const start = performance.now();
  const rows = db.prepare(Q.render(p.targets[0].queryText, client, state)).all();
  const elapsed = performance.now() - start;
  queries++;
  maxMs = Math.max(maxMs, elapsed);
  if (elapsed > 2000) {
    const previous = slow.get(p.title) || { count: 0, maxMs: 0 };
    slow.set(p.title, { count: previous.count + 1, maxMs: Math.max(previous.maxMs, elapsed) });
  }
  return rows;
};
const reference = (sql, client, state) => db.prepare(Q.render(sql, client, state)).get().value;
const equal = (actual, expected, message) => {
  assert.equal(actual, expected, message);
  checks++;
};
const usable = id => id != null && id.trim() !== "" && id.trim().toLowerCase() !== "all";

try {
  assert.ok(clients.length, "No clients found in the selected snapshot.");
  for (const client of clients) {
    const identityState = defaults(identity);
    for (const [title, focus] of [
      ["Users with a unique UPN", "All"], ["Users with observed active risk", "ActiveRisk"],
      ["Explicitly unregistered MFA", "UnregisteredMfa"], ["Unknown or ambiguous MFA", "UnknownMfa"],
      ["Active risk and unregistered MFA", "RiskAndUnregistered"],
      ["Active risk and recorded active roles", "RiskAndActiveRole"]
    ]) {
      const count = timed(panel(identity, title), client, identityState)[0].value;
      const roster = timed(panel(identity, "Linked identity records (all matching users)"), client, {
        ...identityState, identityFocus: focus
      });
      equal(roster.length, count, `${title} does not reconcile with its roster`);
    }

    const postureState = defaults(posture);
    const movement = timed(panel(posture, "QBR KPI movement"), client, postureState);
    const changeMovement = timed(panel(changes, "KPI movement: baseline vs latest snapshot"), client, defaults(changes));
    assert.ok(JSON.stringify(movement) === JSON.stringify(changeMovement), "QBR and What Changed comparisons differ");
    checks++;
    for (const p of posture.panels(L).filter(p => p.targets?.[0]?.queryText && p.title !== "QBR KPI movement"))
      timed(p, client, postureState);

    for (const spec of workshops) {
      const state = defaults(spec);
      for (const row of timed(panel(spec, "Workshop evidence availability (not approval)"), client, state)) {
        const source = row["Evidence source"];
        const value = timed(panel(spec, `${E.titleOf(source)} evidence rows`), client, {
          ...state, evidenceTable: source
        })[0].value;
        equal(value, row["Recorded rows"], "Workshop availability does not reconcile with source evidence");
      }
    }

    const selectedGroup = db.prepare(`SELECT MachineGroups FROM TvmExports
      WHERE ClientName=? AND MachineGroups IS NOT NULL AND TRIM(MachineGroups)<>''
        AND LOWER(TRIM(MachineGroups))<>'all'
      GROUP BY MachineGroups ORDER BY COUNT(*) DESC LIMIT 1`).get(client)?.MachineGroups;
    for (const machinegroup of ["All", ...(selectedGroup ? [selectedGroup] : [])]) {
      const riskState = { ...defaults(risks), machinegroup };
      for (const [title, focus] of [
        ["Observed keyed CVEs", "All"], ["Critical CVEs", "Critical"],
        ["CVEs with observed exploits", "Exploitable"], ["CVEs with an observed update", "UpdateAvailable"]
      ]) {
        const count = timed(panel(risks, title), client, riskState)[0].value;
        const rows = timed(panel(risks, "Prioritized CVEs (all matching records)"), client, {
          ...riskState, riskClass: focus
        });
        equal(rows.length, count, `${title} does not reconcile with its CVE list`);
      }
      for (const title of ["Recommendations explicitly referenced by scoped CVE records", "Active remediation tasks (client-wide, top 100)"])
        timed(panel(risks, title), client, riskState);

      const queryPanels = scenario.panels(L).filter(p => p.targets?.[0]?.queryText);
      const emptyState = { ...defaults(scenario), machinegroup, scenarioCve: "All", scenarioCve2: "All" };
      const unavailable = new Map(queryPanels.map(p => [p.title, timed(p, client, emptyState)]));
      assert.match(unavailable.get("Scenario outcome")[0].Scenario, /^Unavailable/);
      for (const p of queryPanels.filter(p => p.title !== "Scenario outcome"))
        equal(unavailable.get(p.title).length, 0, "An unselected scenario exposed detail rows");

      const cves = db.prepare(Q.render(`SELECT DISTINCT t.CveId FROM ${S.tvm}
        AND t.CveId IS NOT NULL AND TRIM(t.CveId)<>'' AND LOWER(TRIM(t.CveId))<>'all' LIMIT 2`,
        client, { machinegroup })).all().map(row => row.CveId);
      if (!cves.length) continue;
      const before = reference(`SELECT COUNT(DISTINCT t.DeviceId) AS value FROM ${S.tvm}
        AND t.VulnerabilitySeverityLevel='Critical'`, client, { machinegroup });
      let singleOutcome;
      for (const scenarioCve2 of ["All", ...(cves.length > 1 ? [cves[1]] : []), cves[0]]) {
        const state = { ...emptyState, scenarioCve: cves[0], scenarioCve2 };
        const byTitle = new Map(queryPanels.map(p => [p.title, timed(p, client, state)]));
        const outcome = byTitle.get("Scenario outcome")[0];
        const pairs = byTitle.get("Selected device and CVE pairs (all matching records)");
        const devices = new Set(pairs.map(row => row["Device ID"]));
        const expectedPairs = reference(`SELECT COUNT(*) AS value FROM (
          SELECT t.DeviceId,t.CveId FROM ${S.tvm}
          AND (t.CveId=\${scenarioCve:sqlstring} OR (LOWER(TRIM(\${scenarioCve2:sqlstring}))<>'all'
            AND t.CveId=\${scenarioCve2:sqlstring})) GROUP BY t.DeviceId,t.CveId)`, client, state);
        const expectedAfter = reference(`SELECT COUNT(DISTINCT t.DeviceId) AS value FROM ${S.tvm}
          AND t.VulnerabilitySeverityLevel='Critical' AND (t.CveId IS NULL OR
            (t.CveId<>\${scenarioCve:sqlstring} AND (LOWER(TRIM(\${scenarioCve2:sqlstring}))='all'
              OR t.CveId<>\${scenarioCve2:sqlstring})))`, client, state);
        equal(pairs.length, expectedPairs, "Selected device/CVE pairs differ from source evidence");
        equal(outcome["Device-CVE pairs removed"], pairs.length, "Scenario pair count does not reconcile");
        equal(outcome["Direct affected devices"], devices.size, "Scenario device count does not reconcile");
        equal(outcome["Critical devices before"], before, "Scenario baseline differs from source evidence");
        equal(outcome["Critical devices after"], expectedAfter, "Scenario residual differs from source evidence");
        assert.ok(expectedAfter <= before, "Scenario removed a CVE but increased critical devices");
        const navigable = byTitle.get("Selected devices with navigable IDs");
        equal(navigable.length, [...devices].filter(usable).length, "Navigable devices do not reconcile");
        assert.ok(navigable.every(row => devices.has(row["Device ID"]) && usable(row["Device ID"])));
        const known = byTitle.get("Residual critical exposure on affected devices (top 500)");
        const unknown = byTitle.get("Residual critical exposure without navigable IDs (top 500)");
        assert.ok(known.every(row => devices.has(row["Device ID"]) && usable(row["Device ID"]) && usable(row.CVE)));
        assert.ok(unknown.every(row => devices.has(row["Recorded device ID"]) &&
          (!usable(row["Recorded device ID"]) || !usable(row["Recorded CVE ID"]))));
        if (known.length < 500 && unknown.length < 500)
          equal(new Set([...known.map(row => row["Device ID"]), ...unknown.map(row => row["Recorded device ID"])]).size,
            outcome["Affected devices still critical"], "Residual evidence does not reconcile");
        if (scenarioCve2 === "All") singleOutcome = JSON.stringify(outcome);
        if (scenarioCve2 === cves[0])
          assert.ok(JSON.stringify(outcome) === singleOutcome, "Duplicate CVE selection changed the scenario");
        scenarios++;
      }
    }
  }
} finally {
  db.close();
}

console.log(`${clients.length} client snapshots; ${queries} measured queries; ${checks} reconciliation checks; ` +
  `${scenarios} populated scenarios; max ${Math.round(maxMs)} ms; ${[...slow.values()].reduce((n, item) => n + item.count, 0)} over 2000 ms.`);
for (const [title, result] of slow)
  console.error(`Slow panel: ${title}: ${result.count} execution(s), max ${Math.round(result.maxMs)} ms`);
if (slow.size) process.exitCode = 1;
