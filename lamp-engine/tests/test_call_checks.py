"""Tests for the last checks before a rep gets a lead: Do Not Call and state registration.

All data here is made up. Run from the project folder: python3 -m unittest discover tests
"""
import csv
import io
import json
import sys
import tempfile
import unittest
import zipfile
from contextlib import redirect_stdout
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

import lists  # noqa: E402
import run  # noqa: E402
from engine import check, normalize as n, portal, sheet, store  # noqa: E402
from engine.call_checks import DoNotCall, state_problem  # noqa: E402
from engine.score import score_all  # noqa: E402

TODAY = date(2026, 12, 29)
EXAMPLE = json.loads((ROOT / "config.example.json").read_text())
PHONE = "2125550142"


def back(days):
    return TODAY - timedelta(days=days)


def config(folder, **more):
    return {**EXAMPLE, "do_not_call_folder": folder, **more}


def lead(db, **fields):
    rec = {"source": "t", "source_key": fields.get("name", "x"), "name": "Acme Paving LLC", "phone": PHONE,
           "contact": "Maria Lopez", "state": "NY", "city": "Troy", "signals": ["new_permit"], **fields}
    rec["dedupe_key"] = n.dedupe_key(rec["name"], rec["state"])
    store.upsert(db, rec, TODAY.isoformat())


def result(cfg, today=TODAY, **fields):
    db = store.connect(":memory:")
    lead(db, **fields)
    score_all(db, cfg, today)
    return db.execute("select * from businesses").fetchone()


class DoNotCallCheck(unittest.TestCase):
    def test_a_number_not_on_the_list_goes_through_with_a_call_by_date(self):
        row = result(config(lists.folder(back(3))))
        self.assertEqual((row["drop_rule"], row["call_by"]), (None, "2027-01-26"))
        self.assertIn("Call by 2027-01-26", portal.reason_for_rep(row))

    def test_a_listed_number_is_dropped_with_the_reason(self):
        row = result(config(lists.folder(TODAY, [PHONE])))
        self.assertEqual((row["tier"], row["drop_rule"]), ("X", "do_not_call"))
        self.assertIn("National Do Not Call Registry", row["reason"])

    def test_held_when_the_list_is_missing_old_or_for_other_area_codes(self):
        empty = lists.folder(back(400))
        cases = {"no folder": "/nope/missing", "old": lists.folder(back(32)),
                 "dated ahead": lists.folder(TODAY + timedelta(days=1)),
                 "other area codes": lists.folder(TODAY, codes=("503",)), "long ago": empty}
        for why, folder in cases.items():
            row = result(config(folder))
            self.assertEqual((row["tier"], row["drop_rule"]), ("X", "held_dnc"), why)
            self.assertIn("area code 212", row["reason"], why)

    def test_thirty_one_days_is_the_last_good_day(self):
        folder = lists.folder(back(31))
        self.assertIsNone(result(config(folder))["drop_rule"])
        self.assertEqual(result(config(folder), TODAY + timedelta(days=1))["drop_rule"], "held_dnc")

    def test_the_newest_list_for_an_area_code_decides(self):
        folder = lists.folder(back(20), [PHONE])
        lists.add(folder, back(2))  # no longer on the list
        self.assertIsNone(result(config(folder))["drop_rule"])
        lists.add(folder, back(1), [PHONE])  # on it again
        self.assertEqual(result(config(folder))["drop_rule"], "do_not_call")

    def test_two_files_from_one_day_are_both_used(self):
        for first, second in ((["2125550142"], []), ([], ["2125550142"])):
            folder = lists.folder(TODAY, first)
            lists.add(folder, TODAY, second, name="second.txt")
            self.assertEqual(result(config(folder))["drop_rule"], "do_not_call")

    def test_a_zipped_list_works(self):
        top = lists.folder(back(400))
        d = Path(top) / str(TODAY)
        d.mkdir()
        with zipfile.ZipFile(d / "download", "w") as z:
            z.writestr("212.txt", "212,5550142\n212,5559999\n")
        self.assertEqual(result(config(top))["drop_rule"], "do_not_call")

    def test_a_file_that_is_not_a_full_list_covers_nothing_and_is_named(self):
        for bad in ("2125550142,2026-12-28T01:00:00,A\n", "212,5559999\n<list type='full'>\n", "212,55599\n"):
            top = lists.folder(back(400))
            d = Path(top) / str(TODAY)
            d.mkdir()
            (d / "changes.txt").write_text(bad)
            self.assertEqual(result(config(top))["drop_rule"], "held_dnc", bad)
            self.assertIn("Full List", DoNotCall(top, set(), TODAY).problems[0])

    def test_a_file_outside_a_dated_folder_is_named(self):
        top = lists.folder(TODAY)
        (Path(top) / "212.txt").write_text("212,5559999\n")
        self.assertIn("download day", DoNotCall(top, set(), TODAY).problems[0])

    def test_it_is_on_when_config_does_not_mention_it(self):
        cfg = {k: v for k, v in EXAMPLE.items() if k not in ("do_not_call_folder", "register_first")}
        with mock.patch("engine.call_checks.FOLDER", "/nope/missing"):
            self.assertEqual(result(cfg)["drop_rule"], "held_dnc")
            self.assertEqual(result(cfg, state="CT")["drop_rule"], "held_state")

    def test_a_number_found_by_the_look_up_is_checked_too(self):
        cfg = config(lists.folder(TODAY, [PHONE]))
        db = store.connect(":memory:")
        lead(db, phone=None)
        with mock.patch("engine.lookup.run", lambda db, cfg, today: db.execute("update businesses set phone = ?", (PHONE,))):
            run.find_missing(db, cfg, TODAY)
        self.assertEqual(db.execute("select drop_rule from businesses").fetchone()[0], "do_not_call")


class StateRegistration(unittest.TestCase):
    def test_connecticut_and_virginia_wait_for_a_registration_number(self):
        folder = lists.folder(TODAY)
        for state in ("CT", "VA"):
            row = result(config(folder), state=state)
            self.assertEqual((row["tier"], row["drop_rule"]), ("X", "held_state"))
            self.assertIn(f"{state} needs a broker registration", row["reason"])
            self.assertIsNone(result(config(folder, register_first={state: "TEST-1"}), state=state)["drop_rule"])
        self.assertIsNone(result(config(folder), state="NY")["drop_rule"])

    def test_blank_is_not_a_number_and_a_state_can_be_added(self):
        self.assertEqual(state_problem("CT", {"register_first": {"CT": "  "}})[0], "held_state")
        self.assertEqual(state_problem("ZZ", {"register_first": {"ZZ": ""}})[0], "held_state")

    def test_a_section_without_a_state_does_not_open_it(self):
        self.assertEqual(state_problem("VA", {"register_first": {"CT": "TEST-1"}})[0], "held_state")


class NothingGetsPast(unittest.TestCase):
    def test_dropped_and_held_leads_reach_neither_the_sheet_nor_the_push(self):
        cfg = config(lists.folder(TODAY, ["2125550101"]))
        db = store.connect(":memory:")
        lead(db, name="Good One", phone="2125550100")
        lead(db, name="Listed", phone="2125550101")
        lead(db, name="No List", phone="9175550102")
        lead(db, name="In Connecticut", phone="2125550103", state="CT")
        score_all(db, cfg, TODAY)
        posts = []

        def lamp(url, method, body=None):
            if method == "GET":
                return {"reps": [{"slug": "ana", "fresh": 0}]}
            posts.extend(body["leads"])
            return {"would_push": {"ana": len(body["leads"])}, "problems": []}
        portal.push(db, cfg, call=lamp, today=TODAY)
        self.assertEqual([p["name"] for p in posts], ["Good One"])
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(sheet.write(db, d + "/s.csv"), 1)
            self.assertEqual(sheet.write_drops(db, d + "/x.csv"),
                             {"do_not_call": 1, "held_dnc": 1, "held_state": 1})
            with open(d + "/s.csv") as f:
                self.assertEqual(next(csv.DictReader(f))["call_by"], "2027-01-29")
        text = check.report(db, cfg, {"t": {}}, {"tried": 0, "phones_found": 0, "names_found": 0, "errors": {}}, TODAY)
        self.assertIn("Callable leads: 1 of 4 businesses. Held, and fine otherwise: 2.", text)
        self.assertIn("917 (1)", text)

    def test_push_and_sheet_alone_check_again_with_todays_lists(self):
        with tempfile.TemporaryDirectory() as d:
            folder = lists.folder(date.today(), [])
            cfg = config(folder, store=d + "/leads.sqlite")
            db = run.open_store(cfg)
            lead(db)
            score_all(db, cfg)
            db.commit()
            db.close()
            lists.add(folder, date.today(), [PHONE], name="newer.txt")  # listed since the last scoring
            for args in (["sheet", d + "/s.csv"], ["push"]):
                with mock.patch.object(run, "load_config", lambda *a: cfg), redirect_stdout(io.StringIO()), \
                        mock.patch.object(run, "push", lambda db, cfg, live: db.execute(
                            "select count(*) from businesses where tier != 'X'").fetchone()[0]) as _:
                    run.main(args)
            db = run.open_store(cfg)
            self.assertEqual(db.execute("select drop_rule from businesses").fetchone()[0], "do_not_call")
            db.close()
            self.assertEqual(len((Path(d) / "s.csv").read_text().splitlines()), 1)  # only the header


if __name__ == "__main__":
    unittest.main()
