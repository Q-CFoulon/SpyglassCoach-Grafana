const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const Q = require("./query_runtime.cjs");
const L = require("../lib.cjs");
const files = [
  "coach/overview", "reports/what-changed", "tactical/attack-paths", "tactical/incidents",
  "tactical/sign-in-logs", "vuln/misconfigurations", "vuln/remediation-tasks",
  "vuln/certificates", "vuln/cve-explorer", "vuln/eos-software", "vuln/exposure-score",
  "vuln/overview", "vuln/recommendation"
];
const specs = files.map(f => require(path.join(Q.ROOT, "specs", f + ".cjs")));
const needs = new Set(["stat", "gauge", "barchart", "piechart", "bargauge", "timeseries"]);
const uidOf = spec => spec.uid || "sg-" + spec.route.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
const defaults = spec => ({ machinegroup: "All", ...Object.fromEntries((spec.vars || []).map(v => [v.name, v.current.value])) });
const known = new Set(JSON.parse(fs.readFileSync(path.join(Q.ROOT, "out-assessment", "_index.json"), "utf8")).map(d => d.uid));
known.add("sg-home");
let checks = 0;
for (const spec of specs) {
  for (const p of spec.panels(L).flat()) {
    if (!needs.has(p.type)) continue;
    const links = p.fieldConfig?.defaults?.links || [];
    assert.ok(links.length, `${spec.route}: ${p.title} has no data drill`);
    for (const link of links) {
      const target = /\/d\/([\w-]+)/.exec(link.url)?.[1];
      if (target) assert.ok(known.has(target), `${p.title} points at missing dashboard ${target}`);
      if (target === uidOf(spec)) {
        const accepted = new Set(["client", ...Object.keys(defaults(spec))]);
        for (const [, name] of link.url.matchAll(/[?&]var-([\w-]+)=/g))
          assert.ok(accepted.has(name), `${p.title} passes unsupported self-filter ${name}`);
      }
    }
    checks++;
  }
}
const changes = specs.find(s => s.uid === "sg-changes");
const changePanels = changes.panels(L);
const fixture = new DatabaseSync(":memory:");
fixture.exec(`CREATE TABLE HistCves(ClientName TEXT,Day TEXT,CveId TEXT,Severity TEXT,Exploitable INTEGER,NoFix INTEGER,Devices INTEGER,Software TEXT);
  INSERT INTO HistCves VALUES ('Fixture','2026-11-22','CVE-old','Low',0,0,1,'Old'),
    ('Fixture','2026-11-23','CVE-new','Critical',1,1,2,'New');`);
const state = { ...defaults(changes), tracked: "CriticalCVEs", change: "New" };
const critical = changePanels.find(p => p.title === "Critical CVEs: new").targets[0].queryText;
const list = changePanels.find(p => p.title === "CVE changes").targets[0].queryText;
assert.equal(fixture.prepare(Q.render(critical, "Fixture", state)).get().value, 1);
assert.equal(fixture.prepare(Q.render(list, "Fixture", state)).all().length, 1);
fixture.exec(`INSERT INTO HistCves VALUES
  ('Fixture','2026-11-22','CVE-enter','Low',0,0,1,'A'),
  ('Fixture','2026-11-23','CVE-enter','Critical',1,1,1,'A'),
  ('Fixture','2026-11-22','CVE-leave','Critical',1,1,1,'B'),
  ('Fixture','2026-11-23','CVE-leave','High',0,0,1,'B');`);
for (const [tracked, title] of [["CriticalCVEs", "Critical CVEs"], ["ExploitableCVEs", "Exploitable CVEs"], ["NoFixCVEs", "No-fix CVEs"]]) {
  for (const [change, expected] of [["New", ["CVE-enter", "CVE-new"]], ["Resolved", ["CVE-leave"]]]) {
    const selected = { ...state, tracked, change };
    const countSql = changePanels.find(p => p.title === `${title}: ${change.toLowerCase()}`).targets[0].queryText;
    assert.equal(fixture.prepare(Q.render(countSql, "Fixture", selected)).get().value, expected.length);
    assert.deepEqual(fixture.prepare(Q.render(list, "Fixture", selected)).all().map(row => row.CVE).sort(), expected);
    checks++;
  }
}
assert.deepEqual(fixture.prepare(Q.render(list, "Fixture", { ...state, tracked: "CVEs" })).all().map(row => row.CVE), ["CVE-new"]);
fixture.exec("DELETE FROM HistCves WHERE Day='2026-11-22'");
assert.equal(fixture.prepare(Q.render(critical, "Fixture", state)).get().value, null);
assert.equal(fixture.prepare(Q.render(list, "Fixture", state)).all().length, 0);
fixture.close();
checks += 4;
const db = new DatabaseSync(Q.snapshotPath(), { readOnly: true });
const clients = db.prepare("SELECT Name FROM Clients ORDER BY Name").all().map(r => r.Name);
for (const spec of specs.filter(s => ["sg-changes", "sg-tactical-attack-paths", "sg-vuln-certificates"].includes(uidOf(s)))) {
  for (const client of clients) for (const panel of spec.panels(L)) for (const target of panel.targets || []) {
    db.prepare(Q.render(target.queryText, client, defaults(spec))).all();
    checks++;
  }
}
const graph = specs.find(s => s.route === "/tactical/attack-paths");
const graphPanels = graph.panels(L);
for (const client of clients) {
  const day = db.prepare("SELECT MIN(SnapshotDate) AS Day FROM AttackPathSnapshots WHERE ClientName=?").get(client).Day;
  if (!day) continue;
  const state = { ...defaults(graph), asof: day };
  const summary = db.prepare(Q.render(graphPanels.find(p => p.title === "Recorded graph summary").targets[0].queryText, client, state)).get();
  assert.equal(summary.SnapshotDate, day);
  const expected = db.prepare("SELECT TotalNodes FROM AttackPathSnapshots WHERE ClientName=? AND SnapshotDate=? ORDER BY Id DESC LIMIT 1").get(client, day).TotalNodes;
  assert.equal(db.prepare(Q.render(graphPanels.find(p => p.title === "Graph Nodes").targets[0].queryText, client, state)).get().value, expected);
  const entities = db.prepare(Q.render(graphPanels.find(p => p.title === "Choke Points to Address").targets[0].queryText, client, state)).all();
  if (entities.length) {
    const chosen = { ...state, node: entities[0]["Node ID"] };
    const filtered = db.prepare(Q.render(graphPanels.find(p => p.title === "Choke Points to Address").targets[0].queryText, client, chosen)).all();
    assert.ok(filtered.length > 0 && filtered.every(r => r["Node ID"] === chosen.node));
  }
  checks += 3;
}
for (const client of clients) {
  for (const [tracked, title] of [["CVEs", "CVEs"], ["CriticalCVEs", "Critical CVEs"], ["ExploitableCVEs", "Exploitable CVEs"], ["NoFixCVEs", "No-fix CVEs"]]) {
    for (const change of ["New", "Resolved"]) {
      const state = { ...defaults(changes), tracked, change };
      const count = db.prepare(Q.render(changePanels.find(p => p.title === `${title}: ${change.toLowerCase()}`).targets[0].queryText, client, state)).get().value;
      if (count === null) continue;
      assert.equal(db.prepare(Q.render(list, client, state)).all().length, count, `${tracked}/${change} items do not reconcile`);
      checks++;
    }
  }
}
db.close();

function panel(spec, title) {
  const found = spec.panels(L).find(p => p.title === title);
  assert.ok(found, `Missing panel: ${title}`);
  return found;
}
function rows(db, p, client, variables, range) {
  return db.prepare(Q.render(p.targets[0].queryText, client, variables, range)).all();
}
function follow(p, column, row, variables, target) {
  const override = p.fieldConfig.overrides.find(o => o.matcher.id === "byName" && o.matcher.options === column);
  const link = override?.properties.find(prop => prop.id === "links")?.value[0];
  assert.ok(link, `${p.title}: ${column} has no row drill`);
  assert.ok(link.url.startsWith(`/d/${target}?`), `${p.title}: unexpected drill target`);
  const encode = value => encodeURIComponent(String(value ?? ""));
  const url = link.url
    .replace(/\$\{__url_time_range\}/g, "from=1&to=2")
    .replace(/\$\{__data\.fields\["([^"]+)"\]:percentencode\}/g, (_, name) => encode(row[name]))
    .replace(/\$\{(\w+):percentencode\}/g, (_, name) => encode(name === "client" ? "Fixture" : variables[name]));
  assert.ok(!url.includes("${"), `${p.title}: unresolved drill variable`);
  const params = new URL(url, "http://grafana.example").searchParams;
  const result = Object.fromEntries([...params].filter(([key]) => key.startsWith("var-")).map(([key, value]) => [key.slice(4), value]));
  assert.equal(result.client, "Fixture");
  assert.equal(result.machinegroup, variables.machinegroup);
  return result;
}
const testDb = new DatabaseSync(":memory:");
try {
  testDb.exec(`CREATE TABLE SignInLogs(ClientName TEXT, CreatedDateTime TEXT, UserPrincipalName TEXT, AppDisplayName TEXT,
      ClientAppUsed TEXT, IpAddress TEXT, CountryOrRegion TEXT, City TEXT, StatusErrorCode INTEGER,
      StatusFailureReason TEXT, ConditionalAccessStatus TEXT, RiskLevel TEXT);
    CREATE TABLE ActiveMachines(ClientName TEXT, MachineId TEXT);
    CREATE TABLE Machines(ClientName TEXT, MachineId TEXT);
    CREATE TABLE Misconfigurations(ClientName TEXT, DeviceId TEXT, DeviceName TEXT, ConfigurationId TEXT, ConfigurationName TEXT,
      ConfigurationCategory TEXT, ConfigurationSubcategory TEXT, IsCompliant TEXT, IsApplicable TEXT, OsPlatform TEXT);
    CREATE TABLE Recommendations(ClientName TEXT, RecommendationId TEXT, ProductName TEXT);
    CREATE TABLE RemediationTasks(Id INTEGER, ClientName TEXT, TaskId TEXT, Title TEXT, Status TEXT, Priority TEXT, Category TEXT,
      Type TEXT, TargetDevices INTEGER, FixedDevices INTEGER, CreatedOn TEXT, DueOn TEXT, RelatedComponent TEXT, RecommendedProgram TEXT, RequesterEmail TEXT);
    CREATE TABLE RemediationTaskExposedDevices(ClientName TEXT, TaskId TEXT, TaskTitle TEXT, DeviceId TEXT, DeviceName TEXT,
      RemediationStatus TEXT, StatusUpdateTime TEXT, OsPlatform TEXT, RbacGroupName TEXT);`);
  const signIn = testDb.prepare("INSERT INTO SignInLogs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
  const signInRow = (client, date, user, code, reason) => signIn.run(client, date, user, "App", "Browser", "192.0.2.1", "US", "City", code, reason, "failure", "low");
  const reason = `Policy "A" & O'Hare`;
  signInRow("Fixture", "2026-01-10T12:00:00Z", "one@example.test", 53003, reason);
  signInRow("Fixture", "2026-01-10T13:00:00Z", "two@example.test", 53003, reason);
  signInRow("Fixture", "2026-01-10T14:00:00Z", "three@example.test", 53003, "Different reason");
  signInRow("Fixture", "2026-01-10T15:00:00Z", "four@example.test", 53003, null);
  signInRow("Fixture", "2026-01-10T16:00:00Z", "five@example.test", 0, null);
  signInRow("Fixture", "2026-02-01T00:00:00Z", "outside@example.test", 53003, reason);
  signInRow("Other", "2026-01-10T12:00:00Z", "other@example.test", 53003, reason);
  const signIns = specs.find(s => s.uid === "sg-tactical-sign-in-logs");
  const signInState = { machinegroup: "All", ...defaults(signIns) };
  const range = { from: Date.parse("2026-01-01T00:00:00Z") / 1000, to: Date.parse("2026-01-31T23:59:59Z") / 1000 };
  const reasons = panel(signIns, "Failure reasons");
  const events = panel(signIns, "Sign-In Events (newest 1,000)");
  const reasonRow = rows(testDb, reasons, "Fixture", signInState, range).find(r => r["Failure reason"] === reason);
  assert.equal(reasonRow["Sign-ins"], 2);
  const signInDrill = { ...signInState, ...follow(reasons, "Sign-ins", reasonRow, signInState, signIns.uid) };
  assert.equal(signInDrill.outcome, "Failed");
  assert.equal(rows(testDb, events, "Fixture", signInDrill, range).length, reasonRow["Sign-ins"]);
  const nullReasonRow = rows(testDb, reasons, "Fixture", signInState, range).find(r => r["Failure reason"] === "Error 53003");
  const nullReasonDrill = { ...signInState, ...follow(reasons, "Sign-ins", nullReasonRow, signInState, signIns.uid) };
  assert.equal(rows(testDb, events, "Fixture", nullReasonDrill, range).length, 1);
  assert.equal(rows(testDb, events, "Fixture", { ...signInDrill, failurekey: "' OR 1=1 --" }, range).length, 0);
  checks += 4;

  testDb.exec(`INSERT INTO ActiveMachines VALUES ('Fixture','d1'),('Fixture','d2'),('Other','d1');
    INSERT INTO Machines VALUES ('Fixture','d1'),('Fixture','d2'),('Fixture','inactive'),('Other','d1');`);
  const misconfig = testDb.prepare("INSERT INTO Misconfigurations VALUES (?,?,?,?,?,?,?,?,?,?)");
  const configName = "Firewall O'Hare & partners";
  const configRow = (client, device, name, compliance, applicable) =>
    misconfig.run(client, device, device, "config-1", name, "Network", null, compliance, applicable, "Windows");
  configRow("Fixture", "d1", configName, "False", "True");
  configRow("Fixture", "d1", configName, "False", "True");
  configRow("Fixture", "d2", configName, "False", "True");
  configRow("Fixture", "d2", "Different name", "False", "True");
  configRow("Fixture", "d2", configName, null, "True");
  configRow("Fixture", "d2", configName, "False", "False");
  configRow("Fixture", "d1", configName, "True", "True");
  configRow("Fixture", "inactive", configName, "False", "True");
  configRow("Other", "d1", configName, "False", "True");
  const configurations = specs.find(s => s.route === "/vuln/misconfigurations");
  const configState = { machinegroup: "All", ...defaults(configurations) };
  const fixes = panel(configurations, "Configurations to fix (non-compliant and applicable, by affected devices)");
  const configDetails = panel(configurations, "Misconfigurations (device x configuration, max 2,000)");
  const affected = panel(configurations, "Affected devices (selected configuration, max 2,000)");
  const configSummary = rows(testDb, fixes, "Fixture", configState).find(r => r.Configuration === configName);
  assert.equal(configSummary["Affected devices"], 2);
  const configDrill = { ...configState, ...follow(fixes, "Affected devices", configSummary, configState, "sg-vuln-misconfigurations") };
  assert.equal(configDrill.compliant, "Actionable");
  assert.equal(rows(testDb, affected, "Fixture", configDrill).length, configSummary["Affected devices"]);
  assert.equal(rows(testDb, configDetails, "Fixture", configDrill).length, 3);
  assert.equal(rows(testDb, panel(configurations, "Non-compliant & applicable"), "Fixture", configDrill)[0].value, 3);
  assert.equal(rows(testDb, configDetails, "Fixture", { ...configDrill, configuration: "' OR 1=1 --" }).length, 0);
  const device = require("../specs/vuln/device.cjs");
  const deviceState = { machinegroup: "All", ...defaults(device), device: "inactive" };
  const deviceConfigs = panel(device, "Non-compliant applicable configurations (max 500)");
  const inactiveRow = rows(testDb, deviceConfigs, "Fixture", deviceState)[0];
  const deviceDrill = { ...configState, ...follow(deviceConfigs, "Configuration", inactiveRow, deviceState, "sg-vuln-misconfigurations") };
  assert.equal(deviceDrill.device, "inactive");
  assert.equal(rows(testDb, configDetails, "Fixture", deviceDrill).length, 1);
  assert.equal(rows(testDb, affected, "Fixture", deviceDrill).length, 1);
  checks += 7;

  testDb.exec("INSERT INTO Recommendations VALUES ('Fixture','rec-1','Product'),('Other','rec-1','Product')");
  const task = testDb.prepare("INSERT INTO RemediationTasks VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
  task.run(10, "Fixture", "task-'&1", "First task", "Active", "High", "Software", "Update", 3, 1, "2026-01-03", null, "Product", null, "coach@example.test");
  task.run(11, "Fixture", "task-2", "Second task", "Completed", "Low", "Software", "Update", 1, 1, "2026-01-02", null, "Product", null, "coach@example.test");
  task.run(12, "Fixture", null, "Missing task ID", "Active", "Medium", "Software", "Update", 1, 0, "2026-01-01", null, "Product", null, "coach@example.test");
  task.run(13, "Fixture", "task-'&1", "Duplicate external ID", "Active", "High", "Software", "Update", 3, 1, "2026-01-04", null, "Product", null, "coach@example.test");
  task.run(10, "Other", "task-'&1", "Foreign task", "Active", "High", "Software", "Update", 1, 0, "2026-01-03", null, "Product", null, "coach@example.test");
  const exposed = testDb.prepare("INSERT INTO RemediationTaskExposedDevices VALUES (?,?,?,?,?,?,?,?,?)");
  exposed.run("Fixture", "task-'&1", "First task", "d1", "Device 1", "Active", "2026-01-05", "Windows", "Group");
  exposed.run("Fixture", "task-'&1", "First task", "d2", "Device 2", "Active", "2026-01-05", "Windows", "Group");
  exposed.run("Fixture", "task-2", "Second task", "d3", "Device 3", "Fixed", "2026-01-05", "Windows", "Group");
  exposed.run("Fixture", null, "Missing task ID", "d4", "Device 4", "Active", "2026-01-05", "Windows", "Group");
  exposed.run("Other", "task-'&1", "Foreign task", "foreign", "Foreign", "Active", "2026-01-05", "Windows", "Group");
  const recommendation = specs.find(s => s.uid === "sg-vuln-recommendation");
  const recState = { machinegroup: "All", ...defaults(recommendation), recommendation: "rec-1" };
  const related = panel(recommendation, "Related Remediation Tasks (top 20 by created)");
  const taskRows = rows(testDb, related, "Fixture", recState);
  const tasks = specs.find(s => s.route === "/vuln/remediation-tasks");
  const taskState = { machinegroup: "All", ...defaults(tasks) };
  const tasksTable = panel(tasks, "Tasks (newest first)");
  const taskDevices = panel(tasks, "Exposed devices of the listed tasks (max 2,000)");
  const first = taskRows.find(r => r.Title === "First task");
  const taskDrill = { ...taskState, ...follow(related, "Title", first, recState, "sg-vuln-remediation-tasks") };
  assert.deepEqual(rows(testDb, tasksTable, "Fixture", taskDrill).map(r => r.Title), ["First task"]);
  assert.equal(rows(testDb, panel(tasks, "Total Tasks"), "Fixture", taskDrill)[0].value, 1);
  assert.deepEqual(rows(testDb, taskDevices, "Fixture", taskDrill).map(r => r["Device ID"]).sort(), ["d1", "d2"]);
  const missing = taskRows.find(r => r.Title === "Missing task ID");
  const missingDrill = { ...taskState, ...follow(related, "Title", missing, recState, "sg-vuln-remediation-tasks") };
  assert.deepEqual(rows(testDb, tasksTable, "Fixture", missingDrill).map(r => r.Title), ["Missing task ID"]);
  assert.equal(rows(testDb, taskDevices, "Fixture", missingDrill).length, 0);
  assert.equal(rows(testDb, tasksTable, "Fixture", { ...taskDrill, task: "' OR 1=1 --" }).length, 0);
  checks += 6;

  testDb.exec(`CREATE TABLE AttackPathSnapshots(Id INTEGER, ClientName TEXT, SnapshotDate TEXT);
    CREATE TABLE AttackPathChokePoints_History(ClientName TEXT, SnapshotDate TEXT, SyncedAt TEXT, SourceType TEXT, TargetType TEXT, Rank INTEGER, PathCount INTEGER);
    CREATE TABLE AttackPathNodeTypes_History(ClientName TEXT, SnapshotDate TEXT, SyncedAt TEXT, NodeType TEXT, NodeCount INTEGER, CriticalCount INTEGER, Rank INTEGER);
    CREATE TABLE AttackPathEntityChokePoints_History(ClientName TEXT, SnapshotDate TEXT, SyncedAt TEXT, EntityName TEXT, AccountUpn TEXT,
      NodeId TEXT, RiskScore TEXT, EntityKind TEXT, NodeType TEXT, IncomingPaths INTEGER, OutgoingPaths INTEGER, PathCount INTEGER);
    INSERT INTO AttackPathSnapshots VALUES (1,'Fixture','2026-01-01'),(2,'Fixture','2026-01-02'),(3,'Other','2026-01-02');
    INSERT INTO AttackPathChokePoints_History VALUES
      ('Fixture','2026-01-01','09:00','old','target',1,3),
      ('Fixture','2026-01-01','10:00','old','target',1,4),
      ('Fixture','2026-01-02','09:00','new','target',1,5),
      ('Fixture','2026-01-02','10:00','new','target',1,6),
      ('Other','2026-01-02','23:00','foreign','target',1,99);
    INSERT INTO AttackPathNodeTypes_History VALUES
      ('Fixture','2026-01-01','10:00','old',4,1,1),
      ('Fixture','2026-01-02','09:00','new',5,1,1),
      ('Fixture','2026-01-02','10:00','new',6,2,1),
      ('Other','2026-01-02','23:00','foreign',99,99,1);
    INSERT INTO AttackPathEntityChokePoints_History VALUES
      ('Fixture','2026-01-01','10:00','old',NULL,'n1','High','device','host',1,1,4),
      ('Fixture','2026-01-02','09:00','new',NULL,'n2','High','device','host',1,1,5),
      ('Fixture','2026-01-02','10:00','new',NULL,'n2','High','device','host',1,1,6),
      ('Other','2026-01-02','23:00','foreign',NULL,'n3','High','device','host',1,1,99);`);
  const graphState = { machinegroup: "All", ...defaults(graph) };
  for (const [asof, expected] of [["latest", 6], ["2026-01-01", 4]]) {
    const selected = { ...graphState, asof };
    assert.equal(rows(testDb, panel(graph, "Top Choke Point"), "Fixture", selected)[0].value, expected);
    assert.equal(rows(testDb, panel(graph, "Node Type Mix (selected day)"), "Fixture", selected)[0].Count, expected);
    assert.equal(rows(testDb, panel(graph, "Choke Points to Address"), "Fixture", selected)[0]["Attack Paths"], expected);
    checks += 3;
  }
  assert.equal(rows(testDb, panel(graph, "Top Choke Point"), "Fixture", { ...graphState, asof: "2025-01-01" }).length, 0);
  checks++;
} finally {
  testDb.close();
}
console.log(`${checks} source drill/history checks passed. Saved dashboard JSON was not rebuilt.`);
