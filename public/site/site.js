// site.js: one site, one menu. Every page has its own address (the server sends each one ready to read); a click
// between them swaps the page in place, keeps Back working and carries the calculator's choice into Check my options.
// Sign-in, the application, the account and staff pages are the app's own: a link there is an ordinary page load.
// Page views go to Lamp's own /api/track the way the rest of the site sends them. Nothing typed is stored or sent.
// Motion: page change .34s out, .8s in on cubic-bezier(.16,1,.3,1); the header stays put.
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, root = document.documentElement;
  const mains = $$("main[data-page]"), byId = new Map(mains.map((m) => [m.dataset.page, m])), head = $("#top");
  // The page asked for arrives in the HTML; the others wait beside it until the scripts have set them up, and then
  // leave the document until they are opened, so each address holds its own words. Home stays: the helper lives there.
  const places = new Map(); for (const m of mains) for (const el of $$("[id]", m)) places.set(el.id, { page: m.dataset.page, el });
  let ready = false; addEventListener("DOMContentLoaded", () => { ready = true; swap(at); });
  let at = "home", run = 0;
  const PATH = { "home": "/", "check": "/check", "funding-options": "/funding-options", "how-it-works": "/how-it-works", "faq": "/faq", "about": "/about", "partners": "/partners", "offer": "/offer-check", "privacy": "/privacy", "terms": "/terms" }, clean = (p) => (p.length > 1 ? p.replace(/\/+$/, "") : p) || "/", pageOf = (p) => { p = clean(p); for (const k in PATH) if (PATH[k] === p) return k; return ""; };
  // a link's page or place, by name; "" when it leads somewhere else
  const nameOf = (a) => { const h = a.getAttribute("href"); if (h[0] === "#") return h.slice(1); const u = new URL(a.href), p = u.origin === location.origin ? pageOf(u.pathname) : ""; return p ? (u.hash.slice(1) || p) : ""; };
  const track = (kind, question) => { try {
    const s = localStorage; if (s.getItem("lamp.staff")) return; let id = s.getItem("lamp.visitor"); if (!id || !/^[0-9a-f-]{16,40}$/.test(id)) { id = crypto.randomUUID(); s.setItem("lamp.visitor", id); }
    const u = new URL(location.href), body = JSON.stringify({ visitor: id, kind, path: u.pathname, referrer: document.referrer || null, utm_source: u.searchParams.get("utm_source"), utm_medium: u.searchParams.get("utm_medium"), utm_campaign: u.searchParams.get("utm_campaign"), ...(question ? { question } : {}) });
    if (navigator.sendBeacon && navigator.sendBeacon("/api/track", new Blob([body], { type: "application/json" }))) return; fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch (_) {} };

  // where a #name leads: a page, or a place on a page
  function find(name) {
    if (!name || name === "top" || name === "home") return { page: "home", el: null };
    if (/^cost-\w+(-\w+)?$/.test(name)) return { page: "home", el: document.getElementById("costs"), cost: true };
    if (byId.has(name)) return { page: name, el: null };
    return places.get(name) || null;
  }
  const spot = (el) => Math.max(0, Math.round(el.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(root).scrollPaddingTop) || 92)));
  function swap(page) {
    const now = byId.get(page), was = byId.get(at); if (!now.isConnected) was.after(now);
    for (const m of mains) { m.hidden = m !== now; if (m !== now && m.dataset.page !== "home" && ready) m.remove(); }
    at = page; root.dataset.at = page; document.title = byId.get(page).dataset.title;
    for (const a of $$("#nav a, #menu a")) { const t = find(nameOf(a)); nameOf(a) && t && t.page === page && !t.el && page !== "home" ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); }
    window.__desk && window.__desk.page(page); window.__pages && window.__pages(page);
  }
  // land on the place, and hold it while the page settles, unless they scroll themselves
  function land(el, y, smooth) {
    const k = ++run; let free = true; const stop = () => { free = false; };
    for (const n of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(n, stop, { once: true, passive: true });
    const put = (b) => { if (free && k === run) scrollTo({ top: el ? spot(el) : y || 0, behavior: b }); };
    if (smooth && !calm) { put("smooth"); return; }
    put("instant"); for (const t of el ? [60, 350, 900] : [60, 350]) setTimeout(() => put("instant"), t);
  }
  function show(name, o = {}) {
    const t = find(name) || { page: "home", el: null }, same = t.page === at;
    if (t.cost && window.__lampCost) window.__lampCost();
    if (t.el && t.el.tagName === "DETAILS") t.el.open = true;
    toggle(false); if (window.__lamp && window.__lamp.isDock() && innerWidth <= 900) window.__lamp.close();
    const done = () => { land(t.el, o.y, false); if (!o.first && !o.keep) { const h = t.el ? (t.el.matches("details") ? $("summary", t.el) : null) : $("h1", byId.get(t.page)); if (h && t.page !== "home") { if (!h.hasAttribute("tabindex") && h.tagName === "H1") h.tabIndex = -1; h.focus({ preventScroll: true }); } } dispatchEvent(new Event("scroll")); };
    if (same) { land(t.el, o.y, !o.first && o.y == null); return; }
    if (o.first || calm || !document.startViewTransition) { swap(t.page); done(); return; }
    const v = document.startViewTransition(() => { swap(t.page); done(); }); for (const p of [v.ready, v.finished, v.updateCallbackDone]) p && p.catch(() => {});
  }
  // Back and Forward return to where you were on the page
  let n = 0, done1 = null; const ys = new Map(); try { history.scrollRestoration = "manual"; } catch (_) {}
  const note = () => ys.set(n, scrollY);
  function go(name) {
    note(); const t = find(name) || { page: "home" }, h = PATH[t.page] + (t.el ? "#" + name : "");
    if (location.pathname + location.hash !== h) { history.pushState({ n: n + 1 }, "", h); n++; if (t.page !== at) track("page_view"); }
    show(name);
  }
  addEventListener("popstate", (e) => { done1 = location.hash; setTimeout(() => { done1 = null; }, 0); if (!e.state && n === 0 && here().page === at) return; note(); n = (e.state && e.state.n) || 0; if (here().page !== at) track("page_view"); show(here().name, { y: ys.get(n) || 0 }); });
  // the page and place the address names
  const here = () => { const p = pageOf(location.pathname) || "home", h = location.hash.slice(1), t = h && find(h); return t && (t.page === p || p === "home") ? { page: t.page, name: h } : { page: p, name: p }; };
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href^='#'],a[href^='/']"); if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    let name = nameOf(a); if (!name) return; if (a.hasAttribute("data-fit")) carry(); if (a.hasAttribute("data-how")) name = HOW[window.__lamp.S.key]; if (!find(name)) return; e.preventDefault(); go(name);
  });
  const HOW = { sba: "sba-financing", term: "term-loan", line: "line-of-credit", equipment: "equipment-financing", factoring: "invoice-factoring", revenue: "revenue-based-financing", cards: "business-credit-cards" };
  function carry() {
    const { S, amount } = window.__lamp, a = amount();
    window.__pre = { product: S.key, ...(S.key === "cards" ? {} : { amount: a < 1e5 ? "lt-100k" : a < 25e4 ? "100-250k" : a < 5e5 ? "250-500k" : a < 1e6 ? "500k-1m" : a <= 5e6 ? "1m-5m" : "5m-10m" }), ...(S.key === "sba" ? { purpose: { property: "property", s504: "property", equipment: "equipment" }[S.use] } : {}) };
  }

  // ---- the menu on a phone
  const burger = $("#burger"), menu = $("#menu");
  function toggle(open) { if (menu.hidden === !open) return; menu.hidden = !open; burger.setAttribute("aria-expanded", String(open)); burger.setAttribute("aria-label", open ? "Close menu" : "Open menu"); }
  burger.addEventListener("click", () => toggle(menu.hidden));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { toggle(false); burger.focus(); } });
  document.addEventListener("click", (e) => { if (!menu.hidden && !head.contains(e.target)) toggle(false); });
  document.addEventListener("focusin", (e) => { if (!menu.hidden && !head.contains(e.target)) toggle(false); });

  window.__site = { go, show, track, pageOf, get at() { return at; } };
  window.__siteStart = () => { track("page_view"); at = root.dataset.at; swap(at);
    // an old link to a place that has its own page now ("/#faq", "/#for-funders") moves to that page
    const h = here(), was = location.hash.slice(1), k = was === "for-funders" ? "partners" : h.page, to = PATH[k];
    if (pageOf(location.pathname) === "home" && k !== "home") { history.replaceState(null, "", to + (find(was)?.el ? "#" + was : "")); }
    show(k === h.page ? h.name : k, { first: true }); addEventListener("hashchange", () => { if (done1 === location.hash) return; const h = here(), p = find(h.name); if (p && (p.page !== at || p.el)) show(h.name); }); };
})();

// On a phone the helper button folds to the banker's face while you read down, and opens again when you scroll up.
(() => {
  let last = scrollY; const root = document.documentElement, fab = document.getElementById("fab"); fab && fab.setAttribute("aria-label", "Ask the helper");
  addEventListener("scroll", () => { const y = scrollY; if (Math.abs(y - last) < 12) return; root.toggleAttribute("data-fold", y > last && y > 160); last = y; }, { passive: true });
})();
