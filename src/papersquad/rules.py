"""Frozen rules. Written before the first trade: changing one means starting a new run."""

VERSION = "v1"

START_CASH = 100.0
VOTES_NEEDED = 10
AGENTS = 12

# Costs, per side
DEX_FEE = 0.01  # pool and router fee
LATENCY = 0.005  # price moves against us before the fill
NETWORK_FEE = 0.10  # USD, priority fee included

# Size and risk
POSITION_FRACTION = 0.10
MIN_POSITION = 2.0
MAX_IMPACT = 0.01
MAX_ROUND_TRIP_COST = 0.08
MAX_OPEN = 5
DAILY_LOSS_LIMIT = 0.15
KILL_DRAWDOWN = 0.40

# Exits
TAKE_PROFIT = 0.40
STOP_LOSS = -0.20
MAX_HOLD_S = 6 * 3600
DEAD_LIQUIDITY = 1_000.0
MISSING_WRITE_OFF_S = 30 * 60

# Scanning
MAX_ENRICHED_PER_CYCLE = 4
REVOTE_AFTER_S = 15 * 60

# Verdict, only after MIN_TRADES closed trades
MIN_TRADES = 200
MIN_PROFIT_FACTOR = 1.2
MIN_T_STAT = 2.0
