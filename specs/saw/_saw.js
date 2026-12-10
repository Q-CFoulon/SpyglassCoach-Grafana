// Shared helpers for the SAW + Presentations specs (not a spec: build.cjs only loads *.cjs).
const L = require("../../lib.cjs");
const { C } = L;

/** Custom dropdown variable. pairs = [[label, value], ...]; the first pair is the default. */
const pick = (name, label, pairs) => ({
  name, label, type: "custom", hide: 0, multi: false, includeAll: false,
  query: pairs.map(([t, v]) => `${t} : ${v}`).join(","),
  options: pairs.map(([t, v], i) => ({ text: t, value: v, selected: i === 0 })),
  current: { text: pairs[0][0], value: pairs[0][1] }
});

/** App colour rules. */
const HYGIENE = [[null, C.red], [50, C.amber], [80, C.green]];          // HygieneColor / ScoreHex: >=80 good, >=50 medium, else critical
const ZERO_GOOD = (bad = C.red) => [[null, C.green], [1, bad]];           // 0 is green, anything else is bad
const MATURITY = [[null, C.red], [2, C.amber], [3, C.teal], [4, C.green]]; // VRM ScoreColor (1-5)

/** Canonical detail dashboards (README drill-down table). */
const user = (v = "${__value.raw}") => L.dash("sg-tactical-user", { upn: v });
const device = (v = "${__value.raw}") => L.dash("sg-vuln-device", { device: v });
const cve = (v = "${__value.raw}") => L.dash("sg-vuln-cve-explorer", { cve: v });
const cves = (extra = {}) => L.dash("sg-vuln-cve-explorer", { cve: "All", ...extra });

/** "Last synced" text KPI (SQL returns one text column). */
const lastSynced = (sql, o = {}) => L.stat("Last synced", sql, { w: 4, h: 4, fields: "/.*/", textMode: "value", color: C.grey, noValue: "—", valueSize: 20, ...o });

module.exports = { pick, HYGIENE, ZERO_GOOD, MATURITY, user, device, cve, cves, lastSynced };
