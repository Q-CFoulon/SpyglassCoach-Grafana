// Shared helpers for the CISO Reports specs. Not a spec (.js, so build.cjs skips it).
const CL = "${client:sqlstring}";
const { group } = require("../../scope.js");
// App active-device rule (ActiveDeviceQuery.GetIds) + org scoping used by every TVM report page.
const ACTIVE_IDS = `(SELECT MachineId FROM ActiveMachines WHERE ClientName = ${CL})`;
const TVM = `TvmExports WHERE ClientName = ${CL} AND ${group()} AND DeviceId IN ${ACTIVE_IDS}`;
const EXPLOITABLE = `ExploitabilityLevel IN ('ExploitIsPublic','ExploitIsVerified','ExploitIsInKit')`;
// InsightBanner levels.
const LEVEL = { Critical: "#C4162A", Warning: "#E0752D", Info: "#1F60C4", Good: "#3D8B40" };
const APP = "http://localhost:5000";

/** InsightBanner equivalent: SQL returns one row (Level, Headline, Summary). */
function insight(L, sql, o = {}) {
  return L.table(o.title || "Insight", sql, { w: o.w || 20, h: o.h || 4, filterable: false, cellHeight: "md", noValue: o.noValue || "Awaiting data",
    cols: { Level: { width: 100, badge: LEVEL }, Headline: { width: 280 }, Summary: { wrap: true } } });
}

/** "Last synced" header caption as a KPI (sql returns ISO text column `v`). */
function lastSynced(L, table, where = `ClientName = ${CL}`, o = {}) {
  return L.stat("Last synced", `SELECT CAST(strftime('%s', MAX(SyncedAt)) AS INTEGER) * 1000 AS value FROM ${table} WHERE ${where}`,
    { w: o.w || 4, h: o.h || 4, unit: "dateTimeFromNow", color: "#6E7079", colorMode: "value", noValue: "—", valueSize: 20 });
}

/** Ordered severity CASE for ORDER BY. */
const sevRank = (col) => `CASE ${col} WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 WHEN 'Low' THEN 3 WHEN 'Informational' THEN 4 ELSE 5 END`;

/** Add regex value mappings (colour only) to a table column, e.g. to colour matrix cells by a suffix. */
function regexColors(panel, columns, patterns, bg = true) {
  const mappings = Object.entries(patterns).map(([pattern, color], i) => ({ type: "regex", options: { pattern, result: { color, index: i } } }));
  for (const c of columns) panel.fieldConfig.overrides.push({ matcher: { id: "byName", options: c }, properties: [
    { id: "custom.cellOptions", value: bg ? { type: "color-background", mode: "basic" } : { type: "color-text" } }, { id: "mappings", value: mappings }] });
  return panel;
}

module.exports = { CL, ACTIVE_IDS, TVM, EXPLOITABLE, LEVEL, APP, insight, lastSynced, sevRank, regexColors };
