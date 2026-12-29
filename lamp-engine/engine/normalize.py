"""Cleaning raw records so the same business from two lists is stored once."""
import re

_SUFFIXES = {
    "inc", "incorporated", "llc", "l.l.c", "corp", "corporation", "co", "company",
    "ltd", "limited", "pllc", "pc", "lp", "llp",
}

US_STATES = {
    "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN",
    "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH",
    "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT",
    "VT", "VA", "WA", "WV", "WI", "WY",
}


def clean(value):
    """A trimmed string, or None for blanks."""
    if value is None:
        return None
    s = " ".join(str(value).split())
    return s or None


def name_key(name):
    """A business name reduced for matching: lower case, no punctuation, no Inc/LLC."""
    s = (name or "").lower().replace("&", " and ")
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    words = [w for w in s.split() if w not in _SUFFIXES]
    return " ".join(words)


def phone(value):
    """A US phone as ten digits, or None if it is not one."""
    digits = re.sub(r"\D", "", str(value or ""))
    if len(digits) == 11 and digits.startswith("1"):
        digits = digits[1:]
    if len(digits) != 10 or digits[0] in "01" or digits[3] in "01":
        return None
    return digits


TOLL_FREE = {"800", "822", "833", "844", "855", "866", "877", "888"}


def toll_free(ten_digits):
    return bool(ten_digits) and ten_digits[:3] in TOLL_FREE


# Words that mean a "contact" box holds a note, a job title or a company, not a person.
_NOT_A_PERSON = _SUFFIXES | {
    "none", "na", "unknown", "owner", "same", "self", "applicable", "file", "rqrd", "above", "vacant",
    "tba", "tbd", "test", "president", "manager", "member", "partner", "agent", "agents", "various",
    "system", "systems", "service", "services", "group", "holdings", "trust", "construction",
    "trucking", "transport", "logistics", "enterprises", "bank", "agency", "department", "city",
    "county", "state", "office", "inc.", "the", "and",
}
_LETTERS_AFTER = {"jr", "sr", "ii", "iii", "iv", "md", "dds", "dmd", "dvm", "cpa", "phd", "esq"}
_JOB_TITLES = {"president", "owner", "member", "managing member", "manager", "partner", "ceo", "secretary"}


def contact(value):
    """A tidy version of a contact box. "SMITH, MARIA L" becomes "Maria L Smith"."""
    s = clean(value)
    if not s:
        return None
    if "," in s:
        parts = [p.strip() for p in s.split(",") if p.strip()]
        while len(parts) > 1 and parts[-1].lower() in _JOB_TITLES:
            parts.pop()
        if len(parts) > 1 and parts[1].lower().strip(".") not in _LETTERS_AFTER:
            parts = parts[1:] + parts[:1]
        s = " ".join(parts)
    s = " ".join(s.split())
    return s.title() if s.isupper() or s.islower() else s


def is_person(value):
    """True when the text reads as a person's first and last name."""
    s = clean(value) or ""
    if not s or re.search(r"[0-9&@/#]", s):
        return False
    words = [w.strip(".'-").lower() for w in s.split()]
    if any(w in _NOT_A_PERSON for w in words):
        return False
    return len([w for w in words if len(w) >= 2 and w not in _LETTERS_AFTER]) >= 2


def state(value):
    """A two-letter US state, or None."""
    s = (clean(value) or "").upper()
    return s if s in US_STATES else None


def email(value):
    """A lower-cased address that looks usable, or None."""
    s = (clean(value) or "").lower()
    return s if re.fullmatch(r"[^\s@<>\"',;]+@[^\s@<>\"',;]+\.[a-z]{2,}", s) else None


def dedupe_key(name, st):
    """Two records with the same cleaned name in the same state are the same business."""
    key = name_key(name)
    return f"{key}|{st or ''}" if key else None
