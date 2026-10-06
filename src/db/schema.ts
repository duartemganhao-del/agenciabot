import { relations } from 'drizzle-orm';
import { integer, numeric, pgTable, serial, text, timestamp, boolean } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const tradingBots = pgTable('trading_bots', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  codeName: text('code_name').notNull(),
  symbol: text('symbol').notNull(),
  deskRole: text('desk_role').notNull(),
  timeframe: text('timeframe').notNull().default('5m'),
  riskPerTradePct: numeric('risk_per_trade_pct', { precision: 5, scale: 2 }).notNull().default('0.50'),
  maxDailyDrawdownPct: numeric('max_daily_drawdown_pct', { precision: 5, scale: 2 }).notNull().default('2.00'),
  minDisplacementAtr: numeric('min_displacement_atr', { precision: 5, scale: 2 }).notNull().default('1.80'),
  isActive: boolean('is_active').notNull().default(true),
  currentState: text('current_state').notNull().default('SCANNING_5M_STRUCTURE'),
  realizedPnl: numeric('realized_pnl', { precision: 12, scale: 2 }).notNull().default('0.00'),
  winCount: integer('win_count').notNull().default(0),
  lossCount: integer('loss_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow(),
});

export const tradeExecutions = pgTable('trade_executions', {
  id: serial('id').primaryKey(),
  botId: integer('bot_id')
    .references(() => tradingBots.id)
    .notNull(),
  userUid: text('user_uid').notNull(),
  symbol: text('symbol').notNull(),
  side: text('side').notNull(), // 'LONG' | 'SHORT'
  setupType: text('setup_type').notNull(), // e.g., '5m Bullish MSS + IFVG Retest'
  entryPrice: numeric('entry_price', { precision: 12, scale: 2 }).notNull(),
  stopLoss: numeric('stop_loss', { precision: 12, scale: 2 }).notNull(),
  takeProfit: numeric('take_profit', { precision: 12, scale: 2 }).notNull(),
  shares: integer('shares').notNull(),
  pnlUsd: numeric('pnl_usd', { precision: 12, scale: 2 }).notNull(),
  status: text('status').notNull(), // 'OPEN' | 'CLOSED_TP' | 'CLOSED_SL'
  executedAt: timestamp('executed_at').defaultNow(),
});

export const tradingBotsRelations = relations(tradingBots, ({ many }) => ({
  executions: many(tradeExecutions),
}));

export const tradeExecutionsRelations = relations(tradeExecutions, ({ one }) => ({
  bot: one(tradingBots, {
    fields: [tradeExecutions.botId],
    references: [tradingBots.id],
  }),
}));
