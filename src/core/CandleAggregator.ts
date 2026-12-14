import type {
  AbsorptionEvent,
  AbsorptionSettings,
  AggTrade,
  DeltaExhaustionEvent,
  DeltaExhaustionSettings,
  FootprintCandle,
  FootprintCell,
  LiquidationEvent,
  OpenInterestPoint,
  PairSymbol,
  Timeframe,
} from "../types/market";
import {
  getSymbolBaseTick,
  getSymbolNotableTrades,
  getSymbolVpBuckets,
  isRangeCoveredByTrades,
} from "./BinanceStream";

const NOTABLE_TRADE_MIN_USD = 2_500;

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

function getTickDecimals(tick: number): number {
  if (tick >= 1 || tick <= 0) return 0;
  const str = tick.toString();
  if (str.includes("e-")) {
    return Number(str.split("e-")[1]) || 0;
  }
  const dotIdx = str.indexOf(".");
  return dotIdx >= 0 ? str.length - dotIdx - 1 : 0;
}

function resolveBaseTick(
  symbol: PairSymbol | null,
  fallbackTick: number,
): number {
  if (symbol) {
    return Math.max(0.00001, getSymbolBaseTick(symbol));
  }
  return Math.max(0.00001, fallbackTick);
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

interface CandleTrackMeta {
  firstTradeId: number;
  lastTradeId: number;
  isPartialCoverage: boolean;
  hasRealVpLevels: boolean;
  klineSeed?: HistoricalKline;
  notableTrades: Map<number, AggTrade>;
}

const MAX_RECENT_TRADES = 1500;
const MAX_RAW_TRADES_PER_CANDLE = 25000;
const MAX_SEEN_IDS = 600000;

export class CandleAggregator {
  private symbol: PairSymbol | null = null;
  private timeframe: Timeframe;
  private baseTick: number;
  private candles: FootprintCandle[] = [];
  private candleMap = new Map<number, FootprintCandle>();
  private candleMeta = new Map<number, CandleTrackMeta>();
  private recentTrades: AggTrade[] = [];
  private seenTradeIds = new Set<number>();
  private dataRevision = 0;
  private absorptionCache: {
    sig: string;
    events: AbsorptionEvent[];
  } | null = null;
  private deltaExhaustionCache: {
    sig: string;
    events: DeltaExhaustionEvent[];
  } | null = null;
  private openInterestMap = new Map<number, OpenInterestPoint>();
  private liquidationsByCandle = new Map<number, LiquidationEvent[]>();
  private seenLiquidationIds = new Set<string>();
  private oiSortedCache: {
    rev: number;
    points: OpenInterestPoint[];
  } | null = null;
  private liqCache: {
    sig: string;
    events: LiquidationEvent[];
  } | null = null;
  private bigTradesCache: {
    sig: string;
    trades: AggTrade[];
  } | null = null;
  private bubbleTradesCache: {
    rev: number;
    byCandle: Map<number, AggTrade[]>;
  } | null = null;

  constructor(timeframe: Timeframe, tickSize: number, symbol?: PairSymbol) {
    this.timeframe = timeframe;
    this.symbol = symbol ?? null;
    this.baseTick = resolveBaseTick(this.symbol, tickSize);
  }

  public setSymbol(symbol: PairSymbol): void {
    this.symbol = symbol;
    this.baseTick = resolveBaseTick(symbol, this.baseTick);
  }

  public getDataRevision(): number {
    return this.dataRevision;
  }

  public getTickSize(): number {
    return this.baseTick;
  }

  public reset(
    timeframe: Timeframe,
    tickSize: number,
    symbol?: PairSymbol,
  ): void {
    this.timeframe = timeframe;
    if (symbol !== undefined) {
      this.symbol = symbol;
    }
    this.baseTick = resolveBaseTick(this.symbol, tickSize);
    this.candles = [];
    this.candleMap.clear();
    this.candleMeta.clear();
    this.recentTrades = [];
    this.seenTradeIds.clear();
    this.absorptionCache = null;
    this.deltaExhaustionCache = null;
    this.openInterestMap.clear();
    this.liquidationsByCandle.clear();
    this.seenLiquidationIds.clear();
    this.oiSortedCache = null;
    this.liqCache = null;
    this.dataRevision++;
    this.bigTradesCache = null;
    this.bubbleTradesCache = null;
  }

  public recalculateTickSize(newTickSize: number): void {
    const nextBase = resolveBaseTick(this.symbol, newTickSize);
    if (nextBase === this.baseTick) return;
    this.baseTick = nextBase;

    for (const candle of this.candles) {
      const meta = this.candleMeta.get(candle.time);
      candle.levels.clear();
      if (
        !candle.isHistoricalSeed &&
        !meta?.isPartialCoverage &&
        candle.rawTrades.length > 0
      ) {
        for (const t of candle.rawTrades) {
          this.accumulateLevel(candle, t.price, t.qty, !t.isBuyerMaker);
        }
      } else if (meta && this.applyVpBucketsToCandle(candle, meta)) {
        // Level direkonstruksi dari vp_minute_buckets (data trade asli).
      } else {
        this.buildSyntheticSeedLevels(candle);
      }
    }
    this.absorptionCache = null;
    this.deltaExhaustionCache = null;
    this.dataRevision++;
  }

  private quantizePrice(price: number): number {
    const decimals = getTickDecimals(this.baseTick);
    const bucket =
      Math.floor((price + this.baseTick * 0.0001) / this.baseTick) *
      this.baseTick;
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
      Math.min(60, Math.round((highBucket - lowBucket) / this.baseTick) + 1),
    );
    const stepSize =
      steps >= 60
        ? (highBucket - lowBucket) / 59 || this.baseTick
        : this.baseTick;

    const midPrice = (candle.open + candle.close) / 2;
    const halfRange = Math.max(this.baseTick, (candle.high - candle.low) / 2);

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

  private applyVpBucketsToCandle(
    candle: FootprintCandle,
    meta: CandleTrackMeta,
  ): boolean {
    if (!this.symbol) return false;
    const bucketMap = getSymbolVpBuckets(this.symbol);
    if (!bucketMap || bucketMap.size === 0) return false;

    const tfSec = TIMEFRAME_SECONDS[this.timeframe];
    const startMs = candle.time * 1000;
    const endMs = (candle.time + tfSec) * 1000 - 60_000;

    let foundAny = false;
    for (let m = startMs; m <= endMs; m += 60_000) {
      const bucket = bucketMap.get(m);
      if (!bucket) continue;
      const entries = Object.entries(bucket.bins);
      if (entries.length === 0) continue;

      if (!foundAny) {
        candle.levels.clear();
        foundAny = true;
      }

      for (const [binIdxStr, pair] of entries) {
        const price = Number(binIdxStr) * bucket.baseTick;
        if (pair[0] > 0) {
          this.accumulateLevel(candle, price, pair[0], true);
        }
        if (pair[1] > 0) {
          this.accumulateLevel(candle, price, pair[1], false);
        }
      }
    }

    if (foundAny) {
      meta.hasRealVpLevels = true;
    }
    return foundAny;
  }

  private syncCachedOrderflowIntoCandles(): void {
    if (!this.symbol) return;

    const cachedNotables = getSymbolNotableTrades(this.symbol);
    for (const t of cachedNotables) {
      const bucketTime = getBucketTimestampSec(t.time, this.timeframe);
      const meta = this.candleMeta.get(bucketTime);
      if (meta) {
        meta.notableTrades.set(t.id, t);
      }
    }

    for (const candle of this.candles) {
      const meta = this.candleMeta.get(candle.time);
      if (!meta) continue;
      if (candle.isHistoricalSeed || meta.isPartialCoverage) {
        this.applyVpBucketsToCandle(candle, meta);
      }
    }
  }

  private hasFullTradeCoverage(
    bucketTimeSec: number,
    isLiveCall: boolean,
  ): boolean {
    if (isLiveCall) return true;
    const latestCandle = this.candles[this.candles.length - 1];
    if (latestCandle && bucketTimeSec >= latestCandle.time) {
      return true;
    }
    if (!this.symbol) return true;

    const tfSec = TIMEFRAME_SECONDS[this.timeframe];
    const startMs = bucketTimeSec * 1000;
    const endMs = (bucketTimeSec + tfSec) * 1000 - 1;
    return isRangeCoveredByTrades(this.symbol, startMs, endMs);
  }

  private promoteCandleToFullTrades(
    candle: FootprintCandle,
    meta: CandleTrackMeta,
  ): void {
    candle.isHistoricalSeed = false;
    meta.isPartialCoverage = false;
    candle.levels.clear();

    if (candle.rawTrades.length === 0) return;

    candle.rawTrades.sort((a, b) => a.id - b.id);
    let vol = 0;
    let buy = 0;
    let sell = 0;
    let high = -Infinity;
    let low = Infinity;

    for (const t of candle.rawTrades) {
      const isBuy = !t.isBuyerMaker;
      vol += t.qty;
      if (isBuy) buy += t.qty;
      else sell += t.qty;
      if (t.price > high) high = t.price;
      if (t.price < low) low = t.price;
      this.accumulateLevel(candle, t.price, t.qty, isBuy);
    }

    meta.firstTradeId = candle.rawTrades[0].id;
    meta.lastTradeId = candle.rawTrades[candle.rawTrades.length - 1].id;
    candle.open = meta.klineSeed
      ? meta.klineSeed.open
      : candle.rawTrades[0].price;
    candle.close = candle.rawTrades[candle.rawTrades.length - 1].price;
    candle.high = meta.klineSeed ? Math.max(meta.klineSeed.high, high) : high;
    candle.low = meta.klineSeed ? Math.min(meta.klineSeed.low, low) : low;
    candle.volume = vol;
    candle.buyVol = buy;
    candle.sellVol = sell;
    candle.delta = buy - sell;
    candle.tradeCount = candle.rawTrades.length;
  }

  public seedHistoricalCandles(klines: HistoricalKline[]): void {
    for (const k of klines) {
      const existing = this.candleMap.get(k.time);
      if (existing) {
        const meta = this.candleMeta.get(k.time) ?? {
          firstTradeId: Infinity,
          lastTradeId: -1,
          isPartialCoverage: false,
          hasRealVpLevels: false,
          notableTrades: new Map<number, AggTrade>(),
        };
        meta.klineSeed = k;
        this.candleMeta.set(k.time, meta);

        if (existing.isHistoricalSeed || meta.isPartialCoverage) {
          existing.open = k.open;
          existing.high = k.high;
          existing.low = k.low;
          existing.close = k.close;
          existing.volume = k.volume;
          existing.buyVol = k.buyVol;
          existing.sellVol = k.sellVol;
          existing.delta = k.buyVol - k.sellVol;
          existing.levels.clear();
          this.buildSyntheticSeedLevels(existing);
        } else if (existing.rawTrades.length > 0) {
          existing.open = k.open;
          existing.high = Math.max(existing.high, k.high);
          existing.low = Math.min(existing.low, k.low);
          if (k.volume > existing.volume) {
            existing.volume = k.volume;
            existing.buyVol = k.buyVol;
            existing.sellVol = k.sellVol;
            existing.delta = k.buyVol - k.sellVol;
          }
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

      this.candleMeta.set(k.time, {
        firstTradeId: Infinity,
        lastTradeId: -1,
        isPartialCoverage: false,
        hasRealVpLevels: false,
        klineSeed: k,
        notableTrades: new Map<number, AggTrade>(),
      });

      this.buildSyntheticSeedLevels(candle);
      this.candleMap.set(k.time, candle);
      this.candles.push(candle);
    }

    this.candles.sort((a, b) => a.time - b.time);
    this.syncCachedOrderflowIntoCandles();
    this.dataRevision++;
  }

  public seedRecentTrades(trades: AggTrade[]): void {
    if (trades.length === 0) {
      this.syncCachedOrderflowIntoCandles();
      this.dataRevision++;
      return;
    }
    const sorted = [...trades].sort((a, b) => a.id - b.id);
    let inserted = 0;

    for (const t of sorted) {
      if (this.seenTradeIds.has(t.id)) continue;
      this.ingestTradeInternal(t, false);
      inserted++;
    }

    if (inserted > 0) {
      this.candles.sort((a, b) => a.time - b.time);

      for (const candle of this.candles) {
        const meta = this.candleMeta.get(candle.time);
        if (
          meta?.isPartialCoverage &&
          this.hasFullTradeCoverage(candle.time, false)
        ) {
          this.promoteCandleToFullTrades(candle, meta);
        }
      }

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
    }

    this.syncCachedOrderflowIntoCandles();
    this.dataRevision++;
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
    let meta = this.candleMeta.get(bucketTime);
    const isBuy = !trade.isBuyerMaker;
    const isCovered = this.hasFullTradeCoverage(bucketTime, updateRecentList);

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
      meta = {
        firstTradeId: trade.id,
        lastTradeId: trade.id,
        isPartialCoverage: !isCovered,
        hasRealVpLevels: false,
        notableTrades: new Map<number, AggTrade>(),
      };
      this.candleMap.set(bucketTime, candle);
      this.candleMeta.set(bucketTime, meta);
      this.candles.push(candle);

      if (
        this.candles.length > 1 &&
        this.candles[this.candles.length - 2].time > bucketTime
      ) {
        this.candles.sort((a, b) => a.time - b.time);
      }
    } else {
      if (candle.volume === 0 && candle.rawTrades.length === 0) {
        candle.open = trade.price;
        candle.high = trade.price;
        candle.low = trade.price;
        candle.close = trade.price;
      }
      if (!meta) {
        meta = {
          firstTradeId: Infinity,
          lastTradeId: -1,
          isPartialCoverage: false,
          hasRealVpLevels: false,
          notableTrades: new Map<number, AggTrade>(),
        };
        this.candleMeta.set(bucketTime, meta);
      }
    }

    if (trade.quoteQty >= NOTABLE_TRADE_MIN_USD) {
      meta.notableTrades.set(trade.id, trade);
    }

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

    if ((candle.isHistoricalSeed || meta.isPartialCoverage) && !isCovered) {
      meta.isPartialCoverage = true;
      if (trade.id < meta.firstTradeId) meta.firstTradeId = trade.id;
      if (trade.id > meta.lastTradeId) meta.lastTradeId = trade.id;
      if (updateRecentList) this.dataRevision++;
      return candle;
    }

    if (candle.isHistoricalSeed || meta.isPartialCoverage) {
      this.promoteCandleToFullTrades(candle, meta);
      if (updateRecentList) {
        this.recentTrades.unshift(trade);
        if (this.recentTrades.length > MAX_RECENT_TRADES) {
          this.recentTrades.pop();
        }
        this.dataRevision++;
      }
      return candle;
    }

    if (trade.id < meta.firstTradeId) {
      meta.firstTradeId = trade.id;
      if (!meta.klineSeed) {
        candle.open = trade.price;
      }
    }
    if (trade.id >= meta.lastTradeId) {
      meta.lastTradeId = trade.id;
      candle.close = trade.price;
    }

    candle.high = Math.max(candle.high, trade.price);
    candle.low = Math.min(candle.low, trade.price);
    candle.volume += trade.qty;
    if (isBuy) {
      candle.buyVol += trade.qty;
    } else {
      candle.sellVol += trade.qty;
    }
    candle.delta = candle.buyVol - candle.sellVol;
    candle.tradeCount = (candle.tradeCount ?? 0) + 1;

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

  public ensureCurrentBucket(nowMs: number): FootprintCandle | null {
    const latest = this.getLatestCandle();
    if (!latest) return null;

    const currentBucket = getBucketTimestampSec(nowMs, this.timeframe);
    if (currentBucket <= latest.time) return null;

    const emptyCandle: FootprintCandle = {
      time: currentBucket,
      open: latest.close,
      high: latest.close,
      low: latest.close,
      close: latest.close,
      volume: 0,
      buyVol: 0,
      sellVol: 0,
      delta: 0,
      tradeCount: 0,
      isHistoricalSeed: false,
      rawTrades: [],
      levels: new Map<number, FootprintCell>(),
    };

    this.candleMap.set(currentBucket, emptyCandle);
    this.candleMeta.set(currentBucket, {
      firstTradeId: Infinity,
      lastTradeId: -1,
      isPartialCoverage: false,
      hasRealVpLevels: false,
      notableTrades: new Map<number, AggTrade>(),
    });
    this.candles.push(emptyCandle);
    this.dataRevision++;
    return emptyCandle;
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

  public isCandlePartial(candleTimeSec: number): boolean {
    return Boolean(this.candleMeta.get(candleTimeSec)?.isPartialCoverage);
  }

  public getCandleTradesForBubbles(candleTimeSec: number): AggTrade[] {
    const candle = this.candleMap.get(candleTimeSec);
    if (!candle) return [];

    const meta = this.candleMeta.get(candleTimeSec);
    if (!meta || meta.notableTrades.size === 0) {
      if (candle.isHistoricalSeed || meta?.isPartialCoverage) {
        return [];
      }
      return candle.rawTrades;
    }

    if (
      !this.bubbleTradesCache ||
      this.bubbleTradesCache.rev !== this.dataRevision
    ) {
      this.bubbleTradesCache = {
        rev: this.dataRevision,
        byCandle: new Map<number, AggTrade[]>(),
      };
    }

    const cached = this.bubbleTradesCache.byCandle.get(candleTimeSec);
    if (cached) return cached;

    let merged: AggTrade[];
    if (candle.rawTrades.length === 0) {
      merged = Array.from(meta.notableTrades.values()).sort(
        (a, b) => a.id - b.id,
      );
    } else {
      const combined = new Map<number, AggTrade>();
      for (const t of candle.rawTrades) combined.set(t.id, t);
      for (const t of meta.notableTrades.values()) combined.set(t.id, t);
      merged = Array.from(combined.values()).sort((a, b) => a.id - b.id);
    }

    this.bubbleTradesCache.byCandle.set(candleTimeSec, merged);
    return merged;
  }

  public getBigTrades(
    filterMin: number,
    filterMax: number,
    inputMode: "base" | "quote_usd",
    limit = 60,
    mergeSweepMs = 0,
  ): AggTrade[] {
    const sig = `${this.dataRevision}|${filterMin}|${filterMax}|${inputMode}|${limit}|${mergeSweepMs}`;
    if (this.bigTradesCache && this.bigTradesCache.sig === sig) {
      return this.bigTradesCache.trades;
    }

    const result: AggTrade[] = [];
    for (let i = this.candles.length - 1; i >= 0; i--) {
      const candle = this.candles[i];
      const raw = this.getCandleTradesForBubbles(candle.time);
      if (raw.length === 0) continue;

      if (mergeSweepMs <= 0) {
        for (let j = raw.length - 1; j >= 0; j--) {
          const t = raw[j];
          const metric = inputMode === "quote_usd" ? t.quoteQty : t.qty;
          if (metric < filterMin) continue;
          if (filterMax > 0 && metric > filterMax) continue;
          result.push(t);
          if (result.length >= limit) {
            this.bigTradesCache = { sig, trades: result };
            return result;
          }
        }
        continue;
      }

      const sorted = [...raw].sort((a, b) => a.time - b.time);
      const mergedList: AggTrade[] = [];
      for (const t of sorted) {
        const prev = mergedList[mergedList.length - 1];
        if (
          prev &&
          prev.isBuyerMaker === t.isBuyerMaker &&
          t.time - prev.time <= mergeSweepMs &&
          Math.abs(t.price - prev.price) <= this.baseTick * 3
        ) {
          const totalQty = prev.qty + t.qty;
          const totalQuote = prev.quoteQty + t.quoteQty;
          mergedList[mergedList.length - 1] = {
            ...prev,
            id: t.id,
            price: totalQty > 0 ? totalQuote / totalQty : t.price,
            qty: totalQty,
            quoteQty: totalQuote,
            time: t.time,
          };
        } else {
          mergedList.push({ ...t });
        }
      }

      for (let j = mergedList.length - 1; j >= 0; j--) {
        const t = mergedList[j];
        const metric = inputMode === "quote_usd" ? t.quoteQty : t.qty;
        if (metric < filterMin) continue;
        if (filterMax > 0 && metric > filterMax) continue;
        result.push(t);
        if (result.length >= limit) {
          this.bigTradesCache = { sig, trades: result };
          return result;
        }
      }
    }

    this.bigTradesCache = { sig, trades: result };
    return result;
  }

  public getAbsorptionEvents(
    settings: Pick<
      AbsorptionSettings,
      "volumeMultiplier" | "minDeltaRatio" | "zoneHeightPct" | "lookbackCandles"
    >,
  ): AbsorptionEvent[] {
    const volMult = Math.max(1.1, settings.volumeMultiplier);
    const deltaRatio = Math.max(1.05, settings.minDeltaRatio);
    const zonePct = Math.max(10, Math.min(50, settings.zoneHeightPct));
    const lookback = Math.max(5, Math.round(settings.lookbackCandles));

    const sig = `${this.dataRevision}|${volMult}|${deltaRatio}|${zonePct}|${lookback}`;
    if (this.absorptionCache && this.absorptionCache.sig === sig) {
      return this.absorptionCache.events;
    }

    const events: AbsorptionEvent[] = [];
    const recentZoneVols: number[] = [];

    for (let i = 0; i < this.candles.length; i++) {
      const candle = this.candles[i];
      const meta = this.candleMeta.get(candle.time);
      const hasRealLevels =
        (!candle.isHistoricalSeed && !this.isCandlePartial(candle.time)) ||
        Boolean(meta?.hasRealVpLevels);
      if (!hasRealLevels || candle.levels.size < 2) {
        continue;
      }

      const range = candle.high - candle.low;
      if (range <= 0) continue;

      const zoneSpan = Math.max(this.baseTick, range * (zonePct / 100));
      const lowCutoff = candle.low + zoneSpan;
      const highCutoff = candle.high - zoneSpan;

      let lowBuy = 0;
      let lowSell = 0;
      let lowMinP = Infinity;
      let lowMaxP = -Infinity;

      let highBuy = 0;
      let highSell = 0;
      let highMinP = Infinity;
      let highMaxP = -Infinity;

      for (const cell of candle.levels.values()) {
        if (cell.price <= lowCutoff) {
          lowBuy += cell.buyVol;
          lowSell += cell.sellVol;
          if (cell.price < lowMinP) lowMinP = cell.price;
          if (cell.price > lowMaxP) lowMaxP = cell.price;
        }
        if (cell.price + this.baseTick >= highCutoff) {
          highBuy += cell.buyVol;
          highSell += cell.sellVol;
          if (cell.price < highMinP) highMinP = cell.price;
          if (cell.price > highMaxP) highMaxP = cell.price;
        }
      }

      const lowTotal = lowBuy + lowSell;
      const highTotal = highBuy + highSell;
      const candleExtremeAvg = (lowTotal + highTotal) / 2;

      if (recentZoneVols.length >= 5) {
        const baseline =
          recentZoneVols.reduce((acc, v) => acc + v, 0) / recentZoneVols.length;

        if (baseline > 0) {
          let bullishCandidate: AbsorptionEvent | null = null;
          let bearishCandidate: AbsorptionEvent | null = null;

          // Bullish absorption: aggressive sell besar di low candle, tapi close bertahan di atas zona
          if (
            lowTotal >= baseline * volMult &&
            lowSell >= Math.max(1e-8, lowBuy) * deltaRatio &&
            candle.close >= lowMaxP
          ) {
            bullishCandidate = {
              candleTime: candle.time,
              side: "bullish",
              anchorPrice: candle.low,
              lowPrice: lowMinP,
              highPrice: lowMaxP + this.baseTick,
              absorbedVol: lowTotal,
              absorbedVolume: lowTotal,
              aggressiveVol: lowSell,
              passiveVol: lowBuy,
              delta: lowBuy - lowSell,
              zoneDelta: lowBuy - lowSell,
              strength: lowTotal / baseline,
            };
          }

          // Bearish absorption: aggressive buy besar di high candle, tapi close tertekan di bawah zona
          if (
            highTotal >= baseline * volMult &&
            highBuy >= Math.max(1e-8, highSell) * deltaRatio &&
            candle.close <= highMinP
          ) {
            bearishCandidate = {
              candleTime: candle.time,
              side: "bearish",
              anchorPrice: candle.high,
              lowPrice: highMinP,
              highPrice: highMaxP + this.baseTick,
              absorbedVol: highTotal,
              absorbedVolume: highTotal,
              aggressiveVol: highBuy,
              passiveVol: highSell,
              delta: highBuy - highSell,
              zoneDelta: highBuy - highSell,
              strength: highTotal / baseline,
            };
          }

          if (bullishCandidate && bearishCandidate) {
            events.push(
              bullishCandidate.strength >= bearishCandidate.strength
                ? bullishCandidate
                : bearishCandidate,
            );
          } else if (bullishCandidate) {
            events.push(bullishCandidate);
          } else if (bearishCandidate) {
            events.push(bearishCandidate);
          }
        }
      }

      if (candleExtremeAvg > 0) {
        recentZoneVols.push(candleExtremeAvg);
        if (recentZoneVols.length > lookback) {
          recentZoneVols.shift();
        }
      }
    }

    this.absorptionCache = { sig, events };
    return events;
  }

  public getDeltaExhaustionEvents(
    settings: Pick<
      DeltaExhaustionSettings,
      | "enableDivergence"
      | "enableExhaustion"
      | "swingLookback"
      | "minDeltaPct"
      | "exhaustionZonePct"
      | "maxTipVolumeRatio"
    >,
  ): DeltaExhaustionEvent[] {
    const useDiv = Boolean(settings.enableDivergence);
    const useExh = Boolean(settings.enableExhaustion);
    if (!useDiv && !useExh) return [];

    const lookback = Math.max(
      2,
      Math.min(30, Math.round(settings.swingLookback)),
    );
    const minDeltaFrac = Math.max(
      0.01,
      Math.min(0.8, settings.minDeltaPct / 100),
    );
    const zonePct = Math.max(10, Math.min(45, settings.exhaustionZonePct));
    const maxTipRatio = Math.max(
      0.05,
      Math.min(0.95, settings.maxTipVolumeRatio),
    );

    const sig = `${this.dataRevision}|${useDiv ? 1 : 0}|${useExh ? 1 : 0}|${lookback}|${minDeltaFrac}|${zonePct}|${maxTipRatio}`;
    if (this.deltaExhaustionCache && this.deltaExhaustionCache.sig === sig) {
      return this.deltaExhaustionCache.events;
    }

    const events: DeltaExhaustionEvent[] = [];

    for (let i = lookback; i < this.candles.length; i++) {
      const candle = this.candles[i];
      const meta = this.candleMeta.get(candle.time);
      const hasRealLevels =
        (!candle.isHistoricalSeed && !this.isCandlePartial(candle.time)) ||
        Boolean(meta?.hasRealVpLevels);

      const range = candle.high - candle.low;
      if (range <= 0) continue;

      // Cek apakah candle membuat local swing high atau swing low dalam window lookback
      let isLocalHigh = true;
      let isLocalLow = true;
      for (let j = i - lookback; j < i; j++) {
        if (this.candles[j].high > candle.high) isLocalHigh = false;
        if (this.candles[j].low < candle.low) isLocalLow = false;
        if (!isLocalHigh && !isLocalLow) break;
      }

      if (!isLocalHigh && !isLocalLow) continue;

      const totalVol = candle.buyVol + candle.sellVol;
      const deltaFrac = totalVol > 0 ? Math.abs(candle.delta) / totalVol : 0;

      // 1. Delta Divergence (memakai data volume/delta real, bukan seed sintetis)
      let bullDiv = false;
      let bearDiv = false;
      if (
        useDiv &&
        hasRealLevels &&
        totalVol > 0 &&
        deltaFrac >= minDeltaFrac
      ) {
        if (isLocalHigh && candle.close >= candle.open && candle.delta < 0) {
          bearDiv = true;
        }
        if (isLocalLow && candle.close <= candle.open && candle.delta > 0) {
          bullDiv = true;
        }
      }

      // 2. Aggressive Exhaustion di ujung wick (resolusi baseTick)
      let bullExh = false;
      let bearExh = false;
      let bullTipRatio = 1;
      let bearTipRatio = 1;

      if (useExh && hasRealLevels && candle.levels.size >= 4) {
        const zoneSpan = Math.max(this.baseTick, range * (zonePct / 100));
        const lowCutoff = candle.low + zoneSpan;
        const highCutoff = candle.high - zoneSpan;

        let totalBuyAll = 0;
        let totalSellAll = 0;
        let tipSellLow = 0;
        let lowBins = 0;
        let tipBuyHigh = 0;
        let highBins = 0;

        for (const cell of candle.levels.values()) {
          totalBuyAll += cell.buyVol;
          totalSellAll += cell.sellVol;
          if (cell.price <= lowCutoff) {
            tipSellLow += cell.sellVol;
            lowBins++;
          }
          if (cell.price + this.baseTick >= highCutoff) {
            tipBuyHigh += cell.buyVol;
            highBins++;
          }
        }

        const binCount = candle.levels.size;
        const avgBuyPerBin = totalBuyAll / binCount;
        const avgSellPerBin = totalSellAll / binCount;

        if (isLocalHigh && highBins > 0 && avgBuyPerBin > 0) {
          const tipAvgBuy = tipBuyHigh / highBins;
          bearTipRatio = tipAvgBuy / avgBuyPerBin;
          if (
            bearTipRatio <= maxTipRatio &&
            candle.high > Math.max(candle.open, candle.close)
          ) {
            bearExh = true;
          }
        }

        if (isLocalLow && lowBins > 0 && avgSellPerBin > 0) {
          const tipAvgSell = tipSellLow / lowBins;
          bullTipRatio = tipAvgSell / avgSellPerBin;
          if (
            bullTipRatio <= maxTipRatio &&
            candle.low < Math.min(candle.open, candle.close)
          ) {
            bullExh = true;
          }
        }
      }

      if (bearDiv || bearExh) {
        events.push({
          candleTime: candle.time,
          side: "bearish",
          kind:
            bearDiv && bearExh ? "both" : bearDiv ? "divergence" : "exhaustion",
          anchorPrice: candle.high,
          candleDelta: candle.delta,
          candleVolume: totalVol,
          tipVolumeRatio: bearTipRatio,
          swingBars: lookback,
        });
      }

      if (bullDiv || bullExh) {
        events.push({
          candleTime: candle.time,
          side: "bullish",
          kind:
            bullDiv && bullExh ? "both" : bullDiv ? "divergence" : "exhaustion",
          anchorPrice: candle.low,
          candleDelta: candle.delta,
          candleVolume: totalVol,
          tipVolumeRatio: bullTipRatio,
          swingBars: lookback,
        });
      }
    }

    this.deltaExhaustionCache = { sig, events };
    return events;
  }

  public seedOpenInterest(points: OpenInterestPoint[]): void {
    if (points.length === 0) return;
    for (const pt of points) {
      const bucketTime = getBucketTimestampSec(pt.time * 1000, this.timeframe);
      this.openInterestMap.set(bucketTime, {
        time: bucketTime,
        openInterest: pt.openInterest,
        oiDelta: pt.oiDelta,
      });
    }
    this.oiSortedCache = null;
    this.dataRevision++;
  }

  public processOpenInterest(point: OpenInterestPoint): void {
    const bucketTime = getBucketTimestampSec(point.time * 1000, this.timeframe);
    this.openInterestMap.set(bucketTime, {
      time: bucketTime,
      openInterest: point.openInterest,
      oiDelta: point.oiDelta,
    });
    this.oiSortedCache = null;
    this.dataRevision++;
  }

  public getOpenInterestPoints(): OpenInterestPoint[] {
    if (this.oiSortedCache && this.oiSortedCache.rev === this.dataRevision) {
      return this.oiSortedCache.points;
    }
    const points = Array.from(this.openInterestMap.values()).sort(
      (a, b) => a.time - b.time,
    );
    this.oiSortedCache = { rev: this.dataRevision, points };
    return points;
  }

  public getOpenInterestAt(
    candleTimeSec: number,
  ): OpenInterestPoint | undefined {
    return this.openInterestMap.get(candleTimeSec);
  }

  private insertLiquidationInternal(event: LiquidationEvent): boolean {
    if (this.seenLiquidationIds.has(event.id)) return false;
    this.seenLiquidationIds.add(event.id);
    if (this.seenLiquidationIds.size > 10000) {
      const firstId = this.seenLiquidationIds.values().next().value;
      if (firstId !== undefined) this.seenLiquidationIds.delete(firstId);
    }

    const bucketTime = getBucketTimestampSec(event.time, this.timeframe);
    const normalized: LiquidationEvent =
      event.candleTime === bucketTime
        ? event
        : { ...event, candleTime: bucketTime };

    let list = this.liquidationsByCandle.get(bucketTime);
    if (!list) {
      list = [];
      this.liquidationsByCandle.set(bucketTime, list);
    }
    list.push(normalized);
    return true;
  }

  public seedLiquidations(events: LiquidationEvent[]): void {
    if (events.length === 0) return;
    let inserted = 0;
    for (const ev of events) {
      if (this.insertLiquidationInternal(ev)) {
        inserted++;
      }
    }
    if (inserted > 0) {
      this.liqCache = null;
      this.dataRevision++;
    }
  }

  public processLiquidation(event: LiquidationEvent): void {
    if (this.insertLiquidationInternal(event)) {
      this.liqCache = null;
      this.dataRevision++;
    }
  }

  public getLiquidationEvents(
    minNotionalUsd = 0,
    limit = 500,
  ): LiquidationEvent[] {
    const sig = `${this.dataRevision}|${minNotionalUsd}|${limit}`;
    if (this.liqCache && this.liqCache.sig === sig) {
      return this.liqCache.events;
    }

    const collected: LiquidationEvent[] = [];
    for (let i = this.candles.length - 1; i >= 0; i--) {
      const candle = this.candles[i];
      const bucketEvents = this.liquidationsByCandle.get(candle.time);
      if (!bucketEvents || bucketEvents.length === 0) continue;

      for (let j = bucketEvents.length - 1; j >= 0; j--) {
        const ev = bucketEvents[j];
        if (ev.notionalUsd < minNotionalUsd) continue;
        collected.push(ev);
        if (collected.length >= limit) break;
      }
      if (collected.length >= limit) break;
    }

    collected.sort((a, b) => a.time - b.time);
    this.liqCache = { sig, events: collected };
    return collected;
  }
}
