"""Builds the dashboard inventory: every Spyglass Coach nav page, the data it needs, data availability per client,
an assessed conversion approach, and current build status. Output: INVENTORY.md + tools/inventory.csv.

Usage: python tools/inventory.py
"""
import csv, glob, json, os, re, sqlite3, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = r"C:\Apps\_src\SpyglassCoachDashboard\src\SpyglassSecurityReports"
SECTIONS = {"coach": "Spyglass Coach", "azure": "Azure Cloud", "reports": "CISO Reports", "vuln": "Vulnerability",
            "tactical": "Tactical", "saw": "SAW Workshop", "presentations": "Presentations", "system": "System"}
NAV_SECTION = {"sync-log": "system", "settings": "system"}
TOOL_MARKERS = {
    "form": r"<EditForm",
    "AI": r"@inject\s+\w*(Ai|Copilot|Advisor|Assistant)\w*|AiChatService",
    "deck/doc export": r"PresentationML|DocumentFormat\.OpenXml|\.pptx|DeckService|DeckGenerat|PptxService",
    "external web": r"@inject\s+IHttpClientFactory",
    "writes data": r"SaveChangesAsync|OnClick=\"Save|\bSave\w*Async\(|Delete\w*Async\(|Upload\w*Async\(",
}


def razor_files():
    m = {}
    for f in glob.glob(os.path.join(APP, "Components", "**", "*.razor"), recursive=True):
        txt = open(f, encoding="utf-8", errors="ignore").read()
        r = re.search(r'^@page "([^"]+)"', txt, re.M)
        if r:
            m[r.group(1).strip("/")] = (f, txt)
    return m


def service_text(txt):
    """Text of injected service classes (one level), so tables read through services are counted."""
    out = ""
    for svc in set(re.findall(r"@inject\s+(\w+)", txt)):
        for f in glob.glob(os.path.join(APP, "Services", "**", svc + ".cs"), recursive=True):
            out += open(f, encoding="utf-8", errors="ignore").read()
    return out


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    snap = sorted(glob.glob(os.path.join(ROOT, "data", "spyglass-*.db")))[-1]
    con = sqlite3.connect(f"file:{snap}?mode=ro", uri=True)
    tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    clients = [r[0] for r in con.execute("SELECT Name FROM Clients ORDER BY Name")]
    rows = {}
    for t in tables:
        cols = [c[1] for c in con.execute(f'PRAGMA table_info("{t}")')]
        if "ClientName" in cols:
            rows[t] = dict(con.execute(f'SELECT ClientName, COUNT(*) FROM "{t}" GROUP BY ClientName').fetchall())
        else:
            rows[t] = {"*": con.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0]}

    routes = [l.split()[1] for l in open(os.path.join(ROOT, "tools", "routes.txt"), encoding="utf-16" if open(os.path.join(ROOT, "tools", "routes.txt"), "rb").read(2) == b"\xff\xfe" else "utf-8") if l.strip()]
    if "coach/overview" not in routes:
        routes.insert(0, "coach/overview")
    pages = razor_files()

    specs = {}
    for f in glob.glob(os.path.join(ROOT, "specs", "*", "*.cjs")):
        txt = open(f, encoding="utf-8").read()
        r = re.search(r'route:\s*"([^"]+)"', txt)
        if r:
            specs[r.group(1).strip("/")] = (os.path.relpath(f, ROOT), len(re.findall(r"L\.(stat|gauge|table|bar|pie|ts|bargauge|text)\(", txt)), "drill" in txt or "link:" in txt)

    # Drill-down coverage measured on the built dashboards (node tools\drill_audit.cjs writes drill-audit.json).
    audit_path = os.path.join(ROOT, "tools", "drill-audit.json")
    audit = {a["uid"]: a for a in json.load(open(audit_path, encoding="utf-8"))} if os.path.exists(audit_path) else {}

    out = []
    for route in routes:
        sec = NAV_SECTION.get(route, route.split("/")[0])
        f, txt = pages.get(route, (None, ""))
        code = txt + service_text(txt)
        used = sorted(t for t in tables if re.search(rf"\b(db|Db|_db|context|ctx)\.{t}\b", code))
        markers = [k for k, pat in TOOL_MARKERS.items() if re.search(pat, txt)]
        data_tables = [t for t in used if t != "Clients"]
        avail = {c: sum(rows.get(t, {}).get(c, 0) for t in data_tables) for c in clients}
        empty_tables = [t for t in data_tables if sum(v for v in rows.get(t, {}).values()) == 0]
        used = data_tables
        spec = specs.get(route)
        # Assessment
        if not f:
            approach = "Not found in source"
        elif markers and not used:
            approach = "Issue: interactive tool (no data view)"
        elif markers and ("AI" in markers or "deck/doc export" in markers or "external web" in markers):
            approach = "Partial: dashboard of the data + issue for the tool"
        elif markers:
            approach = "Dashboard + issue for edit/write actions"
        elif used and len(empty_tables) == len(used):
            approach = "Dashboard (schema only, no data synced yet)"
        elif used:
            approach = "Dashboard"
        else:
            approach = "Review (no tables detected)"
        clients_with = [c for c in clients if avail[c] > 0]
        out.append({
            "section": SECTIONS.get(sec, sec), "route": "/" + route, "razor": os.path.relpath(f, APP) if f else "",
            "lines": txt.count("\n"), "tables": ", ".join(used), "empty tables": ", ".join(empty_tables),
            "clients with data": f"{len(clients_with)}/{len(clients)}", "interactive": ", ".join(markers),
            "approach": approach, "spec": spec[0] if spec else "", "panels": spec[1] if spec else "",
            "drill-down": drill_summary(audit.get("sg-" + route.replace("/", "-")), spec),
            "status": "built" if spec else "pending",
        })

    with open(os.path.join(ROOT, "tools", "inventory.csv"), "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(out[0]))
        w.writeheader()
        w.writerows(out)
    json.dump(out, open(os.path.join(ROOT, "tools", "inventory.json"), "w", encoding="utf-8"), indent=1)
    write_markdown(out, clients)
    from collections import Counter
    print(len(out), "pages")
    print(Counter(r["approach"] for r in out))
    print(Counter(r["status"] for r in out))


def drill_summary(a, spec):
    """KPI/chart click-through and entity-linked tables, e.g. "9/9 KPI · 2/2 tbl · why"."""
    if not spec:
        return ""
    if not a:
        return "not built yet" if spec[2] else "no"
    s = f"{a['kpisDrilled']}/{a['kpis']} KPI · {a['tablesLinked']}/{a['tables']} tbl"
    if a["whyChanged"]:
        s += " · why"
    if a["broken"]:
        s += " · BROKEN " + ",".join(a["broken"])
    if not a.get("uploaded"):
        s += " · not uploaded"
    return s


def write_markdown(out, clients):
    from collections import Counter, defaultdict
    by_sec = defaultdict(list)
    for r in out:
        by_sec[r["section"]].append(r)
    built = sum(r["status"] == "built" for r in out)
    lines = [open(os.path.join(ROOT, "tools", "inventory-header.md"), encoding="utf-8").read().rstrip(), "",
             "## Inventory (generated by `python tools\\inventory.py`)", "",
             f"{len(out)} app pages · {built} built · {len(out) - built} pending · clients in data: {', '.join(clients)}", "",
             "| Approach | Pages |", "|---|---:|"]
    lines += [f"| {k} | {v} |" for k, v in Counter(r["approach"] for r in out).most_common()]
    for sec, rs in by_sec.items():
        b = sum(r["status"] == "built" for r in rs)
        lines += ["", f"### {sec} ({b}/{len(rs)} built)", "",
                  "| Page | Data (tables) | Clients with data | Approach | Status | Drill-down |", "|---|---|:-:|---|---|:-:|"]
        for r in rs:
            tables = r["tables"] or "—"
            if r["empty tables"]:
                tables += f" *(empty: {r['empty tables']})*"
            status = f"built ({r['panels']} panels)" if r["status"] == "built" else "pending"
            lines.append(f"| `{r['route']}` | {tables} | {r['clients with data']} | {r['approach']} | {status} | {r['drill-down'] or '—'} |")
    open(os.path.join(ROOT, "INVENTORY.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
