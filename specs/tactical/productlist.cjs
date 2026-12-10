// Mirrors /tactical/productlist (Tactical/ProductList.razor): M365 licence SKUs (ProductList), totals, top-10 utilisation, product grid.
const P = `ProductList WHERE ClientName = \${client:sqlstring}`;
const PCT = `CASE WHEN TotalLicenses > 0 THEN 100.0 * AssignedLicenses / TotalLicenses ELSE 0 END`;

module.exports = {
  route: "/tactical/productlist",
  uid: "sg-tactical-productlist",
  title: "Product List",
  desc: "Microsoft 365 licence products for the selected client: SKU count, total / assigned / available licences and utilisation (≥90% red, ≥70% amber).",
  note: "click a product to see who holds it (License Assignments, variable SKU)",
  vars: [{ name: "product", label: "Product search", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const self = X.go("sg-tactical-productlist", { product: "All" });
    const lic = (sku) => X.go("sg-tactical-licenses", { sku, path: "All" });
    const util = [[null, "#4CAF50"], [70, C.orange], [90, C.red]];
    return [
      L.row("Licences"),
      L.stat("License SKUs", `SELECT COUNT(*) AS value FROM ${P}`, { w: 6, color: C.blue, drill: self, noValue: "0" }),
      L.stat("Total Licenses", `SELECT SUM(TotalLicenses) AS value FROM ${P}`, { w: 6, color: C.cyan, drill: self }),
      L.stat("Assigned", `SELECT SUM(AssignedLicenses) AS value FROM ${P}`, { w: 6, color: C.green, drill: lic("All") ,
        desc: "Sum of assigned seats over all SKUs; click to list the individual licence assignments." }),
      L.stat("Available", `SELECT SUM(TotalLicenses) - SUM(AssignedLicenses) AS value FROM ${P}`, { w: 6, steps: [[null, C.red], [1, C.orange]], drill: self }),
      L.row("Utilisation"),
      L.bargauge("License Utilization (Top 10 by assigned)", `SELECT COALESCE(ProductTitle, SkuId) || ' (' || AssignedLicenses || '/' || TotalLicenses || ')' AS "Product", ${PCT} AS "Utilization"
        FROM ${P} ORDER BY AssignedLicenses DESC LIMIT 10`,
        { w: 24, h: 10, max: 100, unit: "percent", decimals: 0, steps: util, drill: self,
          desc: "Same top 10 as the app (ordered by assigned licences). Bar colour: ≥90% critical, ≥70% medium, else low." }),
      L.row("License products"),
      L.table("License Products (search: $product)", `SELECT COALESCE(ProductTitle, SkuId) AS "Product", TotalLicenses AS "Total", AssignedLicenses AS "Assigned",
          TotalLicenses - AssignedLicenses AS "Available", ROUND(${PCT}, 0) AS "Utilization", ExpiredLicenses AS "Expired", StatusMessage AS "Status", SkuId AS "SKU ID"
        FROM ${P} AND (\${product:sqlstring} = 'All' OR instr(lower(COALESCE(ProductTitle, '')), lower(\${product:sqlstring})) > 0 OR instr(lower(SkuId), lower(\${product:sqlstring})) > 0)
        ORDER BY AssignedLicenses DESC`,
        { w: 24, h: 14, noValue: "No product data yet — run a Full Sync from Settings to populate the Tactical dashboard.",
          cols: { Product: { width: 360, link: lic("${__data.fields[\"SKU ID\"]:percentencode}"), linkTitle: "Who holds this licence" },
            Utilization: { width: 160, unit: "percent", gauge: [0, 100], gaugeSteps: util }, Available: { steps: [[null, C.red], [1, C.grey]] },
            "SKU ID": { width: 300 } } })
    ];
  }
};
