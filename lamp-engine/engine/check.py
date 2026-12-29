"""The report of a trial run: which public lists answered, and how many leads came out the other end.

It holds counts only, no names or numbers, so it is safe to paste anywhere.
"""
import json
from collections import Counter
from datetime import date

from .call_checks import HELD
from .score import filing_age, filing_window

RULES = {
    "no_phone": "no phone number", "toll_free": "toll-free number", "lawyer": "looks like a lawyer",
    "filing_service": "looks like a filing service", "funder": "looks like a funder",
    "extra_word": "on the extra words list", "blocked_number": "on the blocked numbers list",
    "shared_number": "number shared by too many businesses", "no_name": "no person's name",
    "too_new": "too new in business", "low_revenue": "too little revenue",
    "excluded_industry": "excluded industry", "outside_states": "outside Lamp's states",
    "government": "a government office", "excluded_state": "in a state Lamp does not call",
    "between_windows": "UCC filing between the two call windows", "filing_too_old": "UCC filing too old",
    "do_not_contact": "on the do-not-contact list",
    "do_not_call": "on the National Do Not Call Registry",
    "held_state": "held: the state needs a registration first",
    "held_dnc": "held: no current Do Not Call list for the area code",
}


def report(db, cfg, got, found, today=None):
    today = today or date.today()
    windows = (cfg.get("ucc_timing") or {}).get("windows") or []
    lines = ["Trial run. Nothing was saved or sent.", "",
             f"{'LIST':<24}{'FOUND':>8}{'HAD PHONE':>11}{'CALLABLE':>10}{'HELD':>8}"]
    for source, result in got.items():
        if isinstance(result, str):
            lines.append(f"{source:<24}did not answer ({result.removeprefix('error: ')})")
            continue
        rows = db.execute("select phone, phone_source, tier, drop_rule from businesses where source = ?", (source,)).fetchall()
        had = sum(1 for r in rows if r["phone"] and not r["phone_source"])
        good = sum(1 for r in rows if r["tier"] != "X")
        held = sum(1 for r in rows if r["drop_rule"] in HELD)
        lines.append(f"{source:<24}{len(rows):>8}{had:>11}{good:>10}{held:>8}")
    rows = db.execute("select * from businesses").fetchall()
    good = [r for r in rows if r["tier"] != "X"]
    held = [r for r in rows if r["drop_rule"] in HELD]
    lines += ["", f"Callable leads: {len(good)} of {len(rows)} businesses. "
                  f"Held, and fine otherwise: {len(held)}.", "",
              f"Look-up: tried {found['tried']}, found {found['phones_found']} phones and "
              f"{found['names_found']} names."]
    lines += [f"  {d} did not answer ({why})" for d, why in found["errors"].items()]
    if windows:
        lines += ["", "UCC leads by filing age (all, then callable):"]
        for w in windows:
            label = filing_window(int(w["from_days"]), [w])
            inside = [r for r in rows if "ucc_filing" in json.loads(r["signals"])
                      and filing_window(filing_age(r, today), [w])]
            lines.append(f"  {label}: {len(inside)}, {sum(1 for r in inside if r['tier'] != 'X')}")
    counts = {}
    for r in rows:
        if r["tier"] == "X":
            counts[r["drop_rule"]] = counts.get(r["drop_rule"], 0) + 1
    codes = Counter(r["phone"][:3] for r in rows if r["drop_rule"] == "held_dnc")
    if codes:
        lines += ["", "Area codes with the most leads waiting for a Do Not Call list:",
                  "  " + ", ".join(f"{c} ({k})" for c, k in codes.most_common(10))]
    lines += ["", "Why the rest were dropped or held:"]
    lines += [f"  {RULES.get(rule, rule)}: {k}" for rule, k in sorted(counts.items(), key=lambda x: -x[1])]
    return "\n".join(lines)
