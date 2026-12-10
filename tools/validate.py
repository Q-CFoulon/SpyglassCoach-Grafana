"""Runs every panel query in out/*.json against data/spyglass.db for every client.

Usage: python tools/validate.py [--only <uid-substring>] [--verbose] [--var name=value ...]
Exit code 1 when any query fails. Empty results are reported, not failures (some clients lack data).
"""
import argparse, glob, json, os, re, sqlite3, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def render(sql, client, variables=None, window_days=180):
    lit = "'" + client.replace("'", "''") + "'"
    sql = sql.replace("${client:sqlstring}", lit).replace("${client}", client).replace("$client", client)
    for name, value in (variables or {}).items():
        v = str(value)
        sql = sql.replace("${%s:sqlstring}" % name, "'" + v.replace("'", "''") + "'").replace("${%s}" % name, v).replace("$" + name, v)
    now = int(time.time())
    sql = sql.replace("${__from:date:seconds}", str(now - window_days * 86400)).replace("${__to:date:seconds}", str(now))
    sql = re.sub(r"\$\{__\w+(:[\w:]+)?\}", str(now), sql)
    return sql


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--verbose", action="store_true")
    ap.add_argument("--db", default="")
    ap.add_argument("--out", default="out")
    ap.add_argument("--var", action="append", default=[], help="name=value override, e.g. --var assessment=<id> to test a drill-down state")
    a = ap.parse_args()
    dbpath = a.db or sorted(glob.glob(os.path.join(ROOT, "data", "spyglass-*.db")))[-1]
    con = sqlite3.connect(f"file:{dbpath}?mode=ro", uri=True)
    clients = [r[0] for r in con.execute("SELECT Name FROM Clients ORDER BY Name")]
    failures = 0
    total = 0
    for path in sorted(glob.glob(os.path.join(ROOT, a.out, "*.json"))):
        if path.endswith("_index.json") or a.only not in os.path.basename(path):
            continue
        db = json.load(open(path, encoding="utf-8"))
        variables = {v["name"]: (v.get("current") or {}).get("value", v.get("query", "")) for v in db.get("templating", {}).get("list", []) if v.get("name") != "client"}
        variables.update(dict(kv.split("=", 1) for kv in a.var))
        m = re.match(r"now-(\d+)([dhwM])", str(db.get("time", {}).get("from", "now-180d")))
        window_days = int(m.group(1)) * {"d": 1, "h": 1 / 24, "w": 7, "M": 30}[m.group(2)] if m else 180
        problems = []
        for p in db.get("panels", []):
            for t in p.get("targets", []):
                sql = t.get("queryText")
                if not sql:
                    continue
                total += 1
                rows = []
                for c in clients:
                    t0 = time.time()
                    try:
                        rendered = render(sql, c, variables, window_days)
                        if re.search(r"\$[A-Za-z_{]", rendered):
                            raise ValueError("unresolved $macro (the SQLite plugin treats it as a named parameter)")
                        cur = con.execute(rendered)
                        data = cur.fetchmany(5000)
                        cols = [d[0] for d in cur.description or []]
                        if t.get("queryType") == "time series" and "time" not in cols:
                            problems.append(f"  ! {p['title']}: time series without a `time` column")
                        rows.append(f"{c}={len(data)}{'+' if len(data) == 5000 else ''}")
                        ms = (time.time() - t0) * 1000
                        if ms > 3000:
                            problems.append(f"  ~ {p['title']}: slow ({ms:.0f} ms for {c})")
                    except Exception as e:
                        failures += 1
                        problems.append(f"  X {p['title']} [{c}]: {e}")
                        break
                if a.verbose:
                    problems.append(f"    {p['title']}: {', '.join(rows)}")
                elif rows and all(r.split('=')[1] == '0' for r in rows):
                    problems.append(f"  - {p['title']}: empty for all clients")
        status = "FAIL" if any(x.startswith("  X") for x in problems) else "ok"
        print(f"{status:4} {db['uid']}  {db['title']}")
        for x in problems:
            print(x)
    print(f"\n{total} queries, {failures} failures")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
