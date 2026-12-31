"""Self-contained HTML page. Token names are untrusted: they only reach the DOM as text."""

from __future__ import annotations

import json
from importlib.resources import files

from papersquad import rules as R
from papersquad.agents import SQUAD
from papersquad.book import Book, stats


def render(book: Book) -> str:
    step = max(1, len(book.curve) // 400)
    payload = {
        "start": R.START_CASH, "need": R.MIN_TRADES, "equity": book.equity, "cash": book.cash,
        "stats": stats(book), "seen": book.seen, "rejected": book.rejected,
        "updated": book.updated,
        "curve": book.curve[::step] + book.curve[-1:],
        "open": [
            {"symbol": p.symbol, "cost": p.cost, "pnl": p.value - p.cost, "yes": p.yes,
             "opened": p.opened}
            for p in book.open.values()
        ],
        "closed": book.closed[-30:][::-1],
        "votes": book.recent_votes,
        "squad": [{"id": a.id, "name": a.name, "group": a.group, "job": a.job} for a in SQUAD],
    }
    blob = json.dumps(payload).replace("<", "\\u003c")
    page = files("papersquad").joinpath("dashboard.html").read_text(encoding="utf-8")
    return page.replace("/*DATA*/null", blob)
