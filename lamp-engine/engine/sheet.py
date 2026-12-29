"""A call sheet as CSV: today's A and B leads not yet handed out, best first."""
import csv
import json

COLUMNS = ["tier", "name", "phone", "ask_for", "call_by", "email", "city", "state", "industry", "reason", "signals", "first_found"]


def write(db, path):
    rows = db.execute(
        """select * from businesses where pushed_on is null and tier in ('A','B')
           order by tier, first_found, id"""
    ).fetchall()
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(COLUMNS)
        for r in rows:
            w.writerow([
                r["tier"], r["name"], fmt_phone(r["phone"]), r["contact"] or "", r["call_by"] or "",
                r["email"] or "", r["city"] or "",
                r["state"] or "", r["industry"] or "", r["reason"] or "",
                "; ".join(json.loads(r["signals"])), r["first_found"],
            ])
    return len(rows)


def write_drops(db, path):
    """Every lead that is not to be called and the rule that dropped it. Returns counts per rule."""
    rows = db.execute(
        "select * from businesses where pushed_on is null and tier = 'X' order by drop_rule, id").fetchall()
    counts = {}
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["rule", "why", "name", "phone", "ask_for", "city", "state", "source", "first_found"])
        for r in rows:
            counts[r["drop_rule"]] = counts.get(r["drop_rule"], 0) + 1
            w.writerow([r["drop_rule"], r["reason"], r["name"], fmt_phone(r["phone"]), r["contact"] or "",
                        r["city"] or "", r["state"] or "", r["source"], r["first_found"]])
    return counts


def fmt_phone(p):
    return f"({p[:3]}) {p[3:6]}-{p[6:]}" if p and len(p) == 10 else (p or "")
