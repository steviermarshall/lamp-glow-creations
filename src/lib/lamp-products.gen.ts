/* eslint-disable */
// @ts-nocheck
// The help chat's server copy of the calculator's maths: public/site/products.js, word for word,
// between this note and the export. Don't edit it here. Change products.js, then copy it in again;
// tests/help-chat.test.ts fails while the two differ.
import type { Products } from "@/lib/help-chat";
const window: { LampProducts?: Products } = {};
// ---- products.js starts here
// products.js: every kind of financing, with its own amounts, lengths and pricing, and the maths for each.
// The numbers follow lamp/product-terms/TERMS.md. SBA limits were read on sba.gov on Dec 22, 2026.
// Everything else is a common market range, shown as an example until Lamp's own funders confirm it.
(() => {
  "use strict";
  const PRIME = 7.25;                                   // the one place to change when prime moves (7.25% since Dec 10, 2026)
  const R504 = { 120: 6.58, 240: 6.65, 300: 6.66 };     // SBA 504 fixed rates for Dec 2026, as a 504 lender published them
  const usd = (n) => "$" + Math.round(n).toLocaleString("en-US"), mil = (n) => (n >= 1e6 ? "$" + +(n / 1e6).toFixed(2) + " million" : usd(n));
  // the most the SBA lets a lender charge on a variable-rate 7(a) loan: prime plus a spread set by size
  const cap = (a) => PRIME + (a <= 5e4 ? 6.5 : a <= 25e4 ? 6 : a <= 35e4 ? 4.5 : 3);
  const pay = (a, rate, months) => { const r = rate / 1200; return r ? a * r / (1 - Math.pow(1 + r, -months)) : a / months; };
  const span = (from, to, by) => { const o = []; for (let x = from; x <= to + 1e-9; x += by) o.push(x); return o; };
  const STEPS = [...span(5e4, 495e3, 5e3), ...span(5e5, 99e4, 1e4), ...span(1e6, 2975e3, 25e3), ...span(3e6, 1e7, 5e4)], CARD = [...span(1e3, 19e3, 1e3), ...span(2e4, 1e5, 5e3)];
  const amounts = (lo, hi) => STEPS.filter((x) => x >= lo && x <= hi);
  const years = (m) => m < 12 || m % 6 ? m + " months" : m === 12 ? "1 year" : +(m / 12).toFixed(1) + " years", weeks = (w) => w === 52 ? "12 months" : w + " weeks", pct = (r) => +r.toFixed(2) + "%";
  const OWN = "You set the rate. It isn't a quote from Lamp.";

  // ---------- the products. "use" is the second choice inside a product, because it changes the terms
  const P = {
    sba: { tab: "SBA", name: "SBA financing", ask: "What's it for?", first: "property", uses: {
      property: { tab: "Commercial real estate", name: "SBA 7(a) for commercial real estate", short: "SBA 7(a)", hero: "for real estate", a: amounts(5e4, 1e7), t: span(60, 300, 12), t0: 300, limit: "up to 25 years, $5 million on one loan, $10 million with SBA 504", why: "Buy, build or refinance a building your business uses." },
      equipment: { tab: "Equipment", name: "SBA 7(a) for equipment", short: "SBA 7(a)", hero: "for equipment", a: amounts(5e4, 1e7), t: span(12, 120, 12), t0: 120, limit: "up to 10 years, $5 million on one loan, $10 million with SBA 504", why: "Machinery and vehicles. Longer than 10 years only if the equipment lasts longer." },
      working: { tab: "Working capital or a buyout", name: "SBA 7(a) for working capital or a buyout", short: "SBA 7(a)", hero: "for working capital", a: amounts(5e4, 5e6), t: span(12, 120, 12), t0: 120, limit: "up to $5 million, up to 10 years", why: "Working capital, inventory, or buying a business." },
      s504: { tab: "SBA 504", name: "SBA 504", short: "SBA 504", hero: "with SBA 504", a: amounts(5e4, 5e6), t: [120, 240, 300], t0: 300, limit: "about $5 million, 10, 20 or 25 years, fixed rate", why: "Property, construction and long-life equipment. Not working capital or inventory." } } },
    term: { tab: "Term loan", name: "Term loan", a: amounts(5e4, 3e6), t: span(12, 60, 6), t0: 36, r: [5, 25, 10], limit: "1 to 5 years", why: "One amount up front, repaid in equal payments on a set schedule." },
    line: { tab: "Line of credit", name: "Line of credit", aLabel: "How much you'd draw", tLabel: "Paid back over", a: amounts(5e4, 3e6), t: span(6, 24, 3), t0: 12, r: [5, 25, 12], example: true, limit: "often 6 to 24 months", why: "A limit to draw from when you need it. You pay only on what you've drawn." },
    equipment: { tab: "Equipment financing", name: "Equipment financing", a: amounts(5e4, 3e6), t: span(24, 84, 12), t0: 60, r: [5, 25, 10], example: true, limit: "often 2 to 7 years", why: "Pays for the machine or vehicle over the years you use it." },
    revenue: { tab: "Revenue-based financing", name: "Revenue-based financing", ask: "Which kind?", first: "revenue", uses: {
      revenue: { tab: "Revenue-based financing", name: "Revenue-based financing", short: "Revenue-based", hero: "", per: "week", why: "Payments follow your sales, so they fall in a slow week." },
      mca: { tab: "Merchant cash advance", name: "Merchant cash advance", short: "Merchant cash advance", hero: "as a merchant cash advance", per: "business day", why: "Usually paid each business day, from your account or card sales." } },
      a: amounts(5e4, 3e6), t: span(8, 52, 2), t0: 40, f: [1.1, 1.5, 1.28], limit: "weeks, up to 12 months", why: "Funders buy part of your future sales for a fixed total. It's fast, and it usually costs the most." },
    cards: { tab: "Business credit cards", name: "Business credit cards", aLabel: "Spent in a month", tLabel: "Left unpaid after the statement", a: CARD, a0: 25e3, t: span(0, 100, 10), t0: 0, r: [12, 32, 22], example: true, limit: "no set length, one statement a month", why: "Everyday spending on the business's own account." },
    // you sell unpaid invoices: most of the money now, the rest minus a fee when the customer pays
    factoring: { tab: "Invoice factoring", name: "Invoice factoring", aLabel: "Invoices you'd sell", tLabel: "Your customer pays in", a: amounts(5e4, 3e6), t: [30, 45, 60, 75, 90], t0: 45, fee: [1, 5, 3], now: .85, example: true, limit: "often 30 to 90 days", why: "Sell unpaid invoices to other businesses or government and get most of the money now." }
  };
  const ORDER = ["sba", "term", "line", "equipment", "factoring", "revenue", "cards"];
  // one flat description of what is chosen: the product, and the use inside it
  // past $5 million, SBA property and equipment projects are a 7(a) loan and a 504 loan together
  const spec = (key, use, amount = 0) => {
    if (!P[key]) key = "sba"; const p = P[key]; if (!p.uses) return { key, use: "", ...p }; const u = p.uses[use] ? use : p.first, s = { ...p, ...p.uses[u], key, use: u, uses: p.uses };
    if (key === "sba" && amount > 5e6 && (u === "property" || u === "equipment")) Object.assign(s, { both: true, name: "SBA 7(a) and 504 together", short: "7(a) and 504", t: u === "property" ? [120, 240, 300] : [120], why: "Up to $5 million from each. The 7(a) loan comes first." }); return s;
  };
  const near = (list, v) => { let b = 0; for (let i = 1; i < list.length; i++) if (Math.abs(list[i] - v) <= Math.abs(list[b] - v)) b = i; return b; };
  const top = (s) => s.a[s.a.length - 1];
  const rateOf = (s, a) => s.key === "sba" ? (s.use === "s504" ? null : { label: s.both ? "Yearly rate on the 7(a) part" : "Yearly interest rate", min: 6, max: cap(Math.min(a, 5e6)), step: .25, def: cap(Math.min(a, 5e6)) }) : s.fee ? { label: "Fee for each 30 days", min: s.fee[0], max: s.fee[1], step: .25, def: s.fee[2] } : s.f ? { label: "Factor on the total", min: s.f[0], max: s.f[1], step: .01, def: s.f[2], factor: true } : { label: "Yearly interest rate", min: s.r[0], max: s.r[1], step: .25, def: s.r[2] };

  // ---------- the maths. rate: null means "use the usual one"
  // raw: keep the amount as asked instead of moving it to the nearest stop on the slider
  function work(key, use, amount, len, rate, raw) {
    const s = spec(key, use, amount), a = raw ? Math.min(top(s), amount) : s.a[near(s.a, amount)], t = s.t[near(s.t, len == null ? s.t0 : len)], R = rateOf(s, a), r = R ? Math.min(R.max, Math.max(R.min, rate == null ? R.def : rate)) : R504[t], o = { s, a, t, r, R, unit: "month" };
    if (s.f) { // a purchase of future sales: a fixed total, never an interest rate
      const n = s.per === "week" ? t : t * 5; o.total = a * r; o.pay = o.total / n; o.unit = s.per; o.len = weeks(t);
      return Object.assign(o, { cost: o.total - a, head: `You'd pay each ${s.per}, on average`, rows: [["You receive", a, "p"], ["Fixed cost", o.total - a, "c"], ["Total you pay back", o.total]], terms: `${r.toFixed(2)} times the amount, over ${o.len}`, note: `A purchase of future sales, not a loan, so it has a fixed total and no interest rate. ${s.why} The factor is an example you set, not a quote.` });
    }
    if (s.fee) {
      const c = a * r / 100 * t / 30, n = a * s.now; return Object.assign(o, { pay: n, total: a, cost: c, len: t + " days", unit: "up front", head: "You'd get now", rows: [["Invoices you sell", a, "p"], ["When your customer pays", a - n - c], ["Fee", c, "c"], ["You keep in all", a - c]], terms: `${pct(r)} for each 30 days, over ${t} days`, note: "An example with 85% paid up front. You set the fee. The share and the fee vary by factoring company, and the fee grows until your customer pays." });
    }
    if (s.key === "cards") {
      const left = a * t / 100, i = left * r / 1200; return Object.assign(o, { pay: a - left, total: a + i, cost: i, len: "one statement", head: "You'd pay on the statement", rows: [["You spent", a, "p"], ["Carried to next month", left], ["Interest on that, for a month", i, "c"]], terms: t ? `${pct(r)} a year on what's left` : "no interest when it's paid in full", note: "Cards have no set length: you get one statement a month. The rate is an example you set, not a quote." });
    }
    o.len = years(t);
    if (s.both) {
      const b = a - 5e6, x = pay(5e6, r, t), y = pay(b, R504[t], t); o.pay = x + y; o.total = o.pay * t; o.cost = o.total - a;
      return Object.assign(o, { head: "You'd pay each month", rows: [["7(a) part, at " + pct(r), 5e6, "p"], ["504 part, fixed at " + pct(R504[t]), b, "p"], ["Interest", o.cost, "c"], ["Total you repay", o.total]], terms: `7(a) at ${pct(r)} and 504 at ${pct(R504[t])}, over ${o.len}`, note: "The 7(a) loan comes first. A 504 loan pays only for property, construction or long-life equipment, and you put in at least 10%. " + PEAK });
    }
    o.pay = pay(a, r, t); o.total = o.pay * t; o.cost = o.total - a;
    Object.assign(o, { head: "You'd pay each month", rows: [["You receive", a, "p"], ["Interest", o.cost, "c"], ["Total you repay", o.total]], terms: `${pct(r)}, over ${o.len}` });
    if (s.use === "s504") { o.terms = `fixed ${pct(r)}, over ${o.len}`; o.rows.splice(1, 0, ["Whole project, at least", a / .4]); o.note = `This is only the SBA-backed part, up to 40% of a project. A private lender covers about 50% and you put in at least 10%. The rate is fixed, as published by a 504 lender for December 2026.`; }
    else if (s.key === "sba") o.note = `${PEAK} With prime at ${pct(PRIME)}, the SBA's ceiling at this size is ${pct(cap(a))}.${t >= 180 ? " Paying off 25% or more in the first three years adds a fee." : ""}`;
    else o.note = `Equal monthly payments. ${s.example ? "The lengths are common examples, not Lamp's own terms yet. " : ""}${OWN}`;
    return o;
  }
  const PEAK = "SBA 7(a) rates usually move with prime, so payments can change.";
  const say = (o) => o.s.fee ? `${usd(o.pay)} up front on ${usd(o.a)} of invoices, ${o.terms}` : o.s.key === "cards" ? `${usd(o.pay)} due on the statement, ${o.terms}` : `${usd(o.pay)} a ${o.unit} at ${o.terms}`.replace("at fixed", "at a fixed").replace("at 7(a)", "with the 7(a)");

  // ---------- reading what someone wrote
  const has = (t, r) => r.test(t);
  function product(t) {
    const p504 = has(t, /\b504\b/), p7a = has(t, /\b7\s*\(?\s*a\b\)?/); if (p504 && p7a) return ["sba", "both"]; if (p504) return ["sba", "s504"]; if (p7a || has(t, /\bsba\b|small business administration/)) return ["sba", ""];
    if (has(t, /merchant cash|\bmca\b|cash advance/)) return ["revenue", "mca"]; if (has(t, /revenue[- ]based|\brbf\b/)) return ["revenue", "revenue"];
    if (has(t, /lines? of credit|credit lines?/)) return ["line", ""]; if (has(t, /equipment (financing|loan|lease)/)) return ["equipment", ""]; if (has(t, /credit cards?|business cards?/)) return ["cards", ""]; if (has(t, /factoring|invoices?\b/)) return ["factoring", ""]; if (has(t, /term (loan|financing)/)) return ["term", ""]; return null;
  }
  // two different kinds in one question: they want them compared
  const both = (t) => ORDER.filter((k) => ({ sba: /\bsba\b|7\s*\(?a\)?|\b504\b/, term: /term loan/, line: /lines? of credit|credit lines?/, equipment: /equipment (financing|loan|lease)/, revenue: /merchant cash|\bmca\b|cash advance|revenue[- ]based/, cards: /credit cards?/, factoring: /factoring|invoices?\b/ })[k].test(t));
  function purpose(t) {
    if (has(t, /real estate|propert|\bland\b|construct|mortgage|(buy|purchase|own|refinance|for|build)\w*\s+(a|an|my|our|the|new|another|bigger|its)?\s*(\w+\s)?(building|warehouse|office|storefront|shop space)|\bbuildings?\b/)) return "property";
    if (has(t, /buy ?-?out|acqui|(buy|purchase)\w*\s+(a|an|another|out|the|my)?\s*(\w+\s)?(business|company|competitor|practice|partner|franchise)/)) return "buyout";
    if (has(t, /equipment|\btrucks?\b|machine|vehicle|\bvans?\b|tractor|forklift|trailer|oven/)) return "equipment";
    if (has(t, /working capital|payroll|inventory|cash ?flow|day-to-day|slow season|cover (rent|bills)|operating cost|marketing|hiring|\bhire\b|stock up/)) return "working";
    if (has(t, /everyday|supplies|travel|small (purchases|expenses)|subscriptions/)) return "daily"; return "";
  }
  // every dollar figure, sorted into "what they want" and "what they bring in"
  function money(s) {
    const o = { amount: 0, sales: 0 }, re = /\$?\s*(\d[\d,]*\.?\d*)\s*(k|thousand|mm|mil|million|m|billion|bn|b)?\b/gi; let m;
    while ((m = re.exec(s))) {
      let n = parseFloat(m[1].replace(/,/g, "")); const u = (m[2] || "").toLowerCase(), after = s.slice(re.lastIndex, re.lastIndex + 22), before = s.slice(Math.max(0, m.index - 34), m.index);
      if (/^\s*(%|percent|years?|yrs?|months?|weeks?|days?)/i.test(after) && !u) continue; if (u[0] === "k" || u[0] === "t") n *= 1e3; else if (u[0] === "m") n *= 1e6; else if (u[0] === "b") n *= 1e9; if (n < 1e3) continue;
      const mo = /^\s*(a|per|each|every|\/)?\s*(month|mo\b)/i.test(after), yr = /^\s*(a|per|each|every|\/|in)?\s*(year|yr|annual)/i.test(after), brings = /(sales|revenue(?![- ]based)|gross|deposits|bring(ing)? in|we make|i make|we do|i do|doing|making)[^.$]{0,16}$/i.test(before) || /^\s*(a|per|in|of)?\s*(month|year)?\w*\s*(in|of)?\s*(sales|revenue(?![- ]based)|deposits)/i.test(after);
      if (mo || yr || brings) o.sales = yr || (brings && !mo && n >= 1e6) ? n / 12 : n; else if (!o.amount && n >= 1e4) o.amount = n;
    }
    return o;
  }
  function read(s) {
    const t = s.toLowerCase(), m = money(s), o = { product: product(t), purpose: purpose(t), ...m, fast: has(t, /\bfast\b|urgent|asap|this week|tomorrow|right away|in a few days/) }, W = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
    const w = t.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (x) => W[x]);
    let a = w.match(/(\d+(?:\.\d+)?)\s*\+?\s*(year|yr|month)s?[^.]{0,12}(in business|old|open|operating|running)/) || w.match(/(?:in business|open|operating|running|been around)[^.\d]{0,22}(\d+(?:\.\d+)?)\s*\+?\s*(year|yr|month)/) || w.match(/(\d+)[ -](year|yr)s?[ -]old/);
    if (a) o.age = a[2] === "month" ? a[1] / 12 : +a[1]; if (has(w, /less than (a|1) year|start-?up|just (started|opened)|brand new|not open yet/)) o.age = .5; if (has(w, /less than 2 years|under 2 years|1 to 2 years/)) o.age = 1.5; if (has(w, /(more than|over) 2 years/)) o.age = o.age > 2 ? o.age : 2.5;
    if (o.age == null) { a = w.match(/(\d+(?:\.\d+)?)\s*-?\s*(year|yr|month|week)/); if (a) o.len = { n: +a[1], unit: a[2] === "yr" ? "year" : a[2] }; }
    a = w.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)/); if (a) o.rate = +a[1]; a = w.match(/factor[^.\d]{0,12}(1\.\d+)|(1\.\d+)\s*factor/); if (a) o.factor = +(a[1] || a[2]); return o;
  }

  // ---------- which kinds may fit, from what they've said. A starting point, never an approval
  function fit(c) {
    const L = [], add = (key, use, why) => { if (!L.some((x) => x.key === key && x.use === use)) L.push({ key, use, why }); }, big = c.amount > 5e6, mid = c.amount > 3e6, want = c.purpose || "working", young = c.age != null && c.age < 2;
    if (big) { if (want === "property" || want === "equipment") add("sba", want, "two SBA loans, up to $10 million between them"); else add("sba", "working", "tops out at $5 million, so the rest would need another source"); }
    else if (want === "property") { add("sba", "property", "up to 25 years to pay it back"); add("sba", "s504", "a fixed rate for 10, 20 or 25 years"); }
    else if (want === "equipment") { if (!mid) add("equipment", "", "often 2 to 7 years, about as long as you'll use it"); add("sba", "equipment", "up to 10 years, if you can wait a few weeks"); if (mid) add("sba", "s504", "a fixed rate, for equipment with a long life"); else add("term", "", "1 to 5 years, one set schedule"); }
    else if (want === "buyout") { add("sba", "working", "up to 10 years for buying a business"); if (!mid) add("term", "", "1 to 5 years, one set schedule"); }
    else if (want === "daily") { if (!mid) { add("cards", "", "one statement a month, no interest when it's paid in full"); add("line", "", "draw it only when you need it"); } }
    else { if (!mid) add("line", "", "draw it only when you need it"); add("sba", "working", "up to 10 years, if you can wait a few weeks"); if (!mid) add("revenue", "revenue", "weeks up to 12 months, fast, usually costs the most"); }
    if (!mid && (c.fast || young) && want !== "daily") { if (!L.some((x) => x.key === "revenue")) add("revenue", "revenue", "goes mostly by your recent sales"); if (c.fast) L.sort((a, b) => (b.key === "revenue") - (a.key === "revenue")); else L.sort((a, b) => (a.key === "sba" || a.key === "term") - (b.key === "sba" || b.key === "term")); }
    return L.slice(0, 3).map((x) => ({ ...x, s: spec(x.key, x.use, c.amount) }));
  }
  window.LampProducts = { PRIME, P, ORDER, amounts, spec, near, top, rateOf, work, say, read, both, fit, usd, mil, years, weeks, pct, cap };
})();
// ---- products.js ends here
export const LampProducts: Products = window.LampProducts!;
