// Configuratore fotografico: una foto della stanza con le superfici in pietra neutre,
// una mappa delle regioni e, per ogni regione, l'omografia immagine -> lastra (metri).
// Lo shader applica la foto reale della lastra O.M.G. in prospettiva e in scala, conserva
// luci e ombre della foto e cambia pietra con una "lama di luce" che attraversa la stanza.
import { STONES, FINISHES, byId } from './stones.js';

const SLAB_W = 3.2;   // m rappresentati dalla larghezza della foto di una lastra Palissandro®
const TILE_W = 0.32;  // m rappresentati dal campione quadrato di granito
const FLOOR_TILE = 0.6; // m: lato della piastrella a pavimento (posa a correre con fughe)

export const ROOMS = {
  cucina: { file: 'kitchen', zones: [['top', 'Piano'], ['isola', 'Isola'], ['schienale', 'Schienale'], ['pavimento', 'Pavimento']], all: ['top', 'isola', 'schienale'], detail: [0.74, 0.56, 1.8] },
  bagno: { file: 'bathroom', zones: [['piano', 'Piano e vasca'], ['rivestimento', 'Parete'], ['pavimento', 'Pavimento']], all: ['piano', 'rivestimento'], detail: [0.5, 0.62, 1.9] },
};
const DEFAULTS = {
  top: 'palissandro-blu-nuvolato', isola: 'palissandro-blu-nuvolato', schienale: 'palissandro-blu-nuvolato', pavimento: 'serizzo-formazza',
  piano: 'palissandro-classico', rivestimento: 'palissandro-bluette',
};
const MAXR = 12, MAXZ = 4;

const VS = `#version 300 es
in vec2 p; out vec2 vP; void main(){ vP = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vP; out vec4 o;
uniform sampler2D uBase; uniform highp sampler2D uReg;
uniform sampler2D uA0, uA1, uA2, uA3, uB0, uB1, uB2, uB3;
uniform mat3 uH[${MAXR}]; uniform float uRef[${MAXR}]; uniform int uZ[${MAXR}];
uniform vec4 uSA[${MAXZ}]; uniform vec4 uSB[${MAXZ}]; // xy scala (1/m), zw offset
uniform vec4 uZP[${MAXZ}];  // x progress, y glow, z tiled floor, w highlight
uniform vec4 uFin;          // x lucida, y levigata, z spazzolata, w rigata
uniform vec4 uView;         // xy offset uv, zw scala uv  (schermo -> foto)
uniform vec2 uSrc; uniform vec2 uRes; uniform float uT;
vec3 tex(int z, bool b, vec2 uv, vec2 dx, vec2 dy){
  if(b){ if(z==0) return textureGrad(uB0,uv,dx,dy).rgb; if(z==1) return textureGrad(uB1,uv,dx,dy).rgb; if(z==2) return textureGrad(uB2,uv,dx,dy).rgb; return textureGrad(uB3,uv,dx,dy).rgb; }
  if(z==0) return textureGrad(uA0,uv,dx,dy).rgb; if(z==1) return textureGrad(uA1,uv,dx,dy).rgb; if(z==2) return textureGrad(uA2,uv,dx,dy).rgb; return textureGrad(uA3,uv,dx,dy).rgb;
}
vec3 meanOf(int z, bool b){
  if(b){ if(z==0) return textureLod(uB0,vec2(.5),12.).rgb; if(z==1) return textureLod(uB1,vec2(.5),12.).rgb; if(z==2) return textureLod(uB2,vec2(.5),12.).rgb; return textureLod(uB3,vec2(.5),12.).rgb; }
  if(z==0) return textureLod(uA0,vec2(.5),12.).rgb; if(z==1) return textureLod(uA1,vec2(.5),12.).rgb; if(z==2) return textureLod(uA2,vec2(.5),12.).rgb; return textureLod(uA3,vec2(.5),12.).rgb;
}
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
vec2 world(mat3 H, vec2 px){ vec3 w = H * vec3(px, 1.0); return w.xy / w.z; }
vec3 stone(int z, bool b, mat3 H, vec2 px, vec2 pdx, vec2 pdy, float tiled, out vec2 W){
  vec4 S = b ? uSB[z] : uSA[z];
  W = world(H, px);
  vec2 wx = world(H, px + pdx) - W, wy = world(H, px + pdy) - W;
  vec2 q = W;
  if(tiled > 0.5){ vec2 c = floor(q / ${FLOOR_TILE.toFixed(2)}); q = fract(q / ${FLOOR_TILE.toFixed(2)}) * ${FLOOR_TILE.toFixed(2)} + vec2(h21(c), h21(c + 7.3)) * 3.0; }
  vec2 uv = q * S.xy + S.zw;
  vec3 c = tex(z, b, uv, wx * S.xy, wy * S.xy);
  if(tiled > 0.5){ c = mix(meanOf(z, b), c, 0.82); }
  return c;
}
void main(){
  vec2 uv = uView.xy + vP * uView.zw; uv.y = 1.0 - uv.y;
  vec3 base = texture(uBase, uv).rgb;
  ivec2 rs = textureSize(uReg, 0);
  vec2 rg = texelFetch(uReg, clamp(ivec2(uv * vec2(rs)), ivec2(0), rs - 1), 0).rg;
  int id = int(rg.r * 255.0 / 16.0 + 0.5) - 1;
  if(id < 0){ o = vec4(base, 1.0); return; }
  float cov = rg.g;
  vec2 px = uv * uSrc;
  vec2 pdx = vec2(uView.z / uRes.x, 0.0) * uSrc, pdy = vec2(0.0, uView.w / uRes.y) * uSrc;
  int z = uZ[id]; mat3 H = uH[id]; vec4 P = uZP[z];
  vec2 W;
  vec3 a = stone(z, false, H, px, pdx, pdy, P.z, W);
  // lama: la pietra nuova avanza da sinistra a destra sullo schermo
  float edge = P.x * 1.16 - 0.08;
  float m = 1.0 - smoothstep(edge - 0.006, edge + 0.006, vP.x);
  vec3 c = a;
  if(P.x > 0.0){ vec2 W2; vec3 b = stone(z, true, H, px, pdx, pdy, P.z, W2); c = mix(a, b, m); }
  float L = dot(base, vec3(0.299, 0.587, 0.114));
  float shade = L / uRef[id];
  // finiture
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c, vec3(lum), uFin.y * 0.12 + uFin.z * 0.18) * (1.0 + uFin.y * 0.04);
  vec3 col = c * shade;
  float horiz = P.z > 0.5 ? 1.0 : 0.0;
  col += uFin.x * (0.10 * pow(clamp(shade, 0.0, 1.2), 6.0) + 0.025);
  float br = h21(floor(vec2(W.x * 700.0, W.y * 6.0)));
  col *= 1.0 - uFin.z * 0.07 * br;
  float gr = smoothstep(0.55, 0.95, 0.5 + 0.5 * sin(W.y * 6.2831 / 0.012));
  col *= 1.0 - uFin.w * 0.16 * gr;
  if(P.z > 0.5){ vec2 f = abs(fract(W / ${FLOOR_TILE.toFixed(2)} + 0.5) - 0.5) * ${FLOOR_TILE.toFixed(2)}; float j = 1.0 - smoothstep(0.0015, 0.004, min(f.x, f.y)); col *= 1.0 - 0.35 * j; }
  // bordo luminoso della lama e segnalazione della superficie scelta
  float glow = P.y * (1.0 - smoothstep(0.0, 0.03, abs(vP.x - edge))) * step(0.001, P.x) * step(P.x, 0.999);
  col += vec3(1.0, 0.92, 0.78) * glow * 0.9;
  col += vec3(1.0, 0.95, 0.85) * P.w * 0.10;
  o = vec4(mix(base, clamp(col, 0.0, 1.0), cov), 1.0);
}`;

function loadImg(src) {
  return new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

export function createConfigurator(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false });
  if (!gl) return null;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = new Proxy({}, { get: (c, n) => (n in c ? c[n] : (c[n] = gl.getUniformLocation(prog, n))) });
  // unità texture: 0 base, 1 regioni, 2..5 pietre A, 6..9 pietre B
  gl.uniform1i(U.uBase, 0); gl.uniform1i(U.uReg, 1);
  for (let z = 0; z < MAXZ; z++) { gl.uniform1i(U['uA' + z], 2 + z); gl.uniform1i(U['uB' + z], 6 + z); }

  function texFrom(img, { mip = true, nearest = false, repeat = false } = {}) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    const wrap = repeat ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (nearest) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
    else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
      if (aniso && mip) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    }
    return t;
  }
  const stoneCache = new Map();
  const stoneTex = (id) => {
    if (!stoneCache.has(id)) stoneCache.set(id, loadImg(byId(id).tex).then((i) => texFrom(i, { repeat: true })));
    return stoneCache.get(id);
  };
  const scaleOf = (id, z) => {
    const s = byId(id);
    const off = [0.13 + z * 0.29, 0.21 + z * 0.17];
    return s.tile ? [1 / TILE_W, 1 / TILE_W, ...off] : [1 / SLAB_W, s.aspect / SLAB_W, ...off];
  };

  const mobile = () => canvas.clientWidth * Math.min(2, devicePixelRatio || 1) < 1500;
  const state = { room: 'cucina', zone: 'all', finish: 'lucida', thick: 3, stones: { ...DEFAULTS } };
  let room = null;            // { cfg, baseTex, regTex, pick, zoneIdx }
  const zone = [];            // per slot: { id, tex, from? , prog, glow }
  let hi = -1, hiT = 0;
  const view = { cx: 0.5, cy: 0.5, s: 1, tcx: 0.5, tcy: 0.5, ts: 1 };
  let raf = 0, dirty = true, animating = 0;

  function bindZones() {
    for (let z = 0; z < MAXZ; z++) {
      const Z = zone[z];
      gl.activeTexture(gl.TEXTURE2 + z); gl.bindTexture(gl.TEXTURE_2D, Z ? Z.tex : null);
      gl.activeTexture(gl.TEXTURE6 + z); gl.bindTexture(gl.TEXTURE_2D, Z && Z.texB ? Z.texB : Z ? Z.tex : null);
      if (Z) {
        gl.uniform4fv(U[`uSA[${z}]`], Z.scale); gl.uniform4fv(U[`uSB[${z}]`], Z.scaleB || Z.scale);
      }
    }
  }
  function draw() {
    if (!room) return;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    // cover: porzione della foto visibile, poi zoom della vista dettaglio
    const ia = room.cfg.src[0] / room.cfg.src[1], ca = w / h;
    let sw = 1, shh = 1; if (ca > ia) shh = ia / ca; else sw = ca / ia;
    sw /= view.s; shh /= view.s;
    const ox = Math.min(1 - sw, Math.max(0, view.cx - sw / 2)), oy = Math.min(1 - shh, Math.max(0, view.cy - shh / 2));
    gl.uniform4f(U.uView, ox, 1 - oy - shh, sw, shh);
    gl.uniform2f(U.uRes, w, h); gl.uniform2f(U.uSrc, room.cfg.src[0], room.cfg.src[1]);
    const f = state.finish;
    gl.uniform4f(U.uFin, f === 'lucida' ? 1 : 0, f === 'levigata' ? 1 : 0, f === 'spazzolata' ? 1 : 0, f === 'rigata' ? 1 : 0);
    for (let z = 0; z < MAXZ; z++) {
      const Z = zone[z]; if (!Z) continue;
      const floor = room.cfg.zones[z] === 'pavimento' && byId(Z.id).tile ? 1 : 0;
      gl.uniform4f(U[`uZP[${z}]`], Z.prog, Z.glow, floor, z === hi ? hiT : 0);
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, room.baseTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, room.regTex);
    bindZones();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function loop() {
    raf = 0;
    const k = reduce ? 1 : 0.12;
    view.cx += (view.tcx - view.cx) * k; view.cy += (view.tcy - view.cy) * k; view.s += (view.ts - view.s) * k;
    const moving = Math.abs(view.ts - view.s) > 0.001 || Math.abs(view.tcx - view.cx) > 0.0005 || Math.abs(view.tcy - view.cy) > 0.0005;
    if (hi >= 0) { hiT = Math.max(0, hiT - 0.025); if (hiT === 0) hi = -1; }
    draw(); dirty = false;
    if (moving || animating > 0 || hi >= 0) raf = requestAnimationFrame(loop);
  }
  const kick = () => { dirty = true; if (!raf) raf = requestAnimationFrame(loop); };

  async function loadRoom(name) {
    const R = ROOMS[name]; const tag = mobile() ? 'm' : 'd';
    const [cfg, base, reg] = await Promise.all([
      fetch(`assets/rooms/${R.file}.json`).then((r) => r.json()),
      loadImg(`assets/rooms/${R.file}-${tag}.jpg`), loadImg(`assets/rooms/${R.file}-regions-${tag}.png`),
    ]);
    const zones = cfg.zones;
    const texs = await Promise.all(zones.map((z) => stoneTex(state.stones[z])));
    // mappa per il tocco: quale superficie c'è sotto il dito
    const pc = document.createElement('canvas'); pc.width = reg.naturalWidth; pc.height = reg.naturalHeight;
    const pctx = pc.getContext('2d', { willReadFrequently: true }); pctx.drawImage(reg, 0, 0);
    const pick = pctx.getImageData(0, 0, pc.width, pc.height);
    if (room) { gl.deleteTexture(room.baseTex); gl.deleteTexture(room.regTex); }
    room = { name, cfg, pick, baseTex: texFrom(base, { mip: false }), regTex: texFrom(reg, { nearest: true }) };
    zone.length = 0;
    zones.forEach((z, i) => { zone[i] = { id: state.stones[z], tex: texs[i], scale: scaleOf(state.stones[z], i), prog: 0, glow: 0 }; });
    cfg.regions.forEach((r, i) => {
      gl.uniformMatrix3fv(U[`uH[${i}]`], true, new Float32Array(r.H.flat()));
      gl.uniform1f(U[`uRef[${i}]`], r.ref);
      gl.uniform1i(U[`uZ[${i}]`], zones.indexOf(r.zone));
    });
    state.room = name;
    kick();
  }

  // cambio pietra con la lama di luce
  function sweep(z, id, tex) {
    const Z = zone[z];
    if (Z.id === id && !Z.texB) return;
    Z.texB = tex; Z.scaleB = scaleOf(id, z); Z.idB = id;
    if (reduce) { Z.tex = tex; Z.scale = Z.scaleB; Z.id = id; Z.texB = null; Z.prog = 0; kick(); return; }
    animating++;
    const t0 = performance.now(), D = 1100;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / D);
      Z.prog = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; Z.glow = 1;
      kick();
      if (k < 1) requestAnimationFrame(step);
      else { Z.tex = Z.texB; Z.scale = Z.scaleB; Z.id = Z.idB; Z.texB = null; Z.prog = 0; Z.glow = 0; animating--; kick(); }
    };
    requestAnimationFrame(step);
  }
  const targets = (z = state.zone) => (z === 'all' ? ROOMS[state.room].all : [z]);
  async function setStone(id, z = state.zone) {
    const list = targets(z);
    list.forEach((k) => (state.stones[k] = id));
    if (!room) return;
    const tex = await stoneTex(id);
    list.forEach((k) => { const i = room.cfg.zones.indexOf(k); if (i >= 0) sweep(i, id, tex); });
  }

  // confronto: a sinistra della linea la pietra B, a destra quella attuale
  const compare = {
    on: false, id: null,
    async start(id) {
      this.on = true; this.id = id; const tex = await stoneTex(id);
      targets().forEach((k) => { const i = room.cfg.zones.indexOf(k); if (i < 0) return; const Z = zone[i]; Z.texB = tex; Z.scaleB = scaleOf(id, i); Z.idB = id; Z.glow = 0.6; });
      kick();
    },
    set(v) { if (!this.on || !room) return; targets().forEach((k) => { const i = room.cfg.zones.indexOf(k); if (i >= 0) zone[i].prog = (v * 1 + 0.08) / 1.16; }); kick(); },
    stop() { this.on = false; zone.forEach((Z) => { Z.texB = null; Z.prog = 0; Z.glow = 0; }); kick(); },
  };

  // tocco su una superficie della foto: la seleziona
  function zoneAt(clientX, clientY) {
    if (!room) return null;
    const r = canvas.getBoundingClientRect();
    const ia = room.cfg.src[0] / room.cfg.src[1], ca = r.width / r.height;
    let sw = 1, shh = 1; if (ca > ia) shh = ia / ca; else sw = ca / ia;
    sw /= view.s; shh /= view.s;
    const ox = Math.min(1 - sw, Math.max(0, view.cx - sw / 2)), oy = Math.min(1 - shh, Math.max(0, view.cy - shh / 2));
    const u = ox + ((clientX - r.left) / r.width) * sw, v = oy + ((clientY - r.top) / r.height) * shh;
    const P = room.pick; const x = Math.floor(u * P.width), y = Math.floor(v * P.height);
    if (x < 0 || y < 0 || x >= P.width || y >= P.height) return null;
    const id = Math.round(P.data[(y * P.width + x) * 4] / 16) - 1;
    return id >= 0 ? room.cfg.regions[id].zone : null;
  }
  function flash(z) { if (!room) return; const i = room.cfg.zones.indexOf(z); if (i < 0) return; hi = i; hiT = 1; kick(); }

  function setView(v) {
    const d = ROOMS[state.room].detail;
    if (v === 'detail') { view.tcx = d[0]; view.tcy = d[1]; view.ts = d[2]; } else { view.tcx = 0.5; view.tcy = 0.5; view.ts = 1; }
    kick();
  }

  new ResizeObserver(kick).observe(canvas);
  const ready = loadRoom('cucina');

  return {
    state, ROOMS, ready, setStone, compare, zoneAt, flash,
    view: setView,
    snapshot() { draw(); return canvas.toDataURL('image/jpeg', 0.86); },
    setFinish(f) { state.finish = f; kick(); },
    setThickness(cm) { state.thick = cm; },
    setZone(z) { state.zone = z; },
    async setRoom(r) { state.room = r; compare.stop(); view.tcx = view.cx = 0.5; view.tcy = view.cy = 0.5; view.ts = view.s = 1; await loadRoom(r); },
  };
}
