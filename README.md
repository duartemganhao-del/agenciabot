# QuantDesk SMC – Trading bot agency

**A "virtual trading desk" that runs groups of automated bots on US stocks.** A decision layer chooses which market to trade, and five bot groups – one per symbol (NVDA, AAPL, TSLA, AMD, MSFT) – each play a specific role. The bots follow a Smart Money Concepts (SMC) strategy on the 5-minute chart: market structure shifts (MSS) and inverse fair value gaps (IFVG) during the New York regular session.

> ⚠️ Runs on an **Alpaca paper-trading (demo) account** by default. It can be pointed at a live account, but it is an educational project, not financial advice.

## Features

- **Real-time market data** from Alpaca (US equities) streamed into a FastAPI engine.
- **5-minute SMC engine** (`main.py`) that evaluates market structure per symbol and flags MSS + IFVG setups.
- **Event pipeline**: Redis Pub/Sub distributes signals and floating PnL; a WebSocket endpoint (`/ws/stream`) pushes them live to the dashboard.
- **Trading desk dashboard** (React + TypeScript): live equity, floating and realised PnL, order book, 5-minute chart with IFVG zones and the status of every bot desk.
- **Risk controls**: configurable risk per trade and maximum drawdown, saved to PostgreSQL.
- **Trade journal**: executed trades and bot configuration are stored in PostgreSQL (Drizzle ORM).
- **Authentication** with Firebase.

## Architecture

```
Alpaca market data ──► FastAPI engine (main.py) ──► Redis Pub/Sub ──► WebSocket /ws/stream ──► React dashboard
                              │                                                               │
                              └──────────────► PostgreSQL ◄──── Express API (server.ts) ◄─────┘
```

| Layer | Technology |
|---|---|
| Trading engine | Python, FastAPI, Alpaca API, asyncio |
| Messaging | Redis 7 Pub/Sub, WebSockets |
| Web app | React 19, TypeScript, Vite, Tailwind CSS, Express |
| Data | PostgreSQL 16, Drizzle ORM (`users`, `trading_bots`, `trade_executions`) |
| Auth | Firebase |
| Infrastructure | Docker Compose (PostgreSQL, Redis, FastAPI engine with healthchecks) |

## Run locally

Prerequisites: Docker, Node.js 20+, an Alpaca paper-trading account.

```bash
docker compose up -d          # PostgreSQL, Redis and the FastAPI engine
npm install
npm run dev                   # dashboard and API
```

Environment variables (in a `.env` file):

| Variable | Purpose |
|---|---|
| `ALPACA_API_KEY`, `ALPACA_SECRET_KEY` | Alpaca API keys |
| `ALPACA_PAPER` | `true` for the paper-trading (demo) account |
| `ALPACA_DATA_FEED` | Market data feed (e.g. IEX) |
| `SMC_SYMBOLS` | Symbols traded by the bots |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Database settings |
| `REDIS_URL` | Redis connection |

## Author

Duarte Ganhão – Computer Science and Engineering student at Instituto Superior Técnico (Lisbon).
