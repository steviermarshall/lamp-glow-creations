"""The last two checks before a lead may reach a rep: state registration and Do Not Call.

State registration. Some states make a commercial financing broker register before working with
businesses there. config.json lists them under "register_first" with Lamp's registration number.
While a state's number is empty, its leads are held.

National Do Not Call Registry. The seller downloads the Full List for each area code it calls from
telemarketing.donotcall.gov and puts it in a folder named for the day it was downloaded:

  data/do-not-call/2026-12-29/<any file name>.txt or .zip

A listed number is dropped. When there is no list for a number's area code, or the newest one is
more than 31 days old, the lead is held. Nothing here can be switched off.

A dropped lead stays out. A held lead is checked again on every run and comes back by itself.
Lamp's own do-not-contact list is separate and works as before.
"""
import re
import zipfile
from datetime import date, timedelta
from io import TextIOWrapper
from pathlib import Path

FOLDER = "data/do-not-call"
MAX_AGE_DAYS = 31  # the registry's own rule: no call on a list older than this
REGISTER_FIRST = {"CT": "", "VA": ""}  # used when config.json does not say
FULL_LIST_LINE = re.compile(r"(\d{3}),(\d{7})")
HELD = ("held_state", "held_dnc")


def state_problem(state, cfg):
    """(code, sentence) when the state needs a registration that config.json does not have."""
    needed = {**REGISTER_FIRST, **(cfg.get("register_first") or {})}
    if state in needed and not str(needed[state] or "").strip():
        return "held_state", (f"Held: {state} needs a broker registration first, and config.json has no "
                              f"registration number for it.")
    return None


def _lines(path):
    """The text lines of a downloaded list, zipped or not."""
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            for name in z.namelist():
                with z.open(name) as f:
                    yield from TextIOWrapper(f, encoding="ascii")
    else:
        with open(path, encoding="ascii") as f:
            yield from f


def read_list(path, wanted):
    """(area codes in the file, wanted numbers found in it). Raises ValueError if it is not a Full List."""
    codes, listed = set(), set()
    for i, line in enumerate(_lines(path), start=1):
        line = line.strip()
        if not line:
            continue
        m = FULL_LIST_LINE.fullmatch(line)
        if not m:
            raise ValueError(f"line {i} is not an area code, a comma and seven digits. Download the Full "
                             f"List as flat text, not the Change List or XML.")
        codes.add(m[1])
        if m[1] + m[2] in wanted:
            listed.add(m[1] + m[2])
    return codes, listed


class DoNotCall:
    """What the downloaded lists say about a set of phone numbers."""

    def __init__(self, folder, phones, today):
        self.dates = {}     # area code -> the day its newest usable list was downloaded
        self.listed = set()
        self.problems = []  # files that could not be used, and why
        folder = Path(folder)
        oldest = today - timedelta(days=MAX_AGE_DAYS)
        days = []
        for d in folder.iterdir() if folder.is_dir() else []:
            try:
                day = date.fromisoformat(d.name)
            except ValueError:
                if not d.name.startswith("."):
                    self.problems.append(f"{d.name}: not in a folder named for its download day (YYYY-MM-DD).")
                continue
            if d.is_dir() and oldest <= day <= today:
                days.append((day, d))
        for day, d in sorted(days):  # oldest first, so a newer list replaces an older one
            for path in sorted(p for p in d.iterdir() if p.is_file() and not p.name.startswith(".")):
                try:
                    codes, listed = read_list(path, phones)
                except (ValueError, OSError, zipfile.BadZipFile, EOFError) as e:
                    self.problems.append(f"{d.name}/{path.name}: {e}")
                    continue
                # a list replaces only the area codes an older download covered, never a same-day one
                newer = {c for c in codes if self.dates.get(c) != day}
                self.listed = {p for p in self.listed if p[:3] not in newer} | listed
                self.dates.update(dict.fromkeys(codes, day))

    def problem(self, phone):
        """(code, sentence) when the number may not be called, or None."""
        code = phone[:3]
        if code not in self.dates:
            return "held_dnc", (f"Held: no Do Not Call list for area code {code} from the last "
                                f"{MAX_AGE_DAYS} days.")
        if phone in self.listed:
            return "do_not_call", "The number is on the National Do Not Call Registry."
        return None

    def call_by(self, phone):
        """The last day a call can rely on the list this number was checked against."""
        return (self.dates[phone[:3]] + timedelta(days=MAX_AGE_DAYS)).isoformat()
