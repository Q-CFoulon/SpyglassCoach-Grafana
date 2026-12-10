const E = require("../_evidence.js");
const S = require("../../scope.js");
const uid = "sg-settings";
const clientExists = `(SELECT COUNT(*) FROM Clients c WHERE c.Name = ${S.CL}) = 1`;
const sources = ["Clients", "ClientContextNotes", "SyncLogs", "SyncSchedules"];
const pageNumber = "CAST(${page:sqlstring} AS INTEGER)";
const validPage = `CAST(${pageNumber} AS TEXT) = \${page:sqlstring} AND ${pageNumber} BETWEEN 1 AND 1000000000`;

module.exports = {
  route: "/settings", uid, title: "Settings - Client Evidence",
  desc: "Read-only client identity, recorded sync attempts and context; scheduler configuration is global.",
  implementation: "evidence-only", sources,
  note: "No live permission, connection or complete-feed health certification. Settings writes remain in the application.",
  vars: [...E.vars(require("../../lib.cjs")),
    { name: "page", label: "Evidence page", type: "textbox", query: "1", current: { text: "1", value: "1" }, hide: 0 }],
  panels: L => {
    const drill = extra => L.dash(uid, {
      evidenceTable: "${evidenceTable:percentencode}", record: "All", page: "1",
      severity: "${severity:percentencode}", status: "${status:percentencode}", ...extra
    });
    const evidence = (table, global = false) => {
      const stateColumn = table === "SyncSchedules" ? "LastRunStatus" : "Status";
      const where = `${global ? '"SyncSchedules" t WHERE 1=1' : E.source(table)}
        AND (${global ? "1=1" : clientExists})
        AND (\${evidenceTable:sqlstring} = 'All' OR \${evidenceTable:sqlstring} = '${table}')
        AND (\${record:sqlstring} = 'All' OR CAST(t.Id AS TEXT) = \${record:sqlstring})
        AND \${severity:sqlstring} = 'All'
        AND (\${status:sqlstring} = 'All' OR lower(t.${stateColumn}) = lower(\${status:sqlstring}))`;
      const title = `${global ? "Global " : ""}${E.titleOf(table)}`;
      const url = drill({ evidenceTable: table, record: "${record:percentencode}" });
      const fields = E.safeCols(table).map(column =>
        `t."${column.name}" AS "${column.name === "Id" ? "Record ID" : E.titleOf(column.name)}"`).join(", ");
      const description = `${global ? "Global configuration, not selected-client applicability or successful collection." :
        "Selected-client stored observations, not proof of feed completeness or health."} Current snapshot; time picker and device group do not filter these records. Status and exact-record filters apply. Page size: 500; count is uncapped. Use the page navigation to inspect all matching records.`;
      return [
        L.row(title),
        L.stat(`${title} matching stored rows`, `SELECT CASE WHEN ${global ? "1=1" : clientExists}
          THEN (SELECT COUNT(*) FROM ${where}) END AS value`, {
          w: 6, noValue: "Unknown client", drill: url, desc: description
        }),
        L.table(`${title} evidence pages`, `SELECT COUNT(*) AS "Matching rows",
          CASE WHEN ${validPage} THEN ${pageNumber} END AS "Current page",
          CASE WHEN ${validPage} THEN max(1, ${pageNumber} - 1) END AS "Previous page",
          CASE WHEN ${validPage} THEN CASE WHEN ${pageNumber} * 500 < COUNT(*)
            THEN ${pageNumber} + 1 ELSE ${pageNumber} END END AS "Next page"
          FROM ${where}`, {
          h: 3, desc: description,
          cols: Object.fromEntries(["Previous page", "Next page"].map(name => [name, {
            link: drill({ evidenceTable: table, record: "${record:percentencode}", page: "${__value.raw:percentencode}" }),
            linkTitle: `Open ${name.toLowerCase()}`
          }]))
        }),
        L.table(`${title} evidence (500 rows per page by record ID)`,
          `SELECT ${fields} FROM ${where} AND (${validPage}) ORDER BY t.Id LIMIT 500 OFFSET 500 * (${pageNumber} - 1)`, {
            desc: description, noValue: "No matching stored evidence; check client resolution and collection status.",
            cols: { "Record ID": { link: drill({ evidenceTable: table, record: "${__value.raw:percentencode}" }),
              linkTitle: "Open this exact stored record" } }
          })
      ];
    };
    return [
      L.text("Evidence scope", "Client status is recorded application state, not verified per-feed health. Missing collection evidence is unknown, not healthy. Client evidence is tenant-level and current-snapshot only; device group and the time picker are preserved in links but do not filter it. Scheduler configuration is global. Credentials, live permission audits and Settings changes remain in the application. Evidence is paged in stable record-ID order, 500 rows per page, against this pinned snapshot.", { h: 5 }),
      L.table("Selected client resolution", `SELECT ${S.CL} AS "Selected client",
        COUNT(*) AS "Matching client records", CASE WHEN COUNT(*) = 1 THEN 'Resolved'
          WHEN COUNT(*) = 0 THEN 'Unknown client - no client evidence'
          ELSE 'Ambiguous client - no client evidence' END AS Resolution
        FROM Clients c WHERE c.Name = ${S.CL}`, { h: 3 }),
      L.table("Selected client recorded status", `SELECT c.Id AS "Client record ID", c.Name AS Client,
        c.TenantId AS "Tenant ID", c.CloudEnvironment AS Cloud,
        c.LastSyncAt AS "Last sync (recorded UTC)", COALESCE(c.LastSyncStatus, 'Unknown') AS "Recorded status"
        FROM Clients c WHERE c.Name = ${S.CL} AND ${clientExists}`, {
        h: 4, noValue: "Unknown or ambiguous client; no client status is available.",
        desc: "Client record identity, independent of evidence record filters. No credentials or raw endpoint errors. A recorded Success is not certification of every feed."
      }),
      L.table("Latest recorded sync attempt per type", `SELECT t.Id AS "Record ID", t.SyncType AS "Sync type",
        t.StartedAt AS "Started (UTC)", t.CompletedAt AS "Completed (UTC)",
        COALESCE(t.Status, 'Unknown') AS "Recorded status", t.RecordsSynced AS "Recorded rows"
        FROM (SELECT Id, SyncType, StartedAt, CompletedAt, Status, RecordsSynced,
          ROW_NUMBER() OVER (PARTITION BY SyncType ORDER BY COALESCE(julianday(StartedAt), -1) DESC, Id DESC) AS attemptRank
          FROM SyncLogs WHERE ClientName = ${S.CL} AND ${clientExists}) t
        WHERE t.attemptRank = 1
        ORDER BY t.SyncType`, {
        h: 6, desc: "Latest stored attempt by start time, breaking ties by record ID; missing/invalid start times sort last. This context ignores evidence/status filters and does not enumerate uncollected feeds. No freshness threshold or completeness is inferred.",
        cols: { "Record ID": { link: drill({ evidenceTable: "SyncLogs", record: "${__value.raw:percentencode}", status: "All", severity: "All" }),
          linkTitle: "Inspect this recorded sync attempt" } }
      }),
      ...evidence("SyncLogs"), ...evidence("ClientContextNotes"), ...evidence("SyncSchedules", true)
    ];
  }
};