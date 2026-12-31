"""Virtual account: fills with costs, exits, equity, verdict."""

from __future__ import annotations

import json
import math
import os
from dataclasses import asdict, dataclass, field
from pathlib import Path

from papersquad import rules as R


def impact(usd: float, liquidity: float) -> float:
    """Price impact in a constant-product pool (one side holds half the liquidity)."""
    return usd / (usd + liquidity / 2) if liquidity > 0 else 1.0


def buy_qty(usd: float, price: float, liquidity: float) -> float:
    net = max(0.0, usd - R.NETWORK_FEE) * (1 - R.DEX_FEE)
    return net * (1 - impact(net, liquidity)) / (price * (1 + R.LATENCY))


def sell_value(qty: float, price: float, liquidity: float) -> float:
    gross = qty * price * (1 - R.LATENCY)
    return max(0.0, gross * (1 - impact(gross, liquidity)) * (1 - R.DEX_FEE) - R.NETWORK_FEE)


def round_trip_cost(usd: float, price: float, liquidity: float) -> float:
    if usd <= 0:
        return 1.0
    return 1 - sell_value(buy_qty(usd, price, liquidity), price, liquidity) / usd


@dataclass
class Position:
    mint: str
    pool: str
    symbol: str
    qty: float
    cost: float
    entry_price: float
    opened: float
    yes: int
    price: float
    liquidity: float
    missing_since: float | None = None

    @property
    def value(self) -> float:
        return sell_value(self.qty, self.price, self.liquidity)


@dataclass
class Book:
    version: str = R.VERSION
    started: float = 0.0
    cash: float = R.START_CASH
    peak: float = R.START_CASH
    max_drawdown: float = 0.0
    day: int = 0
    day_start: float = R.START_CASH
    killed: bool = False
    open: dict[str, Position] = field(default_factory=dict)
    closed: list[dict] = field(default_factory=list)
    curve: list[list[float]] = field(default_factory=list)
    last_vote: dict[str, float] = field(default_factory=dict)
    seen: int = 0
    rejected: int = 0
    recent_votes: list[dict] = field(default_factory=list)
    updated: float = 0.0

    @property
    def equity(self) -> float:
        return self.cash + sum(p.value for p in self.open.values())

    def mark(self, now: float) -> None:
        eq = self.equity
        if int(now // 86400) != self.day:
            self.day, self.day_start = int(now // 86400), eq
        self.peak = max(self.peak, eq)
        self.max_drawdown = max(self.max_drawdown, 1 - eq / self.peak)
        self.killed = self.killed or self.max_drawdown >= R.KILL_DRAWDOWN
        self.curve.append([round(now), round(eq, 4)])
        self.updated = now

    def position_size(self) -> float:
        return min(self.equity * R.POSITION_FRACTION, self.cash)

    def buy(self, coin, usd: float, yes: int, now: float) -> Position:
        if coin.mint in self.open or usd > self.cash + 1e-9 or usd < R.MIN_POSITION:
            raise ValueError("invalid paper buy")
        pos = Position(
            coin.mint, coin.pool, coin.symbol, buy_qty(usd, coin.price, coin.liquidity), usd,
            coin.price, now, yes, coin.price, coin.liquidity,
        )
        self.cash -= usd
        self.open[coin.mint] = pos
        return pos

    def close(self, mint: str, reason: str, now: float, value: float | None = None) -> dict:
        p = self.open.pop(mint)
        got = p.value if value is None else value
        self.cash += got
        trade = {
            "symbol": p.symbol, "mint": mint, "opened": p.opened, "closed": now, "cost": p.cost,
            "got": got, "pnl": got - p.cost, "ret": got / p.cost - 1, "reason": reason,
            "yes": p.yes,
        }
        self.closed.append(trade)
        return trade

    def update_exits(self, quotes: dict[str, tuple[float, float]], now: float) -> list[dict]:
        """Fills happen at the polled price, never at the ideal stop or target price."""
        done = []
        for mint, p in list(self.open.items()):
            price, liquidity = quotes.get(mint, (0.0, 0.0))
            if price <= 0:
                p.missing_since = p.missing_since or now
                if now - p.missing_since >= R.MISSING_WRITE_OFF_S:
                    done.append(self.close(mint, "mercato sparito", now, 0.0))
                continue
            p.missing_since, p.price, p.liquidity = None, price, liquidity
            move = price / p.entry_price - 1
            if liquidity < R.DEAD_LIQUIDITY:
                done.append(self.close(mint, "liquidità crollata", now))
            elif move <= R.STOP_LOSS:
                done.append(self.close(mint, "stop", now))
            elif move >= R.TAKE_PROFIT:
                done.append(self.close(mint, "target", now))
            elif now - p.opened >= R.MAX_HOLD_S:
                done.append(self.close(mint, "tempo scaduto", now))
        return done

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(asdict(self)), encoding="utf-8")
        os.replace(tmp, path)

    @classmethod
    def load(cls, path: Path) -> Book:
        if not path.exists():
            return cls()
        d = json.loads(path.read_text(encoding="utf-8"))
        if d["version"] != R.VERSION:
            raise SystemExit(f"{path} belongs to rules {d['version']}: use a new --state folder")
        d["open"] = {k: Position(**v) for k, v in d["open"].items()}
        return cls(**d)


def stats(book: Book) -> dict:
    pnl = [t["pnl"] for t in book.closed]
    rets = [t["ret"] for t in book.closed]
    n = len(pnl)
    wins, losses = sum(x for x in pnl if x > 0), -sum(x for x in pnl if x < 0)
    mean = sum(rets) / n if n else 0.0
    sd = math.sqrt(sum((r - mean) ** 2 for r in rets) / (n - 1)) if n > 1 else 0.0
    out = {
        "trades": n,
        "won": sum(x > 0 for x in pnl),
        "profit": sum(pnl),
        "profit_factor": wins / losses if losses else None,
        "avg_ret": mean,
        "t_stat": mean / (sd / math.sqrt(n)) if sd else None,
        "without_top3": sum(sorted(pnl)[:-3]) if n > 3 else None,
        "max_drawdown": book.max_drawdown,
    }
    if book.killed:
        verdict = "FALLITO"
    elif n < R.MIN_TRADES:
        verdict = "IN CORSO"
    else:
        ok = (
            (losses == 0 or wins / losses >= R.MIN_PROFIT_FACTOR)
            and (out["t_stat"] or 0) >= R.MIN_T_STAT
            and out["without_top3"] > 0
        )
        verdict = "SUPERATO" if ok else "FALLITO"
    return out | {"verdict": verdict}
