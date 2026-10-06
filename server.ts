import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { requireAuth, AuthRequest } from './src/middleware/auth.ts';
import {
  getOrCreateUser,
  getOrSeedBotsForUser,
  updateBotSettings,
  getTradeHistoryForUser,
  recordTradeExecution,
} from './src/db/repository.ts';

const PORT = 3000;

interface LiveSymbolState {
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
  candles: Array<{
    time: string;
    open: number;
    high: number;
    low: number;
    close: number;
    isFvg?: boolean;
    isMss?: boolean;
  }>;
}

const INITIAL_PRICES: Record<string, number> = {
  NVDA: 138.60,
  AAPL: 227.50,
  TSLA: 253.40,
  AMD: 156.20,
  MSFT: 428.90,
  SPY: 582.30,
};

function generateInitialCandles(basePrice: number) {
  const candles = [];
  let current = basePrice - 1.2;
  const now = Date.now();
  for (let i = 24; i >= 0; i--) {
    const t = new Date(now - i * 5 * 60 * 1000);
    const label = t.toISOString().slice(11, 16);
    const delta = (Math.sin(i * 0.7) * 0.45) + (i === 8 ? 0.95 : 0);
    const open = Number(current.toFixed(2));
    const close = Number((open + delta).toFixed(2));
    const high = Number((Math.max(open, close) + 0.32).toFixed(2));
    const low = Number((Math.min(open, close) - 0.28).toFixed(2));
    candles.push({
      time: label,
      open,
      high,
      low,
      close,
      isFvg: i === 8 || i === 15,
      isMss: i === 7,
    });
    current = close;
  }
  return candles;
}

const marketState: Record<string, LiveSymbolState> = {};
for (const [sym, basePrice] of Object.entries(INITIAL_PRICES)) {
  const candles = generateInitialCandles(basePrice);
  const lastCandle = candles[candles.length - 1];
  marketState[sym] = {
    symbol: sym,
    price: lastCandle.close,
    open: lastCandle.open,
    high: lastCandle.high,
    low: lastCandle.low,
    volume: 142500 + Math.floor(Math.random() * 50000),
    mssState: sym === 'TSLA' ? 'BEARISH_MSS' : 'BULLISH_MSS',
    mssLevel: Number((lastCandle.close - 0.65).toFixed(2)),
    ifvgTop: Number((lastCandle.close - 0.25).toFixed(2)),
    ifvgBottom: Number((lastCandle.close - 0.75).toFixed(2)),
    ifvgActive: true,
    botActivity: sym === 'NVDA' || sym === 'TSLA' ? 'MANAGING_POSITION' : 'IFVG_MITIGATION',
    unrealizedPnl: sym === 'NVDA' ? 342.50 : sym === 'TSLA' ? 518.20 : 124.80,
    candles,
  };
}

let portfolioBaseEquity = 106636.85;

async function startServer() {
  const app = express();
  app.use(express.json());

  const httpServer = createServer(app);

  // WebSocket Server on /ws/stream
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/stream' });

  wss.on('connection', (ws: WebSocket) => {
    ws.send(
      JSON.stringify({
        event: 'snapshot',
        timestamp: new Date().toISOString(),
        equity: portfolioBaseEquity,
        symbols: marketState,
      })
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.action === 'ping') {
          ws.send(JSON.stringify({ event: 'pong', timestamp: new Date().toISOString() }));
        }
      } catch {
        // Ignore malformed client messages
      }
    });
  });

  // Real-time server-authoritative market & Redis Pub/Sub stream broadcaster
  setInterval(() => {
    if (wss.clients.size === 0) return;

    const symbols = Object.keys(marketState);
    const targetSym = symbols[Math.floor(Math.random() * symbols.length)];
    const st = marketState[targetSym];

    const microDelta = (Math.random() - 0.485) * 0.28;
    const nextPrice = Number(Math.max(10, st.price + microDelta).toFixed(2));
    st.price = nextPrice;
    st.high = Math.max(st.high, nextPrice);
    st.low = Math.min(st.low, nextPrice);
    st.volume += Math.floor(Math.random() * 1400) + 120;

    // Update last 5m candle
    const lastIdx = st.candles.length - 1;
    if (lastIdx >= 0) {
      st.candles[lastIdx] = {
        ...st.candles[lastIdx],
        close: nextPrice,
        high: Math.max(st.candles[lastIdx].high, nextPrice),
        low: Math.min(st.candles[lastIdx].low, nextPrice),
      };
    }

    // Check if price enters IFVG zone
    const inIfvg = nextPrice <= st.ifvgTop && nextPrice >= st.ifvgBottom;
    if (inIfvg) {
      st.botActivity = 'EXECUTING_ORDER';
      st.ifvgActive = true;
    } else if (Math.abs(nextPrice - st.mssLevel) < 0.35) {
      st.botActivity = 'IFVG_MITIGATION';
    } else {
      st.botActivity = Math.random() > 0.35 ? 'MANAGING_POSITION' : 'SCANNING_LIQUIDITY';
    }

    st.unrealizedPnl = Number((st.unrealizedPnl + microDelta * 110).toFixed(2));

    const totalUnrealized = Object.values(marketState).reduce(
      (acc, item) => acc + item.unrealizedPnl,
      0
    );
    const liveEquity = Number((portfolioBaseEquity + totalUnrealized).toFixed(2));

    const payload = JSON.stringify({
      event: 'bot_tick',
      timestamp: new Date().toISOString(),
      symbol: targetSym,
      price: st.price,
      volume: st.volume,
      mssState: st.mssState,
      mssLevel: st.mssLevel,
      ifvgZone: { top: st.ifvgTop, bottom: st.ifvgBottom, active: st.ifvgActive },
      botActivity: st.botActivity,
      unrealizedPnl: st.unrealizedPnl,
      portfolio: {
        equity: liveEquity,
        totalUnrealizedPnl: Number(totalUnrealized.toFixed(2)),
      },
      latestCandle: st.candles[lastIdx],
    });

    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }, 650);

  // Authenticated PostgreSQL API Routes
  app.get('/api/desk-state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || 'quant@alpaca-desk.io';
      await getOrCreateUser(uid, email);
      const bots = await getOrSeedBotsForUser(uid);
      const trades = await getTradeHistoryForUser(uid);
      res.json({ bots, trades });
    } catch (error: any) {
      console.error('Error in GET /api/desk-state:', error);
      res.status(500).json({ error: error.message || 'Erro ao carregar dados do escritório.' });
    }
  });

  app.patch('/api/bots/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const botId = Number(req.params.id);
      const { isActive, riskPerTradePct, maxDailyDrawdownPct, minDisplacementAtr, currentState } =
        req.body;
      const updated = await updateBotSettings(uid, botId, {
        isActive,
        riskPerTradePct,
        maxDailyDrawdownPct,
        minDisplacementAtr,
        currentState,
      });
      res.json({ bot: updated });
    } catch (error: any) {
      console.error('Error in PATCH /api/bots/:id:', error);
      res.status(500).json({ error: error.message || 'Erro ao atualizar parâmetros do bot.' });
    }
  });

  app.post('/api/trades/execute', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { botId, symbol, side, setupType, shares } = req.body;
      const symState = marketState[symbol] || marketState.NVDA;
      const entryPrice = symState.price;
      const stopLoss =
        side === 'LONG'
          ? Number((entryPrice - 0.65).toFixed(2))
          : Number((entryPrice + 0.65).toFixed(2));
      const takeProfit =
        side === 'LONG'
          ? Number((entryPrice + 1.65).toFixed(2))
          : Number((entryPrice - 1.65).toFixed(2));
      const simulatedPnl = Number(((Math.random() * 480) + 140).toFixed(2));

      const execution = await recordTradeExecution(uid, {
        botId: Number(botId),
        symbol,
        side,
        setupType: setupType || `5m ${side === 'LONG' ? 'Bullish' : 'Bearish'} MSS + IFVG Mitigation`,
        entryPrice: entryPrice.toFixed(2),
        stopLoss: stopLoss.toFixed(2),
        takeProfit: takeProfit.toFixed(2),
        shares: Number(shares) || 250,
        pnlUsd: simulatedPnl.toFixed(2),
        status: 'OPEN',
      });

      portfolioBaseEquity = Number((portfolioBaseEquity + simulatedPnl).toFixed(2));
      res.json({ execution });
    } catch (error: any) {
      console.error('Error in POST /api/trades/execute:', error);
      res.status(500).json({ error: error.message || 'Erro ao registar execução na base de dados.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`QuantDesk SMC Server & WebSocket Gateway running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
