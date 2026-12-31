"""The twelve bots. Each one is a plain rule: (yes or no, reason). Missing data is a no."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from papersquad import rules as R
from papersquad.book import Book, impact, round_trip_cost
from papersquad.data import Coin

Answer = tuple[bool, str]


@dataclass(frozen=True)
class Agent:
    id: str
    name: str
    group: str
    job: str
    rule: Callable[[Coin, Book, float], Answer]
    slow: bool = False  # needs enrich() data


def smart_money(c: Coin, b: Book, now: float) -> Answer:
    if c.whale_net_usd is None:
        return False, "nessun dato sui wallet"
    return c.whale_net_usd > 0, f"i 10 wallet maggiori: {c.whale_net_usd:+,.0f} $ netti"


def dev_check(c: Coin, b: Book, now: float) -> Answer:
    if c.rug is None:
        return False, "nessun dato sullo sviluppatore"
    if c.rug.get("mintAuthority"):
        return False, "può creare nuovi token"
    supply = float((c.rug.get("token") or {}).get("supply") or 0)
    if not supply:
        return False, "quantità di token sconosciuta"
    held = float(c.rug.get("creatorBalance") or 0) / supply
    past = c.rug.get("creatorTokens")
    history = "storico non disponibile" if past is None else f"altri token: {len(past)}"
    return held <= 0.05 and len(past or []) <= 5, f"possiede il {held:.1%}, {history}"


def top_holders_pct(rug: dict) -> float:
    known = rug.get("knownAccounts") or {}
    held = []
    for h in rug.get("topHolders") or []:
        kinds = {(known.get(h.get(k)) or {}).get("type") for k in ("address", "owner")}
        if not kinds & {"AMM", "LOCKER"}:
            held.append(float(h.get("pct") or 0))
    return sum(sorted(held, reverse=True)[:10])


def rug_filter(c: Coin, b: Book, now: float) -> Answer:
    if c.rug is None:
        return False, "nessun report anti-truffa"
    danger = [r.get("name", "?") for r in c.rug.get("risks") or [] if r.get("level") == "danger"]
    if danger:
        return False, f"pericolo: {str(danger[0])[:60]}"
    if not c.rug.get("topHolders"):
        return False, "possessori sconosciuti"
    held = top_holders_pct(c.rug)
    return held <= 30, f"i 10 maggiori possessori hanno il {held:.0f}%"


def x_attention(c: Coin, b: Book, now: float) -> Answer:
    if not c.has_x:
        return False, "nessun profilo X collegato"
    return c.buyers_h1 >= 150, f"profilo X presente, {c.buyers_h1} compratori in 1h"


def volume_flow(c: Coin, b: Book, now: float) -> Answer:
    pace = c.volume_m5 * 12 / c.volume_h1 if c.volume_h1 else 0
    return pace >= 1.5 and c.volume_h1 >= 10_000, f"volume a {pace:.2f}x il ritmo dell'ora"


def liq_hunter(c: Coin, b: Book, now: float) -> Answer:
    return c.liquidity >= 30_000, f"liquidità {c.liquidity:,.0f} $"


def tg_scanner(c: Coin, b: Book, now: float) -> Answer:
    if not c.telegram_members:
        return False, "nessun gruppo Telegram leggibile"
    return c.telegram_members >= 200, f"{c.telegram_members} iscritti Telegram"


def migration(c: Coin, b: Book, now: float) -> Answer:
    if c.dex in ("pump-fun", "launchlab", "meteora-dbc"):
        return False, "ancora sulla curva di lancio"
    ok = 600 <= c.age_s <= 86_400
    return ok, f"pool su {c.dex} da {c.age_s / 3600:.1f}h"


def size_calc(c: Coin, b: Book, now: float) -> Answer:
    usd = b.position_size()
    if usd < R.MIN_POSITION:
        return False, "saldo libero insufficiente"
    hit = impact(usd, c.liquidity)
    return hit <= R.MAX_IMPACT, f"size {usd:.2f} $, impatto {hit:.2%}"


def sniper(c: Coin, b: Book, now: float) -> Answer:
    ok = -0.10 <= c.change_m5 <= 0.15 and c.change_h1 > 0 and c.buys_m5 > c.sells_m5
    return ok, f"5m {c.change_m5:+.0%}, 1h {c.change_h1:+.0%}, {c.buys_m5}/{c.sells_m5} buy/sell"


def exit_manager(c: Coin, b: Book, now: float) -> Answer:
    cost = round_trip_cost(b.position_size(), c.price, c.liquidity)
    return cost <= R.MAX_ROUND_TRIP_COST, f"entrare e uscire costa il {cost:.1%}"


def risk_gate(c: Coin, b: Book, now: float) -> Answer:
    if b.killed:
        return False, "stop definitivo: perdita massima raggiunta"
    if b.equity <= b.day_start * (1 - R.DAILY_LOSS_LIMIT):
        return False, "limite di perdita giornaliero"
    if len(b.open) >= R.MAX_OPEN:
        return False, f"già {R.MAX_OPEN} posizioni aperte"
    if c.mint in b.open or any(t["mint"] == c.mint for t in b.closed):
        return False, "moneta già comprata"
    if c.rug is None:
        return False, "nessun report anti-truffa"
    if c.rug.get("rugged") or c.rug.get("freezeAuthority"):
        return False, "truffa segnalata o token congelabile"
    return True, "dentro i limiti"


SQUAD = (
    Agent("smart", "Smart Money", "Ricerca", "Segue i wallet più attivi", smart_money, True),
    Agent("dev", "Dev Check", "Ricerca", "Controlla lo sviluppatore", dev_check, True),
    Agent("rug", "Rug Filter", "Ricerca", "Cerca segnali di truffa", rug_filter, True),
    Agent("x", "X Attention", "Ricerca", "Profilo X e nuovi compratori (stima)", x_attention, True),
    Agent("volume", "Volume Flow", "Scansione", "Cerca picchi di volume", volume_flow),
    Agent("liq", "Liq Hunter", "Scansione", "Misura la liquidità", liq_hunter),
    Agent("tg", "TG Scanner", "Scansione", "Conta gli iscritti Telegram", tg_scanner, True),
    Agent("migr", "Migration", "Scansione", "Età e tipo del pool", migration),
    Agent("size", "Size Calc", "Esecuzione", "Calcola quanto comprare", size_calc),
    Agent("sniper", "Sniper", "Esecuzione", "Sceglie il momento", sniper),
    Agent("exit", "Exit Manager", "Esecuzione", "Costi e uscite", exit_manager),
    Agent("risk", "Risk Gate", "Esecuzione", "Può bloccare tutto", risk_gate, True),
)


def fast_noes(c: Coin, b: Book, now: float) -> int:
    return sum(not a.rule(c, b, now)[0] for a in SQUAD if not a.slow)


def vote(c: Coin, b: Book, now: float) -> dict:
    votes = {}
    for a in SQUAD:
        try:
            ok, why = a.rule(c, b, now)
        except (TypeError, ValueError, AttributeError):  # malformed remote data
            ok, why = False, "dati illeggibili"
        votes[a.id] = [bool(ok), why]
    yes = sum(v[0] for v in votes.values())
    return {
        "t": now, "symbol": c.symbol, "mint": c.mint, "price": c.price, "yes": yes,
        "votes": votes, "buy": yes >= R.VOTES_NEEDED and votes["risk"][0],
    }
