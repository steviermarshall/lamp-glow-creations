// tilt.js: Lamp "look", one depth value fed by phone tilt, touch drag or mouse.
// Own code for Lamp, written from the PMG tilt spec. No outside code.
//
// What it does
//   Phone (touch, no fine pointer):
//     Android and others: listens to the gyroscope straight away.
//     iPhone: Safari only allows motion after a tap, so the first tap or touch
//     anywhere on the page asks once. No extra button.
//     If no tilt data arrives (refused, blocked, no sensor), a sideways drag
//     gives the same look and springs back when you let go.
//   Desktop: the mouse drives the look, kept subtle.
//   prefers-reduced-motion: nothing moves.
//
// Output
//   window.__lampLook = { x, y, active, source, tilt }   (x, y from -1 to 1)
//     x > 0: you moved to the right of the scene. y > 0: you moved up.
//   Classes on <html>: lk-on (phone or mouse look live) and lk-tilt (gyroscope live).
//   Nothing is written to the page's styles while it moves: that would make the browser restyle everything on every frame.

(() => {
  "use strict";
  const root = document.documentElement;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const phone = !fine && (navigator.maxTouchPoints > 0 || "ontouchstart" in window);
  const DOE = window.DeviceOrientationEvent;
  const askFirst = !!DOE && typeof DOE.requestPermission === "function";

  // The view turns with the hand: 19 degrees of phone is 19 degrees round the desk, with nothing ignored in the middle.
  const RANGE_X = 19;   // degrees of side tilt for a full look (the camera swings 19 degrees at x = 1)
  const RANGE_Y = 17;   // degrees of forward/back tilt for a full look
  const SETTLE = 0.16;  // seconds to ease to the target, for a drag or the mouse
  const STILL = 14, KEEN = 0.6, TOP = 35, LEAD = 0.6; // how closely the view is held to the hand: a soft hold when it rests, a tight one when it turns
  const RECENTRE = 10;  // seconds for a held pose to become the new middle, too slowly to see

  const look = { x: 0, y: 0, active: false, source: "none", tilt: false };
  window.__lampLook = look;

  let tx = 0, ty = 0;          // target
  const hand = { base: null, off: [0, 0], x: [0, 0], v: [0, 0], s: [0, 0], r: [0, 0], w: [STILL, STILL], raw: null, t: 0, turnedBy: 0 }; // the phone in your hand: where it started, where it is, how fast it turns
  let gotTilt = false;
  let drag = null;
  let raf = 0, last = 0;

  const clamp = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);
  // straight through the middle, easing into the end of the range instead of slamming into it
  const soft = (u) => u / Math.cbrt(1 + Math.abs(u * u * u));
  const screenAngle = () =>
    (screen.orientation && screen.orientation.angle) || window.orientation || 0;

  function wake() {
    if (!raf && !document.hidden) { last = performance.now(); raf = LampClock.next(frame); }
  }

  function frame(now) {
    raf = 0;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (look.source === "tilt") {
      // where the hand is right now: the last reading carried forward to this frame, so the picture isn't a step behind
      const age = Math.min(0.03, Math.max(0, (now - hand.t) / 1000)), k = 1 - Math.exp(-dt / 0.012), at = (i) => hand.x[i] + hand.v[i] * (age + LEAD / hand.w[i]);
      tx = soft(at(0) / RANGE_X); ty = soft(at(1) / RANGE_Y);
      look.x += (tx - look.x) * k; look.y += (ty - look.y) * k;
      const r = 1 - Math.exp(-dt / RECENTRE); for (const i of [0, 1]) { const d = hand.x[i] * r; hand.off[i] += d; hand.x[i] -= d; }
      if (now - hand.t < 400) raf = LampClock.next(frame);
      return;
    }
    const k = 1 - Math.exp(-dt * (4.6 / SETTLE));
    look.x += (tx - look.x) * k;
    look.y += (ty - look.y) * k;
    if (Math.abs(tx - look.x) + Math.abs(ty - look.y) > 0.001) raf = LampClock.next(frame);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { LampClock.stop(raf); raf = 0; } else wake();
  });

  // ---- gyroscope -------------------------------------------------------
  // The three angles a phone reports jump about when it is held upright (one of them flips over at 90 degrees).
  // So they are turned into the phone's real attitude first, and the look is how far that has turned from where it began.
  const RAD = Math.PI / 180;
  function attitude(a, b, g) {
    const A = Math.cos(a), sA = Math.sin(a), B = Math.cos(b), sB = Math.sin(b), G = Math.cos(g), sG = Math.sin(g);
    return [A * G - sA * sB * sG, -B * sA, A * sG + G * sA * sB, G * sA + A * sB * sG, A * B, sA * sG - A * G * sB, -B * sG, sB, B * G];
  }
  function turned(P, Q) { // degrees turned from P to Q, about the phone's own sideways and upright axes
    const m = (i, j) => P[i] * Q[j] + P[3 + i] * Q[3 + j] + P[6 + i] * Q[6 + j];
    const c = Math.max(-1, Math.min(1, (m(0, 0) + m(1, 1) + m(2, 2) - 1) / 2)), w = Math.acos(c), k = w < 1e-4 ? 0.5 : w / (2 * Math.sin(w));
    return [(m(2, 1) - m(1, 2)) * k / RAD, (m(0, 2) - m(2, 0)) * k / RAD, w / RAD];
  }
  function onOrient(e) {
    if (e.beta == null || e.gamma == null) return;
    const R = attitude((e.alpha || 0) * RAD, e.beta * RAD, e.gamma * RAD), t = performance.now();
    if (!gotTilt) {
      gotTilt = true;
      look.tilt = true;
      root.classList.add("lk-on", "lk-tilt");
      root.dispatchEvent(new CustomEvent("lamp:tilt", { detail: true }));
    }
    const angle = ((screenAngle() % 360) + 360) % 360;
    const read = () => { const [b, g, w] = turned(hand.base, R); hand.turnedBy = w; return angle === 90 ? [b, -g] : angle === 270 ? [-b, g] : angle === 180 ? [-g, -b] : [g, b]; };
    const fresh = !hand.base || t - hand.t > 1500; // the first reading, or back after a pause: this pose is the middle
    if (fresh) { hand.base = R; hand.off = [0, 0]; hand.x = [0, 0]; hand.v = [0, 0]; hand.s = [0, 0]; hand.r = [0, 0]; hand.raw = [0, 0]; }
    let now = read();
    if (hand.turnedBy > 55) { hand.base = R; now = read(); hand.off = [now[0] - hand.x[0], now[1] - hand.x[1]]; hand.raw = now; } // turned right round: start again from here without a jump
    const dt = fresh ? 1 / 60 : Math.min(0.1, Math.max(0.004, (t - hand.t) / 1000)), low = (f) => 1 - Math.exp(-6.283 * f * dt);
    for (const i of [0, 1]) {
      // the view hangs on the hand by a spring. A tremble goes back and forth and cancels out of the speed, so the
      // spring stays soft and swallows it; a real turn doesn't, and the spring tightens until the view keeps up
      const rate = Math.max(-300, Math.min(300, (now[i] - hand.raw[i]) / dt)); hand.r[i] += (rate - hand.r[i]) * low(5); hand.s[i] += (hand.r[i] - hand.s[i]) * low(0.7 + 0.35 * Math.max(0, Math.abs(hand.r[i]) - 18));
      hand.w[i] += (Math.min(TOP, STILL + KEEN * Math.abs(hand.s[i])) - hand.w[i]) * low(4);
      const to = now[i] - hand.off[i], w = hand.w[i], n = Math.ceil(dt / 0.004), h = dt / n; for (let j = 0; j < n; j++) { hand.v[i] += (w * w * (to - hand.x[i]) - 2 * w * hand.v[i]) * h; hand.x[i] += hand.v[i] * h; }
      const over = Math.abs(hand.x[i]) - 30; if (over > 0) { hand.off[i] += Math.sign(hand.x[i]) * over; hand.x[i] -= Math.sign(hand.x[i]) * over; } // turned too far: the middle comes along, so turning back answers at once
    }
    hand.raw = now; hand.t = t;
    look.source = "tilt";
    look.active = true;
    wake();
  }

  let listening = false;
  function startTilt() {
    // listening again after a yes is what wakes Safari up
    window.removeEventListener("deviceorientation", onOrient);
    window.addEventListener("deviceorientation", onOrient, { passive: true });
    if (listening) return;
    listening = true;
    window.addEventListener("orientationchange", () => { hand.base = null; }, { passive: true });
    setTimeout(() => {
      if (!gotTilt) root.dispatchEvent(new CustomEvent("lamp:tilt", { detail: false }));
    }, 1600);
  }

  function noTilt() {
    root.dispatchEvent(new CustomEvent("lamp:tilt", { detail: false }));
  }

  if (phone) {
    root.classList.add("lk-on");
    if (!DOE) noTilt();
    else startTilt(); // always listen first: newer Android browsers have a permission question too, but often send tilt without it
    if (DOE && askFirst) {
      // iPhone: Safari only grants motion inside a real tap. A tap that ends a
      // scroll or swipe doesn't count and makes the request fail, so keep
      // asking on every tap until the person answers Allow or Don't Allow.
      let done = false, busy = false, hint = null;
      try { done = sessionStorage.getItem("lk-asked") === "no"; } catch (_) {}
      if (done) noTilt();
      const evs = ["touchend", "pointerup", "click"];
      const stop = () => {
        done = true;
        evs.forEach((t) => window.removeEventListener(t, ask, true));
        if (hint) { hint.classList.add("lk-hint-out"); setTimeout(() => hint && hint.remove(), 400); }
      };
      function ask() {
        if (gotTilt) stop();
        if (done || busy) return;
        let p;
        try { p = DOE.requestPermission(); } catch (_) { return; } // not a real tap: try the next one
        busy = true;
        Promise.resolve(p).then((r) => {
          busy = false;
          if (r === "granted") { stop(); startTilt(); }
          else if (r === "denied") {
            try { sessionStorage.setItem("lk-asked", "no"); } catch (_) {}
            stop(); noTilt();
          }
        }, () => { busy = false; }); // refused for lack of a tap: the next tap asks again
      }
      if (!done) {
        evs.forEach((t) => window.addEventListener(t, ask, { capture: true, passive: true }));
        // a small one-time hint, only on the real site (Claude's viewer blocks motion anyway)
        if (window.top === window.self) {
          setTimeout(() => {
            if (done || gotTilt) return;
            hint = document.createElement("div");
            hint.className = "lk-hint";
            hint.setAttribute("role", "status");
            hint.textContent = "Tap anywhere to feel the depth";
            document.body.appendChild(hint);
            const out = () => { if (hint) hint.classList.add("lk-hint-out"); };
            setTimeout(out, 9000);
            root.addEventListener("lamp:tilt", (e) => { if (e.detail) out(); });
            // it belongs to the first screen: gone as soon as the page moves on
            const y0 = window.scrollY;
            window.addEventListener("scroll", function off() {
              if (Math.abs(window.scrollY - y0) > 40) { window.removeEventListener("scroll", off); out(); }
            }, { passive: true });
          }, 1800);
        }
      }
    }

    // ---- drag fallback (and a finger always overrides) ----------------
    const skip = (t) => t && t.closest && t.closest("input,select,textarea,[contenteditable],canvas");
    window.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1 || skip(e.target)) { drag = null; return; }
      const p = e.touches[0];
      drag = { x: p.clientX, y: p.clientY, on: false };
    }, { passive: true });
    window.addEventListener("touchmove", (e) => {
      if (!drag || gotTilt) return; // with tilt live, a drag is just a scroll
      const p = e.touches[0];
      const dx = p.clientX - drag.x, dy = p.clientY - drag.y;
      if (!drag.on && Math.hypot(dx, dy) < 8) return;
      drag.on = true;
      look.source = "drag";
      look.active = true;
      tx = clamp(-dx / (innerWidth * 0.45));
      ty = clamp((dy / (innerHeight * 0.45)) * 0.35); // vertical swipes mostly scroll
      wake();
    }, { passive: true });
    const end = () => {
      if (drag && drag.on && !gotTilt) { tx = 0; ty = 0; wake(); }
      drag = null;
    };
    window.addEventListener("touchend", end, { passive: true });
    window.addEventListener("touchcancel", end, { passive: true });
  } else if (fine) {
    // desktop: the mouse moves the layers; the neon sign already follows the mouse itself
    root.classList.add("lk-on");
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      look.source = "mouse";
      look.active = false; // the sign reads the mouse on its own
      tx = clamp((e.clientX / innerWidth) * 2 - 1) * 0.7;
      ty = clamp(1 - (e.clientY / innerHeight) * 2) * 0.7;
      wake();
    }, { passive: true });
    document.addEventListener("pointerleave", () => { tx = 0; ty = 0; wake(); });
  }
})();
