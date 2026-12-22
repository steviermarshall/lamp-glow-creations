// desk.js: the front page's wall, desk and brass lamp, carried behind every other page.
// Own code for Lamp: one full-screen WebGL2 triangle, no library.
//
// The room is the same one as on the front page. Its light was worked out ahead, one light at a time (sky, sun,
// lamp), and the lamp was drawn from five places along the camera's path. What stays live is what you can feel:
// the camera (tilt, mouse or drag), the sun and the leaves moving across the wall, and how bright the lamp is.
// Six look-ups a point and no loops, so a phone can draw it sharp on every frame.
// The lamp turns up as you read down a page or answer a question. Words sit still in front.
//
// One clock (clock.js): a frame draws only when something changed, and stops on the home page and in a hidden tab.
// window.__desk = { go(progress 0..1), page(id) }
(() => {
  "use strict";
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, phone = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 700;
  const holder = document.createElement("div"); holder.className = "desk"; holder.hidden = true; holder.setAttribute("aria-hidden", "true");
  holder.innerHTML = '<div class="desk-still"></div><canvas></canvas><i class="desk-veil"></i><i class="desk-milk"></i><i class="desk-foot"></i>'; document.body.prepend(holder);
  const canvas = holder.querySelector("canvas"), foot = holder.querySelector(".desk-foot");
  // on these pages your answers turn the lamp up; on the others, reading does
  const ANSWERS = ["application", "check", "file", "sign-in"], PAGES = [...ANSWERS, "how-it-works", "about", "faq", "offer", "funding-options", "partners", "privacy", "terms"];

  const FS = `#version 300 es
precision highp float; out vec4 o;
const float W=1.75, CD=13.2, CZ=2.75;
uniform sampler2D tDay, tSunny, tLit, tMask, tGobo, tView; uniform vec4 uA, uWinB; uniform vec3 uEye, uD, uD0, uU, uW; uniform float uL, uV;
const vec3 ORG=vec3(-9.6194,-5.4711,10.7227);
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec3 grade(vec3 l){ vec3 c=pow(aces(l),vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.46); return mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.06); }
float gobo(vec3 p){ vec3 r=p-ORG; float t=dot(r,uD0)/dot(uD,uD0); r-=uD*t; return textureLod(tGobo,vec2(dot(r,uU),dot(r,uW))/16.+.5,0.).r; }
vec2 spot(vec3 p){ float k=CD/(CD+p.y); vec2 q=vec2(p.x*k,CZ+(p.z-CZ)*k); vec2 u=vec2((q.x-uWinB.x)/(uWinB.y-uWinB.x),(q.y-uWinB.z)/(uWinB.w-uWinB.z)); return clamp(1.-abs(mod(u,2.)-1.),.0008,.9992); }
vec4 view(vec2 q,float i){ return texture(tView,vec2((mod(i,3.)+q.x)/3.,1.-(floor(i/3.)+1.-q.y)/2.)); }
void main(){
  vec2 I=(gl_FragCoord.xy-uA.xy)/uA.z; vec3 r=vec3(I.x-uEye.x,CD,I.y-uEye.z);
  float tw=(W+CD)/CD; vec3 p=uEye+r*tw; bool wall=p.z>0.; if(!wall) p=uEye+r*(-uEye.z/r.z);
  vec2 uv=spot(p); vec3 day=texture(tDay,uv).rgb, sun=texture(tSunny,uv).rgb, lit=texture(tLit,uv).rgb; day*=day*4.; sun*=sun*3.; lit*=lit*6.;
  // the lamp's shadow slides when the sun moves: back up the ray to the lamp, then down again the way the picture was made
  vec3 h=p; if(p.y>.02){ vec3 q=p-uD*(p.y/uD.y); h=wall?q+uD0*(p.y/uD0.y):q-uD0*(q.z/uD0.z); } float s=texture(tMask,spot(h)).g;
  vec3 e=(p-vec3(-.12,.2,.35))*vec3(.82,.9,.80); float l=length(e), R=2.+uL*8.; float reach=(1.-smoothstep(R*.42,R*1.18,l))*(1.+1.4*uL*smoothstep(1.,6.5,l));
  vec3 lin=(day+sun*gobo(p)*s)*vec3(.975,1.,1.06)*.47+lit*.95*uL*reach;
  if(!wall) lin*=1.-.42*smoothstep(1.42,.94,length(p.xy)); // the soft dark where the base meets the wood
  vec2 d=I-vec2(0.,2.75); lin+=vec3(1.,.66,.30)*.085*uL*exp(-dot(d*vec2(.55,.8),d*vec2(.55,.8)));
  vec3 c=grade(lin);
  vec2 q=(I-vec2(-1.95,-.40))/vec2(3.90,5.00);
  if(q.x>.003&&q.x<.997&&q.y>.003&&q.y<.997){ float i=min(floor(uV),3.), f=smoothstep(0.,1.,uV-i); vec4 a=mix(view(q,i),view(q,i+1.),f); a.rgb+=(view(q,5.).rgb-view(q,2.).rgb)*clamp((uL-.5)/.65,-.35,1.1); a.rgb=clamp(a.rgb,0.,a.a); c=c*(1.-a.a)+a.rgb; }
  o=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)*.008,1.);
}`;
  const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const D0 = norm([.74, .62, -.56]), U0 = norm(cross(D0, [0, 0, 1])), W0 = norm(cross(U0, D0)), sunDir = (a, b) => norm(D0.map((v, i) => v + U0[i] * a + W0[i] * b));

  let gl = null, U = {}, ok = false, asked = false;
  async function setup() {
    gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: !window.__deskForce }); if (!gl) return;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }, pr = gl.createProgram(), b = sh(gl.FRAGMENT_SHADER, FS);
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, "#version 300 es\nlayout(location=0) in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}")); gl.attachShader(pr, b); gl.linkProgram(pr);
    const k = innerWidth / innerHeight > .9 ? "d" : "p", WINB = k === "d" ? [-11.5, 7, -1.1, 6.8] : [-4.4, 4.4, -1.8, 11.5];
    const pics = await Promise.all([`wall-${k}-day`, `wall-${k}-sun`, `wall-${k}-lamp`, `wall-${k}-mask`, "branch", "lamp-views"].map(async (n, i) => { const r = await fetch(`/site/3d/${n}.webp`); if (!r.ok) throw new Error(n); return createImageBitmap(await r.blob(), { premultiplyAlpha: i === 5 ? "premultiply" : "none", colorSpaceConversion: "none", imageOrientation: "flipY" }); }));
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn("desk", gl.getShaderInfoLog(b)); return; }
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const n of ["uA", "uWinB", "uEye", "uD", "uD0", "uU", "uW", "uL", "uV"]) U[n] = gl.getUniformLocation(pr, n);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); const an = gl.getExtension("EXT_texture_filter_anisotropic");
    for (let i = 0; i < 6; i++) { // one picture at a time, so opening the page never holds a frame up
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, pics[i]); pics[i].close && pics[i].close(); gl.generateMipmap(gl.TEXTURE_2D);
      for (const [a, v] of [["MIN_FILTER", i === 4 ? "LINEAR" : "LINEAR_MIPMAP_LINEAR"], ["MAG_FILTER", "LINEAR"], ["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"]]) gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + a], gl[v]);
      if (an && i < 3) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4); gl.uniform1i(gl.getUniformLocation(pr, ["tDay", "tSunny", "tLit", "tMask", "tGobo", "tView"][i]), i); await new Promise((r) => setTimeout(r, 0));
    }
    gl.uniform4f(U.uWinB, ...WINB); gl.uniform3f(U.uD0, ...D0); gl.uniform3f(U.uU, ...U0); gl.uniform3f(U.uW, ...W0); ok = true;
  }
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); ok = false; holder.classList.remove("live"); });

  let page = null, target = 0, pos = 0, lastX = 9, lastY = 9, raf = 0, last = 0, dirty = true, W = 0, H = 0, F = 0, dpr = 1, slow = 0, wait = 0, sharp = 0;
  const SHARP = phone ? [2, 1.6, 1.3] : [1.5, 1.25, 1], log = [];
  function size() {
    dpr = Math.min(Math.max(devicePixelRatio || 1, 1), SHARP[sharp]) * (window.__deskScale || 1); W = innerWidth; H = holder.clientHeight; F = foot.offsetTop || H;
    const w = Math.max(1, Math.round(W * dpr)), h = Math.max(1, Math.round(H * dpr)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } dirty = true; if (page) { fit(); mood(); }
  }
  // where the lamp stands. The still in inner.css (.desk-still) uses the same numbers
  const place = () => window.__deskPlace || (W / H > .9 ? { ppu: Math.min(H * .135, W * .096), ax: W * .5 + Math.min(W, 1300) * .295, ay: H * .90 } : { ppu: small, ax: W * .38, ay: F });
  // on a phone the lamp stands in the room left under the opening words. Where there is none, and once you read on, the light goes milky so nothing shows through the words
  let small = 60, stage = true, reading = null;
  function fit() {
    if (W / H > .9) { stage = true; holder.style.removeProperty("--u"); return; }
    const top = document.querySelector(`[data-page="${page}"]>.top:not(.short)`), end = top ? top.lastElementChild.getBoundingClientRect().bottom + scrollY : 1e9, room = (F - end - 14) / 4.65;
    small = Math.min(W * .158, 84); stage = room > W * .095; if (stage) small = Math.min(small, room); holder.style.setProperty("--u", small.toFixed(2) + "px");
  }
  function mood() { const r = W / H > .9 ? page !== "how-it-works" && scrollY > H * .42 : !stage || scrollY > 70; if (r !== reading) holder.classList.toggle("read", reading = r); }
  function aim() { if (ANSWERS.includes(page)) return; const room = document.documentElement.scrollHeight - innerHeight; target = room > 4 ? Math.min(1, Math.max(0, scrollY / room)) : 0; }
  function frame(now) {
    raf = 0; if (!page || document.hidden || !ok) return; raf = LampClock.next(frame);
    const raw = now - last, dt = Math.min(.1, raw / 1000); last = now; aim();
    const before = pos; pos += (target - pos) * (calm ? 1 : 1 - Math.exp(-dt * 4.2)); if (Math.abs(target - pos) < .0008) pos = target;
    const L = window.__lampLook, lx = calm || !L ? 0 : L.x, ly = calm || !L ? 0 : L.y;
    if (Math.abs(lx - lastX) > .0012 || Math.abs(ly - lastY) > .0012) { lastX = lx; lastY = ly; dirty = true; } if (before !== pos) dirty = true;
    if (!dirty) { slow = 0; if (wait) { wait = 0; sharp++; size(); draw(); dirty = false; } return; } // sharpness only ever changes while nothing moves
    dirty = false; draw(); if (raw < 400) { log.push(+raw.toFixed(1)); if (log.length > 240) log.shift(); if (raw > 24) { if (++slow > 40 && sharp < SHARP.length - 1 && !window.__deskScale) { wait = 1; slow = 0; } } else slow = Math.max(0, slow - 1); }
  }
  function draw() {
    const g = place(), x = Math.max(-1.2, Math.min(1.2, lastX)), y = Math.max(-1.2, Math.min(1.2, lastY)); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform4f(U.uA, (g.ax - x * g.ppu * .10) * dpr, (H - g.ay - y * g.ppu * .03) * dpr, g.ppu * dpr, 0); gl.uniform3f(U.uEye, x * 1.4, -13.2, 2.75 + y * .35);
    gl.uniform3f(U.uD, ...sunDir(x * .05 + pos * .10, y * .02)); gl.uniform1f(U.uL, .5 + .6 * pos); gl.uniform1f(U.uV, Math.max(0, Math.min(4, 2 + x * 2))); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const wake = () => { if (!raf && page && ok && !document.hidden) { last = performance.now(); raf = LampClock.next(frame); } }, show = () => { size(); draw(); holder.classList.add("live"); wake(); };

  window.__desk = {
    go(p) { if (ANSWERS.includes(page)) { target = Math.max(0, Math.min(1, p)); wake(); } },
    page(id) {
      const on = PAGES.includes(id); holder.hidden = !on; if (!on) { page = null; LampClock.stop(raf); raf = 0; return; }
      page = id; target = pos = 0; size(); setTimeout(() => { if (page === id) { size(); if (ok) draw(); } }, 420); if (ok) show(); else if (!asked) { asked = true; setup().then(() => { if (ok && page) show(); }).catch((e) => console.warn("desk", e.message)); }
    },
    pace: () => ({ ms: log.slice(), sharp: SHARP[sharp] }),
  };
  addEventListener("resize", () => { if (page) { size(); if (ok) draw(); wake(); } }, { passive: true });
  addEventListener("scroll", () => page && mood(), { passive: true });
  document.fonts && document.fonts.ready.then(() => { if (page) { size(); if (ok) draw(); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { LampClock.stop(raf); raf = 0; } else wake(); });
})();
