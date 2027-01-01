"""The hosted JavaScript port must decide exactly like the Python rules."""

import json
import random
import shutil
import subprocess
from dataclasses import asdict
from pathlib import Path

import pytest

from papersquad import rules as R
from papersquad.agents import SQUAD, fast_noes, vote
from papersquad.book import Book, stats
from tests.unit.test_papersquad import MINT, NOW, coin

LIB = Path(__file__).parents[2] / "papersquad-live" / "lib"
SCRIPT = """
import {{ readFileSync }} from "node:fs";
const S = await import({squad!r});
const out = JSON.parse(readFileSync(0)).map((k) => {{
  const b = {{ ...S.newBook(k.now), ...k.book }};
  const v = S.vote(k.coin, b, k.now), noes = S.fastNoes(k.coin, b);
  S.buy(b, k.coin, 10, 12, k.now);
  const sold = S.updateExits(b, {{ [k.coin.mint]: k.quote }}, k.now + k.wait);
  S.mark(b, k.now + k.wait);
  return {{ v, noes, sold, eq: S.equity(b), killed: b.killed, stats: S.stats(b) }};
}});
console.log(JSON.stringify({{ out, R: S.R, ids: S.SQUAD.map((a) => a.id) }}));
"""


def near(a, b):
    return a == b if a is None or b is None else a == pytest.approx(b, rel=1e-9, abs=1e-9)


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_js_port_matches_python():
    rnd = random.Random(7)
    cases = []
    for i in range(400):
        rug = rnd.choice([
            None, coin().rug,
            coin().rug | {"creatorBalance": rnd.choice([10, 50, 51]), "creatorTokens": [1] * 5},
            coin().rug | {"mintAuthority": "x", "freezeAuthority": rnd.choice([None, "y"])},
            coin().rug | {"risks": [{"name": "LP", "level": "danger"}]},
            coin().rug | {"topHolders": [{"address": "p", "pct": 50}, {"address": "q", "pct": 30}],
                          "knownAccounts": {"p": {"type": "LOCKER"}}},
        ])
        c = coin(
            liquidity=rnd.choice([500, 29_999, 30_000, 2e5]), volume_m5=rnd.choice([0, 2500, 9000]),
            change_m5=rnd.choice([-0.11, -0.1, 0.0, 0.15, 0.2]), change_h1=rnd.choice([-1, 0, 0.5]),
            age_s=rnd.choice([599, 600, 86_400, 86_401]), dex=rnd.choice(["pumpswap", "pump-fun"]),
            buyers_h1=rnd.choice([149, 150]), telegram_members=rnd.choice([None, 199, 200]),
            whale_net_usd=rnd.choice([None, -1.0, 0.0, 5.0]), has_x=rnd.choice([None, True]),
            buys_m5=rnd.choice([20, 21]), rug=rug,
        )
        if i % 4 == 0:  # mostly good coins, so that some pass the vote
            c = coin(**rnd.choice([{}, {"has_x": None}, {"liquidity": 29_999.0}, {"rug": rug}]))
        closed = [
            {"mint": rnd.choice(["z", MINT]) if n == 0 else "z", "pnl": r * 10, "ret": r}
            for n, r in enumerate(rnd.choices([-0.2, 0.3, 4.0], k=rnd.choice([0, 3, 210])))
        ]
        book = {
            "cash": rnd.choice([100.0, 84.0, 60.0, 15.0]), "killed": rnd.random() < 0.1,
            "closed": closed, "day": int(NOW // 86400), "day_start": 100.0,
        }
        quote = [rnd.choice([0, 0.7, 1.0, 1.5]), rnd.choice([100, 1e5])]
        cases.append({
            "now": NOW, "coin": asdict(c) | {"_": 0}, "book": book, "quote": quote,
            "wait": rnd.choice([60, 7 * 3600]), "_c": c,
        })
    payload = json.dumps([{k: v for k, v in x.items() if k != "_c"} for x in cases])
    script = SCRIPT.format(squad=(LIB / "squad.mjs").as_uri())
    run = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        input=payload, capture_output=True, text=True, timeout=60,
    )
    assert run.returncode == 0, run.stderr
    js = json.loads(run.stdout)

    hosted_only = {"VERSION", "MAX_ENRICHED_PER_CYCLE"}
    assert {k: v for k, v in js["R"].items() if k not in hosted_only} == {
        k: getattr(R, k) for k in js["R"] if k not in hosted_only
    }
    assert js["ids"] == [a.id for a in SQUAD]
    buys = 0
    for case, got in zip(cases, js["out"], strict=True):
        b = Book(**json.loads(json.dumps(case["book"])))
        v = vote(case["_c"], b, NOW)
        assert {k: x[0] for k, x in got["v"]["votes"].items()} == {
            k: x[0] for k, x in v["votes"].items()
        }
        assert (got["v"]["yes"], got["v"]["buy"]) == (v["yes"], v["buy"])
        assert got["noes"] == fast_noes(case["_c"], b, NOW)
        buys += v["buy"]
        b.buy(case["_c"], 10, 12, NOW)
        later = NOW + case["wait"]
        sold = b.update_exits({MINT: tuple(case["quote"])}, later)
        assert [t["reason"] for t in got["sold"]] == [t["reason"] for t in sold]
        b.mark(later)
        assert near(got["eq"], b.equity) and got["killed"] == b.killed
        s = stats(b)
        assert got["stats"]["verdict"] == s["verdict"]
        assert all(near(got["stats"][k], s[k]) for k in s if k != "verdict")
    assert buys  # the sample must include accepted coins
