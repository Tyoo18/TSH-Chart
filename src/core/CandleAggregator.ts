import type {
  AggTrade,
  FootprintCandle,
  FootprintCell,
  Timeframe,
} from "../types/market";

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1h": 3600,
};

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

const MAX_RECENT_TRADES = 150;
const MAX_RAW_TRADES_PER_CANDLE = 4000;
const MAX_SEEN_IDS = 6000;

export class CandleAggregator {
  private timeframe: Timeframe;
  private tickSize: number;
  private candles: FootprintCandle[] = [];
  private candleMap = new Map<number, FootprintCandle>();
  private recentTrades: AggTrade[] = [];
  private seenTradeIds = new Set<number>();

  constructor(timeframe: Timeframe, tickSize: number) {
    this.timeframe = timeframe;
    this.tickSize = Math.max(0.0001, tickSize);
  }

  public reset(timeframe: Timeframe, tickSize: number): void {
    this.timeframe = timeframe;
    this.tickSize = Math.max(0.0001, tickSize);
    this.candles = [];
    this.candleMap.clear();
    this.recentTrades = [];
    this.seenTradeIds.clear();
  }

  /**
   * Ubah tickSize secara instan di memori tanpa memutus WebSocket atau menghapus data live.
   */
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
        // Pertahankan trade live yang sudah masuk duluan saat REST sedang loading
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
        isHistoricalSeed: true,
        rawTrades: [],
        levels: new Map<number, FootprintCell>(),
      };

      this.buildSyntheticSeedLevels(candle);
      this.candleMap.set(k.time, candle);
      this.candles.push(candle);
    }

    this.candles.sort((a, b) => a.time - b.time);
  }

  public seedRecentTrades(trades: AggTrade[]): void {
    const sorted = [...trades].sort((a, b) => a.time - b.time);
    for (const t of sorted) {
      this.processTrade(t);
    }
  }

  public processTrade(trade: AggTrade): FootprintCandle {
    const tfSec = TIMEFRAME_SECONDS[this.timeframe];
    const bucketTime = Math.floor(trade.time / 1000 / tfSec) * tfSec;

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
        isHistoricalSeed: false,
        rawTrades: [],
        levels: new Map<number, FootprintCell>(),
      };
      this.candleMap.set(bucketTime, candle);
      this.candles.push(candle);
      if (
        this.candles.length > 1 &&
        this.candles[this.candles.length - 2].time > bucketTime
      ) {
        this.candles.sort((a, b) => a.time - b.time);
      }
    } else if (candle.isHistoricalSeed) {
      // Ganti seed sintetis dengan akumulasi tick real-time
      candle.isHistoricalSeed = false;
      candle.levels.clear();
      candle.rawTrades = [];
      candle.volume = 0;
      candle.buyVol = 0;
      candle.sellVol = 0;
      candle.delta = 0;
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

    candle.rawTrades.push(trade);
    if (candle.rawTrades.length > MAX_RAW_TRADES_PER_CANDLE) {
      candle.rawTrades.shift();
    }

    this.accumulateLevel(candle, trade.price, trade.qty, isBuy);

    this.recentTrades.unshift(trade);
    if (this.recentTrades.length > MAX_RECENT_TRADES) {
      this.recentTrades.pop();
    }

    return candle;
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
}
