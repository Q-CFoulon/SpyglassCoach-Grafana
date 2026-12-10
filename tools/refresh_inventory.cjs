const fs = require("fs");
const path = require("path");
const Q = require("./query_runtime.cjs");
const args = process.argv.slice(2);
const dir = path.join(Q.ROOT, args.find(arg => !arg.startsWith("--")) || "out-assessment");
const index = JSON.parse(fs.readFileSync(path.join(dir, "_index.json"), "utf8"));
const previous = JSON.parse(fs.readFileSync(path.join(Q.ROOT, "tools", "inventory.json"), "utf8"));
const auditPath = path.join(Q.ROOT, "tools", "drill-audit.json");
const audit = fs.existsSync(auditPath) ? JSON.parse(fs.readFileSync(auditPath, "utf8")) : [];
const issuesPath = path.join(Q.ROOT, "tools", "feature-requests.json");
const issues = fs.existsSync(issuesPath) ? JSON.parse(fs.readFileSync(issuesPath, "utf8")) : [];
const validationPath = path.join(Q.ROOT, "tools", "validation-results.json");
const validation = fs.existsSync(validationPath) ? JSON.parse(fs.readFileSync(validationPath, "utf8")) : null;
const sections = JSON.parse(fs.readFileSync(path.join(Q.ROOT, "specs", "sections.json"), "utf8"));
const rows = index.map(d => {
  const page = previous.find(p => p.route === d.route);
  const dashboard = JSON.parse(fs.readFileSync(path.join(dir, d.uid + ".json"), "utf8"));
  const a = audit.find(a => a.uid === d.uid);
  return {
    ...(page || {}), section: sections.find(s => s.key === d.section).title, route: d.route,
    uid: d.uid, tables: d.sources.join(", "), spec: d.file, implementation: d.implementation,
    panels: Q.panels(dashboard).filter(p => p.targets?.length).length,
    status: d.implementation === "blocked-no-feed" ? "blocked-no-feed" : "built-offline",
    "drill-down": a ? `${a.kpisDrilled}/${a.kpis} KPI; ${a.tablesLinked}/${a.tables} tables; ${a.broken.length} broken targets` : "not audited",
    validation: validation ? `${validation.failures.filter(f => f.check.startsWith(d.uid + ":")).length} saved-output failures; source/live parity remains separate` : "Not validated",
    "feature request": issues.find(i => i.uid === d.uid)?.url || "",
    parity: d.implementation === "evidence-only" ? "Not verified; evidence-only fallback" :
      d.implementation === "analytical" ? "New analytical view; model limits displayed" : "Requires live/source revalidation",
    publication: "Not performed in this session: Grafana service access blocked"
  };
});
fs.writeFileSync(path.join(Q.ROOT, "tools", "inventory.json"), JSON.stringify(rows, null, 1));
const cell = text => String(text || "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
const lines = [
  "# Spyglass Coach to Grafana inventory", "",
  `**${previous.filter(p => p.razor).length} cached app routes; ${rows.length} dashboard definitions plus Home.**`,
  "**Offline builds are not verified application parity or live deployment.** One patch-note page is a blocked feed placeholder.",
  validation ? `Saved-output check: ${validation.queryExecutions} query executions, ${validation.reconciliations} reconciliations, ${validation.failures.length} failures; maximum ${validation.maxQueryMs} ms.` : "",
  "This inventory includes every cached current route, canonical entity detail targets and five new analytical/workshop views.",
  "Offline validation does not certify complete application-source parity or live Grafana publication/rendering.",
  "Current CVE views default to All device groups on active devices. Daily history retains original scope and is labeled separately.",
  "Every generated evidence count uses exactly the same table/client/record/severity/status filters as its detail query. Lists disclose their caps.",
  "Automatic dashboard refresh re-queries the current pinned snapshot; it does not fetch upstream feeds or make an old snapshot fresh.",
  "", "## Rebuild and checks", "",
  "```powershell", "node build.cjs --out out-assessment",
  "node tools\\verify_dashboards.cjs", "node tools\\drill_audit.cjs --offline --out out-assessment",
  "node tools\\export_workshop.cjs --check", "node tools\\refresh_inventory.cjs", "```", "",
  "## Definitions", "",
  "- **existing-spec**: pre-existing authored dashboard, requiring source/live revalidation.",
  "- **evidence-only**: built evidence tables plus supported analytical panels, NOT a faithful recreation of every app-specific metric.",
  "- **analytical**: new deterministic analytical/evidence output with assumptions and data limitations.",
  "- **blocked-no-feed**: navigable gap explanation; no pretend patch-note data.",
  "", "## Dashboard inventory", "",
  "| Section | Route / Dashboard | Implementation | Data sources | Queries | Drill coverage | Feature request | Parity |",
  "|---|---|---|---|---:|---|---|---|",
  ...rows.map(r => `| ${cell(r.section)} | ${cell(r.route)} | ${r.implementation} | ${cell(r.tables)} | ${r.panels} | ${cell(r["drill-down"])} | ${r["feature request"] || "-"} | ${cell(r.parity)} |`),
  "", "## Delivery gates still open", "",
  "Exact source/page parity for every evidence-only route; remaining table/entity drill contracts; full graph and business-impact models; feed completeness; live upload/rendering; client-data export approval; approved branded deck rendering and scheduled delivery.",
  "See ISSUES.md and tools\\feature-requests.json. No customer data or SQL is included in GitHub issue descriptions.", ""
];
const inventoryPath = path.join(Q.ROOT, "INVENTORY.md");
if (args.includes("--preserve-notes")) {
  const existing = fs.readFileSync(inventoryPath, "utf8");
  const marker = existing.indexOf("## Dashboard inventory");
  if (marker < 0) throw new Error("Cannot preserve inventory notes: Dashboard inventory heading is missing.");
  fs.writeFileSync(inventoryPath, existing.slice(0, marker) + lines.slice(lines.indexOf("## Dashboard inventory")).join("\n"));
} else {
  fs.writeFileSync(inventoryPath, lines.join("\n"));
}
const columns = ["section", "route", "uid", "implementation", "tables", "panels", "status", "drill-down", "feature request", "parity", "publication"];
const csvCell = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';
fs.writeFileSync(path.join(Q.ROOT, "tools", "inventory.csv"),
  [columns.map(csvCell).join(","), ...rows.map(r => columns.map(c => csvCell(r[c])).join(","))].join("\r\n") + "\r\n");
console.log(`${rows.length} dashboard definitions inventoried; offline status and unverified parity retained.`);
