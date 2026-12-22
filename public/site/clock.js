// clock.js: the one clock. Everything that moves on this page is drawn from the same animation frame.
(() => {
  "use strict";
  let due = new Map(), id = 0, raf = 0;
  const run = (t) => { raf = 0; const now = due; due = new Map(); for (const f of now.values()) f(t); };
  window.LampClock = { next(f) { due.set(++id, f); if (!raf) raf = requestAnimationFrame(run); return id; }, stop(i) { due.delete(i); } };
})();
