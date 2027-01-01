import * as live from "./data.mjs";
import { R, buy, equity, fastNoes, mark, updateExits, vote } from "./squad.mjs";

/** One pass over the book. Returns the journal rows of this pass. */
export async function cycle(b, now, source = live) {
  const journal = [], errors = [];
  const pools = Object.fromEntries(Object.values(b.open).map((p) => [p.mint, p.pool]));
  let fresh = true;
  if (Object.keys(pools).length) {
    try {
      for (const t of updateExits(b, await source.quotes(pools), now)) journal.push({ kind: "sell", ...t });
    } catch (e) {
      fresh = false; // stale prices: keep positions, open nothing
      errors.push(e.message);
    }
  }
  mark(b, now);
  if (fresh && !b.killed && b.closed.length < R.MIN_TRADES) {
    let coins = [];
    try { coins = await source.discover(now); } catch (e) { errors.push(e.message); }
    b.last_vote = Object.fromEntries(Object.entries(b.last_vote).filter(([, t]) => now - t < R.REVOTE_AFTER_S));
    coins = coins.filter((c) => !b.last_vote[c.mint] && !b.open[c.mint]);
    const ranked = coins.map((c) => [fastNoes(c, b), c]).sort((x, y) => x[0] - y[0]);
    const maxNoes = 12 - R.VOTES_NEEDED;
    const good = ranked.filter(([n]) => n <= maxNoes).slice(0, R.MAX_ENRICHED_PER_CYCLE).map(([, c]) => c);
    for (const [noes, c] of ranked.filter(([n]) => n > maxNoes)) {
      b.seen++; b.rejected++; b.last_vote[c.mint] = now;
      journal.push({ kind: "filtered", symbol: c.symbol, mint: c.mint, noes });
    }
    const extra = await Promise.all(good.map((c) => source.enrich(c)));
    good.forEach((c, i) => {
      b.seen++; b.last_vote[c.mint] = now;
      errors.push(...extra[i].errors);
      if (!extra[i].quoted) {
        b.rejected++;
        return journal.push({ kind: "no_quote", symbol: c.symbol, mint: c.mint });
      }
      const result = vote(c, b, now);
      journal.push({ kind: "vote", ...result });
      b.recent_votes = [result, ...b.recent_votes].slice(0, 20);
      if (!result.buy) return b.rejected++;
      const usd = Math.min(equity(b) * R.POSITION_FRACTION, b.cash);
      buy(b, c, usd, result.yes, now);
      journal.push({ kind: "buy", symbol: c.symbol, mint: c.mint, cost: usd });
    });
  }
  b.errors = errors.slice(0, 10);
  return journal;
}
