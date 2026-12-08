import type {
  AggTrade,
  FootprintCandle,
  FootprintCell,
  Timeframe,
} from "../types/market";

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  "1m": 60,
  "3m": 180,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1h": 3600,
  "2h": 7200,
  "4h": 14400,
  "6h": 21600,
  "8h": 28800,
  "12h": 43200,
  "1d": 86400,
  "3d": 259200,
  "1w": 604800,
  "1M": 2592000,
};

function getBucketTimestampSec(timeMs: number, timeframe: Timeframe): number {
  const sec = Math.floor(timeMs / 1000);
  if (timeframe === "1M") {
    const d = new Date(timeMs);
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000);
  }
  if (timeframe === "1w") {
    const offset = 345600;
    return Math.floor((sec - offset) / 604800) * 604800 + offset;
  }
  const tfSec = TIMEFRAME_SECONDS[timeframe];
  return Math.floor(sec / tfSec) * tfSec;
}

export interface HistoricalKline {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  buyVol: number;
  sellVol: number;
}

const MAX_RECENT_TRADES = 1500;
const MAX_RAW_TRADES_PER_CANDLE = 15000;
const MAX_SEEN_IDS = 500000;

export class CandleAggregator {
  private timeframe: Timeframe;
  private tickSize: number;
  private candles: FootprintCandle[] = [];
  private candleMap = new Map<number, FootprintCandle>();
  private recentTrades: AggTrade[] = [];
  private seenTradeIds = new Set<number>();
  private dataRevision = 0;

  constructor(timeframe: Timeframe, tickSize: number) {
    this.timeframe = timeframe;
    this.tickSize = Math.max(0.0001, tickSize);
  }

  public getDataRevision(): number {
    return this.dataRevision;
  }

  public getTickSize(): number {
    return this.tickSize;
  }

  public reset(timeframe: Timeframe, tickSize: number): void {
    this.timeframe = timeframe;
    this.tickSize = Math.max(0.0001, tickSize);
    this.candles = [];
    this.candleMap.clear();
    this.recentTrades = [];
    this.seenTradeIds.clear();
    this.dataRevision++;
  }

  public recalculateTickSize(newTickSize: number): void {
    const safeTick = Math.max(0.0001, newTickSize);
    if (safeTick === this.tickSize) return;
    this.tickSize = safeTick;

    for (const candle of this.candles) {
      candle.levels.clear();
      if (candle.rawTrades.length > 0) {
        for (const t of candle.rawTrades) {
          this.accumulateLevel(candle, t.price, t.qty, !t.isBuyerMaker);
        }
      } else if (candle.isHistoricalSeed) {
        this.buildSyntheticSeedLevels(candle);
      }
    }
    this.dataRevision++;
  }

  private quantizePrice(price: number): number {
    const decimals =
      this.tickSize < 1 ? Math.ceil(-Math.log10(this.tickSize)) : 0;
    const bucket =
      Math.floor((price + this.tickSize * 0.0001) / this.tickSize) *
      this.tickSize;
    return Number(bucket.toFixed(decimals));
  }

  private accumulateLevel(
    candle: FootprintCandle,
    price: number,
    qty: number,
    isBuy: boolean,
  ): void {
    const bucket = this.quantizePrice(price);
    let cell = candle.levels.get(bucket);
    if (!cell) {
      cell = {
        price: bucket,
        buyVol: 0,
        sellVol: 0,
        delta: 0,
        buyImbalance: false,
        sellImbalance: false,
      };
      candle.levels.set(bucket, cell);
    }
    if (isBuy) {
      cell.buyVol += qty;
    } else {
      cell.sellVol += qty;
    }
    cell.delta = cell.buyVol - cell.sellVol;
  }

  private buildSyntheticSeedLevels(candle: FootprintCandle): void {
    const lowBucket = this.quantizePrice(candle.low);
    const highBucket = this.quantizePrice(candle.high);
    const steps = Math.max(
      1,
      Math.min(60, Math.round((highBucket - lowBucket) / this.tickSize) + 1),
    );
    const stepSize =
      steps >= 60
        ? (highBucket - lowBucket) / 59 || this.tickSize
        : this.tickSize;

    const midPrice = (candle.open + candle.close) / 2;
    const halfRange = Math.max(this.tickSize, (candle.high - candle.low) / 2);

    const weights: number[] = [];
    let weightSum = 0;

    for (let i = 0; i < steps; i++) {
      const p = this.quantizePrice(lowBucket + i * stepSize);
      const dist = Math.abs(p - midPrice) / halfRange;
      const w = Math.max(0.15, Math.exp(-dist * dist * 1.4));
      weights.push(w);
      weightSum += w;
    }

    for (let i = 0; i < steps; i++) {
      const p = this.quantizePrice(lowBucket + i * stepSize);
      const ratio = weightSum > 0 ? weights[i] / weightSum : 1 / steps;
      const buyVol = candle.buyVol * ratio;
      const sellVol = candle.sellVol * ratio;
      candle.levels.set(p, {
        price: p,
        buyVol,
        sellVol,
        delta: buyVol - sellVol,
        buyImbalance: false,
        sellImbalance: false,
      });
    }
  }

  public seedHistoricalCandles(klines: HistoricalKline[]): void {
    for (const k of klines) {
      const existing = this.candleMap.get(k.time);
      if (existing) {
        if (!existing.isHistoricalSeed && existing.rawTrades.length > 0) {
          existing.open = k.open;
          existing.high = Math.max(existing.high, k.high);
          existing.low = Math.min(existing.low, k.low);
        }
        continue;
      }

      const candle: FootprintCandle = {
        time: k.time,
        open: k.open,
        high: k.high,
        low: k.low,
        close: k.close,
        volume: k.volume,
        buyVol: k.buyVol,
        sellVol: k.sellVol,
        delta: k.buyVol - k.sellVol,
        tradeCount: 0,
        isHistoricalSeed: true,
        rawTrades: [],
        levels: new Map<number, FootprintCell>(),
      };

      this.buildSyntheticSeedLevels(candle);
      this.candleMap.set(k.time, candle);
      this.candles.push(candle);
    }

    this.candles.sort((a, b) => a.time - b.time);
    this.dataRevision++;
  }

  public seedRecentTrades(trades: AggTrade[]): void {
    if (trades.length === 0) return;
    const sorted = [...trades].sort((a, b) => a.time - b.time);
    let inserted = 0;

    for (const t of sorted) {
      if (this.seenTradeIds.has(t.id)) continue;
      this.ingestTradeInternal(t, false);
      inserted++;
    }

    if (inserted > 0) {
      this.candles.sort((a, b) => a.time - b.time);
      const newestSlice = sorted.slice(-MAX_RECENT_TRADES).reverse();
      const merged = [...newestSlice, ...this.recentTrades];
      const uniqueRecent: AggTrade[] = [];
      const recentSeen = new Set<number>();
      for (const item of merged) {
        if (recentSeen.has(item.id)) continue;
        recentSeen.add(item.id);
        uniqueRecent.push(item);
        if (uniqueRecent.length >= MAX_RECENT_TRADES) break;
      }
      this.recentTrades = uniqueRecent;
      this.dataRevision++;
    }
  }

  private ingestTradeInternal(
    trade: AggTrade,
    updateRecentList: boolean,
  ): FootprintCandle {
    const bucketTime = getBucketTimestampSec(trade.time, this.timeframe);

    if (this.seenTradeIds.has(trade.id)) {
      const existing = this.candleMap.get(bucketTime);
      if (existing) return existing;
    }
    this.seenTradeIds.add(trade.id);
    if (this.seenTradeIds.size > MAX_SEEN_IDS) {
      const firstId = this.seenTradeIds.values().next().value;
      if (firstId !== undefined) this.seenTradeIds.delete(firstId);
    }

    let candle = this.candleMap.get(bucketTime);
    const isBuy = !trade.isBuyerMaker;

    if (!candle) {
      candle = {
        time: bucketTime,
        open: trade.price,
        high: trade.price,
        low: trade.price,
        close: trade.price,
        volume: 0,
        buyVol: 0,
        sellVol: 0,
        delta: 0,
        tradeCount: 0,
        isHistoricalSeed: false,
        rawTrades: [],
        levels: new Map<number, FootprintCell>(),
      };
      this.candleMap.set(bucketTime, candle);
      this.candles.push(candle);
      if (
        updateRecentList &&
        this.candles.length > 1 &&
        this.candles[this.candles.length - 2].time > bucketTime
      ) {
        this.candles.sort((a, b) => a.time - b.time);
      }
    } else if (candle.isHistoricalSeed) {
      candle.isHistoricalSeed = false;
      candle.levels.clear();
      candle.rawTrades = [];
      candle.volume = 0;
      candle.buyVol = 0;
      candle.sellVol = 0;
      candle.delta = 0;
      candle.tradeCount = 0;
    }

    candle.high = Math.max(candle.high, trade.price);
    candle.low = Math.min(candle.low, trade.price);
    candle.close = trade.price;
    candle.volume += trade.qty;
    if (isBuy) {
      candle.buyVol += trade.qty;
    } else {
      candle.sellVol += trade.qty;
    }
    candle.delta = candle.buyVol - candle.sellVol;
    candle.tradeCount = (candle.tradeCount ?? 0) + 1;

    candle.rawTrades.push(trade);
    if (candle.rawTrades.length > MAX_RAW_TRADES_PER_CANDLE) {
      let dropIdx = 0;
      let minQty = candle.rawTrades[0].qty;
      const scanLimit = Math.min(50, candle.rawTrades.length);
      for (let i = 1; i < scanLimit; i++) {
        if (candle.rawTrades[i].qty < minQty) {
          minQty = candle.rawTrades[i].qty;
          dropIdx = i;
        }
      }
      candle.rawTrades.splice(dropIdx, 1);
    }

    this.accumulateLevel(candle, trade.price, trade.qty, isBuy);

    if (updateRecentList) {
      this.recentTrades.unshift(trade);
      if (this.recentTrades.length > MAX_RECENT_TRADES) {
        this.recentTrades.pop();
      }
      this.dataRevision++;
    }

    return candle;
  }

  public processTrade(trade: AggTrade): FootprintCandle {
    return this.ingestTradeInternal(trade, true);
  }

  public getCandles(): FootprintCandle[] {
    return this.candles;
  }

  public getLatestCandle(): FootprintCandle | undefined {
    return this.candles[this.candles.length - 1];
  }

  public getRecentTrades(): AggTrade[] {
    return this.recentTrades;
  }

  public getBigTrades(
    filterMin: number,
    filterMax: number,
    inputMode: "base" | "quote_usd",
    limit = 60,
  ): AggTrade[] {
    const result: AggTrade[] = [];
    for (let i = this.candles.length - 1; i >= 0; i--) {
      const raw = this.candles[i].rawTrades;
      for (let j = raw.length - 1; j >= 0; j--) {
        const t = raw[j];
        const metric = inputMode === "quote_usd" ? t.quoteQty : t.qty;
        if (metric < filterMin) continue;
        if (filterMax > 0 && metric > filterMax) continue;
        result.push(t);
        if (result.length >= limit) return result;
      }
    }
    return result;
  }
}
