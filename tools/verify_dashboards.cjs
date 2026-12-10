const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const Q = require("./query_runtime.cjs");
const args = process.argv.slice(2);
const i = args.indexOf("--out");
const dir = path.join(Q.ROOT, i < 0 ? "out-assessment" : args[i + 1]);
const resultsArg = args.indexOf("--results");
const resultsFile = resultsArg < 0 ? path.join(Q.ROOT, "tools", "validation-results.json") : args[resultsArg + 1];
const index = JSON.parse(fs.readFileSync(path.join(dir, "_index.json"), "utf8"));
const dashboards = new Map(index.map(d => [d.uid, JSON.parse(fs.readFileSync(path.join(dir, d.uid + ".json"), "utf8"))]));
dashboards.set("sg-home", JSON.parse(fs.readFileSync(path.join(dir, "sg-home.json"), "utf8")));
const db = new DatabaseSync(Q.snapshotPath(), { readOnly: true });
const clients = db.prepare("SELECT Name FROM Clients ORDER BY Name").all().map(r => r.Name);
const results = { dashboards: dashboards.size, clients: clients.length, queryExecutions: 0, reconciliations: 0,
  maxQueryMs: 0, failures: [], unsupportedDrillParameters: [] };
function check(name, fn) {
  try { fn(); }
  catch (error) { results.failures.push({ check: name, error: error.message }); }
}
function query(sql, client, variables) {
  const start = performance.now();
  const rows = db.prepare(Q.render(sql, client, variables)).all();
  const elapsed = performance.now() - start;
  results.queryExecutions++;
  results.maxQueryMs = Math.max(results.maxQueryMs, elapsed);
  if (elapsed > 2000) throw new Error(`Query took ${elapsed.toFixed(0)} ms, exceeding the 2000 ms requirement`);
  return rows;
}
const allLinks = dashboard => Q.panels(dashboard).flatMap(p => [
  ...(p.links || []), ...(p.fieldConfig?.defaults?.links || []),
  ...(p.fieldConfig?.overrides || []).flatMap(o => (o.properties || []).filter(p => p.id === "links").flatMap(p => p.value))
]).concat(dashboard.links || []);
for (const [uid, dashboard] of dashboards) {
  const variables = Q.defaults(dashboard);
  const names = new Set(dashboard.templating.list.map(v => v.name));
  check(`${uid}: variable uniqueness`, () => assert.equal(names.size, dashboard.templating.list.length));
  check(`${uid}: panel IDs`, () => assert.equal(new Set(Q.panels(dashboard).map(p => p.id)).size, Q.panels(dashboard).length));
  for (const link of allLinks(dashboard)) {
    const target = /\/d\/([a-zA-Z0-9_-]+)/.exec(link.url || "")?.[1];
    if (!target) continue;
    check(`${uid}: link target ${target}`, () => assert.ok(dashboards.has(target), "Dashboard target does not exist"));
    if (!dashboards.has(target)) continue;
    const accepted = new Set(dashboards.get(target).templating.list.map(v => v.name));
    for (const [, name] of (link.url || "").matchAll(/[?&]var-([a-zA-Z0-9_-]+)=/g)) {
      if (!accepted.has(name)) results.unsupportedDrillParameters.push({ source: uid, target, variable: name });
    }
  }
  for (const panel of Q.panels(dashboard)) {
    for (const target of panel.targets || []) {
      if (!target.queryText) continue;
      for (const client of clients) check(`${uid}: ${panel.title}: ${client}`, () => {
        const rows = query(target.queryText, client, variables);
        if (target.queryType === "time series" && rows.length) {
          assert.ok(Object.hasOwn(rows[0], "time"), "Time series is missing time");
          for (const row of rows) assert.ok(typeof row.time === "number", "Time must be Unix seconds");
        }
      });
    }
  }
  if (index.find(d => d.uid === uid)?.implementation === "evidence-only") {
    for (const table of index.find(d => d.uid === uid).sources) {
      const countPanel = dashboard.panels.find(p => p.title.endsWith(" evidence rows") && p.targets[0]?.queryText.includes(`= '${table}'`));
      const listPanel = dashboard.panels.find(p => p.title.includes("evidence (first 500") && p.targets[0]?.queryText.includes(`= '${table}'`));
      if (!countPanel || !listPanel) continue;
      for (const client of clients) check(`${uid}: ${table}: count-detail contract`, () => {
        const list = listPanel.targets[0].queryText.replace(/\s+ORDER BY t\.Id LIMIT 500\s*$/, "");
        const state = { ...variables, evidenceTable: table };
        const count = query(countPanel.targets[0].queryText, client, state)[0].value;
        const details = query(`SELECT COUNT(*) AS value FROM (${list})`, client, state)[0].value;
        assert.equal(count, details);
        const sample = query(listPanel.targets[0].queryText, client, state)[0];
        if (sample) {
          const selected = { ...state, record: String(sample["Record ID"]) };
          assert.equal(query(countPanel.targets[0].queryText, client, selected)[0].value, 1);
          assert.equal(query(listPanel.targets[0].queryText, client, selected).length, 1);
        }
        const invalid = { ...state, record: "missing'record", severity: "unknown'severity", status: "unknown'status" };
        assert.equal(query(countPanel.targets[0].queryText, client, invalid)[0].value, 0);
        results.reconciliations++;
      });
    }
  }
}
const S = require("../scope.js");
const overview = dashboards.get("sg-coach-overview");
const explorer = dashboards.get("sg-vuln-cve-explorer");
const scenario = dashboards.get("sg-reports-what-if");
for (const client of clients) {
  for (const machinegroup of ["All", "UnassignedGroup"]) check(`${client}: ${machinegroup}: overview/explorer/independent source`, () => {
    const v = { ...Q.defaults(explorer), machinegroup };
    for (const [overviewTitle, explorerTitle, predicate] of [
      ["Critical Vulnerabilities", "Critical", "t.VulnerabilitySeverityLevel='Critical'"],
      ["Exploitable CVEs", "Exploitable (public exploit)", S.exploit]
    ]) {
      const expected = query(`SELECT COUNT(DISTINCT t.CveId) AS value FROM ${S.tvm} AND ${predicate}`, client, v)[0].value;
      assert.equal(query(overview.panels.find(p => p.title === overviewTitle).targets[0].queryText, client, v)[0].value, expected);
      assert.equal(query(explorer.panels.find(p => p.title === explorerTitle).targets[0].queryText, client, v)[0].value, expected);
      results.reconciliations++;
    }
    const sample = query(`SELECT t.CveId FROM ${S.tvm} AND t.VulnerabilitySeverityLevel='Critical' LIMIT 1`, client, v)[0];
    if (!sample) return;
    const selected = { ...v, cve: sample.CveId, severity: "Critical" };
    const detailCount = query(explorer.panels.find(p => p.title === "Devices Affected (current scope)").targets[0].queryText, client, selected)[0].value;
    assert.equal(detailCount, query(`SELECT COUNT(DISTINCT t.DeviceId) AS value FROM ${S.tvm}
      AND t.CveId=\${cve:sqlstring} AND t.VulnerabilitySeverityLevel='Critical'`, client, selected)[0].value);
    const whatif = { ...Q.defaults(scenario), machinegroup, scenarioCve: sample.CveId };
    const outcome = query(scenario.panels.find(p => p.title === "Scenario outcome").targets[0].queryText, client, whatif)[0];
    const expectedResidual = query(`SELECT COUNT(DISTINCT t.DeviceId) AS value FROM ${S.tvm}
      AND t.VulnerabilitySeverityLevel='Critical' AND (t.CveId IS NULL OR t.CveId<>\${scenarioCve:sqlstring})`, client, whatif)[0].value;
    assert.equal(outcome["Critical devices after"], expectedResidual);
    assert.ok(outcome["Critical devices after"] <= outcome["Critical devices before"]);
    const unknown = query(scenario.panels.find(p => p.title === "Scenario outcome").targets[0].queryText, client,
      { ...whatif, scenarioCve: "not'observed" })[0];
    assert.equal(unknown["Critical devices after"], null);
    assert.match(unknown.Scenario, /^Unavailable/);
    results.reconciliations += 3;
  });
}
check("Quoted client inputs cannot change query structure", () => {
  const sql = Q.render("SELECT COUNT(*) AS value FROM Clients WHERE Name=${client:sqlstring}", "unknown' OR 1=1 --");
  assert.equal(db.prepare(sql).get().value, 0);
});
results.unsupportedDrillParameters = Array.from(new Map(results.unsupportedDrillParameters.map(p => [JSON.stringify(p), p])).values());
results.maxQueryMs = Math.round(results.maxQueryMs);
fs.writeFileSync(resultsFile, JSON.stringify(results, null, 2));
for (const failure of results.failures) console.error(`FAIL ${failure.check}: ${failure.error}`);
console.log(`${results.dashboards} dashboards; ${results.queryExecutions} all-client/state query executions; ${results.reconciliations} reconciliation checks; max ${results.maxQueryMs} ms; ${results.failures.length} failures`);
console.log(`${results.unsupportedDrillParameters.length} unsupported drill parameters are recorded for remediation.`);
db.close();
process.exitCode = results.failures.length || results.unsupportedDrillParameters.length ? 1 : 0;
