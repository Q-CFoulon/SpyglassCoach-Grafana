const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");
const assert = require("node:assert/strict");
const Q = require("./query_runtime.cjs");
const artifacts = require("./workshop_artifacts.cjs");
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  if (args[i + 1] === undefined || args[i + 1].startsWith("--")) throw new Error(`Missing value for ${name}.`);
  return args[i + 1];
};
const out = path.join(Q.ROOT, "briefings");
const input = path.resolve(Q.ROOT, arg("--dashboards", "out-assessment"));
if (path.dirname(input) !== Q.ROOT || !/^out(?:-[a-z0-9-]+)?$/.test(path.basename(input))) throw new Error("Use a workspace dashboard output directory.");
const snapshot = Q.snapshotPath();
const db = new DatabaseSync(snapshot, { readOnly: true });
const clients = db.prepare("SELECT Name FROM Clients ORDER BY Name").all().map(r => r.Name);
const selected = arg("--client", "");
const checkOnly = args.includes("--check");
if (!selected && !checkOnly) throw new Error("Specify --client explicitly. Bulk client-data export is not enabled; --check validates without writing any briefings.");
if (selected && !clients.includes(selected)) throw new Error("Client does not exist in this snapshot.");
const kind = arg("--kind", "all");
if (!["saw", "vpw", "all"].includes(kind)) throw new Error("Kind must be saw, vpw or all.");
const engagement = arg("--engagement", "All");
const assessment = arg("--assessment", "All");
if (kind === "vpw" && args.includes("--engagement")) throw new Error("Engagement selection is supported only for SAW.");
if (kind === "saw" && args.includes("--assessment")) throw new Error("Assessment selection is supported only for VPW.");
for (const [selector, value, table] of [["engagement", engagement, "SawEngagements"], ["assessment", assessment, "VrmAssessments"]]) {
  if (value !== "All") {
    if (!selected) throw new Error(`Specify --client when selecting an ${selector}, including in --check mode.`);
    if (!db.prepare(`SELECT Id FROM ${table} WHERE ClientName=? AND CAST(Id AS TEXT)=?`).get(selected, value))
      throw new Error(`${selector} does not exist for this client in the snapshot.`);
  }
}
const slug = value => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const hash = crypto.createHash("sha256");
const fd = fs.openSync(snapshot, "r");
const buffer = Buffer.alloc(1024 * 1024);
let count;
try { while ((count = fs.readSync(fd, buffer)) > 0) hash.update(buffer.subarray(0, count)); }
finally { fs.closeSync(fd); }
const snapshotHash = hash.digest("hex");
const meta = db.prepare("SELECT BuiltAt,ActiveCutoff FROM SnapshotInfo").get();
const to = Math.floor(new Date(meta.BuiltAt).getTime() / 1000);
if (!Number.isFinite(to)) throw new Error("Snapshot BuiltAt is invalid.");
const range = { from: to - 180 * 86400, to };
let exportCount = 0;
const prepared = [];
for (const client of selected ? [selected] : clients) {
  for (const workshop of kind === "all" ? ["saw", "vpw"] : [kind]) {
    const uid = workshop === "saw" ? "sg-saw-evidence-pack" : "sg-presentations-vpw-evidence-pack";
    const dashboardJson = fs.readFileSync(path.join(input, uid + ".json"), "utf8");
    const dash = JSON.parse(dashboardJson);
    const variables = { ...Q.defaults(dash), machinegroup: arg("--group", "All") };
    const selector = workshop === "saw" ? "engagement" : "assessment";
    const context = workshop === "saw" ? engagement : assessment;
    if (context !== "All" && !Object.hasOwn(variables, selector))
      throw new Error(`Saved ${workshop.toUpperCase()} dashboard does not support ${selector} selection. An authorized rebuild is required.`);
    variables[selector] = context;
    const evidence = [];
    for (const panel of Q.panels(dash)) {
      for (const target of panel.targets || []) {
        if (!target.queryText) continue;
        const sql = Q.render(target.queryText, client, variables, range);
        const rows = db.prepare(sql).all();
        const cap = /\bLIMIT\s+(\d+)\s*;?\s*$/i.exec(sql);
        evidence.push({
          panelId: panel.id, title: panel.title, description: panel.description,
          sql, querySha256: crypto.createHash("sha256").update(sql).digest("hex"),
          rowCount: rows.length, listCap: cap ? Number(cap[1]) : null,
          potentiallyTruncated: cap ? rows.length >= Number(cap[1]) : false, rows
        });
      }
    }
    const clientKey = `${slug(client)}-${crypto.createHash("sha256").update(client).digest("hex").slice(0, 12)}`;
    const folder = path.join(out, clientKey, workshop, ...(context !== "All" ?
      [selector + "-" + crypto.createHash("sha256").update(context).digest("hex").slice(0, 16)] : []));
    const briefing = {
      formatVersion: 1, client, workshop, snapshot: path.basename(snapshot), snapshotSha256: snapshotHash,
      dashboardSha256: crypto.createHash("sha256").update(dashboardJson).digest("hex"),
      snapshotBuiltAt: meta.BuiltAt, activeDeviceCutoff: meta.ActiveCutoff, timeRange: range, variables,
      sourceDashboard: `http://127.0.0.1:3300/d/${uid}?var-client=${encodeURIComponent(client)}&var-machinegroup=${encodeURIComponent(variables.machinegroup)}` +
        `&var-${selector}=${encodeURIComponent(context)}`,
      reviewStatus: "Evidence draft - coach approval required",
      limitations: [
        "One pinned read-only snapshot; no claims about data collected after SnapshotBuiltAt.",
        "Historical app aggregates retain their original scope; do not infer remediation from a scope change.",
        "Lists can be capped; cap and truncation status are provided per query.",
        "Business goals, ownership and approvals require customer context; missing context is not generated.",
        context === "All" ? `All ${selector}s are general evidence, not a merged customer deck.` : `Stored context is scoped to the selected ${selector}.`,
        "Recorded inputs retain their dates; telemetry is current to this snapshot, not the workshop/assessment date.",
        "PowerPoint is an abbreviated evidence draft in an original Spyglass-style theme, not an approved customer template.",
        "Customer template approval, unattended scheduling authorization and generative narratives remain separate delivery gates."
      ],
      evidence
    };
    const document = artifacts.html(briefing);
    assert.ok(document.startsWith("<!doctype html>") && document.endsWith("</html>"));
    assert.ok(evidence.every(item => /^[a-f0-9]{64}$/.test(item.querySha256)));
    const outputs = {
      "evidence.json": JSON.stringify(briefing, null, 2),
      "briefing.html": document,
      "workshop-draft.pptx": artifacts.powerpoint(briefing),
      ...Object.fromEntries(evidence.map(item => [`panel-${item.panelId}.csv`, artifacts.csv(item.rows)]))
    };
    prepared.push({ folder, briefing, outputs });
    if (checkOnly) console.log(`Validated ${workshop.toUpperCase()} pack: ${evidence.length} queries; all formats rendered in memory; no files exported.`);
    exportCount++;
  }
}
db.close();
if (!checkOnly) for (const { folder, briefing, outputs } of prepared) {
  const version = artifacts.publish(folder, briefing, outputs);
  console.log(`Exported ${briefing.workshop.toUpperCase()}: ${briefing.evidence.length} evidence queries -> ${version}`);
}
console.log(checkOnly ? `${exportCount} workshop packs validated in memory. No client data was exported.` :
  `${exportCount} reproducible workshop briefings written. No data was sent outside this computer.`);
