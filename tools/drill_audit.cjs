// Drill-down audit: every KPI/chart must click through, every link must land on a dashboard that exists.
// Usage: node tools/drill_audit.cjs [--grafana http://127.0.0.1:3300] [--json tools/drill-audit.json]
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const grafana = arg("--grafana", "http://127.0.0.1:3300");
const jsonOut = arg("--json", path.join(__dirname, "drill-audit.json"));
const offline = args.includes("--offline");
const onlyOut = arg("--out", "");

const NEEDS_DRILL = new Set(["stat", "gauge", "barchart", "piechart", "bargauge", "timeseries"]);
const linksOf = (p) => [
  ...(p.links || []),
  ...((p.fieldConfig && p.fieldConfig.defaults && p.fieldConfig.defaults.links) || []),
  ...(((p.fieldConfig && p.fieldConfig.overrides) || []).flatMap((o) => (o.properties || []).filter((x) => x.id === "links").flatMap((x) => x.value || []))),
];
const targetUid = (url) => (/\/d\/([A-Za-z0-9_-]+)/.exec(url || "") || [])[1];

async function main() {
  let live = null;
  if (!offline) try {
    const token = process.env.GRAFANA_API_TOKEN;
    const r = await fetch(`${grafana}/api/search?type=dash-db&limit=5000`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!r.ok) throw new Error(`Grafana search returned HTTP ${r.status}`);
    const dashboards = await r.json();
    if (!Array.isArray(dashboards)) throw new Error("Grafana search returned an invalid response");
    live = new Set(dashboards.map((d) => d.uid));
  } catch (error) {
    console.warn(`Grafana live audit failed: ${error.message}. Link targets are checked against built files only.`);
    process.exitCode = 1;
  }

  // Newest build of each uid across all out*/ folders (parallel authors used their own folders).
  const dashes = new Map();
  for (const dir of fs.readdirSync(root).filter((d) => /^out(-|$)/.test(d) && (!onlyOut || d === onlyOut))) {
    for (const f of fs.readdirSync(path.join(root, dir)).filter((f) => /^sg-.*\.json$/.test(f))) {
      const file = path.join(root, dir, f);
      const d = JSON.parse(fs.readFileSync(file, "utf8"));
      const mtime = fs.statSync(file).mtimeMs;
      const prev = dashes.get(d.uid);
      if (!prev || prev.mtime < mtime) dashes.set(d.uid, { d, mtime });
    }
  }
  const known = new Set([...dashes.keys(), ...(live || [])]);

  const rows = [];
  for (const [uid, { d }] of [...dashes].sort()) {
    if (uid === "sg-home") continue;
    const panels = (d.panels || []).flatMap((p) => (p.type === "row" ? [p, ...(p.panels || [])] : [p]));
    const data = panels.filter((p) => p.type !== "row" && p.type !== "text");
    const kpis = data.filter((p) => NEEDS_DRILL.has(p.type));
    const missing = kpis.filter((p) => linksOf(p).length === 0).map((p) => p.title);
    const tables = data.filter((p) => p.type === "table");
    const tablesLinked = tables.filter((p) => linksOf(p).length > 0).length;
    const targets = [...new Set([...data.flatMap(linksOf), ...(d.links || [])].map((l) => targetUid(l.url)).filter(Boolean))];
    const broken = targets.filter((t) => !known.has(t));
    const whyChanged = targets.includes("sg-changes") || /Changes since|What changed|Hist[A-Z]/i.test(JSON.stringify(d.panels));
    rows.push({ uid, title: d.title, panels: data.length, kpis: kpis.length, kpisDrilled: kpis.length - missing.length,
      tables: tables.length, tablesLinked, whyChanged, broken, missing, uploaded: live ? live.has(uid) : null });
  }

  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 100);
  console.log("uid".padEnd(42), "KPI-drill", "tbl-link", "why", "live", "broken-targets");
  for (const r of rows) {
    console.log(r.uid.padEnd(42), `${r.kpisDrilled}/${r.kpis}`.padEnd(9), `${r.tablesLinked}/${r.tables}`.padEnd(8),
      (r.whyChanged ? "yes" : "-").padEnd(3), (r.uploaded === null ? "?" : r.uploaded ? "yes" : "NO").padEnd(4), r.broken.join(","));
  }
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  const brokenAll = [...new Set(rows.flatMap((r) => r.broken))];
  console.log(`\n${rows.length} dashboards | KPI/chart drill ${sum("kpisDrilled")}/${sum("kpis")} (${pct(sum("kpisDrilled"), sum("kpis"))}%)` +
    ` | tables with entity links ${sum("tablesLinked")}/${sum("tables")} (${pct(sum("tablesLinked"), sum("tables"))}%)` +
    ` | why-changed on ${rows.filter((r) => r.whyChanged).length} | broken drill targets: ${brokenAll.join(", ") || "none"}`);
  fs.writeFileSync(jsonOut, JSON.stringify(rows, null, 2));
}
main();
