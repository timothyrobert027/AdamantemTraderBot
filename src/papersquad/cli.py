"""python -m papersquad run | once | status"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

from papersquad import data
from papersquad import rules as R
from papersquad.agents import fast_noes, vote
from papersquad.book import Book, stats
from papersquad.dashboard import render


def cycle(book: Book, state: Path, now: float, source=data) -> list[str]:
    """One pass: exits first, then candidates. Returns readable log lines."""
    log: list[str] = []

    def journal(kind: str, row: dict) -> None:
        with (state / "journal.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps({"kind": kind, "at": now} | row) + "\n")

    if not book.started:
        book.started = now
    fresh = True
    if book.open:
        try:
            q = source.quotes({m: p.pool for m, p in book.open.items()})
            for t in book.update_exits(q, now):
                journal("sell", t)
                log.append(f"VENDUTO {t['symbol']} {t['pnl']:+.2f} $ ({t['reason']})")
        except source.DataError as e:
            fresh = False  # stale prices: keep positions, open nothing
            log.append(f"prezzi non disponibili: {e}")
    book.mark(now)

    if fresh and not book.killed:
        coins, errors = source.discover(now)
        log += errors
        book.last_vote = {
            m: t for m, t in book.last_vote.items() if now - t < R.REVOTE_AFTER_S
        }
        coins = [c for c in coins if c.mint not in book.last_vote and c.mint not in book.open]
        max_noes = R.AGENTS - R.VOTES_NEEDED
        ranked = sorted(((fast_noes(c, book, now), c) for c in coins), key=lambda x: x[0])
        enriched = 0
        for noes, c in ranked:
            if noes <= max_noes and enriched >= R.MAX_ENRICHED_PER_CYCLE:
                break
            book.last_vote[c.mint] = now
            book.seen += 1
            if noes > max_noes:  # ten yes votes are already impossible
                book.rejected += 1
                journal("filtered", {"symbol": c.symbol, "mint": c.mint, "noes": noes})
                continue
            enriched += 1
            log += source.enrich(c)
            # Second source, fetched last: it is the price we trade at and will exit at.
            try:
                quote = source.quotes({c.mint: c.pool}).get(c.mint)
            except source.DataError as e:
                quote = None
                log.append(str(e))
            if quote is None or quote[0] <= 0:
                book.rejected += 1
                journal("no_quote", {"symbol": c.symbol, "mint": c.mint})
                continue
            c.price, c.liquidity = quote
            result = vote(c, book, now)
            journal("vote", result)
            book.recent_votes = [result, *book.recent_votes][:20]
            if result["buy"]:
                p = book.buy(c, book.position_size(), result["yes"], now)
                journal("buy", {"symbol": c.symbol, "mint": c.mint, "cost": p.cost})
                log.append(f"COMPRATO {c.symbol} per {p.cost:.2f} $ ({result['yes']}/12)")
            else:
                book.rejected += 1
                log.append(f"scartato {c.symbol} ({result['yes']}/12)")
    book.save(state / "state.json")
    (state / "dashboard.html").write_text(render(book), encoding="utf-8")
    return log


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="papersquad", description=__doc__)
    ap.add_argument("command", choices=["run", "once", "status"])
    ap.add_argument("--state", type=Path, default=Path("state/papersquad"))
    ap.add_argument("--every", type=int, default=120, help="seconds between cycles")
    ap.add_argument("--minutes", type=float, help="stop after this long (default: never)")
    a = ap.parse_args(argv)
    a.state.mkdir(parents=True, exist_ok=True)
    book = Book.load(a.state / "state.json")
    if a.command != "status":
        end = time.time() + a.minutes * 60 if a.minutes else float("inf")
        try:
            while True:
                now = time.time()
                for line in cycle(book, a.state, now):
                    print(time.strftime("%H:%M:%S"), line, flush=True)
                if a.command == "once" or time.time() + a.every > end:
                    break
                time.sleep(max(1, now + a.every - time.time()))
        except KeyboardInterrupt:
            pass
    s = stats(book)
    print(
        f"Saldo virtuale {book.equity:.2f} $ | {s['trades']}/{R.MIN_TRADES} trade chiusi, "
        f"{s['won']} vinti | {len(book.open)} aperti | {book.seen} monete viste | {s['verdict']}"
    )
    return 0
