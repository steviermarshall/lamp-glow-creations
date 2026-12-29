"""The number and name rule: is this a real person at the business, on their own number?

A lead needs a phone number and a person's name. Toll-free numbers are out, and so is any number
that looks like it belongs to a lawyer, a filing service or a funder instead of the business.
Every rule here is a fixed word, prefix or count, so the same lead always gets the same answer.
"""
import re

from . import normalize as n

# Matched against a cleaned name: lower case, no punctuation, no Inc or LLC.
WORDS = {
    "lawyer": r"\b(attorneys?|lawyers?|law (office|offices|firm|group|center)|esq|esquire|"
              r"legal (services?|group|department)|at law|general counsel)\b",
    "filing_service": r"\b(registered agents?|corporation (system|service|agents)|c ?t corporation|incorp services|"
                      r"corporate (services?|filings?|creations|solutions)|filing services?|"
                      r"(permit|license|licensing) services?|"
                      r"(permit|building|code|construction) expedit\w+|lien solutions|legalzoom|"
                      r"document (services?|preparation)|compliance (services?|group)|"
                      r"dot compliance|notary)\b",
    "funder": r"\b(funding|funders?|factors|factoring|lend(er|ers|ing)|loans?|cash advance|"
              r"merchant (cash|capital|advance)|financ(e|es|ial|ing)|receivables|bancorp|"
              r"capital (group|partners|advance|solutions|management|markets)|credit union|"
              r"(national|savings|federal) bank)\b|\b(capital|bank|bank n a|bank na)$",
}
# Only safe on a business name: "Law" is also a last name.
BUSINESS_ONLY = {"lawyer": r"\blaw$"}
LOOKS_LIKE = {"lawyer": "a lawyer", "filing_service": "a filing service", "funder": "a funder"}


def _words(text):
    """Lower case, no punctuation, no Inc or LLC. Keeps "corporation", which name_key drops."""
    s = re.sub(r"[^a-z0-9 ]+", " ", (text or "").lower().replace("'", ""))
    drop = {"inc", "incorporated", "llc", "corp", "ltd", "limited", "pllc", "pc", "lp", "llp"}
    return " ".join(w for w in s.split() if w not in drop)


def middleman(business, contact=None, extra=None):
    """("lawyer" | "filing_service" | "funder" | "extra_word", the text) or None."""
    for text, is_business in ((business, True), (contact, False)):
        s = _words(text)
        if not s:
            continue
        for kind, pattern in WORDS.items():
            if re.search(pattern, s) or (
                    is_business and kind in BUSINESS_ONLY and re.search(BUSINESS_ONLY[kind], s)):
                return kind, text
        for word in extra or []:
            if _words(word) and re.search(rf"\b{re.escape(_words(word))}\b", s):
                return "extra_word", text
    return None


def check(name, contact, phone, uses=0, rules=None):
    """(code, sentence) for the first rule a lead breaks, or None when it can be called."""
    rules = rules or {}
    if not phone:
        return "no_phone", f"No phone number for {name}."
    if n.toll_free(phone):
        return "toll_free", f"The number for {name} is toll-free, so it is not the owner's."
    if phone in {n.phone(p) for p in rules.get("blocked_numbers", [])}:
        return "blocked_number", f"The number for {name} is on the blocked numbers list."
    found = middleman(name, contact, rules.get("extra_words"))
    if found:
        kind, text = found
        what = LOOKS_LIKE.get(kind, "a word on Lamp's extra list")
        return kind, f"'{text}' looks like {what}, so the number is not the business's own."
    most = int(rules.get("max_businesses_per_number", 3))
    if uses and uses > most:
        return "shared_number", (f"The number for {name} is on {uses} different businesses, so it is "
                                 f"probably a filing service's.")
    if rules.get("need_contact_name", True) and not n.is_person(contact):
        return "no_name", f"No person's name for {name}."
    return None
