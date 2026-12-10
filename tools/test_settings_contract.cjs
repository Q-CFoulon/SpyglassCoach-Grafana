const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const L = require("../lib.cjs");
const E = require("../specs/_evidence.js");
const Q = require("./query_runtime.cjs");
const settings = require("../specs/system/settings.cjs");
const db = new DatabaseSync(":memory:");
const client = "Client O'Hare & ?";
const state = { machinegroup: "Engineering & 1", ...Object.fromEntries(settings.vars.map(variable => [variable.name, variable.current.value])) };
const panels = settings.panels(L);
const panel = title => {
  const found = panels.find(item => item.title === title);
  assert.ok(found, `Missing panel: ${title}`);
  return found;
};
const rows = (title, overrides = {}, selected = client, range) =>
  db.prepare(Q.render(panel(title).targets[0].queryText, selected, { ...state, ...overrides }, range)).all();
const insert = (table, record) => db.prepare(`INSERT INTO "${table}" (${Object.keys(record).map(key => `"${key}"`).join(",")})
  VALUES (${Object.keys(record).map(() => "?").join(",")})`).run(...Object.values(record));
const follow = (url, selectedState = state, record = "") => {
  const resolved = url.replace(/\$\{__url_time_range\}/g, "from=1&to=2")
    .replace(/\$\{__value.raw:percentencode\}/g, encodeURIComponent(String(record)))
    .replace(/\$\{(\w+):percentencode\}/g, (_, name) => encodeURIComponent(name === "client" ? client : selectedState[name]));
  assert.ok(!resolved.includes("${"), resolved);
  const parsed = new URL(resolved, "http://grafana.example");
  assert.equal(parsed.searchParams.get("var-client"), client);
  assert.equal(parsed.searchParams.get("var-machinegroup"), state.machinegroup);
  assert.equal(parsed.searchParams.get("from"), "1");
  assert.equal(parsed.searchParams.get("to"), "2");
  return Object.fromEntries([...parsed.searchParams].filter(([key]) => key.startsWith("var-")).map(([key, value]) => [key.slice(4), value]));
};
const recordLink = title => panel(title).fieldConfig.overrides.find(override => override.matcher.options === "Record ID")
  .properties.find(property => property.id === "links").value[0].url;

try {
  for (const table of settings.sources) db.exec(`CREATE TABLE "${table}" (${E.schema[table].map(column => `"${column.name}" ${column.type}`).join(",")})`);
  insert("Clients", { Id: 1, Name: client, TenantId: "tenant-a", LastSyncStatus: "Success" });
  insert("Clients", { Id: 2, Name: "Other", TenantId: "tenant-b", LastSyncStatus: "Failed" });
  for (const record of [
    { Id: 1, ClientName: client, SyncType: "Full", StartedAt: "2026-01-01T10:00:00Z", Status: "Success", RecordsSynced: 0 },
    { Id: 2, ClientName: client, SyncType: "Full", StartedAt: "2026-01-02T10:00:00Z", Status: "Partial", RecordsSynced: 2 },
    { Id: 3, ClientName: client, SyncType: "Full", StartedAt: "2026-01-02T10:00:00Z", Status: "Failed" },
    { Id: 4, ClientName: client, SyncType: "Quick", StartedAt: null, Status: null },
    { Id: 5, ClientName: "Other", SyncType: "Full", StartedAt: "2027-01-01T00:00:00Z", Status: "Success" },
    { Id: 6, ClientName: client, SyncType: "Full", StartedAt: "invalid", Status: "Unknown" }
  ]) insert("SyncLogs", { ErrorDetails: "PRIVATE RAW ERROR", EndpointStatuses: "PRIVATE ENDPOINTS", ...record });
  insert("ClientContextNotes", { Id: 1, ClientName: client, Status: "Active", Subject: "Selected client" });
  insert("ClientContextNotes", { Id: 1, ClientName: "Other", Status: "Active", Subject: "Foreign same ID" });
  insert("SyncSchedules", { Id: 1, SyncTarget: "all", LastRunStatus: "Failed", Enabled: 1 });

  assert.equal(rows("Selected client resolution")[0].Resolution, "Resolved");
  assert.equal(rows("Selected client recorded status")[0]["Tenant ID"], "tenant-a");
  assert.deepEqual(rows("Latest recorded sync attempt per type").map(record => record["Record ID"]), [3, 4]);
  assert.equal(rows("Latest recorded sync attempt per type")[1]["Recorded status"], "Unknown");
  for (const table of ["SyncLogs", "ClientContextNotes", "SyncSchedules"]) {
    const label = `${table === "SyncSchedules" ? "Global " : ""}${E.titleOf(table)}`;
    const countTitle = `${label} matching stored rows`;
    const listTitle = `${label} evidence (500 rows per page by record ID)`;
    const card = panel(countTitle);
    const population = follow(card.fieldConfig.defaults.links[0].url);
    assert.equal(rows(countTitle)[0].value, rows(listTitle, population).length);
    const first = rows(listTitle)[0];
    const exact = follow(recordLink(listTitle), state, first["Record ID"]);
    exact.evidenceTable = table;
    assert.equal(rows(listTitle, exact).length, 1);
    assert.equal(rows(countTitle, exact)[0].value,
      rows(listTitle, follow(card.fieldConfig.defaults.links[0].url, exact)).length);
    assert.equal(rows(listTitle, { ...exact, record: "1' OR 1=1 --" }).length, 0);
    assert.equal(rows(listTitle, { ...exact, severity: "High" }).length, 0);
    assert.equal(rows(listTitle, { ...exact, evidenceTable: "Users" }).length, 0);
    assert.match(panel(listTitle).description, /Page size: 500/);
    assert.match(panel(listTitle).description, /time picker and device group do not filter/);
    assert.equal(rows(countTitle, { status: "Failed" })[0].value, rows(listTitle, { status: "Failed" }).length);
    assert.deepEqual(rows(listTitle, { machinegroup: "Other" }), rows(listTitle));
    assert.deepEqual(rows(listTitle, {}, client, { from: 0, to: 1 }), rows(listTitle));
  }
  const syncList = "Sync Logs evidence (500 rows per page by record ID)";
  const latestLink = recordLink("Latest recorded sync attempt per type");
  const latestState = follow(latestLink, { ...state, status: "Success", severity: "High" }, 3);
  assert.equal(rows(syncList, latestState)[0].Status, "Failed");
  assert.ok(!JSON.stringify(rows(syncList)).includes("PRIVATE"));
  assert.equal(rows("Client Context Notes evidence (500 rows per page by record ID)")[0].Subject, "Selected client");
  for (const selected of ["Missing", "' OR 1=1 --"]) {
    assert.equal(rows("Selected client resolution", {}, selected)[0].Resolution, "Unknown client - no client evidence");
    assert.equal(rows("Selected client recorded status", {}, selected).length, 0);
    assert.equal(rows("Sync Logs matching stored rows", {}, selected)[0].value, null);
    assert.equal(rows(syncList, {}, selected).length, 0);
    assert.equal(rows("Latest recorded sync attempt per type", {}, selected).length, 0);
    assert.equal(rows("Global Sync Schedules matching stored rows", {}, selected)[0].value, 1);
  }
  insert("Clients", { Id: 3, Name: "Empty" });
  assert.equal(rows("Sync Logs matching stored rows", {}, "Empty")[0].value, 0);
  assert.equal(rows("Latest recorded sync attempt per type", {}, "Empty").length, 0);
  for (let index = 10; index < 511; index++) insert("SyncLogs", { Id: index, ClientName: client, SyncType: "Full" });
  assert.equal(rows(syncList).length, 500);
  assert.equal(rows("Sync Logs matching stored rows")[0].value, 506);
  const secondPage = rows(syncList, { page: "2" });
  assert.equal(secondPage.length, 6);
  assert.equal(new Set([...rows(syncList), ...secondPage].map(record => record["Record ID"])).size, 506);
  const next = panel("Sync Logs evidence pages").fieldConfig.overrides.find(override => override.matcher.options === "Next page")
    .properties.find(property => property.id === "links").value[0].url;
  assert.equal(rows("Sync Logs evidence pages")[0]["Next page"], 2);
  assert.deepEqual(rows(syncList, follow(next, state, 2)), secondPage);
  for (const page of ["0", "-1", "1.5", "bad", "1' OR 1=1 --", "1000000001"]) {
    assert.equal(rows(syncList, { page }).length, 0);
    assert.equal(rows("Sync Logs evidence pages", { page })[0]["Current page"], null);
  }
  insert("Clients", { Id: 4, Name: client, TenantId: "different-tenant" });
  assert.equal(rows("Selected client resolution")[0].Resolution, "Ambiguous client - no client evidence");
  assert.equal(rows("Selected client recorded status").length, 0);
  assert.equal(rows("Sync Logs matching stored rows")[0].value, null);
  assert.equal(rows(syncList).length, 0);
  console.log("PASS: Settings client resolution, tenant isolation, status evidence, global scope, caps and reconciled drills (synthetic only)");
} finally {
  db.close();
}