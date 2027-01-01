// Public, keyless market data (port of src/papersquad/data.py). Everything here is untrusted.
const GECKO = "https://api.geckoterminal.com/api/v2/networks/solana";
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const TELEGRAM = /^https?:\/\/(?:www\.)?(?:t|telegram)\.me\/([A-Za-z0-9_]{4,32})\/?$/;
// One feed per run: three runs cover them all and stay far below the keyless rate limit.
const FEEDS = ["trending_pools?duration=5m", "trending_pools?duration=5m&page=2", "trending_pools?duration=1h"];

async function get(url, type = "json", retry = true) {
  const host = new URL(url).host;
  let r;
  try {
    r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; paper-bot)" }, signal: AbortSignal.timeout(6000) });
    if (r.status === 429 && retry) {
      await new Promise((ok) => setTimeout(ok, 6000));
      return get(url, type, false);
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r[type]();
  } catch (e) {
    throw new Error(`${host}: ${e.message}`);
  }
}
const f = (x) => { const v = Number(x); return Number.isFinite(v) ? v : 0; };

export function parsePools(payload, now) {
  const coins = [];
  for (const row of payload?.data ?? []) {
    try {
      const a = row.attributes, rel = row.relationships;
      const mint = rel.base_token.data.id.replace(/^solana_/, ""), created = Date.parse(a.pool_created_at) / 1000;
      if (!MINT.test(mint) || !MINT.test(a.address) || !(f(a.base_token_price_usd) > 0) || !created) continue;
      const vol = a.volume_usd, chg = a.price_change_percentage, tx = a.transactions;
      coins.push({
        mint, pool: a.address, symbol: String(a.name).split(" / ")[0].slice(0, 16), dex: rel.dex.data.id,
        price: f(a.base_token_price_usd), liquidity: f(a.reserve_in_usd), age_s: now - created,
        volume_m5: f(vol.m5), volume_h1: f(vol.h1), change_m5: f(chg.m5) / 100, change_h1: f(chg.h1) / 100,
        buys_m5: f(tx.m5.buys), sells_m5: f(tx.m5.sells), buyers_h1: f(tx.h1.buyers), sellers_h1: f(tx.h1.sellers),
        has_x: null, telegram_members: null, whale_net_usd: null, rug: null,
      });
    } catch { /* malformed row */ }
  }
  return coins;
}
export async function discover(now) {
  const feed = FEEDS[Math.floor(now / 300) % FEEDS.length];
  const seen = new Set();
  return parsePools(await get(`${GECKO}/${feed}`), now).filter((c) => !seen.has(c.mint) && seen.add(c.mint));
}
export function whaleNet(payload, top = 10) {
  const wallets = new Map();
  for (const { attributes: a } of payload?.data ?? []) {
    if (!a?.tx_from_address || !["buy", "sell"].includes(a.kind)) continue;
    const w = wallets.get(a.tx_from_address) ?? { volume: 0, net: 0 }, usd = f(a.volume_in_usd);
    w.volume += usd;
    w.net += a.kind === "buy" ? usd : -usd;
    wallets.set(a.tx_from_address, w);
  }
  if (wallets.size < top) return null;
  return [...wallets.values()].sort((a, b) => b.volume - a.volume).slice(0, top).reduce((s, w) => s + w.net, 0);
}
export function parseMembers(html) {
  const m = html.match(/tgme_page_extra">\s*([\d\s\u00a0,]+)\s*(?:members|subscribers)/);
  return m ? Number(m[1].replace(/\D/g, "")) : null;
}
async function pairs(mints) {
  const p = await get(`https://api.dexscreener.com/tokens/v1/solana/${mints.join(",")}`);
  if (!Array.isArray(p)) throw new Error("api.dexscreener.com: unexpected payload");
  return p;
}
function quotesFrom(list, pools) {
  const out = {};
  for (const p of list) {
    const mint = p.baseToken?.address;
    if (Object.hasOwn(pools, mint) && p.pairAddress === pools[mint]) out[mint] = [f(p.priceUsd), f(p.liquidity?.usd)];
  }
  return out;
}
export const quotes = async (pools) => quotesFrom(await pairs(Object.keys(pools)), pools);

/** Adds the slow data and the DexScreener price, which is the one we trade at. */
export async function enrich(c) {
  const errors = [];
  let quote = null;
  const guard = (p) => p.catch((e) => errors.push(e.message));
  await Promise.all([
    guard(get(`https://api.rugcheck.xyz/v1/tokens/${c.mint}/report`).then((r) => { if (r?.mint === c.mint) c.rug = r; })),
    guard(get(`${GECKO}/pools/${c.pool}/trades`).then((t) => { c.whale_net_usd = whaleNet(t); })),
    guard(pairs([c.mint]).then(async (list) => {
      quote = quotesFrom(list, { [c.mint]: c.pool })[c.mint] ?? null;
      const socials = list.flatMap((p) => p.info?.socials ?? []);
      c.has_x = socials.some((s) => s.type === "twitter");
      const name = socials.map((s) => String(s.url).match(TELEGRAM)?.[1]).find(Boolean);
      c.telegram_members = name ? parseMembers(await get(`https://t.me/${name}`, "text")) : 0;
    })),
  ]);
  if (quote?.[0] > 0) [c.price, c.liquidity] = quote;
  return { errors, quoted: quote?.[0] > 0 };
}
