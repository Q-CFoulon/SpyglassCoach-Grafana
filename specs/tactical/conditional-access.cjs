// Mirrors /tactical/conditional-access (Tactical/ConditionalAccess.razor): Conditional Access policies with enabled / report-only / disabled
// counts and the policy grid (users, apps, platforms, grant controls, Microsoft-managed vs custom, modified).
// Coach additions: readable summaries of the Graph JSON conditions, baseline coverage checks, report-only policies to enforce,
// recently modified policies, and drill-down by state / policy.
const UID = "sg-tactical-conditional-access";
const CL = `\${client:sqlstring}`;
const STATE = `CASE State WHEN 'enabled' THEN 'Enabled' WHEN 'enabledForReportingButNotEnforced' THEN 'Report-only' WHEN 'disabled' THEN 'Disabled' ELSE COALESCE(State, 'Unknown') END`;
const MANAGED = `CASE WHEN TemplateId IS NOT NULL AND TemplateId <> '' THEN 'Microsoft-managed' ELSE 'Custom' END`;
const SEL = `(\${state:sqlstring} = 'All' OR ${STATE} = \${state:sqlstring})
  AND (\${managed:sqlstring} = 'All' OR ${MANAGED} = \${managed:sqlstring})
  AND (\${policy:sqlstring} = 'All' OR DisplayName = \${policy:sqlstring})`;
const P = `FROM ConditionalAccessPolicies WHERE ClientName = ${CL} AND ${SEL}`;
const ALL_P = `FROM ConditionalAccessPolicies WHERE ClientName = ${CL}`;
const list = (json, path) => `COALESCE(NULLIF(replace(replace(replace(json_extract(${json}, '${path}'), '[', ''), ']', ''), '"', ''), ''), '')`;
const len = (json, path) => `COALESCE(json_array_length(json_extract(${json}, '${path}')), 0)`;
const has = (json, path, v) => `instr(COALESCE(json_extract(${json}, '${path}'), ''), '"${v}"') > 0`;
const USERS = `CASE WHEN ${has("ConditionUsers", "$.includeUsers", "All")} THEN 'All users'
  WHEN ${has("ConditionUsers", "$.includeUsers", "GuestsOrExternalUsers")} OR json_extract(ConditionUsers, '$.includeGuestsOrExternalUsers') IS NOT NULL THEN 'Guests / external'
  ELSE trim((CASE WHEN ${len("ConditionUsers", "$.includeUsers")} > 0 THEN ${len("ConditionUsers", "$.includeUsers")} || ' user(s) ' ELSE '' END) ||
    (CASE WHEN ${len("ConditionUsers", "$.includeGroups")} > 0 THEN ${len("ConditionUsers", "$.includeGroups")} || ' group(s) ' ELSE '' END) ||
    (CASE WHEN ${len("ConditionUsers", "$.includeRoles")} > 0 THEN ${len("ConditionUsers", "$.includeRoles")} || ' role(s)' ELSE '' END)) END`;
const EXCL = `(${len("ConditionUsers", "$.excludeUsers")} + ${len("ConditionUsers", "$.excludeGroups")} + ${len("ConditionUsers", "$.excludeRoles")})`;
const APPS = `CASE WHEN ${has("ConditionApplications", "$.includeApplications", "All")} THEN 'All apps'
  WHEN ${has("ConditionApplications", "$.includeApplications", "Office365")} THEN 'Office 365'
  WHEN ${len("ConditionApplications", "$.includeUserActions")} > 0 THEN ${list("ConditionApplications", "$.includeUserActions")}
  ELSE ${len("ConditionApplications", "$.includeApplications")} || ' app(s)' END`;
const GRANT = `COALESCE(NULLIF(trim(${list("GrantControls", "$.builtInControls")} || COALESCE(' · ' || json_extract(GrantControls, '$.authenticationStrength.displayName'), ''), ' ·'), ''), '(session controls only)')`;
const COND = `trim(
  CASE WHEN ${len("ConditionPlatforms", "$.includePlatforms")} > 0 THEN 'Platforms: ' || ${list("ConditionPlatforms", "$.includePlatforms")} || '  ' ELSE '' END ||
  CASE WHEN ${len("ConditionLocations", "$.includeLocations")} > 0 THEN 'Locations: ' || ${list("ConditionLocations", "$.includeLocations")} ||
    CASE WHEN ${len("ConditionLocations", "$.excludeLocations")} > 0 THEN ' (−' || ${len("ConditionLocations", "$.excludeLocations")} || ')' ELSE '' END || '  ' ELSE '' END ||
  CASE WHEN ${len("ConditionRiskLevels", "$.userRiskLevels")} > 0 THEN 'User risk: ' || ${list("ConditionRiskLevels", "$.userRiskLevels")} || '  ' ELSE '' END ||
  CASE WHEN ${len("ConditionRiskLevels", "$.signInRiskLevels")} > 0 THEN 'Sign-in risk: ' || ${list("ConditionRiskLevels", "$.signInRiskLevels")} ELSE '' END)`;
const MFA = `(${has("GrantControls", "$.builtInControls", "mfa")} OR json_extract(GrantControls, '$.authenticationStrength.displayName') IS NOT NULL)`;
const pick = (name, label, values) => ({ name, label, type: "custom", query: values.join(","),
  options: values.map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: values[0], value: values[0] }, hide: 0 });
const box = (name, label) => ({ name, label, type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 });

// Baseline checks, evaluated over all policies of the client (ignores the filters on purpose).
const CHECKS = [
  ["MFA for all users", `${has("ConditionUsers", "$.includeUsers", "All")} AND ${has("ConditionApplications", "$.includeApplications", "All")} AND ${MFA}
    AND ${len("ConditionRiskLevels", "$.userRiskLevels")} + ${len("ConditionRiskLevels", "$.signInRiskLevels")} + ${len("ConditionPlatforms", "$.includePlatforms")} = 0`],
  ["MFA for admin roles", `${len("ConditionUsers", "$.includeRoles")} > 0 AND ${MFA}`],
  ["Block or remediate high user risk", `${has("ConditionRiskLevels", "$.userRiskLevels", "high")}`],
  ["Block or remediate risky sign-ins", `${len("ConditionRiskLevels", "$.signInRiskLevels")} > 0`],
  ["Require compliant / hybrid-joined device", `(${has("GrantControls", "$.builtInControls", "compliantDevice")} OR ${has("GrantControls", "$.builtInControls", "domainJoinedDevice")})`],
  ["Require app protection on mobile", `(${has("GrantControls", "$.builtInControls", "compliantApplication")} OR ${has("GrantControls", "$.builtInControls", "approvedApplication")})`],
  ["Location-based block", `${len("ConditionLocations", "$.includeLocations")} > 0 AND ${has("GrantControls", "$.builtInControls", "block")}`],
  ["MFA or block for guests", `(${has("ConditionUsers", "$.includeUsers", "GuestsOrExternalUsers")} OR json_extract(ConditionUsers, '$.includeGuestsOrExternalUsers') IS NOT NULL) AND (${MFA} OR ${has("GrantControls", "$.builtInControls", "block")})`]
];
const BASELINE = CHECKS.map(([name, cond], i) => `SELECT ${i} AS o, '${name}' AS "Control",
    SUM(State = 'enabled' AND ${cond}) AS "Enforced", SUM(State = 'enabledForReportingButNotEnforced' AND ${cond}) AS "Report-only",
    COALESCE((SELECT DisplayName ${ALL_P} AND ${cond} ORDER BY State = 'enabled' DESC LIMIT 1), '') AS "Example policy"
  ${ALL_P}`).join("\nUNION ALL\n");

module.exports = {
  route: "/tactical/conditional-access",
  uid: UID,
  title: "Conditional Access Policies",
  desc: "Entra ID Conditional Access: policy states, who and what each policy covers, baseline coverage gaps and report-only policies still to enforce.",
  note: "Filters (State, Managed by, Policy) narrow every panel except Baseline coverage, which always checks all policies. Click a KPI, slice or policy to drill in.",
  vars: [pick("state", "State", ["All", "Enabled", "Report-only", "Disabled"]), pick("managed", "Managed by", ["All", "Custom", "Microsoft-managed"]), box("policy", "Policy")],
  panels: (L) => {
    const { C, dash } = L;
    const self = (extra) => dash(UID, { state: "${state}", managed: "${managed}", policy: "${policy}", ...extra });
    const stateColors = { Enabled: C.green, "Report-only": C.orange, Disabled: C.red };
    return [
      L.row("Key metrics"),
      L.stat("Total Policies", `SELECT COUNT(*) AS value ${P}`, { w: 4, color: C.blue, drill: self({ state: "All", policy: "All" }), drillTitle: "Show all policies" }),
      L.stat("Enabled", `SELECT COUNT(*) AS value ${P} AND State = 'enabled'`, { w: 4, color: C.green, drill: self({ state: "Enabled" }), drillTitle: "Show enforced policies" }),
      L.stat("Report-only", `SELECT COUNT(*) AS value ${P} AND State = 'enabledForReportingButNotEnforced'`,
        { w: 4, steps: [[null, C.green], [1, C.orange]], drill: self({ state: "Report-only" }), drillTitle: "Show report-only policies (not enforced)",
          desc: "Policies that only log what they would do. Review the sign-in impact and switch them on, or delete them." }),
      L.stat("Disabled", `SELECT COUNT(*) AS value ${P} AND State = 'disabled'`, { w: 4, steps: [[null, C.green], [1, C.red]], drill: self({ state: "Disabled" }), drillTitle: "Show disabled policies" }),
      L.stat("Baseline gaps", `SELECT COUNT(*) AS value FROM (${BASELINE}) b WHERE "Enforced" = 0`,
        { w: 4, steps: [[null, C.green], [1, C.orange], [3, C.red]], drill: self({ state: "All", policy: "All" }), drillTitle: "See the baseline coverage table",
          desc: `Number of the ${CHECKS.length} baseline protections with no enabled policy (see Baseline coverage).` }),
      L.stat("Modified (30 days)", `SELECT COUNT(*) AS value ${P} AND julianday(substr(ModifiedDateTime, 1, 10)) >= julianday('now', '-30 days')`,
        { w: 4, color: C.purple, drill: self({}), drillTitle: "See the recently modified list",
          desc: "Policies created or changed in the last 30 days (from ModifiedDateTime / CreatedDateTime)." }),
      L.row("Coverage"),
      L.pie("Policies by State", `SELECT ${STATE} AS "State", COUNT(*) AS "Policies" ${P} GROUP BY 1 ORDER BY 2 DESC`,
        { w: 6, h: 11, colors: stateColors, drill: [{ title: "Filter to this state", url: self({ state: "${__field.displayName:percentencode}" }) }] }),
      L.table("Baseline coverage", `SELECT "Control", "Enforced", "Report-only",
          CASE WHEN "Enforced" > 0 THEN 'Covered' WHEN "Report-only" > 0 THEN 'Report-only' ELSE 'Missing' END AS "Status", "Example policy"
        FROM (${BASELINE}) b ORDER BY o`,
        { w: 18, h: 11, filterable: false,
          desc: "Checks common Microsoft/CIS Conditional Access baselines against the policy definitions. 'Report-only' means a matching policy exists but is not enforced.",
          cols: { Control: { width: 300 }, Status: { width: 120, badge: { Covered: C.green, "Report-only": C.orange, Missing: C.red } },
            "Example policy": { link: self({ state: "All", policy: "${__value.raw:percentencode}" }), linkTitle: "Open this policy" } } }),
      L.row("Remediate"),
      L.table("Report-only and disabled policies to review", `SELECT DisplayName AS "Policy", ${STATE} AS "State", ${USERS} AS "Users", ${APPS} AS "Apps", ${GRANT} AS "Grant",
          substr(COALESCE(ModifiedDateTime, CreatedDateTime), 1, 10) AS "Last change",
          CAST(julianday('now') - julianday(substr(COALESCE(ModifiedDateTime, CreatedDateTime), 1, 10)) AS INTEGER) AS "Days unchanged"
        ${P} AND State <> 'enabled' ORDER BY State = 'disabled', "Days unchanged" DESC`,
        { w: 24, h: 9, noValue: "Every policy is enforced.",
          desc: "Report-only policies left for a long time usually mean a control that was planned but never switched on.",
          cols: { Policy: { width: 340, link: self({ state: "All", policy: "${__value.raw:percentencode}" }), linkTitle: "Open this policy" },
            State: { width: 110, badge: stateColors }, "Days unchanged": { steps: [[null, "text"], [30, C.orange], [90, C.red]] } } }),
      L.row("What changed"),
      L.table("Created or modified in the last 30 days", `SELECT substr(COALESCE(ModifiedDateTime, CreatedDateTime), 1, 10) AS "Changed",
          CASE WHEN ModifiedDateTime IS NULL OR substr(ModifiedDateTime, 1, 16) = substr(CreatedDateTime, 1, 16) THEN 'Created' ELSE 'Modified' END AS "Change",
          DisplayName AS "Policy", ${STATE} AS "State", ${GRANT} AS "Grant"
        ${P} AND julianday(substr(COALESCE(ModifiedDateTime, CreatedDateTime), 1, 10)) >= julianday('now', '-30 days') ORDER BY 1 DESC`,
        { w: 24, h: 7, noValue: "No policy was created or modified in the last 30 days.",
          desc: "Graph only keeps the last modification time; use the Entra audit log (Directory Audits, category 'Policy') for the before/after detail.",
          cols: { Policy: { width: 340, link: self({ state: "All", policy: "${__value.raw:percentencode}" }) }, State: { width: 110, badge: stateColors } } }),
      L.row("Policies"),
      L.table("Policy details", `SELECT DisplayName AS "Policy", ${STATE} AS "State", ${USERS} AS "Users", ${EXCL} AS "Exclusions", ${APPS} AS "Apps",
          COALESCE(NULLIF(${COND}, ''), '—') AS "Conditions", ${GRANT} AS "Grant", COALESCE('Sign-in every ' || json_extract(SessionControls, '$.signInFrequency.value') || ' ' || json_extract(SessionControls, '$.signInFrequency.type'), '') AS "Session",
          ${MANAGED} AS "Managed By", substr(ModifiedDateTime, 1, 10) AS "Modified"
        ${P} ORDER BY DisplayName`,
        { w: 24, h: 14, noValue: "No Conditional Access policies for this client. Run a Full Sync from Settings.",
          cols: { Policy: { width: 320, link: self({ policy: "${__value.raw:percentencode}" }), linkTitle: "Filter to this policy" },
            State: { width: 110, badge: stateColors }, Exclusions: { width: 95, steps: [[null, "text"], [5, C.orange]] }, Conditions: { width: 260 },
            "Managed By": { width: 150, badge: { "Microsoft-managed": C.blue } } } })
    ];
  }
};
