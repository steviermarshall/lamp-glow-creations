// deno test --node-modules-dir=none tests/help-chat.test.ts
//
// The website's help chat answered by Claude (Asad, 2026-12-23). Claude is a stand-in here: these
// check what it is told, what its tool calls bring back, that nothing Lamp must not say gets
// through, that every failure ends in the prepared answers, and what a question is charged.
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  answer,
  type Ask,
  bill,
  cardLines,
  checkAnswer,
  holdsPrivateNumber,
  MAX_CALLS,
  MAX_QUESTION,
  RESERVE_USD,
  runTool,
  SYSTEM,
  tidyCards,
  TOOLS,
} from "../src/lib/help-chat.ts";
import { capFrom, reasonLine } from "../src/lib/help-chat-view.ts";
import { LampProducts as LP } from "../src/lib/lamp-products.gen.ts";
import { SITE } from "../src/lib/site.ts";
import copy from "../src/lib/lamp-products.gen.ts" with { type: "text" };
import products from "../public/site/products.js" with { type: "text" };
import page from "../public/site/page.js" with { type: "text" };
import html from "../src/marketing/site.html" with { type: "text" };
import server from "../src/lib/help-chat.server.ts" with { type: "text" };
import brain from "../src/lib/brain.server.ts" with { type: "text" };
import migration from "../supabase/migrations/20261223190000_help_chat.sql" with { type: "text" };

const usage = { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 4000 };
const said = (text: string) => ({
  content: [{ type: "text", text }],
  stop_reason: "end_turn",
  model: "stand-in",
  usage,
});
const uses = (...calls: [string, unknown][]) => ({
  content: calls.map(([name, input], i) => ({ type: "tool_use", id: `t${i}`, name, input })),
  stop_reason: "tool_use",
  model: "stand-in",
  usage,
});
/** A stand-in Claude that gives these replies in order, and keeps what it was sent. */
function script(...replies: (Awaited<ReturnType<Ask>> | Error)[]) {
  const sent: { messages: unknown[]; tools: boolean }[] = [];
  const ask: Ask = (messages, tools) => {
    sent.push({ messages: structuredClone(messages), tools });
    const r = replies[sent.length - 1]!;
    return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
  };
  return { ask, sent };
}
const why = () => "Anthropic is busy; try again later.";

Deno.test("the server's copy of the calculator is products.js, word for word", () => {
  const start = "// ---- products.js starts here\n";
  const end = "// ---- products.js ends here\n";
  assertEquals(copy.slice(copy.indexOf(start) + start.length, copy.indexOf(end)), products);
});

Deno.test("a cost: Claude gets the calculator's own numbers, and the page gets the card", () => {
  const { card, result } = runTool("show_product_cost", {
    product: "sba_real_estate",
    amount: 500_000,
  });
  const o = LP.work("sba", "property", 500_000);
  assertEquals(card, {
    type: "cost",
    key: "sba",
    use: "property",
    amount: 500_000,
    t: 300,
    rate: null,
  });
  const r = result as Record<string, string>;
  assertEquals(r["payment"], `${LP.usd(o.pay)} each month`);
  assertEquals(r["interest"], LP.usd(o.cost));
  assertEquals(r["total"], LP.usd(o.total));
  assert(r["note"]!.startsWith("An example, not a quote."));
});

Deno.test("an advance has a fixed cost and never interest; its length is read in weeks", () => {
  const { card, result } = runTool("show_product_cost", {
    product: "merchant_cash_advance",
    amount: 100_000,
    months: 6,
    factor: 1.3,
  });
  const r = result as Record<string, string>;
  assertEquals(r["total"], "$130,000");
  assertEquals(r["fixed_cost"], "$30,000");
  assert(!("interest" in r));
  assertEquals((card as { t: number }).t, 26);
  assertEquals((card as { rate: number }).rate, 1.3);
});

Deno.test("every product can be worked out, at any size", () => {
  const { product: named } = TOOLS[2]!.input_schema.properties as { product: { enum: string[] } };
  const list = named.enum;
  assertEquals(list.length, 11);
  for (const product of list)
    for (const amount of [1, 25_000, 500_000, 7_500_000, 90_000_000]) {
      const { card, result } = runTool("show_product_cost", { product, amount });
      assert(card, `${product} ${amount}`);
      assert(!/NaN|undefined|Infinity/.test(JSON.stringify(result)), `${product} ${amount}`);
      assertEquals(cardLines([card]).length, 1);
    }
});

Deno.test("a bad tool call shows nothing and tells Claude why", () => {
  for (const [name, input] of [
    ["show_product_cost", { product: "constructor", amount: 5 }],
    ["show_product_cost", { product: "term_loan", amount: -5 }],
    ["show_product_cost", { product: "term_loan" }],
    ["show_what_may_fit", { purpose: "gambling" }],
    ["delete_everything", {}],
    ["show_product_cost", null],
  ] as [string, unknown][]) {
    const { card, result } = runTool(name, input);
    assertEquals(card, undefined, name);
    assert("error" in (result as object), name);
  }
});

Deno.test("what may fit comes from the page's own rules", () => {
  const { card, result } = runTool("show_what_may_fit", {
    purpose: "property",
    amount: 2_000_000,
    years_in_business: 6,
  });
  assertEquals((card as { purpose: string }).purpose, "property");
  assertEquals(
    (result as { may_fit: { product: string }[] }).may_fit.map((f) => f.product),
    ["SBA 7(a) for commercial real estate", "SBA 504"],
  );
});

Deno.test("a question that needs a number: one tool call, then the words", async () => {
  const c = script(
    uses(["show_product_cost", { product: "sba_real_estate", amount: 500_000 }]),
    said("For the warehouse, an SBA 7(a) loan would be about $4,632 a month over 25 years."),
  );
  const got = await answer(
    c.ask,
    [{ question: "I want to buy a warehouse", answer: "Good. How much do you need?" }],
    "What would $500,000 cost me?",
    why,
  );
  assertEquals(got.error, null);
  assert(got.text?.includes("$4,632"));
  assertEquals(got.cards.length, 1);
  // the conversation goes along, then the question; the tool's result follows Claude's own turn
  assertEquals(c.sent[0]!.messages, [
    { role: "user", content: "I want to buy a warehouse" },
    { role: "assistant", content: "Good. How much do you need?" },
    { role: "user", content: "What would $500,000 cost me?" },
  ]);
  const last = c.sent[1]!.messages as { role: string; content: { tool_use_id?: string }[] }[];
  assertEquals(last.length, 5);
  assertEquals(last[4]!.content[0]!.tool_use_id, "t0");
  assertEquals(got.usage.length, 2);
});

Deno.test(
  "every way it can go wrong ends in the prepared answers, and is still billed",
  async () => {
    const stop = (stop_reason: string) => ({ ...said("Half an ans"), stop_reason });
    const cases: [string, Parameters<typeof script>, number][] = [
      ["Anthropic is busy; try again later.", [new Error("429")], 0],
      ["Claude declined to answer.", [stop("refusal")], 1],
      ["The answer ran too long.", [stop("max_tokens")], 1],
      ["Claude stopped early.", [stop("schema_enforcement_failed")], 1],
      ["The answer didn't pass Lamp's checks.", [said("")], 1],
      ["The answer didn't pass Lamp's checks.", [said("Great news, you're approved!")], 1],
      [
        "Anthropic is busy; try again later.",
        [uses(["show_choices", { by: "product" }]), new Error("network")],
        1,
      ],
    ];
    for (const [error, replies, billed] of cases) {
      const got = await answer(script(...replies).ask, [], "hi", why);
      assertEquals(got.text, null, error);
      assertEquals(got.error, error);
      assertEquals(got.usage.length, billed, error);
    }
  },
);

Deno.test("Claude can't go round in circles: the last call has to be words", async () => {
  const again = uses(["show_choices", { by: "product" }]);
  const c = script(again, again, said("Which kind of financing are you looking at?"));
  const got = await answer(c.ask, [], "help", why);
  assert(got.text);
  assertEquals(
    c.sent.map((s) => s.tools),
    [true, true, false],
  );
  assertEquals(MAX_CALLS, 3);
  // and no new call starts once the visitor has waited long enough
  const late = await answer(script(again).ask, [], "help", why, () => true);
  assertEquals(late.error, "Claude took too long.");
  assertEquals(late.usage.length, 1);
});

Deno.test("words beside a tool call are used when none follow it", async () => {
  const first = uses(["show_choices", { by: "product" }]);
  const c = script(
    { ...first, content: [{ type: "text", text: "Which kind first?" }, ...first.content] } as never,
    said(""),
  );
  assertEquals((await answer(c.ask, [], "cost?", why)).text, "Which kind first?");
});

Deno.test("under an answer: one thing to look at, or two costs side by side", () => {
  const cost = (amount: number) =>
    ({ type: "cost", key: "term", use: "", amount, t: 36, rate: null }) as const;
  const pick = { type: "choices", by: "product" } as const;
  assertEquals(tidyCards([pick, cost(1e5)]), [cost(1e5)]);
  assertEquals(tidyCards([cost(1e5), cost(1e5)]), [cost(1e5)]);
  assertEquals(tidyCards([cost(1e5), cost(2e5), cost(3e5)]), [cost(2e5), cost(3e5)]);
  assertEquals(tidyCards([pick, pick]), [pick]);
});

Deno.test("answers Lamp must not give are stopped", () => {
  for (const bad of [
    "You're approved for $250,000.",
    "Good news, you qualify for an SBA loan.",
    "You'll qualify with those numbers.",
    "That gets you guaranteed approval.",
    "Lamp is a direct lender.",
    "We lend up to $5 million.",
    "A merchant cash advance is a loan you repay daily.",
    "Ask us about a revenue-based loan.",
    "Please send your Social Security number here.",
    "See https://example.com/apply for more.",
    "Write to deals@example.com.",
    "Call (201) 555-0123.",
    "x".repeat(1300),
    "   ",
  ])
    assertEquals(checkAnswer(bad), null, bad);
});

Deno.test("honest answers get through, tidied", () => {
  for (const ok of [
    "You may qualify for an SBA 7(a) loan. A funder decides after reading your file.",
    "I can't promise you're approved. A funder decides that.",
    "What you qualify for depends on your revenue and time in business.",
    "Lamp is a brokerage, not a lender.",
    "A merchant cash advance is a purchase of your future sales, not a loan.",
    "Please don't share your Social Security number here.",
    `Call ${SITE.phone} or write to ${SITE.email}.`,
    "You can start at getlamp.app/application.",
    "Once you're approved by a funder, you choose.",
  ])
    assertEquals(checkAnswer(ok), ok);
  assertEquals(
    checkAnswer("**Yes** \u2014 it's an example.\n\n\n\nOver 12 months."),
    "Yes, it's an example.\n\nOver 12 months.",
  );
});

Deno.test(
  "private numbers are caught before anything is saved or sent; money and phones pass",
  () => {
    for (const s of [
      "my ssn is 123-45-6789",
      "123 45 6789",
      "EIN 12-3456789",
      "4111 1111 1111 1111",
      "4111111111111111",
      "123456789",
      "account 12345678",
    ])
      assert(holdsPrivateNumber(s), s);
    for (const s of [
      "I need $10,000,000 for a building",
      "$123456789 in sales",
      "we do 2,500,000 a year",
      "call me at 201-555-0123",
      "2015550123",
      "a factor of 1.25 on 400000 over 52 weeks",
    ])
      assert(!holdsPrivateNumber(s), s);
  },
);

Deno.test("what Claude is told: Lamp's facts, the limits, and no date or key", () => {
  for (const s of [
    SITE.phone,
    SITE.email,
    SITE.legalName,
    "brokerage, not a lender",
    "You are an AI, not a person",
    "never a loan",
    `${LP.PRIME}% now`,
    "Existing advances",
    "across the United States",
  ])
    assert(SYSTEM.includes(s), s);
  assert(!/sk-ant|202\d-\d\d/.test(SYSTEM));
  for (const t of TOOLS) assert(t.strict && t.input_schema.additionalProperties === false, t.name);
});

Deno.test("the bill: all calls of a question at the brief's prices, and a booking above it", () => {
  const b = bill([usage, usage]);
  assertEquals(b.input, 2000);
  assertEquals(Number(b.cost.toFixed(4)), 0.0136);
  assertEquals(bill([]).cost, 0);
  assert(brain.includes("{ input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 }"));
  assert(b.cost < RESERVE_USD);
  assert(migration.includes(`s.monthly_cap_usd - ${RESERVE_USD}`));
});

Deno.test("its own limit, apart from Lamp's other AI jobs", () => {
  assert(migration.includes("monthly_cap_usd numeric(8, 2) not null default 50"));
  assert(!/brain_briefs|brain_drafts|statement_reads/.test(migration));
  assert(!/BRAIN_MONTHLY|STATEMENT_MONTHLY|monthSpend/.test(server));
  assertEquals([capFrom("75"), capFrom(0), capFrom("49.6")], [75, 0, 50]);
  assertEquals(
    [capFrom(""), capFrom("-1"), capFrom("9999"), capFrom("abc"), capFrom(null)],
    [null, null, null, null, null],
  );
});

Deno.test("the database keeps it shut: only Lamp's server reads or writes", () => {
  for (const t of ["help_chat_settings", "help_chats", "help_chat_turns"])
    assert(migration.includes(`alter table public.${t} enable row level security`), t);
  assert(!/grant [^;]* to (?:anon|authenticated)/.test(migration));
  const made = [...migration.matchAll(/create or replace function public\.(\w+)/g)].map(
    (m) => m[1]!,
  );
  assertEquals(made.length, 4);
  for (const f of made)
    assert(
      new RegExp(`revoke all on function public\\.${f}\\([^;]*anon, authenticated;`).test(
        migration,
      ),
    );
});

Deno.test("the page says it's an AI, that chats are saved, and what to leave out", () => {
  assert(page.includes("This is an AI and it can make mistakes."));
  assert(page.includes("Lamp saves these chats."));
  assert(page.includes("not an offer or an approval"));
  assert(page.includes("Please leave out Social Security and account numbers."));
  assert(page.includes(`"/api/help-chat"`));
  assert(html.includes(`maxlength="${MAX_QUESTION}"`));
  const privacy = html.slice(html.indexOf('data-page="privacy"'));
  for (const s of ["Chats with the Lamp helper", "Anthropic", "180 days"])
    assert(privacy.includes(s), s);
  assert(migration.includes("interval '180 days'"));
});

Deno.test("an admin sees why a question got a prepared answer", () => {
  assertEquals(reasonLine({ state: "ai", reason: null }), null);
  assertEquals(
    reasonLine({ state: "prepared", reason: "month_limit" }),
    "Prepared answer shown. This month's limit was used up.",
  );
  assertEquals(
    reasonLine({ state: "failed", reason: "Claude declined to answer." }),
    "Prepared answer shown. Claude declined to answer.",
  );
  assertEquals(cardLines([{ type: "choices", by: "purpose" }]), ["Asked what the money is for"]);
  assertEquals(cardLines("junk"), []);
  assertEquals(cardLines([null, { type: "other" }]), []);
});
