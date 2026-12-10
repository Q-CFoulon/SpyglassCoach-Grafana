const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const ROOT = path.join(__dirname, "..");
const file = path.join(__dirname, "feature-requests.json");
const index = JSON.parse(fs.readFileSync(path.join(ROOT, "out-assessment", "_index.json"), "utf8"));
const prior = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
const gaps = [
  ["parity", "certify every dashboard against application semantics",
    "Certify every inventoried current/future page against application logic, filters, thresholds, all-tenant output and live rendering. Evidence-only views are not parity. Verify same-snapshot count/detail reconciliation, URL filters, caps and missing-data semantics. Coordinate scope with #65 and score family with #66 and #70."],
  ["decks", "render approved SAW and VPW decks from pinned evidence",
    "Consume versioned evidence packs rather than manually recomputing workshop facts. Map facts and charts to an approved slide template, keep provenance and drill links, export PowerPoint/PDF, require coach approval, validate slide numbers against their source, and preserve prior approved versions. Do not fabricate business context or approvals. Coordinate #71, #51 and #55."],
  ["scheduled-evidence", "schedule atomic workshop evidence refresh and delivery",
    "After a successful upstream snapshot, automatically produce client-isolated SAW/VPW evidence and reviewed briefing drafts. Use atomic publication, immutable snapshot IDs, retries, explicit failures, retention and role-controlled delivery. Never partially replace a published pack. Export age and feed watermark status; mark old artifacts stale. Include encrypted artifact storage and no customer data in logs or issue bodies. Coordinate #85."],
  ["graph", "collect full attack graph and business-asset relationships",
    "Recorded choke-point counts are not a complete attack graph. Persist stable nodes/edges and relationship evidence with tenant and snapshot IDs. Resolve asset and identity identifiers without fuzzy-name joins; capture criticality, business service and dependency mappings. Validate graph reachability and deduplicate blast-radius assets. Display unresolved relationships and confidence instead of a fabricated impact count."],
  ["what-if", "validate policy, financial-loss and transitive risk scenarios",
    "A one-CVE set-removal counterfactual is not a probability, policy simulation or financial forecast. Collect policy evaluation inputs, business-impact assumptions, graph edges and historical outcomes; define versioned models with uncertainty, validation and approval. Label scenarios hypothetical, separate observations from predictions, and never apply remediation from a dashboard scenario."],
  ["history", "version historical scopes and record empty evidence sets",
    "Historical CVE and posture aggregates may use a legacy group scope. Record per-snapshot manifests, group scope, time cutoff, collection status, schema version and empty sets. Support historical entity drill-through and baselines with no members. Do not label an item resolved merely because collection failed or scope changed. Start a new series when definitions change; do not invent backfilled all-group history."],
  ["feeds", "complete missing security feeds without treating emptiness as safety",
    "Surface per-domain collection status and implement missing domain, compliance, browser-extension and remediation evidence feeds. Distinguish no findings, not collected, forbidden, failed and stale. Keep permission diagnosis actionable and tenant isolated. Update dashboards automatically once valid data arrives. Coordinate #63, #73, #74 and #75; patch compliance requires the real Intune/Azure Update Manager feeds in #83 and #84."],
  ["incident-history", "persist incident transitions and incident-asset relationships",
    "True MTTR requires stable incident IDs, resolved timestamps and reopen/status transitions; LastUpdateDateTime must not be called resolution time. Persist complete incidents rather than a latest-item cap, plus provider incident-to-device/user relationships. Validate incident aging/MTTR units and links against the same evidence. Missing entity links must remain unknown, not fuzzy-matched."],
  ["benchmark", "define consented peer cohorts and defensible comparisons",
    "Within-client posture history is not a peer benchmark. Define consented, anonymized cohorts with sector, size, region, minimum cohort size, freshness, denominator and schema-version rules. Show confidence and unavailable cohorts. Validate privacy and permissions before comparison; never expose another customer's records."],
  ["write-actions", "keep workshop editing and approvals behind an authorized API",
    "Grafana snapshots are read-only. Implement tenant-authorized application/API workflows for customer profile edits, context, maturity assessment, assignment, workshop content and approvals, with concurrency checks, audit trail and validation. Link from evidence dashboards to these workflows; do not write directly to snapshot SQLite or trust client-supplied tenant IDs."],
  ["collection-quality", "publish endpoint watermarks and invalid score observations",
    "Expose collection status, per-endpoint timestamps and completeness rather than a single successful client sync label. Reject failed zero/zero score observations, report stale carried-forward values, distinguish cloud and tenant score families, and retain invalid-attempt diagnostics. Current lists and historical aggregates must show their separate cutoffs. Coordinate #63, #66, #67 and #85."],
  ["drill-contracts", "enforce every KPI and entity drill-through contract",
    "Test dashboard targets, accepted URL variable names, URL encoding and equivalent selected-client, group, severity, status and entity filters. Verify exact source rows behind every KPI, not simply presence of a link. Complete legacy KPI/chart and entity-link coverage, and show unsupported drill parameters as failures. Maintain historical-detail links for historical aggregates rather than sending users to incomparable current lists."],
  ["performance-release", "certify query latency and publish a fully validated build",
    "Require every all-tenant dashboard query to complete within two seconds on deployed snapshots, including cold-cache and filtered drill states. The saved offline fixture had five latency failures; targeted source-query fixes passed, but a final rebuild and live publication were permission-blocked. Rebuild only with approval, rerun the complete query and link suites, verify live rendering, and publish a release manifest tying dashboard query versions to the snapshot. Never mark an old generated artifact validated by a later source-only test."]
];
const defaultCriteria = `## Acceptance criteria
- Serve CISOs, managers and engineers with both headline findings and drillable evidence.
- Declare the metric definition, denominator, current/historical scope, snapshot watermark and list caps.
- Keep selected client, device group, time range and relevant filters across dashboard links; validate count/detail reconciliation for every tenant.
- Refresh analysis with the underlying evidence, not static generated claims.
- Present missing, stale, failed and unknown data explicitly; do not replace them with safe-looking zeros.
- Verify application-specific KPI parity and live Grafana rendering before closing.
- Measure every query against the two-second budget, including selected drill states.
- Export approved evidence/narrative outputs with provenance where supported.`;
const desired = [
  ...index.filter(d => d.implementation !== "existing-spec").map(d => ({
    uid: d.uid, type: "feature", title: `Feature request: Grafana dashboard - ${d.title} (${d.route})`,
    body: `## Dashboard\n${d.title}\nApplication/planned route: ${d.route}\n\n## Implementation status\nA local ${d.implementation} definition exists. This is not a claim of live deployment or complete application parity.\n\n${defaultCriteria}\n\n## Dependencies\nApplication parity certification and drill contracts are required. Workshop tools require approved deck generation and authorized write workflows. Specialized models and missing feeds must stay visibly unavailable until their dependencies are met.\n\nNo customer data is included in this request.`
  })),
  ...gaps.map(([key, title, need]) => ({
    uid: `gap-${key}`, type: "gap", title: `Grafana gap: ${title}`,
    body: `## Need\n${need}\n\n## Validation\nCover successful, empty, missing, stale, failed and cross-tenant cases. Preserve current behavior unless an explicitly reviewed semantic change is intended. Update the dashboard inventory with implementation and validation state.\n\nNo customer records or source queries are needed in this issue.`
  }))
];
const records = desired.map(d => ({ ...d, ...(prior.find(p => p.uid === d.uid) || {}),
  title: d.title, body: d.body }));
function save() { fs.writeFileSync(file, JSON.stringify(records, null, 2)); }
save();
if (!process.argv.includes("--publish")) {
  console.log(`Prepared ${records.filter(r => r.type === "feature").length} per-dashboard feature requests and ${records.filter(r => r.type === "gap").length} gap issues. Nothing published.`);
} else {
  const existing = JSON.parse(execFileSync("gh", ["issue", "list", "--repo", "Quisitive/SpyglassCoachDashboard",
    "--state", "all", "--limit", "1000", "--json", "title,url,number"], { encoding: "utf8" }));
  for (const record of records) {
    const found = existing.find(i => i.title === record.title);
    if (found) {
      record.url = found.url;
      record.number = found.number;
      record.status = "existing";
      save();
      continue;
    }
    if (record.url) continue;
    const url = execFileSync("gh", ["issue", "create", "--repo", "Quisitive/SpyglassCoachDashboard",
      "--title", record.title, "--body", record.body], { encoding: "utf8" }).trim();
    if (!/^https:\/\/github\.com\/Quisitive\/SpyglassCoachDashboard\/issues\/\d+$/.test(url))
      throw new Error(`Issue creation did not return a verifiable URL for ${record.uid}`);
    record.url = url;
    record.number = Number(url.split("/").at(-1));
    record.status = "created";
    save();
    console.log(`Created #${record.number}: ${record.uid}`);
  }
  console.log(`${records.filter(r => r.url).length}/${records.length} feature/gap issues recorded.`);
}
