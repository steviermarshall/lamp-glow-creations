// phone.js: how a phone draws the first screen.
// A big screen works out every light in the room on every frame. On a phone that made the picture late and soft.
// So the still part of the room (wall, desk, the lamp's own shadow, sunbeams, glow) is worked out ahead, at the
// sharpness of a phone screen and with far softer shadows than a phone could afford, one light at a time.
// The live part stays live: the camera, the sun sliding across the wall, the lamp's brightness, the banker,
// the glass and the brass. The picture size never changes while you are moving.
(() => {
  "use strict";
  const WINB = [-4.4, 4.4, -4.4, 11.5];
  const VEIL = `
uniform sampler2D tA1, tA2; uniform vec4 uVA, uVW, uVK, uVD; // uVA: where the desk's middle is, pixels per unit, on; uVW: the window the pictures cover; uVK: beams, lamp haze, spill, sign; uVD: dimming behind and in front, eye
vec3 veil(vec3 c,bool back){
  if(uVA.w<.5) return c; vec2 I=(gl_FragCoord.xy-uVA.xy)/uVA.z; vec2 w=vec2(uVW.y-uVW.x,uVW.w-uVW.z);
  vec2 air=(I+uVD.zw*.17857-uVW.xz)/w, far=(I+uVD.zw*-.1021-uVW.xz)/w, near=(I-uVW.xz)/w;
  vec3 a=texture(tA1,air).rgb; a*=a; vec3 b=texture(tA2,near).rgb; float lf=texture(tA2,air).r, sg=texture(tA2,far).g; lf*=lf;
  vec3 s=clamp(uVK.z*(vec3(.20,1.,.52)*uVK.w*sg*sg+vec3(1.,.77,.46)*b.b*b.b*uL),0.,1.); c=s+c*(1.-s);
  if(back) c=vec3(1.,.935,.80)*(1.-exp(-a.r*2.*uVK.x))+vec3(1.,.77,.46)*(1.-exp(-a.b*2.*uVK.y))+c*(1.-uVD.x);
  return vec3(1.,.935,.80)*(1.-exp(-a.g*1.25*uVK.x))+vec3(1.,.77,.46)*(1.-exp(-lf*2.*uVK.y))+c*(1.-uVD.y);
}
`;
  const ROOM = (COMMON) => COMMON + VEIL + `
uniform sampler2D tDay, tSunny, tLit, tMask; out vec4 o;
vec2 spot(vec3 p){ float k=CD/(CD+p.y); vec2 q=vec2(p.x*k,CZ+(p.z-CZ)*k); vec2 u=vec2((q.x-uVW.x)/(uVW.y-uVW.x),(q.y-uVW.z)/(uVW.w-uVW.z)); return clamp(1.-abs(mod(u,2.)-1.),.0008,.9992); }
void main(){
  vec2 I=(gl_FragCoord.xy-uVA.xy)/uVA.z; vec3 r=vec3(I.x-uEye.x,CD,I.y-uEye.z);
  float tw=(W+CD)/CD; vec3 p=uEye+r*tw; bool wall=p.z>0.; if(!wall) p=uEye+r*(-uEye.z/r.z);
  vec2 uv=spot(p); vec3 day=texture(tDay,uv).rgb, sun=texture(tSunny,uv).rgb, lit=texture(tLit,uv).rgb; day*=day*4.; sun*=sun*3.; lit*=lit*6.; vec3 sig=dec(texture(tSign,plate(p)).rgb,6.);
  // the lamp stands near y=0 and the sign near y=1.5, so when the sun moves their shadows slide: go back up the ray to the lamp, then down again the way the picture was made
  vec3 h=p; if(p.y>.02){ float k=p.z>8.6?1.47:0.; vec3 q=p-uD*((p.y-k)/uD.y); h=wall?q+uD0*((p.y-k)/uD0.y):q-uD0*(q.z/uD0.z); } float s=texture(tMask,spot(h)).g;
  // his shadow is live, because he is
  if(uManOn>.5&&p.y>-1.4){ vec3 m=p-uD*((p.y+.42)/uD.y); if(m.x>-3.2&&m.x<-.2&&m.z>-.5&&m.z<3.1){ vec3 sp=(uSh*vec4(p,1.)).xyz; float rr=wall?.0036:.0018, v=0.; for(int i=0;i<5;i++) v+=texture(tSh,vec3(sp.xy+PS[i]*rr,sp.z-.0012)); s=min(s,v*.2); } }
  vec3 lin=(day+sun*gobo(p,0.)*s)*uRoom*cool()*.47+lit*.95*uL*reach(p);
  vec2 d=I-vec2(0.,2.75); lin+=vec3(1.,.66,.30)*.085*uL*exp(-dot(d*vec2(.55,.8),d*vec2(.55,.8)));
  o=vec4(veil(grade(lin,sig,gl_FragCoord.xy),true),1.);
}`;
  const FADE = "#version 300 es\nprecision mediump float; uniform vec2 uF; out vec4 o; void main(){ float a=smoothstep(uF.x,uF.y,gl_FragCoord.y); o=vec4(a); }";
  window.LampPhone = {
    WINB,
    // edges are shaded inside the shape, and highlights widen on tight curves, so nothing sparkles or crawls while it moves
    smooth: (v) => v.replace("out vec3 vP, vN, vL; out vec4 vC;", "centroid out vec3 vP, vN, vL; centroid out vec4 vC;"),
    veiled: (f) => f.replace("in vec3 vP, vN, vL; in vec4 vC;", "centroid in vec3 vP, vN, vL; centroid in vec4 vC;").replace("vec3 A=vC.rgb;", "vec3 dN=fwidth(N); float wide=min(.25,dot(dN,dN)*.5); vec3 A=vC.rgb;").replace("float a=max(ro*ro,.010);", "float a=max(ro*ro,.010)+wide;").replace("float a=max(rr*rr,.004);", "float a=max(rr*rr,.004)+wide;").replace(".0009)*.02,18.)", ".0009+wide*.5)*.02,18.)").replace("void main(){", VEIL + "void main(){").replace(/o=vec4\(grade\(([^;]*?),gl_FragCoord\.xy\),1\.\);/, (_, a) => `o=vec4(veil(grade(${a},gl_FragCoord.xy),vP.y>1.2),1.);`),
    room: ROOM,
    // let the browser build the drawing programs in the background instead of holding the page up
    async linked(gl, P) { const x = gl.getExtension("KHR_parallel_shader_compile"); if (!x) return; for (let i = 0; i < 400; i++) { if (Object.values(P).every((p) => gl.getProgramParameter(p.o, x.COMPLETION_STATUS_KHR))) return; await new Promise((r) => setTimeout(r, 16)); } },
    make(x) {
      const { gl, P, T, tex, UNIT } = x; Object.assign(UNIT, { tA1: 10, tA2: 11, tDay: 12, tSunny: 13, tLit: 14, tMask: 15 }); let n = 0, fade = null;
      const me = {
        sun: null, lamp: null,
        async load() { for (const [k, f] of [["tDay", "day"], ["tSunny", "sun"], ["tLit", "lamp"], ["tMask", "mask"], ["tA1", "air"], ["tA2", "glow"]]) { await tex(k, `/site/3d/phone-room-${f}.webp`, false); await new Promise((r) => setTimeout(r, 0)); }
          const s = (t, c) => { const o = gl.createShader(t); gl.shaderSource(o, c); gl.compileShader(o); return o; }; fade = gl.createProgram(); gl.attachShader(fade, s(gl.VERTEX_SHADER, "#version 300 es\nlayout(location=0) in vec2 p; void main(){ gl_Position=vec4(p,-1.,1.); }")); gl.attachShader(fade, s(gl.FRAGMENT_SHADER, FADE)); gl.linkProgram(fade); fade.f = gl.getUniformLocation(fade, "uF"); },
        turn(sun, lamp, A, B) { n++; if (n === 1) { me.sun = sun; me.lamp = lamp; return [A, B]; } if (n & 1) { me.lamp = lamp; return [B]; } me.sun = sun; return [A]; },
        veil(p, s, ax, ay, pp, eye) {
          const l = p.u("uVA"); if (!l) return; if (s.cut) n = 0; gl.uniform4f(l, ax, ay, pp, s.cut ? 0 : 1); if (s.cut) return; const glow = s.lamp * (1.15 - .75 * s.room), A = x.AIR;
          gl.uniform4f(p.u("uVW"), ...WINB); gl.uniform4f(p.u("uVK"), A.sun * (.25 + .75 * s.room), A.lamp * glow, 1.15 - .72 * s.room, s.sign); gl.uniform4f(p.u("uVD"), A.dimBack * s.room, A.dimFront * s.room, eye[0], eye[2] - x.CZ);
        },
        // the foot of the picture melts into the still desk under the chat
        close(w, h, s) { const f = (s.fade || 0) * s.dpr; gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.colorMask(false, false, false, true); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.colorMask(true, true, true, true);
          if (f > 1) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, Math.ceil(f)); gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_ALPHA); gl.useProgram(fade); gl.uniform2f(fade.f, 0, f); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); } gl.enable(gl.DEPTH_TEST); }
      };
      return me;
    }
  };
})();
