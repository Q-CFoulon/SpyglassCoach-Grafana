const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("node:vm");
const { DatabaseSync } = require("node:sqlite");
const Q = require("./query_runtime.cjs");
const L = require("../lib.cjs");
const A = require("./workshop_artifacts.cjs");
const E = require("../specs/_evidence.js");
const spec = require("../specs/_analysis.js").future().find(s => s.route === "/saw/evidence-pack");
const panels = spec.panels(L);
const vpw = require("../specs/_analysis.js").future().find(s => s.route === "/presentations/vpw-evidence-pack");
const vpwPanels = vpw.panels(L);
const vpwDefaults = { machinegroup: "All", ...Object.fromEntries(vpw.vars.map(v => [v.name, v.current.value])) };
const defaults = { machinegroup: "All", ...Object.fromEntries(spec.vars.map(v => [v.name, v.current.value])) };
const counts = panels.filter(p => p.title.endsWith(" evidence rows"));
const fixture = new DatabaseSync(":memory:");
let checks = 0;
try {
  fixture.exec(`CREATE TABLE SnapshotInfo(BuiltAt TEXT,ActiveCutoff TEXT);
    INSERT INTO SnapshotInfo VALUES ('2026-11-23T00:00:00Z','2026-10-24T00:00:00Z');
    CREATE TABLE Clients(Name TEXT);
    INSERT INTO Clients VALUES ('Fixture'),('Other');
    CREATE TABLE SawEngagements(Id INTEGER,ClientName TEXT,Status TEXT);
    INSERT INTO SawEngagements VALUES (1,'Fixture','Active'),(2,'Fixture','Archived'),(3,'Other','Active');
    CREATE TABLE SawContentItems(Id INTEGER,ClientName TEXT,EngagementId INTEGER,Status TEXT);
    INSERT INTO SawContentItems VALUES (1,'Fixture',1,'Active'),(2,'Fixture',1,'Draft'),(3,'Fixture',2,'Archived'),
      (4,'Fixture',3,'Active'),(5,'Fixture',999,'Active'),(6,'Other',3,'Active');
    CREATE TABLE SawQuarterMetrics(Id INTEGER,ClientName TEXT,EngagementId INTEGER);
    INSERT INTO SawQuarterMetrics VALUES (1,'Fixture',1),(2,'Fixture',2),(3,'Fixture',3);
    CREATE TABLE SawTopicSlides(Id INTEGER,ClientName TEXT,EngagementId INTEGER);
    INSERT INTO SawTopicSlides VALUES (1,'Fixture',1),(2,'Fixture',2),(3,'Other',3);
    CREATE TABLE SawCustomerProfiles(Id INTEGER,ClientName TEXT);
    INSERT INTO SawCustomerProfiles VALUES (1,'Fixture'),(2,'Other');
    CREATE TABLE SawClientDatapoints(Id INTEGER,ClientName TEXT);
    INSERT INTO SawClientDatapoints VALUES (1,'Fixture'),(2,'Fixture'),(3,'Other');
    CREATE TABLE VrmAssessments(Id INTEGER,ClientName TEXT);
    INSERT INTO VrmAssessments VALUES (1,'Fixture'),(2,'Fixture'),(3,'Other');`);
  const vrmChildren = ["VrmCapabilityScores", "VrmPillarWeights", "VrmRoadmapItems", "VrmToolingSnapshots"];
  for (const table of vrmChildren) fixture.exec(`CREATE TABLE ${table}(Id INTEGER,AssessmentId INTEGER);
    INSERT INTO ${table} VALUES (1,1),(2,1),(3,2),(4,3),(5,999);`);
  const sawTables = ["SawEngagements", "SawContentItems", "SawQuarterMetrics", "SawTopicSlides", "SawCustomerProfiles", "SawClientDatapoints"];
  const vrmTables = ["VrmAssessments", ...vrmChildren];
  for (const table of [...sawTables, ...vrmTables]) {
    const present = new Set(fixture.prepare(`PRAGMA table_info("${table}")`).all().map(column => column.name));
    for (const column of E.schema[table]) if (!present.has(column.name))
      fixture.exec(`ALTER TABLE "${table}" ADD COLUMN "${column.name}" ${column.type}`);
  }
  const reconcileDetails = (sourcePanels, tables, variables) => {
    for (const table of tables) {
      const count = sourcePanels.find(p => p.title === `${E.titleOf(table)} evidence rows`);
      const detail = sourcePanels.find(p => p.title === `${E.titleOf(table)} evidence (first 500 by record ID)`);
      const expected = fixture.prepare(Q.render(count.targets[0].queryText, "Fixture", variables)).get().value;
      const rows = fixture.prepare(Q.render(detail.targets[0].queryText, "Fixture", variables)).all();
      assert.equal(rows.length, expected, `${table} count/detail filters must reconcile`);
      assert.ok(rows.every(row => Object.hasOwn(row, "Record ID")));
    }
  };
  for (const [engagement, expectedContent, expectedEngagements, expectedProfile] of [
    ["All", 3, 2, 1], ["1", 2, 1, 1], ["2", 1, 1, 1], ["3", 0, 0, 0], ["999", 0, 0, 0], ["1' OR 1=1 --", 0, 0, 0]
  ]) {
    const variables = { ...defaults, engagement };
    const count = title => fixture.prepare(Q.render(counts.find(p => p.title === title).targets[0].queryText, "Fixture", variables)).get().value;
    assert.equal(count("Saw Content Items evidence rows"), expectedContent);
    assert.equal(count("Saw Engagements evidence rows"), expectedEngagements);
    assert.equal(count("Saw Customer Profiles evidence rows"), expectedProfile);
    assert.equal(count("Saw Client Datapoints evidence rows"), expectedProfile * 2);
    const selection = fixture.prepare(Q.render(panels.find(p => p.title === "Workshop context selection").targets[0].queryText, "Fixture", variables)).get();
    assert.equal(selection["Selected engagements"], expectedEngagements);
    if (expectedEngagements === 0) assert.match(selection.Selection, /not found/);
    reconcileDetails(panels, sawTables, variables);
    checks++;
  }
  const quality = fixture.prepare(Q.render(panels.find(p => p.title === "Workshop reference quality (client-wide)").targets[0].queryText, "Fixture", defaults)).all();
  assert.equal(quality.find(row => row.Source === "SawContentItems")["Missing or cross-client engagement references"], 2);
  const content = counts.find(p => p.title === "Saw Content Items evidence rows");
  assert.equal(fixture.prepare(Q.render(content.targets[0].queryText, "Fixture", { ...defaults, engagement: "1", evidenceTable: "SawContentItems", record: "2" })).get().value, 1);
  checks += 2;
  const vrmCounts = vpwPanels.filter(p => p.title.endsWith(" evidence rows") && p.title.startsWith("Vrm "));
  for (const [assessment, expectedChildren, expectedAssessments] of [
    ["All", 3, 2], ["1", 2, 1], ["2", 1, 1], ["3", 0, 0], ["999", 0, 0], ["1' OR 1=1 --", 0, 0]
  ]) {
    const variables = { ...vpwDefaults, assessment };
    for (const panel of vrmCounts) assert.equal(
      fixture.prepare(Q.render(panel.targets[0].queryText, "Fixture", variables)).get().value,
      panel.title === "Vrm Assessments evidence rows" ? expectedAssessments : expectedChildren);
    assert.equal(vrmCounts.length, 5);
    const selection = fixture.prepare(Q.render(vpwPanels.find(p => p.title === "VRM assessment context selection").targets[0].queryText, "Fixture", variables)).get();
    assert.equal(selection["Selected assessments"], expectedAssessments);
    if (expectedAssessments === 0) assert.match(selection.Selection, /not found/);
    reconcileDetails(vpwPanels, vrmTables, variables);
    checks++;
  }
  const capabilityCount = vrmCounts.find(p => p.title === "Vrm Capability Scores evidence rows");
  for (const [record, expected] of [["2", 1], ["3", 0]]) {
    assert.equal(fixture.prepare(Q.render(capabilityCount.targets[0].queryText, "Fixture",
      { ...vpwDefaults, assessment: "1", evidenceTable: "VrmCapabilityScores", record })).get().value, expected);
    checks++;
  }
  const exporter = fs.readFileSync(path.join(__dirname, "export_workshop.cjs"), "utf8");
  const runSyntheticExport = (cli, stale = false) => {
    const rendered = [];
    const fakeSnapshot = path.join(Q.ROOT, "fictional-test.db");
    const modules = {
      fs: {
        openSync: file => { assert.equal(file, fakeSnapshot); return 1; },
        readSync: () => 0, closeSync: () => {},
        readFileSync: file => {
          const saw = path.basename(file) === "sg-saw-evidence-pack.json";
          assert.ok(saw || path.basename(file) === "sg-presentations-vpw-evidence-pack.json");
          const selector = saw ? "engagement" : "assessment";
          const source = saw ? spec : vpw;
          const tables = saw ? sawTables : vrmTables;
          const evidenceTitles = new Set(tables.flatMap(table => [
            `${E.titleOf(table)} evidence rows`, `${E.titleOf(table)} evidence (first 500 by record ID)`
          ]));
          return JSON.stringify({
            templating: { list: source.vars.filter(variable => !stale || variable.name !== selector) },
            panels: (saw ? panels : vpwPanels).filter(panel => evidenceTitles.has(panel.title))
              .map((panel, index) => ({ ...panel, id: index + 1 }))
          });
        }
      },
      path, crypto: require("crypto"), "node:assert/strict": assert,
      "node:sqlite": { DatabaseSync: class {
        constructor(file, options) { assert.equal(file, fakeSnapshot); assert.equal(options.readOnly, true); }
        prepare(sql) { return fixture.prepare(sql); }
        close() {}
      } },
      "./query_runtime.cjs": { ...Q, snapshotPath: () => fakeSnapshot },
      "./workshop_artifacts.cjs": { ...A,
        html: briefing => { rendered.push(briefing); return A.html(briefing); },
        publish: () => { throw new Error("Synthetic check must never publish."); }
      }
    };
    vm.runInNewContext(exporter, {
      require: name => { assert.ok(Object.hasOwn(modules, name), `Unexpected exporter dependency: ${name}`); return modules[name]; },
      process: { argv: ["node", "export_workshop.cjs", "--check", ...cli] }, Buffer, console: { log() {} }
    });
    return rendered;
  };
  const packs = runSyntheticExport(["--client", "Fixture", "--kind", "all", "--engagement", "1", "--assessment", "2"]);
  assert.equal(packs.length, 2);
  assert.equal(packs[0].variables.engagement, "1");
  assert.equal(packs[1].variables.assessment, "2");
  assert.equal(packs[1].evidence.find(item => item.title === "Vrm Assessments evidence rows").rows[0].value, 1);
  assert.equal(packs[1].evidence.find(item => item.title === "Vrm Roadmap Items evidence (first 500 by record ID)").rows.length, 1);
  assert.match(packs[1].sourceDashboard, /var-assessment=2/);
  assert.throws(() => runSyntheticExport(["--client", "Fixture", "--kind", "vpw", "--assessment", "3"]), /does not exist for this client/);
  assert.throws(() => runSyntheticExport(["--client", "Fixture", "--kind", "vpw", "--assessment", "1"], true), /authorized rebuild is required/);
  assert.throws(() => runSyntheticExport(["--client", "Fixture", "--kind", "saw", "--assessment", "1"]), /only for VPW/);
  checks += 4;
} finally { fixture.close(); }
const inventory = JSON.parse(fs.readFileSync(path.join(Q.ROOT, "tools", "inventory.json"), "utf8"));
const known = new Set(inventory.map(row => row.uid));
for (const match of JSON.stringify([...panels, ...vpwPanels]).matchAll(/\/d\/(sg-[a-z0-9-]+)/g)) assert.ok(known.has(match[1]), `Unknown workshop drill target: ${match[1]}`);
assert.ok(JSON.stringify(panels).includes("var-engagement="), "Workshop drills must carry engagement context");
assert.ok(JSON.stringify(vpwPanels).includes("var-assessment="), "VPW drills must carry assessment context");
const briefing = {
  client: "Fictional example only", workshop: "saw", snapshotBuiltAt: "2026-11-23T00:00:00Z",
  variables: { ...defaults, engagement: "1" },
  sourceDashboard: "http://127.0.0.1:3300/d/sg-saw-evidence-pack?var-client=Fictional&var-engagement=1",
  reviewStatus: "Synthetic test - no customer records", limitations: ["Fictional workshop context only."],
  evidence: [{ panelId: 1, title: "Fictional workshop", description: "Synthetic fixture", rowCount: 1, rows: [{ Engagement: "1", Goal: "Fictional goal" }] }]
};
assert.ok(A.html(briefing).includes("var-engagement=1"));
A.powerpoint(briefing); A.csv(briefing.evidence[0].rows);
console.log(`${checks} fictional workshop-context checks passed; no real snapshots read or customer reports generated.`);
