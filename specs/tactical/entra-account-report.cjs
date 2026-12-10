// Mirrors /tactical/entra-account-report (Tactical/EntraAccountReport.razor, TDE-07): account inventory, member state/provenance/licensing,
// hygiene KPIs (members only, 90-day no-login on interactive OR non-interactive sign-in), EntraAccountSnapshots trend and the account register.
const UID = "sg-tactical-entra-account-report";
const U = `Users WHERE ClientName = \${client:sqlstring}`;
// Flags per account, exactly as the razor helpers: IsGuest (UserType = Guest, case-insensitive), IsLicensed (AssignedLicenses not blank / '[]'),
// NoLogin (max(LastSignIn, LastNonInteractive) is null or older than 90 days).
const ACC = `(SELECT DisplayName, UserPrincipalName,
    CASE WHEN lower(UserType) = 'guest' THEN 1 ELSE 0 END AS guest,
    CASE WHEN AccountEnabled = 1 THEN 1 ELSE 0 END AS enabled,
    CASE WHEN OnPremisesSyncEnabled = 1 THEN 1 ELSE 0 END AS synced,
    CASE WHEN COALESCE(trim(AssignedLicenses), '') NOT IN ('', '[]') THEN 1 ELSE 0 END AS licensed,
    CASE WHEN COALESCE(max(julianday(LastSignInDateTime), julianday(LastNonInteractiveSignInDateTime)), julianday(LastSignInDateTime), julianday(LastNonInteractiveSignInDateTime)) IS NULL
          OR COALESCE(max(julianday(LastSignInDateTime), julianday(LastNonInteractiveSignInDateTime)), julianday(LastSignInDateTime), julianday(LastNonInteractiveSignInDateTime)) < julianday('now', '-90 days')
         THEN 1 ELSE 0 END AS nologin,
    LastSignInDateTime, LastNonInteractiveSignInDateTime
  FROM ${U})`;
const SEGMENTS = {
  All: "1", Members: "guest = 0", Guests: "guest = 1", "Enabled members": "guest = 0 AND enabled = 1", "Disabled members": "guest = 0 AND enabled = 0",
  "Synced members": "guest = 0 AND synced = 1", "Cloud-only members": "guest = 0 AND synced = 0", "Licensed members": "guest = 0 AND licensed = 1",
  "No login (90d)": "guest = 0 AND nologin = 1", "Disabled but licensed": "guest = 0 AND enabled = 0 AND licensed = 1",
  "Inactive & licensed": "guest = 0 AND nologin = 1 AND licensed = 1", "Enabled, no license": "guest = 0 AND enabled = 1 AND licensed = 0"
};
const SEG_FILTER = "(" + Object.entries(SEGMENTS).map(([k, v]) => `(\${segment:sqlstring} = '${k.replace(/'/g, "''")}' AND ${v})`).join("\n OR ") + ")";

module.exports = {
  route: "/tactical/entra-account-report",
  uid: UID,
  title: "Entra Account Report",
  desc: "Executive view of the Entra account estate: inventory (member/guest), state, provenance (on-prem synced vs cloud-only), licensing and hygiene (no login 90d, disabled-but-licensed, inactive-and-licensed, enabled-no-license).",
  note: "hygiene KPIs count members only; click any KPI/donut to filter the Account Register (variable Segment); the mailbox-type breakdown is unavailable in the app too (Exchange admin access withheld, BLK-24)",
  vars: [{ name: "segment", label: "Segment", type: "custom", query: Object.keys(SEGMENTS).join(","),
    options: Object.keys(SEGMENTS).map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const seg = (s) => X.go(UID, { segment: s });
    const kpi = (title, where, o) => L.stat(title, `SELECT COUNT(*) AS value FROM ${ACC} WHERE ${where}`, { w: 6, h: 4, ...o });
    const hyg = (title, segName, color) => [
      kpi(title, SEGMENTS[segName], { w: 6, h: 4, steps: [[null, C.green], [1, color]], drill: seg(segName) }),
    ];
    const split = (segName) => L.stat("synced · cloud", `SELECT SUM(synced) || ' synced · ' || (COUNT(*) - SUM(synced)) || ' cloud' AS value FROM ${ACC} WHERE ${SEGMENTS[segName]}`,
      { w: 6, h: 2, colorMode: "value", color: C.grey, valueSize: 16, textMode: "value", fields: "/.*/", noValue: "0 synced · 0 cloud", drill: seg(segName) });
    const caption = (title, sql, segName) => L.stat(title, sql, { w: 6, h: 2, colorMode: "value", color: C.grey, valueSize: 16, textMode: "value", fields: "/.*/", drill: seg(segName) });
    const donut = (title, sql, colors, segs) => L.pie(title, sql, { w: 6, h: 8, colors, legendTable: true, legendPlacement: "bottom",
      drill: segs.map(([label, s]) => ({ title: `Show ${label}`, url: seg(s) })) });
    return [
      L.row("Inventory"),
      kpi("Total Accounts", "1", { color: C.cyan, drill: seg("All") }),
      kpi("Enabled Members", SEGMENTS["Enabled members"], { color: "#4CAF50", drill: seg("Enabled members") }),
      kpi("On-Prem Synced", SEGMENTS["Synced members"], { color: "#00B4D8", drill: seg("Synced members") }),
      kpi("Licensed Members", SEGMENTS["Licensed members"], { color: "#9C27B0", drill: seg("Licensed members") }),
      caption("members · guests", `SELECT (COUNT(*) - SUM(guest)) || ' members · ' || SUM(guest) || ' guests' AS value FROM ${ACC}`, "Members"),
      caption("disabled members", `SELECT SUM(enabled = 0) || ' disabled' AS value FROM ${ACC} WHERE guest = 0`, "Disabled members"),
      caption("cloud-only members", `SELECT (COUNT(*) - SUM(synced)) || ' cloud-only members' AS value FROM ${ACC} WHERE guest = 0`, "Cloud-only members"),
      caption("of members", `SELECT CAST(ROUND(100.0 * SUM(licensed) / NULLIF(COUNT(*), 0)) AS INTEGER) || '% of members' AS value FROM ${ACC} WHERE guest = 0`, "Licensed members"),
      L.row("Distribution"),
      donut("Account Types", `SELECT 'Members' AS label, COUNT(*) - SUM(guest) AS value FROM ${ACC} UNION ALL SELECT 'Guests', SUM(guest) FROM ${ACC}`,
        { Members: "#00B4D8", Guests: "#FF8C00" }, [["members", "Members"], ["guests", "Guests"]]),
      donut("Member State", `SELECT 'Enabled' AS label, SUM(enabled) AS value FROM ${ACC} WHERE guest = 0 UNION ALL SELECT 'Disabled', SUM(enabled = 0) FROM ${ACC} WHERE guest = 0`,
        { Enabled: "#4CAF50", Disabled: "#E02020" }, [["enabled members", "Enabled members"], ["disabled members", "Disabled members"]]),
      donut("Member Provenance", `SELECT 'On-prem Synced' AS label, SUM(synced) AS value FROM ${ACC} WHERE guest = 0 UNION ALL SELECT 'Cloud-only', SUM(synced = 0) FROM ${ACC} WHERE guest = 0`,
        { "On-prem Synced": "#00B4D8", "Cloud-only": "#7E57C2" }, [["synced members", "Synced members"], ["cloud-only members", "Cloud-only members"]]),
      L.text("Mailbox Types", "<div style=\"text-align:center;opacity:.7;padding-top:40px\">📧<br/>Mailbox-type breakdown is unavailable.<br/><small>Requires Exchange admin access (held back — BLK-24).</small></div>", { w: 6, h: 8 }),
      L.row("Hygiene (members only — guests excluded)"),
      L.text("", "Hygiene metrics count **member** accounts only (guests are excluded). “No login” means no interactive or non-interactive sign-in in the last 90 days; sub-counts split on-prem-synced vs cloud-only. Click a number to list the accounts.", { h: 2 }),
      ...hyg("No Login (90d)", "No login (90d)", "#FF8C00"),
      ...hyg("Disabled but Licensed", "Disabled but licensed", "#E02020"),
      ...hyg("Inactive & Licensed", "Inactive & licensed", "#E02020"),
      ...hyg("Enabled, No License", "Enabled, no license", "#FFC107"),
      split("No login (90d)"), split("Disabled but licensed"), split("Inactive & licensed"), split("Enabled, no license"),
      L.row("Account inventory trend"),
      L.ts("Account Inventory Trend", `SELECT CAST(strftime('%s', SnapshotDate) AS INTEGER) AS time, TotalAccounts AS "Total Accounts", EnabledMembers AS "Enabled Members", NoLoginMembers AS "No Login (90d)"
        FROM EntraAccountSnapshots WHERE ClientName = \${client:sqlstring} AND CAST(strftime('%s', SnapshotDate) AS INTEGER) >= \${__from:date:seconds} ORDER BY SnapshotDate`,
        { w: 16, h: 9, colors: { "Total Accounts": "#00B4D8", "Enabled Members": "#4CAF50", "No Login (90d)": "#FF8C00" },
          drill: [{ title: "What changed (all tracked sets)", url: L.dash("sg-changes", { since: "previous" }) }] }),
      L.table("Changes since previous snapshot", `WITH s AS (SELECT * FROM EntraAccountSnapshots WHERE ClientName = \${client:sqlstring} ORDER BY SnapshotDate DESC LIMIT 2),
          l AS (SELECT * FROM s ORDER BY SnapshotDate DESC LIMIT 1), p AS (SELECT * FROM s ORDER BY SnapshotDate ASC LIMIT 1 OFFSET 0)
        SELECT m.Metric, m.Cur AS "Latest", m.Prev AS "Previous", m.Cur - m.Prev AS "Change", m.Seg FROM (
          SELECT 1 o, 'Total Accounts' Metric, l.TotalAccounts Cur, p.TotalAccounts Prev, 'All' Seg FROM l, p
          UNION ALL SELECT 2, 'Members', l.MemberAccounts, p.MemberAccounts, 'Members' FROM l, p
          UNION ALL SELECT 3, 'Guests', l.GuestAccounts, p.GuestAccounts, 'Guests' FROM l, p
          UNION ALL SELECT 4, 'Enabled Members', l.EnabledMembers, p.EnabledMembers, 'Enabled members' FROM l, p
          UNION ALL SELECT 5, 'Disabled Members', l.DisabledMembers, p.DisabledMembers, 'Disabled members' FROM l, p
          UNION ALL SELECT 6, 'On-Prem Synced', l.SyncedMembers, p.SyncedMembers, 'Synced members' FROM l, p
          UNION ALL SELECT 7, 'Cloud-only', l.CloudMembers, p.CloudMembers, 'Cloud-only members' FROM l, p
          UNION ALL SELECT 8, 'Licensed Members', l.LicensedMembers, p.LicensedMembers, 'Licensed members' FROM l, p
          UNION ALL SELECT 9, 'No Login (90d)', l.NoLoginMembers, p.NoLoginMembers, 'No login (90d)' FROM l, p
          UNION ALL SELECT 10, 'Disabled but Licensed', l.DisabledButLicensed, p.DisabledButLicensed, 'Disabled but licensed' FROM l, p
          UNION ALL SELECT 11, 'Enabled, No License', l.EnabledNoLicense, p.EnabledNoLicense, 'Enabled, no license' FROM l, p
        ) m WHERE (SELECT COUNT(*) FROM s) = 2 ORDER BY m.o`,
        { w: 8, h: 9, filterable: false, noValue: "Collecting history — needs two daily snapshots",
          desc: "Latest vs previous daily EntraAccountSnapshots row. Snapshots hold counts only (no per-account history): click a metric to list today's accounts in that segment.",
          cols: { Metric: { width: 170, link: X.go(UID, { segment: "${__data.fields.Seg:percentencode}" }), linkTitle: "List these accounts" },
            Change: { steps: [[null, C.grey]] }, Seg: { hidden: true } } }),
      L.row("Account register"),
      L.table("Account Register (Segment = $segment)", `SELECT DisplayName AS "Name", UserPrincipalName AS "UPN", CASE guest WHEN 1 THEN 'Guest' ELSE 'Member' END AS "Type",
          CASE enabled WHEN 1 THEN 'Enabled' ELSE 'Disabled' END AS "State", CASE synced WHEN 1 THEN 'Synced' ELSE 'Cloud' END AS "Provenance",
          CASE licensed WHEN 1 THEN 'Yes' ELSE 'No' END AS "Licensed", CASE nologin WHEN 1 THEN 'Yes' ELSE 'No' END AS "No Login (90d)",
          ${X.dt("LastSignInDateTime", 10)} AS "Last Interactive", ${X.dt("LastNonInteractiveSignInDateTime", 10)} AS "Last Non-Interactive"
        FROM ${ACC} WHERE ${SEG_FILTER} ORDER BY guest, DisplayName COLLATE NOCASE`,
        { w: 24, h: 16, noValue: "No user data yet — run a Full Sync from Settings to populate the Tactical dashboard.",
          cols: { Name: { width: 200 }, UPN: { width: 300, ...X.userLink() }, State: { width: 100, badge: { Enabled: C.green, Disabled: C.red } },
            "No Login (90d)": { width: 120, badge: { Yes: C.orange } }, Type: { width: 90 }, Licensed: { width: 90 } } })
    ];
  }
};
