// Mirrors /tactical/sign-in-geography (Tactical/SignInGeography.razor, SAW NR-3): sign-in volume and failure rate by location.
// Bubble map = Grafana geomap at the per-sign-in Graph coordinates (exact precision), country centroid when coordinates are missing.
const UID = "sg-tactical-sign-in-geography";

module.exports = {
  route: "/tactical/sign-in-geography",
  uid: UID,
  title: "Sign-In Geography",
  desc: "Geographic distribution of sign-in activity and failure hotspots: bubble size = sign-in volume, colour = failure rate (<5% green, 5–20% amber, >20% red). Non-US clusters and high-failure locations are the review targets.",
  note: "time picker = sign-in window (default 7 days); sign-ins without coordinates fall back to the country centroid (the app also tries a curated city/US-state table); click a country, bubble or hotspot for the raw sign-ins",
  time: { from: "now-7d", to: "now" },
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const S = X.SIGNINS;
    const logs = (vars) => X.go("sg-tactical-sign-in-logs", { outcome: "All", clientapp: "All", upn: "All", country: "All", ...vars });
    const failSteps = [[null, "#4caf50"], [5, "#ff9800"], [20, "#f44336"]];
    const HAS_XY = "Latitude IS NOT NULL AND Longitude IS NOT NULL AND (Latitude <> 0 OR Longitude <> 0)";
    // PreciseLabel(): "City, ST" for US states, else "City, Country", else city.
    // PreciseLabel(): "City, ST" for US states, else "City, Country", else city (joins instead of per-row lookups to stay fast).
    const PRECISE = `CASE WHEN COALESCE(trim(s.City), '') = '' THEN NULL WHEN sa.Abbr IS NOT NULL THEN trim(s.City) || ', ' || sa.Abbr
        WHEN g.Country IS NOT NULL THEN trim(s.City) || ', ' || g.Country ELSE trim(s.City) END`;
    const PLACES = `WITH ${X.geoCte()}, ${X.stateCte()},
      pts AS (SELECT CASE WHEN ${HAS_XY} THEN COALESCE(${PRECISE}, printf('%.2f, %.2f', Latitude, Longitude)) ELSE g.Country END AS Label,
                CASE WHEN ${HAS_XY} THEN Latitude ELSE g.Lat END AS Lat, CASE WHEN ${HAS_XY} THEN Longitude ELSE g.Lon END AS Lon,
                CASE WHEN ${HAS_XY} THEN 'exact' ELSE 'country' END AS Precision, COALESCE(s.CountryOrRegion, '') AS Code,
                CASE WHEN ${X.IS_FAILED} THEN 1 ELSE 0 END AS failed
              FROM SignInLogs s LEFT JOIN geo g ON g.Code = upper(trim(s.CountryOrRegion))
                LEFT JOIN st sa ON (length(trim(s.State)) = 2 AND upper(trim(s.State)) = sa.Abbr) OR lower(sa.Name) = lower(trim(s.State))
              WHERE s.ClientName = \${client:sqlstring} AND ${X.inRange("s.CreatedDateTime")})`;
    return [
      L.row("Sign-ins"),
      L.stat("Sign-Ins (window)", `SELECT COUNT(*) AS value FROM ${S}`, { w: 6, color: C.blue, drill: logs({}) }),
      L.stat("Countries", `SELECT COUNT(DISTINCT CountryOrRegion) AS value FROM ${S} AND COALESCE(CountryOrRegion, '') <> ''`, { w: 6, color: C.cyan,
        drill: X.go(UID, {}), drillTitle: "See 'Sign-Ins by Country' below" }),
      L.stat("Failed Sign-Ins", `SELECT COUNT(*) AS value FROM ${S} AND ${X.IS_FAILED}`, { w: 6, steps: [[null, C.green], [1, C.red]], drill: logs({ outcome: "Failed" }) }),
      L.stat("Failure Rate", `SELECT 100.0 * SUM(${X.IS_FAILED}) / NULLIF(COUNT(*), 0) AS value FROM ${S}`,
        { w: 6, unit: "percent", decimals: 1, steps: [[null, C.green], [5, C.orange], [20, C.red]], noValue: "0%", drill: logs({ outcome: "Failed" }) }),
      L.row("Sign-in locations"),
      {
        type: "geomap", title: "Sign-In Locations (bubble = volume, colour = failure %)", description: "Plotted at the exact Graph coordinates; sign-ins without coordinates at the country centroid.",
        datasource: L.DS, targets: [L.q(`${PLACES}
          SELECT Label AS "Location", AVG(Lat) AS "Latitude", AVG(Lon) AS "Longitude", COUNT(*) AS "Sign-ins", SUM(failed) AS "Failed",
            ROUND(100.0 * SUM(failed) / COUNT(*), 1) AS "Failure %", MIN(Precision) AS "Precision", MIN(Code) AS "Code"
          FROM pts WHERE Label IS NOT NULL AND Lat IS NOT NULL GROUP BY Label ORDER BY 4 DESC`)],
        _w: 24, _h: 14, transformations: [],
        fieldConfig: {
          defaults: { color: { mode: "thresholds" }, thresholds: L.thresholds(failSteps), unit: "none", noValue: "No location data on the synced sign-ins",
            links: [{ title: "Show sign-ins from this country", url: logs({ country: "${__data.fields.Code:percentencode}" }), targetBlank: false }] },
          overrides: [{ matcher: { id: "byName", options: "Failure %" }, properties: [{ id: "unit", value: "percent" }] }]
        },
        options: {
          view: { id: "zero", lat: 25, lon: -30, zoom: 1.6, allLayers: true },
          controls: { showZoom: true, mouseWheelZoom: true, showAttribution: true },
          basemap: { type: "default", name: "Basemap", config: {} },
          layers: [{ type: "markers", name: "Sign-ins", tooltip: true, location: { mode: "coords", latitude: "Latitude", longitude: "Longitude" },
            config: { showLegend: true, style: { size: { field: "Sign-ins", min: 4, max: 36, fixed: 5 }, color: { field: "Failure %", fixed: "green" },
              opacity: 0.55, symbol: { mode: "fixed", fixed: "img/icons/marker/circle.svg" }, symbolAlign: { horizontal: "center", vertical: "center" } } } }],
          tooltip: { mode: "details" }
        }
      },
      L.row("Failure hotspots"),
      L.bargauge("Failed Sign-In Hotspots by Location (Top 10)", `${PLACES}
          SELECT COALESCE(Label, '(unknown)') AS "Location", SUM(failed) AS "Failed" FROM pts WHERE failed = 1 GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
        { w: 12, h: 10, color: "#E02020", drill: logs({ outcome: "Failed" }),
          desc: "Concentrations of failed authentications by city/country — the 'red pockets' that can indicate password-spray or credential-stuffing near the user base." }),
      L.table("Sign-Ins by Country", `WITH ${X.geoCte()}
          SELECT COALESCE((SELECT Country FROM geo WHERE geo.Code = upper(trim(CountryOrRegion))), NULLIF(CountryOrRegion, ''), '(unknown)') AS "Country/Region",
            COUNT(*) AS "Total", SUM(NOT ${X.IS_FAILED}) AS "Success", SUM(${X.IS_FAILED}) AS "Failure",
            ROUND(100.0 * SUM(${X.IS_FAILED}) / COUNT(*), 1) AS "Failure %", COUNT(DISTINCT UserPrincipalName) AS "Users",
            CASE WHEN COALESCE(CountryOrRegion, '') = '' THEN '(unknown)' ELSE CountryOrRegion END AS "Code"
          FROM ${S} GROUP BY COALESCE(CountryOrRegion, '') ORDER BY 2 DESC`,
        { w: 12, h: 10, noValue: "No location data on the synced sign-ins.",
          desc: "Success vs failure by country. Non-US activity (with travel exceptions in mind) and high-failure countries are the review targets.",
          cols: { "Country/Region": { width: 180, link: logs({ country: "${__data.fields.Code:percentencode}" }), linkTitle: "Show these sign-ins" },
            Failure: { steps: [[null, C.grey], [1, "#E02020"]], link: logs({ country: "${__data.fields.Code:percentencode}", outcome: "Failed" }), linkTitle: "Show the failed sign-ins" },
            "Failure %": { unit: "percent", steps: failSteps, bg: true }, Code: { width: 70 } } })
    ];
  }
};
