// Shared SQL fragments for the tactical-B specs (not a spec: build.cjs only loads specs/tactical/*.cjs).
const { COUNTRIES, US_STATES } = require("./geo-data.cjs");

const CL = "ClientName = ${client:sqlstring}";
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const enc = encodeURIComponent;

// SmtpActivity.razor / ServiceAccounts.razor _serviceTokens (matched against the lower-cased local part, ordinal contains).
const SERVICE_TOKENS = ["svc", "service", "srv", "sa-", "sa_", "-sa", "_sa", "sql", "backup", "bkup", "scan", "sync",
  "monitor", "task", "daemon", "automation", "noreply", "no-reply", "donotreply", "app-", "api-",
  "integration", "system", "robot", "bot-", "batch", "scheduler", "mailer", "smtp", "ftp", "iis",
  "adfs", "healthmailbox", "veeam", "vmware", "azuread", "okta", "jenkins", "gitlab", "ansible"];
const localPart = (col) => `lower(CASE WHEN instr(${col}, '@') > 0 THEN substr(${col}, 1, instr(${col}, '@') - 1) ELSE ${col} END)`;
const anyToken = (expr, tokens) => "(" + tokens.map((t) => `instr(${expr}, ${lit(t)}) > 0`).join(" OR ") + ")";
const isServiceName = (col) => `(COALESCE(trim(${col}), '') <> '' AND ${anyToken(localPart(col), SERVICE_TOKENS)})`;

// Domain of a UPN, '(unknown)' when it has no '@'.
const upnDomain = (col) => `CASE WHEN instr(${col}, '@') > 0 THEN substr(${col}, instr(${col}, '@') + 1) ELSE '(unknown)' END`;

// Legacy auth: anything outside the modern client-app set (LegacyAuthSignIns.razor / AuthWeaknesses.razor).
const IS_LEGACY = "lower(ClientAppUsed) NOT IN ('browser', 'mobile apps and desktop clients')";
const IS_FAILED = "COALESCE(StatusErrorCode, 0) <> 0";
const IS_RISKY = "lower(RiskLevel) IN ('high', 'medium')";
const IS_CA_BLOCKED = "lower(ConditionalAccessStatus) = 'failure'";
const inRange = (col) => `CAST(strftime('%s', ${col}) AS INTEGER) BETWEEN \${__from:date:seconds} AND \${__to:date:seconds}`;
const SIGNINS = `SignInLogs WHERE ${CL} AND ${inRange("CreatedDateTime")}`;

const geoCte = () => "geo(Code, Country, Lat, Lon) AS (VALUES " +
  COUNTRIES.map(([c, n, la, lo]) => `(${lit(c)}, ${lit(n)}, ${la}, ${lo})`).join(", ") + ")";
const stateCte = () => "st(Name, Abbr) AS (VALUES " + US_STATES.map(([a, n]) => `(${lit(n)}, ${lit(a)})`).join(", ") + ")";

const dt = (col, n = 16) => `substr(replace(${col}, 'T', ' '), 1, ${n})`;
// Days since an ISO timestamp (handles offsets).
const daysAgo = (col) => `(julianday('now') - julianday(${col}))`;

module.exports = (L) => ({
  CL, lit, enc, SERVICE_TOKENS, isServiceName, upnDomain, localPart, daysAgo,
  IS_LEGACY, IS_FAILED, IS_RISKY, IS_CA_BLOCKED, inRange, SIGNINS, geoCte, stateCte, dt,
  // Row link to the canonical user detail dashboard (sg-tactical-user).
  userLink: (field) => ({ link: L.dash("sg-tactical-user", { upn: field ? `\${__data.fields["${field}"]:percentencode}` : "${__value.raw:percentencode}" }),
    linkTitle: "Open user detail (sign-ins, MFA, roles, licences, audits)" }),
  // Link to a dashboard with literal (URL-encoded) or ${...} variable values.
  go: (uid, vars = {}) => L.dash(uid, Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, String(v).startsWith("${") ? v : enc(v)])))
});
