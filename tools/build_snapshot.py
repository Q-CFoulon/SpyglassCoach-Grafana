"""Builds data/spyglass.db: a read-only, Grafana-friendly snapshot of the Spyglass Coach reports.db.

Rules follow ActiveDeviceQuery.cs in the Spyglass app:
  * Current-snapshot tables (one sync batch per client) are copied as-is.
  * Append-only history tables keep only each client's latest batch under the same name, so
    "current" queries need no MAX(SyncedAt) sub-query. Small ones also keep full history as <Table>_History.
  * Trend tables (PostureSnapshots, SecurityScores, GraphSecureScores, ...) are copied in full.
  * ActiveMachines materialises the app's active-device rule (HealthStatus='Active', LastSeen within 30 days).
  * AI conversations, provider/Key Vault config and sync delta tokens are never copied.

Usage: python build_snapshot.py [--source C:/ProgramData/SpyglassSecurityReports/reports.db] [--out ../data/spyglass.db]
"""
import argparse, datetime, os, sqlite3, sys, time

EXCLUDE = {"AiConversations", "AiMessages", "AiProviderConfigs", "KeyVaultConfigs", "SyncStates", "sqlite_sequence"}
DROP_COLUMNS = {"Clients": {"ClientId"}}
# Append-only tables: keep latest batch per client; True = also keep full history as <Table>_History.
LATEST_ONLY = {
    "SecurityAssessments": False, "ControlProfiles": True, "PolicyCompliance": True,
    "GraphSecureScoreControls": True, "GraphSecureScoreProfiles": False,
    "AttackPathChokePoints": True, "AttackPathEntityChokePoints": True, "AttackPathNodeTypes": True,
}
# Vulnerabilities holds Defender's whole CVE catalogue per client; pages only use CVEs present in the fleet.
ROW_FILTERS = {"Vulnerabilities": "ExposedMachines > 0 OR CveId IN (SELECT CveId FROM src.TvmExports)"}
STALE_DAYS = 30

# Item-level history for drill-down "what changed". The app keeps only the latest batch of these sets,
# so each refresh records them in data/history.db (one set per client per UTC day; same-day re-runs replace).
# Queries run against the new snapshot (main) and mirror SnapshotService.cs so lists reconcile with the KPIs.
TVM_ORG = ("FROM main.TvmExports t WHERE t.MachineGroups = 'UnassignedGroup' AND EXISTS "
           "(SELECT 1 FROM main.ActiveMachines a WHERE a.ClientName = t.ClientName AND a.MachineId = t.DeviceId)")
HISTORY_SETS = {
    "HistCves": ("ClientName, Day, CveId, Severity, Exploitable, NoFix, Devices, Software",
        f"""SELECT t.ClientName, :day, t.CveId, MAX(t.VulnerabilitySeverityLevel),
            MAX(t.ExploitabilityLevel IN ('ExploitIsPublic','ExploitIsVerified','ExploitIsInKit')),
            MAX(t.SecurityUpdateAvailable = 'false'), COUNT(DISTINCT t.DeviceId),
            substr(group_concat(DISTINCT t.SoftwareVendor || ' ' || t.SoftwareName), 1, 300) {TVM_ORG} GROUP BY t.ClientName, t.CveId"""),
    "HistHighRiskDevices": ("ClientName, Day, MachineId, DeviceName, OsPlatform, ExposureLevel, HealthStatus, LastSeen",
        "SELECT ClientName, :day, MachineId, ComputerDnsName, OsPlatform, ExposureLevel, HealthStatus, LastSeen FROM main.Machines WHERE RiskScore = 'High'"),
    "HistStaleDevices": ("ClientName, Day, MachineId, DeviceName, OsPlatform, HealthStatus, LastSeen",
        "SELECT ClientName, :day, MachineId, ComputerDnsName, OsPlatform, HealthStatus, LastSeen FROM main.Machines WHERE LastSeen IS NOT NULL AND LastSeen < :cutoff"),
    "HistAdminsNoMfa": ("ClientName, Day, UserPrincipalName, UserDisplayName",
        "SELECT ClientName, :day, UserPrincipalName, UserDisplayName FROM main.MfaRegistrations WHERE IsAdmin = 1 AND IsMfaRegistered = 0"),
}
# Unhealthy Defender for Cloud assessments have real history in the source DB: backfilled once, then daily.
HIST_ASSESSMENTS_COLS = "ClientName, Day, AssessmentId, DisplayName, Severity, Category, Resources"
HIST_ASSESSMENTS_SQL = """
    WITH lastOfDay AS (SELECT ClientName, substr(SyncedAt,1,10) AS Day, MAX(SyncedAt) AS SyncedAt
                       FROM src.SecurityAssessments {where} GROUP BY 1,2)
    SELECT s.ClientName, d.Day, s.AssessmentId, MAX(s.DisplayName), MAX(s.Severity), MAX(s.Category), COUNT(DISTINCT s.ResourceId)
    FROM src.SecurityAssessments s JOIN lastOfDay d ON d.ClientName = s.ClientName AND d.SyncedAt = s.SyncedAt
    WHERE s.Status = 'Unhealthy' GROUP BY s.ClientName, d.Day, s.AssessmentId"""


def record_history(con, history_path, day, source):
    """Appends today's tracked sets to history.db and copies the full history into the snapshot."""
    cutoff = con.execute("SELECT ActiveCutoff FROM SnapshotInfo").fetchone()[0]
    con.execute("ATTACH DATABASE ? AS hist", (history_path,))
    for name, (cols, _) in {**HISTORY_SETS, "HistUnhealthyAssessments": (HIST_ASSESSMENTS_COLS, None)}.items():
        con.execute(f"CREATE TABLE IF NOT EXISTS hist.{name} ({cols})")
        con.execute(f"CREATE INDEX IF NOT EXISTS hist.ix_{name} ON {name} (ClientName, Day)")
    con.execute("BEGIN")
    for name, (cols, sql) in HISTORY_SETS.items():
        con.execute(f"DELETE FROM hist.{name} WHERE Day = ?", (day,))
        con.execute(f"INSERT INTO hist.{name} ({cols}) {sql}", {"day": day, "cutoff": cutoff})
    con.execute("COMMIT")
    # Assessments: backfill every day not yet recorded (first run = full history), always refresh today.
    con.execute("ATTACH DATABASE ? AS src", (f"file:{source}?mode=ro",))
    have = con.execute("SELECT MAX(Day) FROM hist.HistUnhealthyAssessments WHERE Day < ?", (day,)).fetchone()[0]
    where = f"WHERE substr(SyncedAt,1,10) > '{have}'" if have else ""
    con.execute("BEGIN")
    con.execute("DELETE FROM hist.HistUnhealthyAssessments WHERE Day > ?", (have or "",))
    con.execute(f"INSERT INTO hist.HistUnhealthyAssessments ({HIST_ASSESSMENTS_COLS}) {HIST_ASSESSMENTS_SQL.format(where=where)}")
    con.execute("COMMIT")
    con.execute("DETACH DATABASE src")
    for name in [*HISTORY_SETS, "HistUnhealthyAssessments"]:
        con.execute(f"CREATE TABLE main.{name} AS SELECT * FROM hist.{name}")
        con.execute(f"CREATE INDEX main.ix_{name} ON {name} (ClientName, Day)")
        days = con.execute(f"SELECT COUNT(DISTINCT Day) FROM main.{name}").fetchone()[0]
        log(f"history {name:26} {days} day(s)")
    con.execute("DETACH DATABASE hist")


def log(msg):
    print(f"{time.strftime('%H:%M:%S')} {msg}", flush=True)


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", default=r"C:/ProgramData/SpyglassSecurityReports/reports.db")
    ap.add_argument("--out", default=os.path.join(here, "..", "data", "spyglass.db"))
    args = ap.parse_args()
    out = os.path.abspath(args.out)
    tmp = out + ".building"
    for p in (tmp, tmp + "-journal"):
        if os.path.exists(p):
            os.remove(p)

    con = sqlite3.connect(tmp, isolation_level=None, uri=True)
    con.execute("PRAGMA journal_mode=OFF")
    con.execute("PRAGMA synchronous=OFF")
    con.execute("ATTACH DATABASE ? AS src", (f"file:{args.source}?mode=ro",))
    # One read transaction = one consistent snapshot while the app keeps syncing (WAL readers never block writers).
    con.execute("BEGIN")
    started = datetime.datetime.now(datetime.timezone.utc)

    tables = [r[0] for r in con.execute("SELECT name FROM src.sqlite_master WHERE type='table' ORDER BY name")]
    for t in tables:
        if t in EXCLUDE:
            continue
        cols = [c[1] for c in con.execute(f'PRAGMA src.table_info("{t}")') if c[1] not in DROP_COLUMNS.get(t, set())]
        collist = ", ".join(f'"{c}"' for c in cols)
        where = ROW_FILTERS.get(t)
        if t in LATEST_ONLY and "SyncedAt" in cols:
            sel = ", ".join(f's."{c}"' for c in cols)
            con.execute(f'CREATE TEMP TABLE latest AS SELECT ClientName, MAX(SyncedAt) AS SyncedAt FROM src."{t}" GROUP BY ClientName')
            con.execute(f'CREATE TABLE main."{t}" AS SELECT {sel} FROM src."{t}" s '
                        f'JOIN temp.latest l ON l.ClientName = s.ClientName AND l.SyncedAt = s.SyncedAt')
            con.execute("DROP TABLE temp.latest")
            if LATEST_ONLY[t]:
                con.execute(f'CREATE TABLE main."{t}_History" AS SELECT {collist} FROM src."{t}"')
        else:
            con.execute(f'CREATE TABLE main."{t}" AS SELECT {collist} FROM src."{t}"' + (f" WHERE {where}" if where else ""))
        n = con.execute(f'SELECT COUNT(*) FROM main."{t}"').fetchone()[0]
        log(f"{t:34} {n:>9}")

    log("SecurityAssessmentsDaily")
    # Last batch of each day per client, aggregated: trend source instead of the 4M-row history.
    con.execute("""CREATE TABLE SecurityAssessmentsDaily AS
        WITH lastOfDay AS (SELECT ClientName, substr(SyncedAt,1,10) AS Day, MAX(SyncedAt) AS SyncedAt
                           FROM src.SecurityAssessments GROUP BY 1,2)
        SELECT s.ClientName, d.Day, s.Status, s.Severity, COUNT(*) AS Assessments
        FROM src.SecurityAssessments s JOIN lastOfDay d ON d.ClientName = s.ClientName AND d.SyncedAt = s.SyncedAt
        GROUP BY 1,2,3,4""")
    cutoff = (started - datetime.timedelta(days=STALE_DAYS)).strftime("%Y-%m-%dT%H:%M:%S")
    con.execute("CREATE TABLE ActiveMachines AS SELECT ClientName, MachineId FROM main.Machines "
                "WHERE HealthStatus = 'Active' AND LastSeen IS NOT NULL AND LastSeen >= ?", (cutoff,))
    con.execute("CREATE TABLE SnapshotInfo (BuiltAt TEXT, SourcePath TEXT, ActiveCutoff TEXT)")
    con.execute("INSERT INTO SnapshotInfo VALUES (?,?,?)", (started.strftime("%Y-%m-%dT%H:%M:%SZ"), args.source, cutoff))
    con.execute("COMMIT")
    con.execute("DETACH DATABASE src")

    record_history(con, os.path.join(os.path.dirname(out), "history.db"), started.strftime("%Y-%m-%d"), args.source)

    log("indexing")
    idx = [
        ("TvmExports", "ClientName, MachineGroups, DeviceId"), ("TvmExports", "ClientName, DeviceId"),
        ("TvmExports", "CveId"), ("Vulnerabilities", "ClientName, CveId"),
        ("Machines", "ClientName, MachineId"), ("ActiveMachines", "ClientName, MachineId"), ("SecurityAssessments", "ClientName, Status"),
        ("SignInLogs", "ClientName, CreatedDateTime"), ("DirectoryAudits", "ClientName"), ("Misconfigurations", "ClientName"),
        ("SoftwareInventory", "ClientName"), ("EmailThreats", "ClientName"), ("PostureSnapshots", "ClientName, SnapshotDate"),
        ("GraphSecureScoreControls_History", "ClientName, SyncedAt"), ("ControlProfiles_History", "ClientName, SyncedAt"),
    ]
    for t, c in idx:
        if con.execute("SELECT 1 FROM sqlite_master WHERE name=?", (t,)).fetchone():
            con.execute(f'CREATE INDEX "ix_{t}_{c.replace(", ", "_")}" ON "{t}" ({c})')
    con.execute("ANALYZE")
    con.execute("VACUUM")
    con.close()
    os.replace(tmp, out)
    log(f"done: {out} ({os.path.getsize(out) / 1e6:.0f} MB)")


if __name__ == "__main__":
    sys.exit(main())
