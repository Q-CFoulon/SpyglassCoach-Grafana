const fs = require("fs");
const path = require("path");
const S = require("../scope.js");
const ROOT = path.join(__dirname, "..");
const EXCLUDED = new Set(["AiConversations", "AiMessages", "AiProviderConfigs", "KeyVaultConfigs", "SyncStates", "sqlite_sequence"]);
const PRIVATE_COLUMNS = /^(Data|LogoData|ClientId|SecretExpiresAt|ErrorDetails|EndpointStatuses|RespondentEmail|KeyStakeholders|ProvisionedByWizard|ProvisioningStatus)$/;
const schema = Object.fromEntries(fs.readFileSync(path.join(ROOT, "tools", "schema.txt"), "utf8").trim().split(/\r?\n/).map(line => {
  const i = line.indexOf(":");
  return [line.slice(0, i), line.slice(i + 1).trim().split(", ").map(c => {
    const [name, type] = c.split(":");
    return { name, type };
  })];
}).filter(([table]) => !EXCLUDED.has(table)));
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "inventory.json"), "utf8")).filter(page => page.razor);
const titleOf = name => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
const uidOf = route => `sg-${route.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`.slice(0, 40);
const tablesOf = page => page.tables.split(", ").filter(Boolean);
const safeCols = table => {
  if (!schema[table]) throw new Error(`Unknown evidence table: ${table}`);
  return schema[table].filter(c => c.type !== "BLOB" && !PRIVATE_COLUMNS.test(c.name) && c.name !== "ClientName");
};
const namesOf = table => schema[table].map(c => c.name);
const timestamp = table => ["SyncedAt", "ImportedAt", "UpdatedAt", "CapturedAt", "StartedAt", "CreatedAt"].find(c => namesOf(table).includes(c));
function source(table) {
  const cols = namesOf(table);
  if (table === "TvmExports") return S.tvm;
  if (cols.includes("ClientName")) return `"${table}" t WHERE t.ClientName = ${S.CL}`;
  if (cols.includes("AssessmentId") && table.startsWith("Vrm"))
    return `"${table}" t WHERE t.AssessmentId IN (SELECT Id FROM VrmAssessments WHERE ClientName = ${S.CL})`;
  if (table === "ZtTaskCatalog")
    return `"${table}" t WHERE t.TaskId IN (SELECT TaskId FROM ZtAssessments WHERE ClientName = ${S.CL})`;
  if (table === "SyncSchedules") return `"${table}" t WHERE 1=1`;
  throw new Error(`No established client scope for ${table}`);
}
function filtered(table) {
  const cols = namesOf(table);
  const severity = ["Severity", "VulnerabilitySeverityLevel", "RiskLevel"].find(c => cols.includes(c));
  return source(table) + ` AND (\${evidenceTable:sqlstring} = 'All' OR \${evidenceTable:sqlstring} = '${table}')
    AND (\${record:sqlstring} = 'All' OR CAST(t.Id AS TEXT) = \${record:sqlstring})` +
    (severity ? ` AND (\${severity:sqlstring} = 'All' OR lower(t."${severity}") = lower(\${severity:sqlstring}))` : "") +
    (cols.includes("Status") ? ` AND (\${status:sqlstring} = 'All' OR lower(t.Status) = lower(\${status:sqlstring}))` : "");
}
const vars = L => [L.drillVar("evidenceTable", "Evidence source (table or All)"), L.drillVar("record", "Evidence record ID (or All)"),
  L.drillVar("severity", "Severity / risk level (or All)"), L.drillVar("status", "Status (or All)")];
function tablePanels(L, table, uid, options = {}) {
  const fields = safeCols(table);
  const go = extra => L.dash(uid, { evidenceTable: table, record: "All", severity: "${severity:percentencode}", status: "${status:percentencode}", ...options.linkVars, ...extra });
  const cols = { "Record ID": { link: go({ record: "${__value.raw:percentencode}" }), linkTitle: "Open this exact evidence record" } };
  const link = (name, target, variable) => {
    if (fields.some(c => c.name === name)) cols[titleOf(name)] = {
      link: L.dash(target, { [variable]: "${__value.raw:percentencode}" }), linkTitle: "Open entity details"
    };
  };
  link("UserPrincipalName", "sg-tactical-user", "upn");
  link("AccountUpn", "sg-tactical-user", "upn");
  link("CveId", "sg-vuln-cve-explorer", "cve");
  link("MachineId", "sg-vuln-device", "device");
  if (["TvmExports", "SoftwareInventory", "DeviceAvHealth", "DeviceVulnerabilitySummaries", "Misconfigurations"].includes(table))
    link("DeviceId", "sg-vuln-device", "device");
  link("RecommendationId", "sg-vuln-recommendation", "recommendation");
  Object.assign(cols, options.cols);
  const select = fields.map(c => `t."${c.name}" AS "${c.name === "Id" ? "Record ID" : titleOf(c.name)}"`).join(", ");
  const where = filtered(table) + (options.filter ? ` AND (${options.filter})` : "");
  const date = timestamp(table);
  const category = ["Severity", "RiskLevel", "State", "Status", "Category", "ComplianceState"].find(c => namesOf(table).includes(c));
  return [
    L.row(titleOf(table)),
    L.stat(`${titleOf(table)} evidence rows`, `SELECT COUNT(*) AS value FROM ${where}`, {
      w: 6, drill: go({}), desc: "Count of stored evidence rows under the displayed filters, not a derived business KPI. List cap: 500.",
      noValue: "Not collected"
    }),
    ...(date ? [L.stat(`${titleOf(table)} last observed`, `SELECT MAX(t."${date}") AS Observed FROM ${where}`, {
      w: 6, textMode: "value", fields: "/.*/", noValue: "Not collected", drill: go({})
    })] : []),
    ...(category ? [L.bar(`${titleOf(table)} by ${titleOf(category)}`,
      `SELECT COALESCE(t."${category}", 'Unknown') AS Category, COUNT(*) AS Rows FROM ${where} GROUP BY 1 ORDER BY 2 DESC`,
      { w: 12, h: 6, drill: go({}), desc: "Distribution of stored evidence rows; unknown is not compliant or safe." })] : []),
    L.table(`${titleOf(table)} evidence (first 500 by record ID)`, `SELECT ${select} FROM ${where} ORDER BY t.Id LIMIT 500`, {
      w: 24, h: 10, cols, noValue: "No matching records. Check collection status before treating an empty result as safe.",
      desc: table === "SyncSchedules" ? "Global scheduler configuration, not client-specific." :
        "Read-only evidence. Record ID opens the exact same row with matching table, client and filters."
    })
  ];
}
const LIMITATIONS = {
  "/reports/incident-mttr": "True MTTR needs incident resolved timestamps and transition history. LastUpdateDateTime is NOT a resolution timestamp.",
  "/reports/incident-device-correlation": "The stored incident model contains no stable device relationship. Shared names are NOT proof of an incident/device link.",
  "/reports/benchmark": "No vetted, consented peer cohort is available. Within-client history is not an industry benchmark.",
  "/tactical/risk-policy-impact": "Policy configuration and sign-in observations cannot simulate Conditional Access evaluation or establish causal impact.",
  "/reports/conditional-access-coverage": "Observed sign-in policy outcomes are not coverage for every identity; policy membership resolution is required.",
  "/coach/defender-coverage": "Subscription plan configuration is not proof that every resource has healthy protection.",
  "/azure/public-paas": "Stored network findings are evidence only; missing findings are not proof that public access is disabled.",
  "/presentations/vpw-update-compliance": "TVM security updates do not measure Intune update-ring compliance. The update-ring feed remains required (#83).",
  "/presentations/vpw-azure-updates": "Azure resource inventory does not contain patch assessment results. Azure Update Manager feed remains required (#84).",
  "/saw/device-onboarding": "Intune managed devices are not proof of Defender onboarding or sensor coverage.",
  "/saw/device-patch-state": "Installed software versions alone do not establish patch compliance.",
  "/presentations/vpw-patch-notes": "No persisted patch-note feed exists. Collect vendor notes, publication date, retrieval date and CVE/KB mapping before showing a live patch-note dashboard."
};
function make(page) {
  const tables = tablesOf(page);
  const uid = uidOf(page.route);
  return {
    route: page.route, uid, title: titleOf(page.route.split("/").pop()),
    desc: `Read-only ${page.section} evidence for ${page.route}.`,
    note: "Evidence implementation, not verified Razor KPI parity. Based on the cached assessment; source repository access was blocked.",
    implementation: tables.length ? "evidence-only" : "blocked-no-feed", sources: tables,
    vars: vars(require("../lib.cjs")),
    panels: L => [
      L.text("Implementation and data limits", [
        "**Evidence-only view:** row totals and details use identical SQL filters. Application-specific KPIs, thresholds and UX still need source/live parity verification.",
        LIMITATIONS[page.route] || "",
        page.interactive ? `**Interactive portion:** ${page.interactive}. Keep writes, approval and deck generation in the application/API; never write to the Grafana snapshot.` : "",
        page["empty tables"] ? `**Not collected in the assessed snapshot:** ${page["empty tables"]}. Empty does not mean no risk.` : "",
        `[Open application page](http://localhost:5000${page.route})`
      ].filter(Boolean).join("\n\n"), { h: 5 }),
      ...require("./_analysis.js").domainPanels(L, tables),
      ...tables.flatMap(t => tablePanels(L, t, uid))
    ]
  };
}
module.exports = { catalog, schema, make, vars, tablePanels, source, safeCols, timestamp, uidOf, titleOf, tablesOf, LIMITATIONS };
