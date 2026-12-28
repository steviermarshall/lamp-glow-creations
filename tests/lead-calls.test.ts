// deno test --node-modules-dir=none tests/lead-calls.test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { arrange, calledOn, callLine, orderColumns, statusAfter } from "../src/lib/lead-calls.ts";
import { parsePush } from "../src/lib/engine-push.ts";

const now = new Date(2026, 11, 26, 9, 0);
const at = (d: number, h = 12) => new Date(2026, 11, d, h).toISOString();

Deno.test("call line: none, one, many, and leads worked before calls were counted", () => {
  assertEquals(callLine({}, now), "No calls yet");
  assertEquals(callLine({ call_count: 1, last_called_at: at(26, 8) }, now), "1 call, last today");
  assertEquals(callLine({ call_count: 3, last_called_at: at(22) }, now), "3 calls, last Tue");
  assertEquals(
    callLine({ call_count: 1, last_called_at: at(3), calls_at_least: true }, now),
    "At least 1 call, last Dec 3",
  );
});

Deno.test("last call: yesterday counts by the calendar, and an old year is named", () => {
  assertEquals(calledOn(at(25, 23), now), "yesterday");
  assertEquals(calledOn(at(19), now), "Dec 19");
  assertEquals(calledOn(new Date(2025, 10, 4).toISOString(), now), "Nov 4, 2025");
});

Deno.test("status after a call matches the database rule", () => {
  assertEquals(statusAfter("new", "voicemail"), "no_answer");
  assertEquals(statusAfter("no_answer", "talked"), "called");
  assertEquals(statusAfter("new", "wrong_number"), "new");
  assertEquals(statusAfter("qualified", "no_answer"), "qualified");
  assertEquals(statusAfter("do_not_call", "talked"), "do_not_call");
});

Deno.test("orders: never called first, ungraded last, best first unchanged", () => {
  assertEquals(orderColumns("best"), []);
  assert(orderColumns("fewest").every((c) => c.ascending && c.nullsFirst));
  assertEquals(orderColumns("grade")[0]?.nullsFirst, false);
});

Deno.test("the engine's push can't carry a call count or a grade", () => {
  const { leads } = parsePush(
    { leads: [{ source: "x", source_key: "k", rep_slug: "zeus", grade: "D", call_count: 0 }] },
    ["zeus"],
  );
  assertEquals(leads.length, 1);
  for (const k of ["grade", "call_count", "last_called_at", "calls_at_least"])
    assert(!(k in (leads[0] ?? {})), k);
});

Deno.test("website leads: order and grade filter on the page", () => {
  const rows = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const calls = {
    a: { call_count: 2, last_called_at: at(20), grade: "B" },
    b: { call_count: 0, last_called_at: null, grade: null },
    c: { call_count: 1, last_called_at: at(24), grade: "A" },
  };
  const ids = (...x: Parameters<typeof arrange>) =>
    arrange(...x)
      .map((r) => r.id)
      .join("");
  assertEquals(ids(rows, calls, "best", ""), "abc");
  assertEquals(ids(rows, calls, "fewest", ""), "bca");
  assertEquals(ids(rows, calls, "longest", ""), "bac");
  assertEquals(ids(rows, calls, "grade", ""), "cab");
  assertEquals(ids(rows, calls, "best", "none"), "b");
  assertEquals(ids(rows, null, "grade", "A"), "abc");
});
