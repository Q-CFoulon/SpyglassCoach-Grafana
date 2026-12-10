const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "verify_dashboards.cjs"), "utf8");
const scope = require("../scope.js");

function verify({ unsupported = false, queryFailure = false } = {}) {
  const panel = (title, queryText = "SELECT 0 AS value") => ({ title, targets: [{ queryText }] });
  const dashboard = (uid, panels = []) => ({ uid, panels: panels.map((item, index) => ({ ...item, id: index + 1 })),
    links: [], templating: { list: [{ name: "client" }, { name: "machinegroup" }] } });
  const overview = dashboard("sg-coach-overview", [panel("Critical Vulnerabilities"), panel("Exploitable CVEs")]);
  const explorer = dashboard("sg-vuln-cve-explorer", [panel("Critical"), panel("Exploitable (public exploit)")]);
  const scenario = dashboard("sg-reports-what-if");
  const home = dashboard("sg-home");
  if (unsupported) home.links.push({ url: "/d/sg-coach-overview?var-unknown=1" });
  if (queryFailure) home.panels.push({ ...panel("Failing query", "BAD_QUERY"), id: 1 });
  const dashboards = [overview, explorer, scenario];
  const files = new Map(dashboards.concat(home).map(item => [`${item.uid}.json`, JSON.stringify(item)]));
  files.set("_index.json", JSON.stringify(dashboards.map(item => ({ uid: item.uid }))));
  let written;
  const fakeFs = {
    readFileSync: file => {
      assert.ok(files.has(path.basename(file)), `Unexpected file: ${file}`);
      return files.get(path.basename(file));
    },
    writeFileSync: (file, content) => { written = { file, results: JSON.parse(content) }; }
  };
  class FakeDatabase {
    prepare(sql) {
      if (sql === "BAD_QUERY") throw new Error("Synthetic query failure");
      return { all: () => sql === "SELECT Name FROM Clients ORDER BY Name" ? [{ Name: "Fixture" }] :
        sql.includes("SELECT t.CveId FROM") ? [] : [{ value: 0 }], get: () => ({ value: 0 }) };
    }
    close() {}
  }
  const runtime = {
    ROOT: __dirname, snapshotPath: () => "fictional.db", render: sql => sql,
    defaults: () => ({ machinegroup: "All" }), panels: item => item.panels
  };
  const modules = {
    fs: fakeFs, path, "node:assert/strict": assert, "node:sqlite": { DatabaseSync: FakeDatabase },
    "./query_runtime.cjs": runtime, "../scope.js": scope
  };
  const processStub = { argv: ["node", "verify", "--results", "fictional-results.json"], exitCode: undefined };
  vm.runInNewContext(source, {
    require: name => { assert.ok(Object.hasOwn(modules, name), `Unexpected module: ${name}`); return modules[name]; },
    process: processStub, console: { log() {}, error() {} }, performance: { now: () => 0 }
  });
  assert.equal(written.file, "fictional-results.json");
  return { exitCode: processStub.exitCode, results: written.results };
}

const clean = verify();
assert.equal(clean.exitCode, 0, JSON.stringify(clean.results.failures));
assert.equal(clean.results.unsupportedDrillParameters.length, 0);
const unsupported = verify({ unsupported: true });
assert.equal(unsupported.exitCode, 1);
assert.equal(unsupported.results.unsupportedDrillParameters.length, 1);
const failed = verify({ queryFailure: true });
assert.equal(failed.exitCode, 1);
assert.ok(failed.results.failures.some(item => item.error === "Synthetic query failure"));
console.log("Dashboard verifier clean, unsupported-drill and query-failure gates passed.");

async function audit({ token, status = 200 }) {
  const auditSource = fs.readFileSync(path.join(__dirname, "drill_audit.cjs"), "utf8");
  let capturedHeaders;
  let finish;
  const completed = new Promise(resolve => { finish = resolve; });
  const processStub = { argv: ["node", "audit"], env: token ? { GRAFANA_API_TOKEN: token } : {} };
  const fakeFs = { readdirSync: () => [], writeFileSync: () => finish() };
  vm.runInNewContext(auditSource, {
    require: name => ({ fs: fakeFs, path })[name], __dirname, process: processStub,
    console: { log() {}, warn() {} }, fetch: async (url, options) => {
      capturedHeaders = options.headers;
      return { ok: status === 200, status, json: async () => [] };
    }
  });
  await completed;
  return { headers: capturedHeaders, exitCode: processStub.exitCode };
}

(async () => {
  const anonymous = await audit({});
  assert.equal(anonymous.headers.Authorization, undefined);
  assert.equal(anonymous.exitCode, undefined);
  const authenticated = await audit({ token: "fictional-token" });
  assert.equal(authenticated.headers.Authorization, "Bearer fictional-token");
  assert.equal(authenticated.exitCode, undefined);
  const denied = await audit({ status: 401 });
  assert.equal(denied.exitCode, 1);
  console.log("Drill auditor anonymous, bearer-token and failed-live-audit gates passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });