import { db } from './index.ts';
import { users, tradingBots, tradeExecutions } from './schema.ts';
import { eq, desc, and } from 'drizzle-orm';

export async function getOrCreateUser(uid: string, email: string) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export async function getOrSeedBotsForUser(uid: string) {
  try {
    const existing = await db
      .select()
      .from(tradingBots)
      .where(eq(tradingBots.userUid, uid));

    if (existing.length > 0) {
      return existing;
    }

    const defaultBots = [
      {
        userUid: uid,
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
        userUid: uid,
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
        userUid: uid,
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
        userUid: uid,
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
        userUid: uid,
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
        userUid: uid,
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

    const insertedBots = await db.insert(tradingBots).values(defaultBots).returning();

    if (insertedBots.length > 0) {
      const sampleTrades = [
        {
          botId: insertedBots[0].id,
          userUid: uid,
          symbol: 'NVDA',
          side: 'LONG',
          setupType: '5m Bullish MSS + IFVG Retest ($138.40)',
          entryPrice: '138.42',
          stopLoss: '137.85',
          takeProfit: '139.95',
          shares: 450,
          pnlUsd: '688.50',
          status: 'CLOSED_TP',
        },
        {
          botId: insertedBots[2].id,
          userUid: uid,
          symbol: 'TSLA',
          side: 'SHORT',
          setupType: '5m Bearish MSS after Buy-Side Sweep + IFVG',
          entryPrice: '254.80',
          stopLoss: '256.10',
          takeProfit: '251.60',
          shares: 300,
          pnlUsd: '960.00',
          status: 'CLOSED_TP',
        },
        {
          botId: insertedBots[1].id,
          userUid: uid,
          symbol: 'AAPL',
          side: 'LONG',
          setupType: '5m London-NY Overlap IFVG Mitigation',
          entryPrice: '227.15',
          stopLoss: '226.60',
          takeProfit: '228.45',
          shares: 400,
          pnlUsd: '520.00',
          status: 'CLOSED_TP',
        },
      ];
      await db.insert(tradeExecutions).values(sampleTrades);
    }

    return insertedBots;
  } catch (error) {
    console.error('Database query failed in getOrSeedBotsForUser:', error);
    throw new Error('Failed to load trading bots from database.', { cause: error });
  }
}

export async function updateBotSettings(
  uid: string,
  botId: number,
  updates: {
    isActive?: boolean;
    riskPerTradePct?: string;
    maxDailyDrawdownPct?: string;
    minDisplacementAtr?: string;
    currentState?: string;
  }
) {
  try {
    const result = await db
      .update(tradingBots)
      .set(updates)
      .where(and(eq(tradingBots.id, botId), eq(tradingBots.userUid, uid)))
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database query failed in updateBotSettings:', error);
    throw new Error('Failed to update bot parameters.', { cause: error });
  }
}

export async function getTradeHistoryForUser(uid: string) {
  try {
    return await db
      .select()
      .from(tradeExecutions)
      .where(eq(tradeExecutions.userUid, uid))
      .orderBy(desc(tradeExecutions.executedAt))
      .limit(50);
  } catch (error) {
    console.error('Database query failed in getTradeHistoryForUser:', error);
    throw new Error('Failed to fetch trade execution history.', { cause: error });
  }
}

export async function recordTradeExecution(
  uid: string,
  payload: {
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
  }
) {
  try {
    const inserted = await db
      .insert(tradeExecutions)
      .values({
        ...payload,
        userUid: uid,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database query failed in recordTradeExecution:', error);
    throw new Error('Failed to record trade execution.', { cause: error });
  }
}
