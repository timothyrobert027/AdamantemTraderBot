// Port of src/papersquad (rules.py, agents.py, book.py). Keep both in step:
// tests/unit/test_papersquad_live.py runs them on the same coins and compares.
export const R = {
  VERSION: "v1-live", START_CASH: 100, VOTES_NEEDED: 10,
  DEX_FEE: 0.01, LATENCY: 0.005, NETWORK_FEE: 0.1,
  POSITION_FRACTION: 0.1, MIN_POSITION: 2, MAX_IMPACT: 0.01, MAX_ROUND_TRIP_COST: 0.08,
  MAX_OPEN: 5, DAILY_LOSS_LIMIT: 0.15, KILL_DRAWDOWN: 0.4,
  TAKE_PROFIT: 0.4, STOP_LOSS: -0.2, MAX_HOLD_S: 6 * 3600, DEAD_LIQUIDITY: 1000,
  MISSING_WRITE_OFF_S: 1800, MAX_ENRICHED_PER_CYCLE: 3, REVOTE_AFTER_S: 900,
  MIN_TRADES: 200, MIN_PROFIT_FACTOR: 1.2, MIN_T_STAT: 2,
};

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const num = (v, d = 0) => v.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v, d = 0) => num(v * 100, d) + "%";
const plus = (v, text) => (v > 0 ? "+" : "") + text;

// ---- costs and account
export const impact = (usd, liquidity) => (liquidity > 0 ? usd / (usd + liquidity / 2) : 1);
export function buyQty(usd, price, liquidity) {
  const net = Math.max(0, usd - R.NETWORK_FEE) * (1 - R.DEX_FEE);
  return (net * (1 - impact(net, liquidity))) / (price * (1 + R.LATENCY));
}
export function sellValue(qty, price, liquidity) {
  const gross = qty * price * (1 - R.LATENCY);
  return Math.max(0, gross * (1 - impact(gross, liquidity)) * (1 - R.DEX_FEE) - R.NETWORK_FEE);
}
const roundTripCost = (usd, price, liquidity) =>
  usd <= 0 ? 1 : 1 - sellValue(buyQty(usd, price, liquidity), price, liquidity) / usd;

export const newBook = (now) => ({
  version: R.VERSION, started: now, cash: R.START_CASH, peak: R.START_CASH, max_drawdown: 0,
  day: Math.floor(now / 86400), day_start: R.START_CASH, killed: false, open: {}, closed: [],
  curve: [], last_vote: {}, seen: 0, rejected: 0, recent_votes: [], updated: now, errors: [],
});
const value = (p) => sellValue(p.qty, p.price, p.liquidity);
export const equity = (b) => b.cash + sum(Object.values(b.open).map(value));
const positionSize = (b) => Math.min(equity(b) * R.POSITION_FRACTION, b.cash);

export function mark(b, now) {
  const eq = equity(b), day = Math.floor(now / 86400);
  if (day !== b.day) [b.day, b.day_start] = [day, eq];
  b.peak = Math.max(b.peak, eq);
  b.max_drawdown = Math.max(b.max_drawdown, 1 - eq / b.peak);
  b.killed ||= b.max_drawdown >= R.KILL_DRAWDOWN;
  b.curve.push([Math.round(now), Math.round(eq * 1e4) / 1e4]);
  b.updated = now;
}
export function buy(b, c, usd, yes, now) {
  if (b.open[c.mint] || usd > b.cash + 1e-9 || usd < R.MIN_POSITION) throw new Error("invalid paper buy");
  b.cash -= usd;
  b.open[c.mint] = {
    mint: c.mint, pool: c.pool, symbol: c.symbol, qty: buyQty(usd, c.price, c.liquidity), cost: usd,
    entry_price: c.price, opened: now, yes, price: c.price, liquidity: c.liquidity, missing_since: null,
  };
}
function close(b, mint, reason, now, got = value(b.open[mint])) {
  const p = b.open[mint];
  delete b.open[mint];
  b.cash += got;
  const t = {
    symbol: p.symbol, mint, opened: p.opened, closed: now, cost: p.cost, got,
    pnl: got - p.cost, ret: got / p.cost - 1, reason, yes: p.yes,
  };
  b.closed.push(t);
  return t;
}
export function updateExits(b, quotes, now) {
  const done = [];
  for (const [mint, p] of Object.entries(b.open)) {
    const [price, liquidity] = quotes[mint] ?? [0, 0];
    if (price <= 0) {
      p.missing_since ??= now;
      if (now - p.missing_since >= R.MISSING_WRITE_OFF_S) done.push(close(b, mint, "mercato sparito", now, 0));
      continue;
    }
    Object.assign(p, { missing_since: null, price, liquidity });
    const move = price / p.entry_price - 1;
    const reason =
      liquidity < R.DEAD_LIQUIDITY ? "liquidità crollata"
      : move <= R.STOP_LOSS ? "stop"
      : move >= R.TAKE_PROFIT ? "target"
      : now - p.opened >= R.MAX_HOLD_S ? "tempo scaduto" : null;
    if (reason) done.push(close(b, mint, reason, now));
  }
  return done;
}

// ---- the twelve bots
function topHoldersPct(rug) {
  const known = rug.knownAccounts ?? {};
  const held = (rug.topHolders ?? [])
    .filter((h) => ![h.address, h.owner].some((k) => ["AMM", "LOCKER"].includes(known[k]?.type)))
    .map((h) => Number(h.pct) || 0);
  return sum(held.sort((a, b) => b - a).slice(0, 10));
}
const rules = {
  smart: (c) => c.whale_net_usd == null ? [false, "nessun dato sui wallet"]
    : [c.whale_net_usd > 0, `i 10 wallet maggiori: ${plus(c.whale_net_usd, num(c.whale_net_usd))} $ netti`],
  dev(c) {
    if (!c.rug) return [false, "nessun dato sullo sviluppatore"];
    if (c.rug.mintAuthority) return [false, "può creare nuovi token"];
    const supply = Number(c.rug.token?.supply) || 0;
    if (!supply) return [false, "quantità di token sconosciuta"];
    const held = (Number(c.rug.creatorBalance) || 0) / supply, past = c.rug.creatorTokens;
    const history = past == null ? "storico non disponibile" : `altri token: ${past.length}`;
    return [held <= 0.05 && (past ?? []).length <= 5, `possiede il ${pct(held, 1)}, ${history}`];
  },
  rug(c) {
    if (!c.rug) return [false, "nessun report anti-truffa"];
    const danger = (c.rug.risks ?? []).find((r) => r.level === "danger");
    if (danger) return [false, `pericolo: ${String(danger.name ?? "?").slice(0, 60)}`];
    if (!c.rug.topHolders?.length) return [false, "possessori sconosciuti"];
    const held = topHoldersPct(c.rug);
    return [held <= 30, `i 10 maggiori possessori hanno il ${num(held)}%`];
  },
  x: (c) => !c.has_x ? [false, "nessun profilo X collegato"]
    : [c.buyers_h1 >= 150, `profilo X presente, ${c.buyers_h1} compratori in 1h`],
  volume(c) {
    const pace = c.volume_h1 ? (c.volume_m5 * 12) / c.volume_h1 : 0;
    return [pace >= 1.5 && c.volume_h1 >= 10_000, `volume a ${num(pace, 2)}x il ritmo dell'ora`];
  },
  liq: (c) => [c.liquidity >= 30_000, `liquidità ${num(c.liquidity)} $`],
  tg: (c) => !c.telegram_members ? [false, "nessun gruppo Telegram leggibile"]
    : [c.telegram_members >= 200, `${c.telegram_members} iscritti Telegram`],
  migr: (c) => ["pump-fun", "launchlab", "meteora-dbc"].includes(c.dex) ? [false, "ancora sulla curva di lancio"]
    : [c.age_s >= 600 && c.age_s <= 86_400, `pool su ${c.dex} da ${num(c.age_s / 3600, 1)}h`],
  size(c, b) {
    const usd = positionSize(b);
    if (usd < R.MIN_POSITION) return [false, "saldo libero insufficiente"];
    const hit = impact(usd, c.liquidity);
    return [hit <= R.MAX_IMPACT, `size ${num(usd, 2)} $, impatto ${pct(hit, 2)}`];
  },
  sniper: (c) => [
    c.change_m5 >= -0.1 && c.change_m5 <= 0.15 && c.change_h1 > 0 && c.buys_m5 > c.sells_m5,
    `5m ${plus(c.change_m5, pct(c.change_m5))}, 1h ${plus(c.change_h1, pct(c.change_h1))}, ${c.buys_m5}/${c.sells_m5} buy/sell`,
  ],
  exit(c, b) {
    const cost = roundTripCost(positionSize(b), c.price, c.liquidity);
    return [cost <= R.MAX_ROUND_TRIP_COST, `entrare e uscire costa il ${pct(cost, 1)}`];
  },
  risk(c, b) {
    if (b.killed) return [false, "stop definitivo: perdita massima raggiunta"];
    if (equity(b) <= b.day_start * (1 - R.DAILY_LOSS_LIMIT)) return [false, "limite di perdita giornaliero"];
    if (Object.keys(b.open).length >= R.MAX_OPEN) return [false, `già ${R.MAX_OPEN} posizioni aperte`];
    if (b.open[c.mint] || b.closed.some((t) => t.mint === c.mint)) return [false, "moneta già comprata"];
    if (!c.rug) return [false, "nessun report anti-truffa"];
    if (c.rug.rugged || c.rug.freezeAuthority) return [false, "truffa segnalata o token congelabile"];
    return [true, "dentro i limiti"];
  },
};
export const SQUAD = [
  ["smart", "Smart Money", "Segue i wallet più attivi"],
  ["dev", "Dev Check", "Controlla lo sviluppatore"],
  ["rug", "Rug Filter", "Cerca segnali di truffa"],
  ["x", "X Attention", "Profilo X e nuovi compratori (stima)"],
  ["volume", "Volume Flow", "Cerca picchi di volume"],
  ["liq", "Liq Hunter", "Misura la liquidità"],
  ["tg", "TG Scanner", "Conta gli iscritti Telegram"],
  ["migr", "Migration", "Età e tipo del pool"],
  ["size", "Size Calc", "Calcola quanto comprare"],
  ["sniper", "Sniper", "Sceglie il momento"],
  ["exit", "Exit Manager", "Costi e uscite"],
  ["risk", "Risk Gate", "Può bloccare tutto"],
].map(([id, name, job]) => ({ id, name, job }));
const FAST = ["volume", "liq", "migr", "size", "sniper", "exit"];
export const fastNoes = (c, b) => FAST.filter((id) => !rules[id](c, b)[0]).length;

export function vote(c, b, now) {
  const votes = {};
  for (const { id } of SQUAD) {
    try { votes[id] = rules[id](c, b); } catch { votes[id] = [false, "dati illeggibili"]; }
  }
  const yes = Object.values(votes).filter((v) => v[0]).length;
  return {
    t: now, symbol: c.symbol, mint: c.mint, price: c.price, yes, votes,
    buy: yes >= R.VOTES_NEEDED && votes.risk[0],
  };
}

// ---- verdict and page data
export function stats(b) {
  const pnl = b.closed.map((t) => t.pnl), rets = b.closed.map((t) => t.ret), n = pnl.length;
  const wins = sum(pnl.filter((x) => x > 0)), losses = -sum(pnl.filter((x) => x < 0));
  const mean = n ? sum(rets) / n : 0;
  const sd = n > 1 ? Math.sqrt(sum(rets.map((r) => (r - mean) ** 2)) / (n - 1)) : 0;
  const t = sd ? mean / (sd / Math.sqrt(n)) : null;
  const rest = n > 3 ? sum([...pnl].sort((a, c) => a - c).slice(0, -3)) : null;
  const ok = (losses === 0 || wins / losses >= R.MIN_PROFIT_FACTOR) && (t ?? 0) >= R.MIN_T_STAT && rest > 0;
  return {
    trades: n, won: pnl.filter((x) => x > 0).length, profit: sum(pnl),
    profit_factor: losses ? wins / losses : null, avg_ret: mean, t_stat: t, without_top3: rest,
    max_drawdown: b.max_drawdown,
    verdict: b.killed ? "FALLITO" : n < R.MIN_TRADES ? "IN CORSO" : ok ? "SUPERATO" : "FALLITO",
  };
}
export function view(b) {
  const step = Math.max(1, Math.floor(b.curve.length / 400));
  return {
    start: R.START_CASH, need: R.MIN_TRADES, equity: equity(b), cash: b.cash, stats: stats(b),
    seen: b.seen, rejected: b.rejected, updated: b.updated,
    curve: [...b.curve.filter((_, i) => i % step === 0), ...b.curve.slice(-1)],
    open: Object.values(b.open).map((p) => ({
      symbol: p.symbol, cost: p.cost, pnl: value(p) - p.cost, yes: p.yes, opened: p.opened,
    })),
    closed: b.closed.slice(-30).reverse(), votes: b.recent_votes, squad: SQUAD,
  };
}
