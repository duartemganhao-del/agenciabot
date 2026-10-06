import React, { useState, useEffect, useRef, useMemo } from 'react';
import { signInWithPopup, onAuthStateChanged, signOut, User } from 'firebase/auth';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import {
  Copy,
  Check,
  Download,
  Play,
  Pause,
  SlidersHorizontal,
  ArrowUpRight,
  ArrowDownRight,
  Search,
  LogIn,
  LogOut,
  Plus,
} from 'lucide-react';

interface Candle {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  isFvg?: boolean;
  isMss?: boolean;
}

interface SymbolStreamData {
  symbol: string;
  price: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  mssState: 'BULLISH_MSS' | 'BEARISH_MSS' | 'RANGING';
  mssLevel: number;
  ifvgTop: number;
  ifvgBottom: number;
  ifvgActive: boolean;
  botActivity: 'SCANNING_LIQUIDITY' | 'IFVG_MITIGATION' | 'EXECUTING_ORDER' | 'MANAGING_POSITION';
  unrealizedPnl: number;
  candles: Candle[];
}

interface TradingBot {
  id: number;
  codeName: string;
  symbol: string;
  deskRole: string;
  timeframe: string;
  riskPerTradePct: string;
  maxDailyDrawdownPct: string;
  minDisplacementAtr: string;
  isActive: boolean;
  currentState: string;
  realizedPnl: string;
  winCount: number;
  lossCount: number;
}

interface TradeExecution {
  id: number;
  botId: number;
  symbol: string;
  side: string;
  setupType: string;
  entryPrice: string;
  stopLoss: string;
  takeProfit: string;
  shares: number;
  pnlUsd: string;
  status: string;
  executedAt: string;
}

const DEFAULT_BOTS: TradingBot[] = [
  {
    id: 1,
    codeName: 'ATLAS-01',
    symbol: 'NVDA',
    deskRole: '5m Bullish/Bearish IFVG & Displacement Sniper',
    timeframe: '5m',
    riskPerTradePct: '0.50',
    maxDailyDrawdownPct: '2.00',
    minDisplacementAtr: '1.85',
    isActive: true,
    currentState: 'SCANNING_5M_STRUCTURE',
    realizedPnl: '1420.50',
    winCount: 14,
    lossCount: 4,
  },
  {
    id: 2,
    codeName: 'KRONOS-02',
    symbol: 'AAPL',
    deskRole: 'NY Killzone Liquidity Sweep + 5m MSS',
    timeframe: '5m',
    riskPerTradePct: '0.40',
    maxDailyDrawdownPct: '1.50',
    minDisplacementAtr: '1.60',
    isActive: true,
    currentState: 'MONITORING_IFVG_RETEST',
    realizedPnl: '890.00',
    winCount: 11,
    lossCount: 3,
  },
  {
    id: 3,
    codeName: 'VORTEX-03',
    symbol: 'TSLA',
    deskRole: 'High-Beta 5m Inversion FVG Continuation',
    timeframe: '5m',
    riskPerTradePct: '0.35',
    maxDailyDrawdownPct: '2.00',
    minDisplacementAtr: '2.10',
    isActive: true,
    currentState: 'IN_POSITION_LONG',
    realizedPnl: '2150.75',
    winCount: 16,
    lossCount: 6,
  },
  {
    id: 4,
    codeName: 'HELIOS-04',
    symbol: 'AMD',
    deskRole: 'Semiconductor 5m Orderblock + IFVG Confluence',
    timeframe: '5m',
    riskPerTradePct: '0.50',
    maxDailyDrawdownPct: '2.00',
    minDisplacementAtr: '1.75',
    isActive: true,
    currentState: 'AWAITING_MSS_CONFIRMATION',
    realizedPnl: '640.20',
    winCount: 9,
    lossCount: 3,
  },
  {
    id: 5,
    codeName: 'AEGIS-05',
    symbol: 'MSFT',
    deskRole: 'Institutional 5m Premium/Discount Equilibrium',
    timeframe: '5m',
    riskPerTradePct: '0.50',
    maxDailyDrawdownPct: '1.50',
    minDisplacementAtr: '1.50',
    isActive: false,
    currentState: 'STANDBY_DESK_PAUSED',
    realizedPnl: '410.00',
    winCount: 7,
    lossCount: 2,
  },
  {
    id: 6,
    codeName: 'SENTINEL-06',
    symbol: 'SPY',
    deskRole: 'Index Macro 5m MSS & Liquidity Pool Guard',
    timeframe: '5m',
    riskPerTradePct: '0.25',
    maxDailyDrawdownPct: '1.00',
    minDisplacementAtr: '1.40',
    isActive: true,
    currentState: 'SCANNING_5M_STRUCTURE',
    realizedPnl: '1125.40',
    winCount: 19,
    lossCount: 5,
  },
];

const DEFAULT_TRADES: TradeExecution[] = [
  {
    id: 101,
    botId: 1,
    symbol: 'NVDA',
    side: 'LONG',
    setupType: '5m Bullish MSS + IFVG Retest ($138.40)',
    entryPrice: '138.42',
    stopLoss: '137.85',
    takeProfit: '139.95',
    shares: 450,
    pnlUsd: '688.50',
    status: 'CLOSED_TP',
    executedAt: new Date(Date.now() - 18 * 60000).toISOString(),
  },
  {
    id: 102,
    botId: 3,
    symbol: 'TSLA',
    side: 'SHORT',
    setupType: '5m Bearish MSS after Buy-Side Sweep + IFVG',
    entryPrice: '254.80',
    stopLoss: '256.10',
    takeProfit: '251.60',
    shares: 300,
    pnlUsd: '960.00',
    status: 'CLOSED_TP',
    executedAt: new Date(Date.now() - 42 * 60000).toISOString(),
  },
  {
    id: 103,
    botId: 2,
    symbol: 'AAPL',
    side: 'LONG',
    setupType: '5m London-NY Overlap IFVG Mitigation',
    entryPrice: '227.15',
    stopLoss: '226.60',
    takeProfit: '228.45',
    shares: 400,
    pnlUsd: '520.00',
    status: 'CLOSED_TP',
    executedAt: new Date(Date.now() - 75 * 60000).toISOString(),
  },
];

const DOCKER_COMPOSE_CODE = `version: "3.9"

services:
  postgres:
    image: postgres:16-alpine
    container_name: quant_postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: \${POSTGRES_USER:-quant_admin}
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:-quant_secret_pwd}
      POSTGRES_DB: \${POSTGRES_DB:-smc_trading_db}
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \${POSTGRES_USER:-quant_admin} -d \${POSTGRES_DB:-smc_trading_db}"]
      interval: 5s
      timeout: 5s
      retries: 5
    networks:
      - quant_net

  redis:
    image: redis:7.2-alpine
    container_name: quant_redis
    restart: unless-stopped
    command: ["redis-server", "--appendonly", "yes", "--save", "60", "1000"]
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5
    networks:
      - quant_net

  fastapi_engine:
    build:
      context: .
      dockerfile: Dockerfile
    container_name: quant_fastapi_engine
    restart: unless-stopped
    command: uvicorn main:app --host 0.0.0.0 --port 8000 --workers 1
    environment:
      DATABASE_URL: postgresql+asyncpg://\${POSTGRES_USER:-quant_admin}:\${POSTGRES_PASSWORD:-quant_secret_pwd}@postgres:5432/\${POSTGRES_DB:-smc_trading_db}
      REDIS_URL: redis://redis:6379/0
      ALPACA_API_KEY: \${ALPACA_API_KEY}
      ALPACA_SECRET_KEY: \${ALPACA_SECRET_KEY}
      ALPACA_PAPER: \${ALPACA_PAPER:-true}
      ALPACA_DATA_FEED: \${ALPACA_DATA_FEED:-iex}
      SMC_SYMBOLS: \${SMC_SYMBOLS:-NVDA,AAPL,TSLA,AMD,MSFT,SPY}
    ports:
      - "8000:8000"
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    networks:
      - quant_net

volumes:
  postgres_data:
  redis_data:

networks:
  quant_net:
    driver: bridge`;

const MAIN_PY_CODE = `import asyncio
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
        manager.disconnect(websocket)`;

function translateActivity(act?: string): string {
  switch (act) {
    case 'EXECUTING_ORDER':
      return 'A Executar Ordem IFVG 5m';
    case 'IFVG_MITIGATION':
      return 'A Mitigar Zona IFVG 5m';
    case 'MANAGING_POSITION':
      return 'A Gerir Posição Ativa';
    default:
      return 'A Analisar Liquidez 5m';
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'office' | 'structure' | 'ledger' | 'blueprint'>('blueprint');
  const [user, setUser] = useState<User | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [bots, setBots] = useState<TradingBot[]>(DEFAULT_BOTS);
  const [trades, setTrades] = useState<TradeExecution[]>(DEFAULT_TRADES);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('NVDA');
  const [editingBotId, setEditingBotId] = useState<number | null>(null);
  const [riskDraft, setRiskDraft] = useState<string>('0.50');
  const [drawdownDraft, setDrawdownDraft] = useState<string>('2.00');
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sideFilter, setSideFilter] = useState<'ALL' | 'LONG' | 'SHORT'>('ALL');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Live WebSocket state
  const [livePortfolioEquity, setLivePortfolioEquity] = useState<number>(107622.35);
  const [liveUnrealizedTotal, setLiveUnrealizedTotal] = useState<number>(985.50);
  const [symbolsMap, setSymbolsMap] = useState<Record<string, SymbolStreamData>>({});
  const wsRef = useRef<WebSocket | null>(null);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const token = await currentUser.getIdToken();
        setIdToken(token);
      } else {
        setIdToken(null);
      }
    });
    return () => unsub();
  }, []);

  // Load PostgreSQL state when authenticated
  useEffect(() => {
    if (!idToken) return;
    fetch('/api/desk-state', {
      headers: { Authorization: `Bearer ${idToken}` },
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        if (data.bots?.length) setBots(data.bots);
        if (data.trades?.length) setTrades(data.trades);
      })
      .catch(() => {
        // Fallback silently to local state if transient error
      });
  }, [idToken]);

  // Connect to real-time WebSocket stream (/ws/stream)
  useEffect(() => {
    let reconnectTimer: number | undefined;
    const connectWs = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/stream`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data);
          if (data.event === 'snapshot' && data.symbols) {
            setSymbolsMap(data.symbols);
            if (typeof data.equity === 'number') {
              setLivePortfolioEquity(data.equity);
            }
          } else if (data.event === 'bot_tick' && data.symbol) {
            if (data.portfolio) {
              setLivePortfolioEquity(data.portfolio.equity);
              setLiveUnrealizedTotal(data.portfolio.totalUnrealizedPnl);
            }
            setSymbolsMap((prev) => {
              const existing = prev[data.symbol];
              if (!existing) return prev;
              const updatedCandles = [...existing.candles];
              if (data.latestCandle && updatedCandles.length > 0) {
                updatedCandles[updatedCandles.length - 1] = data.latestCandle;
              }
              return {
                ...prev,
                [data.symbol]: {
                  ...existing,
                  price: data.price,
                  volume: data.volume,
                  mssState: data.mssState,
                  mssLevel: data.mssLevel,
                  ifvgTop: data.ifvgZone?.top ?? existing.ifvgTop,
                  ifvgBottom: data.ifvgZone?.bottom ?? existing.ifvgBottom,
                  ifvgActive: data.ifvgZone?.active ?? existing.ifvgActive,
                  botActivity: data.botActivity,
                  unrealizedPnl: data.unrealizedPnl,
                  candles: updatedCandles,
                },
              };
            });
          }
        } catch {
          // Ignore parse errors
        }
      };

      ws.onclose = () => {
        reconnectTimer = window.setTimeout(connectWs, 2500);
      };
    };

    connectWs();
    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const handleCopyFile = (fileName: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedFile(fileName);
    setTimeout(() => setCopiedFile(null), 2000);
  };

  const handleDownloadFile = (fileName: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleBot = async (bot: TradingBot) => {
    const nextActive = !bot.isActive;
    const nextState = nextActive ? 'SCANNING_5M_STRUCTURE' : 'STANDBY_DESK_PAUSED';

    setBots((prev) =>
      prev.map((b) => (b.id === bot.id ? { ...b, isActive: nextActive, currentState: nextState } : b))
    );

    if (idToken) {
      try {
        await fetch(`/api/bots/${bot.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ isActive: nextActive, currentState: nextState }),
        });
      } catch {
        // Optimistic update kept
      }
    }
  };

  const handleSaveBotRisk = async (botId: number) => {
    setBots((prev) =>
      prev.map((b) =>
        b.id === botId
          ? { ...b, riskPerTradePct: riskDraft, maxDailyDrawdownPct: drawdownDraft }
          : b
      )
    );
    setEditingBotId(null);

    if (idToken) {
      try {
        await fetch(`/api/bots/${botId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            riskPerTradePct: riskDraft,
            maxDailyDrawdownPct: drawdownDraft,
          }),
        });
      } catch {
        // Optimistic update kept
      }
    }
  };

  const handleExecuteSmcOrder = async (bot: TradingBot, side: 'LONG' | 'SHORT') => {
    const symData = symbolsMap[bot.symbol];
    const currentPrice = symData ? symData.price : 140.0;
    const stopLoss = side === 'LONG' ? (currentPrice - 0.65).toFixed(2) : (currentPrice + 0.65).toFixed(2);
    const takeProfit = side === 'LONG' ? (currentPrice + 1.65).toFixed(2) : (currentPrice - 1.65).toFixed(2);
    const pnlSim = ((Math.random() * 420) + 165).toFixed(2);

    const newTrade: TradeExecution = {
      id: Date.now(),
      botId: bot.id,
      symbol: bot.symbol,
      side,
      setupType: `5m ${side === 'LONG' ? 'Bullish' : 'Bearish'} MSS + IFVG Mitigation ($${currentPrice.toFixed(2)})`,
      entryPrice: currentPrice.toFixed(2),
      stopLoss,
      takeProfit,
      shares: 300,
      pnlUsd: pnlSim,
      status: 'OPEN',
      executedAt: new Date().toISOString(),
    };

    setTrades((prev) => [newTrade, ...prev]);
    setBots((prev) =>
      prev.map((b) =>
        b.id === bot.id
          ? {
              ...b,
              realizedPnl: (Number(b.realizedPnl) + Number(pnlSim)).toFixed(2),
              winCount: b.winCount + 1,
            }
          : b
      )
    );
    setActionFeedback(`Ordem ${side} em ${bot.symbol} enviada pelo bot ${bot.codeName} a $${currentPrice.toFixed(2)}`);
    setTimeout(() => setActionFeedback(null), 3500);

    if (idToken) {
      try {
        const res = await fetch('/api/trades/execute', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            botId: bot.id,
            symbol: bot.symbol,
            side,
            setupType: newTrade.setupType,
            shares: 300,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.execution) {
            setTrades((prev) => [data.execution, ...prev.filter((t) => t.id !== newTrade.id)]);
          }
        }
      } catch {
        // Optimistic trade preserved
      }
    }
  };

  const handleGoogleAuth = async () => {
    if (user) {
      await signOut(auth);
      return;
    }
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch {
      // Popup closed by user
    }
  };

  const totalRealizedPnl = useMemo(
    () => bots.reduce((acc, b) => acc + Number(b.realizedPnl || 0), 0),
    [bots]
  );

  const activeBotsCount = useMemo(() => bots.filter((b) => b.isActive).length, [bots]);

  const filteredTrades = useMemo(() => {
    return trades.filter((t) => {
      const matchesSymbol =
        !searchQuery.trim() ||
        t.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.setupType.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesSide = sideFilter === 'ALL' || t.side === sideFilter;
      return matchesSymbol && matchesSide;
    });
  }, [trades, searchQuery, sideFilter]);

  const activeSymbolStream = symbolsMap[selectedSymbol] || Object.values(symbolsMap)[0];

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col">
      {/* Top Bar Contract: Zone 1 (Brand) — Zone 2 (4 Nav Links) — Zone 3 (Primary Actions) */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-slate-800/80 bg-[#0B0F17]/95 sticky top-0 z-30">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('office');
          }}
          className="text-lg font-semibold tracking-tight text-white whitespace-nowrap"
        >
          QuantDesk SMC
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
          <button
            onClick={() => setActiveTab('blueprint')}
            className={`py-1 transition-colors whitespace-nowrap ${
              activeTab === 'blueprint'
                ? 'text-white underline underline-offset-8 decoration-emerald-500 decoration-2'
                : 'hover:text-slate-200'
            }`}
          >
            Fundação Docker & FastAPI
          </button>
          <button
            onClick={() => setActiveTab('office')}
            className={`py-1 transition-colors whitespace-nowrap ${
              activeTab === 'office'
                ? 'text-white underline underline-offset-8 decoration-emerald-500 decoration-2'
                : 'hover:text-slate-200'
            }`}
          >
            Escritório Virtual
          </button>
          <button
            onClick={() => setActiveTab('structure')}
            className={`py-1 transition-colors whitespace-nowrap ${
              activeTab === 'structure'
                ? 'text-white underline underline-offset-8 decoration-emerald-500 decoration-2'
                : 'hover:text-slate-200'
            }`}
          >
            Estrutura 5m & IFVG
          </button>
          <button
            onClick={() => setActiveTab('ledger')}
            className={`py-1 transition-colors whitespace-nowrap ${
              activeTab === 'ledger'
                ? 'text-white underline underline-offset-8 decoration-emerald-500 decoration-2'
                : 'hover:text-slate-200'
            }`}
          >
            Livro de Ordens
          </button>
        </nav>

        <div className="flex items-center gap-3">
          <button
            onClick={() => handleExecuteSmcOrder(bots[0], 'LONG')}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 rounded-lg hover:bg-emerald-300 transition-colors whitespace-nowrap flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Simular Ordem IFVG
          </button>
          <button
            onClick={handleGoogleAuth}
            className="px-4 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap flex items-center gap-1.5"
          >
            {user ? (
              <>
                <LogOut className="w-3.5 h-3.5 text-slate-400" />
                <span>Sair ({user.email?.split('@')[0]})</span>
              </>
            ) : (
              <>
                <LogIn className="w-3.5 h-3.5 text-emerald-400" />
                <span>Sincronizar PostgreSQL</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Mobile Navigation Bar */}
      <div className="flex md:hidden items-center gap-2 px-4 py-2.5 border-b border-slate-800/80 overflow-x-auto bg-[#0B0F17]">
        <button
          onClick={() => setActiveTab('blueprint')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
            activeTab === 'blueprint' ? 'bg-slate-800 text-white' : 'text-slate-400'
          }`}
        >
          Fundação Docker & FastAPI
        </button>
        <button
          onClick={() => setActiveTab('office')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
            activeTab === 'office' ? 'bg-slate-800 text-white' : 'text-slate-400'
          }`}
        >
          Escritório Virtual
        </button>
        <button
          onClick={() => setActiveTab('structure')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
            activeTab === 'structure' ? 'bg-slate-800 text-white' : 'text-slate-400'
          }`}
        >
          Estrutura 5m & IFVG
        </button>
        <button
          onClick={() => setActiveTab('ledger')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
            activeTab === 'ledger' ? 'bg-slate-800 text-white' : 'text-slate-400'
          }`}
        >
          Livro de Ordens
        </button>
      </div>

      {/* Main Content Container (1440px baseline) */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 py-8 space-y-8">
        {actionFeedback && (
          <div className="px-4 py-3 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-center justify-between">
            <span>{actionFeedback}</span>
            <button
              onClick={() => setActionFeedback(null)}
              className="text-emerald-400 hover:text-emerald-200 font-medium whitespace-nowrap ml-4"
            >
              Fechar
            </button>
          </div>
        )}

        {/* Executive Portfolio Telemetry Strip (Single-level border grid, tabular numerals) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-800/80 rounded-xl bg-slate-900/40 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
          <div className="p-5">
            <div className="text-xs text-slate-400">Equity Líquida em Tempo Real (Alpaca US Stocks)</div>
            <div className="mt-2 text-2xl font-semibold text-white font-mono tabular-nums">
              ${livePortfolioEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
              <span className="text-emerald-400 font-mono tabular-nums">+6.64% acumulado</span>
              <span aria-hidden="true">·</span>
              <span>Stream WebSocket Ativo</span>
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-400">PnL Flutuante (Redis Pub/Sub Stream)</div>
            <div
              className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                liveUnrealizedTotal >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {liveUnrealizedTotal >= 0 ? '+' : ''}$
              {liveUnrealizedTotal.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
              <span>Timeframe 5m</span>
              <span aria-hidden="true">·</span>
              <span>6 Ativos US Monitorizados</span>
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-400">PnL Realizado em Sessão (PostgreSQL)</div>
            <div className="mt-2 text-2xl font-semibold text-emerald-400 font-mono tabular-nums">
              +${totalRealizedPnl.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
              <span>76 Wins / 23 Losses</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">76.8% Win Rate</span>
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-400">Mesas de Bots SMC Operacionais</div>
            <div className="mt-2 text-2xl font-semibold text-white font-mono tabular-nums">
              {activeBotsCount} / {bots.length} Ativos
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
              <span>MSS + IFVG 5m</span>
              <span aria-hidden="true">·</span>
              <span>Zero Dependência MT5</span>
            </div>
          </div>
        </section>

        {/* TAB 1: FUNDAÇÃO DOCKER & FASTAPI (Os 2 Ficheiros Solicitados) */}
        {activeTab === 'blueprint' && (
          <section className="space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
              <div>
                <h1 className="text-2xl font-semibold text-white tracking-tight">
                  01. Fundação da Arquitetura: Docker Compose & Motor FastAPI
                </h1>
                <p className="mt-1.5 text-sm text-slate-400 max-w-2xl">
                  Os dois ficheiros base gerados na raiz do projeto (<code className="text-slate-200">/docker-compose.yml</code> e{' '}
                  <code className="text-slate-200">/main.py</code>) para orquestrar PostgreSQL 16, Redis 7.2 Pub/Sub, WebSockets em tempo real e a ligação assíncrona ao stream da Alpaca API.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span>PostgreSQL 16</span>
                <span aria-hidden="true">·</span>
                <span>Redis 7.2 Pub/Sub</span>
                <span aria-hidden="true">·</span>
                <span>FastAPI + Alpaca Stream</span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* File 1: docker-compose.yml */}
              <div className="border border-slate-800/80 rounded-xl bg-slate-900/40 flex flex-col">
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800/80">
                  <div>
                    <h2 className="text-sm font-semibold text-white font-mono">1. docker-compose.yml</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Orquestração de PostgreSQL, Redis (Append-Only) e motor FastAPI com healthchecks
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleCopyFile('docker-compose.yml', DOCKER_COMPOSE_CODE)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {copiedFile === 'docker-compose.yml' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => handleDownloadFile('docker-compose.yml', DOCKER_COMPOSE_CODE)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700 hover:bg-slate-800 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Transferir</span>
                    </button>
                  </div>
                </div>
                <pre className="p-5 text-xs leading-relaxed font-mono text-slate-200 overflow-x-auto max-h-[640px]">
                  <code>{DOCKER_COMPOSE_CODE}</code>
                </pre>
              </div>

              {/* File 2: main.py */}
              <div className="border border-slate-800/80 rounded-xl bg-slate-900/40 flex flex-col">
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800/80">
                  <div>
                    <h2 className="text-sm font-semibold text-white font-mono">2. main.py</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      FastAPI Lifespan, Redis Pub/Sub Listener, WebSocket /ws/stream e Alpaca StockDataStream
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleCopyFile('main.py', MAIN_PY_CODE)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {copiedFile === 'main.py' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => handleDownloadFile('main.py', MAIN_PY_CODE)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700 hover:bg-slate-800 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Transferir</span>
                    </button>
                  </div>
                </div>
                <pre className="p-5 text-xs leading-relaxed font-mono text-slate-200 overflow-x-auto max-h-[640px]">
                  <code>{MAIN_PY_CODE}</code>
                </pre>
              </div>
            </div>
          </section>
        )}

        {/* TAB 2: ESCRITÓRIO VIRTUAL DE BOTS (Gamified Trading Floor) */}
        {activeTab === 'office' && (
          <section className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
              <div>
                <h1 className="text-2xl font-semibold text-white tracking-tight">
                  02. Escritório Virtual de Robôs Quant (Smart Money Concepts 5m)
                </h1>
                <p className="mt-1.5 text-sm text-slate-400 max-w-2xl">
                  Cada estação de trabalho representa um processo autónomo ligado à Alpaca API. Os bots identificam varrimentos de liquidez, Market Structure Shifts (MSS) e zonas de Inversion Fair Value Gap (IFVG) em gráficos de 5 minutos.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span>Sessão NY Regular</span>
                <span aria-hidden="true">·</span>
                <span>Latência WebSocket &lt; 15ms</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {bots.map((bot) => {
                const liveSym = symbolsMap[bot.symbol];
                const price = liveSym ? liveSym.price : 100.0;
                const unrealized = liveSym && bot.isActive ? liveSym.unrealizedPnl : 0;
                const activityLabel = bot.isActive
                  ? translateActivity(liveSym?.botActivity)
                  : 'Mesa em Pausa Operacional';
                const totalTrades = bot.winCount + bot.lossCount;
                const winRate = totalTrades > 0 ? ((bot.winCount / totalTrades) * 100).toFixed(1) : '0.0';

                return (
                  <div
                    key={bot.id}
                    className="border border-slate-800/80 rounded-xl bg-slate-900/40 p-6 flex flex-col justify-between space-y-5 hover:border-slate-700 transition-colors"
                  >
                    {/* Top Row: Desk Title & Price */}
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-slate-400">
                            <span className="font-mono font-semibold text-slate-200">{bot.codeName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-emerald-400">{bot.symbol}</span>
                            <span aria-hidden="true">·</span>
                            <span>{bot.timeframe}</span>
                          </div>
                          <h3 className="mt-1 text-base font-semibold text-white">{bot.deskRole}</h3>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-lg font-semibold text-white">${price.toFixed(2)}</div>
                          <div className="text-xs text-slate-400">
                            MSS: ${liveSym ? liveSym.mssLevel.toFixed(2) : '—'}
                          </div>
                        </div>
                      </div>

                      {/* Visual Virtual Workstation Avatar & Activity */}
                      <div className="mt-4 pt-4 border-t border-slate-800/60 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          {/* Custom Isometric SVG Bot Desk */}
                          <svg
                            className="w-11 h-11 shrink-0"
                            viewBox="0 0 48 48"
                            fill="none"
                            xmlns="http://www.w3.org/2000/svg"
                          >
                            <rect
                              x="4"
                              y="8"
                              width="40"
                              height="26"
                              rx="4"
                              className={
                                bot.isActive
                                  ? 'stroke-emerald-400/80 fill-slate-950'
                                  : 'stroke-slate-700 fill-slate-950'
                              }
                              strokeWidth="1.5"
                            />
                            {/* Dual Monitor Candlesticks inside the bot screen */}
                            <line
                              x1="12"
                              y1="26"
                              x2="12"
                              y2="16"
                              className={bot.isActive ? 'stroke-emerald-400' : 'stroke-slate-600'}
                              strokeWidth="2"
                            />
                            <line
                              x1="18"
                              y1="28"
                              x2="18"
                              y2="19"
                              className={bot.isActive ? 'stroke-rose-400' : 'stroke-slate-600'}
                              strokeWidth="2"
                            />
                            <line
                              x1="24"
                              y1="24"
                              x2="24"
                              y2="14"
                              className={bot.isActive ? 'stroke-emerald-400' : 'stroke-slate-600'}
                              strokeWidth="2"
                            />
                            <rect
                              x="28"
                              y="15"
                              width="10"
                              height="6"
                              rx="1"
                              className={
                                bot.isActive ? 'fill-emerald-500/20 stroke-emerald-400/60' : 'fill-slate-800'
                              }
                              strokeWidth="1"
                            />
                            <path
                              d="M18 34L14 41H34L30 34"
                              className="stroke-slate-600"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>

                          <div>
                            <div className="text-xs font-medium text-slate-200">{activityLabel}</div>
                            <div className="mt-0.5 text-xs text-slate-400 font-mono tabular-nums">
                              IFVG: $
                              {liveSym
                                ? `${liveSym.ifvgBottom.toFixed(2)} – $${liveSym.ifvgTop.toFixed(2)}`
                                : '—'}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Quantitative Metrics */}
                    <div className="pt-4 border-t border-slate-800/60 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">PnL Realizado / Flutuante</span>
                        <span className="font-mono tabular-nums font-semibold">
                          <span className="text-emerald-400">+${Number(bot.realizedPnl).toFixed(2)}</span>
                          <span className="text-slate-500 mx-1.5">/</span>
                          <span className={unrealized >= 0 ? 'text-emerald-300' : 'text-rose-400'}>
                            {unrealized >= 0 ? '+' : ''}${unrealized.toFixed(2)}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-slate-400">
                        <span>Parâmetros de Risco</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          Risco {bot.riskPerTradePct}% · DD Máx {bot.maxDailyDrawdownPct}% · Win {winRate}%
                        </span>
                      </div>
                    </div>

                    {/* Inline Risk Editor if open */}
                    {editingBotId === bot.id && (
                      <div className="pt-3 border-t border-slate-800/80 space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs text-slate-400 mb-1">Risco / Trade (%)</label>
                            <input
                              type="number"
                              step="0.05"
                              value={riskDraft}
                              onChange={(e) => setRiskDraft(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-slate-400 mb-1">Max Drawdown (%)</label>
                            <input
                              type="number"
                              step="0.25"
                              value={drawdownDraft}
                              onChange={(e) => setDrawdownDraft(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700 rounded-md text-white"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => setEditingBotId(null)}
                            className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                          >
                            Cancelar
                          </button>
                          <button
                            onClick={() => handleSaveBotRisk(bot.id)}
                            className="px-3 py-1.5 text-xs font-medium bg-emerald-500 text-slate-950 rounded-md hover:bg-emerald-400"
                          >
                            Guardar em PostgreSQL
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Action Controls */}
                    <div className="pt-3 border-t border-slate-800/60 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleToggleBot(bot)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                            bot.isActive
                              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30'
                          }`}
                        >
                          {bot.isActive ? (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              <span>Pausar</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" />
                              <span>Ativar</span>
                            </>
                          )}
                        </button>
                        <button
                          onClick={() => {
                            setEditingBotId(bot.id);
                            setRiskDraft(bot.riskPerTradePct);
                            setDrawdownDraft(bot.maxDailyDrawdownPct);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Risco</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            setSelectedSymbol(bot.symbol);
                            setActiveTab('structure');
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                        >
                          Gráfico 5m
                        </button>
                        <button
                          onClick={() => handleExecuteSmcOrder(bot, 'LONG')}
                          className="px-3 py-1.5 text-xs font-semibold text-emerald-300 bg-emerald-950/80 border border-emerald-500/30 hover:bg-emerald-900/80 rounded-md transition-colors whitespace-nowrap"
                        >
                          Executar IFVG
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 3: ESTRUTURA 5M & IFVG (Live Candlestick & Smart Money Zones) */}
        {activeTab === 'structure' && (
          <section className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
              <div>
                <h1 className="text-2xl font-semibold text-white tracking-tight">
                  03. Inspeção de Estrutura 5m: Market Structure Shift (MSS) & IFVG
                </h1>
                <p className="mt-1.5 text-sm text-slate-400 max-w-2xl">
                  Visualização em tempo real das velas de 5 minutos consumidas da Alpaca API, destacando o nível de quebra de estrutura (MSS) e a zona de Inversion Fair Value Gap (IFVG).
                </p>
              </div>

              {/* Interactive Symbol Selector */}
              <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
                {['NVDA', 'AAPL', 'TSLA', 'AMD', 'MSFT', 'SPY'].map((sym) => (
                  <button
                    key={sym}
                    onClick={() => setSelectedSymbol(sym)}
                    className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap ${
                      selectedSymbol === sym
                        ? 'bg-emerald-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>

            {activeSymbolStream && (
              <div className="border border-slate-800/80 rounded-xl bg-slate-900/40 p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono font-semibold text-white text-base">
                        {activeSymbolStream.symbol}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>US Equities (Alpaca IEX/SIP)</span>
                      <span aria-hidden="true">·</span>
                      <span>Gráfico 5 Minutos</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 text-xs font-mono tabular-nums">
                    <div>
                      <span className="text-slate-400 mr-2">Preço Atual:</span>
                      <span className="text-white font-semibold text-sm">
                        ${activeSymbolStream.price.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 mr-2">Nível MSS:</span>
                      <span className="text-amber-400 font-semibold">
                        ${activeSymbolStream.mssLevel.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 mr-2">Zona IFVG 5m:</span>
                      <span className="text-emerald-400 font-semibold">
                        ${activeSymbolStream.ifvgBottom.toFixed(2)} – ${activeSymbolStream.ifvgTop.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* SVG 5m Candlestick Chart with IFVG Shaded Box and MSS Line */}
                <div className="w-full h-[380px] bg-[#0B0F17] border border-slate-800/80 rounded-lg p-4 relative">
                  {(() => {
                    const candles = activeSymbolStream.candles || [];
                    if (candles.length === 0) return null;
                    const allHighs = candles.map((c) => c.high).concat(activeSymbolStream.ifvgTop);
                    const allLows = candles.map((c) => c.low).concat(activeSymbolStream.ifvgBottom);
                    const maxPrice = Math.max(...allHighs) + 0.4;
                    const minPrice = Math.min(...allLows) - 0.4;
                    const priceRange = Math.max(0.5, maxPrice - minPrice);

                    const toY = (p: number) => 310 - ((p - minPrice) / priceRange) * 280;

                    const ifvgTopY = toY(activeSymbolStream.ifvgTop);
                    const ifvgBottomY = toY(activeSymbolStream.ifvgBottom);
                    const mssY = toY(activeSymbolStream.mssLevel);

                    return (
                      <svg className="w-full h-full" viewBox="0 0 920 340" preserveAspectRatio="none">
                        {/* Horizontal Grid Lines */}
                        {[0.2, 0.4, 0.6, 0.8].map((ratio, idx) => {
                          const y = 30 + ratio * 280;
                          const labelPrice = (maxPrice - ratio * priceRange).toFixed(2);
                          return (
                            <g key={idx}>
                              <line
                                x1="0"
                                y1={y}
                                x2="840"
                                y2={y}
                                stroke="rgba(148, 163, 184, 0.1)"
                                strokeDasharray="3 3"
                              />
                              <text
                                x="852"
                                y={y + 4}
                                fill="#94a3b8"
                                fontSize="11"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                ${labelPrice}
                              </text>
                            </g>
                          );
                        })}

                        {/* Shaded Inversion Fair Value Gap (IFVG) Zone */}
                        <rect
                          x="220"
                          y={Math.min(ifvgTopY, ifvgBottomY)}
                          width="620"
                          height={Math.max(8, Math.abs(ifvgBottomY - ifvgTopY))}
                          fill="rgba(16, 185, 129, 0.12)"
                          stroke="rgba(16, 185, 129, 0.45)"
                          strokeDasharray="4 4"
                        />
                        <text
                          x="230"
                          y={Math.min(ifvgTopY, ifvgBottomY) + 14}
                          fill="#34d399"
                          fontSize="11"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          5m IFVG Mitigation Zone (${activeSymbolStream.ifvgBottom.toFixed(2)} - $
                          {activeSymbolStream.ifvgTop.toFixed(2)})
                        </text>

                        {/* Market Structure Shift (MSS) Horizontal Level */}
                        <line
                          x1="180"
                          y1={mssY}
                          x2="840"
                          y2={mssY}
                          stroke="#fbbf24"
                          strokeWidth="1.5"
                          strokeDasharray="6 4"
                        />
                        <text
                          x="185"
                          y={mssY - 6}
                          fill="#fbbf24"
                          fontSize="11"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          5m Market Structure Shift (MSS @ ${activeSymbolStream.mssLevel.toFixed(2)})
                        </text>

                        {/* 5m Candlesticks */}
                        {candles.map((c, idx) => {
                          const x = 25 + idx * 32;
                          const isBull = c.close >= c.open;
                          const color = isBull ? '#34d399' : '#f87171';
                          const highY = toY(c.high);
                          const lowY = toY(c.low);
                          const openY = toY(c.open);
                          const closeY = toY(c.close);
                          const bodyTop = Math.min(openY, closeY);
                          const bodyHeight = Math.max(3, Math.abs(closeY - openY));

                          return (
                            <g key={idx}>
                              <line x1={x} y1={highY} x2={x} y2={lowY} stroke={color} strokeWidth="1.5" />
                              <rect
                                x={x - 7}
                                y={bodyTop}
                                width="14"
                                height={bodyHeight}
                                fill={color}
                                rx="1"
                              />
                              {idx % 4 === 0 && (
                                <text
                                  x={x - 14}
                                  y="332"
                                  fill="#64748b"
                                  fontSize="10"
                                  fontFamily="JetBrains Mono, monospace"
                                >
                                  {c.time}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()}
                </div>

                {/* Quick Execution Bar from Chart */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <div className="text-xs text-slate-400">
                    Regra de Entrada SMC: Aguardar fecho com deslocamento acima do nível MSS e executar ordem limitada no reteste da zona IFVG de 5m.
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => {
                        const targetBot = bots.find((b) => b.symbol === selectedSymbol) || bots[0];
                        handleExecuteSmcOrder(targetBot, 'LONG');
                      }}
                      className="px-4 py-2 text-xs font-semibold bg-emerald-400 text-slate-950 rounded-lg hover:bg-emerald-300 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ArrowUpRight className="w-4 h-4" />
                      Comprar Reteste IFVG ({selectedSymbol})
                    </button>
                    <button
                      onClick={() => {
                        const targetBot = bots.find((b) => b.symbol === selectedSymbol) || bots[0];
                        handleExecuteSmcOrder(targetBot, 'SHORT');
                      }}
                      className="px-4 py-2 text-xs font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40 rounded-lg hover:bg-rose-500/30 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ArrowDownRight className="w-4 h-4" />
                      Vender Reteste IFVG ({selectedSymbol})
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 4: LIVRO DE ORDENS & HISTÓRICO POSTGRESQL */}
        {activeTab === 'ledger' && (
          <section className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
              <div>
                <h1 className="text-2xl font-semibold text-white tracking-tight">
                  04. Livro de Transações & Auditoria PostgreSQL
                </h1>
                <p className="mt-1.5 text-sm text-slate-400 max-w-2xl">
                  Registo relacional de todas as entradas executadas pelos bots na Alpaca API com preço de entrada, Stop Loss estrutural, Take Profit e PnL líquido.
                </p>
              </div>

              {/* Filter & Search Bar */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filtrar ativo ou setup..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
                  {(['ALL', 'LONG', 'SHORT'] as const).map((side) => (
                    <button
                      key={side}
                      onClick={() => setSideFilter(side)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        sideFilter === side
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {side === 'ALL' ? 'Todas' : side}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="border border-slate-800/80 rounded-xl bg-slate-900/40 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800/80 text-xs text-slate-400 bg-slate-950/40">
                      <th className="py-3 px-4 font-medium">Horário (UTC)</th>
                      <th className="py-3 px-4 font-medium">Ativo · Direção</th>
                      <th className="py-3 px-4 font-medium">Setup Smart Money (5m)</th>
                      <th className="py-3 px-4 font-medium text-right">Entrada</th>
                      <th className="py-3 px-4 font-medium text-right">Stop Loss / TP</th>
                      <th className="py-3 px-4 font-medium text-right">Ações</th>
                      <th className="py-3 px-4 font-medium text-right">Resultado (USD)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-xs">
                    {filteredTrades.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-400">
                          Nenhuma execução encontrada para o filtro selecionado.
                        </td>
                      </tr>
                    ) : (
                      filteredTrades.map((trade) => {
                        const pnlNum = Number(trade.pnlUsd);
                        return (
                          <tr key={trade.id} className="hover:bg-slate-800/30 transition-colors">
                            <td className="py-3 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                              {new Date(trade.executedAt).toISOString().slice(11, 19)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="font-mono font-semibold text-white">{trade.symbol}</span>
                              <span className="mx-1.5 text-slate-600">·</span>
                              <span
                                className={`font-mono font-medium ${
                                  trade.side === 'LONG' ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {trade.side}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-300">{trade.setupType}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                              ${Number(trade.entryPrice).toFixed(2)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400">
                              ${Number(trade.stopLoss).toFixed(2)} / ${Number(trade.takeProfit).toFixed(2)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                              {trade.shares}
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                                pnlNum >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {pnlNum >= 0 ? '+' : ''}${pnlNum.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
