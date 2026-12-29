"""Tests for finding leads: the public lists, the number and name rule, the UCC windows and the
free look-up. Run from the project folder: python3 -m unittest discover tests

All data here is made up. Nothing here goes on the internet.
"""
import csv
import io
import json
import sqlite3
import sys
import tempfile
import unittest
import urllib.parse
from contextlib import redirect_stdout
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

import lists  # noqa: E402
import run  # noqa: E402
from engine import check, contact_rule, lookup, normalize as n, portal, sheet, store  # noqa: E402
from engine.score import judge, score_all, why_not  # noqa: E402
from engine.sources import open_data, read, to_record  # noqa: E402

TODAY = date(2026, 12, 29)
CFG = json.loads((ROOT / "config.example.json").read_text())
CFG["do_not_call_folder"] = lists.folder(TODAY)
CFG["register_first"] = {"CT": "test", "VA": "test"}
open_data.PAUSE = 0  # nothing to be polite to here
SPECS = {s["source"]: s for s in CFG["sources"]}


def ago(days, fmt="%Y-%m-%dT00:00:00.000"):
    return (TODAY - timedelta(days=days)).strftime(fmt)


def query_of(url):
    return dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))


def add(db, **fields):
    rec = {"source": "t", "source_key": fields.get("name", "x"), "name": "Acme Paving LLC", "phone": "2125550142",
           "contact": "Maria Lopez", "state": "CT", "city": "Hartford", "signals": ["ucc_filing"], **fields}
    rec["dedupe_key"] = n.dedupe_key(rec["name"], rec["state"])
    store.upsert(db, rec, TODAY.isoformat())
    return db.execute("select * from businesses where dedupe_key = ?", (rec["dedupe_key"],)).fetchone()


def verdict(**fields):
    db = store.connect(":memory:")
    problem = why_not(add(db, **fields), CFG, False, TODAY)
    return problem[0] if problem else None


class Names(unittest.TestCase):
    def test_contact_boxes_are_tidied(self):
        self.assertEqual(n.contact("LOPEZ, MARIA L"), "Maria L Lopez")
        self.assertEqual(n.contact("MARIA LOPEZ, PRESIDENT"), "Maria Lopez")
        self.assertEqual(n.contact("REED, SAM, OWNER"), "Sam Reed")
        self.assertEqual(n.contact("Sam Reed, Jr."), "Sam Reed Jr.")
        self.assertEqual(n.contact("Maria McKay"), "Maria McKay")
        self.assertIsNone(n.contact("  "))

    def test_what_counts_as_a_person(self):
        for good in ("Maria Lopez", "SAM O'BRIEN", "Ana-Lucia De La Cruz", "J Paul Reed"):
            self.assertTrue(n.is_person(good), good)
        for bad in (None, "", "NONE", "Maria", "NO RMI ON FILE", "Acme Paving LLC", "Lopez Trucking",
                    "OWNER", "Same as above", "2125550142", "J R"):
            self.assertFalse(n.is_person(bad), bad)


class NumberAndNameRule(unittest.TestCase):
    def test_a_real_person_on_a_local_number_passes(self):
        self.assertIsNone(verdict())

    def test_each_rule_drops_the_lead_and_says_why(self):
        cases = {
            "no_phone": {"phone": None},
            "toll_free": {"phone": "8775550142"},
            "no_name": {"contact": None},
            "lawyer": {"name": "Reed Law Offices"},
            "filing_service": {"contact": "CT CORPORATION SYSTEM"},
            "funder": {"name": "Rapid Funding LLC"},
        }
        for code, change in cases.items():
            self.assertEqual(verdict(**change), code, change)
        self.assertEqual(verdict(contact="Sam Reed, Esq"), "lawyer")
        self.assertEqual(verdict(name="Northside Capital LLC"), "funder")
        self.assertEqual(verdict(name="Smith Law PLLC"), "lawyer")

    def test_every_toll_free_prefix(self):
        for prefix in ("800", "833", "844", "855", "866", "877", "888"):
            self.assertEqual(verdict(phone=prefix + "5550142"), "toll_free", prefix)

    def test_ordinary_businesses_are_not_caught_by_the_words(self):
        for name in ("Capital City Electric LLC", "Bank Street Cafe", "Lawson Plumbing", "Advance Auto Glass",
                     "Expedited Freight Inc", "Jude Leasing LLC", "Law Construction Inc"):
            self.assertIsNone(verdict(name=name), name)
        self.assertIsNone(verdict(contact="Jude Law"))

    def test_a_number_on_many_businesses_is_dropped(self):
        self.assertIsNone(verdict(number_uses=3))
        self.assertEqual(verdict(number_uses=4), "shared_number")
        db = store.connect(":memory:")
        for i in range(4):  # counted across our own lists too
            add(db, name=f"Shop Number{i}")
        score_all(db, CFG, TODAY)
        self.assertEqual({r[0] for r in db.execute("select drop_rule from businesses")}, {"shared_number"})

    def test_lamp_can_add_its_own_words_and_numbers(self):
        rules = {"extra_words": ["Permit Kings"], "blocked_numbers": ["(212) 555-0142"]}
        self.assertEqual(contact_rule.check("Permit Kings Inc", "Sam Reed", "2125550199", 0, rules)[0], "extra_word")
        self.assertEqual(contact_rule.check("Acme", "Sam Reed", "2125550142", 0, rules)[0], "blocked_number")

    def test_the_rule_is_on_when_config_does_not_mention_it(self):
        old = {k: v for k, v in CFG.items() if k not in ("contact_rule", "ucc_timing", "lookups")}
        db = store.connect(":memory:")
        self.assertEqual(why_not(add(db, contact=None), old, False, TODAY)[0], "no_name")

    def test_dropped_leads_are_written_with_their_rule(self):
        db = store.connect(":memory:")
        add(db, name="One", phone=None)
        add(db, name="Two", phone="8005550142")
        add(db, name="Three")
        score_all(db, CFG, TODAY)
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "x.csv"
            self.assertEqual(sheet.write_drops(db, str(path)), {"no_phone": 1, "toll_free": 1})
            with path.open() as f:
                rows = list(csv.DictReader(f))
        self.assertEqual([r["rule"] for r in rows], ["no_phone", "toll_free"])
        self.assertIn("toll-free", rows[1]["why"])


class States(unittest.TestCase):
    def test_texas_is_dropped_from_every_list_with_the_reason(self):
        self.assertEqual(verdict(state="TX"), "excluded_state")
        self.assertIsNone(verdict(state="FL"))
        db = store.connect(":memory:")
        self.assertIn("TX is a state", judge(add(db, state="TX"), CFG, False, TODAY)[1])

    def test_a_town_is_not_a_merchant(self):
        self.assertEqual(verdict(name="Town of Enfield"), "government")
        self.assertIsNone(verdict(name="Towne Bakery"))


class UccWindows(unittest.TestCase):
    def test_called_when_fresh_and_again_three_months_out(self):
        for age, want in ((0, None), (30, None), (31, "between_windows"), (59, "between_windows"),
                          (60, None), (120, None), (121, "filing_too_old")):
            self.assertEqual(verdict(filed_on=ago(age, "%Y-%m-%d")), want, age)

    def test_the_timing_only_holds_back_leads_known_from_the_filing_alone(self):
        self.assertIsNone(verdict(filed_on=ago(45, "%Y-%m-%d"), signals=["ucc_filing", "new_permit"]))
        self.assertIsNone(verdict(filed_on=None))

    def test_the_reason_says_how_old_the_filing_is(self):
        db = store.connect(":memory:")
        self.assertIn("UCC filing 88 days ago", judge(add(db, filed_on=ago(88, "%Y-%m-%d")), CFG, False, TODAY)[1])

    def test_a_newer_filing_moves_the_window(self):
        db = store.connect(":memory:")
        add(db, filed_on="2026-06-01")
        self.assertEqual(add(db, filed_on="2026-12-20")["filed_on"], "2026-12-20")
        self.assertEqual(add(db, filed_on="2026-01-01")["filed_on"], "2026-12-20")

    def test_each_window_gets_half_and_they_take_turns(self):
        asked = []

        def fake(url, headers):
            q = query_of(url)
            asked.append(q["$where"])
            label = "fresh" if ago(30, "%Y-%m-%d") in q["$where"] else "older"
            return [{"w": label, "i": i} for i in range(1000)]

        got = open_data.rows({"url": "https://x.example/resource/a.json", "date_column": "filed", "max_rows": 10,
                              "windows": SPECS["ct-ucc"]["windows"]}, TODAY, fetch=fake)
        self.assertEqual([r["w"] for r in got], ["fresh", "older"] * 5)
        self.assertIn("filed >= '2026-11-29' and filed < '2026-12-30'", asked[0])
        self.assertIn("filed >= '2026-08-31' and filed < '2026-10-31'", asked[1])


class PublicLists(unittest.TestCase):
    def test_text_dates(self):
        c = open_data.date_condition
        self.assertEqual(c("d", "%Y%m%d", TODAY, 0, 7), "d >= '20261222' and d < '20261230'")
        self.assertEqual(c("d", "%m/%d/%Y", date(2026, 1, 1), 0, 1), "d in ('12/31/2025', '01/01/2026')")
        self.assertEqual(c("d", None, TODAY, -730, -700), "d >= '2028-11-28' and d < '2028-12-29'")

    def test_number_shared_across_the_whole_list_is_counted(self):
        spec = {"url": "https://x.example/resource/a.json", "shared_phone_check": True,
                "columns": {"name": "biz", "phone": "tel"}}

        def fake(url, headers):
            if "$select" in query_of(url):
                return [{"tel": "2125550142", "biz": f"Firm {i} LLC"} for i in range(9)] + [
                    {"tel": "2125550199", "biz": "Solo LLC"}, {"tel": "2125550199", "biz": "SOLO, INC."}]
            return [{"biz": "Firm 1 LLC", "tel": "2125550142"}, {"biz": "Solo LLC", "tel": "2125550199"}]

        self.assertEqual([r["_number_uses"] for r in open_data.rows(spec, TODAY, fetch=fake)], [9, 1])

    def test_a_site_that_says_too_many_requests_is_asked_again_after_a_wait(self):
        import urllib.error
        answers = [urllib.error.HTTPError("u", 429, "slow down", {}, None), Answer(b'[{"a": 1}]')]
        waits = []

        def reply(req, timeout):
            a = answers.pop(0)
            if isinstance(a, Exception):
                raise a
            return a
        with mock.patch("urllib.request.urlopen", reply), mock.patch("time.sleep", waits.append):
            self.assertEqual(open_data.fetch("https://x.example/a", {}), [{"a": 1}])
        self.assertEqual(waits, [5])

    def test_filing_dates_and_businesses_in_two_lists_are_joined(self):
        def fake(url, headers):
            if "8upq-58vz" in url:
                self.assertIn("fileid in ('7', '8')", query_of(url)["$where"])
                return [{"fileid": "7", "debtorid": "70", "organizationname": "ACME LLC", "state": "CO"},
                        {"fileid": "7", "debtorid": "71", "organizationname": "ACME TWO LLC", "state": "CO"}]
            fresh = f"'{ago(30, '%Y-%m-%d')}'" in query_of(url)["$where"]
            return [{"fileid": "7", "filingdate": ago(3)}, {"fileid": "8", "filingdate": ago(4)}] if fresh else []

        got = [to_record(r, SPECS["co-ucc"]) for r in open_data.rows(SPECS["co-ucc"], TODAY, fetch=fake)]
        self.assertEqual([(r["source_key"], r["filed_on"]) for r in got],
                         [("70", ago(3, "%Y-%m-%d")), ("71", ago(3, "%Y-%m-%d"))])

    def test_a_field_can_join_two_columns(self):
        rec = to_record({"file_number": "F1", "entity": "ACME LLC", "st_cd_txt": "OR"}, SPECS["or-ucc"])
        self.assertEqual(rec["source_key"], "F1 ACME LLC")


def directory_fetch(rows):
    return lambda url, headers: rows


class LookUp(unittest.TestCase):
    DIR = {"type": "open_data", "source": "a list", "url": "https://x.example/resource/a.json",
           "columns": {"name": "biz", "phone": "tel", "contact": "who", "city": "city", "state": "st"}}

    def look(self, rows, **fields):
        db = store.connect(":memory:")
        add(db, **{"phone": None, "contact": None, "filed_on": ago(5, "%Y-%m-%d"), **fields})
        cfg = {**CFG, "lookups": [self.DIR]}
        score_all(db, cfg, TODAY)
        out = lookup.run(db, cfg, TODAY, fetch=directory_fetch(rows), sleep=lambda s: None)
        score_all(db, cfg, TODAY)
        return db.execute("select * from businesses").fetchone(), out

    HIT = {"biz": "ACME PAVING INC", "tel": "8605550142", "who": "LOPEZ, MARIA", "city": "HARTFORD", "st": "CT"}

    def test_a_sure_match_fills_the_phone_and_name(self):
        row, out = self.look([self.HIT])
        self.assertEqual((row["phone"], row["contact"], row["phone_source"]), ("8605550142", "Maria Lopez", "a list"))
        self.assertEqual((row["tier"], row["drop_rule"]), ("B", None))
        self.assertEqual((out["phones_found"], out["names_found"]), (1, 1))
        self.assertTrue(portal.reason_for_rep(row).startswith("Ask for Maria Lopez. "))
        self.assertIn("Phone found in a list.", portal.reason_for_rep(row))

    def test_anything_unsure_is_left_alone(self):
        unsure = {
            "another business": [{**self.HIT, "biz": "ACME PAVING OF HARTFORD LLC"}],
            "another state": [{**self.HIT, "st": "NY"}],
            "two numbers": [self.HIT, {**self.HIT, "tel": "8605550199"}],
            "toll-free": [{**self.HIT, "tel": "8005550142"}],
        }
        for why, rows in unsure.items():
            self.assertIsNone(self.look(rows)[0]["phone"], why)

    def test_the_city_settles_two_businesses_with_one_name(self):
        row, _ = self.look([self.HIT, {**self.HIT, "tel": "2035550199", "city": "STAMFORD"}])
        self.assertEqual(row["phone"], "8605550142")

    def test_a_one_word_name_needs_the_same_city(self):
        hit = {**self.HIT, "biz": "ACME LLC"}
        self.assertIsNone(self.look([{**hit, "city": "STAMFORD"}], name="Acme Inc")[0]["phone"])
        self.assertEqual(self.look([hit], name="Acme Inc")[0]["phone"], "8605550142")

    def test_a_toll_free_number_can_be_replaced_by_a_direct_one(self):
        self.assertEqual(self.look([self.HIT], phone="8775550142")[0]["phone"], "8605550142")

    def test_a_good_number_is_never_replaced(self):
        row, _ = self.look([self.HIT], phone="2125550142")
        self.assertEqual((row["phone"], row["contact"], row["phone_source"]), ("2125550142", "Maria Lopez", None))

    def test_a_lawyers_lead_is_not_looked_up(self):
        self.assertEqual(self.look([self.HIT], name="Reed Law Offices", phone="2125550142")[1]["tried"], 0)

    def test_not_asked_again_until_the_wait_is_over(self):
        db = store.connect(":memory:")
        add(db, phone=None)
        cfg = {**CFG, "lookups": [self.DIR]}
        score_all(db, cfg, TODAY)
        go = lambda day: lookup.run(db, cfg, day, fetch=directory_fetch([]), sleep=lambda s: None)["tried"]
        self.assertEqual((go(TODAY), go(TODAY), go(TODAY + timedelta(days=30))), (1, 0, 1))

    def test_a_found_number_that_many_businesses_share_is_still_dropped(self):
        def fake(url, headers):
            if "$select" in query_of(url):
                return [{"tel": "8605550142", "biz": f"Firm {i} LLC"} for i in range(9)]
            return [self.HIT]
        db = store.connect(":memory:")
        add(db, phone=None)
        cfg = {**CFG, "lookups": [{**self.DIR, "shared_phone_check": True}]}
        score_all(db, cfg, TODAY)
        lookup.run(db, cfg, TODAY, fetch=fake, sleep=lambda s: None)
        score_all(db, cfg, TODAY)
        self.assertEqual(db.execute("select drop_rule from businesses").fetchone()[0], "shared_number")

    def test_a_directory_that_is_down_is_named_and_the_business_is_tried_again(self):
        def down(url, headers):
            raise OSError("no answer")
        db = store.connect(":memory:")
        add(db, phone=None)
        cfg = {**CFG, "lookups": [self.DIR]}
        score_all(db, cfg, TODAY)
        out = lookup.run(db, cfg, TODAY, fetch=down, sleep=lambda s: None)
        self.assertEqual(out["errors"], {"a list": "no answer"})
        self.assertIsNone(db.execute("select looked_up_on from businesses").fetchone()[0])

    def test_the_health_provider_registry(self):
        def fake(url, headers):
            self.assertEqual(query_of(url)["organization_name"], "bright dental*")
            return {"results": [{"basic": {"organization_name": "BRIGHT DENTAL PC",
                                           "authorized_official_first_name": "SAM",
                                           "authorized_official_last_name": "REED",
                                           "authorized_official_telephone_number": "860-555-0177"},
                                 "addresses": [{"address_purpose": "LOCATION", "city": "HARTFORD", "state": "CT"}]}]}
        got = lookup.search_npi({}, "Bright Dental LLC", "CT", fake)
        self.assertEqual(lookup.pick({"name": "Bright Dental LLC", "state": "CT", "city": "Hartford"}, got),
                         {"phone": "8605550177", "contact": "Sam Reed"})


class OlderStores(unittest.TestCase):
    def test_a_store_from_the_first_version_still_opens(self):
        with tempfile.TemporaryDirectory() as d:
            path = str(Path(d) / "leads.sqlite")
            old = sqlite3.connect(path)
            old.executescript(store.SCHEMA)
            old.execute("insert into businesses (dedupe_key, source, source_key, name, first_found) "
                        "values ('acme|NY', 'list', '1', 'Acme', '2026-12-01')")
            old.commit()
            old.close()
            db = store.connect(path)
            self.assertEqual(score_all(db, CFG, TODAY)["X"], 1)
            self.assertEqual(db.execute("select drop_rule from businesses").fetchone()[0], "no_phone")
            db.close()


# One made-up row per list, in the shape each list really publishes (column names read from the lists'
# own description pages on 2026-12-29).
REAL_SHAPES = {
    "az4n-8mr2": {"dot_number": "1", "legal_name": "ROLLING STONE HAULING LLC", "phone": "9735550101",
                  "company_officer_1": "SAM REED", "email_address": "SAM@ROLLING.TEST", "phy_city": "NEWARK",
                  "phy_state": "NJ", "add_date": "20190401", "mcs150_date": "20261228 0000"},
    "m8qx-ubtq": {"contractorlicensenumber": "W1", "businessname": "EVERGREEN DECKS LLC", "phonenumber": "2065550102",
                  "primaryprincipalname": "KIM, DANA J", "city": "SEATTLE", "state": "WA",
                  "specialtycode1desc": "GENERAL", "licenseeffectivedate": "2018-05-01T00:00:00.000"},
    "g77e-6bhs": {"license_number": "9", "full_name": "RIVER BEND ROOFING INC", "phone_number": "5035550103",
                  "rmi_name": "ALEX JAY MOORE", "city": "SALEM", "state": "OR", "orig_regis_date": "02/01/2015",
                  "endorsement_text": "Residential General Contractor"},
    "xfev-8smz": {"id_lien_flng_nbr": "5", "debtor_nm_bus": "BRIGHT DENTAL PC", "debtor_ad_city": "HARTFORD",
                  "debtor_ad_state": "CT", "dt_accept": ago(5)},
    "wffy-3uut": {"fileid": "7", "transactionid": "2026", "filingdate": ago(8)},
    "8upq-58vz": {"fileid": "7", "debtorid": "70", "organizationname": "PEAK FENCE CO", "city": "DENVER", "state": "CO"},
    "snfi-f79b": {"file_number": "6-1", "entity": "ROSE CITY BAKERY LLC", "city_descr": "PORTLAND", "st_cd_txt": "OR",
                  "filing_date": ago(45)},
}


class Answer(io.BytesIO):
    """What urlopen gives back, holding a made-up JSON answer."""


def internet(answers):
    """Stands in for the internet: every page the engine asks for comes from `answers`."""
    return mock.patch("urllib.request.urlopen",
                      lambda req, timeout: Answer(json.dumps(answers(req.full_url, req.headers)).encode()))


def fake_internet(url, headers):
    if "npiregistry" in url:
        if query_of(url)["organization_name"] != "bright dental*":
            return {"results": []}
        return {"results": [{"basic": {"organization_name": "BRIGHT DENTAL PC", "authorized_official_first_name": "LEE",
                                       "authorized_official_last_name": "PARK",
                                       "authorized_official_telephone_number": "8605550177"},
                             "addresses": [{"address_purpose": "LOCATION", "city": "HARTFORD", "state": "CT"}]}]}
    where = query_of(url).get("$where", "")
    row = next((r for k, r in REAL_SHAPES.items() if k in url), None)
    return [row] if row and "like '%" not in where.replace("like '%AUTHORIZED", "") else []


class WholeRun(unittest.TestCase):
    def test_every_list_in_the_example_settings_is_read_right(self):
        with internet(fake_internet):
            db = store.connect(":memory:")
            got = run.collect(db, CFG, TODAY)
            self.assertEqual([k for k, v in got.items() if isinstance(v, str)], [])
            cfg = {**CFG, "lookup_settings": {"pause_seconds": 0}}
            found, counts = run.find_missing(db, cfg, TODAY)
        rows = {r["name"]: r for r in db.execute("select * from businesses")}
        self.assertEqual(len(rows), 6)
        for name, person in (("ROLLING STONE HAULING LLC", "Sam Reed"), ("EVERGREEN DECKS LLC", "Dana J Kim"),
                             ("RIVER BEND ROOFING INC", "Alex Jay Moore"), ("BRIGHT DENTAL PC", "Lee Park")):
            self.assertEqual((rows[name]["contact"], rows[name]["drop_rule"]), (person, None), name)
        self.assertEqual(rows["BRIGHT DENTAL PC"]["phone_source"], "the national health provider registry")
        self.assertEqual(rows["PEAK FENCE CO"]["drop_rule"], "no_phone")
        self.assertEqual(counts["X"], 2)
        text = check.report(db, cfg, got, found, TODAY)
        self.assertIn("Callable leads: 4 of 6 businesses.", text)
        self.assertIn("fresh: 2, 1", text)
        for private in ("Reed", "ROLLING", "555"):
            self.assertNotIn(private, text)

    def test_check_saves_nothing_and_says_when_a_list_is_down(self):
        def down(url, headers):
            raise OSError("blocked")
        before = {p.name for p in ROOT.iterdir()}
        out = io.StringIO()
        with internet(down), redirect_stdout(out):
            self.assertEqual(run.main(["check", "config.example.json"]), 1)
        self.assertIn("did not answer (blocked)", out.getvalue())
        self.assertEqual({p.name for p in ROOT.iterdir()}, before)


if __name__ == "__main__":
    unittest.main()
