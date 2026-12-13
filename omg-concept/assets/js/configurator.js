// Configuratore 3D: cucina e bagno, ogni superficie in pietra cambia con una "lama di luce"
// che attraversa la stanza. Texture proiettate in coordinate mondo (scala reale della lastra),
// così le venature continuano dal piano alla spalla dell'isola come in un taglio a macchia aperta.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { STONES, FINISHES, byId } from './stones.js';

const SLAB_W = 3.2; // m: larghezza reale rappresentata dalla foto della lastra
const TILE_W = 0.62; // m: campione granito

const loader = new THREE.TextureLoader();
const texCache = new Map();
function stoneTex(stone, renderer) {
  if (texCache.has(stone.id)) return texCache.get(stone.id);
  const p = new Promise((res) => {
    loader.load(stone.tex, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      res(t);
    }, undefined, () => res(null));
  });
  texCache.set(stone.id, p);
  return p;
}
const scaleFor = (s) => (s.tile ? new THREE.Vector2(1 / TILE_W, 1 / TILE_W) : new THREE.Vector2(1 / SLAB_W, s.aspect / SLAB_W));

// Materiale pietra: sostituisce la mappa colore con una proiezione planare in coordinate mondo
// e mescola due pietre lungo X (uProg) con un bordo luminoso.
function stoneMaterial() {
  const blank = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1);
  blank.needsUpdate = true;
  const u = {
    uA: { value: blank }, uB: { value: blank },
    uSA: { value: new THREE.Vector2(1, 1) }, uSB: { value: new THREE.Vector2(1, 1) },
    uProg: { value: 0 }, uFrom: { value: -3.2 }, uSpan: { value: 6.4 }, uGlow: { value: 1 },
    uGroove: { value: 0 }, uBrush: { value: 0 }, uOff: { value: new THREE.Vector2(0.13, 0.21) },
  };
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.9 });
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed,1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWP; varying vec3 vWN;
uniform sampler2D uA; uniform sampler2D uB; uniform vec2 uSA; uniform vec2 uSB; uniform vec2 uOff;
uniform float uProg; uniform float uFrom; uniform float uSpan; uniform float uGlow; uniform float uGroove; uniform float uBrush;
float gMask; float gLine; float gCoord;
vec2 planar(){ vec3 n = abs(normalize(vWN));
  if(n.y > 0.5) return vec2(vWP.x, -vWP.z);
  if(n.x > n.z) return vec2(-vWP.z * sign(vWN.x), -vWP.y);
  return vec2(vWP.x, -vWP.y); }
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 p = planar(); gCoord = p.x;
  vec3 a = texture2D(uA, p * uSA + uOff).rgb; vec3 b = texture2D(uB, p * uSB + uOff).rgb;
  float d = (vWP.x - uFrom) / uSpan;
  gMask = smoothstep(uProg - 0.012, uProg + 0.012, d);
  gLine = uGlow * (1.0 - smoothstep(0.0, 0.035, abs(d - uProg))) * step(0.001, uProg) * step(uProg, 0.999);
  vec3 c = mix(b, a, gMask);
  float gr = 0.5 + 0.5 * sin(p.y * 6.2831 / 0.011);
  c *= 1.0 - uGroove * 0.22 * smoothstep(0.55, 0.95, gr);
  c *= 1.0 - uBrush * 0.10 * h21(floor(vec2(p.x * 900.0, p.y * 18.0)));
  diffuseColor.rgb *= c; }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + uGroove * 0.25 * smoothstep(0.55, 0.95, 0.5 + 0.5 * sin(planar().y * 6.2831 / 0.011)), 0.02, 1.0);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += vec3(1.0, 0.93, 0.82) * gLine * 2.2;`);
  };
  return m;
}

const plain = (color, rough = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
const FRONTS = {
  nero: { name: 'Nero opaco', color: 0x1d1c1b, rough: 0.7 },
  rovere: { name: 'Rovere', color: 0x8a6b4a, rough: 0.65 },
  bianco: { name: 'Bianco seta', color: 0xe9e6e0, rough: 0.55 },
};

function box(w, h, d, mat, x, y, z, r = 0) {
  const g = r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

// ---------- Stanze ----------
function buildKitchen(ctx) {
  const g = new THREE.Group();
  const { zones, fronts } = ctx;
  const wall = plain(0xe7e2da, 0.95);
  const T = ctx.state.thick / 100;

  g.add(box(9, 0.02, 7, zones.pavimento, 0, -0.01, 0));
  g.add(box(9, 3.2, 0.1, wall, 0, 1.6, -2.05));
  g.add(box(0.1, 3.2, 7, wall, -4.05, 1.6, 0.5));
  // finestra con luce
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.6), new THREE.MeshBasicMaterial({ color: 0xfff6e8 }));
  win.position.set(-3.99, 1.75, -0.6); win.rotation.y = Math.PI / 2; g.add(win);
  g.add(box(0.06, 1.7, 0.06, plain(0x222222), -3.97, 1.75, 0.18));

  // blocco posteriore: basi + piano + schienale
  const runW = 4.2, runX = 0.1, baseH = 0.86;
  for (let i = 0; i < 7; i++) {
    const w = runW / 7;
    g.add(box(w - 0.006, baseH - 0.1, 0.6, fronts, runX - runW / 2 + w / 2 + i * w, 0.1 + (baseH - 0.1) / 2, -1.7));
  }
  g.add(box(runW, 0.1, 0.55, plain(0x111111), runX, 0.05, -1.72));
  const top = box(runW, T, 0.64, zones.top, runX, baseH + T / 2, -1.68); top.userData.thick = 'top'; g.add(top);
  const bsH = 0.62;
  g.add(box(runW, bsH, 0.02, zones.schienale, runX, baseH + T + bsH / 2, -1.99));
  // mensola in pietra
  const shelf = box(1.6, T, 0.26, zones.schienale, runX + 0.9, baseH + T + bsH + 0.35, -1.87); shelf.userData.thick = 'top'; g.add(shelf);
  // colonna dispensa / forno
  g.add(box(1.2, 2.5, 0.62, fronts, -2.75, 1.25, -1.69));
  g.add(box(0.62, 0.5, 0.02, plain(0x0b0b0b, 0.15, { metalness: 0.3 }), -2.75, 1.25, -1.37));
  // lavello e rubinetto
  g.add(box(0.7, 0.02, 0.42, plain(0x2a2a2a, 0.35, { metalness: 0.6 }), runX - 0.9, baseH + T + 0.002, -1.68));
  const steel = plain(0xb8b8b8, 0.25, { metalness: 1 });
  const f1 = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.38, 20), steel); f1.position.set(runX - 0.9, baseH + T + 0.19, -1.93); f1.castShadow = true; g.add(f1);
  const f2 = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.014, 12, 32, Math.PI), steel); f2.position.set(runX - 0.9, baseH + T + 0.38, -1.81); f2.rotation.y = Math.PI / 2; g.add(f2);

  // isola con piano a cascata (macchia aperta)
  const iW = 2.6, iD = 1.0, iX = 0.2, iZ = 0.25;
  g.add(box(iW - 2 * T - 0.02, baseH - 0.1, iD - 0.12, fronts, iX, 0.1 + (baseH - 0.1) / 2, iZ - 0.04));
  g.add(box(iW - 2 * T - 0.04, 0.1, iD - 0.2, plain(0x111111), iX, 0.05, iZ - 0.04));
  const iTop = box(iW, T, iD, zones.isola, iX, baseH + T / 2, iZ); iTop.userData.thick = 'top'; g.add(iTop);
  for (const s of [-1, 1]) {
    const side = box(T, baseH, iD, zones.isola, iX + s * (iW / 2 - T / 2), baseH / 2, iZ);
    side.userData.thick = 'side'; side.userData.s = s; g.add(side);
  }
  // piano cottura
  g.add(box(0.78, 0.006, 0.5, plain(0x050505, 0.08, { metalness: 0.2 }), iX + 0.45, baseH + T + 0.003, iZ - 0.05));
  // sgabelli
  for (const dx of [-0.55, 0.15]) {
    g.add(box(0.4, 0.05, 0.38, plain(0x3b2d22, 0.6), iX + dx, 0.66, iZ + 0.82, 0.02));
    for (const [a, b] of [[-0.16, -0.15], [0.16, -0.15], [-0.16, 0.15], [0.16, 0.15]]) g.add(box(0.025, 0.64, 0.025, plain(0x1a1a1a, 0.4, { metalness: 0.7 }), iX + dx + a, 0.32, iZ + 0.82 + b));
  }
  // lampade a sospensione
  for (const dx of [-0.6, 0.6]) {
    const cord = box(0.006, 0.9, 0.006, plain(0x111111), iX + dx, 2.75, iZ); g.add(cord);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.22, 32, 1, true), plain(0x1a1a1a, 0.5, { side: THREE.DoubleSide, metalness: 0.5 }));
    shade.position.set(iX + dx, 2.2, iZ); g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffe2b0 }));
    bulb.position.set(iX + dx, 2.12, iZ); g.add(bulb);
    const l = new THREE.PointLight(0xffd59a, 2.2, 3.2, 2); l.position.set(iX + dx, 2.05, iZ); g.add(l);
  }
  // oggetti
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), plain(0xd8cfc2, 0.5, { side: THREE.DoubleSide }));
  bowl.rotation.x = Math.PI; bowl.position.set(iX - 0.6, baseH + T + 0.16, iZ + 0.1); bowl.castShadow = true; g.add(bowl);
  const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.3, 24), plain(0x5a4636, 0.4)); vase.position.set(runX + 1.5, baseH + T + 0.15, -1.75); vase.castShadow = true; g.add(vase);

  return { group: g, target: new THREE.Vector3(0.1, 0.95, -0.4), cam: new THREE.Vector3(3.6, 2.35, 4.3), detail: { pos: new THREE.Vector3(iX + 1.9, baseH + 0.35, iZ + 1.15), target: new THREE.Vector3(iX + 1.2, baseH, iZ + 0.2) } };
}

function buildBath(ctx) {
  const g = new THREE.Group();
  const { zones } = ctx;
  const wall = plain(0xe9e4dd, 0.95);
  const T = ctx.state.thick / 100;
  g.add(box(7, 0.02, 6, zones.pavimento, 0, -0.01, 0));
  g.add(box(4.2, 3, 0.04, zones.rivestimento, 0, 1.5, -1.98));
  g.add(box(7, 3, 0.1, wall, 0, 1.5, -2.05));
  g.add(box(0.1, 3, 6, wall, -3.05, 1.5, 0.5));
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.5), new THREE.MeshBasicMaterial({ color: 0xfff6e8 }));
  win.position.set(-2.99, 1.7, -0.3); win.rotation.y = Math.PI / 2; g.add(win);
  // mobile sospeso + piano + lavabo da appoggio in pietra
  g.add(box(1.5, 0.34, 0.5, plain(0x8a6b4a, 0.6), 0, 0.62, -1.71));
  const top = box(1.7, T, 0.54, zones.piano, 0, 0.8 + T / 2, -1.69); top.userData.thick = 'top'; g.add(top);
  const basin = new THREE.Group();
  const bm = zones.piano;
  const y0 = 0.8 + T;
  basin.add(box(0.56, 0.02, 0.4, bm, 0, y0 + 0.01, -1.66));
  basin.add(box(0.56, 0.15, 0.04, bm, 0, y0 + 0.075, -1.48));
  basin.add(box(0.56, 0.15, 0.04, bm, 0, y0 + 0.075, -1.84));
  basin.add(box(0.04, 0.15, 0.32, bm, -0.26, y0 + 0.075, -1.66));
  basin.add(box(0.04, 0.15, 0.32, bm, 0.26, y0 + 0.075, -1.66));
  basin.position.x = 0.25; g.add(basin);
  const steel = plain(0x1a1a1a, 0.35, { metalness: 0.8 });
  g.add(box(0.03, 0.03, 0.2, steel, 0.25, y0 + 0.36, -1.86));
  // specchio tondo
  const mirror = new THREE.Mesh(new THREE.CircleGeometry(0.42, 64), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.03 }));
  mirror.position.set(0.25, 1.75, -1.955); g.add(mirror);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.012, 12, 64), plain(0x8a6b4a, 0.3, { metalness: 0.8 })); ring.position.copy(mirror.position); g.add(ring);
  // vasca in pietra
  const tub = new THREE.Group();
  tub.add(box(1.7, 0.56, 0.06, zones.piano, 0, 0.28, 0.37));
  tub.add(box(1.7, 0.56, 0.06, zones.piano, 0, 0.28, -0.37));
  tub.add(box(0.06, 0.56, 0.68, zones.piano, -0.82, 0.28, 0));
  tub.add(box(0.06, 0.56, 0.68, zones.piano, 0.82, 0.28, 0));
  tub.add(box(1.58, 0.06, 0.68, zones.piano, 0, 0.06, 0));
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 0.68), new THREE.MeshPhysicalMaterial({ color: 0xbfd2d8, roughness: 0.02, transmission: 0.6, transparent: true, opacity: 0.55 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.42; tub.add(water);
  tub.position.set(-1.7, 0, 0.1); g.add(tub);
  const towel = box(0.5, 0.06, 0.3, plain(0xf1ece4, 1), 0.85, 0.83 + T + 0.03, -1.64, 0.02); g.add(towel);
  return { group: g, target: new THREE.Vector3(-0.4, 0.9, -0.9), cam: new THREE.Vector3(2.7, 1.9, 3.4), detail: { pos: new THREE.Vector3(1.4, 1.25, -0.6), target: new THREE.Vector3(0.25, 0.85, -1.66) } };
}

export const ROOMS = {
  cucina: { name: 'Cucina', build: buildKitchen, zones: [['top', 'Piano di lavoro'], ['isola', 'Isola a cascata'], ['schienale', 'Schienale e mensola'], ['pavimento', 'Pavimento']] },
  bagno: { name: 'Bagno', build: buildBath, zones: [['piano', 'Piano, lavabo e vasca'], ['rivestimento', 'Parete'], ['pavimento', 'Pavimento']] },
};

export function createConfigurator(canvas, opts = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  } catch (e) { return null; }
  if (!renderer.getContext()) return null;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xd9d3ca);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 60);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.07;
  controls.minDistance = 1.2; controls.maxDistance = 8.5;
  controls.minPolarAngle = 0.35; controls.maxPolarAngle = 1.52;
  controls.minAzimuthAngle = -0.35; controls.maxAzimuthAngle = 1.35;
  controls.enablePan = false;

  scene.add(new THREE.HemisphereLight(0xfff8ee, 0x8a7d70, 0.55));
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
  sun.position.set(-6, 5.5, 2.5);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 20 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.5); fill.position.set(5, 3, 6); scene.add(fill);

  const state = {
    room: 'cucina', thick: 3, finish: 'lucida', front: 'nero',
    zone: 'all',
    stones: { top: 'palissandro-blu-nuvolato', isola: 'palissandro-blu-nuvolato', schienale: 'palissandro-blu-nuvolato', pavimento: 'serizzo-formazza', piano: 'palissandro-classico', rivestimento: 'palissandro-classico' },
  };
  const zones = {};
  for (const k of ['top', 'isola', 'schienale', 'pavimento', 'piano', 'rivestimento']) zones[k] = stoneMaterial();
  const fronts = plain(FRONTS.nero.color, FRONTS.nero.rough);
  let room = null;
  let tween = null;

  async function setZoneImmediate(z, id) {
    const s = byId(id); const t = await stoneTex(s, renderer);
    const u = zones[z].userData.u;
    if (t) { u.uA.value = t; u.uB.value = t; }
    u.uSA.value.copy(scaleFor(s)); u.uSB.value.copy(scaleFor(s)); u.uProg.value = 0;
  }
  function applyFinish(f, animate = true) {
    const F = FINISHES.find((x) => x.id === f);
    for (const [k, m] of Object.entries(zones)) {
      const isFloor = k === 'pavimento';
      const to = { roughness: isFloor ? Math.max(F.rough, 0.25) : F.rough, clearcoat: isFloor ? F.clear * 0.4 : F.clear };
      if (animate && window.gsap) window.gsap.to(m, { ...to, duration: 0.8, ease: 'power2.out' }); else Object.assign(m, to);
      const u = m.userData.u;
      const gv = { g: F.id === 'rigata' ? 1 : 0, b: F.id === 'spazzolata' ? 1 : 0 };
      if (animate && window.gsap) window.gsap.to(u.uGroove, { value: gv.g, duration: 0.8 }); else u.uGroove.value = gv.g;
      if (animate && window.gsap) window.gsap.to(u.uBrush, { value: gv.b, duration: 0.8 }); else u.uBrush.value = gv.b;
    }
  }

  function zonesFor(zone) {
    const list = ROOMS[state.room].zones.map((z) => z[0]);
    if (zone === 'all') return list.filter((z) => z !== 'pavimento');
    return [zone];
  }

  // Cambio pietra con lama di luce che attraversa la stanza
  async function setStone(id, zone = state.zone) {
    const s = byId(id); const t = await stoneTex(s, renderer);
    const targets = zonesFor(zone);
    targets.forEach((z) => (state.stones[z] = id));
    if (!t) return;
    const mats = targets.map((z) => zones[z].userData.u);
    if (tween) tween.progress(1);
    mats.forEach((u) => { u.uB.value = t; u.uSB.value.copy(scaleFor(s)); u.uProg.value = 0; u.uGlow.value = 1; });
    const o = { p: 0 };
    const done = () => mats.forEach((u) => { u.uA.value = t; u.uSA.value.copy(scaleFor(s)); u.uProg.value = 0; });
    if (!window.gsap || matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
    // nel shader: mix(B, A, mask) e mask = 1 dove d > prog → la nuova pietra B entra da sinistra
    // quindi la "lama" va da 0 a 1 in X: prima di prog c'è B
    mats.forEach((u) => (u.uProg.value = 0.0001));
    tween = window.gsap.to(o, {
      p: 1, duration: 1.25, ease: 'power2.inOut',
      onUpdate: () => mats.forEach((u) => (u.uProg.value = Math.max(0.0001, o.p))),
      onComplete: () => { done(); tween = null; },
    });
  }

  // Modalità confronto: B a sinistra del cursore, A a destra
  const compare = {
    on: false,
    start(idB) {
      this.on = true;
      const s = byId(idB);
      stoneTex(s, renderer).then((t) => {
        for (const z of zonesFor('all')) {
          const u = zones[z].userData.u; u.uB.value = t; u.uSB.value.copy(scaleFor(s)); u.uGlow.value = 0.6; u.uProg.value = 0.5;
        }
      });
    },
    set(p) { for (const z of zonesFor('all')) zones[z].userData.u.uProg.value = Math.min(0.999, Math.max(0.001, p)); },
    stop() { this.on = false; for (const z of zonesFor('all')) { const u = zones[z].userData.u; u.uProg.value = 0; u.uB.value = u.uA.value; u.uGlow.value = 1; } },
  };

  function buildRoom(name) {
    if (room) { scene.remove(room.group); room.group.traverse((o) => o.geometry && o.geometry.dispose()); }
    state.room = name;
    room = ROOMS[name].build({ zones, fronts, state });
    scene.add(room.group);
    camera.position.copy(room.cam); controls.target.copy(room.target); controls.update();
    for (const [z] of ROOMS[name].zones) setZoneImmediate(z, state.stones[z]);
  }

  function setThickness(cm) {
    state.thick = cm;
    const T = cm / 100;
    room.group.traverse((o) => {
      if (o.userData.thick === 'top') {
        const base = o.geometry.parameters.height;
        const y0 = o.position.y - base * o.scale.y / 2;
        const to = { y: T / base };
        window.gsap ? window.gsap.to(o.scale, { ...to, duration: 0.6, ease: 'power2.out', onUpdate: () => (o.position.y = y0 + base * o.scale.y / 2) }) : (o.scale.y = to.y, o.position.y = y0 + T / 2);
      }
      if (o.userData.thick === 'side') {
        const base = o.geometry.parameters.width;
        const xOuter = o.position.x + o.userData.s * base * o.scale.x / 2;
        const to = { x: T / base };
        window.gsap ? window.gsap.to(o.scale, { ...to, duration: 0.6, ease: 'power2.out', onUpdate: () => (o.position.x = xOuter - o.userData.s * base * o.scale.x / 2) }) : (o.scale.x = to.x);
      }
    });
  }

  function setFront(k) {
    state.front = k; const F = FRONTS[k];
    const c = new THREE.Color(F.color);
    window.gsap ? window.gsap.to(fronts.color, { r: c.r, g: c.g, b: c.b, duration: 0.6 }) : fronts.color.copy(c);
    fronts.roughness = F.rough;
  }

  function view(which) {
    const to = which === 'detail' ? room.detail : { pos: room.cam, target: room.target };
    if (!window.gsap) { camera.position.copy(to.pos); controls.target.copy(to.target); return; }
    window.gsap.to(camera.position, { x: to.pos.x, y: to.pos.y, z: to.pos.z, duration: 1.4, ease: 'power3.inOut' });
    window.gsap.to(controls.target, { x: to.target.x, y: to.target.y, z: to.target.z, duration: 1.4, ease: 'power3.inOut' });
  }

  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / Math.max(1, r.height);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas.parentElement);

  let visible = false, running = false, idle = 0, last = performance.now();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  controls.addEventListener('start', () => (idle = -1e9));
  controls.addEventListener('end', () => (idle = 0));
  function loop(t) {
    if (!visible) { running = false; return; }
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    idle += dt;
    // la stanza "respira": dopo 4 s senza interazione la camera oscilla appena
    if (!reduce && idle > 4 && !compare.on) controls.azimuthAngle !== undefined;
    if (!reduce && idle > 4 && !compare.on) {
      const a = Math.sin(t / 5200) * 0.0009;
      const off = camera.position.clone().sub(controls.target);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
      camera.position.copy(controls.target).add(off);
    }
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  new IntersectionObserver((e) => {
    visible = e[0].isIntersecting;
    if (visible && !running) { running = true; last = performance.now(); requestAnimationFrame(loop); }
  }, { rootMargin: '100px' }).observe(canvas);

  function snapshot() {
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/jpeg', 0.88);
  }

  buildRoom('cucina');
  applyFinish('lucida', false);
  resize();
  // pre-carica le texture delle pietre in sottofondo
  const idleLoad = () => STONES.forEach((s) => stoneTex(s, renderer));
  (window.requestIdleCallback || setTimeout)(idleLoad, 1500);

  return {
    state, ROOMS, setStone, compare, view, snapshot, setFront, FRONTS,
    setFinish: (f) => { state.finish = f; applyFinish(f); },
    setThickness,
    setZone: (z) => (state.zone = z),
    setRoom: (r) => { buildRoom(r); setThickness(state.thick); },
  };
}
