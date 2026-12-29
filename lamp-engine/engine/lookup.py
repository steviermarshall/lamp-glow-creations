"""A free look-up for a missing phone number or person's name.

UCC filings name the business and rarely give a phone. Many of those businesses are also in a free
public directory that does: the federal trucking list, a state contractor list, the national health
provider registry. This asks each directory in config.json's "lookups" for the business by name.

It is careful on purpose, because a wrong number is worse than none:
- the cleaned name must match exactly and the state must be the same
- when we know the city and a match is in that city, only matches in that city count
- a one-word name must match on the city too
- if what is left shows more than one number, nothing is taken

It never costs money and never replaces a number that passes the rule. Each business is tried once,
then again after "retry_days".
"""
import time
import urllib.parse
from datetime import date, timedelta

from . import contact_rule, normalize as n
from .sources import open_data

# What a look-up could fix. A lawyer's or funder's name on the lead is not one of them.
FIXABLE = ("no_phone", "no_name", "toll_free", "blocked_number", "shared_number")
NPI_URL = "https://npiregistry.cms.hhs.gov/api/"


def search_open_data(directory, name, state, fetch):
    """Rows whose name holds every word of this business's name, as {name, phone, contact, city, state}."""
    cols = directory["columns"]
    words = [w for w in n.name_key(name).split() if len(w) > 1 and w != "and"][:5]
    if not words:
        return []
    # the words hold only letters and digits, so they are safe inside the query
    where = [f"upper({cols['name']}) like '%{w.upper()}%'" for w in words]
    if cols.get("state"):
        where.append(f"{cols['state']} = '{state}'")
    if directory.get("where"):
        where.append(f"({directory['where']})")
    found = open_data.pages(directory["url"], {"$where": " and ".join(where), "$order": ":id"}, 200,
                            open_data.headers_for(directory), fetch)

    def get(row, field):
        col = cols.get(field)
        if isinstance(col, list):
            return " ".join(str(row[c]) for c in col if row.get(c))
        return row.get(col) if col else None

    return [{"name": get(r, "name"), "phone": n.phone(get(r, "phone")), "contact": n.contact(get(r, "contact")),
             "city": n.clean(get(r, "city")), "state": n.state(get(r, "state")) or n.state(directory.get("state"))}
            for r in found]


def search_npi(directory, name, state, fetch):
    """The national registry of health providers: doctors, dentists, clinics, labs, home care."""
    words = n.name_key(name)
    if len(words) < 3:
        return []
    query = {"version": "2.1", "enumeration_type": "NPI-2", "organization_name": words + "*",
             "state": state, "limit": 50}
    answer = fetch(directory.get("url", NPI_URL) + "?" + urllib.parse.urlencode(query),
                   {"Accept": "application/json", "User-Agent": "lamp-engine"})
    out = []
    for r in answer.get("results") or []:
        basic = r.get("basic") or {}
        place = next((a for a in r.get("addresses") or [] if a.get("address_purpose") == "LOCATION"), {})
        person = " ".join(filter(None, (basic.get("authorized_official_first_name"),
                                        basic.get("authorized_official_last_name"))))
        out.append({"name": basic.get("organization_name"), "contact": n.contact(person),
                    "phone": n.phone(basic.get("authorized_official_telephone_number")) or n.phone(place.get("telephone_number")),
                    "city": n.clean(place.get("city")), "state": n.state(place.get("state"))})
    return out


SEARCH = {"open_data": search_open_data, "npi": search_npi}


def pick(row, matches, rules=None):
    """{"phone": ..., "contact": ...} the matches agree on. Empty when they don't, or are not surely it."""
    key = n.name_key(row["name"])
    same = [m for m in matches if n.name_key(m["name"]) == key and m["state"] == row["state"]]
    city = (row["city"] or "").lower()
    here = [m for m in same if city and (m["city"] or "").lower() == city]
    if here:
        same = here
    elif " " not in key:
        return {}
    usable = [m for m in same
              if m["phone"] and contact_rule.check(m["name"], m["contact"], m["phone"], 0,
                                                   {**(rules or {}), "need_contact_name": False}) is None]
    phones = {m["phone"] for m in usable}
    if len(phones) > 1:
        return {}
    people = [m["contact"] for m in (usable or same) if n.is_person(m["contact"])]
    out = {}
    if phones:
        out["phone"] = phones.pop()
    if people and len({p.lower() for p in people}) == 1:
        out["contact"] = people[0]
    return out


def run(db, cfg, today=None, fetch=None, sleep=time.sleep):
    """Tries the businesses a look-up could fix. Returns what each directory gave."""
    fetch = fetch or open_data.fetch
    today = today or date.today()
    settings = cfg.get("lookup_settings") or {}
    directories = [d for d in cfg.get("lookups", []) if not d.get("off")]
    out = {"tried": 0, "phones_found": 0, "names_found": 0, "by_directory": {}, "errors": {}}
    if not directories:
        return out
    again = (today - timedelta(days=int(settings.get("retry_days", 30)))).isoformat()
    marks = ",".join("?" * len(FIXABLE))
    rows = db.execute(
        f"""select * from businesses where pushed_on is null and state is not null
            and drop_rule in ({marks}) and (looked_up_on is null or looked_up_on <= ?)
            order by (looked_up_on is not null), id limit ?""",
        (*FIXABLE, again, int(settings.get("max_per_run", 400)))).fetchall()
    rules = cfg.get("contact_rule")
    for row in rows:
        need_phone = row["drop_rule"] != "no_name"
        need_name = not n.is_person(row["contact"])
        got, complete = {}, True
        for d in directories:
            if d["source"] in out["errors"] or (d.get("states") and row["state"] not in d["states"]):
                complete = complete and d["source"] not in out["errors"]
                continue
            if not ((need_phone and "phone" not in got) or (need_name and "contact" not in got)):
                break
            try:
                found = pick(row, SEARCH[d["type"]](d, row["name"], row["state"], fetch), rules)
                if "phone" in found and d.get("shared_phone_check"):
                    number = {d["columns"]["phone"]: found["phone"]}
                    open_data.count_shared_phones([number], d, open_data.headers_for(d), fetch)
                    found["number_uses"] = number["_number_uses"]
            except Exception as e:  # one directory being down must not stop the others
                out["errors"][d["source"]] = str(e)
                complete = False
                continue
            sleep(float(settings.get("pause_seconds", 0.3)))
            if need_phone and "phone" in found and "phone" not in got:
                got.update(phone=found["phone"], phone_source=d["source"], number_uses=found.get("number_uses"))
            if need_name and "contact" in found and "contact" not in got:
                got["contact"] = found["contact"]
            if found:
                out["by_directory"][d["source"]] = out["by_directory"].get(d["source"], 0) + 1
        out["tried"] += 1
        out["phones_found"] += "phone" in got
        out["names_found"] += "contact" in got
        changes = dict(got)
        if complete:
            changes["looked_up_on"] = today.isoformat()
        if changes:
            sets = ", ".join(f"{k} = ?" for k in changes)
            db.execute(f"update businesses set {sets} where id = ?", (*changes.values(), row["id"]))
    db.commit()
    return out
