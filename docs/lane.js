'use strict';
/* The lane: a small 3D world drawn like a print.
   Fences shaped like tally marks lead past a kettlebell, an hourglass, two chess pieces and some books to a house with its light on.
   Everything is built here from simple shapes, so there are no model files and no libraries.
   Units are metres. The road runs from z = 0 to the front door at z = -HOME. */
const HOME = 70;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const random = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// Where the middle of the road is. It winds, then runs straight to the door.
const road = z => 2.6 * Math.sin(z * Math.PI / 28) * ease(-HOME, -HOME + 20, z) * ease(2, -12, z);

const bump = (() => {
  const r = random(8), v = Array.from({ length: 4096 }, r), at = (x, z) => v[((x & 63) + (z & 63) * 64)];
  return (x, z) => { const i = Math.floor(x), j = Math.floor(z), f = ease(0, 1, x - i), g = ease(0, 1, z - j); return lerp(lerp(at(i, j), at(i + 1, j), f), lerp(at(i, j + 1), at(i + 1, j + 1), f), g); };
})();
function ground(x, z) {
  const off = Math.abs(x - road(z));
  return ease(5, 34, off) * (bump(x * .045 + 9, z * .045 + 3) * 7 - 1.2) + ease(2, 9, off) * (bump(x * .16, z * .16) - .4) * .7;
}

/* ───────── Shapes ─────────
   Each corner holds a place (3), a direction it faces (3), a distance along the surface that the carved lines follow (1) and a material (1). */
const INK = 0, CORAL = 1, LEAF = 2, FIELD = 3, LIGHT = 4, WALL = 5, POST = 6, RAIL = 7;
const data = [];
const corner = (p, n, h, m) => data.push(p[0], p[1], p[2], n[0], n[1], n[2], h, m);
const quad = (a, b, c, d) => { for (const v of [a, b, c, a, c, d]) corner(...v); };
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Spin an outline of [radius, height] points around the upright axis, like a potter's wheel.
function spin(outline, material, sides = 40) {
  const steps = outline.slice(1).map((p, i) => unit([p[1] - outline[i][1], outline[i][0] - p[0]]));
  const near = (a, b) => b && a[0] * b[0] + a[1] * b[1] > .6 ? unit([a[0] + b[0], a[1] + b[1]]) : a;
  let along = 0;
  steps.forEach((n, i) => {
    const [a, b] = [outline[i], outline[i + 1]], low = near(n, steps[i - 1]), high = near(n, steps[i + 1]), next = along + Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0; s < sides; s++) {
      const [u, v] = [s, s + 1].map(k => [Math.cos(k / sides * 2 * Math.PI), Math.sin(k / sides * 2 * Math.PI)]);
      const at = (p, c, f, h) => [[p[0] * c[0], p[1], p[0] * c[1]], [f[0] * c[0], f[1], f[0] * c[1]], h, material];
      quad(at(a, u, low, along), at(a, v, low, along), at(b, v, high, next), at(b, u, high, next));
    }
    along = next;
  });
}
// A rounded rod through a list of points.
function rod(points, radius, material, sides = 12) {
  const dir = (a, b) => unit(b.map((v, i) => v - a[i])), rings = [];
  const first = dir(points[0], points[1]), last = dir(points.at(-2), points.at(-1));
  for (let i = 0; i <= 4; i++) { const t = i / 4 * Math.PI / 2; rings.push([points[0].map((v, k) => v - first[k] * radius * Math.cos(t)), first, radius * Math.sin(t), -Math.cos(t)]); }
  points.slice(1, -1).forEach((p, i) => rings.push([p, dir(points[i], points[i + 2]), radius, 0]));
  for (let i = 0; i <= 4; i++) { const t = i / 4 * Math.PI / 2; rings.push([points.at(-1).map((v, k) => v + last[k] * radius * Math.sin(t)), last, radius * Math.cos(t), Math.sin(t)]); }
  let along = 0;
  const circle = ([p, d, r, tip], h) => {
    const x = unit(cross(d, Math.abs(d[1]) > .9 ? [0, 0, 1] : [0, 1, 0])), y = cross(d, x);
    return Array.from({ length: sides + 1 }, (_, s) => { const c = Math.cos(s / sides * 2 * Math.PI), q = Math.sin(s / sides * 2 * Math.PI), n = [0, 1, 2].map(k => x[k] * c + y[k] * q); return [p.map((v, k) => v + n[k] * r), unit(n.map((v, k) => v * Math.sqrt(1 - tip * tip) + d[k] * tip)), h, material]; });
  };
  for (let i = 0; i < rings.length - 1; i++) {
    const next = along + Math.hypot(...rings[i][0].map((v, k) => v - rings[i + 1][0][k])) + .001, a = circle(rings[i], along), b = circle(rings[i + 1], next);
    for (let s = 0; s < sides; s++) quad(a[s], a[s + 1], b[s + 1], b[s]);
    along = next;
  }
}
function box(x, y, z, w, h, d, material) {
  const [X, Y, Z] = [w / 2, h / 2, d / 2];
  for (const [n, u, v] of [[[0, 0, 1], [X, 0, 0], [0, Y, 0]], [[0, 0, -1], [X, 0, 0], [0, Y, 0]], [[1, 0, 0], [0, 0, Z], [0, Y, 0]], [[-1, 0, 0], [0, 0, Z], [0, Y, 0]], [[0, 1, 0], [X, 0, 0], [0, 0, Z]], [[0, -1, 0], [X, 0, 0], [0, 0, Z]]]) {
    const c = [x + n[0] * X, y + n[1] * Y, z + n[2] * Z], lv = Math.hypot(...v);
    const at = (a, b) => [c.map((k, i) => k + u[i] * a + v[i] * b), n, b * lv, material];
    quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1));
  }
}
// Build something at the origin, then turn it, size it and stand it in the world.
function stand(x, z, turn, size, build, sink = .05) {
  const from = data.length, c = Math.cos(turn), s = Math.sin(turn), y = ground(x, z) - sink;
  build();
  for (let i = from; i < data.length; i += 8) {
    const [px, py, pz, nx, , nz] = data.slice(i, i + 6);
    data[i] = x + (px * c + pz * s) * size; data[i + 1] = y + py * size; data[i + 2] = z + (pz * c - px * s) * size;
    data[i + 3] = nx * c + nz * s; data[i + 5] = nz * c - nx * s; data[i + 6] *= size;
  }
}
const arc = (cx, cy, r, from, to, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(from, to, i / n) * Math.PI / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });

// Four posts and a coral rail across them: one tally of five.
function tally() {
  [-.75, -.25, .25, .75].forEach((x, i) => rod([[x, -.3, 0], [x + [.02, -.02, .01, -.01][i], 1.2 + [.03, -.03, .05, 0][i], 0]], .085, POST));
  rod([[-1.12, .28, .13], [1.12, 1.02, .13]], .08, RAIL);
}
const kettlebell = () => {
  spin([[0, 0], [.42, 0], ...arc(0, .62, .68, -58, 78, 26), [0, 1.29]], INK, 56);
  rod(Array.from({ length: 33 }, (_, i) => { const a = lerp(218, -38, i / 32) * Math.PI / 180, wide = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** .8; return [wide * .47, 1.36 + Math.sin(a) * .47, 0]; }), .115, RAIL, 20);
};
const hourglass = () => {
  for (const y of [0, 2.02]) spin([[0, y], [.7, y], [.74, y + .05], [.74, y + .13], [.7, y + .18], [0, y + .18]], INK, 48);
  for (const a of [.5, 2.6, 4.7]) rod([[Math.cos(a) * .6, .16, Math.sin(a) * .6], [Math.cos(a) * .6, 2.04, Math.sin(a) * .6]], .045, POST);
  spin([[.42, .18], [.5, .32], [.5, .55], [.4, .78], [.2, .98], [.075, 1.1], [.2, 1.22], [.4, 1.42], [.5, 1.65], [.5, 1.88], [.42, 2.02]], WALL, 44);
  spin([[.46, .19], [.525, .33], [.52, .5], [.3, .66], [0, .8]], CORAL, 44);
  spin([[.085, 1.12], [.215, 1.22], [.415, 1.42], [.47, 1.52], [0, 1.5]], CORAL, 44);
};
const foot = [[0, 0], [.6, 0], [.62, .06], [.62, .16], [.52, .24], [.54, .3], [.48, .38]];
const king = () => {
  spin([...foot, [.32, .6], [.25, .95], [.22, 1.4], [.24, 1.62], [.36, 1.68], [.36, 1.75], [.27, 1.8], [.3, 1.86], [.25, 1.9], [.29, 2.08], [.37, 2.32], [.36, 2.38], [.2, 2.46], [.09, 2.52], [0, 2.54]], INK, 52);
  box(0, 2.72, 0, .11, .42, .11, CORAL); box(0, 2.76, 0, .34, .11, .11, CORAL);
};
const pawn = () => spin([...foot, [.3, .58], [.21, .85], [.18, 1.08], [.2, 1.14], [.33, 1.18], [.33, 1.24], [.2, 1.29], ...arc(0, 1.53, .3, -50, 90, 16)], INK, 48);
const books = () => {
  [[0, .2, 1.9, .34, 1.35, .12, INK], [.06, .55, 1.7, .3, 1.25, -.2, CORAL], [-.05, .9, 1.55, .36, 1.15, .3, INK]].forEach(([x, y, w, h, d, turn, cover]) => {
    const from = data.length, c = Math.cos(turn), s = Math.sin(turn);
    box(0, y + h / 2 - .03, 0, w, .06, d, cover); box(0, y - h / 2 + .03, 0, w, .06, d, cover); box(-w / 2 + .03, y, 0, .06, h, d, cover); box(.02, y, 0, w - .14, h - .12, d - .1, WALL);
    for (let i = from; i < data.length; i += 8) for (const k of [0, 3]) { const a = data[i + k], b = data[i + k + 2]; data[i + k] = a * c + b * s + (k ? 0 : x); data[i + k + 2] = b * c - a * s; }
  });
};
const poplar = () => { rod([[0, -.3, 0], [0, 1, 0]], .09, INK, 8); spin([[0, .5], [.3, .62], [.5, 1.1], [.58, 1.8], [.52, 2.7], [.38, 3.6], [.18, 4.4], [0, 4.8]], LEAF, 22); };
const house = () => {
  const w = 2.6, wall = 2.9, top = 4.7, deep = 5, f = [0, 0, 1];
  const face = (...pts) => pts.map(([x, y]) => [[x, y, 0], f, y, WALL]);
  quad(...face([-w, -1], [w, -1], [w, wall], [-w, wall])); quad(...face([-w, wall], [w, wall], [0, top], [0, top]));
  for (const s of [-1, 1]) {
    const n = unit([s * (top - wall), w, 0]), side = [s, 0, 0], over = .3, ex = s * (w + over), ey = wall - over * (top - wall) / w;
    quad([[s * w, -1, 0], side, -1, WALL], [[s * w, -1, -deep], side, -1, WALL], [[s * w, wall, -deep], side, wall, WALL], [[s * w, wall, 0], side, wall, WALL]);
    quad([[ex, ey + .1, .3], n, 0, CORAL], [[ex, ey + .1, -deep], n, 0, CORAL], [[0, top + .14, -deep], n, 3.4, CORAL], [[0, top + .14, .3], n, 3.4, CORAL]);
    rod([[ex, ey, .3], [0, top + .06, .3]], .09, POST);
  }
  box(1.3, 4.7, -2, .6, 1.5, .6, WALL);
  const lamp = (x, y, hw, hh) => { quad(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [[x + a * hw, y + b * hh, .03], f, 0, LIGHT])); };
  lamp(0, 1.1, .7, 1.15); lamp(-1.7, 1.55, .4, .48); lamp(1.7, 1.55, .4, .48);
  rod([[-.78, -.05, .05], [-.78, 2.33, .05], [.78, 2.33, .05], [.78, -.05, .05]], .07, POST, 8);
  for (const x of [-1.7, 1.7]) { box(x, 1.55, .05, .06, .96, .05, INK); box(x, 1.55, .05, .8, .06, .05, INK); }
};
const THINGS = { kettlebell, hourglass, king, pawn, books, tally };
// What stands along the road: name, side of the road, distance, turn, size
const SIGHTS = [['kettlebell', 4.4, 15, -.35, 1.75], ['hourglass', -4.2, 28, .3, 1.6], ['king', 4.5, 41, 0, 1.6], ['pawn', 6.6, 39, 0, 1.35], ['books', -4.4, 53, .5, 1.5]];
const place = ([, side, far]) => [road(-far) + side, -far];

function field() {
  const X = [-90, -60, -42, -30, -22, -16, -12, -9, -7, -5.5, -4.2, -3, -2, -1, 0, 1, 2, 3, 4.2, 5.5, 7, 9, 12, 16, 22, 30, 42, 60, 90], rows = 130;
  const at = (u, k) => {
    const z = lerp(14, -150, k / rows), x = road(z) + u, e = .3;
    return [[x, ground(x, z), z], unit([ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)]), u, FIELD];
  };
  const grid = Array.from({ length: rows + 1 }, (_, k) => X.map(u => at(u, k)));
  for (let k = 0; k < rows; k++) for (let i = 0; i < X.length - 1; i++) quad(grid[k][i], grid[k][i + 1], grid[k + 1][i + 1], grid[k + 1][i]);
}
function world() {
  data.length = 0; field();
  for (const s of SIGHTS) { const [x, z] = place(s); stand(x, z, s[3], s[4], THINGS[s[0]]); }
  // Fences on both sides, turned to face you so each one reads as a tally.
  for (let i = 0; i < 15; i++) for (const side of [-1, 1]) {
    const far = 4.6 + i * 4.3 + (side > 0 ? 0 : 2.1), x = road(-far) + side * 2.75;
    if (far < HOME - 3) stand(x, -far, side * -.5, .92, tally, 0);
  }
  const r = random(21);
  for (let i = 0; i < 74; i++) {
    const far = 7 + r() * 100, side = r() < .5 ? -1 : 1, off = 8.5 + r() * 26, x = road(-far) + side * off;
    if (SIGHTS.some(s => Math.hypot(x - place(s)[0], -far - place(s)[1]) < 4) || (Math.abs(x) < 6 && far > HOME - 6) || (side < 0 && far < 66 && off < 19)) continue;
    stand(x, -far, r() * 6, .75 + r() * .75, poplar);
  }
  stand(0, -HOME, 0, 1, house, 0);
  return new Float32Array(data);
}
function single(name) { data.length = 0; THINGS[name](); return new Float32Array(data); }

/* ───────── The print ───────── */
const NOISE = `float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float no(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
// One carved line. Its spacing stays about the same on screen however far away it is.
float line(float x,float w,float a){return 1.-smoothstep(w-a,w+a,abs(fract(x)-.5)*2.);}
float cut(float h,float fw,float w,float gap){float l=log2(max(fw,1e-5)*gap),k=floor(l),a=exp2(k),b=a*2.;return mix(line(h/a,w,fw/a*1.6),line(h/b,w,fw/b*1.6),smoothstep(.35,.65,l-k));}`;
const VERTEX = `#version 300 es
layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec2 k;uniform mat4 V;out vec3 P,N;out float H;flat out int M;
void main(){P=p;N=n;H=k.x;M=int(k.y+.5);gl_Position=V*vec4(p,1);}`;
const PRINT = `#version 300 es
precision highp float;precision highp int;in vec3 P,N;in float H;flat in int M;out vec4 o;
uniform vec3 C,L,ink,lit,mid,cool,fog,lamp;uniform float gap,thick;uniform vec3 S[5];
${NOISE}
void main(){
  if(M==4){o=vec4(lamp,1);return;}
  vec3 n=normalize(N);float d=distance(C,P),fw=length(vec2(dFdx(H),dFdy(H))),k=dot(n,L),w;vec3 c,base=ink;
  if(M==3){
    float side=abs(H),edge=1.45+.35*(no(P.xz*vec2(1.3,1.7))-.5)+.2*(no(P.xz*6.)-.5),shade=0.;
    for(int i=0;i<5;i++){vec2 q=P.xz-S[i].xy;q=vec2(dot(q,-normalize(L.xz)),dot(q,vec2(-L.z,L.x)/length(L.xz)));q.x-=S[i].z*.9;shade=max(shade,1.-smoothstep(.75,1.05,length(q/vec2(S[i].z*1.5,S[i].z*.55))));}
    float wob=(no(P.xz*vec2(.9,.35))-.5)*.4+(no(P.xz*3.)-.5)*.05,wet=no(vec2(H*7.,P.z*.9));
    if(side<edge){w=.8-.34*exp(-pow((side-.72)/.17,2.))-.22*wet;c=lit;w*=1.-.75*shade;}
    else{w=clamp(.2+.75*max(0.,k-.42)+.22*no(P.xz*.6)+.25*smoothstep(3.2,1.4,side),0.,.8)*(1.-.8*shade);c=mix(cool,lit,smoothstep(.62,.95,k)*.55);w*=.55+.6*wet;}
    float v=cut(H+wob*(side<edge?.2:1.),fw,w,gap);c=mix(base,c,v);
  }else{
    float t=k+(no(P.xy*5.+P.z*3.)-.5)*.16;vec3 e=normalize(C-P);float rim=pow(1.-max(dot(n,e),0.),3.);
    if(M==1){base=mid*.42+ink*.25;w=t>.02?.5+t*.8:.18;c=mid;}
    else if(M==2){w=t>.25?.2+t*.55:.16+.15*rim;c=t>.62?lit:cool;}
    else if(M==5){base=mix(ink,cool,.25);w=t>.1?.42+t*.55:.3;c=t>.1?lit:cool;}
    else if(M==6){w=t>.05?1.2:t>-.35?.5:.2;c=t>.05?lit:cool;}
    else if(M==7){base=mid*.5+ink*.2;w=t>.0?1.2:t>-.5?.55:.25;c=mid;}
    else{w=t>.1?.36+t*.85:.2+.3*rim;c=t>.42?lit:t>.1?mix(mid,lit,.35):cool;}
    w*=.86+.28*no(vec2(H*9.,atan(n.z,n.x)*5.));
    c=mix(base,c,cut(H+(no(P.xz*4.+P.y)-.5)*.02,fw,clamp(w*thick,0.,1.15),gap));
  }
  float f=1.-exp(-pow(max(d-6.,0.)*.0145,1.5));o=vec4(mix(c,fog,f*.93),1);
}`;
// The sky is a second, lighter drawing behind the title: a moon (or sun) with rings carved around it.
const SKY = `#version 300 es
precision highp float;out vec4 o;uniform vec2 R,shift,orb;uniform vec3 top,low,disc,ring,cool;uniform float size,reach,gap,px,horizon;
${NOISE}
void main(){
  vec2 q=vec2(gl_FragCoord.x-orb.x,gl_FragCoord.y-orb.y)/px;float d=length(q),up=(gl_FragCoord.y/R.y-horizon)/(1.-horizon);
  vec2 a=q/max(d,1.);vec3 c=mix(low,top,smoothstep(0.,.75,up));
  float wob=(no(a*2.+9.+d*.003)-.5)*13.+(no(q*.009)-.5)*13.,h=d+wob*min(1.,size/80.),far=clamp((d-size)/reach,0.,1.);
  float w=(1.-far)*(.6-.42*far)*(.45+.9*no(a*5.+floor(h/gap)*vec2(5.3,1.7)))*smoothstep(1.02,.7,up);
  float v=line(h/gap,w,1.6/gap/max(1.,px*.6));c=mix(c,mix(ring,cool,smoothstep(.05,.5,far)),v*mix(.92,.3,smoothstep(0.,.7,far)));
  float e=size+(no(a*3.+2.)-.5)*3.;c=mix(c,disc,smoothstep(1.2,-1.2,(d-e)));
  float m=smoothstep(.5,.75,no(q*.034+4.))*.55;c=mix(c,mix(disc,ring,.45),step(d,e-3.)*line((q.x+q.y*.5)/7.,m,.2));
  o=vec4(c,1);}`;

const LOOKS = {
  night: { ink: '#0f1a33', lit: '#f4ede0', mid: '#ff6b5b', cool: '#7189bb', fog: '#2a3b62', lamp: '#F4EDE0', top: '#0c1529', low: '#2a3b62', disc: '#f6ecdb', ring: '#ff7f6d', skyCool: '#5a70a3', light: [.72, .5, .48] },
  dawn: { ink: '#22335a', lit: '#fffaf0', mid: '#ff6b5b', cool: '#8fa3cc', fog: '#e3cfc8', lamp: '#fff6dc', top: '#F4EDE0', low: '#f3c9b8', disc: '#ff6b5b', ring: '#ff8d7c', skyCool: '#a9bad9', light: [-.6, .62, .5] },
  paper: { ink: '#14213D', lit: '#F4EDE0', mid: '#ff6b5b', cool: '#8b9cc4', fog: '#F4EDE0', lamp: '#ff6b5b', light: [-.55, .6, .58] }
};
function program(gl, vertex, fragment) {
  const p = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s); }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join('\n'));
  const spots = {};
  return { p, at: n => spots[n] ??= gl.getUniformLocation(p, n) };
}
// Camera at `eye`, facing `yaw`. Moving the picture up or sideways (`cx`, `cy`) instead of tilting keeps the posts upright.
function camera(eye, yaw, fov, aspect, cx, cy) {
  const f = 1 / Math.tan(fov / 2), near = .06, far = 260, c = Math.cos(yaw), s = Math.sin(yaw), fx = f / Math.min(aspect, 9);
  const view = [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, -(c * eye[0] - s * eye[2]), -eye[1], -(s * eye[0] + c * eye[2]), 1];
  const proj = [fx, 0, 0, 0, 0, f, 0, 0, -cx, -cy, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
  const out = [];
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) out.push([0, 1, 2, 3].reduce((t, k) => t + proj[k * 4 + row] * view[col * 4 + k], 0));
  return out;
}

let whole;
/* Draws into two canvases, so a title can stand between the sky and the land.
   Returns null when WebGL 2 is missing; the still picture under the canvases then stays. */
function lane(skyCanvas, landCanvas, look, mesh = whole ??= world()) {
  const opts = { antialias: true, alpha: true, powerPreference: 'high-performance' };
  const g = landCanvas.getContext('webgl2', opts), k = skyCanvas && skyCanvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!g || (skyCanvas && !k)) return null;
  const L = LOOKS[look], count = mesh.length / 8, light = unit(L.light);
  let print, sky, scale = 1, lost = false, slow = 0;
  const init = () => {
    print = program(g, VERTEX, PRINT);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, mesh, g.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([i, n, off]) => { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, 32, off); });
    g.enable(g.DEPTH_TEST); g.useProgram(print.p);
    for (const n of ['ink', 'lit', 'mid', 'cool', 'fog', 'lamp']) g.uniform3f(print.at(n), ...rgb(L[n]));
    g.uniform3f(print.at('L'), ...light);
    g.uniform3fv(print.at('S'), SIGHTS.flatMap(s => look === 'paper' ? [999, 999, 1] : [...place(s), s[4]]));
    if (!k) return;
    sky = program(k, '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0,1);}', SKY); k.useProgram(sky.p);
    for (const [n, c] of [['top', L.top], ['low', L.low], ['disc', L.disc], ['ring', L.ring], ['cool', L.skyCool]]) k.uniform3f(sky.at(n), ...rgb(c));
  };
  try { init(); } catch (e) { console.warn(e); return null; }
  for (const c of [skyCanvas, landCanvas]) if (c) {
    c.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
    c.addEventListener('webglcontextrestored', () => { if (g.isContextLost() || (k && k.isContextLost())) return; lost = false; try { init(); } catch { lost = true; } });
  }
  const fit = (c, d) => { const w = Math.max(2, Math.round(c.clientWidth * d)), h = Math.max(2, Math.round(c.clientHeight * d)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } };
  /* view: eye [x, y, z], yaw, fov, cx/cy (where the road meets the horizon, -1 to 1), orb [x, y, size, reach] in screen parts and px */
  return function draw(view) {
    if (lost) return false;
    const began = performance.now(), cw = landCanvas.clientWidth, ch = landCanvas.clientHeight;
    const d = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / (cw * ch))) * scale;
    fit(landCanvas, d); g.viewport(0, 0, landCanvas.width, landCanvas.height); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.uniformMatrix4fv(print.at('V'), false, view.matrix || camera(view.eye, view.yaw, view.fov, cw / ch, view.cx, view.cy));
    g.uniform3f(print.at('C'), ...view.eye); g.uniform1f(print.at('gap'), (view.gap || 7) * d); g.uniform1f(print.at('thick'), view.thick || 1);
    g.drawArrays(g.TRIANGLES, 0, count);
    if (k) {
      fit(skyCanvas, d); k.viewport(0, 0, skyCanvas.width, skyCanvas.height); k.uniform2f(sky.at('R'), skyCanvas.width, skyCanvas.height);
      const [x, y, size, reach] = view.orb;
      k.uniform2f(sky.at('orb'), x * skyCanvas.width, (1 - y) * skyCanvas.height); k.uniform1f(sky.at('size'), size); k.uniform1f(sky.at('reach'), reach);
      k.uniform1f(sky.at('gap'), view.ringGap || 13); k.uniform1f(sky.at('px'), d); k.uniform1f(sky.at('horizon'), (view.cy + 1) / 2);
      k.drawArrays(k.TRIANGLES, 0, 3);
    }
    // A machine that keeps falling behind gets a slightly coarser picture.
    slow = performance.now() - began > 28 ? slow + 1 : Math.max(0, slow - .1);
    if (slow > 6 && scale > .5) { scale *= .75; slow = 0; }
    return true;
  };
}
