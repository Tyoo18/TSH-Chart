import type {
  AggTrade,
  IcebergDetectorSettings,
  HeatmapCandleColumn,
  LiquidityEvent,
  OrderBookLevel,
  PairSymbol,
  Timeframe,
} from "../types/market";
import { TIMEFRAME_SECONDS } from "./CandleAggregator";

const HEATMAP_IDB_NAME = "tsh_heatmap_db_v1";
const HEATMAP_IDB_VERSION = 2;
const STORE_COLUMNS = "heatmap_columns";
const STORE_EVENTS = "heatmap_events";

const MAX_RING_SLICES = 1800;
const MAX_EVENTS = 600;
const MAX_TICKS_AROUND_MID = 180;
const TRADE_WINDOW_MS = 20_000;
const PULLED_WINDOW_MS = 2_500;
const IDB_FLUSH_INTERVAL_MS = 2_500;

interface StoredColumnRecord extends HeatmapCandleColumn {
  symbol: string;
  timeframe: Timeframe;
  sliceTime: number;
}

interface StoredEventRecord extends LiquidityEvent {
  symbol: string;
  timeframe: Timeframe;
}

interface LevelTradeAccumulator {
  executedQty: number;
  initialVisibleQty: number;
  windowStartMs: number;
  lastTradeMs: number;
}

interface WallSnapshot {
  peakQty: number;
  lastQty: number;
  lastSeenMs: number;
  peakTimeMs: number;
}

export function getSliceSecondsForTimeframe(timeframe: Timeframe): number {
  if (timeframe === "1m") return 5;
  if (timeframe === "3m") return 10;
  if (timeframe === "5m") return 15;
  if (timeframe === "15m") return 30;
  if (timeframe === "30m") return 60;
  const tfSec = TIMEFRAME_SECONDS[timeframe];
  return Math.max(60, Math.floor(tfSec / 20));
}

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

function quantizeWithTick(price: number, tickSize: number): number {
  const decimals =
    tickSize < 1 ? Math.max(0, Math.min(8, Math.ceil(-Math.log10(tickSize) - 1e-9))) : 0;
  const bucket = Math.floor((price + tickSize * 0.0001) / tickSize) * tickSize;
  return Number(bucket.toFixed(decimals));
}

let heatmapDbPromise: Promise<IDBDatabase | null> | null = null;

function openHeatmapDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (heatmapDbPromise) return heatmapDbPromise;

  heatmapDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(HEATMAP_IDB_NAME, HEATMAP_IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (db.objectStoreNames.contains(STORE_COLUMNS)) {
          db.deleteObjectStore(STORE_COLUMNS);
        }
        const colStore = db.createObjectStore(STORE_COLUMNS, {
          keyPath: ["symbol", "timeframe", "sliceTime"],
        });
        colStore.createIndex("by_sym_tf", ["symbol", "timeframe"], {
          unique: false,
        });

        if (!db.objectStoreNames.contains(STORE_EVENTS)) {
          const evStore = db.createObjectStore(STORE_EVENTS, {
            keyPath: ["symbol", "timeframe", "id"],
          });
          evStore.createIndex("by_sym_tf", ["symbol", "timeframe"], {
            unique: false,
          });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        heatmapDbPromise = null;
        resolve(null);
      };
    } catch {
      heatmapDbPromise = null;
      resolve(null);
    }
  });

  return heatmapDbPromise;
}

export class LiquidityHeatmapEngine {
  private symbol: PairSymbol = "XAUUSDT";
  private timeframe: Timeframe = "1m";
  private tickSize = 1;
  private sessionToken = 0;

  private columns: HeatmapCandleColumn[] = [];
  private columnMap = new Map<number, HeatmapCandleColumn>(); // keyed by sliceTime
  private events: LiquidityEvent[] = [];
  private eventMap = new Map<string, LiquidityEvent>();

  private currentBids = new Map<number, number>();
  private currentAsks = new Map<number, number>();
  private bidWallTrackers = new Map<number, WallSnapshot>();
  private askWallTrackers = new Map<number, WallSnapshot>();

  private bidTradeAcc = new Map<number, LevelTradeAccumulator>();
  private askTradeAcc = new Map<number, LevelTradeAccumulator>();

  private medianLevelQty = 0;
  private p90LevelQty = 0;
  private sortedScaleQtys: number[] = [];
  private dirtyColumns = new Set<number>(); // sliceTime
  private dirtyEvents = new Set<string>();
  private flushTimer: number | null = null;
  private revision = 0;
  private onRevisionChange?: () => void;

  constructor(onRevisionChange?: () => void) {
    this.onRevisionChange = onRevisionChange;
  }

  public getRevision(): number {
    return this.revision;
  }

  public getTimeframe(): Timeframe {
    return this.timeframe;
  }

  public getSliceIntervalSec(): number {
    return getSliceSecondsForTimeframe(this.timeframe);
  }

  public getColumns(): HeatmapCandleColumn[] {
    return this.columns;
  }

  public getLatestColumn(): HeatmapCandleColumn | undefined {
    return this.columns.length > 0
      ? this.columns[this.columns.length - 1]
      : undefined;
  }

  public getEvents(): LiquidityEvent[] {
    return this.events;
  }

  public getMedianLevelQty(): number {
    return this.medianLevelQty;
  }

  public getScaleStats(
    cutoffPct: number,
    maxWallMultiplier: number,
  ): { minVisibleQty: number; maxScaleQty: number } {
    const arr = this.sortedScaleQtys;
    if (arr.length === 0) {
      return { minVisibleQty: 0, maxScaleQty: 1 };
    }
    const cutoffIdx = Math.min(
      arr.length - 1,
      Math.floor((arr.length * Math.max(0, Math.min(85, cutoffPct))) / 100),
    );
    const minVisibleQty = arr[cutoffIdx] ?? 0;
    const medianQty = arr[Math.floor(arr.length * 0.5)] || minVisibleQty || 1;
    const p95Qty = arr[Math.floor(arr.length * 0.95)] || medianQty * 3;
    const maxScaleQty = Math.max(
      minVisibleQty * 1.5,
      Math.min(p95Qty * 1.25, medianQty * Math.max(2, maxWallMultiplier)),
    );
    return { minVisibleQty, maxScaleQty };
  }

  private recomputeScaleStats(): void {
    const start = Math.max(0, this.columns.length - 40);
    const sample: number[] = [];
    for (let i = start; i < this.columns.length; i++) {
      const col = this.columns[i];
      for (const q of Object.values(col.bids)) {
        if (q > 0) sample.push(q);
      }
      for (const q of Object.values(col.asks)) {
        if (q > 0) sample.push(q);
      }
    }
    sample.sort((a, b) => a - b);
    this.sortedScaleQtys = sample;
  }

  public reset(
    symbol: PairSymbol,
    timeframe: Timeframe,
    tickSize: number,
  ): void {
    this.flushPendingToIdb();
    this.sessionToken++;
    this.symbol = symbol;
    this.timeframe = timeframe;
    this.tickSize = Math.max(0.0001, tickSize);

    this.columns = [];
    this.columnMap.clear();
    this.events = [];
    this.eventMap.clear();
    this.currentBids.clear();
    this.currentAsks.clear();
    this.bidWallTrackers.clear();
    this.askWallTrackers.clear();
    this.bidTradeAcc.clear();
    this.askTradeAcc.clear();
    this.dirtyColumns.clear();
    this.dirtyEvents.clear();
    this.medianLevelQty = 0;
    this.p90LevelQty = 0;
    this.sortedScaleQtys = [];

    if (this.flushTimer !== null) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }

    this.flushTimer = window.setInterval(() => {
      this.flushPendingToIdb();
    }, IDB_FLUSH_INTERVAL_MS);

    this.revision++;
    this.onRevisionChange?.();

    const token = this.sessionToken;
    void this.hydrateFromIdb(symbol, timeframe, token);
  }

  public destroy(): void {
    this.flushPendingToIdb();
    this.sessionToken++;
    if (this.flushTimer !== null) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
  }

  public recalculateTickSize(newTickSize: number): void {
    const safeTick = Math.max(0.0001, newTickSize);
    if (Math.abs(safeTick - this.tickSize) < 1e-12) return;
    this.tickSize = safeTick;

    for (const col of this.columns) {
      const nextBids: Record<number, number> = {};
      const nextAsks: Record<number, number> = {};
      const prevTick = Math.max(0.0001, col.tickSize);
      const shrinkRatio =
        safeTick < prevTick ? Math.max(1, Math.round(prevTick / safeTick)) : 1;

      const remap = (
        src: Record<number, number>,
        dst: Record<number, number>,
      ) => {
        for (const [pStr, qty] of Object.entries(src)) {
          const baseP = Number(pStr);
          if (shrinkRatio > 1) {
            const perSub = qty / shrinkRatio;
            for (let k = 0; k < shrinkRatio; k++) {
              const q = quantizeWithTick(baseP + k * safeTick, safeTick);
              dst[q] = (dst[q] ?? 0) + perSub;
            }
          } else {
            const q = quantizeWithTick(baseP, safeTick);
            dst[q] = (dst[q] ?? 0) + qty;
          }
        }
      };

      remap(col.bids, nextBids);
      remap(col.asks, nextAsks);

      col.tickSize = safeTick;
      col.bids = nextBids;
      col.asks = nextAsks;
      this.dirtyColumns.add(col.sliceTime ?? col.candleTime);
    }

    for (const ev of this.events) {
      ev.price = quantizeWithTick(ev.price, safeTick);
      this.dirtyEvents.add(ev.id);
    }

    this.bidWallTrackers.clear();
    this.askWallTrackers.clear();
    this.bidTradeAcc.clear();
    this.askTradeAcc.clear();
    this.recomputeScaleStats();
    this.revision++;
    this.onRevisionChange?.();
  }

  public processTrade(
    trade: AggTrade,
    settings?: IcebergDetectorSettings,
  ): void {
    const qPrice = quantizeWithTick(trade.price, this.tickSize);
    const nowMs = trade.time;
    const candleTime = getBucketTimestampSec(nowMs, this.timeframe);

    const hitBid = trade.isBuyerMaker;
    const accMap = hitBid ? this.bidTradeAcc : this.askTradeAcc;
    const bookMap = hitBid ? this.currentBids : this.currentAsks;

    let acc = accMap.get(qPrice);
    if (!acc || nowMs - acc.lastTradeMs > TRADE_WINDOW_MS) {
      acc = {
        executedQty: 0,
        initialVisibleQty: bookMap.get(qPrice) ?? 0,
        windowStartMs: nowMs,
        lastTradeMs: nowMs,
      };
      accMap.set(qPrice, acc);
    }

    acc.executedQty += trade.qty;
    acc.lastTradeMs = nowMs;

    const showIcebergs = settings?.showIcebergs ?? true;
    if (!showIcebergs) return;

    const currentResting = bookMap.get(qPrice) ?? 0;
    const autoMin = Math.max(
      this.p90LevelQty * 1.25,
      this.medianLevelQty * 6,
      this.getFallbackMinQty(),
    );
    const minAbsorbQty =
      settings && settings.icebergMinQty > 0 ? settings.icebergMinQty : autoMin;

    const replenished =
      acc.initialVisibleQty > 0
        ? acc.executedQty >= acc.initialVisibleQty * 1.5
        : currentResting > 0;

    if (
      acc.executedQty >= minAbsorbQty &&
      replenished &&
      currentResting > Math.max(0.08 * minAbsorbQty, acc.initialVisibleQty * 0.2)
    ) {
      const side: "bid" | "ask" = hitBid ? "bid" : "ask";
      const kind = hitBid ? "iceberg_bid" : "iceberg_ask";
      const eventId = `${kind}-${candleTime}-${qPrice}`;

      const existing = this.eventMap.get(eventId);
      if (existing) {
        existing.qty = Math.max(existing.qty, acc.executedQty);
        existing.visibleQty = currentResting;
        existing.timeMs = nowMs;
      } else {
        const ev: LiquidityEvent = {
          id: eventId,
          kind,
          side,
          candleTime,
          timeMs: nowMs,
          price: qPrice,
          qty: acc.executedQty,
          visibleQty: currentResting,
        };
        this.pushEvent(ev);
      }
      this.dirtyEvents.add(eventId);
      this.revision++;
    }
  }

  public processOrderBook(
    bids: OrderBookLevel[],
    asks: OrderBookLevel[],
    settings?: IcebergDetectorSettings,
    nowMs = Date.now(),
  ): void {
    if (bids.length === 0 && asks.length === 0) return;

    const bestBid = bids[0]?.price ?? asks[0]?.price ?? 0;
    const bestAsk = asks[0]?.price ?? bids[0]?.price ?? 0;
    const midPrice =
      bestBid > 0 && bestAsk > 0 ? (bestBid + bestAsk) / 2 : bestBid || bestAsk;
    if (midPrice <= 0) return;

    const maxDist = MAX_TICKS_AROUND_MID * this.tickSize;
    const minPrice = midPrice - maxDist;
    const maxPrice = midPrice + maxDist;

    const nextBids = new Map<number, number>();
    const nextAsks = new Map<number, number>();

    for (const lvl of bids) {
      if (lvl.qty <= 0 || lvl.price < minPrice) continue;
      const q = quantizeWithTick(lvl.price, this.tickSize);
      nextBids.set(q, (nextBids.get(q) ?? 0) + lvl.qty);
    }

    for (const lvl of asks) {
      if (lvl.qty <= 0 || lvl.price > maxPrice) continue;
      const q = quantizeWithTick(lvl.price, this.tickSize);
      nextAsks.set(q, (nextAsks.get(q) ?? 0) + lvl.qty);
    }

    const allQtys: number[] = [];
    for (const q of nextBids.values()) allQtys.push(q);
    for (const q of nextAsks.values()) allQtys.push(q);
    if (allQtys.length > 0) {
      allQtys.sort((a, b) => a - b);
      this.medianLevelQty = allQtys[Math.floor(allQtys.length * 0.5)] || 0;
      this.p90LevelQty = allQtys[Math.floor(allQtys.length * 0.9)] || this.medianLevelQty * 2;
    }

    const candleTime = getBucketTimestampSec(nowMs, this.timeframe);
    const sliceSec = getSliceSecondsForTimeframe(this.timeframe);
    const sliceTime = Math.floor(nowMs / 1000 / sliceSec) * sliceSec;

    if (settings?.showPulledLiquidity ?? true) {
      this.detectPulledSide(
        "bid",
        nextBids,
        this.bidWallTrackers,
        this.bidTradeAcc,
        candleTime,
        nowMs,
        midPrice,
        settings,
      );
      this.detectPulledSide(
        "ask",
        nextAsks,
        this.askWallTrackers,
        this.askTradeAcc,
        candleTime,
        nowMs,
        midPrice,
        settings,
      );
    }

    this.currentBids = nextBids;
    this.currentAsks = nextAsks;

    let col = this.columnMap.get(sliceTime);
    if (!col) {
      col = {
        candleTime,
        sliceTime,
        tickSize: this.tickSize,
        bids: {},
        asks: {},
      };
      this.insertColumn(col);
    }

    const bidsObj: Record<number, number> = {};
    for (const [p, qty] of nextBids.entries()) {
      bidsObj[p] = qty;
    }
    const asksObj: Record<number, number> = {};
    for (const [p, qty] of nextAsks.entries()) {
      asksObj[p] = qty;
    }

    col.candleTime = candleTime;
    col.sliceTime = sliceTime;
    col.tickSize = this.tickSize;
    col.bids = bidsObj;
    col.asks = asksObj;
    this.dirtyColumns.add(sliceTime);
    this.recomputeScaleStats();
    this.revision++;
  }

  private detectPulledSide(
    side: "bid" | "ask",
    nextMap: Map<number, number>,
    trackers: Map<number, WallSnapshot>,
    tradeAcc: Map<number, LevelTradeAccumulator>,
    candleTime: number,
    nowMs: number,
    midPrice: number,
    settings?: IcebergDetectorSettings,
  ): void {
    const autoMinWall = Math.max(
      this.p90LevelQty * 1.8,
      this.medianLevelQty * 8,
      this.getFallbackMinQty() * 2,
    );
    const minWallQty =
      settings && settings.pulledMinQty > 0 ? settings.pulledMinQty : autoMinWall;
    const dropPctThreshold = (settings?.pulledDropPct ?? 70) / 100;
    const maxTrackDist = 60 * this.tickSize;

    for (const [price, snap] of trackers.entries()) {
      if (nowMs - snap.peakTimeMs > 12_000) {
        const cur = nextMap.get(price) ?? 0;
        if (cur < minWallQty) {
          trackers.delete(price);
        } else {
          snap.peakQty = cur;
          snap.peakTimeMs = nowMs;
        }
        continue;
      }

      const nextQty = nextMap.get(price) ?? 0;
      const droppedQty = snap.peakQty - nextQty;

      if (
        snap.peakQty >= minWallQty &&
        droppedQty > 0 &&
        droppedQty / snap.peakQty >= dropPctThreshold &&
        Math.abs(price - midPrice) <= maxTrackDist &&
        Math.abs(price - midPrice) >= this.tickSize * 0.5
      ) {
        const acc = tradeAcc.get(price);
        const recentExecuted =
          acc && nowMs - acc.lastTradeMs <= PULLED_WINDOW_MS
            ? acc.executedQty
            : 0;
        const fillRatio =
          droppedQty > 0 ? Math.min(1, recentExecuted / droppedQty) : 0;

        if (fillRatio < 0.25) {
          const kind = side === "bid" ? "pulled_bid" : "pulled_ask";
          const eventId = `${kind}-${candleTime}-${price}`;
          const existing = this.eventMap.get(eventId);
          if (!existing) {
            const ev: LiquidityEvent = {
              id: eventId,
              kind,
              side,
              candleTime,
              timeMs: nowMs,
              price,
              qty: droppedQty,
              visibleQty: nextQty,
              fillRatio,
            };
            this.pushEvent(ev);
            this.dirtyEvents.add(eventId);
          } else if (droppedQty > existing.qty) {
            existing.qty = droppedQty;
            existing.visibleQty = nextQty;
            existing.fillRatio = fillRatio;
            existing.timeMs = nowMs;
            this.dirtyEvents.add(eventId);
          }
          trackers.delete(price);
          continue;
        }
      }

      if (nextQty > snap.peakQty) {
        snap.peakQty = nextQty;
        snap.peakTimeMs = nowMs;
      }
      snap.lastQty = nextQty;
      snap.lastSeenMs = nowMs;
    }

    for (const [price, qty] of nextMap.entries()) {
      if (qty >= minWallQty && !trackers.has(price)) {
        trackers.set(price, {
          peakQty: qty,
          lastQty: qty,
          lastSeenMs: nowMs,
          peakTimeMs: nowMs,
        });
      }
    }
  }

  private getFallbackMinQty(): number {
    const sym = this.symbol.toUpperCase();
    if (sym === "XAUUSDT" || sym === "PAXGUSDT") return 5;
    if (sym === "BTCUSDT") return 2.5;
    if (sym === "ETHUSDT") return 25;
    if (sym === "SOLUSDT") return 300;
    return 15;
  }

  private insertColumn(col: HeatmapCandleColumn): void {
    const key = col.sliceTime ?? col.candleTime;
    this.columnMap.set(key, col);
    this.columns.push(col);
    this.columns.sort(
      (a, b) => (a.sliceTime ?? a.candleTime) - (b.sliceTime ?? b.candleTime),
    );

    while (this.columns.length > MAX_RING_SLICES) {
      const removed = this.columns.shift();
      if (removed) {
        this.columnMap.delete(removed.sliceTime ?? removed.candleTime);
      }
    }
  }

  private pushEvent(ev: LiquidityEvent): void {
    this.eventMap.set(ev.id, ev);
    this.events.push(ev);
    if (this.events.length > MAX_EVENTS) {
      const removed = this.events.shift();
      if (removed) {
        this.eventMap.delete(removed.id);
      }
    }
  }

  private async hydrateFromIdb(
    symbol: PairSymbol,
    timeframe: Timeframe,
    token: number,
  ): Promise<void> {
    const db = await openHeatmapDb();
    if (!db || token !== this.sessionToken) return;

    const loadedCols: HeatmapCandleColumn[] = [];
    const loadedEvents: LiquidityEvent[] = [];

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction([STORE_COLUMNS, STORE_EVENTS], "readonly");
        const colIdx = tx.objectStore(STORE_COLUMNS).index("by_sym_tf");
        const colReq = colIdx.openCursor(IDBKeyRange.only([symbol, timeframe]));
        colReq.onsuccess = () => {
          const cursor = colReq.result;
          if (cursor) {
            const val = cursor.value as StoredColumnRecord;
            loadedCols.push({
              candleTime: val.candleTime,
              sliceTime: val.sliceTime,
              tickSize: val.tickSize,
              bids: val.bids,
              asks: val.asks,
            });
            cursor.continue();
          }
        };

        const evIdx = tx.objectStore(STORE_EVENTS).index("by_sym_tf");
        const evReq = evIdx.openCursor(IDBKeyRange.only([symbol, timeframe]));
        evReq.onsuccess = () => {
          const cursor = evReq.result;
          if (cursor) {
            const val = cursor.value as StoredEventRecord;
            loadedEvents.push({
              id: val.id,
              kind: val.kind,
              side: val.side,
              candleTime: val.candleTime,
              timeMs: val.timeMs,
              price: val.price,
              qty: val.qty,
              visibleQty: val.visibleQty,
              fillRatio: val.fillRatio,
            });
            cursor.continue();
          }
        };

        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });

    if (token !== this.sessionToken) return;

    for (const col of loadedCols) {
      const key = col.sliceTime ?? col.candleTime;
      if (!this.columnMap.has(key)) {
        this.insertColumn(col);
      }
    }

    if (loadedEvents.length > 0) {
      loadedEvents.sort((a, b) => a.timeMs - b.timeMs);
      for (const ev of loadedEvents) {
        if (!this.eventMap.has(ev.id)) {
          this.pushEvent(ev);
        }
      }
    }

    if (loadedCols.length > 0 || loadedEvents.length > 0) {
      this.recomputeScaleStats();
      this.revision++;
      this.onRevisionChange?.();
    }
  }

  private flushPendingToIdb(): void {
    if (this.dirtyColumns.size === 0 && this.dirtyEvents.size === 0) return;

    const symbol = this.symbol;
    const timeframe = this.timeframe;

    const colsToSave: StoredColumnRecord[] = [];
    for (const sliceT of this.dirtyColumns) {
      const col = this.columnMap.get(sliceT);
      if (col) {
        colsToSave.push({
          symbol,
          timeframe,
          sliceTime: col.sliceTime ?? col.candleTime,
          ...col,
        });
      }
    }
    this.dirtyColumns.clear();

    const eventsToSave: StoredEventRecord[] = [];
    for (const id of this.dirtyEvents) {
      const ev = this.eventMap.get(id);
      if (ev) {
        eventsToSave.push({ symbol, timeframe, ...ev });
      }
    }
    this.dirtyEvents.clear();

    if (colsToSave.length === 0 && eventsToSave.length === 0) return;

    void openHeatmapDb().then((db) => {
      if (!db) return;
      try {
        const tx = db.transaction([STORE_COLUMNS, STORE_EVENTS], "readwrite");
        const colStore = tx.objectStore(STORE_COLUMNS);
        for (const c of colsToSave) {
          colStore.put(c);
        }
        const evStore = tx.objectStore(STORE_EVENTS);
        for (const e of eventsToSave) {
          evStore.put(e);
        }
      } catch {
        // Ignore IDB quota/tx errors
      }
    });
  }
}
