// companion.js: once the first screen has scrolled away, the same live banker stands at the edge of the window.
// He watches what you are reading, points at it when you reach something new, and offers the question that fits it.
(() => {
  "use strict";
  const G = window.__lampStand; if (!G) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches, $ = (i) => document.getElementById(i);
  const el = (t, id, label) => { const e = document.createElement(t); if (id) e.id = id; if (label) e.setAttribute("aria-label", label); return e; };
  const stand = el("div", "stand"), body = el("button", "", "The Lamp helper, a little banker. Press to open the chat."), tip = el("button", "tip"); body.type = tip.type = "button"; stand.append(body, tip); stand.hidden = true; document.body.append(stand);
  const cv = G.canvas, home = cv.parentNode, before = cv.nextSibling, st = G.st;

  // ---------- what you are reading, and the question that goes with each part of the page
  const LIST = "#line,.funded .two,#signs,.costs .two,.calc .top,.dials,.answer,#offers,.options .two,#prods>li,.hw h2,#steps>li,.insta .two,#posts,.faq h2,#faq details,.end .wrap,.in .big,.in .h,.in .card,.in .stop,.in .prod,.in .qa,.in .door,.in .wire li", TOUCH = ".calc .top,.dials,.answer,.of,#prods>li,#steps>li,#posts a,#faq details,.uses button,.in .card,.in .prod,.in .qa,.in .door,.in .chips2 button,.in .opt";
  const TIPS = [["#funded", () => "What could my business qualify for?"], ["#costs", () => "Which of these may fit me?"], ["#options", () => "Which kind fits equipment?"], ["#how", () => "What paperwork do I need?"], ["#questions", () => "Will checking hurt my credit?"], ["[data-page='funding-options']", () => { const d = document.querySelector("[data-page='funding-options'] .prod[open] .pn"); return d ? `How does ${/^SBA/.test(d.textContent) ? d.textContent : d.textContent.toLowerCase()} work?` : "Which kind fits equipment?"; }], ["[data-page='check']", () => "Will checking hurt my credit?"], ["[data-page='offer']", () => "Is Lamp a lender?"], ["[data-page='how-it-works']", () => "How fast can I get funded?"], ["[data-page='faq']", () => "What could my business qualify for?"], ["[data-page='about']", () => "Is Lamp a lender?"]];
  let duck = false; // he steps down for the closing picture, which has him in it, and on a phone while the calculator is where he stands
  let hover = null, hoverAt = -9e9, cur = null, tipFor = null, lastPoint = -9e9;
  addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse") return; const h = e.target.closest && e.target.closest(TOUCH); if (h !== hover) wake(); hover = h; hoverAt = performance.now(); }, { passive: true });
  function reading(vh, t) {
    if (hover && hover.isConnected && t - hoverAt < 2600) { const r = hover.getBoundingClientRect(); if (r.bottom > 80 && r.top < vh - 20) return hover; }
    let best = null, score = 1e9; const eye = vh * .44;
    for (const e of document.querySelectorAll(LIST)) { const r = e.getBoundingClientRect(); if (!r.width || r.bottom < 60 || r.top > vh) continue; let d = Math.max(0, r.top - eye, eye - r.bottom) + Math.abs((r.top + r.bottom) / 2 - eye) * .12; if (e.tagName === "DETAILS" && !e.open) d += 90; if (e === cur) d -= 26; if (d < score) { score = d; best = e; } }
    return best;
  }

  let resting = 0; // his question shows for a few seconds, then gets out of the way until you go to him
  let on = false, raf = 0, last = 0, W = 0, H = 0, P = 0, bw = 0, bh = 0, up = 0, upV = 0, until = 0, dirty = true, look = [.7, .4], odd = 0;
  const wake = (ms = 600) => { until = Math.max(until, performance.now() + ms); dirty = true; if (!raf && (on || up > .01)) { last = performance.now(); raf = LampClock.next(step); } };
  const place = () => { W = innerWidth; H = innerHeight; P = W < 700 ? 46 : Math.max(62, Math.min(84, H * .086)); bw = Math.round(P * 2.5); bh = Math.round(P * 2.75); stand.style.width = bw + "px"; stand.style.height = bh + "px"; document.documentElement.style.setProperty("--him", bw + "px"); wake(); };
  function step(t) {
    raf = 0; if (document.hidden || window.__pause) return;
    const open = !$("dock").hidden, busy = st.mode === "think" || st.mode === "talk", moving = t < until || busy || Math.abs(upV) > .01;
    // breathing needs only half the frames
    if (!moving && (odd ^= 1)) { raf = LampClock.next(step); return; }
    const dt = Math.min(.05, (t - last) / 1000 || .016); last = t; const goal = on && (!open || W > 900) && !duck ? 1 : 0;
    if (still) { up = goal; upV = 0; } else { upV += (46 * (goal - up) - 11 * upV) * dt; up += upV * dt; if (Math.abs(goal - up) < .002 && Math.abs(upV) < .01) { up = goal; upV = 0; } }
    if (!on && up < .02) { up = upV = 0; leave(); return; }
    if (dirty || hover) {
      dirty = false; const e = reading(H, t); { const d = document.querySelector(".calc").getBoundingClientRect(); duck = (W <= 900 && (d.top < H - 30 && d.bottom > H - bh || !!document.querySelector(".in:not([hidden])[data-page='check'],.in:not([hidden])[data-page='offer']"))) || (window.__site.at === "home" && document.querySelector(".end").getBoundingClientRect().top < H * .7); }
      if (e !== cur) { cur = e; if (e && t - lastPoint > 5200 && t - born > 3600 && !open) { lastPoint = t; G.man.point = t + 1500; until = Math.max(until, t + 2600); } }
      let r = e && e.getBoundingClientRect(); if (open) r = ($("log").lastElementChild || $("dock")).getBoundingClientRect();
      if (r) { const hx = W - bw / 2, hy = H - bh * .72, x = r.left + Math.min(r.width, 700) / 2, y = Math.max(80, Math.min(H - 60, (r.top + r.bottom) / 2)); look = [Math.max(.15, Math.min(1.05, (hx - x) / Math.max(260, W * .36))), Math.max(-.5, Math.min(1, (hy - y) / (H * .5)))]; }
      const k = TIPS.find(([q]) => { const m = document.querySelector(q), b = m && m.getBoundingClientRect(); return b && b.top < H * .55 && b.bottom > H * .45; }), say = k ? k[1]() : "Ask the helper"; if (say !== tipFor) { tipFor = say; tip.textContent = say; tip.dataset.q = k ? say : ""; stand.classList.remove("rest"); clearTimeout(resting); resting = setTimeout(() => stand.classList.add("rest"), 5200); if (!still) { tip.classList.remove("in"); void tip.offsetWidth; tip.classList.add("in"); } }
    }
    // never over the number they came for
    if (moving && !stand.classList.contains("rest")) { const a = tip.getBoundingClientRect(), n = $("aMonth").getBoundingClientRect(); if (a.left < n.left + Math.min(n.width, $("aMonth").textContent.length * n.height * .6) && a.right > n.left && a.top < n.bottom && a.bottom > n.top) stand.classList.add("rest"); }
    stand.style.transform = `translate3d(0,${((1 - up) * bh * 1.06).toFixed(1)}px,0)`; stand.classList.toggle("quiet", open);
    const sc = G.scene(); if (sc && sc.ready && cv.parentNode === body) sc.draw({ cut: true, w: bw, h: bh, dpr: Math.min(Math.max(devicePixelRatio || 1, 1.5), 2) * (window.__fit || 1), ax: bw * .5 + P * 1.80, ay: bh - P * .10, ppu: P, cam: [-1.75, 0], sun: [0, 0], room: 1, lamp: .55, sign: 0, reach: 6, cone: .4, wide: .5, time: still ? 0 : t / 1000, pose: G.pose(t, dt, { x: look[0], y: look[1], stand: true }) });
    if (!still || moving) raf = LampClock.next(step);
  }
  let born = 0;
  function leave() { if (cv.parentNode === body) { home.insertBefore(cv, before); G.redraw(); } stand.hidden = true; }
  G.leave = (gone) => { // the first screen left the window, or came back
    if (gone === on || !G.scene()) return; on = gone;
    if (on) { place(); up = upV = 0; cur = tipFor = null; stand.style.transform = "translate3d(0,200vh,0)"; stand.hidden = false; body.prepend(cv); born = performance.now(); if (!still) G.man.hi = born + 2700; } else leave();
    wake(900);
  };
  body.onclick = () => G.open(); tip.onclick = () => { const q = tip.dataset.q; G.open(!q); if (q) G.ask(q); };
  addEventListener("scroll", () => { if (performance.now() - hoverAt > 300) hover = null; wake(); }, { passive: true }); addEventListener("resize", place); document.addEventListener("input", () => wake()); document.addEventListener("click", () => wake()); document.addEventListener("toggle", () => wake(), true); document.addEventListener("visibilitychange", () => wake());
  new MutationObserver(() => wake()).observe($("dock"), { attributes: true, attributeFilter: ["hidden"] }); new MutationObserver(() => wake()).observe($("log"), { childList: true, subtree: true, characterData: true });
  place(); window.__stand = { wake, get cur() { return cur; }, get up() { return up; } };
})();
