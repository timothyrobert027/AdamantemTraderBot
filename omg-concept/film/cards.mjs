// Renders transparent 1920x1080 title cards for the classic film (node film/cards.mjs from omg-concept)
import { createRequire } from 'module'; import path from 'path'; import fs from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve('.'); const font = (f) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(root, 'assets/fonts', f)).toString('base64');
const cards = [
  ['Val d\'Ossola · oltre 30 anni di lavorazione', 'Marmo Palissandro® e graniti dell\'Ossola'],
  ['La cava', 'Un\'unica cava al mondo, a Crevoladossola'],
  ['La segheria', 'Dal blocco grezzo alla lastra'],
  ['I cristalli', 'Cristalli che brillano nella pietra'],
  ['Le finiture', 'Lucida, levigata, spazzolata, rigata'],
  ['La tua casa', 'Ora la pietra la scegli tu'],
];
const css = `@font-face{font-family:P;src:url(${font('playfair-display-latin-wght-normal.woff2')})}
@font-face{font-family:M;src:url(${font('manrope-latin-wght-normal.woff2')})}
html,body{margin:0;width:1920px;height:1080px;background:transparent}
.s{position:absolute;inset:0;background:radial-gradient(120% 90% at 0% 100%,rgba(10,10,12,.78) 0%,rgba(10,10,12,.4) 40%,transparent 70%)}
.t{position:absolute;left:150px;bottom:190px;max-width:1000px;color:#f3f0ea}
.k{font:600 22px M;letter-spacing:.22em;text-transform:uppercase;color:#d9c3a4;margin:0 0 26px}
h1{font:500 88px/1.04 P;margin:0;letter-spacing:-.01em;text-shadow:0 2px 30px rgba(0,0,0,.35)}
.end{position:absolute;inset:0;background:#16171a;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#f3f0ea;text-align:center}
.end img{width:300px;margin-bottom:46px}.end h1{font-size:76px}.end p{font:500 26px M;letter-spacing:.12em;color:#d9c3a4;margin:34px 0 0}
.end small{position:absolute;bottom:60px;font:500 18px M;letter-spacing:.1em;color:#8b8780}`;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
for (const [i, [k, t]] of cards.entries()) {
  await p.setContent(`<style>${css}</style><div class=s></div><div class=t><p class=k>${k}</p><h1>${t}</h1></div>`);
  await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `film/cards/c${i + 1}.png`, omitBackground: true });
}
const logo = 'data:image/webp;base64,' + fs.readFileSync('assets/photos/logo.webp').toString('base64');
await p.setContent(`<style>${css}</style><div class=end><img src="${logo}"><h1>Scegli la tua pietra.<br>Vedila a casa tua.</h1><p>CONFIGURA · RICHIEDI IL PREVENTIVO</p><small>Design di esempio · proposta di restyling</small></div>`);
await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: 'film/cards/end.png' });
await b.close();
