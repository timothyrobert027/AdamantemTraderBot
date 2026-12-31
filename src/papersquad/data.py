"""Public, keyless market data. Everything returned here is untrusted input."""

from __future__ import annotations

import http.client
import json
import re
import time
import urllib.request
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime

GECKO = "https://api.geckoterminal.com/api/v2/networks/solana"
DEXSCREENER = "https://api.dexscreener.com/tokens/v1/solana"
RUGCHECK = "https://api.rugcheck.xyz/v1/tokens"
MINT = re.compile(r"[1-9A-HJ-NP-Za-km-z]{32,44}")
TELEGRAM = re.compile(r"https?://(?:www\.)?(?:t|telegram)\.me/([A-Za-z0-9_]{4,32})/?")
MAX_BYTES = 5_000_000
GECKO_SPACING_S = 6.5  # the keyless plan allows about ten calls a minute
_last_gecko = 0.0


class DataError(Exception):
    """A source did not answer, or answered something unusable."""


@dataclass
class Coin:
    mint: str
    pool: str
    symbol: str
    dex: str
    price: float
    liquidity: float
    fdv: float
    age_s: float
    volume_m5: float
    volume_h1: float
    change_m5: float
    change_h1: float
    buys_m5: int
    sells_m5: int
    buyers_h1: int
    sellers_h1: int
    # Filled by enrich(); None means "the source gave nothing".
    has_x: bool | None = None
    telegram_members: int | None = None
    whale_net_usd: float | None = None
    rug: dict | None = field(default=None, repr=False)


def _get(url: str) -> bytes:
    req = urllib.request.Request(
        url, headers={"User-Agent": "Mozilla/5.0 (compatible; paper-bot)", "Accept": "*/*"}
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.read(MAX_BYTES)
    except (OSError, http.client.HTTPException) as e:  # URLError is an OSError
        raise DataError(f"{url.split('/')[2]}: {e}") from e


def _json(url: str):
    try:
        return json.loads(_get(url))
    except ValueError as e:
        raise DataError(f"{url.split('/')[2]}: invalid JSON") from e


def _gecko(path: str) -> dict:
    global _last_gecko
    for wait in (GECKO_SPACING_S, 15.0):
        time.sleep(max(0.0, _last_gecko + wait - time.monotonic()))
        try:
            payload = _json(f"{GECKO}/{path}")
        except DataError as e:
            if wait != 15.0 and getattr(e.__cause__, "code", None) == 429:
                continue
            raise
        finally:
            _last_gecko = time.monotonic()
        if not isinstance(payload, dict):
            raise DataError("api.geckoterminal.com: unexpected payload")
        return payload
    raise AssertionError("unreachable")


def _f(x) -> float:
    try:
        v = float(x)
    except (TypeError, ValueError):
        return 0.0
    return v if v == v and abs(v) != float("inf") else 0.0


def parse_pools(payload: dict, now: float) -> list[Coin]:
    coins = []
    for row in payload.get("data") or []:
        try:
            a, rel = row["attributes"], row["relationships"]
            mint = rel["base_token"]["data"]["id"].removeprefix("solana_")
            pool = a["address"]
            if not (MINT.fullmatch(mint) and MINT.fullmatch(pool)):
                continue
            created = datetime.fromisoformat(a["pool_created_at"].replace("Z", "+00:00"))
            vol, chg, tx = a["volume_usd"], a["price_change_percentage"], a["transactions"]
            coin = Coin(
                mint=mint,
                pool=pool,
                symbol=str(a["name"]).split(" / ")[0][:16],
                dex=rel["dex"]["data"]["id"],
                price=_f(a["base_token_price_usd"]),
                liquidity=_f(a["reserve_in_usd"]),
                fdv=_f(a.get("fdv_usd")),
                age_s=now - created.timestamp(),
                volume_m5=_f(vol.get("m5")),
                volume_h1=_f(vol.get("h1")),
                change_m5=_f(chg.get("m5")) / 100,
                change_h1=_f(chg.get("h1")) / 100,
                buys_m5=int(_f(tx["m5"].get("buys"))),
                sells_m5=int(_f(tx["m5"].get("sells"))),
                buyers_h1=int(_f(tx["h1"].get("buyers"))),
                sellers_h1=int(_f(tx["h1"].get("sellers"))),
            )
        except (KeyError, TypeError, AttributeError, ValueError):
            continue
        if coin.price > 0:
            coins.append(coin)
    return coins


def discover(now: float) -> tuple[list[Coin], list[str]]:
    found: dict[str, Coin] = {}
    errors = []
    for feed in (
        "trending_pools?duration=5m",
        "trending_pools?duration=5m&page=2",
        "trending_pools?duration=1h",
    ):
        try:
            for c in parse_pools(_gecko(feed), now):
                found.setdefault(c.mint, c)
        except DataError as e:
            errors.append(str(e))
    return list(found.values()), errors


def whale_net(payload: dict, top: int = 10) -> float | None:
    """Net USD bought by the most active wallets among the pool's latest trades."""
    volume: dict[str, float] = defaultdict(float)
    net: dict[str, float] = defaultdict(float)
    for row in payload.get("data") or []:
        a = row.get("attributes") or {}
        wallet, usd = a.get("tx_from_address"), _f(a.get("volume_in_usd"))
        if wallet and a.get("kind") in ("buy", "sell"):
            volume[wallet] += usd
            net[wallet] += usd if a["kind"] == "buy" else -usd
    if len(volume) < top:
        return None
    return sum(net[w] for w in sorted(volume, key=volume.get, reverse=True)[:top])


def parse_members(html: str) -> int | None:
    m = re.search(r'tgme_page_extra">\s*([\d\s\u00a0,]+)\s*(?:members|subscribers)', html)
    return int(re.sub(r"\D", "", m.group(1))) if m else None


def _pairs(mints: list[str]) -> list[dict]:
    payload = _json(f"{DEXSCREENER}/{','.join(mints)}")
    if not isinstance(payload, list):
        raise DataError("api.dexscreener.com: unexpected payload")
    return payload


def enrich(c: Coin) -> list[str]:
    """Adds the slow, per-coin data. A failed source leaves None, so its bot cannot say yes."""
    errors = []
    try:
        c.rug = _json(f"{RUGCHECK}/{c.mint}/report")
        if not isinstance(c.rug, dict) or c.rug.get("mint") != c.mint:
            c.rug = None
    except DataError as e:
        errors.append(str(e))
    try:
        c.whale_net_usd = whale_net(_gecko(f"pools/{c.pool}/trades"))
    except DataError as e:
        errors.append(str(e))
    try:
        socials = [
            s for p in _pairs([c.mint]) for s in ((p.get("info") or {}).get("socials") or [])
        ]
        c.has_x = any(s.get("type") == "twitter" for s in socials)
        urls = [TELEGRAM.fullmatch(str(s.get("url"))) for s in socials]
        names = [m.group(1) for m in urls if m]
        if names:
            page = _get(f"https://t.me/{names[0]}").decode("utf-8", "replace")
            c.telegram_members = parse_members(page)
        else:
            c.telegram_members = 0
    except DataError as e:
        errors.append(str(e))
    return errors


def quotes(positions: dict[str, str]) -> dict[str, tuple[float, float]]:
    """{mint: pool} -> {mint: (price, liquidity)}. A mint left out has no market any more."""
    out = {}
    mints = list(positions)
    for i in range(0, len(mints), 30):
        for p in _pairs(mints[i : i + 30]):
            mint = (p.get("baseToken") or {}).get("address")
            if mint in positions and p.get("pairAddress") == positions[mint]:
                out[mint] = (_f(p.get("priceUsd")), _f((p.get("liquidity") or {}).get("usd")))
    return out
