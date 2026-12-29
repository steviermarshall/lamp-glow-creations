"""Does a business fit a merchant cash advance, and how strongly?

Plain rules from config.json, no guessing: a business either passes the fit checks or gets tier X
(not to be called) with the reason. Those that pass get points from what was seen about them and
land in A, B or C. Every lead carries one sentence saying why.
"""
import json
import re
from datetime import date
from pathlib import Path

from . import call_checks, contact_rule

ROOT = Path(__file__).resolve().parent.parent


def months_between(start_iso, today):
    y, m, d = (int(x) for x in start_iso.split("-"))
    months = (today.year - y) * 12 + (today.month - m)
    return months - (1 if today.day < d else 0)


def filing_age(row, today):
    """Days since the UCC filing, or None when there is no filing date."""
    return (today - date.fromisoformat(row["filed_on"])).days if row["filed_on"] else None


def filing_window(age, windows):
    """The label of the window a filing falls in, or None when it is in none of them."""
    for w in windows:
        if age is not None and int(w["from_days"]) <= age <= int(w["to_days"]):
            return w.get("label") or f"{w['from_days']} to {w['to_days']} days"
    return None


def timing_problem(row, cfg, today):
    """A lead known only from a UCC filing is called in the windows config.json sets, not between."""
    windows = (cfg.get("ucc_timing") or {}).get("windows") or []
    age = filing_age(row, today)
    if not windows or age is None or set(json.loads(row["signals"])) != {"ucc_filing"}:
        return None
    if filing_window(age, windows):
        return None
    if age > max(int(w["to_days"]) for w in windows):
        return "filing_too_old", f"The UCC filing is {age} days old, past the last call window."
    later = [int(w["from_days"]) for w in windows if int(w["from_days"]) > age]
    return "between_windows", f"The UCC filing is {age} days old. It comes back at {min(later)} days."


def why_not(row, cfg, suppressed, today=None, uses=0):
    """(code, sentence) for the first check a business fails, or None when it can be called."""
    today = today or date.today()
    rules = cfg["fit"]
    name = row["name"]

    if suppressed:
        return "do_not_contact", f"{name} is on the do-not-contact list."
    broken = contact_rule.check(name, row["contact"], row["phone"],
                                max(uses, row["number_uses"] or 0), cfg.get("contact_rule"))
    if broken:
        return broken
    states = rules.get("states") or []
    if states and row["state"] not in states:
        return "outside_states", f"{row['state'] or 'Unknown state'} is outside the states Lamp funds."
    if re.match(r"(town|city|county|village|state|borough) of ", name.lower()):
        return "government", f"{name} is a government office."
    if row["state"] and row["state"] in rules.get("excluded_states", []):
        return "excluded_state", f"{row['state']} is a state Lamp does not call."
    industry = (row["industry"] or "").lower()
    for word in rules.get("excluded_industries", []):
        if word.lower() in industry:
            return "excluded_industry", f"Industry '{row['industry']}' is on the excluded list."
    months = months_between(row["started_on"], today) if row["started_on"] else None
    min_months = int(rules.get("min_months_in_business", 0))
    if months is not None and months < min_months:
        return "too_new", f"In business {max(months, 0)} months; the minimum is {min_months}."
    min_rev = int(rules.get("min_monthly_revenue", 0))
    if row["monthly_revenue"] is not None and row["monthly_revenue"] < min_rev:
        return "low_revenue", f"About ${row['monthly_revenue']:,} a month; the minimum is ${min_rev:,}."
    return timing_problem(row, cfg, today)


def judge(row, cfg, suppressed, today=None, uses=0):
    """Returns (tier, reason) for one stored business."""
    today = today or date.today()
    problem = why_not(row, cfg, suppressed, today, uses)
    if problem:
        return "X", problem[1]
    months = months_between(row["started_on"], today) if row["started_on"] else None
    min_months = int(cfg["fit"].get("min_months_in_business", 0))

    points, why = 0, []
    weights = cfg["score"]["signal_points"]
    for sig in json.loads(row["signals"]):
        p = int(weights.get(sig, 0))
        if p:
            points += p
            age = filing_age(row, today) if sig == "ucc_filing" else None
            why.append("UCC filing" + (f" {age} days ago" if age is not None else "")
                       if sig == "ucc_filing" else sig.replace("_", " "))
    if months is not None and months >= 2 * max(min_months, 1):
        points += 1
        why.append(f"{months // 12} years in business" if months >= 24 else f"{months} months in business")
    if row["monthly_revenue"] is not None:
        points += 1
        why.append(f"about ${row['monthly_revenue']:,} a month")
    if row["email"]:
        points += 1
        why.append("has an email")

    tiers = cfg["score"]["tiers"]
    tier = "A" if points >= int(tiers["A"]) else "B" if points >= int(tiers["B"]) else "C"
    detail = ", ".join(why) if why else "fits the basic checks only"
    return tier, f"Tier {tier}: {detail}."


def score_all(db, cfg, today=None):
    """Scores every stored business not yet handed to a rep. Returns counts per tier."""
    from .store import is_suppressed
    counts = {"A": 0, "B": 0, "C": 0, "X": 0}
    shared = dict(db.execute(
        "select phone, count(*) from businesses where phone is not null group by phone").fetchall())
    rows = db.execute("select * from businesses where pushed_on is null").fetchall()
    day = today or date.today()
    folder = ROOT / (cfg.get("do_not_call_folder") or call_checks.FOLDER)
    registry = call_checks.DoNotCall(folder, {r["phone"] for r in rows if r["phone"]}, day)
    for row in rows:
        blocked = is_suppressed(db, row)
        uses = shared.get(row["phone"], 0)
        problem = why_not(row, cfg, blocked, today, uses)
        problem = problem or call_checks.state_problem(row["state"], cfg) or registry.problem(row["phone"])
        tier, reason = ("X", problem[1]) if problem else judge(row, cfg, blocked, today, uses)
        db.execute("update businesses set tier = ?, reason = ?, drop_rule = ?, call_by = ? where id = ?",
                   (tier, reason, problem[0] if problem else None,
                    None if problem else registry.call_by(row["phone"]), row["id"]))
        counts[tier] += 1
    return counts
