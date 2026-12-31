import json
from types import SimpleNamespace

import pytest

from papersquad import rules as R
from papersquad.agents import SQUAD, top_holders_pct, vote
from papersquad.book import Book, buy_qty, sell_value, stats
from papersquad.cli import cycle
from papersquad.dashboard import render
from papersquad.data import Coin, DataError, parse_members, parse_pools, whale_net

NOW = 1_800_000_000.0
MINT = "So11111111111111111111111111111111111111112"


def coin(**kw):
    base = dict(
        mint=MINT, pool=MINT, symbol="TEST", dex="pumpswap", price=1.0, liquidity=100_000.0,
        fdv=1e6, age_s=7200, volume_m5=5000, volume_h1=20_000, change_m5=0.02, change_h1=0.3,
        buys_m5=50, sells_m5=20, buyers_h1=300, sellers_h1=100, has_x=True, telegram_members=900,
        whale_net_usd=500.0,
        rug={
            "mint": MINT, "risks": [], "token": {"supply": 1000}, "topHolders": [{"address": "a", "pct": 5}],
        },
    )
    return Coin(**(base | kw))


def book():
    return Book(day=int(NOW // 86400))


def source(coins=(), quotes=None, fail=False):
    def q(_):
        if fail:
            raise DataError("down")
        return {MINT: (1.0, 1e5)} if quotes is None else quotes

    return SimpleNamespace(
        DataError=DataError, discover=lambda now: (list(coins), []), enrich=lambda c: [], quotes=q
    )


def test_twelve_bots_and_threshold():
    assert len(SQUAD) == R.AGENTS == 12
    assert vote(coin(), book(), NOW)["yes"] == 12
    two_no = vote(coin(has_x=False, telegram_members=0), book(), NOW)
    assert (two_no["yes"], two_no["buy"]) == (10, True)
    three_no = vote(coin(has_x=False, telegram_members=0, whale_net_usd=None), book(), NOW)
    assert (three_no["yes"], three_no["buy"]) == (9, False)


@pytest.mark.parametrize("bad", [{"rugged": True}, {"freezeAuthority": "x"}])
def test_risk_gate_vetoes_alone(bad):
    r = vote(coin(rug=coin().rug | bad), book(), NOW)
    assert r["yes"] == 11 and not r["buy"]


def test_malformed_rug_report_is_a_no_not_a_crash():
    assert not vote(coin(rug={"risks": ["x"], "topHolders": 3}), book(), NOW)["votes"]["rug"][0]


def test_pool_account_is_not_a_whale():
    rug = {
        "knownAccounts": {"pool": {"type": "AMM"}},
        "topHolders": [{"address": "z", "owner": "pool", "pct": 60}, {"address": "b", "pct": 4}],
    }
    assert top_holders_pct(rug) == 4


def test_flat_round_trip_loses_the_costs():
    got = sell_value(buy_qty(10, 1.0, 1e9), 1.0, 1e9)
    assert got == pytest.approx((9.9 * 0.99 / 1.005) * 0.995 * 0.99 - 0.10, abs=1e-6)


@pytest.mark.parametrize(
    "price,liq,reason",
    [(1.5, 1e5, "target"), (0.5, 1e5, "stop"), (1.0, 100, "liquidità crollata")],
)
def test_exits_fill_at_polled_price_and_cash_adds_up(price, liq, reason):
    b = book()
    b.buy(coin(), 10, 12, NOW)
    (t,) = b.update_exits({MINT: (price, liq)}, NOW + 60)
    assert t["reason"] == reason
    assert b.cash == pytest.approx(100 + t["pnl"])
    if reason == "stop":
        assert t["ret"] < -0.5  # the gap is paid in full, not capped at -20%


def test_vanished_market_is_written_off_to_zero():
    b = book()
    b.buy(coin(), 10, 12, NOW)
    assert b.update_exits({}, NOW) == []
    (t,) = b.update_exits({}, NOW + R.MISSING_WRITE_OFF_S)
    assert t["pnl"] == -10


def test_cycle_buys_persists_and_never_rebuys(tmp_path):
    b = Book()
    cycle(b, tmp_path, NOW, source([coin()]))
    assert len(b.open) == 1
    b = Book.load(tmp_path / "state.json")
    cycle(b, tmp_path, NOW + 7000, source([coin()], {MINT: (2.0, 1e5)}))
    assert not b.open and len(b.closed) == 1  # sold, and the same coin was refused
    kinds = [json.loads(x)["kind"] for x in (tmp_path / "journal.jsonl").open()]
    assert kinds == ["vote", "buy", "sell", "vote"]


def test_coin_without_a_second_price_source_is_never_bought(tmp_path):
    b = Book()
    cycle(b, tmp_path, NOW, source([coin()], {}))
    assert not b.open and b.rejected == 1


def test_no_new_entries_when_prices_are_down(tmp_path):
    b = Book()
    cycle(b, tmp_path, NOW, source([coin()]))
    other = coin(mint=MINT[:-1] + "3")
    cycle(b, tmp_path, NOW + 120, source([other], fail=True))
    assert list(b.open) == [MINT] and b.open[MINT].missing_since is None


def test_kill_switch():
    b = book()
    b.cash = 59
    b.mark(NOW)
    assert b.killed and not vote(coin(), b, NOW)["buy"]
    assert stats(b)["verdict"] == "FALLITO"


def test_verdict_rejects_profit_from_three_lucky_trades():
    def trades(rets):
        return Book(closed=[{"pnl": 10 * r, "ret": r} for r in rets])

    assert stats(trades([0.1, -0.05] * 99))["verdict"] == "IN CORSO"
    assert stats(trades([0.1, -0.05] * 100))["verdict"] == "SUPERATO"
    assert stats(trades([-0.05] * 197 + [30] * 3))["verdict"] == "FALLITO"


def test_dashboard_neutralises_hostile_token_names(tmp_path):
    b = Book()
    cycle(b, tmp_path, NOW, source([coin(symbol="</script><b>")]))
    assert "</script><b>" not in render(b)


def test_parsers():
    row = {
        "attributes": {
            "address": MINT, "name": "FOO / SOL", "pool_created_at": "2027-01-01T00:00:00Z",
            "base_token_price_usd": "0.5", "reserve_in_usd": "1000", "fdv_usd": None,
            "volume_usd": {"m5": "1", "h1": "2"},
            "price_change_percentage": {"m5": "10", "h1": "-5"},
            "transactions": {"m5": {"buys": 1, "sells": 2}, "h1": {"buyers": 3, "sellers": 4}},
        },
        "relationships": {
            "base_token": {"data": {"id": f"solana_{MINT}"}}, "dex": {"data": {"id": "raydium"}},
        },
    }
    (c,) = parse_pools({"data": [row, {"attributes": {}}]}, NOW)
    assert (c.symbol, c.price, c.change_m5, c.buyers_h1) == ("FOO", 0.5, 0.1, 3)
    assert parse_members('<div class="tgme_page_extra">1 234 members, 5 online</div>') == 1234
    assert parse_members("<html>") is None
    trades = [
        {"attributes": {"tx_from_address": str(i), "kind": "buy", "volume_in_usd": "2"}}
        for i in range(10)
    ]
    assert whale_net({"data": trades}) == 20
    assert whale_net({"data": trades[:3]}) is None
