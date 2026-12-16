import type {
  LiquidityHeatmapSettings,
  LiquidityWallTrack,
  OrderBookLevel,
  OrderBookSnapshot,
  Timeframe,
} from "../types/market";

const TIMEFRAME_SECONDS: Record<string, number> = {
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
};

const MAX_CLOSED_TRACKS = 240;
const RELEASE_HYSTERESIS_RATIO = 0.65;

export function getDefaultHeatmapWallUsd(symbol: string): number {
  const sym = symbol.toUpperCase();
  if (sym.startsWith("BTC")) return 1_500_000;
  if (sym.startsWith("ETH")) return 750_000;
  if (sym.startsWith("XAU")) return 400_000;
  if (sym.startsWith("SOL")) return 350_000;
  return 150_000;
}

export function getDefaultHeatmapBinMultiplier(symbol: string): number {
  const sym = symbol.toUpperCase();
  if (sym.startsWith("BTC")) return 50; // 0.1 * 50 = $5.00 bin
  if (sym.startsWith("ETH")) return 50; // 0.01 * 50 = $0.50 bin
  if (sym.startsWith("XAU")) return 25; // 0.01 * 25 = $0.25 bin
  return 20;
}

interface BinnedLevel {
  binIndex: number;
  priceLow: number;
  priceHigh: number;
  midPrice: number;
  usd: number;
}

export class LiquidityHeatmapTracker {
  private symbol: string;
  private baseTick: number;
  private timeframeSec: number;
  private binMultiplier: number;
  private minWallUsd: number;

  private fullBids: OrderBookLevel[] = [];
  private fullAsks: OrderBookLevel[] = [];
  private latestBestBid = 0;
  private latestBestAsk = 0;
  private lastTradePrice = 0;

  private activeTracks = new Map<string, LiquidityWallTrack>();
  private closedTracks: LiquidityWallTrack[] = [];
  private revision = 0;

  constructor(
    symbol: string,
    baseTick: number,
    timeframe: Timeframe,
    binMultiplier?: number,
    minWallUsd?: number,
  ) {
    this.symbol = symbol.toUpperCase();
    this.baseTick = Math.max(1e-8, baseTick);
    this.timeframeSec = TIMEFRAME_SECONDS[timeframe] ?? 60;
    this.binMultiplier = Math.max(
      1,
      Math.round(binMultiplier ?? getDefaultHeatmapBinMultiplier(this.symbol)),
    );
    this.minWallUsd =
      minWallUsd && minWallUsd > 0
        ? minWallUsd
        : getDefaultHeatmapWallUsd(this.symbol);
  }

  public getRevision(): number {
    return this.revision;
  }

  public reset(symbol: string, baseTick: number, timeframe: Timeframe): void {
    this.symbol = symbol.toUpperCase();
    this.baseTick = Math.max(1e-8, baseTick);
    this.timeframeSec = TIMEFRAME_SECONDS[timeframe] ?? 60;
    this.fullBids = [];
    this.fullAsks = [];
    this.latestBestBid = 0;
    this.latestBestAsk = 0;
    this.lastTradePrice = 0;
    this.activeTracks.clear();
    this.closedTracks = [];
    this.revision++;
  }

  public setTimeframe(timeframe: Timeframe): void {
    this.timeframeSec = TIMEFRAME_SECONDS[timeframe] ?? 60;
  }

  public updateConfig(settings: LiquidityHeatmapSettings): void {
    const nextMultiplier = Math.max(
      1,
      Math.round(
        settings.binMultiplier > 0
          ? settings.binMultiplier
          : getDefaultHeatmapBinMultiplier(this.symbol),
      ),
    );
    const nextThreshold =
      settings.minWallUsd > 0
        ? settings.minWallUsd
        : getDefaultHeatmapWallUsd(this.symbol);

    const binChanged = nextMultiplier !== this.binMultiplier;
    const thresholdChanged = nextThreshold !== this.minWallUsd;

    if (!binChanged && !thresholdChanged) return;

    this.binMultiplier = nextMultiplier;
    this.minWallUsd = nextThreshold;

    if (binChanged) {
      this.activeTracks.clear();
      this.closedTracks = [];
    }

    if (this.fullBids.length > 0 || this.fullAsks.length > 0) {
      this.evaluateBook(Date.now());
    }
  }

  public onTradePrice(price: number): void {
    if (Number.isFinite(price) && price > 0) {
      this.lastTradePrice = price;
    }
  }

  /**
   * Menerima snapshot REST depth (misal 500 level) untuk menjangkau harga jauh di atas/bawah candle.
   */
  public ingestFullDepth(
    snapshot: OrderBookSnapshot,
    nowMs = Date.now(),
  ): void {
    this.fullBids = snapshot.bids
      .filter((l) => l.price > 0 && l.qty > 0)
      .sort((a, b) => b.price - a.price);
    this.fullAsks = snapshot.asks
      .filter((l) => l.price > 0 && l.qty > 0)
      .sort((a, b) => a.price - b.price);

    if (this.fullBids.length > 0) this.latestBestBid = this.fullBids[0].price;
    if (this.fullAsks.length > 0) this.latestBestAsk = this.fullAsks[0].price;

    this.evaluateBook(nowMs);
  }

  /**
   * Menggabungkan update cepat @depth20@100ms ke zona harga terdekat agar reaksi & pull terdeteksi instan.
   */
  public ingestTopDepth(
    topSnapshot: OrderBookSnapshot,
    nowMs = Date.now(),
  ): void {
    const topBids = topSnapshot.bids
      .filter((l) => l.price > 0 && l.qty > 0)
      .sort((a, b) => b.price - a.price);
    const topAsks = topSnapshot.asks
      .filter((l) => l.price > 0 && l.qty > 0)
      .sort((a, b) => a.price - b.price);

    if (topBids.length > 0) this.latestBestBid = topBids[0].price;
    if (topAsks.length > 0) this.latestBestAsk = topAsks[0].price;

    if (this.fullBids.length === 0 && this.fullAsks.length === 0) {
      this.fullBids = topBids;
      this.fullAsks = topAsks;
      this.evaluateBook(nowMs);
      return;
    }

    if (topBids.length > 0) {
      const lowestTopBid = topBids[topBids.length - 1].price;
      const deeperBids = this.fullBids.filter(
        (l) =>
          l.price < lowestTopBid &&
          (this.latestBestAsk <= 0 || l.price < this.latestBestAsk),
      );
      this.fullBids = [...topBids, ...deeperBids];
    }

    if (topAsks.length > 0) {
      const highestTopAsk = topAsks[topAsks.length - 1].price;
      const deeperAsks = this.fullAsks.filter(
        (l) =>
          l.price > highestTopAsk &&
          (this.latestBestBid <= 0 || l.price > this.latestBestBid),
      );
      this.fullAsks = [...topAsks, ...deeperAsks];
    }

    this.evaluateBook(nowMs);
  }

  private getBinSize(): number {
    return Number((this.baseTick * this.binMultiplier).toPrecision(8));
  }

  private aggregateSide(levels: OrderBookLevel[]): Map<number, BinnedLevel> {
    const binSize = this.getBinSize();
    const bins = new Map<number, BinnedLevel>();

    for (let i = 0; i < levels.length; i++) {
      const { price, qty } = levels[i];
      if (price <= 0 || qty <= 0) continue;

      const binIndex = Math.floor((price + binSize * 1e-9) / binSize);
      const usd = price * qty;
      const existing = bins.get(binIndex);

      if (existing) {
        existing.usd += usd;
      } else {
        const priceLow = Number((binIndex * binSize).toPrecision(8));
        const priceHigh = Number(((binIndex + 1) * binSize).toPrecision(8));
        bins.set(binIndex, {
          binIndex,
          priceLow,
          priceHigh,
          midPrice: Number(((priceLow + priceHigh) * 0.5).toPrecision(8)),
          usd,
        });
      }
    }

    return bins;
  }

  private evaluateBook(nowMs: number): void {
    const currentCandleTime =
      Math.floor(Math.floor(nowMs / 1000) / this.timeframeSec) *
      this.timeframeSec;

    const bidBins = this.aggregateSide(this.fullBids);
    const askBins = this.aggregateSide(this.fullAsks);

    let mutated = false;
    const seenKeys = new Set<string>();

    const processSide = (
      side: "bid" | "ask",
      bins: Map<number, BinnedLevel>,
    ) => {
      for (const [binIndex, bin] of bins.entries()) {
        // Hindari level cross-spread akibat latensi jaringan
        if (
          side === "bid" &&
          this.latestBestAsk > 0 &&
          bin.priceLow >= this.latestBestAsk
        ) {
          continue;
        }
        if (
          side === "ask" &&
          this.latestBestBid > 0 &&
          bin.priceHigh <= this.latestBestBid
        ) {
          continue;
        }

        const key = `${side}:${binIndex}`;
        const existing = this.activeTracks.get(key);

        if (bin.usd >= this.minWallUsd) {
          seenKeys.add(key);
          if (existing) {
            const prevEnd = existing.endTime;
            const prevPeak = existing.peakUsd;
            existing.endTime = Math.max(existing.endTime, currentCandleTime);
            existing.currentUsd = bin.usd;
            existing.peakUsd = Math.max(existing.peakUsd, bin.usd);
            if (existing.endTime !== prevEnd || existing.peakUsd !== prevPeak) {
              mutated = true;
            }
          } else {
            this.activeTracks.set(key, {
              id: `${key}:${currentCandleTime}`,
              side,
              priceLow: bin.priceLow,
              priceHigh: bin.priceHigh,
              midPrice: bin.midPrice,
              startTime: currentCandleTime,
              endTime: currentCandleTime,
              peakUsd: bin.usd,
              currentUsd: bin.usd,
              isActive: true,
              isPulled: false,
            });
            mutated = true;
          }
        } else if (
          existing &&
          bin.usd >= this.minWallUsd * RELEASE_HYSTERESIS_RATIO
        ) {
          // Masih dalam batas hysteresis agar tidak kedip-kedip
          seenKeys.add(key);
          existing.endTime = Math.max(existing.endTime, currentCandleTime);
          existing.currentUsd = bin.usd;
        }
      }
    };

    processSide("bid", bidBins);
    processSide("ask", askBins);

    // Cek wall yang menghilang (kemakan order vs ditarik / pulled)
    for (const [key, track] of this.activeTracks.entries()) {
      if (seenKeys.has(key)) continue;

      const wasTouched =
        track.side === "bid"
          ? (this.latestBestBid > 0 && this.latestBestBid <= track.priceHigh) ||
            (this.lastTradePrice > 0 && this.lastTradePrice <= track.priceHigh)
          : (this.latestBestAsk > 0 && this.latestBestAsk >= track.priceLow) ||
            (this.lastTradePrice > 0 && this.lastTradePrice >= track.priceLow);

      track.isActive = false;
      track.currentUsd = 0;
      track.endTime = Math.max(track.endTime, currentCandleTime);

      if (!wasTouched) {
        track.isPulled = true;
        track.pulledTime = currentCandleTime;
      }

      this.closedTracks.push(track);
      this.activeTracks.delete(key);
      mutated = true;
    }

    if (this.closedTracks.length > MAX_CLOSED_TRACKS) {
      this.closedTracks.splice(0, this.closedTracks.length - MAX_CLOSED_TRACKS);
    }

    if (mutated) {
      this.revision++;
    }
  }

  public getTracks(settings: LiquidityHeatmapSettings): LiquidityWallTrack[] {
    const minBars = Math.max(1, settings.minPersistBars || 1);
    const minDurationSec = (minBars - 1) * this.timeframeSec;
    const maxTracks = Math.max(5, settings.maxTracks || 40);

    const all: LiquidityWallTrack[] = [];

    for (const track of this.activeTracks.values()) {
      if (track.endTime - track.startTime >= minDurationSec) {
        all.push(track);
      }
    }

    for (let i = this.closedTracks.length - 1; i >= 0; i--) {
      const track = this.closedTracks[i];
      if (track.endTime - track.startTime >= minDurationSec) {
        all.push(track);
      }
    }

    if (all.length <= maxTracks) return all;

    // Prioritaskan wall aktif & nominal peakUsd terbesar agar layar tidak penuh
    return all
      .sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        return b.peakUsd - a.peakUsd;
      })
      .slice(0, maxTracks);
  }
}
