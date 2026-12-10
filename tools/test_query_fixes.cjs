const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const Q = require("./query_runtime.cjs");
const L = require("../lib.cjs");
const S = require("../scope.js");
const db = new DatabaseSync(Q.snapshotPath(), { readOnly: true });
const clients = db.prepare("SELECT Name FROM Clients ORDER BY Name").all().map(r => r.Name);
let tests = 0, maxMs = 0;
const slowQueries = [];
for (const spec of [
  require("../specs/coach/overview.cjs"),
  require("../specs/vuln/missing-updates.cjs"),
  require("../specs/tactical/browser-activity.cjs")
]) {
  const variables = { machinegroup: "All", ...Object.fromEntries((spec.vars || []).map(v => [v.name, v.current.value])) };
  for (const panel of spec.panels(L).filter(p => /^(Insight|Affected Devices|Updates to deploy|Browser Version Risk Detail|Devices on risky browser versions)/.test(p.title))) {
    for (const client of clients) {
      const start = performance.now();
      const rows = db.prepare(Q.render(panel.targets[0].queryText, client, variables)).all();
      const ms = performance.now() - start;
      maxMs = Math.max(ms, maxMs);
      if (ms >= 2000) slowQueries.push(`${spec.route}: ${panel.title} exceeded 2 seconds (${Math.round(ms)} ms)`);
      assert.ok(Array.isArray(rows));
      tests++;
    }
  }
}
const coach = require("../specs/coach/overview.cjs").panels(L);
const denominatorQuality = coach.find(p => p.title === "Cloud score denominators (raw app-parity inputs)").targets[0].queryText;
const insight = coach.find(p => p.title === "Insight").targets[0].queryText;
const critical = coach.find(p => p.title === "Critical Vulnerabilities").targets[0].queryText;
const exploitable = coach.find(p => p.title === "Exploitable CVEs").targets[0].queryText;
const reference = `SELECT COUNT(DISTINCT CASE WHEN VulnerabilitySeverityLevel='Critical' THEN CveId END) AS critical,
  COUNT(DISTINCT CASE WHEN ExploitabilityLevel IN ('ExploitIsPublic','ExploitIsVerified','ExploitIsInKit') THEN CveId END) AS exploitable
  FROM TvmExports WHERE ClientName=\${client:sqlstring} AND ${S.group()} AND DeviceId IN ${S.active}`;
for (const client of clients) {
  for (const machinegroup of ["All", "UnassignedGroup"]) {
    const vars = { machinegroup };
    const expected = db.prepare(Q.render(reference, client, vars)).get();
    assert.equal(db.prepare(Q.render(critical, client, vars)).get().value, expected.critical);
    assert.equal(db.prepare(Q.render(exploitable, client, vars)).get().value, expected.exploitable);
    const description = db.prepare(Q.render(insight, client, vars)).get().Insight;
    if (!description.startsWith("No posture")) assert.ok(description.includes(
      `${expected.critical.toLocaleString("en-US")} critical and ${expected.exploitable.toLocaleString("en-US")} exploitable`));
    tests++;
  }
}
const fixture = new DatabaseSync(":memory:");
try {
  fixture.exec(`CREATE TABLE TvmExports(ClientName TEXT,MachineGroups TEXT,DeviceId TEXT,CveId TEXT,VulnerabilitySeverityLevel TEXT,ExploitabilityLevel TEXT);
    CREATE TABLE ActiveMachines(ClientName TEXT,MachineId TEXT);
    CREATE INDEX fixture_tvm_scope ON TvmExports(ClientName,MachineGroups,DeviceId);
    INSERT INTO ActiveMachines VALUES ('Fixture','d1'),('Fixture','d2'),('Other','d1');
    INSERT INTO TvmExports VALUES
      ('Fixture',NULL,'d1','CVE-A','Critical','NoExploit'),
      ('Fixture','UnassignedGroup','d1','CVE-B','High','ExploitIsPublic'),
      ('Fixture','Engineering','d2','CVE-A','Medium','ExploitIsVerified'),
      ('Fixture','Engineering','d2','CVE-D','Critical','NoExploit'),
      ('Fixture','Engineering','inactive','CVE-C','Critical','ExploitIsPublic'),
      ('Other','Engineering','d1','CVE-X','Critical','ExploitIsPublic');`);
  for (const [machinegroup, expectedCritical, expectedExploitable] of [
    ["All", 2, 2], ["UnassignedGroup", 0, 1], ["Engineering", 1, 1], ["Unknown", 0, 0]
  ]) {
    const vars = { machinegroup };
    assert.equal(fixture.prepare(Q.render(critical, "Fixture", vars)).get().value, expectedCritical);
    assert.equal(fixture.prepare(Q.render(exploitable, "Fixture", vars)).get().value, expectedExploitable);
    const actual = fixture.prepare(Q.render(`SELECT COUNT(*) AS rows FROM ${S.tvm}`, "Fixture", vars)).get().rows;
    assert.equal(actual, fixture.prepare(Q.render(`SELECT COUNT(*) AS rows FROM TvmExports WHERE ClientName=\${client:sqlstring}
      AND ${S.group()} AND DeviceId IN ${S.active}`, "Fixture", vars)).get().rows,
      "Group-indexed scope must preserve raw rows, NULL groups and client/active-device boundaries");
    tests++;
  }
  fixture.exec(`INSERT INTO ActiveMachines VALUES ('Fixture','d1'),('Fixture',NULL);
    INSERT INTO TvmExports VALUES ('Fixture',NULL,'d1','CVE-A','Critical','NoExploit');`);
  const criticalDevices = S.tvmDeviceCount("t.VulnerabilitySeverityLevel='Critical'");
  const referenceDevices = `SELECT COUNT(DISTINCT t.DeviceId) AS value FROM ${S.tvm} AND t.VulnerabilitySeverityLevel='Critical'`;
  for (const [machinegroup, expected] of [["All", 2], ["UnassignedGroup", 0], ["Engineering", 1], ["Unknown", 0]]) {
    const state = { machinegroup };
    assert.equal(fixture.prepare(Q.render(criticalDevices, "Fixture", state)).get().value, expected);
    assert.equal(fixture.prepare(Q.render(criticalDevices, "Fixture", state)).get().value,
      fixture.prepare(Q.render(referenceDevices, "Fixture", state)).get().value);
    tests++;
  }
  fixture.exec(`ALTER TABLE TvmExports ADD COLUMN SecurityUpdateAvailable TEXT;
    UPDATE TvmExports SET SecurityUpdateAvailable='true' WHERE CveId IN ('CVE-A','CVE-D');`);
  const missingUpdates = require("../specs/vuln/missing-updates.cjs").panels(L).find(p => p.title === "Affected Devices").targets[0].queryText;
  for (const [machinegroup, severity, device, expected] of [
    ["All", "All", "All", 2], ["Engineering", "Critical", "All", 1],
    ["All", "Critical", "d1", 1], ["All", "All", "d1' OR 1=1 --", 0]
  ]) {
    assert.equal(fixture.prepare(Q.render(missingUpdates, "Fixture", { machinegroup, severity, device })).get().value, expected);
    tests++;
  }
  fixture.exec(`ALTER TABLE TvmExports ADD COLUMN DeviceName TEXT;
    ALTER TABLE TvmExports ADD COLUMN SoftwareName TEXT;
    ALTER TABLE TvmExports ADD COLUMN SoftwareVersion TEXT;
    ALTER TABLE TvmExports ADD COLUMN CvssScore REAL;
    INSERT INTO ActiveMachines VALUES ('Fixture','d3');
    INSERT INTO TvmExports(ClientName,MachineGroups,DeviceId,CveId,VulnerabilitySeverityLevel,ExploitabilityLevel,DeviceName,SoftwareName,SoftwareVersion,CvssScore) VALUES
      ('Fixture',NULL,'d1','CVE-BROWSER-A','Critical','NoExploit','Same name','google chrome','1.0',9.8),
      ('Fixture',NULL,'d1','CVE-BROWSER-A','Critical','NoExploit','Same name','google chrome','1.0',9.8),
      ('Fixture','Engineering','d2','CVE-BROWSER-B','High','ExploitIsPublic','Same name','google chrome','1.0',7),
      ('Fixture','Engineering','d2',NULL,'Low','NoExploit','Same name','google chrome','1.0',4),
      ('Fixture','Engineering','d3',NULL,'Low','NoExploit','Third device','google chrome','1.0',3),
      ('Fixture','Engineering','d2','CVE-BROWSER-C','High','NoExploit','Same name','google chrome','2.0',8),
      ('Fixture','Engineering','inactive','CVE-INACTIVE','Critical','NoExploit','Inactive','google chrome','2.0',10),
      ('Other','Engineering','d1','CVE-FOREIGN','Critical','NoExploit','Other client','google chrome','1.0',10);`);
  const browser = require("../specs/tactical/browser-activity.cjs");
  const browserPanels = browser.panels(L);
  const details = browserPanels.find(p => p.title.startsWith("Devices on risky browser versions")).targets[0].queryText;
  const deviceCount = browserPanels.find(p => p.title === "Devices on Risky Versions").targets[0].queryText;
  for (const [machinegroup, severity, expectedIds] of [
    ["All", "Critical", ["d1", "d2", "d3"]],
    ["All", "High", []],
    ["Engineering", "High", ["d2", "d3"]],
    ["Unknown", "All", []]
  ]) {
    const vars = { machinegroup, severity, brand: "Chrome", version: "1.0" };
    const rows = fixture.prepare(Q.render(details, "Fixture", vars)).all();
    assert.deepEqual(rows.map(row => row["Machine Id"]).sort(), expectedIds);
    if (machinegroup === "All" && severity === "Critical") {
      assert.equal(rows.find(row => row["Machine Id"] === "d1")["CVEs"], 1);
      assert.equal(rows.find(row => row["Machine Id"] === "d1")["Critical rows"], 2);
      assert.equal(rows.find(row => row["Machine Id"] === "d2")["Critical rows"], 0,
        "Severity selection applies to the version's worst severity, not each device's rows");
      assert.equal(rows.find(row => row["Machine Id"] === "d3")["CVEs"], 0,
        "A null-CVE device remains visible when its shared browser version has CVEs");
      assert.equal(fixture.prepare(Q.render(deviceCount, "Fixture", vars)).get().value, 3);
    }
    tests++;
  }
} finally { fixture.close(); }
const scoreFixture = new DatabaseSync(":memory:");
try {
  scoreFixture.exec(`CREATE TABLE SecurityScores(Id INTEGER,ClientName TEXT,SubscriptionId TEXT,SyncedAt TEXT,MaxScore REAL,Percentage REAL);
    INSERT INTO SecurityScores VALUES (1,'Fixture','s1','2026-11-22',100,80),(2,'Fixture','s1','2026-11-23',0,0),
      (3,'Fixture','s2','2026-11-23',100,60),(4,'Other','s1','2026-11-24',0,0);`);
  const quality = scoreFixture.prepare(Q.render(denominatorQuality, "Fixture", {})).get();
  assert.equal(quality["Latest subscription observations"], 2);
  assert.equal(quality["Undefined denominators"], 1);
  assert.match(quality.Interpretation, /not validated risk estimates/);
  const missing = scoreFixture.prepare(Q.render(denominatorQuality, "Unknown", {})).get();
  assert.match(missing.Interpretation, /Not collected/);
  tests += 2;
} finally { scoreFixture.close(); }
const posture = require("../specs/coach/overview.cjs").panels(L).find(p => p.title === "Posture Index").targets[0].queryText;
for (const client of clients) {
  const scores = db.prepare("SELECT SubscriptionId,Percentage FROM SecurityScores WHERE ClientName=? ORDER BY SyncedAt DESC,Id DESC").all(client);
  const latest = new Map();
  for (const score of scores) if (!latest.has(score.SubscriptionId)) latest.set(score.SubscriptionId, score.Percentage);
  const percentages = [...latest.values()].filter(value => value !== null);
  const exposure = db.prepare("SELECT Score FROM ExposureScoreOrg WHERE ClientName=? ORDER BY SyncedAt DESC LIMIT 1").get(client)?.Score;
  const signals = [];
  if (latest.size) signals.push(percentages.length ? percentages.reduce((total, value) => total + value, 0) / percentages.length : null);
  if (exposure !== undefined && exposure !== null) signals.push(Math.max(0, Math.min(100, 100 - exposure)));
  const expected = !signals.length || signals.includes(null) ? null : signals.reduce((total, value) => total + value, 0) / signals.length;
  assert.equal(db.prepare(Q.render(posture, client, {})).get().value, expected, "Single-pass posture aggregation must preserve latest-subscription and missing-signal semantics");
  tests++;
}
const explorer = require("../specs/vuln/cve-explorer.cjs");
const panels = explorer.panels(L);
const list = panels.find(p => p.title.startsWith("Vulnerabilities (")).targets[0].queryText;
const count = panels.find(p => p.title === "Devices Affected (current scope)").targets[0].queryText;
for (const client of clients) {
  for (const machinegroup of ["All", "UnassignedGroup"]) {
    const vars = { machinegroup, cve: "All", severity: "Critical", exploitable: "All" };
    const rows = db.prepare(Q.render(list, client, vars)).all();
    assert.ok(rows.every(r => r.Severity === "Critical"), "Catalog severity must not overwrite scoped exposure severity");
    if (rows.length) {
      const selected = { ...vars, cve: rows[0]["CVE ID"] };
      const expected = db.prepare(Q.render(`SELECT COUNT(DISTINCT t.DeviceId) AS value FROM ${S.tvm}
        AND t.CveId=\${cve:sqlstring} AND t.VulnerabilitySeverityLevel='Critical'`, client, selected)).get().value;
      assert.equal(db.prepare(Q.render(count, client, selected)).get().value, expected);
    }
    const invalid = { ...vars, cve: "unknown' OR 1=1 --" };
    assert.equal(db.prepare(Q.render(count, client, invalid)).get().value, 0);
    tests++;
  }
}
db.close();
assert.equal(slowQueries.length, 0, `${tests} source correctness cases completed; latency failures:\n${slowQueries.join("\n")}`);
console.log(`${tests} focused source-query/performance checks passed; max ${Math.round(maxMs)} ms. Saved dashboard JSON was not rebuilt.`);
