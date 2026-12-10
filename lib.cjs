// Panel/dashboard helpers for Spyglass Coach Grafana specs. See specs/README.md for the authoring contract.
const DS = { type: "frser-sqlite-datasource", uid: "spyglass-sqlite" };
const C = {
  cyan: "#00B3E2", blue: "#1F60C4", navy: "#3274D9", purple: "#8F3BB8", green: "#3D8B40", red: "#C4162A",
  orange: "#E0752D", amber: "#F2CC0C", grey: "#6E7079", teal: "#12A5A5", pink: "#D6336C"
};
const SEV = { Critical: "#8B0000", High: "#C4162A", Medium: "#E0752D", Low: "#F2CC0C", Informational: "#6E7079", None: "#6E7079" };

// SQL conventions: use ${client:sqlstring} for the selected client; time series need a unix-seconds `time` column.
const q = (sql, format = "table") => ({ refId: "A", datasource: DS, queryText: sql, rawQueryText: sql, queryType: format, timeColumns: ["time"] });

const base = (type, title, sql, o = {}) => {
  const p = {
    type, title, description: o.desc || "", datasource: DS, targets: sql ? [q(sql, o.format || "table")] : [],
    _w: o.w || 6, _h: o.h || 4, fieldConfig: { defaults: { ...(o.defaults || {}) }, overrides: o.overrides || [] },
    transformations: o.transformations || []
  };
  // Drill-down: o.drill = url (or [{title,url}]) -> click-through on every value; also shown as a panel header link.
  if (o.drill) {
    const links = (Array.isArray(o.drill) ? o.drill : [{ title: o.drillTitle || "Show the items behind this", url: o.drill }]);
    p.fieldConfig.defaults.links = links.map((l) => ({ title: l.title, url: l.url, targetBlank: false }));
    p.links = links.map((l) => ({ title: l.title, url: l.url.replace(/\$\{__(value|data|field|series)[^}]*\}/g, ""), targetBlank: false }));
  }
  if (o.links) p.links = [...(p.links || []), ...o.links];
  return p;
};

/** URL of another Spyglass dashboard keeping client + time range. extra: {var: value} -> &var-<var>=<value> (values may use ${__value.raw}). */
const dash = (uid, extra = {}) => `/d/${uid}?var-client=\${client:percentencode}&\${__url_time_range}` +
  (Object.hasOwn(extra, "machinegroup") ? "" : "&var-machinegroup=${machinegroup:percentencode}") +
  Object.entries(extra).map(([k, v]) => `&var-${k}=${v}`).join("");
/** Drill-down variable for detail dashboards: free-text filter, default All (empty or 'All' means no filter). */
const drillVar = (name, label, def = "All") => ({ name, label, type: "textbox", query: def, current: { text: def, value: def }, hide: 0 });

const thresholds = (steps) => ({ mode: "absolute", steps: steps.map(([v, c]) => ({ value: v, color: c })) });

/** Single KPI. o.color fixed colour, or o.steps [[null,'green'],[80,'red']] for thresholds. */
function stat(title, sql, o = {}) {
  const p = base("stat", title, sql, { w: 4, h: 4, ...o });
  p.options = { reduceOptions: { calcs: ["lastNotNull"], fields: o.fields || "", values: false }, colorMode: o.colorMode || "background",
    graphMode: "none", textMode: o.textMode || "auto", justifyMode: "center", orientation: "auto", wideLayout: true, showPercentChange: false,
    text: o.valueSize ? { valueSize: o.valueSize } : {} };
  Object.assign(p.fieldConfig.defaults, { unit: o.unit || "none", decimals: o.decimals ?? (o.unit === "percent" ? 1 : 0),
    color: o.steps ? { mode: "thresholds" } : { mode: "fixed", fixedColor: o.color || C.cyan },
    thresholds: thresholds(o.steps || [[null, o.color || C.cyan]]), noValue: o.noValue || "0" });
  if (o.max !== undefined) p.fieldConfig.defaults.max = o.max;
  return p;
}

function gauge(title, sql, o = {}) {
  const p = base("gauge", title, sql, { w: 4, h: 5, ...o });
  p.options = { reduceOptions: { calcs: ["lastNotNull"], fields: "", values: false }, showThresholdMarkers: true, showThresholdLabels: false };
  Object.assign(p.fieldConfig.defaults, { unit: o.unit || "percent", min: o.min ?? 0, max: o.max ?? 100, decimals: o.decimals ?? 1,
    color: { mode: "thresholds" }, thresholds: thresholds(o.steps || [[null, C.red], [40, C.orange], [70, C.green]]), noValue: "No data" });
  return p;
}

/** Table. o.cols: { ColumnName: { width, unit, color: {value: colour}, colorBg: steps, link: url, gauge: [min,max] , wrap } } */
function table(title, sql, o = {}) {
  const p = base("table", title, sql, { w: 24, h: 10, ...o });
  p.options = { showHeader: true, cellHeight: o.cellHeight || "sm", footer: { show: false, reducer: ["sum"], fields: "" },
    ...(o.sortBy ? { sortBy: [{ displayName: o.sortBy[0], desc: o.sortBy[1] !== false }] } : {}) };
  Object.assign(p.fieldConfig.defaults, { custom: { align: "auto", filterable: o.filterable !== false, cellOptions: { type: "auto", wrapText: !!o.wrap } },
    noValue: o.noValue || "No rows for this client" });
  // defaults.noValue is the empty-table message; without this override Grafana also prints it in every null/blank cell.
  p.fieldConfig.overrides.push({ matcher: { id: "byRegexp", options: ".*" }, properties: [{ id: "noValue", value: "—" }] });
  for (const [name, c] of Object.entries(o.cols || {})) {
    const props = [];
    if (c.width) props.push({ id: "custom.width", value: c.width });
    if (c.unit) props.push({ id: "unit", value: c.unit });
    if (c.decimals !== undefined) props.push({ id: "decimals", value: c.decimals });
    if (c.color) props.push({ id: "custom.cellOptions", value: { type: "color-text" } }, { id: "mappings", value: valueColors(c.color) });
    if (c.badge) props.push({ id: "custom.cellOptions", value: { type: "color-background", mode: "basic" } }, { id: "mappings", value: valueColors(c.badge) });
    if (c.steps) props.push({ id: "custom.cellOptions", value: { type: c.bg ? "color-background" : "color-text", ...(c.bg ? { mode: "basic" } : {}) } },
      { id: "color", value: { mode: "thresholds" } }, { id: "thresholds", value: thresholds(c.steps) });
    if (c.gauge) props.push({ id: "custom.cellOptions", value: { type: "gauge", mode: "basic", valueDisplayMode: "text" } },
      { id: "min", value: c.gauge[0] }, { id: "max", value: c.gauge[1] }, { id: "color", value: { mode: "thresholds" } },
      { id: "thresholds", value: thresholds(c.gaugeSteps || [[null, C.red], [40, C.orange], [70, C.green]]) });
    if (c.link) props.push({ id: "links", value: [{ title: c.linkTitle || "Open", url: c.link, targetBlank: !!c.blank }] });
    if (c.hidden) props.push({ id: "custom.hidden", value: true });
    if (c.wrap) props.push({ id: "custom.cellOptions", value: { type: "auto", wrapText: true } });
    if (c.name) props.push({ id: "displayName", value: c.name });
    p.fieldConfig.overrides.push({ matcher: { id: "byName", options: name }, properties: props });
  }
  return p;
}
const valueColors = (map) => [{ type: "value", options: Object.fromEntries(Object.entries(map).map(([k, col], i) => [k, { color: col, index: i }])) }];

/** Bar chart: first column = category (string), remaining numeric columns = series. */
function bar(title, sql, o = {}) {
  const p = base("barchart", title, sql, { w: 12, h: 8, ...o });
  p.options = { orientation: o.horizontal ? "horizontal" : "vertical", stacking: o.stacked ? "normal" : "none", showValue: o.showValue || "auto",
    legend: { showLegend: o.legend !== false, displayMode: "list", placement: "bottom" }, tooltip: { mode: "multi", sort: "none" },
    xTickLabelRotation: o.rotate ?? (o.horizontal ? 0 : -30), xTickLabelMaxLength: o.labelMax || 28, barWidth: 0.8, groupWidth: 0.7, fullHighlight: false };
  Object.assign(p.fieldConfig.defaults, { unit: o.unit || "none", decimals: o.decimals ?? 0, custom: { fillOpacity: 85, lineWidth: 0, gradientMode: "none" },
    color: o.colorBy ? { mode: "thresholds" } : { mode: o.color ? "fixed" : "palette-classic", fixedColor: o.color },
    noValue: "No data for this client" });
  if (o.steps) p.fieldConfig.defaults.thresholds = thresholds(o.steps);
  if (o.colors) p.fieldConfig.overrides.push(...seriesColors(o.colors));
  return p;
}
const seriesColors = (map) => Object.entries(map).map(([n, col]) => ({ matcher: { id: "byName", options: n }, properties: [{ id: "color", value: { mode: "fixed", fixedColor: col } }] }));

/** Pie/donut: first column = label, second = value (one row per slice). */
function pie(title, sql, o = {}) {
  const p = base("piechart", title, sql, { w: 6, h: 8, ...o });
  p.options = { pieType: o.pie ? "pie" : "donut", displayLabels: ["value"], reduceOptions: { calcs: ["lastNotNull"], fields: "", values: true },
    legend: { showLegend: true, displayMode: o.legendTable ? "table" : "list", placement: o.legendPlacement || "right", values: o.legendTable ? ["value", "percent"] : [] },
    tooltip: { mode: "single" } };
  Object.assign(p.fieldConfig.defaults, { unit: o.unit || "none", color: { mode: "palette-classic" }, noValue: "No data for this client" });
  if (o.colors) p.fieldConfig.overrides.push(...o.colors && Object.entries(o.colors).map(([n, col]) => ({ matcher: { id: "byName", options: n }, properties: [{ id: "color", value: { mode: "fixed", fixedColor: col } }] })));
  // Rows -> one field per slice so overrides by name work.
  p.transformations.push({ id: "rowsToFields", options: {} });
  return p;
}

/** Time series: SQL must return `time` (unix seconds) plus numeric columns, or long format time/metric/value with o.long. */
function ts(title, sql, o = {}) {
  const p = base("timeseries", title, sql, { w: 12, h: 8, format: "time series", ...o });
  p.options = { legend: { showLegend: true, displayMode: "list", placement: "bottom" }, tooltip: { mode: "multi", sort: "none" } };
  Object.assign(p.fieldConfig.defaults, { unit: o.unit || "none", decimals: o.decimals, min: o.min, max: o.max,
    custom: { drawStyle: o.bars ? "bars" : "line", lineWidth: 2, fillOpacity: o.fill ?? 12, showPoints: "auto", pointSize: 5, spanNulls: true, gradientMode: "opacity",
      stacking: { mode: o.stacked ? "normal" : "none", group: "A" } },
    color: { mode: o.color ? "fixed" : "palette-classic", fixedColor: o.color }, noValue: "No history for this client" });
  if (o.colors) p.fieldConfig.overrides.push(...seriesColors(o.colors));
  if (o.long) p.transformations.push({ id: "prepareTimeSeries", options: { format: "multi" } });
  return p;
}

function bargauge(title, sql, o = {}) {
  const p = base("bargauge", title, sql, { w: 8, h: 8, ...o });
  p.options = { orientation: "horizontal", displayMode: o.mode || "gradient", valueMode: "color", namePlacement: "left", showUnfilled: true, sizing: "auto",
    minVizHeight: 16, maxVizHeight: 28, reduceOptions: { calcs: ["lastNotNull"], fields: "", values: true } };
  Object.assign(p.fieldConfig.defaults, { unit: o.unit || "none", min: o.min ?? 0, max: o.max, decimals: o.decimals ?? 0,
    color: { mode: o.steps ? "thresholds" : "fixed", fixedColor: o.color || C.cyan }, thresholds: thresholds(o.steps || [[null, o.color || C.cyan]]), noValue: "No data for this client" });
  return p;
}

function text(title, markdown, o = {}) {
  return { type: "text", title, description: o.desc || "", _w: o.w || 24, _h: o.h || 3, options: { mode: "markdown", content: markdown }, targets: [] };
}
const row = (title) => ({ type: "row", title, collapsed: false, _row: true, panels: [] });

module.exports = { DS, C, SEV, q, stat, gauge, table, bar, pie, ts, bargauge, text, row, thresholds, valueColors, dash, drillVar };
