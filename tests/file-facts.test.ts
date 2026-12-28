// deno test --node-modules-dir=none tests/file-facts.test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  boxLine,
  DECLINE_CODES,
  DECLINE_LABEL,
  declineLabel,
  declineProblem,
  positionsFrom,
  SOURCE_TAGS,
  sourceLabel,
  STIP_KINDS,
  stipsLine,
  tally,
} from "../src/lib/file-facts.ts";
import { QUESTIONS } from "../src/lib/apply.ts";
import { answered, cleanCallForm, detailsFromCall, emptyCallForm } from "../src/lib/call-form.ts";

const sql = (name: string) =>
  Deno.readTextFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url));
const facts = sql("20261229130000_file_facts");
const form = sql("20261229140000_first_call_form");
const inSql = (text: string, ids: readonly string[]) =>
  text.includes(ids.map((x) => `'${x}'`).join(","));

Deno.test("the lists on screen are the lists the database takes", () => {
  assert(inSql(facts, SOURCE_TAGS), "source");
  assert(inSql(facts, DECLINE_CODES), "decline");
  assert(inSql(facts.replace(/\s+/g, ""), STIP_KINDS), "stips");
  for (const q of QUESTIONS)
    assert(
      form.includes(
        `${q.key} text check (${q.key} in (${q.options.map((o) => `'${o.id}'`).join(",")}))`,
      ),
      q.key,
    );
});

Deno.test("a decline needs a reason, and Other needs words", () => {
  assertEquals(declineProblem("", ""), "Pick a reason.");
  assertEquals(declineProblem("other", "  "), "Say what the reason was.");
  assertEquals(declineProblem("other", "closed the business"), "");
  assertEquals(declineProblem("credit", ""), "");
  assertEquals(declineLabel(null), "Not recorded");
  assert(!Object.values(DECLINE_LABEL).includes("Not recorded"));
});

Deno.test("source, stips and positions read plainly", () => {
  assertEquals(sourceLabel(null), "Unknown");
  assertEquals(sourceLabel("sent_link"), "Link a rep sent");
  assertEquals(stipsLine([]), "");
  assertEquals(stipsLine([{ received_on: "2026-12-28" }, { received_on: null }]), "1 of 2 in");
  assertEquals(stipsLine([{ received_on: "2026-12-28" }]), "All 1 in");
  const p = { from_application: 1, from_call: 3, corrected: null, used: 1 };
  assertEquals(positionsFrom(p), "From the application.");
  assertEquals(
    positionsFrom({ ...p, corrected: 4, used: 4 }),
    "Corrected by hand. The application said 1.",
  );
  assertEquals(
    positionsFrom({ from_application: 0, from_call: 3, corrected: null, used: 3 }),
    "From the first call. The application lists none.",
  );
  assertEquals(
    positionsFrom({ from_application: null, from_call: null, corrected: null, used: null }),
    "Not on the application or the first call yet.",
  );
});

Deno.test("the box says what the funder's rules made of the file that day", () => {
  const b = {
    submission_id: "x",
    in_box: false,
    misses: ["4 open positions, maximum 2"],
    to_check: [],
    fits: ["A", "B"],
    lenders: 5,
    made_at: "2026-12-28T00:00:00Z",
  };
  assertEquals(
    boxLine(b),
    "Outside their box: 4 open positions, maximum 2. 2 of 5 funders didn't rule it out that day.",
  );
  assertEquals(
    boxLine({ ...b, in_box: true, misses: [] }),
    "In their box. 2 of 5 funders didn't rule it out that day.",
  );
  assertEquals(
    boxLine({ ...b, in_box: true, misses: [], to_check: ["a", "b", "c", "d", "e"] }),
    "Not ruled out, still to check: a; b; c; and 2 more. 2 of 5 funders didn't rule it out that day.",
  );
});

Deno.test("reports add up by reason, biggest first", () => {
  const rows = [
    { c: "credit", n: 1 },
    { c: "state", n: 2 },
    { c: "credit", n: 4 },
  ];
  assertEquals(
    tally(
      rows,
      (r) => r.c,
      (r) => r.n,
    ),
    [
      ["credit", 5],
      ["state", 2],
    ],
  );
});

Deno.test("the application opens with what the call covered, and no SSN or birth date", () => {
  const f = {
    ...emptyCallForm(),
    industry: "restaurant",
    credit: "lt-550",
    purpose: "payroll",
    revenue: "20-50k",
    state: "NJ",
    liens: "unsure",
    ownership_pct: 60,
    positions: [
      { funder: " Example Fund ", balance: "12k", payment: "300" },
      { funder: "", balance: "", payment: "" },
    ],
  };
  const d = detailsFromCall(f, {
    business_name: "Made Up Diner",
    first_name: "Pat",
    last_name: "Sample",
    phone: "5550100",
    email: "pat@example.test",
  });
  assertEquals(d.business.legal_name, "Made Up Diner");
  assertEquals(d.business.industry, "Restaurant or bar");
  assertEquals(d.business.state, "NJ");
  assertEquals(d.business.liens, "", "not sure stays theirs to answer");
  assertEquals(d.business.monthly_revenue, "", "a range is not an exact figure");
  assertEquals(d.request.uses, ["payroll"]);
  assertEquals(d.request.funded, "yes");
  assertEquals(d.balances.length, 1);
  assertEquals(d.balances[0]!.funder, "Example Fund");
  const o = d.owners[0]!;
  assertEquals([o.first, o.last, o.ownership, o.credit], ["Pat", "Sample", "60", "Under 550"]);
  assertEquals([o.ssn, o.dob], ["", ""]);
  assertEquals(
    detailsFromCall(emptyCallForm(), {
      business_name: null,
      first_name: null,
      last_name: null,
      phone: null,
      email: null,
    }).request.funded,
    "",
  );
});

Deno.test("half a call form saves clean", () => {
  const f = { ...emptyCallForm(), objection: "  ", text_ok: false, position_count: 0 };
  assertEquals(cleanCallForm(f).objection, null);
  assertEquals(answered(cleanCallForm(f)).done, 2);
});

Deno.test("the new SQL tells nobody", () => {
  for (const s of [facts, form]) assert(!/public\.announce\s*\(/.test(s));
});
