import { STONES, FAMILIES, FINISHES, THICKNESS, byId } from './stones.js';

const gsap = window.gsap;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

/* ---------------- Nav ---------------- */
const nav = $('#nav');
const film = $('#film');
const menuBtn = $('.nav__menu');
const menu = $('#mobile-menu');
function navState() {
  const past = film.getBoundingClientRect().bottom < 80;
  nav.classList.toggle('is-solid', past || !menu.hidden);
}
addEventListener('scroll', navState, { passive: true });
navState();
menuBtn.addEventListener('click', () => {
  const open = menuBtn.getAttribute('aria-expanded') !== 'true';
  menuBtn.setAttribute('aria-expanded', open);
  menuBtn.setAttribute('aria-label', open ? 'Chiudi il menu' : 'Apri il menu');
  menu.hidden = !open; navState();
});
menu.addEventListener('click', (e) => { if (e.target.tagName === 'A') menuBtn.click(); });

/* ---------------- Film a scorrimento ---------------- */
// Sei clip da 8 s campionate in fotogrammi: la rotella sceglie il fotogramma.
// Ogni capitolo: breve "planata" (primo 18% dello scorrimento), poi deriva lenta mentre appare il testo.
async function initFilm() {
  const canvas = $('.film__canvas');
  const ctx = canvas.getContext('2d');
  const chapters = $$('.chapter');
  const dots = $$('.film__progress button');
  const bar = $('.film__loading i');
  let man, lastKey = '';
  try { man = await (await fetch('assets/film/film.json')).json(); } catch { return; }
  const small = matchMedia('(max-width: 820px)').matches || (navigator.connection && navigator.connection.saveData);
  const portrait = innerHeight > innerWidth;
  // telefono in verticale: fotogrammi 9:16 ritagliati dal 1080p (nitidi, niente ingrandimento)
  const set = small ? (portrait && man.sets.p ? man.sets.p : man.sets.m) : man.sets.d;
  const C = man.clips, N = man.perClip;
  // ogni capitolo = la sua scena + il passaggio continuo verso la successiva
  const seg = man.segments || Array.from({ length: C }, (_, c) => ({ start: c * N, clip: N, bridge: 0 }));
  const TOTAL = man.total || N * C;
  // I fotogrammi restano compressi in memoria (Blob); se ne decodificano solo quelli vicini
  // al punto del film, in anticipo nella direzione di scorrimento. Così il telefono non
  // esaurisce la memoria e non ridecodifica di continuo: niente scatti.
  const blobs = new Array(TOTAL);
  const cache = new Map(); const pending = new Set();
  const MAXC = small ? 36 : 72;
  let loaded = 0, want = 0, dir = 1;
  const src = (i) => `${set.dir}/f${String(i + 1).padStart(4, '0')}.webp`;
  const canBitmap = 'createImageBitmap' in window;
  const load = async (i) => {
    if (blobs[i]) return;
    try { const r = await fetch(src(i)); if (r.ok) blobs[i] = await r.blob(); } catch {}
    loaded++; bar.style.width = `${(loaded / TOTAL) * 100}%`;
    if (Math.abs(i - want) < 4) decode(i);
  };
  function decode(i) {
    if (i < 0 || i >= TOTAL || cache.has(i) || pending.has(i) || !blobs[i]) return;
    pending.add(i);
    const done = (bm) => {
      pending.delete(i); if (!bm) return;
      cache.set(i, bm);
      if (cache.size > MAXC) { // scarta i più lontani dal punto attuale
        const far = [...cache.keys()].sort((x, y) => Math.abs(y - want) - Math.abs(x - want)).slice(0, cache.size - MAXC);
        far.forEach((k) => { const b = cache.get(k); cache.delete(k); b.close && b.close(); });
      }
      if (Math.abs(i - want) < 3) lastKey = '';
    };
    if (canBitmap) createImageBitmap(blobs[i]).then(done, () => done(null));
    else { const im = new Image(); const u = URL.createObjectURL(blobs[i]); im.onload = () => { URL.revokeObjectURL(u); done(im); }; im.onerror = () => done(null); im.src = u; }
  }
  function prefetch(i) {
    decode(i);
    for (let k = 1; k <= (small ? 8 : 12); k++) decode(i + dir * k);
    for (let k = 1; k <= 3; k++) decode(i - dir * k);
  }
  // ordine di download: primo fotogramma di ogni capitolo, poi a risoluzione crescente
  const order = [];
  const seen = new Uint8Array(TOTAL);
  const push = (i) => { if (i >= 0 && i < TOTAL && !seen[i]) { seen[i] = 1; order.push(i); } };
  for (let c = 0; c < C; c++) push(seg[c].start);
  for (let c = 0; c < C; c++) { const L = seg[c].clip + seg[c].bridge; for (let s = 8; s >= 1; s /= 2) for (let k = 0; k < L; k += s) push(seg[c].start + k); }
  for (let i = 0; i < TOTAL; i++) push(i);
  (async () => {
    await load(0); decode(0);
    film.classList.add('is-ready');
    const q = order.slice(1); const workers = small ? 4 : 6;
    // durante lo scorrimento scarica prima i fotogrammi vicini a quello richiesto
    const next = () => {
      for (let k = 0; k < 24; k++) { const j = want + dir * k; if (j >= 0 && j < TOTAL && !blobs[j]) { const at = q.indexOf(j); if (at >= 0) return q.splice(at, 1)[0]; } }
      return q.shift();
    };
    await Promise.all(Array.from({ length: workers }, async () => { while (q.length) await load(next()); }));
    film.classList.add('is-loaded');
  })();

  function nearest(i) {
    if (cache.has(i)) return [i, cache.get(i)];
    for (let d = 1; d < 120; d++) { if (cache.has(i - d)) return [i - d, cache.get(i - d)]; if (cache.has(i + d)) return [i + d, cache.get(i + d)]; }
    return [-1, null];
  }
  function cover(im, alpha = 1) {
    const w = canvas.width, h = canvas.height;
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    const s = Math.max(w / iw, h / ih);
    const dw = iw * s, dh = ih * s;
    ctx.globalAlpha = alpha;
    ctx.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.globalAlpha = 1;
  }
  let drawn = -2;
  function draw(i, prevI, mix, nx = -1, fr = 0) {
    if (i !== want) { dir = i > want ? 1 : -1; want = i; }
    prefetch(i);
    const [ai, a] = nearest(i); if (!a) return;
    if (prevI >= 0 && mix < 1) { prefetch(prevI); const [, b] = nearest(prevI); if (b) cover(b); cover(a, mix); }
    else cover(a);
    if (nx >= 0 && ai === i && cache.has(nx)) cover(cache.get(nx), fr);
    drawn = ai;
  }
  function size() {
    // risoluzione del canvas pari a quella dei fotogrammi (oltre non aggiunge dettaglio)
    const dpr = Math.min(devicePixelRatio || 1, small ? 1.6 : 2, (small ? 1100 : 2100) / Math.max(1, canvas.clientWidth, canvas.clientHeight * (small ? 0.5625 : 1.78)));
    canvas.width = Math.round(canvas.clientWidth * Math.max(1, dpr));
    canvas.height = Math.round(canvas.clientHeight * Math.max(1, dpr));
    render(true);
  }

  let target = 0, cur = 0, active = -1;
  const total = () => film.offsetHeight - innerHeight;
  function progress() { return Math.min(1, Math.max(0, -film.getBoundingClientRect().top / total())); }
  // scorrimento locale → tempo della clip (planata veloce, poi deriva lenta)
  const timeOf = (t) => (t < 0.18 ? (t / 0.18) * 0.3 : 0.3 + ((t - 0.18) / 0.82) * 0.7);

  function setChapter(c) {
    if (c === active) return;
    const prev = active; active = c;
    dots.forEach((d, k) => d.classList.toggle('is-on', k === c));
    chapters.forEach((el, k) => {
      if (k === c) {
        el.classList.add('is-active');
        if (!reduce && gsap && prev !== -1) {
          gsap.fromTo(el.querySelectorAll('.line > span'), { yPercent: 105 }, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.07 });
          gsap.fromTo(el.querySelectorAll('.chapter__kicker, .chapter__text, .chapter__actions'), { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, ease: 'power2.out', delay: 0.25, stagger: 0.06 });
        }
      } else if (el.classList.contains('is-active')) {
        el.classList.remove('is-active');
      }
    });
    if (!reduce && gsap && prev !== -1) {
      gsap.fromTo('.film__sweep', { xPercent: -60, opacity: 1 }, { xPercent: 60, opacity: 0, duration: 1.1, ease: 'power2.inOut' });
    }
  }

  function render(force) {
    const p = cur;
    const pos = p * C; const c = Math.min(C - 1, Math.floor(pos)); const t = pos - c;
    const S = seg[c], B = S.bridge > 0 ? 0.66 : 1;
    // posizione continua nel film: tra due fotogrammi si sfuma, così il movimento resta fluido
    const ff = t < B ? S.start + timeOf(t / B) * (S.clip - 1)
      : S.start + S.clip + Math.min(S.bridge - 1, ((t - B) / (1 - B)) * (S.bridge - 1));
    const fi = Math.floor(ff); const fr = Math.round((ff - fi) * 8) / 8;
    const last = S.start + S.clip + S.bridge - 1;
    let prevI = -1, mix = 1;
    // dissolvenza solo se manca il passaggio continuo
    if (c > 0 && !seg[c - 1].bridge && t < 0.08) { prevI = S.start - 1; mix = t / 0.08; }
    const nx = !small && fr > 0 && fi < last ? fi + 1 : -1;
    const key = `${fi}|${nx}|${fr}|${prevI}|${mix.toFixed(2)}`;
    if (force || key !== lastKey || drawn !== fi && cache.has(fi)) { draw(fi, prevI, mix, nx, fr); lastKey = key; }
    // testo visibile dalla fine della planata a poco prima del capitolo successivo
    const B2 = seg[c].bridge > 0 ? 0.6 : 0.92;
    const show = c === 0 ? t < B2 : t > 0.1 && t < B2;
    setChapter(c);
    $$('.chapter').forEach((el, k) => { el.style.opacity = k !== c ? 0 : show ? 1 : t >= B2 ? Math.max(0, 1 - (t - B2) / 0.06) : Math.min(1, t / 0.1); });
    film.classList.toggle('is-scrolled', p > 0.01);
  }

  function tick() {
    if (film.getBoundingClientRect().bottom < 0) { requestAnimationFrame(tick); return; }
    target = progress();
    cur += (target - cur) * (reduce ? 1 : 0.14);
    if (Math.abs(target - cur) < 0.00005) cur = target;
    render(false);
    requestAnimationFrame(tick);
  }
  dots.forEach((d) => d.addEventListener('click', () => {
    const c = +d.dataset.goto;
    scrollTo({ top: film.offsetTop + total() * ((c + 0.45) / C), behavior: reduce ? 'auto' : 'smooth' });
  }));
  new ResizeObserver(size).observe(canvas);
  size();
  requestAnimationFrame(tick);
}

// Titoli: righe mascherate per l'entrata
$$('.chapter__title').forEach((h) => {
  const words = h.textContent.trim().split(/\s+/);
  h.innerHTML = words.map((w) => `<span class="line" style="display:inline-block"><span>${w}</span></span>`).join(' ');
});
// Entrata del primo capitolo al caricamento
if (gsap && !reduce) {
  gsap.from('.chapter[data-ch="0"] .line > span', { yPercent: 105, duration: 0.9, ease: 'expo.out', stagger: 0.05, delay: 0.15 });
  gsap.from('.chapter[data-ch="0"] .chapter__kicker, .chapter[data-ch="0"] .chapter__text, .chapter[data-ch="0"] .chapter__actions', { y: 12, opacity: 0, duration: 0.6, ease: 'power2.out', delay: 0.55, stagger: 0.06 });
}
initFilm();

// Video completo in una finestra
$$('[data-play-film]').forEach((b) => b.addEventListener('click', () => {
  const d = document.createElement('dialog');
  d.className = 'player';
  d.innerHTML = `<video src="assets/film/omg-film.mp4" poster="assets/film/poster.jpg" controls autoplay playsinline></video><button class="player__close" aria-label="Chiudi il video">×</button>`;
  document.body.append(d);
  d.showModal();
  const close = () => { d.close(); d.remove(); };
  d.querySelector('.player__close').onclick = close;
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  d.addEventListener('close', () => d.remove());
}));

/* ---------------- Cristalli che brillano ---------------- */
function glints(canvas, host) {
  const ctx = canvas.getContext('2d');
  let pts = [], mx = -999, my = -999, inside = false, auto = !fine, w = 0, h = 0, run = false;
  function seed() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = canvas.width = host.clientWidth * dpr; h = canvas.height = host.clientHeight * dpr;
    let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    pts = Array.from({ length: Math.round((w * h) / 2600) }, () => ({ x: rnd() * w, y: rnd() * h, r: (0.6 + rnd() * 1.6) * dpr, ph: rnd() * 6.28, sp: 1.5 + rnd() * 3 }));
  }
  function frame(t) {
    if (!run) return;
    ctx.clearRect(0, 0, w, h);
    const dpr = w / host.clientWidth;
    let lx = mx * dpr, ly = my * dpr;
    if (auto && !inside) { lx = w * (0.5 + 0.35 * Math.sin(t / 2600)); ly = h * (0.5 + 0.3 * Math.sin(t / 1900)); }
    const R = 220 * dpr;
    for (const p of pts) {
      const d = Math.hypot(p.x - lx, p.y - ly);
      const near = Math.max(0, 1 - d / R);
      const tw = 0.5 + 0.5 * Math.sin(t / 1000 * p.sp + p.ph);
      const a = near * near * tw * 0.95 + 0.04 * tw;
      if (a < 0.03) continue;
      const r = p.r * (1 + near * 1.6);
      ctx.globalAlpha = a;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3);
      g.addColorStop(0, '#fffaf0'); g.addColorStop(0.35, 'rgba(255,240,215,.6)'); g.addColorStop(1, 'rgba(255,240,215,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r * 3, 0, 6.283); ctx.fill();
      if (near > 0.55) { ctx.fillStyle = '#fff'; ctx.fillRect(p.x - r * 4, p.y - 0.4 * dpr, r * 8, 0.8 * dpr); ctx.fillRect(p.x - 0.4 * dpr, p.y - r * 4, 0.8 * dpr, r * 8); }
    }
    ctx.globalAlpha = 1;
    // riflesso morbido che segue la luce
    const sg = ctx.createRadialGradient(lx, ly, 0, lx, ly, R * 1.3);
    sg.addColorStop(0, 'rgba(255,248,235,.16)'); sg.addColorStop(1, 'rgba(255,248,235,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);
    requestAnimationFrame(frame);
  }
  host.addEventListener('pointermove', (e) => { const r = host.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; inside = true; });
  host.addEventListener('pointerleave', () => { inside = false; auto = true; });
  new ResizeObserver(seed).observe(host);
  new IntersectionObserver((e) => { const v = e[0].isIntersecting && !reduce; if (v && !run) { run = true; requestAnimationFrame(frame); } else if (!v) run = false; }).observe(host);
}

/* ---------------- Tonalità ---------------- */
let cfg = null; // configuratore, quando pronto
const tonesList = $('#tones-list');
const slabImgs = $$('.tones__img');
let toneId = 'palissandro-classico', famId = 'pal-white', flip = 0;
function renderTones() {
  const list = STONES.filter((s) => s.fam === famId);
  tonesList.innerHTML = list.map((s) => `<li><button type="button" data-id="${s.id}" aria-current="${s.id === toneId}"><img src="${s.thumb}" alt="" width="52" height="32">${s.name}</button></li>`).join('');
}
function showTone(id) {
  const s = byId(id); if (!s || id === toneId && slabImgs[flip].src.includes(id)) return;
  toneId = id;
  const next = slabImgs[1 - flip], cur = slabImgs[flip];
  next.src = s.tex; next.alt = `Lastra di marmo ${s.name}`; cur.alt = ''; cur.setAttribute('aria-hidden', 'true'); next.removeAttribute('aria-hidden');
  next.style.zIndex = 2; cur.style.zIndex = 1;
  const go = () => {
    if (gsap && !reduce) gsap.fromTo(next, { clipPath: 'inset(0 100% 0 0)', scale: 1.08 }, { clipPath: 'inset(0 0% 0 0)', scale: 1.04, duration: 1, ease: 'power3.inOut' });
    else next.style.clipPath = 'inset(0 0 0 0)';
  };
  next.decode ? next.decode().then(go, go) : go();
  flip = 1 - flip;
  $('#tones-name').textContent = s.name;
  $('#tones-fam').textContent = FAMILIES.find((f) => f.id === s.fam).label.replace('Palissandro® ', '');
  $$('button', tonesList).forEach((b) => b.setAttribute('aria-current', b.dataset.id === id));
}
$$('.tones [data-fam]').forEach((b) => b.addEventListener('click', () => {
  famId = b.dataset.fam;
  $$('.tones [data-fam]').forEach((x) => x.setAttribute('aria-selected', x === b));
  renderTones();
  showTone(STONES.find((s) => s.fam === famId).id);
}));
tonesList.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) showTone(b.dataset.id); });
tonesList.addEventListener('pointerover', (e) => { const b = e.target.closest('button'); if (b && fine) showTone(b.dataset.id); });
renderTones();
glints($('.tones__slab .glints'), $('#tones-slab'));
$('#tones-try').addEventListener('click', () => tryStone(toneId));

/* ---------------- Graniti ---------------- */
$('#granites-grid').innerHTML = STONES.filter((s) => s.fam === 'granite').map((s) => `
  <li><button type="button" data-id="${s.id}" aria-label="Prova ${s.name} nel configuratore">
    <img loading="lazy" src="${s.tex}" alt="">
    <span class="g-try">Prova in cucina</span>
    <span class="g-name"><span>${s.type}</span><strong>${s.short}</strong></span>
  </button></li>`).join('');
$('#granites-grid').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) tryStone(b.dataset.id); });

function tryStone(id) {
  $('#configuratore').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  setTimeout(() => ui.pickStone(id), reduce ? 0 : 700);
}

/* ---------------- Configuratore ---------------- */
const ui = {
  fam: 'pal-blue',
  stoneFor() { const s = cfg ? cfg.state : fallbackState; const z = s.zone === 'all' ? (s.room === 'cucina' ? 'top' : 'piano') : s.zone; return s.stones[z]; },
  pickStone(id) {
    const s = byId(id); this.fam = s.fam;
    if (cfg) cfg.setStone(id); else { fallbackState.stones.top = id; }
    renderFams(); renderSwatches(); label(); syncQuote();
  },
};
const fallbackState = { room: 'cucina', zone: 'all', finish: 'lucida', thick: 3, stones: { top: 'palissandro-blu-nuvolato' } };
const ROOM_ZONES = {
  cucina: [['all', 'Tutto'], ['top', 'Piano'], ['isola', 'Isola'], ['schienale', 'Schienale'], ['pavimento', 'Pavimento']],
  bagno: [['all', 'Tutto'], ['piano', 'Piano e vasca'], ['rivestimento', 'Parete'], ['pavimento', 'Pavimento']],
};
function st() { return cfg ? cfg.state : fallbackState; }
function renderZones() {
  const s = st();
  $('#cfg-zones').innerHTML = ROOM_ZONES[s.room].map(([z, n]) => `<button type="button" class="chip ${s.zone === z ? 'is-on' : ''}" data-zone="${z}" aria-pressed="${s.zone === z}">${n}</button>`).join('');
}
function renderFams() {
  $('#cfg-fams').innerHTML = FAMILIES.map((f) => `<button type="button" class="chip ${ui.fam === f.id ? 'is-on' : ''}" data-fam="${f.id}" aria-pressed="${ui.fam === f.id}">${f.label.replace('Palissandro® ', '').replace('Graniti, Beole, Serizzo', 'Graniti e beole')}</button>`).join('');
}
function renderSwatches() {
  const cur = ui.stoneFor();
  $('#cfg-swatches').innerHTML = STONES.filter((s) => s.fam === ui.fam).map((s) => `<li><button type="button" data-id="${s.id}" aria-pressed="${s.id === cur}"><span class="sw" style="background-image:url(${s.thumb});background-color:${s.c}"></span><small>${s.short}</small></button></li>`).join('');
}
function renderFinish() {
  $('#cfg-finish').innerHTML = FINISHES.map((f) => `<button type="button" data-finish="${f.id}" aria-pressed="${st().finish === f.id}" title="${f.note}">${f.name}</button>`).join('');
  $('#cfg-thick').innerHTML = THICKNESS.map((t) => `<button type="button" data-thick="${t}" aria-pressed="${st().thick === t}">${t} cm</button>`).join('');
}
function label() {
  const s = byId(ui.stoneFor()); const F = FINISHES.find((f) => f.id === st().finish);
  $('#cfg-name').textContent = s.name;
  $('#cfg-fam').textContent = FAMILIES.find((f) => f.id === s.fam).label;
  $('#cfg-spec').textContent = `${F.name} · ${st().thick} cm`;
}
function bindPanel() {
  $('#cfg-room').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !cfg) return;
    $$('#cfg-room button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    cfg.state.zone = 'all'; if (compareOn) toggleCompare();
    $$('.config__views .chip').forEach((x) => x.classList.toggle('is-on', x.dataset.view === 'room'));
    $('#config-view').classList.add('is-loading');
    cfg.setRoom(b.dataset.room).finally(() => $('#config-view').classList.remove('is-loading'));
    renderZones(); renderSwatches(); renderFinish(); label(); syncQuote();
    $('#q-ambiente').value = b.dataset.room === 'cucina' ? 'Cucina' : 'Bagno';
  });
  $('#cfg-zones').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    st().zone = b.dataset.zone; renderZones();
    ui.fam = byId(ui.stoneFor()).fam; renderFams(); renderSwatches(); label();
  });
  $('#cfg-fams').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; ui.fam = b.dataset.fam; renderFams(); renderSwatches(); });
  $('#cfg-swatches').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (compareOn) { startCompare(b.dataset.id); return; }
    ui.pickStone(b.dataset.id);
  });
  $('#cfg-finish').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; st().finish = b.dataset.finish; cfg && cfg.setFinish(b.dataset.finish); renderFinish(); label(); syncQuote(); });
  $('#cfg-thick').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; cfg ? cfg.setThickness(+b.dataset.thick) : (fallbackState.thick = +b.dataset.thick); renderFinish(); label(); syncQuote(); });
  // tocca una superficie nella foto per sceglierla
  const cv = $('#config-canvas');
  cv.addEventListener('click', (e) => {
    if (!cfg) return; const z = cfg.zoneAt(e.clientX, e.clientY); if (!z) return;
    st().zone = z; cfg.flash(z); renderZones();
    ui.fam = byId(ui.stoneFor()).fam; renderFams(); renderSwatches(); label();
  });
  cv.addEventListener('pointermove', (e) => { if (cfg && fine) cv.style.cursor = cfg.zoneAt(e.clientX, e.clientY) ? 'pointer' : ''; });
  $$('.config__views .chip').forEach((b) => b.addEventListener('click', () => { $$('.config__views .chip').forEach((x) => x.classList.toggle('is-on', x === b)); cfg && cfg.view(b.dataset.view); }));
  $('#cfg-compare').addEventListener('click', toggleCompare);
  $('#compare input').addEventListener('input', (e) => cfg && cfg.compare.set(e.target.value / 1000));
  $('#cfg-quote').addEventListener('click', () => syncQuote(true));
  $$('[data-room-link]').forEach((a) => a.addEventListener('click', () => {
    const r = a.dataset.roomLink; const b = $(`#cfg-room [data-room="${r}"]`); if (b && st().room !== r) setTimeout(() => b.click(), 500);
  }));
}
let compareOn = false;
function toggleCompare() {
  compareOn = !compareOn;
  const btn = $('#cfg-compare');
  btn.textContent = compareOn ? 'Chiudi il confronto' : 'Confronta due pietre';
  $('#compare').hidden = !compareOn;
  if (!cfg) return;
  if (compareOn) {
    const a = ui.stoneFor();
    const other = STONES.find((s) => s.id !== a && s.fam !== byId(a).fam) || STONES[0];
    startCompare(other.id);
  } else { cfg.compare.stop(); }
}
function startCompare(idB) {
  cfg.compare.start(idB);
  $('#compare input').value = 500; cfg.compare.set(0.5);
  $('#cmp-b').textContent = `◀ ${byId(idB).name}`;
  $('#cmp-a').textContent = `${byId(ui.stoneFor()).name} ▶`;
}

async function initConfig() {
  const canvas = $('#config-canvas');
  try {
    const mod = await import('./photo-config.js');
    cfg = mod.createConfigurator(canvas);
    if (cfg) await cfg.ready;
  } catch (e) { console.warn(e); cfg = null; }
  $('#config-view').classList.remove('is-loading');
  if (!cfg) { $('.config__fallback').hidden = false; canvas.hidden = true; }
  ui.fam = byId(ui.stoneFor()).fam;
  renderZones(); renderFams(); renderSwatches(); renderFinish(); label(); syncQuote();
}
bindPanel();
// la stanza fotografica si carica quando il configuratore si avvicina allo schermo
new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); initConfig(); } }, { rootMargin: '600px' }).observe($('#configuratore'));

/* ---------------- Preventivo guidato ---------------- */
const form = $('#wizard');
let step = 0;
const steps = $$('.step[data-step]', form).filter((s) => s.tagName === 'FIELDSET');
$('#q-pietra').innerHTML = FAMILIES.map((f) => `<optgroup label="${f.label}">${STONES.filter((s) => s.fam === f.id).map((s) => `<option value="${s.id}">${s.name}</option>`).join('')}</optgroup>`).join('');
$('#q-finitura').innerHTML = FINISHES.map((f) => `<option value="${f.id}">${f.name}</option>`).join('');

function syncQuote(withShot) {
  const s = st();
  $('#q-pietra').value = ui.stoneFor();
  $('#q-finitura').value = s.finish;
  $('#q-spessore').value = String(s.thick);
  if (withShot && cfg) { try { $('#q-shot').src = cfg.snapshot(); } catch {} }
  qStone(); summary(); area();
}
function qStone() {
  const s = byId($('#q-pietra').value);
  $('#q-stone').innerHTML = `<img src="${s.thumb}" alt=""><div><strong>${s.name}</strong><span>${FAMILIES.find((f) => f.id === s.fam).label}</span></div>`;
}
function area() {
  const L = +form.lunghezza.value || 0, P = +form.profondita.value || 0;
  let m2 = (L * P) / 10000;
  if (form.isola.checked) m2 += 2.6 * 1.0 + 2 * 0.86 * 1.0;
  if (form.schienale.checked) m2 += (L / 100) * 0.62;
  $('#q-area').textContent = `${m2.toFixed(1).replace('.', ',')} m²`;
  $('#q-slabs').textContent = Math.max(1, Math.ceil(m2 / 3.6));
  return m2;
}
function summary() {
  const s = byId($('#q-pietra').value);
  const rows = [['Pietra', s.name], ['Finitura', FINISHES.find((f) => f.id === $('#q-finitura').value).name], ['Spessore', `${$('#q-spessore').value} cm`], ['Ambiente', $('#q-ambiente').value]];
  $('#q-sum').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
}
form.addEventListener('input', () => { qStone(); summary(); area(); });
form.addEventListener('change', () => { qStone(); summary(); area(); });
function go(n) {
  step = n;
  steps.forEach((f, i) => f.classList.toggle('is-on', i === n));
  $$('.wizard__steps li').forEach((li, i) => { li.classList.toggle('is-on', i === n); li.classList.toggle('is-done', i < n); });
  $('#w-back').hidden = n === 0;
  $('#w-next').textContent = n === steps.length - 1 ? 'Invia la richiesta' : 'Avanti';
}
function valid() {
  if (step !== steps.length - 1) return true;
  let ok = true;
  for (const name of ['nome', 'email', 'privacy']) {
    const el = form[name]; const wrap = el.closest('.f, .check');
    const good = el.type === 'checkbox' ? el.checked : el.type === 'email' ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el.value) : el.value.trim().length > 1;
    wrap.classList.toggle('is-invalid', !good); if (!good && ok) { el.focus(); ok = false; }
  }
  return ok;
}
$('#w-next').addEventListener('click', () => {
  if (!valid()) return;
  if (step < steps.length - 1) return go(step + 1);
  // invio: in questo prototipo apre l'email già compilata per l'ufficio commerciale
  const s = byId($('#q-pietra').value); const d = new FormData(form);
  const body = [
    `Richiesta di preventivo dal configuratore`, ``,
    `Pietra: ${s.name}`, `Finitura: ${$('#q-finitura').selectedOptions[0].text}`, `Spessore: ${d.get('spessore')} cm`, `Ambiente: ${d.get('ambiente')}`,
    `Piano: ${d.get('lunghezza')} × ${d.get('profondita')} cm`, `Isola a cascata: ${d.get('isola') ? 'sì' : 'no'}`, `Schienale: ${d.get('schienale') ? 'sì' : 'no'}`,
    `Superficie stimata: ${$('#q-area').textContent}`, ``,
    `Cliente: ${d.get('chi')} · ${d.get('citta') || '-'} · ${d.get('quando')}`, `Campioni: ${d.get('campioni') ? 'sì' : 'no'}`, ``,
    `${d.get('nome')} · ${d.get('email')}`, `${d.get('note') || ''}`,
  ].join('\n');
  location.href = `mailto:commerciale@omg.example?subject=${encodeURIComponent('Preventivo ' + s.name)}&body=${encodeURIComponent(body)}`;
  steps.forEach((f) => f.classList.remove('is-on'));
  $('.step--done').hidden = false; $('.wizard__nav').hidden = true;
  $$('.wizard__steps li').forEach((li) => { li.classList.remove('is-on'); li.classList.add('is-done'); });
  const shot = $('#q-shot').src; $('#q-download').href = shot;
});
$('#w-back').addEventListener('click', () => go(Math.max(0, step - 1)));
go(0); syncQuote();
// quando si arriva al preventivo, aggiorna l'anteprima con la stanza attuale
new IntersectionObserver((e) => { if (e[0].isIntersecting) syncQuote(true); }, { threshold: 0.2 }).observe($('#preventivo'));
