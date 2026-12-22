// pages.js: what moves and answers on the inner pages of the Lamp site. Own code, no library.
// Every number comes from products.js, so the front page and these pages can't disagree.
// Nothing typed here is sent or stored. The application and sign-in are the site's own pages, outside this file.
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, LP = window.LampProducts, { usd, pct, PRIME } = LP;
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const P = (id) => $(`[data-page="${id}"]`), lamp = (v) => window.__desk && window.__desk.go(v), gap = () => innerWidth < 701 ? 84 : 96;
  const toTop = (el) => { const y = el.getBoundingClientRect().top + scrollY - gap(); if (scrollY > y || el.getBoundingClientRect().top > innerHeight * .6) scrollTo({ top: Math.max(0, y), behavior: calm ? "instant" : "smooth" }); };
  let at = "home";

  // ---- the numerals light when their step arrives
  if (!calm && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("lit", e.isIntersecting || e.boundingClientRect.top < 0)), { rootMargin: "0px 0px -38% 0px" });
    $$("[data-gate]").forEach((el) => io.observe(el));
  } else $$("[data-gate]").forEach((n) => n.classList.add("lit"));

  // ---- About: a lamp you move over the fine print
  const fine = $(".print"), rows = $$(".print li"), all = $("[data-fine-all]"); let bx = 0, by = 0, tx = 0, ty = 0, bf = 0, intro = 0, touched = false;
  const paint = () => { fine.style.setProperty("--x", bx + "px"); fine.style.setProperty("--y", by + "px"); for (const li of rows) for (const el of li.children) { el.style.setProperty("--mx0", bx - el.offsetLeft + "px"); el.style.setProperty("--my0", by - el.offsetTop + "px"); } };
  const step = () => {
    bf = 0; if (at !== "about") return;
    if (intro) { const k = Math.min(1, (performance.now() - intro) / 5200), w = fine.clientWidth, h = fine.clientHeight; tx = w * (.22 + .3 * (.5 - .5 * Math.cos(k * Math.PI * 2))); ty = h * (.14 + .72 * k); if (k >= 1) intro = 0; }
    bx += (tx - bx) * .18; by += (ty - by) * .18; paint(); if (intro || Math.abs(tx - bx) + Math.abs(ty - by) > .3) bf = requestAnimationFrame(step);
  };
  const run = () => { if (!bf) bf = requestAnimationFrame(step); };
  const beam = () => { touched = false; intro = 0; requestAnimationFrame(() => { const w = fine.clientWidth, h = fine.clientHeight; fine.style.setProperty("--rx", w * 1.5 + "px"); bx = tx = w * .24; by = ty = h * .14; paint(); }); };
  if (!calm && "IntersectionObserver" in window) new IntersectionObserver((es) => { if (es[0].isIntersecting && !touched && at === "about") { intro = performance.now(); run(); } }, { threshold: .45 }).observe(fine);
  { const mv = (e) => { touched = true; intro = 0; const r = fine.getBoundingClientRect(); tx = e.clientX - r.left; ty = e.clientY - r.top; run(); }; fine.addEventListener("pointermove", mv, { passive: true }); fine.addEventListener("pointerdown", mv, { passive: true }); }
  const showAll = (on) => { fine.classList.toggle("is-all", on); all.setAttribute("aria-pressed", String(on)); all.textContent = on ? "Show the fine print" : "Show it all in plain English"; };
  all.addEventListener("click", () => showAll(!fine.classList.contains("is-all"))); if (calm) showAll(true);

  // ---- Financing options: say what the money is for, the kinds that often fit light up
  const prods = $(".plist"), out = $(".needout"), first = out.textContent;
  $$("[data-need]").forEach((b, _, bs) => b.addEventListener("click", () => {
    const on = b.getAttribute("aria-pressed") !== "true", ids = on ? b.dataset.need.split(" ") : [], names = [];
    bs.forEach((x) => x.setAttribute("aria-pressed", String(on && x === b))); prods.classList.toggle("picking", on);
    $$(".prod", prods).forEach((d) => { const f = ids.includes(d.id); d.classList.toggle("fit", f); if (f) names.push([d.id, $(".pn", d).textContent]); });
    if (!on) { out.textContent = first; return; }
    out.textContent = "Often a fit: "; names.forEach(([id, n], i) => { if (i) out.append(" and "); const a = document.createElement("a"); a.href = "#" + id; a.textContent = n; out.append(a); }); out.append(". An estimate, not an offer.");
  }));

  // ---- Partners: doors light one after another, then the wire runs
  const doors = $$(".doors .door"), wire = $(".wire");
  if (!calm && "IntersectionObserver" in window) {
    const d = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; d.unobserve(e.target); setTimeout(() => e.target.classList.add("lit"), innerWidth >= 900 ? doors.indexOf(e.target) * 260 : 0); }), { threshold: .3 }); doors.forEach((x) => d.observe(x));
    const w = new IntersectionObserver((es) => { if (es[0].isIntersecting) { wire.classList.add("lit"); w.disconnect(); } }, { threshold: .4 }); w.observe(wire);
  } else [...doors, wire].forEach((e) => e.classList.add("lit"));

  // ================================================================ Offer Check
  const Q = [
    { key: "amount", title: "How much are you looking for?", sub: "A ballpark is fine. You can change it later.", o: [["lt-100k", "Under $100k"], ["100-250k", "$100k to $250k"], ["250-500k", "$250k to $500k"], ["500k-1m", "$500k to $1M"], ["1m-5m", "$1M to $5M"], ["5m-10m", "$5M to $10M"]] },
    { key: "product", title: "Which product do you have in mind?", sub: "Each one has its own amounts, lengths and pricing. Not sure? We’ll show you what fits.", o: [["any", "Show me what fits"], ...LP.ORDER.map((k) => [k, LP.P[k].name])] },
    { key: "purpose", title: "What’s it for?", o: [["expansion", "Growth or a new location"], ["property", "Commercial real estate"], ["equipment", "Equipment or vehicles"], ["acquisition", "Buying a business"], ["inventory", "Inventory & supplies"], ["cash-flow", "Working capital & payroll"], ["other", "Something else"]] },
    { key: "revenue", title: "What’s your average monthly revenue?", sub: "A recent average is fine.", o: [["lt-50k", "Under $50k"], ["50-100k", "$50k to $100k"], ["100-250k", "$100k to $250k"], ["250-500k", "$250k to $500k"], ["500k-1m", "$500k to $1M"], ["1m-plus", "$1M or more"]] },
    { key: "tib", title: "How long have you been in business?", o: [["lt-1y", "Under 1 year"], ["1-2y", "1 to 2 years"], ["2-5y", "2 to 5 years"], ["5-10y", "5 to 10 years"], ["10y-plus", "10 years or more"]] },
    { key: "credit", title: "Roughly where’s the main owner’s personal credit?", sub: "Your best guess. Answering this doesn’t touch anyone’s credit.", o: [["lt-600", "Under 600"], ["600-649", "600 to 649"], ["650-699", "650 to 699"], ["700-plus", "700 or more"], ["unsure", "Not sure"]] },
    { key: "industry", title: "What kind of business?", o: [["construction", "Construction & contracting"], ["manufacturing", "Manufacturing"], ["wholesale", "Wholesale & distribution"], ["trucking", "Logistics & transportation"], ["medical", "Healthcare"], ["retail", "Retail or e-commerce"], ["restaurant", "Restaurants & hospitality"], ["other", "Something else"]] },
    { key: "timeline", title: "When do you need it?", o: [["month", "Within a month"], ["quarter", "1 to 3 months"], ["exploring", "Just seeing my options"]] }
  ];
  const label = (k, v) => ((Q.find((q) => q.key === k).o.find((o) => o[0] === v)) || [])[1];
  const M = 1e6, AMT = { "lt-100k": 1e5, "100-250k": 25e4, "250-500k": 5e5, "500k-1m": M, "1m-5m": 5 * M, "5m-10m": 10 * M }, REV = { "lt-50k": 25e3, "50-100k": 75e3, "100-250k": 175e3, "250-500k": 375e3, "500k-1m": 75e4, "1m-plus": 12e5 };
  const short = (n) => n >= M ? "$" + +(n / M).toFixed(2) + "M" : "$" + Math.round(n / 1e3) + "k", LEVEL = ["Harder today", "Possible", "Often a fit"];
  function judge(R) {
    const amt = AMT[R.amount], rev = REV[R.revenue], y2 = ["2-5y", "5-10y", "10y-plus"].includes(R.tib), y1 = y2 || R.tib === "1-2y", good = ["650-699", "700-plus"].includes(R.credit), low = R.credit === "lt-600";
    const prop = R.purpose === "property", eq = R.purpose === "equipment", day = ["cash-flow", "inventory"].includes(R.purpose), core = y2 && good ? 2 : y1 && !low ? 1 : 0, wants = y2 ? (good ? "" : "Stronger personal credit would help.") : "Funders often want two years in business.";
    // one worked example, straight from the same maths as the calculator
    const ex = (key, use, a, r, m, more) => { const o = LP.work(key, use, a, m, r, true), s = o.pay / rev; return { t: `Example: ${short(o.a)} over ${o.len} at ${pct(o.r)} is about ${usd(o.pay)} a month, ${s < .01 ? "under 1" : Math.round(s * 100)}% of the revenue you gave.${more || ""}`, heavy: s > .25 }; }, J = {};
    { const both = prop || eq, big = amt > 5 * M, a = Math.min(amt, 5 * M); let l = core, why = wants || "Your time in business and credit are where many SBA lenders start.";
      if (big && !both) { l = Math.min(l, 1); why = "SBA stops at $5M for this use, so the rest would need another kind of financing. " + wants; } if (R.timeline === "month") why += " SBA often takes weeks, so a month is tight.";
      J.sba = { l, lim: both ? "Up to $5M on a 7(a), or $10M with a 504" : "Up to $5M", term: prop ? "Up to 25 years" : eq ? "10 years, longer if it lasts longer" : R.purpose === "expansion" ? "10 years, or 25 to buy or build" : "Up to 10 years", why, e: ex("sba", prop ? "property" : eq ? "equipment" : "working", a, null, prop ? 300 : 120, big && both ? " That is the 7(a) part alone." : "") }; }
    J.term = { l: core, lim: "Set by your financials", term: "1 to 5 years", why: wants || "Good for a planned project with a clear cost.", e: ex("term", "", Math.min(amt, 3 * M), 10, 60) }; if (prop) { J.term.l = Math.min(1, core); J.term.why = "Five years is short for real estate. SBA financing can run up to 25."; }
    J.equipment = { l: y1 && !low ? 2 : 1, lim: "Based on the seller’s quote", term: "About 2 to 7 years, as an example", why: "The equipment helps secure it.", e: ex("equipment", "", Math.min(amt, 3 * M), 10, 84) };
    J.line = { l: y1 && !low ? (day ? 2 : 1) : 0, lim: "A limit set by your financials", term: "Draws over 6 to 24 months, as an example", why: y1 ? (low ? "Funders usually look for fair credit." : "Good for swings and large orders. You pay only on what you draw.") : "Funders usually want a year in business." };
    J.cards = { l: good ? 2 : low ? 0 : 1, lim: "A limit the card company sets", term: "No set term, a statement each month", why: good ? "For everyday company spending, not a large project." : "Card companies often check the owner’s personal credit." };
    J.factoring = { l: day ? 2 : 1, lim: "Most of each invoice up front", term: "Often 30 to 90 days", why: "You need unpaid invoices to other businesses or government." };
    { const hi = Math.min(Math.round(rev * 1.25 / 5e3) * 5e3, amt), lo = Math.max(5e3, Math.min(Math.round(rev * .5 / 5e3) * 5e3, hi)), no = prop || R.purpose === "acquisition";
      J.revenue = { l: no ? 0 : R.tib === "lt-1y" ? 1 : day ? 2 : 1, lim: short(lo) === short(hi) ? `Around ${short(lo)} on your revenue` : `Roughly ${short(lo)} to ${short(hi)} on your revenue`, term: "Weeks, up to 12 months", why: no ? "Too short for this kind of purchase." : "A purchase of future sales at a fixed total, not a loan. It moves fast and usually costs the most." + (rev * 1.25 < amt / 2 ? " That is well under the amount you asked for." : "") }; }
    for (const k of ["sba", "term", "equipment"]) if (J[k].e.heavy) { J[k].l = Math.min(J[k].l, 1); J[k].why += " The example payment is a big share of your revenue, so a smaller amount is more realistic."; }
    const b2b = ["construction", "manufacturing", "wholesale", "trucking", "medical", "other"].includes(R.industry);
    return { J, show: prop || R.purpose === "acquisition" ? ["sba", "term"] : ["sba", "term", "line", ...(eq || R.purpose === "expansion" ? ["equipment"] : []), ...(day && b2b ? ["factoring"] : []), "cards", "revenue"] };
  }
  const quiz = $("#quiz"), file = $(".file"); let R = {}, i = 0, who = null, skip = false, timer = 0;
  window.__answers = () => ({ ...R });
  function side() {
    const n = Q.filter((q) => R[q.key]).length; lamp(who ? 1 : n / (Q.length + 1)); $("#qpct").textContent = `${n} of ${Q.length}`; $(".meter span", file).style.width = n / Q.length * 100 + "%";
    $$("dl > div", file).forEach((d, k) => { const v = label(Q[k].key, R[Q[k].key]), dd = $("dd", d); dd.textContent = v || "Not yet"; d.classList.toggle("on", !!v); });
    if (!who) $("#qhint").innerHTML = `<b>What may fit</b><p>${n < Q.length ? "Shows when your answers are in." : "Ready."}</p>`;
  }
  // the application asks some of the same things in its own bands: carry over only the answers that mean the same there
  const SAME = { amount: { "100-250k": 1, "250-500k": "250k-plus", "500k-1m": "250k-plus", "1m-5m": "250k-plus", "5m-10m": "250k-plus" }, purpose: { expansion: 1, equipment: 1, inventory: 1, "cash-flow": 1, other: 1 }, revenue: { "50-100k": 1, "100-250k": 1, "250-500k": "250k-plus", "500k-1m": "250k-plus", "1m-plus": "250k-plus" }, tib: { "1-2y": 1, "2-5y": 1, "5-10y": "5y-plus", "10y-plus": "5y-plus" }, credit: { "600-649": "550-649", "650-699": 1, "700-plus": 1, unsure: 1 }, industry: { construction: 1, trucking: 1, medical: 1, retail: 1, restaurant: 1, manufacturing: "other", wholesale: "other", other: 1 }, timeline: { month: 1, exploring: 1 } };
  const applyLink = () => { const u = new URLSearchParams(); for (const k in SAME) { const v = SAME[k][R[k]]; if (v) u.set(k, v === 1 ? R[k] : v); } const s = u.toString(); return "/application" + (s ? "?" + s : ""); };
  window.__applyLink = applyLink;
  const row = (k, o) => `<li data-l="${o.l}"><p class="fitn"><b>${LP.P[k].name}</b><span>${LEVEL[o.l]}</span></p><dl><div><dt>Amount</dt><dd>${o.lim}</dd></div><div><dt>Longest term</dt><dd>${o.term}</dd></div></dl><p>${o.why.trim()}</p></li>`;
  function result() {
    const { J, show } = judge(R), any = !R.product || R.product === "any", list = [...show].sort((a, b) => J[b].l - J[a].l), main = any ? list[0] : R.product, o = J[main], rest = list.filter((k) => k !== main && (any || J[k].l > 0)), n = LP.P[main].name;
    $("#qhint").innerHTML = `<b>${any ? "Closest match" : "You asked about"}</b><p><strong>${n}</strong>${o.lim}. ${o.term}.</p>`;
    return `<div class="card"><p class="lab">Your answers</p><h2 class="h" tabindex="-1">${any ? "Here’s what may fit." : [`${n}: harder today.`, `${n}: possible.`, `${n}: often a fit.`][o.l]}</h2><p class="p">${any ? "From your answers, these are the kinds of financing to look at first." : o.l ? "From your answers, this one is worth putting in the application." : "Your answers make this one a harder ask right now. " + (rest.length ? "Something below may suit you better." : "More time in business, stronger credit or a smaller amount would help.")}</p>
<div class="fitmain" data-l="${o.l}"><p class="fitn"><b>${n}</b><span>${LEVEL[o.l]}</span></p><dl><div><dt>Amount</dt><dd>${o.lim}</dd></div><div><dt>Longest term</dt><dd>${o.term}</dd></div></dl><p>${o.why.trim()}</p>${o.e ? `<p class="ex">${o.e.t}</p>` : ""}</div>
${rest.length ? `<h3 class="grp">${any ? "Also worth a look" : "Other kinds to compare"}</h3><ul class="fits">${rest.map((k) => row(k, J[k])).join("")}</ul>` : ""}
<h3 class="grp">Ask about one product</h3><div class="chips2">${LP.ORDER.map((k) => `<button type="button" class="ch" aria-pressed="${k === R.product}" data-ask1="${k}">${LP.P[k].name}</button>`).join("")}</div>
<p class="fine">An estimate, not an approval or an offer. Amounts and lengths are program limits or typical examples, and real offers come from funders after they review your financials.</p>
<p class="next"><a class="btn" href="${applyLink()}">Continue to the application</a><a class="btn line" href="/funding-options">How each one works</a></p><p class="fine">The application opens with the answers it shares with these already filled in. <button type="button" class="lk" data-again>Start over</button></p></div>`;
  }
  function draw(focus) {
    side(); const q = Q[i];
    if (i >= Q.length) who = true;
    if (who) { side(); quiz.innerHTML = result(); }
    else if (q) quiz.innerHTML = `<div class="card"><div class="row2"><span class="lab">Question ${i + 1} of ${Q.length}</span>${i ? '<button type="button" class="lk" data-back>Back</button>' : ""}</div><h2 class="h3" id="qh" tabindex="-1">${q.title}</h2>${q.sub ? `<p class="p">${q.sub}</p>` : ""}<div class="opts" role="radiogroup" aria-labelledby="qh">${q.o.map(([id, t], k) => { const on = R[q.key] === id; return `<button type="button" role="radio" class="opt" aria-checked="${on}" tabindex="${on || (!R[q.key] && !k) ? 0 : -1}" data-id="${id}">${t.replace(/&/g, "&amp;")}<i></i></button>`; }).join("")}</div></div>`;
    if (focus) { toTop(quiz); const h = $("h2", quiz); h && h.focus({ preventScroll: true }); }
  }
  function answer(b, byKey) { const q = Q[i]; R[q.key] = b.dataset.id; for (const x of b.parentElement.children) { x.setAttribute("aria-checked", String(x === b)); x.tabIndex = x === b ? 0 : -1; } side(); clearTimeout(timer); if (!byKey) timer = setTimeout(next, calm ? 0 : 220); }
  function next() { do i++; while (i < Q.length && skip && R[Q[i].key]); i = Math.min(i, Q.length); draw(true); }
  quiz.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-back")) { clearTimeout(timer); skip = false; i = Math.max(0, i - 1); draw(true); } else if (b.hasAttribute("data-again")) { R = {}; i = 0; who = null; skip = false; draw(true); }
    else if (b.dataset.ask1) { R.product = b.dataset.ask1; side(); draw(); $(`[data-ask1="${R.product}"]`, quiz).focus({ preventScroll: true }); toTop(quiz); } else if (b.dataset.id) answer(b);
  });
  // arrow keys move the choice, Enter or Space goes on
  quiz.addEventListener("keydown", (e) => { const b = e.target.closest(".opt"); if (!b) return; const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); const l = [...b.parentElement.children], n = l[(l.indexOf(b) + d + l.length) % l.length]; answer(n, true); n.focus(); } });
  function openCheck() { const p = window.__pre; window.__pre = null; if (p) { R = Object.fromEntries(Object.entries(p).filter((x) => x[1])); who = null; skip = true; i = Math.max(0, Q.findIndex((q) => !R[q.key])); } draw(); }

  // ================================================================ an offer they already have
  const form = $("#offer-form"), outc = $("#offer-out"), cmp = $("#offer-cmp"), O = { kind: "rate", freq: "month", know: "term", unit: "month" }, kept = [];
  const PER = { day: { y: 252, m: 21, one: "Each business day", n: "business days" }, week: { y: 52, m: 52 / 12, one: "Each week", n: "weeks" }, two: { y: 26, m: 26 / 12, one: "Every two weeks", n: "" }, month: { y: 12, m: 1, one: "Each month", n: "months" } };
  const val = (id) => { const s = $("#o-" + id).value.replace(/[$,%\s]/g, ""); return s === "" ? null : /^\d*\.?\d+$|^\d+\.$/.test(s) ? parseFloat(s) : NaN; };
  // the yearly rate that makes the payments worth exactly what you received, by halving the gap 80 times
  const yearly = (got, pay, n, y) => { if (!(pay * n > got)) return 0; const pv = (r) => r ? pay * (1 - Math.pow(1 + r, -n)) / r : pay * n; let lo = 0, hi = 1; while (pv(hi) > got && hi < 1e3) hi *= 2; for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; pv(m) > got ? lo = m : hi = m; } return (lo + hi) / 2 * y * 100; };
  function reckon() {
    const f = PER[O.freq], amt = val("amt"), fees = val("fees") || 0, dep = val("dep"), T = val("term"), pay0 = val("pay"); let n, pay, total, why = "";
    const bad = (x, lo, hi) => !(x >= lo && x <= hi);
    if (bad(amt, 1e3, 1e8)) return { why: "Type the amount on the offer, $1,000 or more." }; if (Number.isNaN(val("fees")) || fees >= amt) return { why: "The fees should be a number, and less than the amount." };
    if (O.know === "term") { const months = O.unit === "month" ? T : O.unit === "week" ? T / (52 / 12) : T / 21; if (!(months > 0) || months > 480) return { why: "Type how long the offer runs." }; n = Math.max(1, Math.round(O.unit === O.freq ? T : months * f.m)); }
    if (O.kind === "rate") {
      const r = val("rate"); if (bad(r, 0, 200)) return { why: "Type the yearly interest rate, like 11." }; const q = r / 100 / f.y;
      if (O.know === "pay") { if (!(pay0 > amt * q)) return { why: "That payment doesn’t cover the interest, so it would never be paid off. Check the payment, the rate and how often you pay." }; n = Math.ceil(q ? -Math.log(1 - amt * q / pay0) / Math.log(1 + q) - 1e-9 : amt / pay0); pay = pay0; total = q ? pay0 * (-Math.log(1 - amt * q / pay0) / Math.log(1 + q)) : amt; } else { pay = q ? amt * q / (1 - Math.pow(1 + q, -n)) : amt / n; total = pay * n; }
    } else {
      total = O.kind === "factor" ? amt * val("factor") : val("total"); if (O.kind === "factor" && bad(val("factor"), 1, 5)) return { why: "A factor is usually a number between 1.1 and 1.5." }; if (O.kind === "total" && !(total >= amt)) return { why: "The total payback should be at least the amount." };
      if (O.know === "pay") { if (!(pay0 > 0)) return { why: "Type the payment amount." }; n = Math.max(1, Math.ceil(total / pay0 - 1e-9)); pay = pay0; } else pay = total / n;
    }
    if (n > 1.2e4) return { why: "That would take more than 12,000 payments. Check the payment amount." };
    const got = amt - fees, cost = total - got, months = n / f.m; return { got, total, cost, n, pay, months, f, each: cost / got * 100, mo: cost / Math.max(months, 1 / 21), wk: O.freq === "day" ? pay * 5 : pay * f.y / 52, rate: yearly(got, total / n, n, f.y), dep: dep > 0 ? pay * f.m / dep * 100 : null, kind: O.kind };
  }
  const span = (m) => m < 1 ? "under a month" : m < 23.5 ? `about ${Math.round(m)} month${Math.round(m) === 1 ? "" : "s"}` : `about ${+(m / 12).toFixed(1)} years`;
  function read() {
    const on = (id, y) => { $(`[data-f="${id}"]`, form).hidden = !y; }; on("rate", O.kind === "rate"); on("factor", O.kind === "factor"); on("total", O.kind === "total"); on("term", O.know === "term"); on("pay", O.know === "pay");
    const o = reckon(); if (o.why) { outc.innerHTML = `<p class="nm">Your offer in dollars</p><p class="p">${o.why}</p>`; return; }
    outc.innerHTML = `<p class="nm">Your offer in dollars</p><p>Cost of the money</p><strong class="huge">${usd(o.cost)}</strong><p>${usd(o.each)} for every $100 you receive</p><div class="stack" aria-hidden="true"><i style="width:${o.got / o.total * 100}%"></i><i></i></div>
<dl><div><dt><i class="k"></i>You receive</dt><dd>${usd(o.got)}</dd></div><div><dt>You pay back</dt><dd>${usd(o.total)}</dd></div><div><dt>${o.f.one}</dt><dd>${usd(o.pay)}</dd></div><div><dt>Payments</dt><dd>${o.n.toLocaleString("en-US")}, ${span(o.months)}</dd></div>${O.freq === "week" ? "" : `<div><dt>Out of your account each week</dt><dd>${usd(o.wk)}</dd></div>`}<div><dt>Cost per month</dt><dd>${usd(o.mo)}</dd></div>${o.dep != null ? `<div><dt>Share of your deposits</dt><dd>${o.dep < 1 ? "under 1" : Math.round(o.dep)}%</dd></div>` : ""}<div><dt>Estimated yearly rate</dt><dd>about ${o.rate >= 10 ? Math.round(o.rate) : o.rate.toFixed(1)}%</dd></div></dl>
<p class="fine">${o.kind === "rate" ? "The yearly rate here counts the up-front fees too, so it can be higher than the rate on the offer." : "A factor or a fixed total isn’t an interest rate. This shows what the same money would cost as a yearly rate, so you can compare it with a loan. New York requires funders to show an estimated rate like this on their offers."}</p>
<p class="next"><button type="button" class="btn small" data-keep ${kept.length > 2 ? "disabled" : ""}>${kept.length > 2 ? "Three offers saved" : "Add to the comparison"}</button></p>`;
  }
  function line() {
    cmp.hidden = !kept.length; const best = Math.min(...kept.map((k) => k.cost)); $(".cmp3", cmp).innerHTML = kept.map((o, k) => `<div class="card" role="listitem"><div class="row2"><b>${o.name}</b><button type="button" class="lk" data-drop="${k}" aria-label="Remove ${o.name}">Remove</button></div><p class="fine">${{ rate: "Interest rate", factor: "Factor rate", total: "Total payback" }[o.kind]}, ${span(o.months)}</p><strong>${usd(o.cost)}</strong><p>cost of the money${kept.length > 1 && o.cost === best ? '<span class="tag2">Lowest cost</span>' : ""}</p><div class="stack" aria-hidden="true"><i style="width:${o.got / o.total * 100}%"></i><i></i></div><dl><div><dt>You receive</dt><dd>${usd(o.got)}</dd></div><div><dt>You pay back</dt><dd>${usd(o.total)}</dd></div><div><dt>${o.f.one}</dt><dd>${usd(o.pay)}</dd></div><div><dt>Yearly rate</dt><dd>about ${o.rate >= 10 ? Math.round(o.rate) : o.rate.toFixed(1)}%</dd></div></dl></div>`).join("");
  }
  const setSeg = (g, b) => { O[g.dataset.seg] = b.dataset.v; for (const x of g.children) { x.setAttribute("aria-checked", String(x === b)); x.tabIndex = x === b ? 0 : -1; } read(); };
  form.addEventListener("submit", (e) => e.preventDefault()); form.addEventListener("input", read);
  form.addEventListener("focusout", (e) => { const t = e.target; if (t.id && /^o-(amt|total|fees|pay|dep)$/.test(t.id)) { const v = val(t.id.slice(2)); if (v > 0) t.value = v.toLocaleString("en-US", { maximumFractionDigits: 2 }); } });
  form.addEventListener("click", (e) => { const b = e.target.closest("[data-seg] button"); if (b) setSeg(b.parentElement, b); });
  form.addEventListener("keydown", (e) => { const b = e.target.closest("[data-seg] button"), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!b || !d) return; e.preventDefault(); const l = [...b.parentElement.children], n = l[(l.indexOf(b) + d + l.length) % l.length]; setSeg(b.parentElement, n); n.focus(); });
  let tag = 0;
  P("offer").addEventListener("click", (e) => { const k = e.target.closest("[data-keep]"), d = e.target.closest("[data-drop]"); if (k && kept.length < 3) { const o = reckon(); if (o.why) return; o.name = "Offer " + "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[tag++ % 26]; kept.push(o); line(); read(); const b = $("[data-keep]", outc); b && !b.disabled && b.focus({ preventScroll: true }); } if (d) { kept.splice(+d.dataset.drop, 1); line(); read(); } });
  function shared() {
    const u = new URLSearchParams(location.search), g = (k) => { const n = Number(String(u.get(k) || "").replace(/[^0-9.]/g, "")); return n > 0 ? n : 0; }, set = (id, v) => { $("#o-" + id).value = v ? v.toLocaleString("en-US", { maximumFractionDigits: 4 }) : ""; };
    if (window.__site.pageOf(location.pathname) !== "offer" || !g("amount")) return; const seg = (s, v) => { const b = $(`[data-seg="${s}"] [data-v="${v}"]`, form); if (b) setSeg(b.parentElement, b); };
    set("amt", g("amount")); set("fees", g("fees")); set("dep", g("deposits")); seg("kind", g("payback") && !g("factor") ? "total" : "factor"); $("#o-factor").value = g("factor") || (g("payback") ? (g("payback") / g("amount")).toFixed(2) : "1.35"); set("total", g("payback") || g("amount") * (g("factor") || 1.35));
    seg("freq", { weekly: "week", biweekly: "two", monthly: "month" }[u.get("freq")] || "day"); if (g("payment") && !g("term")) { seg("know", "pay"); set("pay", g("payment")); } else { seg("know", "term"); $("#o-term").value = g("term") || 9; seg("unit", { days: "day", weeks: "week" }[u.get("unit")] || "month"); }
  }
  let counted = false; const count = () => { if (!counted && !reckon().why) { counted = true; window.__site.track("action", "oc_calculated"); } };
  form.addEventListener("input", count); form.addEventListener("click", (e) => e.target.closest("[data-seg] button") && count());
  P("offer").addEventListener("click", (e) => { if (e.target.closest("[data-keep]")) window.__site.track("action", "oc_saved"); if (e.target.closest('a[href="/check"]')) window.__site.track("action", "oc_second_offer"); });
  window.__offer = { reckon, O, read, yearly };

  window.__pages = (id) => { at = id; if (id === "about") { calm || beam(); } if (id === "check") openCheck(); if (id === "offer") read(); };
  draw(); shared(); read(); window.__siteStart();
})();
