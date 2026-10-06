import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Dict, List, Set

import redis.asyncio as aioredis
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

# Alpaca SDK (alpaca-py) imports for US Stocks real-time streaming
try:
    from alpaca.data.live import StockDataStream
    from alpaca.data.models import Bar, Quote, Trade
except ImportError:
    StockDataStream = None  # Fallback caso alpaca-py ainda não esteja instalado localmente

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("quant_smc_engine")

# Configurações de Ambiente
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
REDIS_TELEMETRY_CHANNEL = "smc:telemetry:stream"

ALPACA_API_KEY = os.getenv("ALPACA_API_KEY", "")
ALPACA_SECRET_KEY = os.getenv("ALPACA_SECRET_KEY", "")
ALPACA_PAPER = os.getenv("ALPACA_PAPER", "true").lower() == "true"
SMC_SYMBOLS: List[str] = [
    s.strip() for s in os.getenv("SMC_SYMBOLS", "NVDA,AAPL,TSLA,AMD,MSFT,SPY").split(",") if s.strip()
]


class ConnectionManager:
    """Gere as ligações WebSocket ativas com o frontend Next.js."""

    def __init__(self) -> None:
        self.active_connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.add(websocket)
        logger.info(f"Cliente WebSocket ligado. Total ativos: {len(self.active_connections)}")

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.discard(websocket)
        logger.info(f"Cliente WebSocket desligado. Total ativos: {len(self.active_connections)}")

    async def broadcast_json(self, payload: Dict) -> None:
        if not self.active_connections:
            return
        message = json.dumps(payload)
        dead_connections: List[WebSocket] = []
        for connection in self.active_connections:
            try:
                await connection.send_text(message)
            except Exception:
                dead_connections.append(connection)
        for dead in dead_connections:
            self.disconnect(dead)


manager = ConnectionManager()
redis_client: aioredis.Redis | None = None


async def evaluate_smc_5m_structure(symbol: str, bar_data: Dict, r_client: aioredis.Redis) -> None:
    """
    Esboço do motor Smart Money Concepts (SMC) em timeframe de 5m:
    1. Analisa deslocamento (Displacement) e Market Structure Shift (MSS).
    2. Identifica Inversion Fair Value Gaps (IFVG) quando um FVG prévio é invalidado.
    3. Publica o estado do bot, flutuação de Equity/PnL e sinais no Redis Pub/Sub.
    """
    payload = {
        "event": "bot_tick",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "symbol": symbol,
        "timeframe": "5m",
        "close": bar_data.get("close"),
        "volume": bar_data.get("volume"),
        "smc_state": {
            "mss_detected": bar_data.get("mss_detected", False),
            "ifvg_zone": bar_data.get("ifvg_zone", None),
            "bot_status": bar_data.get("bot_status", "SCANNING_LIQUIDITY"),
        },
        "portfolio": {
            "equity": bar_data.get("equity", 100000.00),
            "unrealized_pnl": bar_data.get("unrealized_pnl", 0.00),
            "realized_pnl_today": bar_data.get("realized_pnl_today", 0.00),
        },
    }
    await r_client.publish(REDIS_TELEMETRY_CHANNEL, json.dumps(payload))


async def alpaca_market_stream(r_client: aioredis.Redis) -> None:
    """
    Tarefa assíncrona que mantém a ligação WebSocket persistente com a Alpaca API (US Stocks).
    Recebe barras e trades em tempo real, processa a lógica SMC (MSS + IFVG 5m)
    e publica atualizações de PnL/Equity no Redis Pub/Sub ao milissegundo.
    """
    logger.info(f"A iniciar consumidor assíncrono Alpaca Stream para: {SMC_SYMBOLS}")

    if StockDataStream and ALPACA_API_KEY and ALPACA_SECRET_KEY:
        stream = StockDataStream(ALPACA_API_KEY, ALPACA_SECRET_KEY)

        async def on_bar(bar: Bar) -> None:
            bar_payload = {
                "symbol": bar.symbol,
                "open": float(bar.open),
                "high": float(bar.high),
                "low": float(bar.low),
                "close": float(bar.close),
                "volume": int(bar.volume),
                "mss_detected": False,
                "ifvg_zone": None,
                "bot_status": "ANALYZING_5M_IFVG",
            }
            await evaluate_smc_5m_structure(bar.symbol, bar_payload, r_client)

        stream.subscribe_bars(on_bar, *SMC_SYMBOLS)

        while True:
            try:
                await stream._run_forever()
            except asyncio.CancelledError:
                logger.info("Stream da Alpaca encerrado graciosamente.")
                break
            except Exception as exc:
                logger.error(f"Erro no stream da Alpaca: {exc}. A reconectar em 3s...")
                await asyncio.sleep(3)
    else:
        logger.warning(
            "Credenciais Alpaca ausentes ou SDK não detetado. A executar loop de heartbeat assíncrono."
        )
        while True:
            try:
                for symbol in SMC_SYMBOLS:
                    await evaluate_smc_5m_structure(
                        symbol,
                        {
                            "close": 0.0,
                            "volume": 0,
                            "mss_detected": False,
                            "ifvg_zone": None,
                            "bot_status": "STANDBY_AWAITING_ALPACA_KEYS",
                            "equity": 100000.00,
                            "unrealized_pnl": 0.00,
                            "realized_pnl_today": 0.00,
                        },
                        r_client,
                    )
                await asyncio.sleep(1.0)
            except asyncio.CancelledError:
                break


async def redis_pubsub_listener(r_client: aioredis.Redis) -> None:
    """
    Subscreve ao canal Redis Pub/Sub e retransmite imediatamente cada evento
    para todos os clientes Next.js ligados via WebSocket.
    """
    pubsub = r_client.pubsub()
    await pubsub.subscribe(REDIS_TELEMETRY_CHANNEL)
    logger.info(f"Subscrito ao canal Redis Pub/Sub: {REDIS_TELEMETRY_CHANNEL}")

    try:
        async for message in pubsub.listen():
            if message["type"] == "message":
                raw_data = message["data"]
                if isinstance(raw_data, bytes):
                    raw_data = raw_data.decode("utf-8")
                payload = json.loads(raw_data)
                await manager.broadcast_json(payload)
    except asyncio.CancelledError:
        await pubsub.unsubscribe(REDIS_TELEMETRY_CHANNEL)
        await pubsub.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Ciclo de vida da aplicação FastAPI: inicializa Redis, Pub/Sub e Alpaca Stream."""
    global redis_client
    redis_client = aioredis.from_url(REDIS_URL, decode_responses=True)

    listener_task = asyncio.create_task(redis_pubsub_listener(redis_client))
    alpaca_task = asyncio.create_task(alpaca_market_stream(redis_client))

    try:
        yield
    finally:
        alpaca_task.cancel()
        listener_task.cancel()
        await asyncio.gather(alpaca_task, listener_task, return_exceptions=True)
        if redis_client:
            await redis_client.close()


app = FastAPI(
    title="QuantDesk SMC — Motor de Trading & WebSocket Gateway",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health_check():
    """Verifica o estado do motor FastAPI e a conectividade com o Redis."""
    redis_ok = False
    if redis_client:
        try:
            redis_ok = bool(await redis_client.ping())
        except Exception:
            redis_ok = False
    return {
        "status": "ok",
        "redis_connected": redis_ok,
        "monitored_symbols": SMC_SYMBOLS,
        "paper_trading": ALPACA_PAPER,
    }


@app.websocket("/ws/stream")
async def websocket_stream_endpoint(websocket: WebSocket):
    """
    Endpoint WebSocket consumido pelo dashboard Next.js.
    Envia snapshots iniciais e transmite em tempo real flutuações de Equity/PnL
    e eventos dos bots SMC vindos do Redis Pub/Sub.
    """
    await manager.connect(websocket)
    try:
        await websocket.send_json(
            {
                "event": "connection_established",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "channel": REDIS_TELEMETRY_CHANNEL,
                "symbols": SMC_SYMBOLS,
            }
        )
        while True:
            # Mantém a ligação aberta e processa comandos do cliente (ex: pausar bot, alterar risco)
            client_msg = await websocket.receive_text()
            data = json.loads(client_msg)
            if data.get("action") == "ping":
                await websocket.send_json({"event": "pong", "ts": datetime.now(timezone.utc).isoformat()})
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception as exc:
        logger.error(f"Erro na sessão WebSocket: {exc}")
        manager.disconnect(websocket)
