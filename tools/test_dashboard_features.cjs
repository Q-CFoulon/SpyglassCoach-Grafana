const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const L = require("../lib.cjs");
const Q = require("./query_runtime.cjs");
const E = require("../specs/_evidence.js");
const A = require("../specs/_analysis.js");
const risks = require("../specs/reports/top-risks.cjs");
const posture = require("../specs/reports/posture-trend.cjs");
const changes = require("../specs/reports/what-changed.cjs");
const identity = require("../specs/reports/linked-risk.cjs");
const explorer = require("../specs/vuln/cve-explorer.cjs");
const user = require("../specs/tactical/user.cjs");
const scenario = A.future().find(spec => spec.route === "/reports/what-if");
const saw = A.future().find(spec => spec.route === "/saw/evidence-pack");
const vpw = A.future().find(spec => spec.route === "/presentations/vpw-evidence-pack");
const db = new DatabaseSync(":memory:");
const defaults = spec => ({ machinegroup: "Engineering", ...Object.fromEntries((spec.vars || []).map(v => [v.name, v.current.value])) });
const getPanel = (spec, title) => {
  const found = spec.panels(L).find(p => p.title === title);
  assert.ok(found, `Missing panel: ${title}`);
  return found;
};
const rows = (spec, title, state, client = "Fixture", range) =>
  db.prepare(Q.render(getPanel(spec, title).targets[0].queryText, client, state, range)).all();
const value = (spec, title, state, client) => rows(spec, title, state, client)[0]?.value;
const link = (panel, column) => {
  const override = panel.fieldConfig.overrides.find(o => o.matcher.id === "byName" && o.matcher.options === column);
  const result = override?.properties.find(p => p.id === "links")?.value[0]?.url;
  assert.ok(result, `${panel.title}: missing ${column} link`);
  return result;
};
const follow = (url, state, row = {}, clicked = "") => {
  const enc = x => encodeURIComponent(String(x ?? ""));
  const resolved = url.replace(/\$\{__url_time_range\}/g, "from=1&to=2")
    .replace(/\$\{__data\.fields\["([^"]+)"\]:percentencode\}/g, (_, field) => enc(row[field]))
    .replace(/\$\{__value\.raw:percentencode\}/g, enc(clicked))
    .replace(/\$\{(\w+):percentencode\}/g, (_, name) => enc(name === "client" ? "Fixture" : state[name]));
  assert.ok(!resolved.includes("${"), `Unresolved link: ${resolved}`);
  const parsed = new URL(resolved, "http://grafana.example");
  assert.equal(parsed.searchParams.get("var-client"), "Fixture");
  assert.equal(parsed.searchParams.get("var-machinegroup"), state.machinegroup);
  return Object.fromEntries([...parsed.searchParams].filter(([key]) => key.startsWith("var-"))
    .map(([key, val]) => [key.slice(4), val]));
};
const insert = (table, row) => {
  const cols = Object.keys(row);
  db.prepare(`INSERT INTO "${table}" (${cols.map(c => `"${c}"`).join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
    .run(...Object.values(row));
};

try {
  for (const table of ["TvmExports", "Recommendations", "RemediationTasks", "Users", "MfaRegistrations", "RiskyUsers",
    "PimRoleAssignments", "PostureSnapshots", "SawEngagements", "SawContentItems", "SawQuarterMetrics", "SawTopicSlides",
    "SawCustomerProfiles", "SawClientDatapoints", "VrmAssessments", "VrmCapabilityScores", "VrmPillarWeights",
    "VrmRoadmapItems", "VrmToolingSnapshots"]) {
    db.exec(`CREATE TABLE "${table}" (${E.schema[table].map(c => `"${c.name}" ${c.type}`).join(",")})`);
  }
  db.exec(`CREATE TABLE ActiveMachines(ClientName TEXT,MachineId TEXT);
    CREATE TABLE SnapshotInfo(BuiltAt TEXT,ActiveCutoff TEXT);
    INSERT INTO SnapshotInfo VALUES ('2026-01-03T00:00:00Z','2025-12-01T00:00:00Z');
    INSERT INTO ActiveMachines VALUES ('Fixture','d1'),('Fixture','d2'),('Fixture','d3'),('Fixture','d4'),('Other','d1');`);
  const addTvm = (client, device, cve, severity, extra = {}) => insert("TvmExports", {
    ClientName: client, DeviceId: device, DeviceName: device, CveId: cve, VulnerabilitySeverityLevel: severity,
    MachineGroups: "Engineering", ExploitabilityLevel: "NoExploit", SecurityUpdateAvailable: "false",
    CvssScore: 7, SyncedAt: "2026-01-03T00:00:00Z", ...extra
  });
  addTvm("Fixture", "d1", "CVE-A", "Critical", { ExploitabilityLevel: "ExploitIsPublic", SecurityUpdateAvailable: "true", RecommendationReference: "rec-A" });
  addTvm("Fixture", "d1", "CVE-A", "High", { RecommendationReference: "rec-A" });
  addTvm("Fixture", "d2", "CVE-A", "Critical", { RecommendationReference: "rec-A" });
  addTvm("Fixture", "d1", "CVE-B", "Critical", { RecommendationReference: "rec-B" });
  addTvm("Fixture", "d2", "CVE-C", "High");
  for (const cve of [null, "", "All", "  ", " all "]) addTvm("Fixture", "d1", cve, "Critical");
  addTvm("Fixture", "d3", "CVE-B", "Critical", { MachineGroups: "Sales" });
  addTvm("Fixture", "d3", "CVE-C", "Critical", { MachineGroups: "Sales" });
  addTvm("Fixture", "d4", "CVE-D", "Critical", { MachineGroups: "Sales" });
  addTvm("Fixture", "inactive", "CVE-INACTIVE", "Critical", { ExploitabilityLevel: "ExploitIsPublic" });
  addTvm("Other", "d1", "CVE-FOREIGN", "Critical", { ExploitabilityLevel: "ExploitIsPublic" });
  insert("Recommendations", { ClientName: "Fixture", RecommendationId: "rec-A", RecommendationName: "Fix A", Status: "Active" });
  insert("Recommendations", { ClientName: "Other", RecommendationId: "rec-A", RecommendationName: "Foreign" });
  insert("Recommendations", { ClientName: "Fixture", RecommendationId: "rec-B", RecommendationName: "Ambiguous 1" });
  insert("Recommendations", { ClientName: "Fixture", RecommendationId: "rec-B", RecommendationName: "Ambiguous 2" });
  insert("RemediationTasks", { Id: 1, ClientName: "Fixture", TaskId: "task-1", Title: "Fix A", Status: "Active", Priority: "High" });
  insert("RemediationTasks", { Id: 2, ClientName: "Fixture", TaskId: "task-2", Title: "Done", Status: "Completed" });
  insert("RemediationTasks", { Id: 3, ClientName: "Other", TaskId: "task-3", Title: "Foreign", Status: "Active" });

  const riskState = defaults(risks);
  const riskList = "Prioritized CVEs (all matching records)";
  for (const [title, focus, expected] of [["Observed keyed CVEs", "All", 3], ["Critical CVEs", "Critical", 2],
    ["CVEs with observed exploits", "Exploitable", 1], ["CVEs with an observed update", "UpdateAvailable", 1]]) {
    const card = getPanel(risks, title);
    const next = { ...riskState, ...follow(card.fieldConfig.defaults.links[0].url, riskState) };
    assert.equal(next.riskClass, focus);
    assert.equal(value(risks, title, riskState), expected);
    assert.equal(rows(risks, riskList, next).length, expected);
  }
  const riskRows = rows(risks, riskList, riskState);
  assert.equal(riskRows[0].CVE, "CVE-A");
  const target = { ...defaults(explorer), ...follow(link(getPanel(risks, riskList), "CVE"), riskState, riskRows[0], riskRows[0].CVE) };
  assert.equal(value(explorer, "Devices Affected (current scope)", target), 2);
  assert.equal(rows(risks, riskList, { ...riskState, machinegroup: "Sales" }).length, 3);
  assert.equal(rows(risks, riskList, { ...riskState, riskClass: "invalid" }).length, 0);
  const recommendations = rows(risks, "Recommendations explicitly referenced by scoped CVE records", riskState);
  assert.equal(recommendations.length, 1);
  assert.equal(recommendations[0]["Recommendation ID"], "rec-A");
  assert.equal(recommendations[0]["Referenced CVEs"], 1);
  assert.equal(recommendations[0]["Affected devices"], 2);
  assert.equal(rows(risks, "Active remediation tasks (client-wide, top 100)", riskState).length, 1);
  addTvm("Fixture", "d4", "CVE-UNKNOWN-FLAGS", null, {
    ExploitabilityLevel: null, SecurityUpdateAvailable: null, CvssScore: null
  });
  const unknownRisk = rows(risks, riskList, riskState).find(row => row.CVE === "CVE-UNKNOWN-FLAGS");
  assert.equal(unknownRisk.Critical, "Not observed");
  assert.equal(unknownRisk.Exploit, "Not confirmed");
  assert.equal(unknownRisk["Security update"], "Not confirmed");
  assert.equal(value(risks, "Observed keyed CVEs", riskState), rows(risks, riskList, riskState).length);

  addTvm("Fixture", "d1", "CVE-B", "High", { CvssScore: 10 });
  addTvm("Fixture", "d1", "CVE-B", "Critical", { CvssScore: 8 });
  const scenarioState = { ...defaults(scenario), scenarioCve: "CVE-A" };
  const outcome = state => rows(scenario, "Scenario outcome", state)[0];
  const one = outcome(scenarioState);
  assert.equal(one["Direct affected devices"], 2);
  assert.equal(one["Device-CVE pairs removed"], 2);
  assert.equal(one["Critical devices before"], 2);
  assert.equal(one["Critical devices after"], 1);
  assert.equal(one["Affected devices still critical"], 1);
  assert.equal(rows(scenario, "Selected device and CVE pairs (all matching records)", scenarioState).length, 2);
  assert.equal(rows(scenario, "Residual critical exposure on affected devices (top 500)", scenarioState)
    .find(row => row["Device ID"] === "d1" && row.CVE === "CVE-B").CVSS, 8);
  const twoState = { ...scenarioState, scenarioCve2: "CVE-B" };
  const two = outcome(twoState);
  assert.equal(two["Device-CVE pairs removed"], 3);
  assert.equal(two["Direct affected devices"], 2);
  assert.equal(two["Critical devices after"], 1);
  assert.equal(rows(scenario, "Selected device and CVE pairs (all matching records)", twoState).length, two["Device-CVE pairs removed"]);
  const unknownResidual = rows(scenario, "Residual critical exposure without navigable IDs (top 500)", twoState);
  assert.equal(unknownResidual.length, 5);
  assert.ok(unknownResidual.some(r => r["Recorded CVE ID"] === null));
  const noncritical = outcome({ ...scenarioState, scenarioCve: "CVE-C" });
  assert.equal(noncritical["Critical devices before"], 2);
  assert.equal(noncritical["Critical devices after"], 2);
  assert.equal(noncritical["Affected devices still critical"], 1);
  assert.equal(outcome({ ...scenarioState, scenarioCve2: "CVE-A" })["Device-CVE pairs removed"], 2);
  for (const invalid of [{ scenarioCve: "All" }, { scenarioCve: "missing" }, { scenarioCve2: "missing" },
    { scenarioCve2: "" }, { scenarioCve: "CVE-INACTIVE" }, { scenarioCve: "CVE-FOREIGN" },
    { scenarioCve: "CVE-A' OR 1=1 --" }]) {
    const result = outcome({ ...scenarioState, ...invalid });
    assert.match(result.Scenario, /^Unavailable/);
    assert.equal(result["Critical devices after"], null);
  }
  const scenarioLink = follow(link(getPanel(risks, riskList), "What if"), riskState, riskRows[0], riskRows[0]["What if"]);
  assert.equal(outcome({ ...defaults(scenario), ...scenarioLink })["Device-CVE pairs removed"], 2);
  db.exec("INSERT INTO ActiveMachines VALUES ('Fixture','d1'),('Fixture',NULL)");
  assert.equal(outcome(scenarioState)["Critical devices before"], 2);
  assert.equal(outcome(scenarioState)["Critical devices after"], 1);
  db.exec("INSERT INTO ActiveMachines VALUES ('Fixture','All')");
  addTvm("Fixture", "All", "CVE-A", "Critical");
  assert.equal(outcome(scenarioState)["Direct affected devices"], 3);
  assert.equal(rows(scenario, "Selected device and CVE pairs (all matching records)", scenarioState).length, 3);
  assert.equal(rows(scenario, "Selected devices with navigable IDs", scenarioState).length, 2);
  addTvm("Fixture", "d1", "CVE-SALES", "High", { MachineGroups: "Sales" });
  const sales = { ...scenarioState, machinegroup: "Sales", scenarioCve: "CVE-SALES" };
  assert.equal(outcome(sales)["Critical devices before"], 2);
  assert.equal(outcome(sales)["Critical devices after"], 2);
  assert.equal(outcome(sales)["Affected devices still critical"], 0);
  assert.equal(rows(scenario, "Residual critical exposure on affected devices (top 500)", sales).length, 0);
  addTvm("Fixture", "d1", "CVE-NULLGROUP", "Critical", { MachineGroups: null });
  const nullGroup = { ...scenarioState, scenarioCve: "CVE-NULLGROUP" };
  assert.match(outcome(nullGroup).Scenario, /^Unavailable/);
  assert.equal(outcome({ ...nullGroup, machinegroup: "All" })["Direct affected devices"], 1);

  const snapshot = (id, client, day, capture, values) => insert("PostureSnapshots", {
    Id: id, ClientName: client, SnapshotDate: day, CapturedAt: `${day}T${capture}:00Z`, ...values
  });
  snapshot(1, "Fixture", "2026-01-01", "09:00", { PostureIndex: 50, CriticalVulns: 99, MfaRegisteredPct: 60 });
  snapshot(2, "Fixture", "2026-01-01", "10:00", { PostureIndex: 60, CriticalVulns: 9, MfaRegisteredPct: 60 });
  snapshot(3, "Fixture", "2026-01-02", "10:00", { PostureIndex: 65, CriticalVulns: 8, MfaRegisteredPct: 65 });
  snapshot(4, "Fixture", "2026-01-03", "10:00", { PostureIndex: 70, CriticalVulns: 5, MfaRegisteredPct: null });
  snapshot(5, "Other", "2026-01-04", "10:00", { PostureIndex: 1, CriticalVulns: 999 });
  snapshot(6, "Single", "2026-01-03", "10:00", { PostureIndex: 10, CriticalVulns: 1 });
  const postureState = defaults(posture);
  const range = { from: Date.parse("2026-01-01T00:00:00Z") / 1000, to: Date.parse("2026-01-03T23:59:59Z") / 1000 };
  const days = rows(posture, "Recorded snapshots in the chart window", postureState, "Fixture", range);
  assert.equal(days.length, 3);
  assert.equal(days.find(r => r["Snapshot day"] === "2026-01-01")["Posture index"], 60);
  const movement = rows(posture, "QBR KPI movement", postureState);
  assert.deepEqual(movement, rows(changes, "KPI movement: baseline vs latest snapshot", defaults(changes)));
  const critical = movement.find(r => r.Metric === "Critical Vulnerabilities");
  assert.deepEqual([critical.Baseline, critical.Latest, critical.Change, critical.Direction], [8, 5, -3, "better"]);
  assert.equal(movement.find(r => r.Metric === "MFA Registered %").Direction, "unknown");
  assert.equal(rows(posture, "QBR KPI movement", { ...postureState, since: "2026-01-01" })
    .find(r => r.Metric === "Critical Vulnerabilities").Baseline, 9);
  assert.equal(rows(posture, "QBR KPI movement", postureState, "Single").length, 0);
  assert.equal(getPanel(posture, "Posture and security scores").fieldConfig.defaults.custom.spanNulls, false);

  const alice = "alice+o'hare&one@example.test";
  const addUser = (id, upn, entra, client = "Fixture") => insert("Users", {
    Id: id, ClientName: client, UserPrincipalName: upn, EntraId: entra, DisplayName: `User ${id}`, SyncedAt: "2026-01-03"
  });
  addUser(1, alice, "id-1"); addUser(2, "bob@example.test", "id-2");
  addUser(3, "charlie@example.test", "id-3"); addUser(4, "dana@example.test", "duplicate-id");
  addUser(5, "eve@example.test", "duplicate-id"); addUser(6, "duplicate@example.test", "id-6");
  addUser(7, "DUPLICATE@example.test", "id-7"); addUser(8, "All", "id-8");
  addUser(9, null, "id-9"); addUser(10, alice, "foreign-id", "Other");
  const addMfa = (upn, registered, client = "Fixture") => insert("MfaRegistrations", {
    ClientName: client, UserPrincipalName: upn, IsMfaRegistered: registered, SyncedAt: "2026-01-03"
  });
  addMfa(alice, 0); addMfa("bob@example.test", 1);
  addMfa("charlie@example.test", 0); addMfa("charlie@example.test", 1); addMfa("eve@example.test", 2);
  addMfa("duplicate@example.test", 0); addMfa(alice, 1, "Other");
  const addRisk = (upn, state, client = "Fixture") => insert("RiskyUsers", {
    ClientName: client, UserPrincipalName: upn, RiskState: state, IsDeleted: 0, SyncedAt: "2026-01-03"
  });
  for (const upn of [alice, "bob@example.test", "charlie@example.test", "eve@example.test", "duplicate@example.test", null])
    addRisk(upn, "atRisk");
  addRisk("dana@example.test", "dismissed"); addRisk(alice, "atRisk", "Other");
  const addRole = (id, type, assignment, role, client = "Fixture") => insert("PimRoleAssignments", {
    ClientName: client, PrincipalId: id, PrincipalType: type, AssignmentType: assignment, RoleDisplayName: role, SyncedAt: "2026-01-03"
  });
  addRole("id-1", "User", "Active", "Role A"); addRole("id-1", "User", "Eligible", "Role B");
  addRole("id-1", "Group", "Active", "Not a user assignment"); addRole("id-2", "User", "Active", "Role C");
  addRole("duplicate-id", "User", "Active", "Ambiguous ID"); addRole("id-1", "User", "Active", "Foreign role", "Other");
  const identityState = defaults(identity);
  const identities = "Linked identity records (all matching users)";
  for (const [title, focus, expected] of [["Users with a unique UPN", "All", 5], ["Users with observed active risk", "ActiveRisk", 4],
    ["Explicitly unregistered MFA", "UnregisteredMfa", 1], ["Unknown or ambiguous MFA", "UnknownMfa", 3],
    ["Active risk and unregistered MFA", "RiskAndUnregistered", 1], ["Active risk and recorded active roles", "RiskAndActiveRole", 2]]) {
    const card = getPanel(identity, title);
    const next = { ...identityState, ...follow(card.fieldConfig.defaults.links[0].url, identityState) };
    assert.equal(next.identityFocus, focus);
    assert.equal(value(identity, title, identityState), expected);
    assert.equal(rows(identity, identities, next).length, expected);
  }
  const roster = rows(identity, identities, identityState);
  assert.equal(roster.find(r => r.UPN === "charlie@example.test")["MFA registration"], "Ambiguous");
  assert.equal(roster.find(r => r.UPN === "dana@example.test")["Recorded active roles"], null);
  const aliceRow = roster.find(r => r.UPN === alice);
  const chosenUser = { ...identityState, ...follow(link(getPanel(identity, identities), "UPN"), identityState, aliceRow, alice) };
  assert.equal(chosenUser.identity, alice);
  assert.equal(rows(identity, identities, chosenUser).length, 1);
  const roles = rows(identity, "Selected user's recorded role assignments", chosenUser);
  assert.equal(roles.length, aliceRow["Recorded user role assignments"]);
  assert.equal(roles.filter(r => r.Assignment === "Active").length, aliceRow["Recorded active roles"]);
  assert.equal(rows(identity, "Selected user's recorded role assignments", { ...chosenUser, identityFocus: "UnknownMfa" }).length, 0);
  const currentUser = { ...defaults(user), ...follow(link(getPanel(identity, identities), "Current user"), identityState, aliceRow, alice) };
  assert.equal(rows(user, "Account", currentUser).length, 1);
  const quality = rows(identity, "Identity-link and collection quality", identityState)[0];
  assert.equal(quality["User records without a unique usable UPN"], 4);
  assert.equal(quality["Active-risk records without a unique user match"], 2);
  assert.equal(rows(identity, identities, { ...identityState, identity: "missing' OR 1=1 --" }).length, 0);

  for (const [id, client] of [[1, "Fixture"], [2, "Fixture"], [3, "Other"]]) {
    insert("SawEngagements", { Id: id, ClientName: client });
    insert("VrmAssessments", { Id: id, ClientName: client });
  }
  for (const [id, engagement, client] of [[1, 1, "Fixture"], [2, 1, "Fixture"], [3, 2, "Fixture"],
    [4, 3, "Fixture"], [5, 3, "Other"]])
    insert("SawContentItems", { Id: id, EngagementId: engagement, ClientName: client });
  insert("SawCustomerProfiles", { Id: 1, ClientName: "Fixture" });
  insert("SawClientDatapoints", { Id: 1, ClientName: "Fixture" });
  for (const table of ["VrmCapabilityScores", "VrmPillarWeights", "VrmRoadmapItems", "VrmToolingSnapshots"])
    for (const [id, assessment] of [[1, 1], [2, 1], [3, 2], [4, 3], [5, 999]]) insert(table, { Id: id, AssessmentId: assessment });
  for (const [spec, context, selected, firstTable] of [[saw, "engagement", "1", "SawContentItems"],
    [vpw, "assessment", "1", "VrmCapabilityScores"]]) {
    const state = { ...defaults(spec), [context]: selected };
    const availability = rows(spec, "Workshop evidence availability (not approval)", state);
    const row = availability.find(r => r["Evidence source"] === firstTable);
    assert.equal(row["Recorded rows"], 2);
    assert.equal(row.Status, "Records observed");
    const next = { ...state, ...follow(link(getPanel(spec, "Workshop evidence availability (not approval)"), "Evidence source"), state, row, firstTable) };
    assert.equal(next[context], selected);
    assert.equal(value(spec, `${E.titleOf(firstTable)} evidence rows`, next), row["Recorded rows"]);
    for (const invalid of ["3", "999", "1' OR 1=1 --"]) {
      const unavailable = rows(spec, "Workshop evidence availability (not approval)", { ...state, [context]: invalid });
      assert.ok(unavailable.every(r => r.Status === "Invalid selection" && r["Recorded rows"] === null));
    }
  }
  const targets = new Map([
    risks, posture, identity, scenario, saw, vpw, explorer, user, changes,
    require("../specs/vuln/recommendation.cjs"), require("../specs/vuln/remediation-tasks.cjs"),
    require("../specs/vuln/device.cjs"), A.future().find(s => s.route === "/system/data-quality")
  ].map(spec => [spec.uid || E.uidOf(spec.route), spec]));
  const panels = [risks, posture, identity, scenario].flatMap(spec => spec.panels(L))
    .concat([getPanel(saw, "Workshop evidence availability (not approval)"),
      getPanel(vpw, "Workshop evidence availability (not approval)")]);
  for (const panel of panels) {
    const links = [...(panel.links || []), ...(panel.fieldConfig?.defaults?.links || []),
      ...(panel.fieldConfig?.overrides || []).flatMap(o => o.properties.filter(p => p.id === "links").flatMap(p => p.value))];
    for (const item of links) {
      const target = /\/d\/([\w-]+)/.exec(item.url)?.[1];
      if (!target) continue;
      assert.ok(targets.has(target), `${panel.title}: missing target ${target}`);
      const accepted = new Set(["client", "machinegroup", ...(targets.get(target).vars || []).map(v => v.name)]);
      for (const [, name] of item.url.matchAll(/[?&]var-([\w-]+)=/g))
        assert.ok(accepted.has(name), `${panel.title}: ${target} does not accept ${name}`);
    }
  }
  assert.ok(getPanel(posture, "Posture and security scores").links[0].url.includes("var-since=${since:percentencode}"));
  console.log("Synthetic risk, QBR, identity, CVE-scenario and workshop availability checks passed.");
} finally {
  db.close();
}
