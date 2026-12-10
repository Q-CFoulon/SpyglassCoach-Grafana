const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: node tools/export_settings.cjs <built-settings.json> <output.json>");
const dashboard = JSON.parse(fs.readFileSync(input, "utf8"));
assert.equal(dashboard.uid, "sg-settings");
dashboard.links = [];
dashboard.editable = false;
dashboard.templating.list = dashboard.templating.list.map(variable => {
  if (variable.name !== "machinegroup") return variable;
  return { name: "machinegroup", label: "Preserved device group (not applied)", type: "textbox", query: "All",
    current: { text: "All", value: "All" }, hide: 2 };
});
for (const panel of dashboard.panels) {
  if (panel.title === "Evidence provenance") panel.links = [];
  for (const link of [
    ...(panel.links || []), ...(panel.fieldConfig?.defaults?.links || []),
    ...(panel.fieldConfig?.overrides || []).flatMap(override => override.properties.filter(property => property.id === "links").flatMap(property => property.value))
  ]) assert.ok(link.url.startsWith("/d/sg-settings?"), `Undelivered dashboard dependency: ${link.url}`);
}
assert.ok(!JSON.stringify(dashboard).includes("TvmExports"));
assert.ok(!JSON.stringify(dashboard).includes("localhost:5000"));
fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
fs.writeFileSync(output, JSON.stringify(dashboard, null, 2) + "\n");
console.log(`Exported standalone Settings definition: ${path.resolve(output)}`);