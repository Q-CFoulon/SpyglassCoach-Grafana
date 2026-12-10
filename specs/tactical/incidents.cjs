// Mirrors /tactical/incidents (Tactical/Incidents.razor): Defender XDR incidents, KPI cards and the incidents grid ordered by last update.
// Coach additions: severity / status / assignment filters, active triage list with age and owner, weekly trend and recent changes.
const UID = "sg-tactical-incidents";
const CL = `\${client:sqlstring}`;
const OPEN = `Status IN ('active', 'inProgress')`;
const SEL = `(\${severity:sqlstring} = 'All' OR Severity = \${severity:sqlstring})
  AND (\${status:sqlstring} = 'All' OR (\${status:sqlstring} = 'open' AND ${OPEN}) OR Status = \${status:sqlstring})
  AND (\${owner:sqlstring} = 'All' OR (\${owner:sqlstring} = 'Unassigned' AND COALESCE(AssignedTo, '') = '') OR AssignedTo = \${owner:sqlstring})`;
const I = `FROM SecurityIncidents WHERE ClientName = ${CL} AND ${SEL}`;
const AGE = `CAST(julianday('now') - julianday(substr(CreatedDateTime, 1, 19)) AS INTEGER)`;
const pick = (name, label, values) => ({ name, label, type: "custom", query: values.join(","),
  options: values.map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: values[0], value: values[0] }, hide: 0 });
const box = (name, label) => ({ name, label, type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 });

module.exports = {
  route: "/tactical/incidents",
  uid: UID,
  title: "Defender XDR — Active Threats & Incidents",
  desc: "Microsoft Defender XDR security incidents and alert aggregations for the selected client.",
  note: "Filters (Severity, Status, Assigned to) narrow every panel. Click a KPI, bar or cell to drill in; 'Open' in the grid opens the incident in the Defender portal. The sync keeps the latest 50 incidents.",
  time: { from: "now-90d", to: "now" },
  vars: [pick("severity", "Severity", ["All", "high", "medium", "low", "informational"]),
    pick("status", "Status", ["All", "open", "active", "inProgress", "resolved", "redirected"]), box("owner", "Assigned to (or Unassigned)")],
  panels: (L) => {
    const { C, SEV, dash } = L;
    const self = (extra) => dash(UID, { severity: "${severity}", status: "${status}", owner: "${owner}", ...extra });
    const sevColors = { high: SEV.High, medium: SEV.Medium, low: SEV.Low, informational: SEV.Informational };
    const statusColors = { active: C.red, inProgress: C.orange, resolved: C.green, redirected: C.grey };
    return [
      L.row("Key metrics"),
      L.stat("Total Incidents", `SELECT COUNT(*) AS value ${I}`, { w: 4, color: C.blue, drill: self({ status: "All" }), drillTitle: "Show all incidents" }),
      L.stat("Active / In Progress", `SELECT COUNT(*) AS value ${I} AND ${OPEN}`,
        { w: 4, steps: [[null, C.green], [1, C.red]], drill: self({ status: "open" }), drillTitle: "Show open incidents" }),
      L.stat("High Severity", `SELECT COUNT(*) AS value ${I} AND Severity = 'high'`, { w: 4, steps: [[null, C.green], [1, C.red]], drill: self({ severity: "high" }), drillTitle: "Show high severity incidents" }),
      L.stat("Open & Unassigned", `SELECT COUNT(*) AS value ${I} AND ${OPEN} AND COALESCE(AssignedTo, '') = ''`,
        { w: 4, steps: [[null, C.green], [1, C.orange]], drill: self({ status: "open", owner: "Unassigned" }), drillTitle: "Show open incidents nobody owns" }),
      L.stat("Oldest Open (days)", `SELECT MAX(${AGE}) AS value ${I} AND ${OPEN}`,
        { w: 4, noValue: "0", steps: [[null, C.green], [7, C.orange], [30, C.red]], drill: self({ status: "open" }), drillTitle: "Show open incidents (oldest in the triage list)" }),
      L.stat("Resolved", `SELECT COUNT(*) AS value ${I} AND Status = 'resolved'`, { w: 4, color: C.green, drill: self({ status: "resolved" }), drillTitle: "Show resolved incidents" }),
      L.row("Triage — open incidents"),
      L.table("Open incidents (worst and oldest first)", `SELECT Severity AS "Severity", DisplayName AS "Incident", Status AS "Status", AlertCount AS "Alerts",
          COALESCE(NULLIF(AssignedTo, ''), 'Unassigned') AS "Owner", ${AGE} AS "Age (days)",
          substr(replace(LastUpdateDateTime, 'T', ' '), 1, 16) AS "Last Update", Categories AS "Categories",
          CASE WHEN IncidentWebUrl IS NOT NULL AND IncidentWebUrl <> '' THEN 'Open' END AS "Portal", IncidentWebUrl AS "URL"
        ${I} AND ${OPEN} ORDER BY CASE Severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END, CreatedDateTime`,
        { w: 24, h: 8, noValue: "No open incidents for this filter.",
          cols: { Severity: { width: 120, badge: sevColors }, Incident: { width: 420 }, Status: { width: 110, badge: statusColors },
            Owner: { width: 200, link: self({ owner: "${__value.raw:percentencode}" }), linkTitle: "Show this owner's incidents" },
            "Age (days)": { steps: [[null, "text"], [7, C.orange], [30, C.red]] },
            Portal: { width: 80, link: "${__data.fields.URL}", linkTitle: "Open in Defender portal", blank: true }, URL: { hidden: true } } }),
      L.row("What changed"),
      L.bar("Incidents created per week", `SELECT strftime('%Y-%m-%d', substr(CreatedDateTime, 1, 10), 'weekday 1', '-7 days') AS "Week",
          SUM(Severity = 'high') AS "high", SUM(Severity = 'medium') AS "medium", SUM(Severity = 'low') AS "low", SUM(Severity = 'informational') AS "informational"
        ${I} GROUP BY 1 ORDER BY 1`,
        { w: 12, h: 9, stacked: true, colors: sevColors, rotate: -45, drill: self({}),
          desc: "Weekly count of new incidents by severity (week starting Monday). Only the latest 50 incidents are synced, so older weeks may be incomplete." }),
      L.table("Created or updated in the last 7 days", `SELECT substr(replace(LastUpdateDateTime, 'T', ' '), 1, 16) AS "Last Update",
          CASE WHEN julianday(substr(CreatedDateTime, 1, 19)) >= julianday('now', '-7 days') THEN 'New' ELSE 'Updated' END AS "Change",
          Severity AS "Severity", DisplayName AS "Incident", Status AS "Status", COALESCE(Classification, '') AS "Classification",
          CASE WHEN IncidentWebUrl IS NOT NULL AND IncidentWebUrl <> '' THEN 'Open' END AS "Portal", IncidentWebUrl AS "URL"
        ${I} AND julianday(substr(LastUpdateDateTime, 1, 19)) >= julianday('now', '-7 days') ORDER BY LastUpdateDateTime DESC`,
        { w: 12, h: 9, noValue: "No incident was created or updated in the last 7 days.",
          cols: { Change: { width: 85, badge: { New: C.red, Updated: C.blue } }, Severity: { width: 110, badge: sevColors }, Status: { width: 100, badge: statusColors },
            Portal: { width: 70, link: "${__data.fields.URL}", linkTitle: "Open in Defender portal", blank: true }, URL: { hidden: true } } }),
      L.row("Incidents"),
      L.table("Incidents (latest update first)", `SELECT COALESCE(Severity, 'unknown') AS "Severity", DisplayName AS "Incident", COALESCE(Status, 'unknown') AS "Status",
          AlertCount AS "Alerts", Categories AS "Categories", Classification AS "Classification", AssignedTo AS "Assigned To",
          substr(replace(LastUpdateDateTime, 'T', ' '), 1, 16) AS "Last Update",
          CASE WHEN IncidentWebUrl IS NOT NULL AND IncidentWebUrl <> '' THEN 'Open' END AS "Portal", IncidentWebUrl AS "URL"
        ${I} ORDER BY LastUpdateDateTime DESC`,
        { w: 24, h: 16, noValue: "No incidents for this client",
          cols: { Severity: { width: 120, badge: sevColors, link: self({ severity: "${__value.raw}" }), linkTitle: "Filter to this severity" }, Incident: { width: 420 },
            Status: { width: 110, badge: statusColors, link: self({ status: "${__value.raw}" }), linkTitle: "Filter to this status" }, Alerts: { width: 80 },
            "Assigned To": { link: self({ owner: "${__value.raw:percentencode}" }), linkTitle: "Show this owner's incidents" },
            "Last Update": { width: 150 }, Portal: { width: 80, link: "${__data.fields.URL}", linkTitle: "Open in Defender portal", blank: true }, URL: { hidden: true } } })
    ];
  }
};
