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
  time: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  buyVol: number;
  sellVol: number;
}

export class CandleAggregator {
  private candles = new Map<number, FootprintCandle>();
  private recentTrades: AggTrade[] = [];
  private timeframe: Timeframe;
  private tickSize: number;
  private latestCandleTime = 0;
  private readonly maxCandles = 400;
  private readonly maxTapeSize = 150;
  private readonly imbalanceRatio = 3;

  constructor(timeframe: Timeframe, tickSize: number) {
    this.timeframe = timeframe;
    this.tickSize = tickSize;
  }

  public reset(timeframe: Timeframe, tickSize: number): void {
    this.timeframe = timeframe;
    this.tickSize = tickSize;
    this.candles.clear();
    this.recentTrades = [];
    this.latestCandleTime = 0;
  }

  public getTimeframeSeconds(): number {
    return TIMEFRAME_SECONDS[this.timeframe];
  }

  public getCandleBucketTime(timestampMs: number): number {
    const tfSec = TIMEFRAME_SECONDS[this.timeframe];
    const tsSec = Math.floor(timestampMs / 1000);
    return Math.floor(tsSec / tfSec) * tfSec;
  }

  public quantizePrice(price: number): number {
    const decimals =
      this.tickSize < 1 ? Math.ceil(-Math.log10(this.tickSize)) : 0;
    const binned = Math.floor(price / this.tickSize) * this.tickSize;
    return Number(binned.toFixed(decimals));
  }

  public seedHistoricalCandles(klines: HistoricalKline[]): void {
    for (const k of klines) {
      if (this.candles.has(k.time)) continue;

      const levels = this.buildSeededLevels(k);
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
        levels,
      };

      this.candles.set(k.time, candle);
      if (k.time > this.latestCandleTime) {
        this.latestCandleTime = k.time;
      }
    }
    this.trimOldCandles();
  }

  /**
   * Distribusi volume awal pada candle historis agar Footprint langsung terbaca
   * saat zoom-in tanpa harus menunggu puluhan menit candle baru tutup.
   */
  private buildSeededLevels(k: HistoricalKline): Map<number, FootprintCell> {
    const levels = new Map<number, FootprintCell>();
    const lowBin = this.quantizePrice(k.low);
    const highBin = this.quantizePrice(k.high);

    const bins: number[] = [];
    const maxBins = 40;
    const stepCount = Math.max(
      1,
      Math.round((highBin - lowBin) / this.tickSize) + 1,
    );
    const stride = stepCount > maxBins ? Math.ceil(stepCount / maxBins) : 1;

    for (
      let p = lowBin;
      p <= highBin + this.tickSize * 0.1;
      p += this.tickSize * stride
    ) {
      bins.push(this.quantizePrice(p));
    }
    if (bins.length === 0) {
      bins.push(lowBin);
    }

    const bodyMin = Math.min(k.open, k.close);
    const bodyMax = Math.max(k.open, k.close);
    const weights = bins.map((p) => (p >= bodyMin && p <= bodyMax ? 2.4 : 1.0));
    const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

    bins.forEach((priceBin, idx) => {
      const share = weights[idx] / totalWeight;
      const buyVol = k.buyVol * share;
      const sellVol = k.sellVol * share;
      levels.set(priceBin, {
        price: priceBin,
        buyVol,
        sellVol,
        delta: buyVol - sellVol,
        buyImbalance: false,
        sellImbalance: false,
      });
    });

    for (const p of bins) {
      this.recalculateCellImbalance(levels, p);
    }

    return levels;
  }

  public seedRecentTrades(trades: AggTrade[]): void {
    this.recentTrades = [...trades]
      .sort((a, b) => b.time - a.time)
      .slice(0, this.maxTapeSize);
  }

  public processTrade(trade: AggTrade): FootprintCandle {
    // 1. Update ring buffer Live Tape
    this.recentTrades.unshift(trade);
    if (this.recentTrades.length > this.maxTapeSize) {
      this.recentTrades.length = this.maxTapeSize;
    }

    // 2. Pastikan bucket waktu tidak mundur dari candle terbaru (anti-freeze LWC)
    const rawBucket = this.getCandleBucketTime(trade.time);
    const bucketTime =
      this.latestCandleTime > 0 && rawBucket < this.latestCandleTime
        ? this.latestCandleTime
        : rawBucket;

    let candle = this.candles.get(bucketTime);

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
        levels: new Map<number, FootprintCell>(),
      };
      this.candles.set(bucketTime, candle);
      this.latestCandleTime = bucketTime;
      this.trimOldCandles();
    } else if (candle.isHistoricalSeed) {
      // Hapus estimasi historis pada candle aktif begitu tick live pertama masuk
      candle.isHistoricalSeed = false;
      candle.levels.clear();
      candle.volume = 0;
      candle.buyVol = 0;
      candle.sellVol = 0;
      candle.delta = 0;
    }

    if (bucketTime > this.latestCandleTime) {
      this.latestCandleTime = bucketTime;
    }

    // 3. Update OHLC & Volume/Delta
    if (trade.price > candle.high) candle.high = trade.price;
    if (trade.price < candle.low) candle.low = trade.price;
    candle.close = trade.price;
    candle.volume += trade.qty;

    const isBuyAggressor = !trade.isBuyerMaker;
    if (isBuyAggressor) {
      candle.buyVol += trade.qty;
    } else {
      candle.sellVol += trade.qty;
    }
    candle.delta = candle.buyVol - candle.sellVol;

    // 4. Masukkan ke price bin Footprint
    const priceBin = this.quantizePrice(trade.price);
    let cell = candle.levels.get(priceBin);
    if (!cell) {
      cell = {
        price: priceBin,
        buyVol: 0,
        sellVol: 0,
        delta: 0,
        buyImbalance: false,
        sellImbalance: false,
      };
      candle.levels.set(priceBin, cell);
    }

    if (isBuyAggressor) {
      cell.buyVol += trade.qty;
    } else {
      cell.sellVol += trade.qty;
    }
    cell.delta = cell.buyVol - cell.sellVol;

    // 5. Hitung ulang Diagonal Imbalance
    const aboveBin = this.quantizePrice(priceBin + this.tickSize);
    this.recalculateCellImbalance(candle.levels, priceBin);
    this.recalculateCellImbalance(candle.levels, aboveBin);

    return candle;
  }

  private recalculateCellImbalance(
    levels: Map<number, FootprintCell>,
    priceBin: number,
  ): void {
    const cell = levels.get(priceBin);
    if (!cell) return;

    const belowBin = this.quantizePrice(priceBin - this.tickSize);
    const belowCell = levels.get(belowBin);

    if (belowCell && belowCell.sellVol > 0) {
      cell.buyImbalance =
        cell.buyVol >= belowCell.sellVol * this.imbalanceRatio;
      belowCell.sellImbalance =
        belowCell.sellVol >= cell.buyVol * this.imbalanceRatio;
    } else {
      cell.buyImbalance = false;
      if (belowCell) belowCell.sellImbalance = false;
    }
  }

  private trimOldCandles(): void {
    if (this.candles.size <= this.maxCandles) return;
    const sortedKeys = Array.from(this.candles.keys()).sort((a, b) => a - b);
    const excess = sortedKeys.length - this.maxCandles;
    for (let i = 0; i < excess; i++) {
      this.candles.delete(sortedKeys[i]);
    }
  }

  public getCandles(): FootprintCandle[] {
    return Array.from(this.candles.values()).sort((a, b) => a.time - b.time);
  }

  public getLatestCandle(): FootprintCandle | undefined {
    if (this.latestCandleTime === 0) return undefined;
    return this.candles.get(this.latestCandleTime);
  }

  public getRecentTrades(): AggTrade[] {
    return this.recentTrades;
  }
}
