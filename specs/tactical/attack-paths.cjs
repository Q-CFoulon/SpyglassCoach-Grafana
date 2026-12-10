// Mirrors /tactical/attack-paths (Tactical/AttackPaths.razor): MDE Exposure Graph attack-path snapshot, impact-ranked choke points, issue drivers, node mix and trend.
// AttackPathChokePoints / AttackPathEntityChokePoints / AttackPathNodeTypes hold only the latest snapshot per client; AttackPathSnapshots is the daily trend.
const W = `WHERE ClientName = \${client:sqlstring}`;
const DAY = `(SELECT MAX(SnapshotDate) FROM AttackPathSnapshots ${W}
  AND (\${asof:sqlstring}='latest' OR SnapshotDate<=\${asof:sqlstring}))`;
const LATEST = `(SELECT * FROM AttackPathSnapshots ${W} AND SnapshotDate=${DAY} ORDER BY Id DESC LIMIT 1)`;
const history = table => `(SELECT h.* FROM ${table}_History h WHERE h.ClientName=\${client:sqlstring}
  AND h.SnapshotDate=${DAY} AND h.SyncedAt=(SELECT MAX(x.SyncedAt) FROM ${table}_History x
    WHERE x.ClientName=\${client:sqlstring} AND x.SnapshotDate=${DAY}))`;
const ENTITIES = history("AttackPathEntityChokePoints");
const FLOWS = history("AttackPathChokePoints");
const NODES = history("AttackPathNodeTypes");
const ENTITY_KEY = `json_array(NodeId, lower(EntityKind))`;
const EW = `${W} AND (\${node:sqlstring}='All' OR NodeId=\${node:sqlstring})
  AND (\${entity:sqlstring}='All' OR (NodeId IS NOT NULL AND TRIM(NodeId)<>'' AND ${ENTITY_KEY}=\${entity:sqlstring}))`;
const SELECTED = `(\${node:sqlstring}<>'All' OR \${entity:sqlstring}<>'All')`;
const SELECTED_ENTITIES = `(SELECT * FROM ${ENTITIES} ${EW} AND ${SELECTED})`;
const FW = `${W} AND (\${flowSource:sqlstring}='All' OR SourceType=\${flowSource:sqlstring})
  AND (\${flowTarget:sqlstring}='All' OR TargetType=\${flowTarget:sqlstring})`;
const NAME = `COALESCE(NULLIF(TRIM(EntityName), ''), NULLIF(TRIM(AccountUpn), ''), NULLIF(TRIM(NodeId), ''), '(unknown)')`;
const PREVIOUS = `(SELECT MAX(SnapshotDate) FROM AttackPathSnapshots ${W} AND SnapshotDate<${DAY})`;
const ENTITY_CHANGES = `WITH days AS (SELECT ${DAY} AS currentDay, ${PREVIOUS} AS baselineDay),
  batches AS MATERIALIZED (SELECT d.*,
    (SELECT MAX(h.SyncedAt) FROM AttackPathEntityChokePoints_History h
      WHERE h.ClientName=\${client:sqlstring} AND h.SnapshotDate=d.currentDay) AS currentSync,
    (SELECT MAX(h.SyncedAt) FROM AttackPathEntityChokePoints_History h
      WHERE h.ClientName=\${client:sqlstring} AND h.SnapshotDate=d.baselineDay) AS baselineSync
    FROM days d),
  quality AS MATERIALIZED (SELECT b.*,
    (SELECT COUNT(*) FROM AttackPathEntityChokePoints_History h WHERE h.ClientName=\${client:sqlstring}
      AND h.SnapshotDate=b.currentDay AND h.SyncedAt=b.currentSync
      AND (h.NodeId IS NULL OR TRIM(h.NodeId)='' OR h.EntityKind IS NULL OR TRIM(h.EntityKind)='')) AS currentMissing,
    (SELECT COUNT(*) FROM AttackPathEntityChokePoints_History h WHERE h.ClientName=\${client:sqlstring}
      AND h.SnapshotDate=b.baselineDay AND h.SyncedAt=b.baselineSync
      AND (h.NodeId IS NULL OR TRIM(h.NodeId)='' OR h.EntityKind IS NULL OR TRIM(h.EntityKind)='')) AS baselineMissing
    FROM batches b),
  current_entities AS (SELECT h.NodeId, LOWER(h.EntityKind) AS EntityKind, MAX(h.EntityName) AS EntityName
    FROM AttackPathEntityChokePoints_History h CROSS JOIN quality q
    WHERE h.ClientName=\${client:sqlstring} AND h.SnapshotDate=q.currentDay AND h.SyncedAt=q.currentSync
      AND h.NodeId IS NOT NULL AND TRIM(h.NodeId)<>''
    GROUP BY h.NodeId, LOWER(h.EntityKind)),
  baseline_entities AS (SELECT h.NodeId, LOWER(h.EntityKind) AS EntityKind, MAX(h.EntityName) AS EntityName
    FROM AttackPathEntityChokePoints_History h CROSS JOIN quality q
    WHERE h.ClientName=\${client:sqlstring} AND h.SnapshotDate=q.baselineDay AND h.SyncedAt=q.baselineSync
      AND h.NodeId IS NOT NULL AND TRIM(h.NodeId)<>''
    GROUP BY h.NodeId, LOWER(h.EntityKind)),
  changes AS (
    SELECT 'Entered' AS Change, c.NodeId, c.EntityKind, c.EntityName, q.currentDay AS EvidenceDay
    FROM current_entities c CROSS JOIN quality q
    WHERE q.currentSync IS NOT NULL AND q.baselineSync IS NOT NULL AND q.currentMissing=0 AND q.baselineMissing=0
      AND NOT EXISTS (SELECT 1 FROM baseline_entities b WHERE b.NodeId=c.NodeId AND b.EntityKind IS c.EntityKind)
    UNION ALL
    SELECT 'Left' AS Change, b.NodeId, b.EntityKind, b.EntityName, q.baselineDay AS EvidenceDay
    FROM baseline_entities b CROSS JOIN quality q
    WHERE q.currentSync IS NOT NULL AND q.baselineSync IS NOT NULL AND q.currentMissing=0 AND q.baselineMissing=0
      AND NOT EXISTS (SELECT 1 FROM current_entities c WHERE c.NodeId=b.NodeId AND c.EntityKind IS b.EntityKind))`;
const changeCount = change => `${ENTITY_CHANGES}
  SELECT CASE WHEN currentSync IS NULL OR baselineSync IS NULL OR currentMissing>0 OR baselineMissing>0 THEN NULL
    ELSE (SELECT COUNT(*) FROM changes WHERE Change='${change}') END AS value FROM quality`;
// Impact score = attack paths x risk weight (critical x2.0, high x1.6, medium x1.3, else x1.0), as in ImpactScore().
const MULT = `(CASE WHEN LOWER(COALESCE(RiskScore, '')) LIKE '%critical%' THEN 2.0 WHEN LOWER(COALESCE(RiskScore, '')) LIKE '%high%' THEN 1.6
  WHEN LOWER(COALESCE(RiskScore, '')) LIKE '%medium%' THEN 1.3 ELSE 1.0 END)`;
const ACTION = `CASE WHEN LOWER(EntityKind) = 'identity' THEN
    CASE WHEN COALESCE(HasLeakedCredentials, 0) > 0 OR COALESCE(HasAdLeakedCredentials, 0) > 0 THEN 'Force password reset & revoke active sessions (leaked credentials)'
         WHEN COALESCE(AssignedRolesCount, 0) > 0 THEN 'Right-size ' || AssignedRolesCount || ' privileged role(s); enforce PIM + phishing-resistant MFA'
         ELSE 'Enforce phishing-resistant MFA and conditional access' END
  WHEN COALESCE(HasHighRiskVulns, 0) > 0 THEN 'Patch high-risk vulnerabilities on this host'
  WHEN COALESCE(RdpAllowed, 0) > 0 THEN 'Restrict/secure RDP exposure and lateral logon rights'
  WHEN COALESCE(IsCustomerFacing, 0) > 0 THEN 'Harden internet/customer-facing host; reduce inbound exposure'
  ELSE 'Reduce exposure and isolate from critical assets' END`;
const ranked = (kind) => `SELECT ROW_NUMBER() OVER (ORDER BY PathCount * ${MULT} DESC, IncomingPaths DESC, OutgoingPaths DESC) AS "#",
    ${NAME} AS "Name", COALESCE(NULLIF(RiskScore, ''), '—') AS "Risk", PathCount AS "Attack paths", IncomingPaths AS "In", OutgoingPaths AS "Out",
    ROUND(PathCount * ${MULT}, 0) AS "Impact", REPLACE(COALESCE(TopIssues, ''), ' | ', ', ') AS "Issues", ${ACTION} AS "Recommended action",
    NodeId AS "Node ID",AccountUpn AS "Account UPN",${ENTITY_KEY} AS "Entity key"
  FROM ${ENTITIES} ${EW} AND LOWER(EntityKind) = '${kind}'
  ORDER BY PathCount * ${MULT} DESC, IncomingPaths DESC, OutgoingPaths DESC LIMIT 5`;

module.exports = {
  route: "/tactical/attack-paths",
  title: "Attack Path Management",
  desc: "Attack Path Management (MDE Exposure Graph): graph size, priority remediation targets ranked by impact, lateral-path issue drivers, choke points and node mix from the latest snapshot, plus the snapshot trend.",
  note: "As of selects one recorded day for graph totals, node mix, flows and entities. Node/flow variables filter their respective detail sections. Full graph edges, device identifier mappings and transitive blast radius are not collected (#174).",
  vars: [
    { name: "asof", label: "As of (yyyy-mm-dd or latest)", type: "textbox", query: "latest", current: { text: "latest", value: "latest" }, hide: 0 },
    { name: "node", label: "Recorded node ID (or All)", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "entity", label: "Recorded node and kind (or All)", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "flowSource", label: "Flow source type (or All)", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "flowTarget", label: "Flow target type (or All)", type: "textbox", query: "All", current: { text: "All", value: "All" }, hide: 0 },
    { name: "graphChange", label: "Observed entity change", type: "custom", query: "All,Entered,Left", current: { text: "All", value: "All" }, hide: 0 }
  ],
  time: { from: "now-180d", to: "now" },
  panels: (L) => {
    const { C } = L;
    const risk = { Critical: L.SEV.Critical, High: L.SEV.High, Medium: L.SEV.Medium, Low: C.green, Informational: C.grey, "—": C.grey };
    const empty = "No attack-path data yet. Run an Attack Paths (MDE Exposure Graph) sync from Settings.";
    const self = extra => L.dash("sg-tactical-attack-paths", { asof: "${asof:percentencode}", node: "All", entity: "All", flowSource: "All", flowTarget: "All", graphChange: "All", ...extra });
    const nodeLink = self({ entity: '${__data.fields["Entity key"]:percentencode}' });
    const kpi = (title, sql, o) => L.stat(title, sql, { w: 6, h: 4, noValue: "Not collected", drill: self({}), ...o });
    const rankedCols = { "#": { width: 45 }, Risk: { width: 100, badge: risk }, "Attack paths": { width: 105 }, In: { width: 60 }, Out: { width: 60 },
      Impact: { width: 75 }, Issues: { width: 260 }, "Recommended action": { width: 380 },
      "Node ID": { hidden: true }, "Entity key": { hidden: true }, Name: { width: 260, link: nodeLink, linkTitle: "Recorded node evidence for this day" } };
    const deltaTable = L.table("Trend Delta (vs nearest snapshot on or before each window)", `
        WITH l AS ${LATEST},
        b AS (SELECT 1 AS o, '30 days' AS w, '-30 day' AS d UNION ALL SELECT 2, '90 days', '-90 day'),
        bs AS (SELECT b.o, b.w, (SELECT p.Id FROM AttackPathSnapshots p WHERE p.ClientName = \${client:sqlstring} AND p.SnapshotDate <= date(${DAY}, b.d)
                                 ORDER BY p.SnapshotDate DESC, p.Id DESC LIMIT 1) AS pid FROM b)
        SELECT bs.w AS "Window", p.SnapshotDate AS "Baseline date", l.TotalNodes - p.TotalNodes AS "Nodes", l.TotalEdges - p.TotalEdges AS "Edges",
          l.CriticalNodes - p.CriticalNodes AS "Critical"
        FROM bs CROSS JOIN l LEFT JOIN AttackPathSnapshots p ON p.Id = bs.pid ORDER BY bs.o`,
      { w: 10, h: 5, filterable: false, noValue: empty, desc: "Nodes/Edges: a rise shows green and a fall red; Critical: a rise shows red (app colouring). 'baseline' = no snapshot that old yet.",
        cols: { Nodes: { steps: [[null, C.red], [0, C.grey], [1, C.green]] }, Edges: { steps: [[null, C.red], [0, C.grey], [1, C.green]] },
          Critical: { steps: [[null, C.green], [0, C.grey], [1, C.red]] } } });
    // Show 'baseline' where the window has no snapshot yet (DeltaCell).
    for (const n of ["Baseline date", "Nodes", "Edges", "Critical"])
      deltaTable.fieldConfig.overrides.push({ matcher: { id: "byName", options: n }, properties: [{ id: "noValue", value: "baseline" }] });
    for (const o of deltaTable.fieldConfig.overrides)
      if (["Nodes", "Edges", "Critical"].includes(o.matcher.options)) o.properties.push({ id: "mappings", value: [{ type: "special", options: { match: "null", result: { text: "baseline", color: C.grey, index: 0 } } }] });
    return [
      L.row("Exposure graph (latest snapshot)"),
      kpi("Graph Nodes", `SELECT TotalNodes AS value FROM ${LATEST}`, { color: C.blue, noValue: "No attack-path data yet" }),
      kpi("Graph Edges", `SELECT TotalEdges AS value FROM ${LATEST}`, { color: C.cyan, drillTitle: "Recorded graph summary; full edge inventory unavailable" }),
      kpi("Critical Nodes", `SELECT CriticalNodes AS value FROM ${LATEST}`, { steps: [[null, C.grey], [1, C.red]] }),
      kpi("Top Choke Point", `SELECT PathCount AS value FROM ${FLOWS} ${FW} ORDER BY Rank LIMIT 1`,
        { color: C.orange, drill: self({ flowSource: "${flowSource:percentencode}", flowTarget: "${flowTarget:percentencode}" }), desc: "Path count of the first ranked flow matching the flow filters." }),
      L.table("Recorded graph summary", `SELECT SnapshotDate,SyncedAt,TotalNodes,TotalEdges,CriticalNodes FROM ${LATEST}`,
        { h: 4, links: [{ title: "Graph collection and relationship gap", url: "https://github.com/Quisitive/SpyglassCoachDashboard/issues/174" }],
          desc: "These are recorded aggregate totals, not an enumerated node/edge inventory." }),
      L.row("Priority Remediation Targets"),
      L.text("", "Ranked by **observed path volume × risk weight** (critical ×2.0, high ×1.6, medium ×1.3, else ×1.0). This is a prioritization heuristic, not a prediction that remediation will collapse these paths. Shared paths must not be summed as unique blast radius.", { h: 3 }),
      L.table("Top 5 Systems at Risk", ranked("device"), { w: 24, h: 7, filterable: false, noValue: "No device choke points in the latest snapshot.", cols: rankedCols, wrap: false }),
      L.table("Top 5 Identities at Risk", ranked("identity"), { w: 24, h: 7, filterable: false, noValue: "No identity choke points in the latest snapshot.", cols: rankedCols }),
      L.table("Top Lateral-Path Issue Drivers", `WITH RECURSIVE s(PathCount, rest, issue) AS (
          SELECT PathCount, COALESCE(TopIssues, '') || ' | ', NULL FROM ${ENTITIES} ${EW} AND TRIM(COALESCE(TopIssues, '')) <> ''
          UNION ALL SELECT PathCount, SUBSTR(rest, INSTR(rest, ' | ') + 3), TRIM(SUBSTR(rest, 1, INSTR(rest, ' | ') - 1)) FROM s WHERE rest <> '' AND INSTR(rest, ' | ') > 0)
        SELECT issue AS "Issue / Edge Type", COUNT(*) AS "Entities Affected", SUM(PathCount) AS "Attack Paths Touched"
        FROM s WHERE issue IS NOT NULL AND issue <> '' GROUP BY issue ORDER BY SUM(PathCount) DESC, COUNT(*) DESC`,
        { w: 24, h: 8, filterable: false, noValue: "No lateral-path issue drivers in the latest snapshot.",
          links: [{ title: "Recorded entities behind issue drivers", url: self({ node: "${node:percentencode}", entity: "${entity:percentencode}" }) }],
          desc: "Observed issue involvement; summed path counts can overlap and do not predict impact reduction." }),
      L.row("Selected node: recorded evidence and current identity"),
      L.text("Identifier limits", "Select a named node to inspect its recorded evidence. An identity links to current user details only when its recorded UPN uniquely matches a user in the selected client. Device links are unavailable: the snapshot does not collect the graph's separate `EntityIds.MdeMachineId` mapping. A graph node ID or display name is not a device ID. [Graph collection gap](https://github.com/Quisitive/SpyglassCoachDashboard/issues/174).", { h: 4 }),
      L.table("Selected node resolution", `SELECT e.NodeId AS "Recorded node ID",e.EntityKind AS Kind,e.EntityName AS Name,e.AccountUpn AS "Recorded UPN",
          CASE WHEN LOWER(COALESCE(e.EntityKind,''))='device'
            THEN 'Device mapping unavailable: MdeMachineId was not collected'
            WHEN LOWER(COALESCE(e.EntityKind,''))='identity' AND (e.AccountUpn IS NULL OR TRIM(e.AccountUpn)='' OR LOWER(TRIM(e.AccountUpn))='all')
            THEN 'Identity UPN missing or reserved'
            WHEN LOWER(COALESCE(e.EntityKind,''))='identity' AND
              (SELECT COUNT(*) FROM Users u WHERE u.ClientName=e.ClientName AND LOWER(u.UserPrincipalName)=LOWER(e.AccountUpn))=1
            THEN 'One current same-client user matches the recorded UPN'
            WHEN LOWER(COALESCE(e.EntityKind,''))='identity'
            THEN 'No unique current same-client user matches the recorded UPN'
            ELSE 'Unsupported kind: recorded node evidence only' END AS Resolution
        FROM ${SELECTED_ENTITIES} e ORDER BY e.EntityKind,e.NodeId`,
        { w: 14, h: 6, noValue: "Select a node with a recorded nonblank ID. Missing IDs cannot be resolved.",
          desc: "Resolution compares a historical node with the current user inventory; it does not establish historical account state." }),
      L.table("Confirmed current user matches", `SELECT DISTINCT e.EntityName AS Name,e.AccountUpn AS UPN
        FROM ${SELECTED_ENTITIES} e WHERE LOWER(COALESCE(e.EntityKind,''))='identity'
          AND e.AccountUpn IS NOT NULL AND TRIM(e.AccountUpn)<>'' AND LOWER(TRIM(e.AccountUpn))<>'all'
          AND (SELECT COUNT(*) FROM Users u WHERE u.ClientName=e.ClientName AND LOWER(u.UserPrincipalName)=LOWER(e.AccountUpn))=1
        ORDER BY UPN`,
        { w: 10, h: 6, noValue: "No unique current user match for the selected recorded identity.",
          cols: { UPN: { link: L.dash("sg-tactical-user", { upn: "${__value.raw:percentencode}" }), linkTitle: "Current user details (not historical state)" } } }),
      L.row("Supporting Analysis"),
      L.table("Top Targets", `SELECT ${NAME} AS "Entity", EntityKind AS "Kind", PathCount AS "Attack paths", IncomingPaths AS "Incoming",NodeId AS "Node ID",${ENTITY_KEY} AS "Entity key"
        FROM ${ENTITIES} ${EW} ORDER BY IncomingPaths DESC, PathCount DESC LIMIT 3`,
        { w: 12, h: 5, filterable: false, noValue: "No target entities for this day.", cols: { Entity: { width: 280, link: nodeLink }, "Node ID": { hidden: true }, "Entity key": { hidden: true } } }),
      L.table("Top Entry Points", `SELECT ${NAME} AS "Entity", EntityKind AS "Kind", PathCount AS "Attack paths", OutgoingPaths AS "Outgoing",NodeId AS "Node ID",${ENTITY_KEY} AS "Entity key"
        FROM ${ENTITIES} ${EW} ORDER BY OutgoingPaths DESC, PathCount DESC LIMIT 3`,
        { w: 12, h: 5, filterable: false, noValue: "No entry-point entities for this day.", cols: { Entity: { width: 280, link: nodeLink }, "Node ID": { hidden: true }, "Entity key": { hidden: true } } }),
      L.bargauge("Top Target Types Involved in Attack Paths", `SELECT TargetType AS "Type", SUM(PathCount) AS "Attack paths" FROM ${FLOWS} ${FW}
        AND COALESCE(TargetType, '') <> '' GROUP BY TargetType ORDER BY SUM(PathCount) DESC LIMIT 4`, { w: 12, h: 6, color: C.red,
          drill: self({ flowSource: "${flowSource:percentencode}", flowTarget: "${__data.fields.Type:percentencode}" }) }),
      L.bargauge("Top Entry Point Types Involved in Attack Paths", `SELECT SourceType AS "Type", SUM(PathCount) AS "Attack paths" FROM ${FLOWS} ${FW}
        AND COALESCE(SourceType, '') <> '' GROUP BY SourceType ORDER BY SUM(PathCount) DESC LIMIT 4`, { w: 12, h: 6, color: C.purple,
          drill: self({ flowSource: "${__data.fields.Type:percentencode}", flowTarget: "${flowTarget:percentencode}" }) }),
      deltaTable,
      L.ts("Attack-path graph trend", `SELECT CAST(strftime('%s', SnapshotDate) AS INTEGER) AS time, TotalNodes AS "Nodes", TotalEdges AS "Edges", CriticalNodes AS "Critical nodes"
        FROM AttackPathSnapshots ${W} AND CAST(strftime('%s', SnapshotDate) AS INTEGER) >= \${__from:date:seconds} ORDER BY SnapshotDate`,
        { w: 14, h: 5, colors: { Nodes: C.blue, Edges: C.cyan, "Critical nodes": C.red },
          drill: self({ asof: "${__value.time:date:YYYY-MM-DD}" }), desc: "Select a recorded day to inspect its matching historical aggregates and choke points." }),
      L.row("Observed entity-set changes"),
      L.stat("Recorded node IDs entered", changeCount("Entered"), { w: 4, noValue: "No comparable batches", color: C.orange,
        drill: self({ graphChange: "Entered" }), desc: "Client-wide distinct node-ID/kind pairs entering the stored choke-point set. Node and flow filters do not change this count; it is not graph-wide additions." }),
      L.stat("Recorded node IDs left", changeCount("Left"), { w: 4, noValue: "No comparable batches", color: C.blue,
        drill: self({ graphChange: "Left" }), desc: "Client-wide distinct node-ID/kind pairs leaving the stored set. Node and flow filters do not change this count; it is not proof of remediation." }),
      L.table("Entity comparison coverage", `${ENTITY_CHANGES}
        SELECT currentDay AS "Selected day",baselineDay AS "Previous recorded day",currentSync AS "Selected entity batch",
          baselineSync AS "Previous entity batch",currentMissing AS "Selected rows without node ID or kind",baselineMissing AS "Previous rows without node ID or kind",
          CASE WHEN currentSync IS NULL OR baselineSync IS NULL THEN 'Unavailable: an entity batch is missing'
            WHEN currentMissing>0 OR baselineMissing>0 THEN 'Unavailable: an entity batch has missing node IDs or kinds'
            ELSE 'Comparable recorded batches; collection completeness is not established' END AS Status
        FROM quality`,
        { w: 16, h: 5, desc: "Compares the latest stored entity batch on each recorded day. Empty or incomplete collections cannot be treated as zero change." }),
      L.table("Observed recorded-entity changes", `${ENTITY_CHANGES}
        SELECT Change,COALESCE(NULLIF(TRIM(EntityName),''),NodeId) AS Name,EntityKind AS Kind,NodeId AS "Node ID",
          EvidenceDay AS "Evidence day",json_array(NodeId,EntityKind) AS "Entity key"
        FROM changes WHERE (\${graphChange:sqlstring}='All' OR Change=\${graphChange:sqlstring})
        ORDER BY Change,Name,NodeId`,
        { h: 8, noValue: "No observed changes or no comparable entity batches; check comparison coverage.",
          desc: "Client-wide entries and exits reflect the recorded choke-point set, which may be ranked or incomplete. Node and flow filters do not change this list. These are not graph-wide additions, removals or remediation proof.",
          cols: { Name: { link: self({ asof: '${__data.fields["Evidence day"]:percentencode}', entity: '${__data.fields["Entity key"]:percentencode}' }),
            linkTitle: "Inspect this node on its recorded evidence day" }, "Entity key": { hidden: true } } }),
      L.table("Node Type Mix (selected day)", `SELECT NodeType AS "Node Type", NodeCount AS "Count", CriticalCount AS "Critical" FROM ${NODES} ${W} ORDER BY Rank`,
        { w: 10, h: 10, noValue: empty, cols: { Critical: { steps: [[null, "text"], [1, C.red]] } },
          links: [{ title: "Graph summary for this recorded day", url: self({}) }] }),
      L.table("Top Choke Points (Source → Edge → Target)", `SELECT Rank AS "#", SourceType AS "Source", EdgeType AS "Edge", TargetType AS "Target", PathCount AS "Path Count"
        FROM ${FLOWS} ${FW} ORDER BY Rank`,
        { w: 14, h: 10, noValue: empty, cols: { "#": { width: 50 },
          Source: { link: self({ flowSource: "${__value.raw:percentencode}", flowTarget: '${__data.fields.Target:percentencode}' }) },
          Target: { link: self({ flowSource: "${__data.fields.Source:percentencode}", flowTarget: "${__value.raw:percentencode}" }) } },
          desc: "Recorded aggregated flows for the selected day. These are not full individual graph edges." }),
      L.table("Choke Points to Address", `SELECT ${NAME} AS "Choke Point Name", COALESCE(NULLIF(RiskScore, ''), '—') AS "Risk Level", EntityKind AS "Kind", NodeType AS "Type",
          IncomingPaths AS "Incoming", OutgoingPaths AS "Outgoing", PathCount AS "Attack Paths",NodeId AS "Node ID",${ENTITY_KEY} AS "Entity key"
        FROM ${ENTITIES} ${EW} ORDER BY PathCount DESC, IncomingPaths DESC`,
        { w: 24, h: 12, noValue: "No recorded entity choke points for this day.", cols: { "Choke Point Name": { width: 320, link: nodeLink }, "Risk Level": { width: 110, badge: risk }, "Node ID": { hidden: true }, "Entity key": { hidden: true } },
          desc: "Specific devices and identities that the most attack paths pass through: the highest-leverage remediation targets, ranked by attack-path involvement." })
    ];
  }
};
