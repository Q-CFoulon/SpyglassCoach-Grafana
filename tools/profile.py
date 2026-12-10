import sqlite3
con = sqlite3.connect("file:C:/ProgramData/SpyglassSecurityReports/reports.db?mode=ro", uri=True, timeout=60)
out = open(r"C:\Apps\SpyglassCoach-Grafana\tools\batches.txt", "w")
for (t,) in con.execute("select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name"):
    cols = [c[1] for c in con.execute(f'pragma table_info("{t}")')]
    n = con.execute(f'select count(*) from "{t}"').fetchone()[0]
    b = ""
    if "ClientName" in cols and "SyncedAt" in cols and n:
        r = con.execute(f'select count(distinct ClientName||SyncedAt), min(SyncedAt), max(SyncedAt), count(distinct ClientName) from "{t}"').fetchone()
        b = f"batches={r[0]} clients={r[3]} {r[1]} .. {r[2]}"
    elif "ClientName" in cols and n:
        b = "clients=%d" % con.execute(f'select count(distinct ClientName) from "{t}"').fetchone()[0]
    out.write(f"{t:34} {n:>9} {b}\n")
out.close()
