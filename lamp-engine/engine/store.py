"""The lead store: one SQLite file. Every business once, with what was seen about it."""
import json
import sqlite3
from datetime import date

from .normalize import is_person

SCHEMA = """
create table if not exists businesses (
  id integer primary key,
  dedupe_key text unique not null,
  source text not null,
  source_key text not null,
  name text not null,
  phone text,
  email text,
  city text,
  state text,
  industry text,
  started_on text,
  monthly_revenue integer,
  signals text not null default '[]',
  first_found text not null,
  tier text,
  reason text,
  pushed_on text,
  rep_slug text
);
create table if not exists suppressed (
  value text primary key,
  why text,
  added_on text not null
);
"""


# Added after the first version. connect() adds them to a store that was made before.
ADDED = {
    "contact": "text",        # the person to ask for
    "filed_on": "text",       # the UCC filing date, when there is one
    "number_uses": "integer", # how many different businesses the public list shows on this number
    "phone_source": "text",   # where a looked-up number came from; empty when the list had it
    "looked_up_on": "text",   # last time the free look-up tried this business
    "drop_rule": "text",      # which check a tier X lead failed
    "call_by": "text",        # the last day its Do Not Call check is good for
}


def connect(path):
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.executescript(SCHEMA)
    have = {r["name"] for r in db.execute("pragma table_info(businesses)")}
    for column, kind in ADDED.items():
        if column not in have:
            db.execute(f"alter table businesses add column {column} {kind}")
    return db


def upsert(db, rec, today=None):
    """Adds a business or merges a new sighting into the one already stored.

    Fills blanks from the new record and adds its signals; never overwrites a value already kept.
    Returns "new" or "merged".
    """
    today = today or date.today().isoformat()
    row = db.execute("select * from businesses where dedupe_key = ?", (rec["dedupe_key"],)).fetchone()
    if row is None:
        db.execute(
            """insert into businesses (dedupe_key, source, source_key, name, phone, email, city,
               state, industry, started_on, monthly_revenue, signals, first_found,
               contact, filed_on, number_uses)
               values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (rec["dedupe_key"], rec["source"], rec["source_key"], rec["name"], rec.get("phone"),
             rec.get("email"), rec.get("city"), rec.get("state"), rec.get("industry"),
             rec.get("started_on"), rec.get("monthly_revenue"),
             json.dumps(sorted(set(rec.get("signals") or []))), today,
             rec.get("contact"), rec.get("filed_on"), rec.get("number_uses")),
        )
        return "new"
    fields = ["phone", "email", "city", "industry", "started_on", "monthly_revenue", "contact"]
    updates = {f: rec.get(f) for f in fields if row[f] in (None, "") and rec.get(f) not in (None, "")}
    if is_person(rec.get("contact")) and not is_person(row["contact"]):
        updates["contact"] = rec["contact"]  # a real name beats "NONE" or a company in that box
    if (rec.get("filed_on") or "") > (row["filed_on"] or ""):
        updates["filed_on"] = rec["filed_on"]  # the newest filing sets the call window
    if rec.get("number_uses") and rec.get("phone") == (row["phone"] or rec.get("phone")):
        updates["number_uses"] = max(rec["number_uses"], row["number_uses"] or 0)
    signals = sorted(set(json.loads(row["signals"])) | set(rec.get("signals") or []))
    updates["signals"] = json.dumps(signals)
    sets = ", ".join(f"{k} = ?" for k in updates)
    db.execute(f"update businesses set {sets} where id = ?", (*updates.values(), row["id"]))
    return "merged"


def suppress(db, value, why, today=None):
    """Adds a phone (ten digits), an email, or a name key to the do-not-contact list."""
    db.execute(
        "insert or ignore into suppressed (value, why, added_on) values (?,?,?)",
        (value, why, today or date.today().isoformat()),
    )


def is_suppressed(db, row):
    from .normalize import name_key
    keys = [k for k in (row["phone"], row["email"], name_key(row["name"])) if k]
    if not keys:
        return False
    marks = ",".join("?" * len(keys))
    return db.execute(f"select 1 from suppressed where value in ({marks})", keys).fetchone() is not None
