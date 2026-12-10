// Builds Grafana dashboards from specs/<section>/*.cjs into out/. Usage: node build.cjs
const fs = require("fs");
const path = require("path");
const L = require("./lib.cjs");
const S = require("./scope.js");
const E = require("./specs/_evidence.js");
const A = require("./specs/_analysis.js");

const ROOT = __dirname;
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ""; };
const ONLY = arg("--section");
const OUT = path.join(ROOT, arg("--out") || "out");
if (path.dirname(OUT) !== ROOT || !/^out(?:-[a-z0-9-]+)?$/i.test(path.basename(OUT))) {
  throw new Error("Output must be a named out or out-<section> directory directly inside this workspace.");
}
fs.mkdirSync(OUT, { recursive: true });
const ALL_SECTIONS = JSON.parse(fs.readFileSync(path.join(ROOT, "specs", "sections.json"), "utf8"));
const SECTIONS = ALL_SECTIONS.filter((s) => !ONLY || s.key === ONLY);

const slug = (route) => route.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
const uidOf = (route) => `sg-${slug(route)}`.slice(0, 40);

const clientVar = {
  name: "client", label: "Client", type: "query", datasource: L.DS, query: "SELECT Name FROM Clients ORDER BY Name",
  definition: "SELECT Name FROM Clients ORDER BY Name", refresh: 1, multi: false, includeAll: false, sort: 1,
  current: {}, options: [], hide: 0
};

function layout(panels) {
  let id = 0, x = 0, y = 0, rowH = 0;
  const out = [];
  for (const p of panels.flat().filter(Boolean)) {
    const { _w, _h, _row, ...rest } = p;
    if (_row) {
      if (x > 0) { y += rowH; x = 0; rowH = 0; }
      out.push({ ...rest, id: ++id, gridPos: { h: 1, w: 24, x: 0, y } });
      y += 1;
      continue;
    }
    const w = Math.min(_w || 6, 24), h = _h || 4;
    if (x + w > 24) { y += rowH; x = 0; rowH = 0; }
    out.push({ ...rest, id: ++id, gridPos: { h, w, x, y } });
    x += w; rowH = Math.max(rowH, h);
  }
  return out;
}

function navLinks(sectionKey) {
  return ALL_SECTIONS.map((s) => ({
    title: s.title, type: "dashboards", tags: [`sg-${s.key}`], asDropdown: true, includeVars: true, keepTime: false,
    targetBlank: false, icon: "external link", tooltip: "", url: ""
  })).concat([{ title: "Home", type: "link", url: "/d/sg-home", icon: "dashboard", includeVars: true, asDropdown: false, tags: [], keepTime: false, targetBlank: false, tooltip: "Spyglass Coach home" }]);
}

const built = [];
function emit(s, spec, panels, file) {
    if (built.some(b => b.db.uid === (spec.uid || uidOf(spec.route)) || b.spec.route === spec.route))
      throw new Error(`Duplicate dashboard identity: ${spec.route}`);
    const header = L.text("", `${spec.desc || ""}${spec.desc ? "  \n" : ""}App page: \`${spec.route}\` · read-only snapshot${spec.note ? ` · ${spec.note}` : ""}`, { h: 3 });
    const freshness = L.table("Evidence provenance", `SELECT BuiltAt AS "Snapshot built (UTC)", ActiveCutoff AS "Active-device cutoff (UTC)",
      'Current tables use the pinned snapshot; daily aggregates retain original scope' AS "Comparison contract" FROM SnapshotInfo`,
      { h: 3, filterable: false, links: [{ title: "Data quality and reconciliation", url: L.dash("sg-system-data-quality") }] });
    const db = {
      uid: spec.uid || uidOf(spec.route), title: spec.title, description: spec.desc || "", tags: ["spyglass", `sg-${s.key}`, ...(spec.tags || [])],
      editable: true, schemaVersion: 39, version: 1, graphTooltip: 1, timezone: "browser",
      time: spec.time || { from: "now-180d", to: "now" }, refresh: "5m", timepicker: {},
      templating: { list: spec.noClient ? [] : [clientVar, S.groupVar, ...(spec.vars || [])] }, annotations: { list: [] },
      links: navLinks(s.key).concat([{ title: "Data quality", type: "link", url: L.dash("sg-system-data-quality"), keepTime: true, includeVars: false }]),
      panels: layout([header, freshness, ...panels])
    };
    built.push({ section: s, spec, db, file });
    fs.writeFileSync(path.join(OUT, `${db.uid}.json`), JSON.stringify(db, null, 2));
}
for (const s of SECTIONS) {
  const dir = path.join(ROOT, "specs", s.key);
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".cjs")).sort()) {
    let spec, panels;
    try {
      spec = require(path.join(dir, file));
      panels = typeof spec.panels === "function" ? spec.panels(L) : spec.panels;
    } catch (e) {
      console.error(`SKIPPED ${s.key}/${file}: ${e.message.split("\n")[0]}`);
      process.exitCode = 2;
      continue;
    }
    emit(s, spec, panels, `${s.key}/${file}`);
  }
}
for (const page of E.catalog) {
  const key = page.route === "/settings" || page.route === "/sync-log" ? "system" : page.route.split("/")[1];
  const s = SECTIONS.find(s => s.key === key);
  if (!s || built.some(b => b.spec.route === page.route)) continue;
  const spec = E.make(page);
  emit(s, spec, spec.panels(L), "specs/_evidence.js");
}
for (const spec of A.future()) {
  const s = SECTIONS.find(s => s.key === spec.route.split("/")[1]);
  if (s) emit(s, spec, spec.panels(L), "specs/_analysis.js");
}

// Home: one dashboard list per section, in app nav order (full builds only).
if (!ONLY) {
const home = {
  uid: "sg-home", title: "Spyglass Coach - Home", tags: ["spyglass"], editable: true, schemaVersion: 39, version: 1, timezone: "browser",
  time: { from: "now-180d", to: "now" }, refresh: "5m", templating: { list: [clientVar, S.groupVar] }, annotations: { list: [] }, links: navLinks(""),
  panels: layout([
    L.text("Spyglass Coach dashboards in Grafana", `Grafana versions of the **Spyglass Coach** app pages (http://localhost:5000), querying a read-only snapshot of its database.
Pick a **Client** above, then open any dashboard below or use the section menus at the top of every dashboard. Refresh the data with \`Update-Grafana.ps1\` from this project directory.`, { h: 3 }),
    L.table("Data freshness", `SELECT c.Name AS Client, c.LastSyncAt AS "Last sync (app)", c.LastSyncStatus AS Status, (SELECT BuiltAt FROM SnapshotInfo) AS "Snapshot built" FROM Clients c ORDER BY c.Name`,
      { w: 24, h: 5, filterable: false, cols: { Status: { color: { Success: L.C.green, Partial: L.C.orange, Failed: L.C.red } } } }),
    ...SECTIONS.filter((s) => built.some((b) => b.section.key === s.key)).map((s) => ({
      type: "dashlist", title: `${s.title} (${built.filter((b) => b.section.key === s.key).length})`, _w: 8, _h: Math.min(16, 3 + built.filter((b) => b.section.key === s.key).length),
      options: { showStarred: false, showRecentlyViewed: false, showSearch: true, showHeadings: false, maxItems: 60, query: "", tags: [`sg-${s.key}`], includeVars: true, keepTime: false, folderUID: "" }
    }))
  ])
};
fs.writeFileSync(path.join(OUT, "sg-home.json"), JSON.stringify(home, null, 2));
}
fs.writeFileSync(path.join(OUT, "_index.json"), JSON.stringify(built.map((b) => ({
  uid: b.db.uid, title: b.db.title, route: b.spec.route, section: b.section.key, folder: b.section.title, file: b.file,
  implementation: b.spec.implementation || "existing-spec",
  sources: b.spec.sources || E.tablesOf(E.catalog.find(p => p.route === b.spec.route) || { tables: "" })
})), null, 1));
console.log(`${built.length} dashboards + home -> ${OUT}`);
for (const s of SECTIONS) { const n = built.filter((b) => b.section.key === s.key).length; if (n) console.log(`  ${s.title.padEnd(28)} ${n}`); }
