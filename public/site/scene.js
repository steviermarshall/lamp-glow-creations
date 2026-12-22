// scene.js: the first screen, drawn live.
// The room, the sign, the lamp and the gardener are our own models. The browser draws them as real
// shapes on every frame: the camera moves, the sun moves with it, shadows fall where things are now,
// and the brass looks up its reflection in the wall, the desk, the windows and the gardener himself.
// The slow, soft part of the light (sky and bounce) was worked out ahead with a path tracer, one light at a time.
(() => {
  "use strict";
  // ---------- which version of the page this is, set by data-look on <html>.
  // Everything that tells one apart from another is here: change a colour or a proportion in this table.
  const LOOKS = {
    // no character: the lamp is the guide. Its shade can turn and tilt, and it can be drawn on its own, over the page
    lamp: { guide: true, model: "", head: 1.66, lid: [25, 19], iris: ".0355", mirror: "vec3(0.)", stripe: "" },
    // the banker: charcoal suit with a fine chalk stripe, white shirt, green tie, brown shoes
    banker: { stand: true, model: "-b", head: 1.585, lid: [41, 27], iris: ".0440",
      mirror: "z<.18?vec3(.05,.02,.01):z<1.45?vec3(.035,.038,.045):z<1.58?vec3(.7,.69,.66):z<2.12?vec3(.70,.44,.34):vec3(.075,.038,.018)",
      stripe: "if(vM>1&&vM<4){ float u=vL.z<.04?atan(vL.x,-vL.y)*3.0:vL.x/.036, a=fwidth(u); A=mix(A,vec3(.34),.17*(1.-smoothstep(.035,.035+max(a,.02),abs(fract(u)-.5)))*smoothstep(.9,.25,a)); }" },
    gardener: { model: "", head: 1.66, lid: [25, 19], iris: ".0355",
      mirror: "z<.40?vec3(.01,.09,.045):z<.52?vec3(.15,.10,.06):z<1.42?vec3(.02,.13,.065):z<1.62?vec3(.7,.64,.52):z<1.85?vec3(.12,.06,.03):z<2.2?vec3(.62,.34,.23):vec3(.62,.44,.2)", stripe: "" }
  };
  const LOOK = LOOKS[document.documentElement.dataset.look] || LOOKS.gardener;
  const CD = 13.2, CZ = 2.75, WALL = 1.75, D2R = Math.PI / 180;
  // ---------- small matrix kit (column major)
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  const move = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const size = (x, y, z) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
  const turn = (x, y, z) => { // x first, then y, then z, in degrees
    const a = Math.cos(x * D2R), b = Math.sin(x * D2R), c = Math.cos(y * D2R), d = Math.sin(y * D2R), e = Math.cos(z * D2R), f = Math.sin(z * D2R);
    return new Float32Array([c * e, c * f, -d, 0, b * d * e - a * f, b * d * f + a * e, b * c, 0, a * d * e + b * f, a * d * f - b * e, a * c, 0, 0, 0, 0, 1]);
  };
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // a limb hangs down its own z; "face" is where the palm looks
  const limb = (p, dir, face) => { const d = norm(dir), z = [-d[0], -d[1], -d[2]], f = dot(face, d), y = norm([-(face[0] - d[0] * f), -(face[1] - d[1] * f), -(face[2] - d[2] * f)]), x = cross(y, z); return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...p, 1]); };

  // ---------- light shared by every shader
  const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
const float W=1.75, CD=13.2, CZ=2.75; const vec3 SUN=vec3(8.5,6.8,4.505); const vec3 ORG=vec3(-9.6194,-5.4711,10.7227);
uniform sampler2D tAmb, tSun, tLamp, tSign, tGobo, tEnv, tEnvL, tBrick, tOak; uniform sampler2DShadow tSh, tShL;
uniform mat4 uSh, uShL; uniform vec3 uEye, uD, uD0, uU, uW, uLP; uniform vec4 uWin; uniform float uRoom, uL, uS, uSoft, uManOn, uReach, uCone, uWide; uniform int uTaps; uniform vec3 uMan[2];
uniform vec3 uSHd[18], uSHl[18];
vec3 dec(vec3 c,float k){return c*c*k;}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec3 grade(vec3 lin,vec3 sig,vec2 px){
  vec3 col=aces(lin); vec3 s=1.-exp(-sig*vec3(.40,1.,.58)*mix(.66,.38,smoothstep(.4,1.,uRoom))*uS); col=1.-(1.-col)*(1.-s);
  col=pow(col,vec3(1./2.2)); col=mix(col,col*col*(3.-2.*col),.46); col=mix(vec3(dot(col,vec3(.3,.59,.11))),col,1.06); return col+(fract(sin(dot(px,vec2(12.9898,78.233)))*43758.5453)-.5)*.008;
}
vec3 cool(){return mix(vec3(.80,.94,1.14),vec3(.975,1.,1.06),smoothstep(.35,1.,uRoom));}
// where a point of the room sits in the plates that hold its soft light
vec2 plate(vec3 p){ float k=CD/(CD+p.y); vec2 q=vec2(p.x*k,CZ+(p.z-CZ)*k); vec2 uv=vec2((q.x-uWin.x)/(uWin.y-uWin.x),(q.y-uWin.z)/(uWin.w-uWin.z)); if(uv.y<0.){float g=.095; uv.y=g-abs(mod(-uv.y,2.*g)-g);} return clamp(uv,.002,.998); }
// sunlight through the window frame and the branch outside
float gobo(vec3 p,float lod){ vec3 r=p-ORG; float t=dot(r,uD0)/dot(uD,uD0); r-=uD*t; return textureLod(tGobo,vec2(dot(r,uU),dot(r,uW))/16.+.5,lod).r; }
const vec2 PS[9]=vec2[9](vec2(0.),vec2(.7,.7),vec2(-.7,-.7),vec2(-.7,.7),vec2(.7,-.7),vec2(1.,0.),vec2(-1.,0.),vec2(0.,1.),vec2(0.,-1.));
float sunSh(vec3 p,float r,float bias){ vec3 q=(uSh*vec4(p,1.)).xyz; if(any(lessThan(q.xy,vec2(.004)))||any(greaterThan(q.xy,vec2(.996)))||q.z>1.) return 1.; float s=0.; for(int i=0;i<9;i++){ if(i>=uTaps) break; s+=texture(tSh,vec3(q.xy+PS[i]*r*vec2(uSh[0].w+1.,1.)*uSoft,q.z-bias)); } return s/float(uTaps); }
float lampSh(vec3 p,float r,float bias){ if(uManOn<.5) return 1.; vec4 q=uShL*vec4(p,1.); if(q.w<=0.) return 1.; q.xyz/=q.w; if(any(lessThan(q.xy,vec2(.01)))||any(greaterThan(q.xy,vec2(.99)))||q.z>1.) return 1.; float s=0.; for(int i=0;i<9;i++){ if(i>=uTaps) break; s+=texture(tShL,vec3(q.xy+PS[i]*r,q.z-bias)); } return s/float(uTaps); }
// how far the lamp's light carries: a small pool at first, the whole desk and wall when it is turned right up
float reach(vec3 p){ vec3 d=(p-vec3(-.12,.2,.35))*vec3(.82,.9,.80); float l=length(d); return (1.-smoothstep(uReach*.42,uReach*1.18,l))*(1.+uWide*smoothstep(1.,6.5,l)); }
// the light you can see in the air under the shade
float cone(vec3 p){ float a=2.86-p.z; if(a<0.||p.z<0.) return 0.; float r=length((p.xy-vec2(-.03,0.))/vec2(1.34,.84))/(1.+a*uCone); return smoothstep(1.08,.70,r)*exp(-a*.26)*(.55+.45*smoothstep(1.,.0,r)); }
// the window breaks the sun into a few shafts. They run the way the sun does, so from the front they read as one long slant
float shafts(vec3 p){ vec3 r=p-ORG; r-=uD*(dot(r,uD0)/dot(uD,uD0)); float c=.387*dot(r,uU)+.922*dot(r,uW); float a=.5+.5*sin(c*1.37+1.9), b=.5+.5*sin(c*3.05+.4+1.3*sin(c*.7)); return a*a*(.55+.75*b)+.25*b*b*(1.-a); }
float airSh(vec3 p){ vec3 q=(uSh*vec4(p,1.)).xyz; if(any(lessThan(q.xy,vec2(.004)))||any(greaterThan(q.xy,vec2(.996)))||q.z>1.) return 1.; return textureLod(tSh,q,0.); }
float airShL(vec3 p){ vec4 q=uShL*vec4(p,1.); if(q.w<=0.) return 1.; q.xyz/=q.w; if(any(lessThan(q.xy,vec2(.01)))||any(greaterThan(q.xy,vec2(.99)))||q.z>1.) return 1.; return textureLod(tShL,q.xyz,0.); }
vec3 sh9(vec3 c[18],int o,vec3 n){ return max(vec3(0.),c[o]+c[o+1]*n.y+c[o+2]*n.z+c[o+3]*n.x+c[o+4]*n.x*n.y+c[o+5]*n.y*n.z+c[o+6]*(3.*n.z*n.z-1.)+c[o+7]*n.x*n.z+c[o+8]*(n.x*n.x-n.y*n.y)); }
`;
  const BG_V = `#version 300 es
layout(location=0) in vec2 p; void main(){ gl_Position=vec4(p,1.,1.); }`;
  const BG_F = COMMON + `
uniform vec2 uA; uniform float uP, uDet; out vec4 o;
void main(){
  vec2 I=(gl_FragCoord.xy-uA)/uP; vec3 r=vec3(I.x-uEye.x,CD,I.y-uEye.z);               // from the eye through this pixel
  float tw=(W+CD)/CD; vec3 p=uEye+r*tw; bool wall=p.z>0.; if(!wall) p=uEye+r*(-uEye.z/r.z);
  vec2 uv=plate(p); vec3 amb=dec(texture(tAmb,uv).rgb,4.), sun=dec(texture(tSun,uv).rgb,6.), lam=dec(texture(tLamp,uv).rgb,6.), sig=dec(texture(tSign,uv).rgb,6.);
  // up close: brushed paint over clay on the wall, grain and pores in the oak. Both catch the light where it comes from now
  vec3 lv=normalize(uLP-p); float gl=0.;
  if(wall){ vec3 d=texture(tBrick,p.xz*.42).rgb, e=texture(tBrick,p.xz*vec2(.151,.143)+.37).rgb; vec2 n=((d.xy-.5)*.95+(e.xy-.5)*.55)*uDet; float c=(d.z-.62)*.62+(e.z-.62)*.6;
    sun*=clamp(1.+dot(n,-uD.xz)*1.35/uD.y,.25,1.9)*(1.+c*.35*uDet); lam*=clamp(1.+dot(n,lv.xz)*.85/max(-lv.y+.25,.3),.4,1.7)*(1.+c*.4*uDet); amb*=1.+(n.y*.16+c*.55*uDet); sig*=1.+c*.4*uDet; }
  else { vec3 d=texture(tOak,p.xy*vec2(.15,.27)+.21).rgb; float k=1.+(d.x-.60)*1.55*uDet, y=(d.y-.5)*uDet; sun*=k*(1.+y*.5); amb*=mix(1.,k,.8)*(1.+y*.25); lam*=k*(1.+y*.4); const vec3 OAK=vec3(.96,.87,.75); sun*=OAK; amb*=OAK; lam*=OAK; gl=.5+d.z*.8; }
  float g=gobo(p,0.), s=sunSh(p,wall?.0030:.0016,.0012), ls=1., ao=1.;
  if(uManOn>.5){
    ls=mix(1.,lampSh(p,.030,.004),.88);
    // the soft dark where his boots and body keep the sky off the desk and wall
    if(!wall){ vec2 a=(p.xy-uMan[0].xy)/vec2(.17,.24), b=(p.xy-uMan[1].xy)/vec2(.17,.24), c=(p.xy-(uMan[0].xy+uMan[1].xy)*.5)/vec2(.62,.62); ao=(1.-.62*exp(-dot(a,a)*1.1))*(1.-.62*exp(-dot(b,b)*1.1))*(1.-.30*exp(-dot(c,c))); }
    else { vec2 c=(p.xz-vec2((uMan[0].x+uMan[1].x)*.5,1.1))/vec2(1.3,1.7); ao=1.-.10*exp(-dot(c,c)); }
  }
  vec3 lin=(amb*ao*.88+sun*g*s)*uRoom*cool()*.47+lam*ls*.95*uL*reach(p);
  vec2 d=I-vec2(0.,2.75); lin+=vec3(1.,.66,.30)*.085*uL*exp(-dot(d*vec2(.55,.8),d*vec2(.55,.8)));
  o=vec4(grade(lin,sig,gl_FragCoord.xy),1.);
}`;
  const VS = (shadow) => `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 aP; layout(location=1) in uvec2 aM; layout(location=2) in vec3 aN; layout(location=3) in vec4 aC;
uniform mat4 uB[15]; uniform mat4 uVP; uniform float uScale;
${shadow ? "" : "uniform vec3 uEye; uniform vec4 uPix; uniform float uFlip; out vec3 vP, vN, vL; out vec4 vC; flat out int vM;"}
void main(){ vec3 l=aP*uScale; mat4 b=uB[aM.x]; vec4 w=b*vec4(l,1.);
${shadow ? "gl_Position=uVP*w;" : `vP=w.xyz; vN=mat3(b)*aN; vL=l; vC=vec4(aC.rgb*aC.rgb,aC.a); vM=int(aM.y); if(uFlip>.5) w.z=-w.z;
  float d=w.y+13.2; vec2 I=uEye.xz+(w.xz-uEye.xz)*(13.2/d); gl_Position=vec4((uPix.xy+I*uPix.zw)*d,(1.0-2.0*6.0/d)*d*1.0,d); gl_Position.z=((d-6.)/(16.-6.)*2.-1.)*d;`} }`;
  const LIT = COMMON + `
uniform float uScaleM, uFlip; vec3 gD,gL,gS;                                       // what a mirror ray sees: day, lamp, sign
void room(vec3 p,vec3 r,float ro){
  vec3 h; float t=1e9; gS=vec3(0.);
  if(r.z<-.001) t=-p.z/r.z; if(r.y>.001) t=min(t,(W-p.y)/r.y);
  vec2 e=vec2(atan(r.x,r.y)/6.28318+.5,asin(clamp(r.z,-1.,1.))/3.14159+.5); float jr=max(length(dFdx(r)),length(dFdy(r))), le=max(ro*ro*30.+ro*5.,min(5.,log2(jr*float(textureSize(tEnv,0).x)/6.28318+1e-4)+1.));  // on a thin or tightly curved part one pixel sees a wide slice of the room: average it
  vec3 ed=dec(textureLod(tEnv,e,le).rgb,9.), el=dec(textureLod(tEnvL,e,max(0.,le-2.)).rgb,6.); h=p+r*t; float in_=t<60.?smoothstep(12.,8.,abs(h.x+.5))*smoothstep(-8.5,-5.,h.y)*smoothstep(9.,7.5,h.z):0.;
  vec2 uv=plate(h), px=fwidth(uv)*vec2(textureSize(tAmb,0)); if(in_>0.){ float lo=clamp(max(log2(1.+ro*t*150.*ro*3.+ro*t*26.),log2(max(px.x,px.y)+1e-4)+.6),0.,8.); vec3 d=dec(textureLod(tAmb,uv,lo).rgb,4.)+dec(textureLod(tSun,uv,lo).rgb,6.)*gobo(h,min(6.,lo)); ed=mix(ed,d,in_); el=mix(el,dec(textureLod(tLamp,uv,max(0.,lo-1.)).rgb,6.),in_); gS=dec(textureLod(tSign,uv,max(0.,lo-1.)).rgb,6.)*in_; }
  gD=ed; gL=el;
}
// the gardener, as brass sees him: a soft upright shape in his own colours
void him(vec3 p,vec3 r,float ro){
  if(uManOn<.5) return; vec2 c=(uMan[0].xy+uMan[1].xy)*.5, m=c-p.xy; float a=dot(r.xy,r.xy); if(a<1e-4) return; float t=dot(m,r.xy)/a; if(t<0.) return; vec3 h=p+r*t; float d=length(h.xy-c), z=h.z;
  float w=z<.45?.27:z<1.0?.31:z<1.65?.36:z<2.25?.26:.42; float k=.8*smoothstep(w+.05+ro*t*1.3,w-.08-ro*t*.7,d)*smoothstep(2.62,2.45,z)*step(0.,z);
  vec3 col=${LOOK.mirror};
  float f=.5+.5*dot(normalize(vec3(h.xy-c,.2)),-uD); gD=mix(gD,col*(1.1+1.8*f),k); gL=mix(gL,col*2.2,k); gS*=1.-k;
}
void shadeUnder(vec3 p,vec3 r){ if(p.z>3.05||r.z<.02) return; float t=(3.14-p.z)/r.z; vec2 h=(p+r*t).xy/vec2(1.42,.78); float k=smoothstep(1.08,.92,pow(pow(abs(h.x),3.6)+pow(abs(h.y),3.6),1./3.6)); gD=mix(gD,vec3(.40,.38,.31),k); gL=mix(gL,mix(vec3(9.,6.2,3.4),vec3(60.,42.,23.),exp(-dot(h,h)*6.)),k); gS*=1.-k; }
float ggx(float nh,float a){ float a2=a*a, d=nh*nh*(a2-1.)+1.; return a2/(3.14159*d*d); }
`;
  const OB_F = LIT + `
in vec3 vP, vN, vL; in vec4 vC; flat in int vM; out vec4 o;
void main(){
  vec3 N=normalize(vN), V=normalize(vec3(uEye.xy,uFlip>.5?-uEye.z:uEye.z)-vP); if(uFlip<.5&&!gl_FrontFacing&&(vM==7||vM==8||vM==13)) N=-N; if(dot(N,V)<0.) N=normalize(N-V*dot(N,V)*1.02);
  vec3 A=vC.rgb; float ao=vC.a, ro=.6, f0=.04, coat=0., sheen=0.; vec3 em=vec3(0.), sig=vec3(0.); vec3 wrap=vec3(0.); bool metal=false; vec3 dayAdd=vec3(0.);
  if(vM==0){ ro=.44; wrap=vec3(.42,.16,.09); }
  else if(vM==1||vM==2||vM==3||vM==8||vM==11){
    sheen=vM==1?.10:.16; ro=.85;
    // threads, faded out once they get finer than a pixel
    vec2 q=vM==1||vM==2?vL.xz:vec2(vL.x+vL.z,vL.z-vL.x)*.75; q*=vM==1?300.:330.; float fw=max(fwidth(q.x),fwidth(q.y)), k=1.-smoothstep(.6,1.9,fw);
    float th=sin(q.x)*.5+sin(q.y)*(vM==3?.25:.5); A*=1.+th*k*(vM==1?.03:.07); N=normalize(N+vec3(cos(q.x),0.,cos(q.y))*k*(vM==1?.02:.05));
    A*=1.+.10*sin(vL.x*9.+sin(vL.z*7.))*sin(vL.z*11.+2.);${LOOK.stripe}
  }
  else if(vM==4){ ro=.45; } else if(vM==5){ ro=.20; coat=.55; f0=.05; } else if(vM==6){ ro=.7; }
  else if(vM==7){ ro=.55; sheen=.06; wrap=vec3(.12,.10,.05); }
  else if(vM==9){ // eye: pupil, iris, white, under a wet coat
    float r=length(vL.xz)/${LOOK.iris}; bool fr=vL.y<0.; vec3 w=vec3(.80,.77,.72); A=w; if(fr){ float an=atan(vL.z,vL.x); vec3 ir=mix(vec3(.13,.075,.028),vec3(.045,.026,.011),smoothstep(.5,.95,r))*(1.+.35*sin(an*23.)*sin(an*7.+1.)); A=mix(vec3(.003),ir,smoothstep(.46,.56,r)); A=mix(A,vec3(.010,.007,.005),smoothstep(.86,.97,r)); A=mix(A,w,smoothstep(1.,1.08,r)); } ro=.05; coat=1.; ao=mix(ao,1.,.25); }
  else if(vM==10){ // brass that is polished by hand: fine turning marks and a little age in the hollows
    metal=true; float t=sin(vL.z*410.+2.*sin(vL.x*9.))*.5+.5, w=1.-smoothstep(.5,2.,fwidth(vL.z*410.)); float age=smoothstep(.75,.15,ao); A=mix(vec3(.80,.585,.29),vec3(.40,.22,.085),age*.75); ro=mix(.13,.34,age)+.03*t*w; }
  else if(vM==12){ ro=.05; coat=1.; } else if(vM==13){ ro=.35; } else if(vM==14){ ro=.95; }
  else if(vM==15){ em=vec3(150.,108.,60.); } else if(vM==16){ ro=.07; coat=1.; } else if(vM==17){ ro=.45; } else if(vM==18){ ro=.2; coat=.6; }

  // light arriving here
  float hz=clamp((vP.z-.35)/1.95,0.,1.); vec3 Ed=mix(sh9(uSHd,0,N),sh9(uSHd,9,N),hz), El=mix(sh9(uSHl,0,N),sh9(uSHl,9,N),hz);
  vec3 aoC=mix(vec3(ao),1./(1./max(vec3(ao),.02)-(1./max(vec3(ao),.02)-1.)*A*.9),.6);
  float nl=dot(N,-uD), g=0., s=0.; if(nl>-.45){ g=gobo(vP+vN*.01,0.); s=sunSh(vP+N*(vM==12?.045:.012),.0011,.0010); } float sun=g*s;
  vec3 ds=clamp((nl+wrap)/(1.+wrap),0.,1.); vec3 Esun=SUN*ds*(wrap.r>0.?mix(vec3(sun),vec3(sqrt(sun)*g,sun,sun),.5):vec3(sun));
  vec3 lv=uLP-vP; float ld=length(lv); lv/=ld; float ndl=dot(N,lv); float below=smoothstep(.05,.45,lv.z); float lsh=vM<12&&uScaleM<4.?lampSh(vP+N*.015,.010,.0035):1.;
  vec3 Elamp=vec3(1.,.72,.42)*58./(ld*ld+.25)*clamp((ndl+wrap*.8)/(1.+wrap*.8),0.,1.)*below*lsh;
  vec3 day=vec3(0.),lam=vec3(0.);
  float nv=max(dot(N,V),.02), F=pow(1.-nv,5.); vec3 R=reflect(-V,N), H=normalize(V-uD), HL=normalize(V+lv);
  if(metal){
    room(vP,R,ro); if(uScaleM>4.){ him(vP,R,ro); shadeUnder(vP,R); } vec3 f=mix(A,vec3(1.),F); float so=mix(1.,ao,.75); day=gD*f*so; lam=gL*f*so; sig=gS*f*so; day=mix(day,day*day*1.15/(.25+day),.55);
    float a=max(ro*ro,.010); day+=SUN*sun*f*min(ggx(max(dot(N,H),0.),a)*.25/max(nv,.25),6.)*max(nl,0.);
  } else {
    day=A*(Ed*aoC+Esun)/3.14159; lam=A*(El*aoC+Elamp)/3.14159;
    if(sheen>0.){ float sf=pow(1.-nv,3.)*sheen; day+=sf*(Ed*ao+Esun*.6)/3.14159; lam+=sf*(El*ao+Elamp)/3.14159; }
    float fr=mix(f0,1.,F)*(1.-ro*.72)*mix(.55,1.,max(coat,1.-ro)); float rr=coat>0.?mix(ro,.03,coat):ro;
    if(vM!=1&&vM!=2&&vM!=3){ room(vP,R,rr); if(vM>=12&&uScaleM>4.) him(vP,R,rr); float so=mix(1.,ao,.8); if(vM==0||vM==7) fr*=.55; day+=gD*fr*so; lam+=gL*fr*so; sig=gS*fr*so; }
    float a=max(rr*rr,.004); day+=SUN*sun*max(nl,0.)*min(ggx(max(dot(N,H),0.),a)*.25*mix(f0,1.,pow(1.-max(dot(V,H),0.),5.)),coat>0.?30.:2.); lam+=vec3(1.,.72,.42)*58./(ld*ld+.25)*max(ndl,0.)*below*lsh*min(ggx(max(dot(N,HL),0.),max(a,.02))*.25*f0,3.);
    if(vM==12){
      // cased glass: a clear green skin over white. Light goes in, bounces off the white and comes back green, deeper where it travels further
      float path=1./max(sqrt(1.-(1.-nv*nv)/2.31),.3); vec3 tr=exp(-vec3(4.4,.98,2.05)*path*1.30);
      float low=clamp((vL.z-(3.16+.156*vL.y))/.80,0.,1.), lip=smoothstep(.045,.012,low);                      // 0 at the cut edge, 1 at the crown
      vec3 Nw=normalize(N+.012*vec3(sin(vL.x*5.3+vL.z*3.1),0.,sin(vL.x*3.7-vL.z*6.3))); vec3 Rw=reflect(-V,Nw), R2=reflect(-V,normalize(mix(N,vec3(0.,-.25,1.),.18)));
      float fc=.045+.955*pow(1.-max(dot(Nw,V),0.),5.);
      day=tr*(Ed*mix(ao,1.,.3)*mix(.55,1.05,smoothstep(-.1,.9,N.z))+Esun*1.3)/3.14159*.20; lam=tr*(El+Elamp*.3)/3.14159*.30;
      room(vP,Rw,.015); vec3 rd=gD*mix(vec3(1.),gD/(gD+.8),.35); day=day*(1.-fc)+rd*fc*1.45; lam+=gL*fc; sig=gS*fc;
      room(vP,R2,.10); day+=gD*tr*.085*vec3(.8,1.,.9); lam+=gL*tr*.10;                                          // a second, softer reflection from the white behind the green
      vec2 b=(vL.xz-vec2(.10,3.22)); float hot=exp(-dot(b*vec2(.62,1.15),b*vec2(.62,1.15)));
      lam+=exp(-vec3(5.6,.92,2.9)*path*.92)*vec3(1.,.88,.55)*(.05+.34*hot)*smoothstep(4.6,3.0,vL.z+.1);
      // the cut edge: thick glass that carries light along itself
      day=mix(day,tr*vec3(.5,1.25,.8)*(Ed+Esun*.6)*.16+rd*.10,lip*.8); lam=mix(lam,vec3(.42,1.15,.50)*1.5,lip*.75);
      day+=SUN*sun*max(nl,0.)*min(ggx(max(dot(N,H),0.),.0009)*.02,18.);
    }
    if(vM==13){ day=A*Ed*.30/3.14159; lam=vec3(1.,.80,.52)*(3.2+9.*exp(-dot(vL.xy*vec2(.9,1.6),vL.xy*vec2(.9,1.6)))); }
    if(vM==16){ // a clear tube with a lit thread of gas inside: white hot in the middle, deep green at the walls, and the room in the glass on top
      float c=pow(nv,1.5), core=smoothstep(.55,.98,nv); vec3 e=mix(vec3(0.,.30,.12),vec3(.10,1.05,.46),c)*4.2+vec3(3.2,4.2,3.4)*core*core; sig+=e*mix(.45,1.,c);
      vec3 body=vec3(.02,.20,.10)*(Ed*.5+Esun*.7)/3.14159; day=mix(body+gD*(.05+.95*F)*.9,gD*(.045+.95*F),uS*.8)+SUN*sun*max(nl,0.)*min(ggx(max(dot(N,H),0.),.006)*.03,9.); }
  }
  vec3 lin=day*uRoom*cool()*.47+lam*.92*uL+em*uL; o=vec4(grade(lin,sig,gl_FragCoord.xy),1.);
  if(uFlip>.5) o=vec4(o.rgb,.30*exp(-vP.z*1.15)*smoothstep(2.6,.4,vP.z));   // his likeness in the varnish
}`;
  // each hair is a thin strip that always turns its flat side to you
  const HR_V = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 h0; layout(location=1) in vec3 h1; layout(location=2) in vec3 h2; layout(location=3) in vec3 h3; layout(location=4) in vec3 h4; layout(location=5) in vec3 hC; layout(location=6) in vec2 hW;
uniform mat4 uB[15]; uniform vec3 uEye; uniform vec4 uPix; uniform float uFat; out vec3 vP,vT,vC; out float vK;
void main(){ int i=gl_VertexID/2; float sd=float(gl_VertexID&1)*2.-1.; vec3 p[5]=vec3[5](h0,h1,h2,h3,h4); mat4 b=uB[int(hW.y+.5)]; vec3 q=(b*vec4(p[i],1.)).xyz; vec3 t=normalize(mat3(b)*(p[min(i+1,4)]-p[max(i-1,0)])); vec3 v=normalize(uEye-q); float k=float(i)/4.;
  q+=normalize(cross(t,v))*sd*hW.x/40000.*uFat*mix(1.,.30,k*k); vP=q; vT=t; vC=hC*hC; vK=k; float d=q.y+13.2; vec2 I=uEye.xz+(q.xz-uEye.xz)*(13.2/d); gl_Position=vec4((uPix.xy+I*uPix.zw)*d,((d-6.)/10.*2.-1.)*d,d); }`;
  const HR_F = LIT + `
in vec3 vP,vT,vC; in float vK; out vec4 o;
void main(){
  vec3 T=normalize(vT), V=normalize(uEye-vP), Lp=normalize(uLP-vP); vec3 N=normalize(V-T*dot(V,T)); float hz=clamp((vP.z-.35)/1.95,0.,1.); vec3 up=normalize(N+vec3(0.,0.,.2));
  vec3 Ed=mix(sh9(uSHd,0,up),sh9(uSHd,9,up),hz), El=mix(sh9(uSHl,0,up),sh9(uSHl,9,up),hz); float ao=mix(.38,.95,vK);
  float s=gobo(vP,0.)*sunSh(vP-uD*.03,.0012,.0010), tl=dot(T,-uD), sl=sqrt(max(0.,1.-tl*tl)), tv=dot(T,V), sv=sqrt(max(0.,1.-tv*tv)); float ls=lampSh(vP+Lp*.03,.012,.003), tp=dot(T,Lp), sp=sqrt(max(0.,1.-tp*tp)); float d=length(uLP-vP);
  float f1=pow(max(0.,sl*sv-tl*tv-.0),60.), f2=pow(max(0.,sl*sv-(tl+.12)*tv),14.), p1=pow(max(0.,sp*sv-tp*tv),30.); vec3 Lm=vec3(1.,.72,.42)*58./(d*d+.25)*smoothstep(.05,.45,Lp.z)*ls;
  vec3 day=vC*(Ed*ao*1.1+SUN*s*sl*.55*mix(.5,1.,vK))/3.14159+SUN*s*(f1*.018+vC*f2*.32)*.5; vec3 lam=vC*(El*ao*1.1+Lm*sp*.55*mix(.5,1.,vK))/3.14159+Lm*(vec3(.010)+vC*.10)*p1;
  o=vec4(grade(day*uRoom*cool()*.47+lam*.92*uL,vec3(0.),gl_FragCoord.xy),1.);
}`;

  // ---------- the air in the room: sunbeams, the lamp's glow and dust
  // Worked out small, in two halves: the air behind the lamp and the gardener, and the air in front of them.
  const AIR_F = COMMON + `
uniform vec2 uA; uniform float uP; uniform int uN; out vec4 o;
void main(){
  vec2 I=(gl_FragCoord.xy-uA)/uP; vec3 r=vec3(I.x-uEye.x,CD,I.y-uEye.z)/CD; float yE=uEye.z+r.z*(W+CD)>0.?W:-CD-uEye.z/r.z;
  float j=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); vec2 sun=vec2(0.),lamp=vec2(0.);
  const float A=-5.; float dy=(W-A)/float(uN);
  for(int i=0;i<20;i++){ if(i>=uN) break; float y=A+(float(i)+j)*dy; if(y>yE) break; vec3 p=uEye+r*(y+CD); float g=gobo(p,2.6); if(g<.02) continue; g*=airSh(p)*shafts(p)*smoothstep(-5.,-2.,y)*(.70+.30*smoothstep(7.,-7.,p.x)); if(y>-.2) sun.x+=g*dy; else sun.y+=g*dy; }
  if(uL>.02){ float n=float(uN)*.6, dl=3.7/n; for(int i=0;i<12;i++){ if(float(i)>=n) break; float y=-2.05+(float(i)+j)*dl; if(y>yE) break; vec3 p=uEye+r*(y+CD); float c=cone(p); if(c<.004) continue; if(uManOn>.5) c*=mix(1.,airShL(p),.85); if(y>-.2) lamp.x+=c*dl; else lamp.y+=c*dl; } }
  o=sqrt(clamp(vec4(sun/vec2(2.,4.),lamp/2.),0.,1.));
}`;
  const FOG_V = `#version 300 es
layout(location=0) in vec2 p; uniform float uZ; void main(){ gl_Position=vec4(p,uZ,1.); }`;
  const FOG_F = `#version 300 es
precision highp float; uniform sampler2D tAir; uniform vec2 uInv, uTx; uniform vec4 uK; uniform float uFront, uDim; out vec4 o;
void main(){ vec2 u=gl_FragCoord.xy*uInv; vec4 a=vec4(0.),t; t=texture(tAir,u+uTx*vec2(-.9,-.4));a+=t*t; t=texture(tAir,u+uTx*vec2(.4,-.9));a+=t*t; t=texture(tAir,u+uTx*vec2(.9,.4));a+=t*t; t=texture(tAir,u+uTx*vec2(-.4,.9));a+=t*t; a*=.25;
  float s=uFront>.5?a.y*1.25:a.x*2., l=(uFront>.5?a.w:a.z)*2.; vec3 c=vec3(1.,.935,.80)*(1.-exp(-s*uK.x))+vec3(1.,.77,.46)*(1.-exp(-l*uK.y)); float n=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)*.006; o=vec4(max(vec3(0.),c+n),uDim); }`;
  // light that spills round the edges of what glows: the sign's tube, the bulb and the white inside of the shade
  const GLOW_F = `#version 300 es
precision highp float; in vec3 vP; in vec4 vC; flat in int vM; uniform float uL, uS; out vec4 o; void main(){ o=vec4(vM==16?vec3(.20,1.,.52)*uS:vM==15?vec3(1.,.80,.50)*uL:vM==13?vec3(1.,.74,.42)*.62*uL:vec3(0.),1.); }`;
  const BLUR_F = `#version 300 es
precision highp float; uniform sampler2D tAir; uniform vec2 uStep, uInv; out vec4 o; void main(){ vec2 u=gl_FragCoord.xy*uInv; vec4 c=texture(tAir,u)*.1370; float w[4]=float[4](.2380,.1300,.0490,.0145); float d[4]=float[4](1.458,3.403,5.351,7.302); for(int i=0;i<4;i++){ c+=(texture(tAir,u+uStep*d[i])+texture(tAir,u-uStep*d[i]))*w[i]; } o=c; }`;
  const SPILL_F = `#version 300 es
precision highp float; uniform sampler2D tAir, tWide; uniform vec2 uInv; uniform vec2 uK; out vec4 o; void main(){ vec2 u=gl_FragCoord.xy*uInv; vec3 c=texture(tAir,u).rgb*uK.x+texture(tWide,u).rgb*uK.y; o=vec4(c,0.); }`;
  const DUST_V = COMMON + `
uniform vec4 uPix, uK, uBox; uniform float uTime, uPt; out vec4 vC;
float h(float n){ return fract(sin(n)*43758.5453); }
void main(){ float i=float(gl_VertexID)+1.; vec3 a=vec3(h(i*1.73),h(i*3.11),h(i*5.37)), v=vec3(.006+.007*h(i*7.7),.004*(h(i*9.1)-.5),-.0035+.006*h(i*2.9)); vec3 s=fract(a+v*uTime);
  vec3 p=vec3(mix(uBox.x,uBox.y,s.x),mix(-4.2,1.3,s.y),mix(uBox.z,uBox.w,s.z)); p+=.22*vec3(sin(uTime*.31+i),sin(uTime*.23+i*2.),sin(uTime*.27+i*3.)); vec3 e=smoothstep(vec3(0.),vec3(.08),s)*smoothstep(vec3(1.),vec3(.92),s);
  float sun=gobo(p,1.5)*airSh(p)*(.25+shafts(p)), lam=cone(p)*(uManOn>.5?airShL(p):1.); float d=p.y+13.2, soft=abs(p.y+.3)*.42, tw=.65+.35*sin(uTime*(.8+h(i*4.4))+i*7.);
  vec2 I=uEye.xz+(p.xz-uEye.xz)*(13.2/d); gl_Position=vec4((uPix.xy+I*uPix.zw)*d,((d-6.)/10.*2.-1.)*d,d);
  float z=uPt*(.014+.020*h(i*6.3))*(13.2/d); gl_PointSize=max(1.6,z*(1.+soft)); float k=min(1.,z/1.6*.8+.2)/((1.+soft)*(1.+soft))*e.x*e.y*e.z*tw; vC=vec4(vec3(1.,.95,.84)*sun*uK.z+vec3(1.,.82,.54)*lam*uK.w,1.)*k; }`;
  const DUST_F = `#version 300 es
precision mediump float; in vec4 vC; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; o=vec4(vC.rgb*smoothstep(1.,.15,d),0.); }`;

  // ---------- his body: where every part stands for a given pose
  const RIG = { head: LOOK.head, lid: LOOK.lid, sho: { 1: [.300, 0, 1.480], "-1": [-.300, 0, 1.480] }, ul: .330, fl: .300, eye: [.108, -.225, .440] };
  function bones(p, out) {
    const root = mul(mul(move(-1.78, -.42, 0), turn(0, p.lean, 10 + p.yaw)), size(.94, .94, .94 * (1 + p.breath * .004)));
    const head = mul(root, mul(move(0, -.03, RIG.head + p.breath * .003), turn(p.hp, p.hr - p.lean * .6, p.hy)));
    out[0] = root; out[1] = head;
    for (const s of [-1, 1]) {
      const i = s < 0 ? 0 : 1, at = mul(head, move(s * RIG.eye[0], RIG.eye[1], RIG.eye[2]));
      out[2 + i] = mul(at, turn(p.ep, 0, p.ey)); out[4 + i] = mul(at, turn(-(RIG.lid[0] * (1 - p.shut) - 14 * p.shut - p.ep * .4), 0, 0)); out[6 + i] = mul(at, turn(RIG.lid[1] * (1 - p.shut) + 16 * p.shut + p.ep * .2, 0, 0));
    }
    const arm = (s, du, df, face, a, b) => { const S = RIG.sho[s], u = norm(du), S0 = [S[0], S[1], S[2] + p.breath * .004]; out[a] = mul(root, limb(S0, u, face)); const E = [S0[0] + u[0] * RIG.ul, S0[1] + u[1] * RIG.ul, S0[2] + u[2] * RIG.ul], f = norm(df); out[b] = mul(root, limb(E, f, face)); return [E[0] + f[0] * RIG.fl, E[1] + f[1] * RIG.fl, E[2] + f[2] * RIG.fl]; };
    arm(1, p.du, p.df, p.face, 8, 9);
    const c = [-.16 + p.sway * .02, -.16, -1], w = arm(-1, [-.36, -.02, -1], c, [1, -.35, 0], 10, 11), d = norm(c);
    out[12] = mul(root, mul(move(w[0] + d[0] * .135, w[1] + d[1] * .135 - .035, w[2] + d[2] * .135), mul(turn(p.sway * 1.2, p.can - p.lean + p.sway * 2.4, 28), move(0, 0, -.470))));
    return out;
  }

  const AIR = window.__air || { sun: .17, lamp: .14, dimBack: .15, dimFront: .06 };
  window.LampScene = function (cv, kind) {
    const gl = cv.getContext("webgl2", { antialias: true, alpha: !!(LOOK.guide || LOOK.stand), premultipliedAlpha: true, depth: true, stencil: false, powerPreference: "high-performance" }); if (!gl) return null;
    const small = Math.min(screen.width, screen.height) < 700, max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const link = (v, f) => { const o = gl.createProgram(); gl.attachShader(o, sh(gl.VERTEX_SHADER, v)); gl.attachShader(o, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(o); const L = {}; return { o, ok: () => { if (gl.getProgramParameter(o, gl.LINK_STATUS)) return true; for (const s of gl.getAttachedShaders(o)) { const m = gl.getShaderInfoLog(s); if (m) console.warn(m); } console.warn(gl.getProgramInfoLog(o)); return false; }, u: (n) => (n in L ? L[n] : (L[n] = gl.getUniformLocation(o, n))) }; };
    const PH = kind === "phone" && window.LampPhone && !window.__noPhone;
    const P = PH ? { ob: link(LampPhone.smooth(VS(false)), LampPhone.veiled(OB_F)), sh: link(VS(true), "#version 300 es\nprecision lowp float; void main(){}"), hr: link(HR_V, LampPhone.veiled(HR_F)), dust: link(DUST_V, DUST_F), room: link(BG_V, LampPhone.room(COMMON)) } : { bg: link(BG_V, BG_F), ob: link(VS(false), OB_F), sh: link(VS(true), "#version 300 es\nprecision lowp float; void main(){}"), hr: link(HR_V, HR_F), air: link(BG_V, AIR_F), fog: link(FOG_V, FOG_F), dust: link(DUST_V, DUST_F), glow: link(VS(false), GLOW_F), blur: link(FOG_V, BLUR_F), spill: link(FOG_V, SPILL_F) };
    const WIN = { desk: [-12.5, 10.5, -1.2, 9.2], phone: [-4.4, 4.4, -5.5, 11.5] }, SIGN = { desk: [-7.40, 5.52, 1], phone: [-3.45, 9.55, 1.42 / 1.53] };
    const T = {}, UNIT = { tAmb: 0, tSun: 1, tLamp: 2, tSign: 3, tGobo: 4, tEnv: 5, tEnvL: 6, tSh: 7, tShL: 8, tAir: 10, tWide: 11, tBrick: 12, tOak: 13 };
    const AN = gl.getExtension("EXT_texture_filter_anisotropic");
    async function tex(name, url, mip = true, wrap = false) {
      const r = await fetch(url); if (!r.ok) throw new Error(url); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none", imageOrientation: "flipY" });
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close && b.close();
      if (mip) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap === 2 ? gl.REPEAT : gl.CLAMP_TO_EDGE); if (AN && wrap === 2) gl.texParameterf(gl.TEXTURE_2D, AN.TEXTURE_MAX_ANISOTROPY_EXT, 8); const old = T[name]; T[name] = t; if (old) gl.deleteTexture(old);
    }
    function depthMap(n) {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, n, n);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { t, f, n };
    }
    let ph = null, S1 = null, S2 = null, air = null, shapes = null, light = null, tri = null; const spill = {};
    const Q = { taps: small ? 5 : 9, hair: 1, map: small ? 1024 : 2048, air: small ? 1 : 2, dust: small ? 60 : 150, det: 1, refl: small ? 0 : 1, spill: 1 };
    function airMap(w, h) {
      if (air && air.w === w && air.h === h) return air; if (air) { gl.deleteTexture(air.t); gl.deleteFramebuffer(air.f); }
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const [k, v] of [["MIN_FILTER", "LINEAR"], ["MAG_FILTER", "LINEAR"], ["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"]]) gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + k], gl[v]);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return (air = { t, f, w, h });
    }
    function sheet(k, w, h, deep) {
      let S = spill[k]; if (S && S.w === w && S.h === h) return S; if (S) { gl.deleteTexture(S.t); gl.deleteFramebuffer(S.f); if (S.d) gl.deleteRenderbuffer(S.d); }
      S = spill[k] = { w, h, t: gl.createTexture(), f: gl.createFramebuffer() }; gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, S.t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const [a, v] of [["MIN_FILTER", "LINEAR"], ["MAG_FILTER", "LINEAR"], ["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"]]) gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + a], gl[v]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, S.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, S.t, 0); if (deep) { S.d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, S.d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, S.d); } return S;
    }
    async function model(tag) {
      let m, buf;
      if (PH) { // a small table, then the shapes, unpacked by the browser away from the main thread
        const all = await new Response((await fetch("/site/3d/banker-phone.bin")).body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(), n = new Uint32Array(all, 0, 1)[0]; m = JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, n))); buf = all.slice(4 + n);
      } else {
        m = await (await fetch(`/site/3d/model${tag}.json`)).json(); const z = atob(m.data), raw = new Uint8Array(z.length); for (let i = 0; i < z.length; i++) raw[i] = z.charCodeAt(i); m.data = null;
        buf = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
      }
      light = m.light; const geo = {}; const O = m.off; let k = 0; const at = () => O[k++];
      const vb = (off, len, target = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, new Uint8Array(buf, off, len), gl.STATIC_DRAW); return b; };
      for (const n of ["man", "lamp", "sign"]) {
        const g = m[n], v = g.v, o = Array.from({ length: 6 }, at), va = gl.createVertexArray(); gl.bindVertexArray(va);
        if (n === "lamp" && LOOK.guide) { // the shade, its white lining and the finial hang on the yoke, so they get a joint of their own
          const at = new Int16Array(buf, o[0], v * 3), id = new Uint8Array(buf, o[1], v * 2); for (let i = 0; i < v; i++) if (id[i * 2 + 1] === 12 || id[i * 2 + 1] === 13 || at[i * 3 + 2] / 32767 * g.s > 4.04) id[i * 2] = 0;
        }
        vb(o[0], v * 6); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 0, 0);
        vb(o[1], v * 2); gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 2, gl.UNSIGNED_BYTE, 0, 0);
        vb(o[2], v * 6); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.SHORT, true, 0, 0);
        const c = new Uint8Array(v * 4), rgb = new Uint8Array(buf, o[3], v * 3), a = new Uint8Array(buf, o[4], v); for (let i = 0; i < v; i++) { c[i * 4] = rgb[i * 3]; c[i * 4 + 1] = rgb[i * 3 + 1]; c[i * 4 + 2] = rgb[i * 3 + 2]; c[i * 4 + 3] = a[i]; }
        const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, c, gl.STATIC_DRAW); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 0, 0);
        vb(o[5], g.t * (g.b ? 12 : 6), gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); geo[n] = { va, n: g.t * 3, s: g.s, ty: g.b ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
      }
      { const n = m.hair.n, o = Array.from({ length: 4 }, at), va = gl.createVertexArray(); gl.bindVertexArray(va); vb(o[0], n * 30); for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.SHORT, true, 30, i * 6); gl.vertexAttribDivisor(i, 1); }
        vb(o[1], n * 3); gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 3, gl.UNSIGNED_BYTE, true, 0, 0); gl.vertexAttribDivisor(5, 1);
        const w = new Uint8Array(n * 2), a = new Uint8Array(buf, o[2], n), b = new Uint8Array(buf, o[3], n); for (let i = 0; i < n; i++) { w[i * 2] = a[i]; w[i * 2 + 1] = b[i]; } const wb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, wb); gl.bufferData(gl.ARRAY_BUFFER, w, gl.STATIC_DRAW); gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 2, gl.UNSIGNED_BYTE, false, 0, 0); gl.vertexAttribDivisor(6, 1); gl.bindVertexArray(null); geo.hair = { va, n }; }
      shapes = geo;
    }
    const D0 = norm([.74, .62, -.56]), U0 = norm(cross(D0, [0, 0, 1])), W0 = norm(cross(U0, D0)), LP = [-.12, -.05, 3.08];
    const sunDir = (a, b) => norm([D0[0] + U0[0] * a + W0[0] * b, D0[1] + U0[1] * a + W0[1] * b, D0[2] + U0[2] * a + W0[2] * b]);
    const BOX = () => { const s = SIGN[kind]; return [[-1.85, 1.85, -1.1, 1.1, 0, 4.4], [-3.0, -.45, -1.2, .5, 0, 2.75], [s[0] - .1, s[0] + 3.95 * 1.53 * s[2] + .1, 1.2, 1.75, s[1] - .2, s[1] + 1.65]]; };
    const B = Array.from({ length: 15 }, () => move(0, 0, 0)), flat = new Float32Array(15 * 16);
    const api = {
      ready: false, acts: false, Q, gl,
      async load(onStep) {
        tri = gl.createVertexArray(); gl.bindVertexArray(tri); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
        await Promise.all([tex("tAmb", `/site/3d/${kind}-sky.webp`), tex("tSun", `/site/3d/${kind}-sun.webp`), tex("tLamp", `/site/3d/${kind}-lamp.webp`), tex("tSign", `/site/3d/${kind}-sign.webp`), tex("tGobo", "/site/3d/branch.webp"), tex("tEnv", "/site/3d/room.webp", true, true), tex("tEnvL", "/site/3d/room-lamp.webp", true, true), ...(PH ? [] : [tex("tBrick", "/site/3d/brick.webp", true, 2), tex("tOak", "/site/3d/oak.webp", true, 2)]), model(LOOK.model + (small ? "-light" : ""))]);
        if (PH) { await LampPhone.linked(gl, P); ph = LampPhone.make({ gl, P, T, tex, UNIT, WIN: WIN.phone, D0, W0, U0, CD, CZ, WALL, AIR }); await ph.load(); }
        for (const k in P) if (!P[k].ok()) throw new Error("shader " + k);
        S1 = depthMap(Q.map); S2 = depthMap(small ? 512 : 1024); const s = SIGN[kind]; B[14] = mul(move(s[0], WALL, s[1]), size(s[2], s[2], s[2]));
        for (const k of ["bg", "ob", "hr", "air", "fog", "dust", "blur", "spill", "room"]) { const p = P[k]; if (!p) continue; gl.useProgram(p.o); for (const n in UNIT) { const l = p.u(n); if (l) gl.uniform1i(l, UNIT[n]); } if (k === "fog" || k === "blur" || k === "spill") continue; gl.uniform4f(p.u("uWin"), ...WIN[kind]); gl.uniform3f(p.u("uD0"), ...D0); gl.uniform3f(p.u("uU"), ...U0); gl.uniform3f(p.u("uW"), ...W0); gl.uniform3f(p.u("uLP"), ...LP); const l = p.u("uSHd[0]") || p.u("uSHd"); if (l) { gl.uniform3fv(l, light.day); gl.uniform3fv(p.u("uSHl[0]"), light.lamp); } }
        api.ready = api.acts = true; onStep();
      },
      // the fine set, for screens that can show it: sharper brick and oak, a sharper room in the brass, and every facet of the lamp and the gardener
      async better() { if (PH || small || max < 8192 || (window.__fit || 1) < .8 || (navigator.connection && navigator.connection.saveData)) return; await Promise.all([...(kind === "desk" ? [tex("tSun", "/site/3d/desk-sun-hq.webp")] : []), tex("tEnv", "/site/3d/room-hq.webp", true, true)]); await model(LOOK.model + "-hq"); },
      draw(s) {
        if (!api.ready || gl.isContextLost()) return; const geo = shapes, him = s.man !== false && !LOOK.guide;
        const w = Math.max(1, Math.round(s.w * s.dpr)), h = Math.max(1, Math.round(s.h * s.dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        const eye = [s.cam[0], -CD, CZ + s.cam[1]], D = sunDir(s.sun[0], s.sun[1]);
        bones(s.pose, B); if (LOOK.guide) { B[13] = turn(0, 0, s.yaw || 0); B[0] = mul(B[13], mul(move(0, 0, 3.36), mul(turn(s.tilt || 0, 0, 0), move(0, 0, -3.36)))); }
        for (let i = 0; i < 15; i++) flat.set(B[i], i * 16);
        // the sun's own view, fitted to the things that cast shadows
        const up = norm(cross(U0, D)), ri = norm(cross(D, up)); let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
        for (const b of BOX()) for (let i = 0; i < 8; i++) { const p = [b[i & 1], b[2 + (i >> 1 & 1)], b[4 + (i >> 2 & 1)]], q = [dot(p, ri), dot(p, up), dot(p, D)]; for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], q[j]); hi[j] = Math.max(hi[j], q[j]); } }
        hi[2] += 6; const m = (a, k) => 2 / (hi[k] - lo[k]) * a, c = (k) => -(hi[k] + lo[k]) / (hi[k] - lo[k]);
        const sunVP = new Float32Array([m(ri[0], 0), m(up[0], 1), m(D[0], 2), 0, m(ri[1], 0), m(up[1], 1), m(D[1], 2), 0, m(ri[2], 0), m(up[2], 1), m(D[2], 2), 0, c(0), c(1), c(2), 1]);
        // the lamp's view of the gardener
        const aim = norm([-1.72 - LP[0], -.42 - LP[1], 1.05 - LP[2]]), lr = norm(cross(aim, [0, 0, 1])), lu = cross(lr, aim), f = 1 / Math.tan(37 * D2R), n = .5, fa = 8, A = (fa + n) / (fa - n), C = -2 * fa * n / (fa - n);
        const lampVP = new Float32Array([f * lr[0], f * lu[0], A * aim[0], aim[0], f * lr[1], f * lu[1], A * aim[1], aim[1], f * lr[2], f * lu[2], A * aim[2], aim[2], -f * dot(lr, LP), -f * dot(lu, LP), -A * dot(aim, LP) + C, -dot(aim, LP)]);
        const half = new Float32Array([.5, 0, 0, 0, 0, .5, 0, 0, 0, 0, .5, 0, .5, .5, .5, 1]);
        const mesh = (g, p) => { gl.uniform1f(p.u("uScale"), g.s); gl.bindVertexArray(g.va); gl.drawElements(gl.TRIANGLES, g.n, g.ty, 0); };
        gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.useProgram(P.sh.o); gl.uniformMatrix4fv(P.sh.u("uB[0]"), false, flat); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
        const turnOf = ph && !s.cut ? ph.turn(sunVP, lampVP, S1, S2) : null; // on a phone the two shadow pictures take turns
        for (const [S, vp, list] of [[S1, sunVP, him ? ["lamp", "sign", "man"] : ["lamp", "sign"]], [S2, lampVP, him ? ["man"] : []]]) { if (S === S2 && s.lamp < .02) continue; if (turnOf && !turnOf.includes(S)) continue; gl.bindFramebuffer(gl.FRAMEBUFFER, S.f); gl.viewport(0, 0, S.n, S.n); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(P.sh.u("uVP"), false, vp); for (const g of list) mesh(geo[g], P.sh); }
        gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT);
        // nothing behind the chat card is ever seen, so nothing there is drawn
        if (s.hole && s.hole[2] > 0 && s.hole[3] > 0) { const [x, y, a, b] = s.hole.map((v) => Math.round(v * s.dpr)); gl.enable(gl.SCISSOR_TEST); gl.scissor(x, h - y - b, a, b); gl.clearDepth(0); gl.clearColor(1, .99, .97, 1); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT); gl.clearDepth(1); gl.disable(gl.SCISSOR_TEST); }
        const bind = { ...T, tSh: S1.t, tShL: S2.t }; for (const k in UNIT) if (bind[k]) { gl.activeTexture(gl.TEXTURE0 + UNIT[k]); gl.bindTexture(gl.TEXTURE_2D, bind[k]); }
        const pp = s.ppu * s.dpr, ax = s.ax * s.dpr, ay = h - s.ay * s.dpr, foot = [-1, 1].map((k) => { const b = B[0], x = k * .175, y = -.08; return [b[0] * x + b[4] * y + b[12], b[1] * x + b[5] * y + b[13], 0]; }).flat();
        const shared = (p) => { gl.useProgram(p.o); gl.uniform3f(p.u("uEye"), ...eye); gl.uniform3f(p.u("uD"), ...D); gl.uniform1f(p.u("uRoom"), s.room); gl.uniform1f(p.u("uL"), s.lamp); gl.uniform1f(p.u("uS"), s.sign); gl.uniform1f(p.u("uReach"), s.reach ?? 14); gl.uniform1f(p.u("uCone"), s.cone ?? .5); gl.uniform1f(p.u("uWide"), s.wide || 0); gl.uniform1f(p.u("uSoft"), 1); gl.uniform1f(p.u("uManOn"), him ? 1 : 0); gl.uniform1i(p.u("uTaps"), Q.taps); gl.uniform3fv(p.u("uMan[0]"), foot); gl.uniformMatrix4fv(p.u("uSh"), false, mul(half, ph && !s.cut ? ph.sun : sunVP)); gl.uniformMatrix4fv(p.u("uShL"), false, mul(half, ph && !s.cut ? ph.lamp : lampVP)); if (ph) ph.veil(p, s, ax, ay, pp, eye); const x = p.u("uPix"); if (x) gl.uniform4f(x, ax / w * 2 - 1, ay / h * 2 - 1, pp / w * 2, pp / h * 2); };
        const spillOver = () => {
          const t1 = pp * .040, t2 = pp * .115, a = [Math.max(8, Math.round(w / t1)), Math.max(8, Math.round(h / t1))], b = [Math.max(8, Math.round(w / t2)), Math.max(8, Math.round(h / t2))], G = sheet("g", ...a, true), H1 = sheet("a", ...a), H2 = sheet("b", ...b), H3 = sheet("c", ...b);
          gl.activeTexture(gl.TEXTURE0 + UNIT.tAir); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0 + UNIT.tWide); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, G.f); gl.viewport(0, 0, G.w, G.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); shared(P.glow); gl.uniformMatrix4fv(P.glow.u("uB[0]"), false, flat); for (const k of s.cut ? ["lamp"] : ["lamp", "sign"]) mesh(geo[k], P.glow);
          gl.disable(gl.DEPTH_TEST); gl.useProgram(P.blur.o); gl.bindVertexArray(tri); gl.activeTexture(gl.TEXTURE0 + UNIT.tAir); gl.uniform1f(P.blur.u("uZ"), 0);
          const pass = (from, to, x, y) => { gl.bindTexture(gl.TEXTURE_2D, from.t); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); gl.uniform2f(P.blur.u("uInv"), 1 / to.w, 1 / to.h); gl.uniform2f(P.blur.u("uStep"), x / to.w, y / to.h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
          pass(G, H1, 1, 0); pass(H1, G, 0, 1); pass(G, H2, 1, 0); pass(H2, H3, 0, 1);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.useProgram(P.spill.o); gl.bindTexture(gl.TEXTURE_2D, G.t); gl.activeTexture(gl.TEXTURE0 + UNIT.tWide); gl.bindTexture(gl.TEXTURE_2D, H3.t); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); gl.depthMask(false); gl.enable(gl.DEPTH_TEST); gl.uniform1f(P.spill.u("uZ"), -.99); gl.uniform2f(P.spill.u("uInv"), 1 / w, 1 / h); const e = 1.15 - .72 * s.room; gl.uniform2f(P.spill.u("uK"), .30 * e, .42 * e); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.depthMask(true);
        };
        if (ph && !s.cut) { // a phone: his desk, wall and air come from the finished pictures; the things on it are drawn live
          shared(P.ob); gl.uniformMatrix4fv(P.ob.u("uB[0]"), false, flat); for (const k of him ? ["man", "lamp", "sign"] : ["lamp", "sign"]) { gl.uniform1f(P.ob.u("uScaleM"), geo[k].s); mesh(geo[k], P.ob); }
          shared(P.hr); gl.uniformMatrix4fv(P.hr.u("uB[0]"), false, flat); gl.uniform1f(P.hr.u("uFat"), Math.max(1 / Math.sqrt(Q.hair), .55 / (pp * .0035))); gl.bindVertexArray(geo.hair.va); if (him) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 10, Math.floor(geo.hair.n * Q.hair));
          shared(P.room); gl.bindVertexArray(tri); gl.drawArrays(gl.TRIANGLES, 0, 3);
          if (Q.dust) { const glow = s.lamp * (1.15 - .75 * s.room); gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE); shared(P.dust); gl.uniform1f(P.dust.u("uTime"), (s.time || 0) + 40); gl.uniform1f(P.dust.u("uPt"), pp); gl.uniform4f(P.dust.u("uBox"), -3.6, 3.6, .1, 10.5); gl.uniform4f(P.dust.u("uK"), 0, 0, 1.1 * (.35 + .65 * s.room), 2.2 * glow); gl.drawArrays(gl.POINTS, 0, Q.dust); gl.disable(gl.BLEND); gl.depthMask(true); }
          ph.close(w, h, s, tri); gl.bindVertexArray(null); return;
        }
        if (s.cut && him) { // only the banker, on clear glass: he stands on the page itself
          gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); shared(P.ob); gl.uniformMatrix4fv(P.ob.u("uB[0]"), false, flat); gl.uniform1f(P.ob.u("uScaleM"), geo.man.s); mesh(geo.man, P.ob);
          shared(P.hr); gl.uniformMatrix4fv(P.hr.u("uB[0]"), false, flat); gl.uniform1f(P.hr.u("uFat"), Math.max(1 / Math.sqrt(Q.hair), .55 / (pp * .0035))); gl.bindVertexArray(geo.hair.va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 10, Math.floor(geo.hair.n * Q.hair)); gl.bindVertexArray(null); return;
        }
        if (s.cut) { // only the lamp, on clear glass: what the page shows through
          gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); shared(P.ob); gl.uniformMatrix4fv(P.ob.u("uB[0]"), false, flat); gl.uniform1f(P.ob.u("uScaleM"), geo.lamp.s); mesh(geo.lamp, P.ob); if (Q.spill) spillOver(); gl.bindVertexArray(null); return;
        }
        shared(P.ob); gl.uniformMatrix4fv(P.ob.u("uB[0]"), false, flat); for (const k of him ? ["man", "lamp", "sign"] : ["lamp", "sign"]) { gl.uniform1f(P.ob.u("uScaleM"), geo[k].s); mesh(geo[k], P.ob); }
        shared(P.hr); gl.uniformMatrix4fv(P.hr.u("uB[0]"), false, flat); gl.uniform1f(P.hr.u("uFat"), Math.max(1 / Math.sqrt(Q.hair), .55 / (pp * .0035))); gl.bindVertexArray(geo.hair.va); if (him) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 10, Math.floor(geo.hair.n * Q.hair));
        shared(P.bg); gl.uniform2f(P.bg.u("uA"), ax, ay); gl.uniform1f(P.bg.u("uP"), pp); gl.uniform1f(P.bg.u("uDet"), Q.det); gl.bindVertexArray(tri); gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (Q.refl) {
          // the oak is varnished: he and the lamp stand on their own faint reflections
          shared(P.ob); gl.uniform1f(P.ob.u("uFlip"), 1); gl.uniformMatrix4fv(P.ob.u("uB[0]"), false, flat); gl.colorMask(false, false, false, false); for (const k of him ? ["man", "lamp"] : ["lamp"]) { gl.uniform1f(P.ob.u("uScaleM"), geo[k].s); mesh(geo[k], P.ob); }
          gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); for (const k of him ? ["man", "lamp"] : ["lamp"]) { gl.uniform1f(P.ob.u("uScaleM"), geo[k].s); mesh(geo[k], P.ob); }
          gl.disable(gl.BLEND); gl.depthMask(true); gl.uniform1f(P.ob.u("uFlip"), 0); gl.bindVertexArray(tri);
        }
        if (Q.spill && (s.sign > .02 || s.lamp > .02)) spillOver();
        if (Q.air) {
          // the beams, worked out at half size or less, then laid over the room in two layers
          const k = Q.air > 1 ? .5 : small ? .40 : .36, aw = Math.max(1, Math.round(w * k)), ah = Math.max(1, Math.round(h * k)), a = airMap(aw, ah);
          gl.disable(gl.DEPTH_TEST); gl.activeTexture(gl.TEXTURE0 + UNIT.tAir); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, a.f); gl.viewport(0, 0, aw, ah);
          shared(P.air); gl.uniform2f(P.air.u("uA"), ax * aw / w, ay * ah / h); gl.uniform1f(P.air.u("uP"), pp * aw / w); gl.uniform1i(P.air.u("uN"), Q.air > 1 ? 16 : 10); gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.enable(gl.BLEND); gl.depthMask(false); gl.useProgram(P.fog.o); const F = P.fog, glow = s.lamp * (1.15 - .75 * s.room), K = [AIR.sun * (.25 + .75 * s.room), AIR.lamp * glow];
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform2f(F.u("uInv"), 1 / w, 1 / h); gl.uniform2f(F.u("uTx"), 1 / aw, 1 / ah); gl.uniform4f(F.u("uK"), K[0], K[1], 0, 0);
          gl.enable(gl.DEPTH_TEST); gl.uniform1f(F.u("uZ"), (14.4 - 6) / 10 * 2 - 1); gl.uniform1f(F.u("uFront"), 0); gl.uniform1f(F.u("uDim"), AIR.dimBack * s.room); gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.uniform1f(F.u("uZ"), -.99); gl.uniform1f(F.u("uFront"), 1); gl.uniform1f(F.u("uDim"), AIR.dimFront * s.room); gl.drawArrays(gl.TRIANGLES, 0, 3);
          if (Q.dust) { gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE); shared(P.dust); gl.uniform1f(P.dust.u("uTime"), (s.time || 0) + 40); gl.uniform1f(P.dust.u("uPt"), pp); gl.uniform4f(P.dust.u("uBox"), ...(kind === "desk" ? [-8.5, 5.5, .1, 7.6] : [-3.6, 3.6, .1, 10.5])); gl.uniform4f(P.dust.u("uK"), 0, 0, 1.1 * (.35 + .65 * s.room), 2.2 * glow); gl.drawArrays(gl.POINTS, 0, Q.dust); }
          gl.disable(gl.BLEND); gl.depthMask(true);
        }
        if (LOOK.guide || LOOK.stand) { gl.colorMask(false, false, false, true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.colorMask(true, true, true, true); }
        gl.bindVertexArray(null);
      },
      // one notch lighter, for a device that can't keep up, and back again if that didn't help
      ease() { if (Q.refl) Q.refl = 0; else if (Q.taps > 5) Q.taps = 5; else if (Q.air > 1) Q.air = 1; else if (Q.dust > 40) Q.dust = 40; else if (Q.hair > .7) Q.hair = .6; else if (S1 && Q.map > 1024) { Q.map = 1024; gl.deleteTexture(S1.t); gl.deleteFramebuffer(S1.f); S1 = depthMap(1024); } else if (Q.taps > 3) Q.taps = 3; else if (Q.air) Q.air = 0; else return false; return true; },
      undo(q) { Q.taps = q.taps; Q.hair = q.hair; Q.air = q.air; Q.dust = q.dust; Q.refl = q.refl; }
    };
    if (window.__bake) window.__bake.inner = { gl, P, T, link, tex, COMMON, LIT, OB_F, AIR_F, VS, BG_V, FOG_V, D0, U0, W0, sunDir, kind, UNIT, geo: () => shapes, bones, flat, B, mul, norm, cross, dot, BOX, depthMap, light: () => light, tri: () => tri, LP, sheet, spill };
    return api;
  };
})();
