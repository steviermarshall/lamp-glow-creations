"""A public open-data dataset (the Socrata kind many states and cities run, ending in
/resource/<id>.json). config.json gives the address, the date column, and which days to read.

Which days, one of:
  "days_back": 14                       the last 14 days
  "windows": [{"from_days": 0, "to_days": 30}, {"from_days": 60, "to_days": 120}]
                                        only those ages, an equal share of max_rows each. Days in the
                                        future are negative: -730 to -700 is 700 to 730 days ahead.
Also:
  "where"               extra conditions in the dataset's own query language
  "date_format"         when dates are kept as text, such as %Y%m%d or %m/%d/%Y
  "parties"             a second dataset holding the businesses, matched on one shared column
  "shared_phone_check"  ask the list how many different businesses use each number we found
  "number_columns"      columns the dataset keeps as numbers, so they are asked for without quotes

Public datasets limit callers without an app token. If a city or state gives Lamp one, put it in
the environment variable named by "token_env" (never in config.json).
"""
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import timedelta
from itertools import chain, zip_longest

from .. import normalize as n

PAGE = 1000
BATCH = 50
PAUSE = 0.3  # seconds between small questions, so a public site is not flooded
WAITS = (5, 20, 60)  # seconds to wait when a public site says "too many requests"


def fetch(url, headers):
    req = urllib.request.Request(url, headers=headers)
    for wait in (*WAITS, None):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503) or wait is None:
                raise
            time.sleep(wait)


def headers_for(spec):
    headers = {"Accept": "application/json", "User-Agent": "lamp-engine"}
    token = os.environ.get(spec.get("token_env") or "")
    if token:
        headers["X-App-Token"] = token
    return headers


def quote(value):
    return "'" + str(value).replace("'", "''") + "'"


def pages(url, query, limit, headers, fetch):
    out, offset = [], 0
    while len(out) < limit:
        page = fetch(url + "?" + urllib.parse.urlencode({"$limit": PAGE, "$offset": offset, **query}), headers)
        if not page:
            break
        out.extend(page)
        if len(page) < PAGE:
            break
        offset += PAGE
    return out[:limit]


def date_condition(column, fmt, today, from_days, to_days):
    """Rows dated between to_days ago and from_days ago, both days included."""
    first = today - timedelta(days=to_days)
    if from_days is None:  # open-ended: also takes a date the city typed ahead of today
        return f"{column} >= {quote(first.strftime(fmt or '%Y-%m-%d'))}"
    last = today - timedelta(days=from_days)
    if fmt and not fmt.startswith("%Y"):  # text such as 12/31/2026 does not sort by date: name each day
        days = [(first + timedelta(days=i)).strftime(fmt) for i in range((last - first).days + 1)]
        return f"{column} in ({', '.join(quote(d) for d in days)})"
    fmt = fmt or "%Y-%m-%d"
    after = last + timedelta(days=1)
    return f"{column} >= {quote(first.strftime(fmt))} and {column} < {quote(after.strftime(fmt))}"


def with_parties(filings, spec, headers, fetch):
    """The businesses named on each filing, read from the second dataset."""
    p = spec["parties"]
    by_key = {str(f[p["on"]]): f for f in filings if f.get(p["on"])}
    keys, out = list(by_key), []
    for i in range(0, len(keys), BATCH):
        where = f"{p['on']} in ({', '.join(quote(k) for k in keys[i:i + BATCH])})"
        if p.get("where"):
            where += f" and ({p['where']})"
        for row in pages(p["url"], {"$where": where, "$order": ":id"}, 20 * BATCH, headers, fetch):
            out.append({**by_key.get(str(row.get(p["on"])), {}), **row})
    order = {k: i for i, k in enumerate(keys)}
    return sorted(out, key=lambda r: order.get(str(r.get(p["on"])), 0))


def count_shared_phones(found, spec, headers, fetch):
    """Writes on each row how many different businesses the whole list shows on its number."""
    phone_col, name_col = spec["columns"]["phone"], spec["columns"]["name"]
    q = str if phone_col in spec.get("number_columns", []) else quote
    phones = sorted({str(r[phone_col]) for r in found if n.phone(r.get(phone_col))})
    names = {}
    for i in range(0, len(phones), BATCH):
        # a plain read on purpose: asking the trucking list to group them took over a minute
        query = {"$select": f"{phone_col}, {name_col}", "$order": ":id",
                 "$where": f"{phone_col} in ({', '.join(q(p) for p in phones[i:i + BATCH])})"}
        time.sleep(PAUSE)
        for r in pages(spec["url"], query, 20 * PAGE, headers, fetch):
            names.setdefault(n.phone(r.get(phone_col)), set()).add(n.name_key(r.get(name_col)))
    for r in found:
        r["_number_uses"] = len(names.get(n.phone(r.get(phone_col)), ())) or None


def rows(spec, today, fetch=fetch):
    headers = headers_for(spec)
    limit = int(spec.get("max_rows", 5000))
    column = spec.get("date_column")
    fmt = spec.get("date_format")
    sortable = not fmt or fmt.startswith("%Y")
    windows = (spec.get("windows") if column else None) or [
        {"from_days": None if sortable else 0, "to_days": int(spec.get("days_back", 14))}]
    share, reads = -(-limit // len(windows)), []
    for w in windows:
        parts = []
        if column:
            parts.append(date_condition(column, fmt, today, w["from_days"], int(w["to_days"])))
        if spec.get("where"):
            parts.append(f"({spec['where']})")
        query = {"$order": f"{column} desc, :id" if column else ":id"}
        if parts:
            query["$where"] = " and ".join(parts)
        got = pages(spec["url"], query, share, headers, fetch)
        reads.append(with_parties(got, spec, headers, fetch) if spec.get("parties") else got)
    # one from each window in turn, so neither window crowds out the other on the call sheet
    out = [r for r in chain.from_iterable(zip_longest(*reads)) if r is not None]
    if spec.get("shared_phone_check") and out:
        count_shared_phones(out, spec, headers, fetch)
    return out
