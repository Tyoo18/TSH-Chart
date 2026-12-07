import type {
  AggTrade,
  FootprintCandle,
  FootprintCell,
  Timeframe,
} from "../types/market";

const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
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
      const existing = this.candles.get(k.time);
      if (existing) continue;

      this.candles.set(k.time, {
        time: k.time,
        open: k.open,
        high: k.high,
        low: k.low,
        close: k.close,
        volume: k.volume,
        buyVol: k.buyVol,
        sellVol: k.sellVol,
        delta: k.buyVol - k.sellVol,
        levels: new Map<number, FootprintCell>(),
      });
    }
    this.trimOldCandles();
  }

  public seedRecentTrades(trades: AggTrade[]): void {
    // Simpan urutan terbaru di index 0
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

    // 2. Cari atau buat candle sesuai bucket timeframe
    const bucketTime = this.getCandleBucketTime(trade.time);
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
        levels: new Map<number, FootprintCell>(),
      };
      this.candles.set(bucketTime, candle);
      this.trimOldCandles();
    }

    // 3. Update OHLC & Volume/Delta agregat candle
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

    // 5. Hitung ulang Diagonal Imbalance (priceBin & 1 tick di atasnya)
    const aboveBin = this.quantizePrice(priceBin + this.tickSize);
    this.recalculateCellImbalance(candle, priceBin);
    this.recalculateCellImbalance(candle, aboveBin);

    return candle;
  }

  private recalculateCellImbalance(
    candle: FootprintCandle,
    priceBin: number,
  ): void {
    const cell = candle.levels.get(priceBin);
    if (!cell) return;

    const belowBin = this.quantizePrice(priceBin - this.tickSize);
    const belowCell = candle.levels.get(belowBin);

    // Diagonal Imbalance standar:
    // Buy di harga P dibandingkan dengan Sell di harga P - tickSize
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

  public getCandleByTime(time: number): FootprintCandle | undefined {
    return this.candles.get(time);
  }

  public getRecentTrades(): AggTrade[] {
    return this.recentTrades;
  }
}
