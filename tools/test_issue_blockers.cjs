const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const L = require("../lib.cjs");
const Q = require("./query_runtime.cjs");
const E = require("../specs/_evidence.js");
const A = require("../specs/_analysis.js");
const graph = require("../specs/tactical/attack-paths.cjs");
const scorecard = require("../specs/reports/mfa-scorecard.cjs");
const domains = require("../specs/tactical/mfa-domains.cjs");
const user = require("../specs/tactical/user.cjs");
const tactical = require("../specs/tactical/overview.cjs");
const executive = require("../specs/reports/executive-summary.cjs");

const db = new DatabaseSync(":memory:");
const defaults = spec => ({ machinegroup: "Engineering & 1", ...Object.fromEntries((spec.vars || []).map(v => [v.name, v.current.value])) });
const panel = (spec, title) => {
  const found = spec.panels(L).find(p => p.title === title);
  assert.ok(found, `Missing panel: ${title}`);
  return found;
};
const rows = (p, state, client = "Fixture") => db.prepare(Q.render(p.targets[0].queryText, client, state)).all();
const value = (p, state, client) => rows(p, state, client)[0].value;
const linkFor = (p, column) => {
  const override = p.fieldConfig.overrides.find(o => o.matcher.id === "byName" && o.matcher.options === column);
  const link = override?.properties.find(prop => prop.id === "links")?.value[0];
  assert.ok(link, `${p.title}: ${column} has no link`);
  return link.url;
};
const follow = (url, state, row = {}, clicked = "") => {
  const encode = v => encodeURIComponent(String(v ?? ""));
  const resolved = url.replace(/\$\{__url_time_range\}/g, "from=1&to=2")
    .replace(/\$\{__data\.fields\["([^"]+)"\]:percentencode\}/g, (_, field) => encode(row[field]))
    .replace(/\$\{__value\.raw:percentencode\}/g, encode(clicked))
    .replace(/\$\{(\w+):percentencode\}/g, (_, name) => encode(name === "client" ? "Fixture" : state[name]));
  assert.ok(!resolved.includes("${"), `Unresolved link: ${resolved}`);
  const parsed = new URL(resolved, "http://grafana.example");
  assert.equal(parsed.searchParams.get("var-client"), "Fixture");
  assert.equal(parsed.searchParams.get("var-machinegroup"), state.machinegroup);
  assert.equal(parsed.searchParams.get("from"), "1");
  assert.equal(parsed.searchParams.get("to"), "2");
  return Object.fromEntries([...parsed.searchParams].filter(([key]) => key.startsWith("var-"))
    .map(([key, val]) => [key.slice(4), val]));
};

try {
  db.exec(`CREATE TABLE AttackPathSnapshots(Id INTEGER,ClientName TEXT,SnapshotDate TEXT,SyncedAt TEXT,
      TotalNodes INTEGER,TotalEdges INTEGER,CriticalNodes INTEGER);
    CREATE TABLE AttackPathEntityChokePoints_History(Id INTEGER,ClientName TEXT,SnapshotDate TEXT,SyncedAt TEXT,
      EntityKind TEXT,NodeId TEXT,EntityName TEXT,NodeType TEXT,PathCount INTEGER,IncomingPaths INTEGER,OutgoingPaths INTEGER,
      TopIssues TEXT,RiskScore TEXT,AccountUpn TEXT,AssignedRolesCount INTEGER,HasLeakedCredentials INTEGER,
      HasAdLeakedCredentials INTEGER,HasHighRiskVulns INTEGER,RdpAllowed INTEGER,IsCustomerFacing INTEGER);
    CREATE TABLE Users(ClientName TEXT,UserPrincipalName TEXT,DisplayName TEXT);
    CREATE TABLE MfaRegistrations(Id INTEGER,ClientName TEXT,SyncedAt TEXT,UserPrincipalName TEXT,UserDisplayName TEXT,
      IsAdmin INTEGER,IsMfaRegistered INTEGER,IsMfaCapable INTEGER,IsPasswordlessCapable INTEGER,IsSsprRegistered INTEGER,
      MethodsRegistered TEXT,DefaultMfaMethod TEXT);
    CREATE TABLE PostureSnapshots(Id INTEGER,ClientName TEXT,CapturedAt TEXT,SnapshotDate TEXT,AdminsWithoutMfa INTEGER,
      MfaRegisteredPct REAL,PostureIndex REAL);
    CREATE TABLE DirectoryAudits(ClientName TEXT,ActivityDateTime TEXT,ActivityDisplayName TEXT,Category TEXT,Result TEXT,
      InitiatedByUpn TEXT,InitiatedByDisplayName TEXT,TargetResources TEXT);
    INSERT INTO AttackPathSnapshots VALUES
      (1,'Fixture','2026-01-01','2026-01-01T10:00:00Z',3,4,1),
      (2,'Fixture','2026-01-02','2026-01-02T10:00:00Z',9,10,2),
      (3,'Other','2026-01-02','2026-01-02T10:00:00Z',99,99,99);
    INSERT INTO Users VALUES
      ('Fixture','alice+o''hare@example.test','Alice'),('Fixture','bob@example.test','Bob'),
      ('Fixture','carol@example.test','Carol'),('Fixture','charlie@example.test','Charlie'),
      ('Fixture','CHARLIE@example.test','Duplicate'),('Other','foreign@example.test','Foreign');
    INSERT INTO PostureSnapshots VALUES
      (0,'Fixture','2025-12-31T12:00:00Z','2025-12-31',1,40,70),
      (1,'Fixture','2026-01-01T12:00:00Z','2026-01-01',2,50,70),
      (2,'Fixture','2026-01-01T13:00:00Z','2026-01-01',3,60,70),
      (3,'Fixture','2026-01-01T11:00:00Z','2026-01-01',99,99,70);
    INSERT INTO DirectoryAudits VALUES
      ('Fixture','2026-01-01','Changed','User','success','alice+o''hare@example.test','Alice','Alice'),
      ('Fixture','2026-01-02','Other','User','success','bob@example.test','Bob','Bob'),
      ('Other','2026-01-02','Foreign','User','success','alice+o''hare@example.test','Alice','Alice');
    ALTER TABLE Users ADD COLUMN MailDomainSuffix TEXT;`);

  const graphInsert = db.prepare(`INSERT INTO AttackPathEntityChokePoints_History
    (ClientName,SnapshotDate,SyncedAt,EntityKind,NodeId,EntityName,NodeType,PathCount,IncomingPaths,OutgoingPaths,
      TopIssues,RiskScore,AccountUpn,AssignedRolesCount,HasLeakedCredentials,HasAdLeakedCredentials,HasHighRiskVulns,RdpAllowed,IsCustomerFacing)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const addNode = (day, kind, id, name, upn = null, client = "Fixture", time = "10:00:00") =>
    graphInsert.run(client, day, `${day}T${time}Z`, kind, id, name, "node", 10, 5, 5, "issue", "High", upn, 0, 0, 0, 0, 0, 0);
  const alice = "alice+o'hare@example.test";
  addNode("2026-01-01", "device", "shared", "Old shared");
  addNode("2026-01-01", "identity", "kept", "Kept", alice);
  addNode("2026-01-01", "device", "old", "Old");
  addNode("2026-01-02", "device", "stale", "Stale batch", null, "Fixture", "09:00:00");
  addNode("2026-01-02", "device", "shared", "Shared device");
  addNode("2026-01-02", "identity", "shared", "Shared identity", alice);
  addNode("2026-01-02", "identity", "kept", "Kept", alice);
  addNode("2026-01-02", "device", "new' &?", "New");
  addNode("2026-01-02", "device", "new' &?", "New duplicate");
  addNode("2026-01-02", "device", "All", "Reserved node");
  addNode("2026-01-02", "identity", "missing-upn", "No UPN");
  addNode("2026-01-02", "identity", "foreign", "Foreign only", "foreign@example.test");
  addNode("2026-01-02", "identity", "ambiguous", "Ambiguous", "charlie@example.test");
  addNode("2026-01-02", "application", "app", "Application");
  addNode("2026-01-02", "identity", "foreign", "Other client", alice, "Other");

  const graphState = defaults(graph);
  const nodeTable = panel(graph, "Choke Points to Address");
  const allNodes = rows(nodeTable, graphState);
  assert.equal(allNodes.length, 10);
  assert.ok(!allNodes.some(r => r["Choke Point Name"] === "Stale batch" || r["Choke Point Name"] === "Other client"));
  const reserved = allNodes.find(r => r["Node ID"] === "All");
  const reservedState = { ...graphState, ...follow(linkFor(nodeTable, "Choke Point Name"), graphState, reserved) };
  assert.deepEqual(JSON.parse(reservedState.entity), ["All", "device"]);
  assert.deepEqual(rows(nodeTable, reservedState).map(r => r["Node ID"]), ["All"]);
  const identity = allNodes.find(r => r["Node ID"] === "shared" && r.Kind === "identity");
  const identityState = { ...graphState, ...follow(linkFor(nodeTable, "Choke Point Name"), graphState, identity) };
  assert.deepEqual(rows(nodeTable, identityState).map(r => r.Kind), ["identity"]);
  const matched = rows(panel(graph, "Confirmed current user matches"), identityState);
  assert.deepEqual(matched.map(r => r.UPN), [alice]);
  const issueLink = panel(graph, "Top Lateral-Path Issue Drivers").links[0].url;
  assert.equal(follow(issueLink, identityState).entity, identityState.entity);
  const userState = follow(linkFor(panel(graph, "Confirmed current user matches"), "UPN"), identityState, matched[0], matched[0].UPN);
  assert.equal(userState.upn, alice);
  for (const id of ["missing-upn", "foreign", "ambiguous"]) {
    const state = { ...graphState, entity: JSON.stringify([id, "identity"]) };
    assert.equal(rows(panel(graph, "Confirmed current user matches"), state).length, 0);
  }
  const deviceState = { ...graphState, entity: JSON.stringify(["shared", "device"]) };
  assert.match(rows(panel(graph, "Selected node resolution"), deviceState)[0].Resolution, /mapping unavailable/i);
  const appState = { ...graphState, entity: JSON.stringify(["app", "application"]) };
  assert.match(rows(panel(graph, "Selected node resolution"), appState)[0].Resolution, /unsupported kind/i);
  assert.equal(rows(nodeTable, { ...graphState, entity: JSON.stringify(["' OR 1=1 --", "device"]) }).length, 0);
  for (const [title, column] of [["Top 5 Systems at Risk", "Name"], ["Top 5 Identities at Risk", "Name"],
    ["Top Targets", "Entity"], ["Top Entry Points", "Entity"], ["Choke Points to Address", "Choke Point Name"]]) {
    assert.match(linkFor(panel(graph, title), column), /var-entity=/);
  }
  const graphLinks = JSON.stringify(graph.panels(L).map(p => [p.links, p.fieldConfig?.defaults?.links, p.fieldConfig?.overrides]));
  assert.ok(!graphLinks.includes("/d/sg-vuln-device"), "A graph node must not be used as an unverified machine ID");
  assert.equal(value(panel(graph, "Recorded node IDs entered"), graphState), 7);
  assert.equal(value(panel(graph, "Recorded node IDs left"), graphState), 1);
  const changes = panel(graph, "Observed recorded-entity changes");
  assert.equal(rows(changes, { ...graphState, graphChange: "Entered" }).length, 7);
  const left = rows(changes, { ...graphState, graphChange: "Left" })[0];
  const leftState = { ...graphState, ...follow(linkFor(changes, "Name"), graphState, left) };
  assert.equal(leftState.asof, "2026-01-01");
  assert.deepEqual(rows(nodeTable, leftState).map(r => r["Node ID"]), ["old"]);
  const entered = rows(changes, { ...graphState, graphChange: "Entered" }).find(r => r["Node ID"] === "new' &?");
  const enteredState = { ...graphState, ...follow(linkFor(changes, "Name"), graphState, entered) };
  assert.equal(enteredState.asof, "2026-01-02");
  assert.ok(rows(nodeTable, enteredState).every(r => r["Node ID"] === "new' &?"));
  assert.equal(value(panel(graph, "Recorded node IDs entered"), { ...graphState, asof: "2026-01-01" }), null);
  addNode("2026-01-02", "", "missing-kind", "No entity kind");
  assert.equal(value(panel(graph, "Recorded node IDs entered"), graphState), null);
  assert.match(rows(panel(graph, "Entity comparison coverage"), graphState)[0].Status, /missing node IDs or kinds/i);
  db.exec("DELETE FROM AttackPathEntityChokePoints_History WHERE NodeId='missing-kind'");
  addNode("2026-01-02", "identity", null, "No node ID");
  const missingNode = rows(nodeTable, graphState).find(r => r["Choke Point Name"] === "No node ID");
  const missingState = { ...graphState, ...follow(linkFor(nodeTable, "Choke Point Name"), graphState, missingNode) };
  assert.equal(rows(nodeTable, missingState).length, 0);
  assert.equal(value(panel(graph, "Recorded node IDs entered"), graphState), null);
  assert.match(rows(panel(graph, "Entity comparison coverage"), graphState)[0].Status, /missing node IDs/i);

  const mfaInsert = db.prepare(`INSERT INTO MfaRegistrations
    (Id,ClientName,SyncedAt,UserPrincipalName,UserDisplayName,IsAdmin,IsMfaRegistered,IsMfaCapable,
      IsPasswordlessCapable,IsSsprRegistered,MethodsRegistered,DefaultMfaMethod) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
  const addMfa = (id, upn, admin, registered, client = "Fixture") =>
    mfaInsert.run(id, client, "2026-01-02T10:00:00Z", upn, `User ${id}`, admin, registered, 1, 0, 0, "[]", "method");
  addMfa(1, alice, 1, 0);
  addMfa(2, "bob@example.test", 1, 1);
  addMfa(3, "unknown@example.test", 1, null);
  addMfa(4, "charlie@example.test", 0, 0);
  addMfa(5, "All", 1, 2);
  addMfa(6, "carol@example.test", 0, 1);
  addMfa(7, null, 0, 1);
  addMfa(8, alice, 1, 0, "Other");
  addMfa(9, "unknown@example.test", 1, null, "UnknownOnly");
  addMfa(10, "noadmin@example.test", null, 1);
  db.exec(`UPDATE MfaRegistrations SET IsMfaCapable=0 WHERE ClientName='Fixture' AND Id IN (1,4);
    UPDATE MfaRegistrations SET IsMfaCapable=NULL WHERE (ClientName='Fixture' AND Id=3) OR ClientName='UnknownOnly';
    UPDATE MfaRegistrations SET IsMfaCapable=2 WHERE ClientName='Fixture' AND Id=5;`);
  const existingColumns = new Set(db.prepare("PRAGMA table_info(MfaRegistrations)").all().map(c => c.name));
  for (const column of E.schema.MfaRegistrations) if (!existingColumns.has(column.name))
    db.exec(`ALTER TABLE MfaRegistrations ADD COLUMN "${column.name}" ${column.type}`);
  const postureColumns = new Set(db.prepare("PRAGMA table_info(PostureSnapshots)").all().map(c => c.name));
  for (const column of E.schema.PostureSnapshots) if (!postureColumns.has(column.name))
    db.exec(`ALTER TABLE PostureSnapshots ADD COLUMN "${column.name}" ${column.type}`);
  const mfaState = defaults(scorecard);
  const roster = panel(scorecard, "MFA registration records (all matching rows)");
  const rawCount = panel(scorecard, "Mfa Registrations evidence rows");
  const rawList = panel(scorecard, "Mfa Registrations evidence (first 500 by record ID)");
  for (const [title, population, expected] of [
    ["Observed registration records", "All", 8], ["Registered records", "Registered", 4],
    ["Explicitly unregistered records", "NotRegistered", 2], ["Unknown registration records", "Unknown", 2],
    ["Admins without registered MFA", "AdminWithoutMfa", 1], ["Admins with unknown registration", "AdminUnknown", 2],
    ["Unknown admin status records", "AdminStatusUnknown", 1]
  ]) {
    const card = panel(scorecard, title);
    assert.equal(value(card, mfaState), expected);
    const selected = { ...mfaState, ...follow(card.fieldConfig.defaults.links[0].url, mfaState) };
    assert.equal(selected.mfaPopulation, population);
    assert.equal(rows(roster, selected).length, expected, `${title} does not reconcile with its drill`);
    assert.equal(value(rawCount, selected), expected);
    assert.equal(rows(rawList, selected).length, expected);
  }
  assert.equal(value(panel(scorecard, "Registered % of observed records"), mfaState), 50);
  assert.equal(value(panel(scorecard, "Registered % of observed records"), mfaState, "Empty"), null);
  assert.equal(value(panel(scorecard, "Registered % of observed records"), mfaState, "UnknownOnly"), null);
  assert.equal(value(panel(scorecard, "Admins without registered MFA"), mfaState, "Empty"), null);
  assert.match(rows(panel(scorecard, "Registration collection context"), mfaState, "Empty")[0].Interpretation, /no registration records/i);
  const mfaMatches = rows(panel(scorecard, "Confirmed current user matches"), mfaState);
  assert.deepEqual(mfaMatches.map(r => r.UPN).sort(), [alice, "bob@example.test", "carol@example.test"].sort());
  const aliceRecord = rows(roster, mfaState).find(r => r.UPN === alice);
  const recordState = { ...mfaState, ...follow(linkFor(roster, "Record ID"), mfaState, aliceRecord, aliceRecord["Record ID"]) };
  assert.deepEqual(rows(roster, recordState).map(r => r.UPN), [alice]);
  assert.equal(rows(roster, { ...mfaState, record: "1' OR 1=1 --" }).length, 0);
  assert.equal(rows(roster, { ...mfaState, mfaPopulation: "invalid" }).length, 0);
  assert.equal(rows(roster, { ...mfaState, evidenceTable: "RiskyUsers", record: "1" }).length, 0);
  const comparison = rows(panel(scorecard, "Daily posture snapshot versus current records"), mfaState)[0];
  assert.equal(comparison["Daily admins without MFA"], 3);
  assert.equal(comparison["Current explicit admin records"], 1);
  assert.equal(value(panel(executive, "Admins Without MFA"), { machinegroup: "All" }), comparison["Daily admins without MFA"]);
  assert.equal(value(panel(executive, "Admins without MFA vs prior"), { machinegroup: "All" }), 2);
  const changesSpec = require("../specs/reports/what-changed.cjs");
  const movement = rows(panel(changesSpec, "KPI movement: baseline vs latest snapshot"), defaults(changesSpec));
  assert.equal(movement.length, 14);
  assert.equal(movement.find(r => r.Metric === "Admins Without MFA").Change, 2);
  assert.equal(movement.find(r => r.Metric === "Cloud Secure Score %").Direction, "unknown");
  const domainState = defaults(domains);
  assert.equal(value(panel(domains, "Admins Without MFA"), domainState), 1);
  assert.equal(value(panel(domains, "Admins Without MFA"), domainState, "Empty"), null);
  assert.equal(rows(panel(domains, "Admins without MFA (fix first)"), domainState).length, 1);
  assert.equal(value(panel(domains, "Overall MFA Capable"), domainState), 50);
  assert.equal(value(panel(tactical, "MFA Capable"), defaults(tactical)), 50);
  assert.equal(value(panel(domains, "Overall MFA Capable"), domainState, "UnknownOnly"), null);
  assert.equal(value(panel(tactical, "MFA Capable"), defaults(tactical), "Empty"), null);
  const domainSummary = panel(domains, "Domain MFA Summary");
  const domainUsers = panel(domains, "Users");
  const domainRow = rows(domainSummary, domainState).find(r => r["Mail Domain"] === "example.test");
  for (const [column, expected] of [["Not Capable", 2], ["Unknown Capability", 1]]) {
    assert.equal(domainRow[column], expected);
    const selected = { ...domainState, ...follow(linkFor(domainSummary, column), domainState, domainRow) };
    assert.equal(rows(domainUsers, selected).length, expected);
  }
  const reservedUpn = rows(domainUsers, domainState).find(r => r.UPN === "All");
  const missingUpn = { ...domainState, ...follow(linkFor(domainUsers, "UPN"), domainState, reservedUpn) };
  assert.equal(missingUpn.upn, "");
  addMfa(11, "person@All", 0, 0);
  db.exec("UPDATE MfaRegistrations SET IsMfaCapable=0 WHERE ClientName='Fixture' AND Id=11");
  const reservedDomain = rows(domainSummary, domainState).find(r => r["Mail Domain"] === "All");
  const selectedDomain = { ...domainState, ...follow(linkFor(domainSummary, "Mail Domain"), domainState, reservedDomain) };
  assert.deepEqual(JSON.parse(selectedDomain.domainKey), ["All"]);
  assert.deepEqual(rows(domainUsers, selectedDomain).map(r => r.UPN), ["person@All"]);
  assert.match(panel(executive, "Admins Without MFA").fieldConfig.defaults.links[0].url, /var-mfaPopulation=AdminWithoutMfa/);
  const sharedAdmin = A.mfa(L).find(p => p.title === "Admins without registered MFA");
  const sharedState = { ...mfaState, ...follow(sharedAdmin.fieldConfig.defaults.links[0].url, mfaState) };
  assert.equal(rows(roster, sharedState).length, value(sharedAdmin, mfaState));
  assert.equal(value(sharedAdmin, mfaState, "Empty"), null);
  const userDefaults = defaults(user);
  const registration = rows(panel(user, "MFA registration"), { ...userDefaults, upn: "unknown@example.test" })[0];
  assert.equal(registration["MFA Registered"], "Unknown");
  assert.equal(registration["MFA Capable"], "Unknown");
  const audits = panel(user, "Directory audit events (newest 200, initiated by the user or naming them as a target)");
  assert.equal(rows(audits, { ...userDefaults, upn: "" }).length, 0);
  assert.equal(rows(audits, { ...userDefaults, upn: "   " }).length, 0);
  assert.equal(rows(audits, missingUpn).length, 0);
  assert.equal(rows(audits, { ...userDefaults, upn: alice }).length, 1);
  assert.equal(rows(audits, { ...userDefaults, upn: "All" }).length, 2);
  const targets = new Map([
    ["sg-tactical-attack-paths", graph], ["sg-reports-mfa-scorecard", scorecard],
    ["sg-tactical-user", user], ["sg-tactical-mfa-domains", domains], ["sg-changes", require("../specs/reports/what-changed.cjs")]
  ]);
  for (const spec of [graph, scorecard, domains, tactical, executive, user]) for (const p of spec.panels(L)) {
    const links = [...(p.links || []), ...(p.fieldConfig?.defaults?.links || []),
      ...(p.fieldConfig?.overrides || []).flatMap(o => o.properties.filter(prop => prop.id === "links").flatMap(prop => prop.value))];
    for (const link of links) {
      const target = targets.get(/\/d\/([\w-]+)/.exec(link.url)?.[1]);
      if (!target) continue;
      const accepted = new Set(["client", "machinegroup", ...target.vars.map(v => v.name)]);
      for (const [, name] of link.url.matchAll(/[?&]var-([\w-]+)=/g))
        assert.ok(accepted.has(name), `${spec.route}: ${p.title} passes unsupported ${name}`);
    }
  }
  console.log("Synthetic MFA, attack-path identity, history and drill contracts passed.");
} finally {
  db.close();
}
