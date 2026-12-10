const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const literal = value => "'" + String(value).replace(/'/g, "''") + "'";
function snapshotPath() {
  const files = fs.readdirSync(path.join(ROOT, "data")).filter(f => /^spyglass-\d{8}-\d{6}\.db$/.test(f)).sort();
  if (!files.length) throw new Error("No local snapshot exists.");
  return path.join(ROOT, "data", files.at(-1));
}
function render(sql, client, variables = {}, range = {}) {
  const to = range.to ?? Math.floor(Date.now() / 1000);
  const from = range.from ?? to - 180 * 86400;
  const values = { ...variables, client };
  const result = sql.replace(/\$\{([^}]+)\}|\$([A-Za-z_]\w*)/g, (macro, expression, bare) => {
    const key = expression || bare;
    if (key === "__from:date:seconds") return String(from);
    if (key === "__to:date:seconds") return String(to);
    const [name, format] = key.split(":");
    if (!Object.hasOwn(values, name)) throw new Error(`Unresolved query macro: ${macro}`);
    if (format === "sqlstring") return literal(values[name]);
    if (format) throw new Error(`Unsupported query macro format: ${macro}`);
    return String(values[name]).replace(/'/g, "''");
  });
  return result;
}
function defaults(dashboard) {
  return Object.fromEntries(dashboard.templating.list.filter(v => v.name !== "client").map(v => [
    v.name, v.current?.value ?? v.query ?? ""
  ]));
}
function panels(dashboard) {
  return dashboard.panels.flatMap(p => p.type === "row" ? [p, ...(p.panels || [])] : [p]);
}
module.exports = { ROOT, literal, snapshotPath, render, defaults, panels };
