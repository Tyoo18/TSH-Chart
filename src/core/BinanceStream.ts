import type {
  AggTrade,
  ConnectionStatus,
  LiquidationEvent,
  LiquidationSide,
  OpenInterestPoint,
  OrderBookLevel,
  OrderBookSnapshot,
  PairSymbol,
  Timeframe,
} from "../types/market";
import type { HistoricalKline } from "./CandleAggregator";

interface StreamCallbacks {
  onHistoricalKlines: (klines: HistoricalKline[]) => void;
  onOlderKlinesLoaded?: (klines: HistoricalKline[]) => void;
  onHistoricalTrades: (trades: AggTrade[]) => void;
  onTrade: (trade: AggTrade) => void;
  onDepth: (depth: OrderBookSnapshot) => void;
  onDeepDepth?: (depth: OrderBookSnapshot) => void;
  onStatusChange: (status: ConnectionStatus) => void;
  onHistoricalOpenInterest?: (points: OpenInterestPoint[]) => void;
  onOpenInterest?: (point: OpenInterestPoint) => void;
  onHistoricalLiquidations?: (events: LiquidationEvent[]) => void;
  onLiquidation?: (event: LiquidationEvent) => void;
}

interface RawAggTrade {
  a: number;
  p: string;
  q: string;
  T: number;
  m: boolean;
}

interface CachedTradeRecord extends AggTrade {
  symbol: string;
}

interface CachedKline1mRecord extends HistoricalKline {
  symbol: string;
}

export interface CoverageInterval {
  fromId: number;
  toId: number;
  fromTime: number;
  toTime: number;
}

interface SymbolCoverageRecord {
  symbol: string;
  intervals: CoverageInterval[];
  updatedAt: number;
}

export interface VpMinuteBucket {
  symbol: string;
  minuteTs: number;
  baseTick: number;
  isComplete: boolean;
  bins: Record<number, [number, number]>; // binIndex -> [buyVol, sellVol]
}

export interface IndependentVpBin {
  price: number;
  buyVol: number;
  sellVol: number;
  totalVol: number;
  delta: number;
  isSynthetic: boolean;
}

export interface IndependentVpResult {
  bins: IndependentVpBin[];
  hasRealData: boolean;
  hasSyntheticData: boolean;
  revision: number;
}

const FAPI_BASE = "https://fapi.binance.com/fapi/v1";
const FAPI_DATA_BASE = "https://fapi.binance.com/futures/data";
const FSTREAM_WS_BASE = "wss://fstream.binance.com/ws";

const IDB_NAME = "tsh_orderflow_db_v2";
const IDB_VERSION = 3;
const STORE_TRADES = "raw_trades";
const STORE_VP_BUCKETS = "vp_minute_buckets";
const STORE_COVERAGE = "coverage_ranges";
const STORE_KLINES_1M = "kline_1m_cache";
const STORE_NOTABLE_TRADES = "notable_trades";
const STORE_LIQUIDATIONS = "liquidations";

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const RAW_TRADE_RETENTION_MS = 12 * HOUR_MS;
const MIN_TRADE_BACKFILL_WINDOW_MS = 4 * HOUR_MS;
const VP_RETENTION_MS = 30 * DAY_MS;
const KLINE_1M_RETENTION_MS = 14 * DAY_MS;
const NOTABLE_TRADE_MIN_USD = 2_500;
const NOTABLE_TRADE_RETENTION_MS = 30 * DAY_MS;
const LIQUIDATION_RETENTION_MS = 30 * DAY_MS;
const MAX_MEM_TRADES_PER_SYMBOL = 250_000;
const MAX_MEM_NOTABLE_TRADES_PER_SYMBOL = 50_000;
const LIVE_FLUSH_INTERVAL_MS = 1000;
const LIVE_FLUSH_BATCH_SIZE = 100;
const OI_POLL_INTERVAL_MS = 5000;
const MAX_MEM_LIQUIDATIONS_PER_SYMBOL = 2000;

const klineMemoryCache = new Map<string, HistoricalKline[]>();
const kline1mMapCache = new Map<string, Map<number, HistoricalKline>>();
const tradeMemoryCache = new Map<string, AggTrade[]>();
const coverageMemoryCache = new Map<string, CoverageInterval[]>();
const vpMinuteMemoryCache = new Map<string, Map<number, VpMinuteBucket>>();
const vpRevisionMap = new Map<string, number>();
const vpListeners = new Map<string, Set<() => void>>();
const liveAnchorTimeMap = new Map<string, number>();

const oiMemoryCache = new Map<string, OpenInterestPoint[]>();
const liquidationMemoryCache = new Map<string, LiquidationEvent[]>();

const notableTradeMemoryCache = new Map<string, AggTrade[]>();

function mergeIntoNotableTradeMemoryCache(
  symbol: string,
  incoming: AggTrade[],
): AggTrade[] {
  const filtered = incoming.filter((t) => t.quoteQty >= NOTABLE_TRADE_MIN_USD);
  if (filtered.length === 0) return [];

  const existing = notableTradeMemoryCache.get(symbol) ?? [];
  const map = new Map<number, AggTrade>();
  for (const t of existing) map.set(t.id, t);

  const newlyAdded: AggTrade[] = [];
  for (const t of filtered) {
    if (!map.has(t.id)) {
      newlyAdded.push(t);
    }
    map.set(t.id, t);
  }

  const merged = Array.from(map.values()).sort((a, b) => a.id - b.id);
  const trimmed =
    merged.length > MAX_MEM_NOTABLE_TRADES_PER_SYMBOL
      ? merged.slice(merged.length - MAX_MEM_NOTABLE_TRADES_PER_SYMBOL)
      : merged;
  notableTradeMemoryCache.set(symbol, trimmed);
  return newlyAdded;
}

export function getSymbolVpBuckets(
  symbol: PairSymbol,
): Map<number, VpMinuteBucket> | undefined {
  return vpMinuteMemoryCache.get(symbol);
}

export function getSymbolNotableTrades(symbol: PairSymbol): AggTrade[] {
  return notableTradeMemoryCache.get(symbol) ?? [];
}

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

function getTimeframeSeconds(timeframe: Timeframe): number {
  return TIMEFRAME_SECONDS[timeframe] ?? 60;
}

function mapTimeframeToOiPeriod(timeframe: Timeframe): string | null {
  const supported = new Set([
    "5m",
    "15m",
    "30m",
    "1h",
    "2h",
    "4h",
    "6h",
    "12h",
    "1d",
  ]);
  return supported.has(timeframe) ? timeframe : null;
}

export function getSymbolBaseTick(symbol: string): number {
  if (symbol === "XAUUSDT") return 0.01;
  if (symbol === "BTCUSDT") return 0.1;
  if (symbol === "ETHUSDT") return 0.01;
  if (symbol === "SOLUSDT") return 0.01;
  return 0.01;
}

function getTickDecimals(tick: number): number {
  if (tick >= 1) return 0;
  return Math.max(0, Math.min(8, Math.ceil(-Math.log10(tick) - 1e-9)));
}

function bumpVpRevision(symbol: string): void {
  const next = (vpRevisionMap.get(symbol) ?? 0) + 1;
  vpRevisionMap.set(symbol, next);
  const subs = vpListeners.get(symbol);
  if (subs) {
    for (const cb of subs) cb();
  }
}

export function getVpDataRevision(symbol: PairSymbol): number {
  return vpRevisionMap.get(symbol) ?? 0;
}

export function subscribeVpRevision(
  symbol: PairSymbol,
  listener: () => void,
): () => void {
  let set = vpListeners.get(symbol);
  if (!set) {
    set = new Set();
    vpListeners.set(symbol, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
  };
}

function mergeCoverageIntervals(
  existing: CoverageInterval[],
  incoming: CoverageInterval[],
): CoverageInterval[] {
  const all = [...existing, ...incoming]
    .filter((iv) => iv.fromId <= iv.toId && iv.fromTime <= iv.toTime)
    .sort((a, b) => a.fromId - b.fromId);

  if (all.length === 0) return [];
  const merged: CoverageInterval[] = [{ ...all[0] }];

  for (let i = 1; i < all.length; i++) {
    const cur = all[i];
    const last = merged[merged.length - 1];
    if (cur.fromId <= last.toId + 1) {
      last.toId = Math.max(last.toId, cur.toId);
      last.fromTime = Math.min(last.fromTime, cur.fromTime);
      last.toTime = Math.max(last.toTime, cur.toTime);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

function markCoveredMinutesComplete(symbol: string): VpMinuteBucket[] {
  const intervals = coverageMemoryCache.get(symbol) ?? [];
  const bucketMap = vpMinuteMemoryCache.get(symbol);
  if (!bucketMap || intervals.length === 0) return [];

  const updated: VpMinuteBucket[] = [];
  for (const bucket of bucketMap.values()) {
    if (bucket.isComplete) continue;
    const minStart = bucket.minuteTs;
    const minEnd = bucket.minuteTs + MINUTE_MS - 1;
    const covered = intervals.some(
      (iv) => iv.fromTime <= minStart && iv.toTime >= minEnd,
    );
    if (covered) {
      bucket.isComplete = true;
      updated.push(bucket);
    }
  }
  return updated;
}

export function isRangeCoveredByTrades(
  symbol: PairSymbol,
  startMs: number,
  endMs: number,
): boolean {
  const liveAnchor = liveAnchorTimeMap.get(symbol);
  if (liveAnchor !== undefined && startMs >= liveAnchor) {
    return true;
  }

  const intervals = coverageMemoryCache.get(symbol);
  if (!intervals || intervals.length === 0) return false;

  for (const iv of intervals) {
    if (iv.fromTime <= startMs && iv.toTime >= endMs) {
      return true;
    }
    if (
      liveAnchor !== undefined &&
      iv.fromTime <= startMs &&
      iv.toTime >= liveAnchor - 1500
    ) {
      return true;
    }
  }
  return false;
}

function ingestTradesIntoVpMemory(
  symbol: string,
  trades: AggTrade[],
  markCompleteIfFullWindow = false,
): VpMinuteBucket[] {
  if (trades.length === 0) return [];
  const baseTick = getSymbolBaseTick(symbol);
  let bucketMap = vpMinuteMemoryCache.get(symbol);
  if (!bucketMap) {
    bucketMap = new Map();
    vpMinuteMemoryCache.set(symbol, bucketMap);
  }

  const touched = new Map<number, VpMinuteBucket>();
  for (const t of trades) {
    const minuteTs = Math.floor(t.time / MINUTE_MS) * MINUTE_MS;
    let bucket = bucketMap.get(minuteTs);
    if (!bucket) {
      bucket = {
        symbol,
        minuteTs,
        baseTick,
        isComplete: markCompleteIfFullWindow,
        bins: {},
      };
      bucketMap.set(minuteTs, bucket);
    } else if (markCompleteIfFullWindow && !bucket.isComplete) {
      bucket.isComplete = true;
    }

    const binIdx = Math.round(t.price / baseTick);
    let pair = bucket.bins[binIdx];
    if (!pair) {
      pair = [0, 0];
      bucket.bins[binIdx] = pair;
    }
    if (!t.isBuyerMaker) {
      pair[0] += t.qty;
    } else {
      pair[1] += t.qty;
    }
    touched.set(minuteTs, bucket);
  }

  const newlyCompleted = markCoveredMinutesComplete(symbol);
  for (const b of newlyCompleted) {
    touched.set(b.minuteTs, b);
  }

  bumpVpRevision(symbol);
  return Array.from(touched.values());
}

function rebuildVpBucketsFromExactWindowTrades(
  symbol: string,
  trades: AggTrade[],
  winStartMs: number,
  winEndMs: number,
): VpMinuteBucket[] {
  const baseTick = getSymbolBaseTick(symbol);
  let bucketMap = vpMinuteMemoryCache.get(symbol);
  if (!bucketMap) {
    bucketMap = new Map();
    vpMinuteMemoryCache.set(symbol, bucketMap);
  }

  const firstFullMin = Math.ceil(winStartMs / MINUTE_MS) * MINUTE_MS;
  const lastFullMin =
    Math.floor((winEndMs + 1) / MINUTE_MS) * MINUTE_MS - MINUTE_MS;

  const rebuilt = new Map<number, VpMinuteBucket>();
  for (let m = firstFullMin; m <= lastFullMin; m += MINUTE_MS) {
    const fresh: VpMinuteBucket = {
      symbol,
      minuteTs: m,
      baseTick,
      isComplete: true,
      bins: {},
    };
    bucketMap.set(m, fresh);
    rebuilt.set(m, fresh);
  }

  for (const t of trades) {
    const m = Math.floor(t.time / MINUTE_MS) * MINUTE_MS;
    let bucket = rebuilt.get(m);
    if (!bucket) {
      bucket = bucketMap.get(m);
      if (!bucket) {
        bucket = {
          symbol,
          minuteTs: m,
          baseTick,
          isComplete: false,
          bins: {},
        };
        bucketMap.set(m, bucket);
      }
      rebuilt.set(m, bucket);
    }

    const binIdx = Math.round(t.price / baseTick);
    let pair = bucket.bins[binIdx];
    if (!pair) {
      pair = [0, 0];
      bucket.bins[binIdx] = pair;
    }
    if (!t.isBuyerMaker) {
      pair[0] += t.qty;
    } else {
      pair[1] += t.qty;
    }
  }

  const newlyCompleted = markCoveredMinutesComplete(symbol);
  for (const b of newlyCompleted) {
    rebuilt.set(b.minuteTs, b);
  }

  bumpVpRevision(symbol);
  return Array.from(rebuilt.values());
}

/**
 * Menghitung Volume Profile dari store per-menit independen (trade asli + fallback 1m kline).
 */
export function getIndependentVpBins(
  symbol: PairSymbol,
  startMs: number,
  endMs: number,
  vpTickSize: number,
): IndependentVpResult {
  const baseTick = getSymbolBaseTick(symbol);
  const safeTick = Math.max(baseTick, vpTickSize);
  const multiplier = Math.max(1, Math.round(safeTick / baseTick));
  const effectiveTick = baseTick * multiplier;
  const decimals = getTickDecimals(effectiveTick);

  const bucketMap = vpMinuteMemoryCache.get(symbol);
  const kline1mMap = kline1mMapCache.get(symbol);
  const liveAnchor = liveAnchorTimeMap.get(symbol);
  const liveStartMin =
    liveAnchor !== undefined
      ? Math.floor(liveAnchor / MINUTE_MS) * MINUTE_MS
      : Number.POSITIVE_INFINITY;

  const firstMin = Math.floor(startMs / MINUTE_MS) * MINUTE_MS;
  const lastMin = Math.floor(endMs / MINUTE_MS) * MINUTE_MS;

  const aggMap = new Map<
    number,
    {
      buyVol: number;
      sellVol: number;
      hasReal: boolean;
      hasSynth: boolean;
    }
  >();

  let hasRealData = false;
  let hasSyntheticData = false;

  for (let m = firstMin; m <= lastMin; m += MINUTE_MS) {
    const bucket = bucketMap?.get(m);
    const useRealBucket =
      bucket !== undefined && (bucket.isComplete || m >= liveStartMin);

    if (useRealBucket && bucket) {
      for (const [binIdxStr, pair] of Object.entries(bucket.bins)) {
        const rawIdx = Number(binIdxStr);
        const groupedIdx = Math.floor(rawIdx / multiplier) * multiplier;
        let entry = aggMap.get(groupedIdx);
        if (!entry) {
          entry = {
            buyVol: 0,
            sellVol: 0,
            hasReal: false,
            hasSynth: false,
          };
          aggMap.set(groupedIdx, entry);
        }
        entry.buyVol += pair[0];
        entry.sellVol += pair[1];
        entry.hasReal = true;
        hasRealData = true;
      }
      continue;
    }

    const k1m = kline1mMap?.get(m);
    if (!k1m || k1m.volume <= 0) continue;

    const lowIdx =
      Math.floor(Math.round(k1m.low / baseTick) / multiplier) * multiplier;
    const highIdx =
      Math.floor(Math.round(k1m.high / baseTick) / multiplier) * multiplier;
    const steps = Math.max(
      1,
      Math.min(120, Math.round((highIdx - lowIdx) / multiplier) + 1),
    );
    const idxStep =
      steps >= 120
        ? Math.max(multiplier, Math.round((highIdx - lowIdx) / 119))
        : multiplier;

    const midIdx = Math.round((k1m.open + k1m.close) / 2 / baseTick);
    const halfSpan = Math.max(multiplier, (highIdx - lowIdx) / 2);

    const weights: number[] = [];
    let weightSum = 0;
    for (let i = 0; i < steps; i++) {
      const idx = lowIdx + i * idxStep;
      const dist = Math.abs(idx - midIdx) / halfSpan;
      const w = Math.max(0.15, Math.exp(-dist * dist * 1.35));
      weights.push(w);
      weightSum += w;
    }

    for (let i = 0; i < steps; i++) {
      const idx = lowIdx + i * idxStep;
      const ratio = weightSum > 0 ? weights[i] / weightSum : 1 / steps;
      let entry = aggMap.get(idx);
      if (!entry) {
        entry = {
          buyVol: 0,
          sellVol: 0,
          hasReal: false,
          hasSynth: false,
        };
        aggMap.set(idx, entry);
      }
      entry.buyVol += k1m.buyVol * ratio;
      entry.sellVol += k1m.sellVol * ratio;
      entry.hasSynth = true;
      hasSyntheticData = true;
    }
  }

  const bins: IndependentVpBin[] = [];
  for (const [groupedIdx, val] of aggMap.entries()) {
    const totalVol = val.buyVol + val.sellVol;
    if (totalVol <= 0) continue;
    bins.push({
      price: Number((groupedIdx * baseTick).toFixed(decimals)),
      buyVol: val.buyVol,
      sellVol: val.sellVol,
      totalVol,
      delta: val.buyVol - val.sellVol,
      isSynthetic: !val.hasReal && val.hasSynth,
    });
  }

  bins.sort((a, b) => a.price - b.price);
  return {
    bins,
    hasRealData,
    hasSyntheticData,
    revision: vpRevisionMap.get(symbol) ?? 0,
  };
}

function mergeIntoTradeMemoryCache(
  symbol: string,
  incoming: AggTrade[],
): AggTrade[] {
  const existing = tradeMemoryCache.get(symbol) ?? [];
  if (incoming.length === 0) return existing;

  const map = new Map<number, AggTrade>();
  for (const t of existing) map.set(t.id, t);
  for (const t of incoming) map.set(t.id, t);

  const merged = Array.from(map.values()).sort((a, b) => a.id - b.id);
  const trimmed =
    merged.length > MAX_MEM_TRADES_PER_SYMBOL
      ? merged.slice(merged.length - MAX_MEM_TRADES_PER_SYMBOL)
      : merged;
  tradeMemoryCache.set(symbol, trimmed);
  return trimmed;
}

function appendLiveTradeToMemoryCache(symbol: string, trade: AggTrade): void {
  const arr = tradeMemoryCache.get(symbol);
  if (!arr) {
    tradeMemoryCache.set(symbol, [trade]);
    return;
  }
  const last = arr[arr.length - 1];
  if (last && trade.id <= last.id) return;
  arr.push(trade);
  if (arr.length > MAX_MEM_TRADES_PER_SYMBOL) {
    arr.splice(0, arr.length - MAX_MEM_TRADES_PER_SYMBOL);
  }
}

function store1mKlinesInMemory(
  symbol: string,
  klines: HistoricalKline[],
): void {
  let map = kline1mMapCache.get(symbol);
  if (!map) {
    map = new Map();
    kline1mMapCache.set(symbol, map);
  }
  for (const k of klines) {
    map.set(k.time * 1000, k);
  }
  bumpVpRevision(symbol);
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOrderflowDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_TRADES)) {
          const s = db.createObjectStore(STORE_TRADES, {
            keyPath: ["symbol", "id"],
          });
          s.createIndex("by_symbol_time", ["symbol", "time"], {
            unique: false,
          });
        }
        if (!db.objectStoreNames.contains(STORE_VP_BUCKETS)) {
          const s = db.createObjectStore(STORE_VP_BUCKETS, {
            keyPath: ["symbol", "minuteTs"],
          });
          s.createIndex("by_symbol_time", ["symbol", "minuteTs"], {
            unique: false,
          });
        }
        if (!db.objectStoreNames.contains(STORE_COVERAGE)) {
          db.createObjectStore(STORE_COVERAGE, { keyPath: "symbol" });
        }
        if (!db.objectStoreNames.contains(STORE_KLINES_1M)) {
          const s = db.createObjectStore(STORE_KLINES_1M, {
            keyPath: ["symbol", "time"],
          });
          s.createIndex("by_symbol_time", ["symbol", "time"], {
            unique: false,
          });
        }
        if (!db.objectStoreNames.contains(STORE_NOTABLE_TRADES)) {
          const s = db.createObjectStore(STORE_NOTABLE_TRADES, {
            keyPath: ["symbol", "id"],
          });
          s.createIndex("by_symbol_time", ["symbol", "time"], {
            unique: false,
          });
        }
        if (!db.objectStoreNames.contains(STORE_LIQUIDATIONS)) {
          const s = db.createObjectStore(STORE_LIQUIDATIONS, {
            keyPath: ["symbol", "id"],
          });
          s.createIndex("by_symbol_time", ["symbol", "time"], {
            unique: false,
          });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

async function hydrateSymbolFromIdb(
  symbol: string,
  vpMinTimeMs: number,
  tradeMinTimeMs: number,
): Promise<{
  intervals: CoverageInterval[];
  trades: AggTrade[];
  klines1m: HistoricalKline[];
  liquidations: LiquidationEvent[];
}> {
  const db = await openOrderflowDb();
  if (!db) return { intervals: [], trades: [], klines1m: [], liquidations: [] };

  return new Promise((resolve) => {
    try {
      const storeList = [
        STORE_COVERAGE,
        STORE_VP_BUCKETS,
        STORE_TRADES,
        STORE_KLINES_1M,
        STORE_NOTABLE_TRADES,
      ];
      if (db.objectStoreNames.contains(STORE_LIQUIDATIONS)) {
        storeList.push(STORE_LIQUIDATIONS);
      }
      const tx = db.transaction(storeList, "readonly");

      let intervals: CoverageInterval[] = [];
      const trades: AggTrade[] = [];
      const klines1m: HistoricalKline[] = [];
      const notableTrades: AggTrade[] = [];
      const liquidations: LiquidationEvent[] = [];

      const covReq = tx.objectStore(STORE_COVERAGE).get(symbol);
      covReq.onsuccess = () => {
        const rec = covReq.result as SymbolCoverageRecord | undefined;
        if (rec && Array.isArray(rec.intervals)) {
          intervals = mergeCoverageIntervals(
            coverageMemoryCache.get(symbol) ?? [],
            rec.intervals,
          );
          coverageMemoryCache.set(symbol, intervals);
        }
      };

      const vpIndex = tx.objectStore(STORE_VP_BUCKETS).index("by_symbol_time");
      const vpRange = IDBKeyRange.bound(
        [symbol, vpMinTimeMs],
        [symbol, Number.MAX_SAFE_INTEGER],
      );
      const vpReq = vpIndex.openCursor(vpRange);
      vpReq.onsuccess = () => {
        const cursor = vpReq.result;
        if (cursor) {
          const val = cursor.value as VpMinuteBucket;
          let map = vpMinuteMemoryCache.get(symbol);
          if (!map) {
            map = new Map();
            vpMinuteMemoryCache.set(symbol, map);
          }
          if (!map.has(val.minuteTs) || val.isComplete) {
            map.set(val.minuteTs, val);
          }
          cursor.continue();
        }
      };

      const tradeIndex = tx.objectStore(STORE_TRADES).index("by_symbol_time");
      const tradeRange = IDBKeyRange.bound(
        [symbol, tradeMinTimeMs],
        [symbol, Number.MAX_SAFE_INTEGER],
      );
      const tradeReq = tradeIndex.openCursor(tradeRange);
      tradeReq.onsuccess = () => {
        const cursor = tradeReq.result;
        if (cursor) {
          const val = cursor.value as CachedTradeRecord;
          trades.push({
            id: val.id,
            price: val.price,
            qty: val.qty,
            quoteQty: val.quoteQty,
            time: val.time,
            isBuyerMaker: val.isBuyerMaker,
          });
          cursor.continue();
        }
      };

      const klineIndex = tx
        .objectStore(STORE_KLINES_1M)
        .index("by_symbol_time");
      const klineRange = IDBKeyRange.bound(
        [symbol, Math.floor(vpMinTimeMs / 1000)],
        [symbol, Number.MAX_SAFE_INTEGER],
      );
      const klineReq = klineIndex.openCursor(klineRange);
      klineReq.onsuccess = () => {
        const cursor = klineReq.result;
        if (cursor) {
          const val = cursor.value as CachedKline1mRecord;
          klines1m.push({
            time: val.time,
            open: val.open,
            high: val.high,
            low: val.low,
            close: val.close,
            volume: val.volume,
            buyVol: val.buyVol,
            sellVol: val.sellVol,
          });
          cursor.continue();
        }
      };

      const notableIndex = tx
        .objectStore(STORE_NOTABLE_TRADES)
        .index("by_symbol_time");
      const notableRange = IDBKeyRange.bound(
        [symbol, vpMinTimeMs],
        [symbol, Number.MAX_SAFE_INTEGER],
      );
      const notableReq = notableIndex.openCursor(notableRange);
      notableReq.onsuccess = () => {
        const cursor = notableReq.result;
        if (cursor) {
          const val = cursor.value as CachedTradeRecord;
          notableTrades.push({
            id: val.id,
            price: val.price,
            qty: val.qty,
            quoteQty: val.quoteQty,
            time: val.time,
            isBuyerMaker: val.isBuyerMaker,
          });
          cursor.continue();
        }
      };

      if (db.objectStoreNames.contains(STORE_LIQUIDATIONS)) {
        const liqIndex = tx
          .objectStore(STORE_LIQUIDATIONS)
          .index("by_symbol_time");
        const liqRange = IDBKeyRange.bound(
          [symbol, vpMinTimeMs],
          [symbol, Number.MAX_SAFE_INTEGER],
        );
        const liqReq = liqIndex.openCursor(liqRange);
        liqReq.onsuccess = () => {
          const cursor = liqReq.result;
          if (cursor) {
            const val = cursor.value as LiquidationEvent & { symbol?: string };
            liquidations.push({
              id: val.id,
              time: val.time,
              candleTime: val.candleTime,
              side: val.side,
              price: val.price,
              qty: val.qty,
              notionalUsd: val.notionalUsd,
            });
            cursor.continue();
          }
        };
      }

      tx.oncomplete = () => {
        trades.sort((a, b) => a.id - b.id);
        klines1m.sort((a, b) => a.time - b.time);
        notableTrades.sort((a, b) => a.id - b.id);
        liquidations.sort((a, b) => a.time - b.time);
        if (notableTrades.length > 0) {
          mergeIntoNotableTradeMemoryCache(symbol, notableTrades);
        }
        if (liquidations.length > 0) {
          liquidationMemoryCache.set(
            symbol,
            liquidations.slice(-MAX_MEM_LIQUIDATIONS_PER_SYMBOL),
          );
        }
        markCoveredMinutesComplete(symbol);
        bumpVpRevision(symbol);
        resolve({ intervals, trades, klines1m, liquidations });
      };
      tx.onerror = () =>
        resolve({ intervals: [], trades: [], klines1m: [], liquidations: [] });
    } catch {
      resolve({ intervals: [], trades: [], klines1m: [], liquidations: [] });
    }
  });
}

async function persistToIdb(params: {
  symbol: string;
  trades?: AggTrade[];
  vpBuckets?: VpMinuteBucket[];
  intervals?: CoverageInterval[];
  klines1m?: HistoricalKline[];
  liquidations?: LiquidationEvent[];
  prune?: boolean;
}): Promise<void> {
  const {
    symbol,
    trades,
    vpBuckets,
    intervals,
    klines1m,
    liquidations,
    prune,
  } = params;
  if (
    (!trades || trades.length === 0) &&
    (!vpBuckets || vpBuckets.length === 0) &&
    (!intervals || intervals.length === 0) &&
    (!klines1m || klines1m.length === 0) &&
    (!liquidations || liquidations.length === 0) &&
    !prune
  ) {
    return;
  }

  const db = await openOrderflowDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const storeNames: string[] = [];
      if (trades && trades.length > 0) storeNames.push(STORE_TRADES);
      if ((vpBuckets && vpBuckets.length > 0) || prune)
        storeNames.push(STORE_VP_BUCKETS);
      if (intervals && intervals.length > 0) storeNames.push(STORE_COVERAGE);
      if ((klines1m && klines1m.length > 0) || prune)
        storeNames.push(STORE_KLINES_1M);
      if (prune && !storeNames.includes(STORE_TRADES))
        storeNames.push(STORE_TRADES);
      if (
        (trades && trades.some((t) => t.quoteQty >= NOTABLE_TRADE_MIN_USD)) ||
        prune
      ) {
        storeNames.push(STORE_NOTABLE_TRADES);
      }
      if (
        ((liquidations && liquidations.length > 0) || prune) &&
        db.objectStoreNames.contains(STORE_LIQUIDATIONS)
      ) {
        storeNames.push(STORE_LIQUIDATIONS);
      }

      const tx = db.transaction(storeNames, "readwrite");
      const now = Date.now();

      if (trades && trades.length > 0) {
        const tradeStore = tx.objectStore(STORE_TRADES);
        const notableStore = tx.objectStore(STORE_NOTABLE_TRADES);
        const minKeepTime = now - RAW_TRADE_RETENTION_MS;
        for (const t of trades) {
          if (t.time >= minKeepTime) {
            tradeStore.put({
              symbol,
              id: t.id,
              price: t.price,
              qty: t.qty,
              quoteQty: t.quoteQty,
              time: t.time,
              isBuyerMaker: t.isBuyerMaker,
            });
          }
          if (t.quoteQty >= NOTABLE_TRADE_MIN_USD) {
            notableStore.put({
              symbol,
              id: t.id,
              price: t.price,
              qty: t.qty,
              quoteQty: t.quoteQty,
              time: t.time,
              isBuyerMaker: t.isBuyerMaker,
            });
          }
        }
      }

      if (vpBuckets && vpBuckets.length > 0) {
        const vpStore = tx.objectStore(STORE_VP_BUCKETS);
        for (const b of vpBuckets) {
          vpStore.put(b);
        }
      }

      if (intervals && intervals.length > 0) {
        const covStore = tx.objectStore(STORE_COVERAGE);
        covStore.put({
          symbol,
          intervals,
          updatedAt: now,
        } satisfies SymbolCoverageRecord);
      }

      if (klines1m && klines1m.length > 0) {
        const kStore = tx.objectStore(STORE_KLINES_1M);
        for (const k of klines1m) {
          kStore.put({ symbol, ...k } satisfies CachedKline1mRecord);
        }
      }

      if (
        liquidations &&
        liquidations.length > 0 &&
        db.objectStoreNames.contains(STORE_LIQUIDATIONS)
      ) {
        const liqStore = tx.objectStore(STORE_LIQUIDATIONS);
        for (const ev of liquidations) {
          liqStore.put({ symbol, ...ev });
        }
      }

      if (prune) {
        const pruneIndex = (storeName: string, upperBound: number) => {
          const store = tx.objectStore(storeName);
          const idx = store.index("by_symbol_time");
          const range = IDBKeyRange.bound([symbol, 0], [symbol, upperBound]);
          const curReq = idx.openKeyCursor(range);
          curReq.onsuccess = () => {
            const c = curReq.result;
            if (c) {
              store.delete(c.primaryKey);
              c.continue();
            }
          };
        };

        pruneIndex(STORE_TRADES, now - RAW_TRADE_RETENTION_MS);
        pruneIndex(STORE_VP_BUCKETS, now - VP_RETENTION_MS);
        pruneIndex(
          STORE_KLINES_1M,
          Math.floor((now - KLINE_1M_RETENTION_MS) / 1000),
        );
        pruneIndex(STORE_NOTABLE_TRADES, now - NOTABLE_TRADE_RETENTION_MS);
        if (db.objectStoreNames.contains(STORE_LIQUIDATIONS)) {
          pruneIndex(STORE_LIQUIDATIONS, now - LIQUIDATION_RETENTION_MS);
        }
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function mapRawTrade(t: RawAggTrade): AggTrade {
  const price = parseFloat(t.p);
  const qty = parseFloat(t.q);
  return {
    id: t.a,
    price,
    qty,
    quoteQty: price * qty,
    time: t.T,
    isBuyerMaker: t.m,
  };
}

function parseRawKlines(rawKlines: unknown[][]): HistoricalKline[] {
  return rawKlines.map((k) => {
    const volume = parseFloat(String(k[5]));
    const buyVol = parseFloat(String(k[9]));
    return {
      time: Math.floor(Number(k[0]) / 1000),
      open: parseFloat(String(k[1])),
      high: parseFloat(String(k[2])),
      low: parseFloat(String(k[3])),
      close: parseFloat(String(k[4])),
      volume,
      buyVol,
      sellVol: Math.max(0, volume - buyVol),
    };
  });
}

function getInitialKlineLimit(timeframe: Timeframe): number {
  if (timeframe === "1m" || timeframe === "3m") return 1500;
  if (timeframe === "5m") return 1000;
  if (timeframe === "15m" || timeframe === "30m") return 800;
  return 600;
}

export class BinanceStream {
  private tradeWs: WebSocket | null = null;
  private depthWs: WebSocket | null = null;
  private tradeReconnectTimer: number | null = null;
  private depthReconnectTimer: number | null = null;
  private deepDepthPollTimer: number | null = null;
  private fallbackPollTimer: number | null = null;
  private liveFlushTimer: number | null = null;
  private restAbortController: AbortController | null = null;
  private visibilityHandler: (() => void) | null = null;
  private pageHideHandler: (() => void) | null = null;

  private liqWs: WebSocket | null = null;
  private liqReconnectTimer: number | null = null;
  private oiPollTimer: number | null = null;
  private liqReconnectAttempts = 0;
  private liqSeq = 0;
  private activeTimeframe: Timeframe = "1m";
  private lastKnownOi: number | null = null;
  private activeOiCandleTime = 0;
  private activeOiCandleBase: number | null = null;

  private activeSymbol: PairSymbol | null = null;
  private lastTradeAt = 0;
  private lastTradeId = 0;
  private tradeWsHasReceivedFirstTrade = false;
  private tradeWsStartedAt = 0;
  private tradeReconnectAttempts = 0;
  private depthReconnectAttempts = 0;
  private sessionId = 0;
  private isDestroyed = false;
  private isPollingFallback = false;
  private isPatchingGap = false;
  private restBackoffUntil = 0;
  private liveTradeFlushBuffer: AggTrade[] = [];
  private liveLiquidationFlushBuffer: LiquidationEvent[] = [];
  private callbacks: StreamCallbacks;

  private isFetchingOlderKlines = false;
  private hasMoreOlderKlines = true;
  private serverClockOffsetMs = 0;
  private hasClockSample = false;

  constructor(callbacks: StreamCallbacks) {
    this.callbacks = callbacks;
  }

  public getServerNowMs(): number {
    return Date.now() + this.serverClockOffsetMs;
  }

  private async fetchJson<T>(
    url: string,
    parentSignal: AbortSignal,
    timeoutMs = 6000,
    bypassRateBackoff = false,
  ): Promise<T | null> {
    if (!bypassRateBackoff && Date.now() < this.restBackoffUntil) {
      return null;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const onParentAbort = () => controller.abort();
    parentSignal.addEventListener("abort", onParentAbort, { once: true });

    try {
      const res = await fetch(url, { signal: controller.signal });
      if (res.status === 429 || res.status === 418) {
        this.restBackoffUntil = Date.now() + 15_000;
        return null;
      }
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      parentSignal.removeEventListener("abort", onParentAbort);
    }
  }

  public async connect(
    symbol: PairSymbol,
    timeframe: Timeframe,
  ): Promise<void> {
    this.disconnect();
    this.isDestroyed = false;
    this.activeSymbol = symbol;
    this.activeTimeframe = timeframe;
    this.lastTradeAt = Date.now();
    const currentSession = ++this.sessionId;
    const abortController = new AbortController();
    this.restAbortController = abortController;

    this.isFetchingOlderKlines = false;
    this.hasMoreOlderKlines = true;

    this.callbacks.onStatusChange("connecting");

    this.visibilityHandler = () => {
      if (
        document.visibilityState === "hidden" &&
        this.activeSymbol &&
        (this.liveTradeFlushBuffer.length > 0 ||
          this.liveLiquidationFlushBuffer.length > 0)
      ) {
        this.flushLiveTradesBuffer(this.activeSymbol);
        return;
      }

      if (
        document.visibilityState === "visible" &&
        !this.isDestroyed &&
        currentSession === this.sessionId
      ) {
        if (
          !this.tradeWs ||
          this.tradeWs.readyState !== WebSocket.OPEN ||
          Date.now() - this.lastTradeAt > 5000
        ) {
          this.openTradeSocket(symbol, currentSession, abortController.signal);
        }
        if (!this.depthWs || this.depthWs.readyState !== WebSocket.OPEN) {
          this.openDepthSocket(symbol, currentSession);
        }
        if (!this.liqWs || this.liqWs.readyState !== WebSocket.OPEN) {
          this.openLiquidationSocket(symbol, currentSession);
        }
        if (this.lastTradeId > 0) {
          void this.patchForwardGap(
            symbol,
            this.lastTradeId + 1,
            currentSession,
            abortController.signal,
          );
        }
      }
    };
    document.addEventListener("visibilitychange", this.visibilityHandler);

    this.pageHideHandler = () => {
      if (
        this.activeSymbol &&
        (this.liveTradeFlushBuffer.length > 0 ||
          this.liveLiquidationFlushBuffer.length > 0)
      ) {
        this.flushLiveTradesBuffer(this.activeSymbol);
      }
    };
    window.addEventListener("pagehide", this.pageHideHandler);
    window.addEventListener("beforeunload", this.pageHideHandler);

    this.liveFlushTimer = window.setInterval(() => {
      if (
        this.activeSymbol &&
        (this.liveTradeFlushBuffer.length > 0 ||
          this.liveLiquidationFlushBuffer.length > 0)
      ) {
        this.flushLiveTradesBuffer(this.activeSymbol);
      }
    }, LIVE_FLUSH_INTERVAL_MS);

    // 1. Buka WebSocket terpisah untuk @aggTrade dan @depth20@100ms
    this.openTradeSocket(symbol, currentSession, abortController.signal);
    this.openDepthSocket(symbol, currentSession);
    this.startFallbackPoller(symbol, currentSession, abortController.signal);

    this.openLiquidationSocket(symbol, currentSession);
    this.startDeepDepthPoller(symbol, currentSession, abortController.signal);

    // 2. Render instan dari memory cache saat ganti timeframe
    const cacheKey = `${symbol}_${timeframe}`;
    const cachedKlines = klineMemoryCache.get(cacheKey);
    if (cachedKlines && cachedKlines.length > 0) {
      this.callbacks.onHistoricalKlines(cachedKlines);
    }

    const memTrades = tradeMemoryCache.get(symbol);
    if (memTrades && memTrades.length > 0) {
      this.lastTradeId = memTrades[memTrades.length - 1].id;
      this.callbacks.onHistoricalTrades(memTrades);
    }

    const tfSec = getTimeframeSeconds(timeframe);
    const cachedLiqs = liquidationMemoryCache.get(symbol);
    if (cachedLiqs && cachedLiqs.length > 0) {
      const rebucketed = cachedLiqs.map((ev) => ({
        ...ev,
        candleTime: Math.floor(ev.time / 1000 / tfSec) * tfSec,
      }));
      this.callbacks.onHistoricalLiquidations?.(rebucketed);
    }

    const cachedOi = oiMemoryCache.get(cacheKey);
    if (cachedOi && cachedOi.length > 0) {
      const lastPt = cachedOi[cachedOi.length - 1];
      this.lastKnownOi = lastPt.openInterest;
      this.activeOiCandleTime = lastPt.time;
      this.activeOiCandleBase = lastPt.openInterest - lastPt.oiDelta;
      this.callbacks.onHistoricalOpenInterest?.(cachedOi);
    }

    const nowMs = Date.now();
    const todayUtcStartMs = Math.floor(nowMs / DAY_MS) * DAY_MS;
    const vpHydrateStartMs = todayUtcStartMs - 5 * DAY_MS;
    // Tarik tick aggTrades mundur sampai awal sesi hari ini (00:00 UTC / 07:00 WIB)
    // atau minimal 4 jam ke belakang agar Daily VP & Histo Delta akurat dari bawah ke atas.
    const tradeBackfillStartMs = Math.min(
      todayUtcStartMs,
      nowMs - MIN_TRADE_BACKFILL_WINDOW_MS,
    );

    // 3. Jalankan Klines & Trades/VP pipeline secara paralel
    void this.loadKlinesPipeline(
      symbol,
      timeframe,
      cacheKey,
      currentSession,
      abortController.signal,
    );

    void this.loadTradesAndVpPipeline(
      symbol,
      vpHydrateStartMs,
      tradeBackfillStartMs,
      Boolean(memTrades && memTrades.length > 0),
      currentSession,
      abortController.signal,
    );

    void this.loadOpenInterestPipeline(
      symbol,
      timeframe,
      cacheKey,
      currentSession,
      abortController.signal,
    );
    this.startOpenInterestPoller(
      symbol,
      timeframe,
      cacheKey,
      currentSession,
      abortController.signal,
    );
  }

  public async loadOlderKlines(oldestCandleTimeSec: number): Promise<void> {
    if (
      this.isFetchingOlderKlines ||
      !this.hasMoreOlderKlines ||
      this.isDestroyed ||
      !this.restAbortController ||
      !this.activeSymbol ||
      !Number.isFinite(oldestCandleTimeSec)
    ) {
      return;
    }

    const session = this.sessionId;
    const signal = this.restAbortController.signal;
    const symbol = this.activeSymbol;
    const timeframe = this.activeTimeframe;
    const endTimeMs = oldestCandleTimeSec * 1000 - 1;

    this.isFetchingOlderKlines = true;
    try {
      const url = `${FAPI_BASE}/klines?symbol=${symbol}&interval=${timeframe}&endTime=${endTimeMs}&limit=1500`;
      const raw = await this.fetchJson<unknown[][]>(url, signal, 6000, true);

      if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
        return;
      }

      if (!Array.isArray(raw) || raw.length === 0) {
        this.hasMoreOlderKlines = false;
        return;
      }

      if (raw.length < 1500) {
        this.hasMoreOlderKlines = false;
      }

      const parsed = parseRawKlines(raw);
      if (parsed.length === 0) return;

      const cacheKey = `${symbol}_${timeframe}`;
      const existing = klineMemoryCache.get(cacheKey) ?? [];
      const mergedMap = new Map<number, HistoricalKline>();
      for (const k of parsed) mergedMap.set(k.time, k);
      for (const k of existing) mergedMap.set(k.time, k);
      const merged = Array.from(mergedMap.values()).sort(
        (a, b) => a.time - b.time,
      );
      klineMemoryCache.set(cacheKey, merged);

      this.callbacks.onOlderKlinesLoaded?.(parsed);
    } finally {
      this.isFetchingOlderKlines = false;
    }
  }

  private flushLiveTradesBuffer(symbol: string): void {
    const hasTrades = this.liveTradeFlushBuffer.length > 0;
    const hasLiqs = this.liveLiquidationFlushBuffer.length > 0;
    if (!hasTrades && !hasLiqs) return;

    const liqBatch = hasLiqs
      ? this.liveLiquidationFlushBuffer.splice(
          0,
          this.liveLiquidationFlushBuffer.length,
        )
      : undefined;

    if (!hasTrades) {
      void persistToIdb({ symbol, liquidations: liqBatch });
      return;
    }

    const batch = this.liveTradeFlushBuffer.splice(
      0,
      this.liveTradeFlushBuffer.length,
    );
    batch.sort((a, b) => a.id - b.id);

    const updatedIntervals = mergeCoverageIntervals(
      coverageMemoryCache.get(symbol) ?? [],
      [
        {
          fromId: batch[0].id,
          toId: batch[batch.length - 1].id,
          fromTime: batch[0].time,
          toTime: batch[batch.length - 1].time,
        },
      ],
    );
    coverageMemoryCache.set(symbol, updatedIntervals);

    const buckets = ingestTradesIntoVpMemory(symbol, batch, false);
    mergeIntoNotableTradeMemoryCache(symbol, batch);
    void persistToIdb({
      symbol,
      trades: batch,
      vpBuckets: buckets,
      intervals: updatedIntervals,
      liquidations: liqBatch,
    });
  }

  private async ensure1mKlinesLoaded(
    symbol: PairSymbol,
    session: number,
    signal: AbortSignal,
  ): Promise<HistoricalKline[]> {
    const cacheKey1m = `${symbol}_1m`;
    const existing1m = klineMemoryCache.get(cacheKey1m);
    if (existing1m && existing1m.length >= 7000) {
      store1mKlinesInMemory(symbol, existing1m);
      return existing1m;
    }

    const mergedMap = new Map<number, HistoricalKline>();
    for (const k of existing1m ?? []) mergedMap.set(k.time, k);

    let cursorEndMs: number | undefined = undefined;
    const maxPages = 5; // 5 x 1500 = 7500 menit (~5.2 hari)

    for (let page = 0; page < maxPages; page++) {
      if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
        break;
      }

      const url: string =
        cursorEndMs === undefined
          ? `${FAPI_BASE}/klines?symbol=${symbol}&interval=1m&limit=1500`
          : `${FAPI_BASE}/klines?symbol=${symbol}&interval=1m&endTime=${cursorEndMs}&limit=1500`;

      const rawBatch = await this.fetchJson<unknown[][]>(
        url,
        signal,
        6000,
        true,
      );
      if (
        session !== this.sessionId ||
        this.isDestroyed ||
        signal.aborted ||
        !Array.isArray(rawBatch) ||
        rawBatch.length === 0
      ) {
        break;
      }

      const oldestMs = Number(rawBatch[0][0]);
      const parsedBatch = parseRawKlines(rawBatch);
      for (const k of parsedBatch) {
        mergedMap.set(k.time, k);
      }

      const snapshot = Array.from(mergedMap.values()).sort(
        (a, b) => a.time - b.time,
      );
      klineMemoryCache.set(cacheKey1m, snapshot);
      store1mKlinesInMemory(symbol, parsedBatch);

      if (rawBatch.length < 1500 || !Number.isFinite(oldestMs)) {
        break;
      }
      cursorEndMs = oldestMs - 1;
      await sleepAbortable(110, signal);
    }

    const full1m = Array.from(mergedMap.values()).sort(
      (a, b) => a.time - b.time,
    );
    if (full1m.length > 0) {
      klineMemoryCache.set(cacheKey1m, full1m);
      store1mKlinesInMemory(symbol, full1m);
      void persistToIdb({ symbol, klines1m: full1m });
    }
    return full1m;
  }

  private async loadKlinesPipeline(
    symbol: PairSymbol,
    timeframe: Timeframe,
    cacheKey: string,
    session: number,
    signal: AbortSignal,
  ): Promise<void> {
    if (timeframe === "1m") {
      const full1m = await this.ensure1mKlinesLoaded(symbol, session, signal);
      if (
        session === this.sessionId &&
        !this.isDestroyed &&
        !signal.aborted &&
        full1m.length > 0
      ) {
        this.callbacks.onHistoricalKlines(full1m.slice(-1500));
      }
      return;
    }

    const klineLimit = getInitialKlineLimit(timeframe);
    const [rawKlines] = await Promise.all([
      this.fetchJson<unknown[][]>(
        `${FAPI_BASE}/klines?symbol=${symbol}&interval=${timeframe}&limit=${klineLimit}`,
        signal,
        6000,
        true,
      ),
      this.ensure1mKlinesLoaded(symbol, session, signal),
    ]);

    if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
      return;
    }

    if (Array.isArray(rawKlines) && rawKlines.length > 0) {
      const parsed = parseRawKlines(rawKlines);
      klineMemoryCache.set(cacheKey, parsed);
      this.callbacks.onHistoricalKlines(parsed);
    }
  }

  private async loadTradesAndVpPipeline(
    symbol: PairSymbol,
    _vpHydrateStartMs: number,
    tradeBackfillStartMs: number,
    hasMemoryTrades: boolean,
    session: number,
    signal: AbortSignal,
  ): Promise<void> {
    if (!hasMemoryTrades || !coverageMemoryCache.has(symbol)) {
      const hydrated = await hydrateSymbolFromIdb(
        symbol,
        Date.now() - VP_RETENTION_MS,
        Date.now() - RAW_TRADE_RETENTION_MS,
      );
      if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
        return;
      }

      if (hydrated.klines1m.length > 0) {
        store1mKlinesInMemory(symbol, hydrated.klines1m);
      }
      if (hydrated.trades.length > 0) {
        mergeIntoTradeMemoryCache(symbol, hydrated.trades);
        const latestCachedId = hydrated.trades[hydrated.trades.length - 1].id;
        if (latestCachedId > this.lastTradeId) {
          this.lastTradeId = latestCachedId;
        }
      }
      if (hydrated.liquidations.length > 0) {
        const tfSec = getTimeframeSeconds(this.activeTimeframe);
        this.callbacks.onHistoricalLiquidations?.(
          hydrated.liquidations.map((ev) => ({
            ...ev,
            candleTime: Math.floor(ev.time / 1000 / tfSec) * tfSec,
          })),
        );
      }
      // Selalu callback onHistoricalTrades agar CandleAggregator turut
      // menarik vp_minute_buckets & notable_trades hasil hydrasi, meski
      // raw_trades sudah lewat 12 jam (kosong).
      this.callbacks.onHistoricalTrades(hydrated.trades);
    }

    const latestRawTrades = await this.fetchJson<RawAggTrade[]>(
      `${FAPI_BASE}/aggTrades?symbol=${symbol}&limit=1000`,
      signal,
      6000,
      true,
    );

    if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
      return;
    }

    if (Array.isArray(latestRawTrades) && latestRawTrades.length > 0) {
      const mappedLatest = latestRawTrades.map(mapRawTrade);
      mappedLatest.sort((a, b) => a.id - b.id);

      const prevKnownId = this.lastTradeId;
      const newestId = mappedLatest[mappedLatest.length - 1].id;
      if (newestId > this.lastTradeId) {
        this.lastTradeId = newestId;
        this.lastTradeAt = Date.now();
      }

      mergeIntoTradeMemoryCache(symbol, mappedLatest);
      mergeIntoNotableTradeMemoryCache(symbol, mappedLatest);
      const updatedIntervals = mergeCoverageIntervals(
        coverageMemoryCache.get(symbol) ?? [],
        [
          {
            fromId: mappedLatest[0].id,
            toId: newestId,
            fromTime: mappedLatest[0].time,
            toTime: mappedLatest[mappedLatest.length - 1].time,
          },
        ],
      );
      coverageMemoryCache.set(symbol, updatedIntervals);

      const buckets = ingestTradesIntoVpMemory(symbol, mappedLatest, false);
      this.callbacks.onHistoricalTrades(mappedLatest);

      void persistToIdb({
        symbol,
        trades: mappedLatest,
        vpBuckets: buckets,
        intervals: updatedIntervals,
        prune: true,
      });

      if (prevKnownId > 0 && mappedLatest[0].id > prevKnownId + 1) {
        await this.patchForwardGap(
          symbol,
          prevKnownId + 1,
          session,
          signal,
          mappedLatest[0].id - 1,
        );
      }
    }

    void this.runWindowedBackfill(
      symbol,
      tradeBackfillStartMs,
      session,
      signal,
    );
  }

  private async patchForwardGap(
    symbol: PairSymbol,
    startFromId: number,
    session: number,
    signal: AbortSignal,
    stopAtMaxId?: number,
  ): Promise<number> {
    if (this.isPatchingGap) return 0;
    this.isPatchingGap = true;

    let cursorId = startFromId;
    const collected: AggTrade[] = [];

    try {
      for (let page = 0; page < 30; page++) {
        if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
          break;
        }
        if (stopAtMaxId !== undefined && cursorId > stopAtMaxId) {
          break;
        }

        const rawBatch = await this.fetchJson<RawAggTrade[]>(
          `${FAPI_BASE}/aggTrades?symbol=${symbol}&fromId=${cursorId}&limit=1000`,
          signal,
          5500,
          true,
        );
        if (
          session !== this.sessionId ||
          this.isDestroyed ||
          signal.aborted ||
          !Array.isArray(rawBatch) ||
          rawBatch.length === 0
        ) {
          break;
        }

        const mapped = rawBatch.map(mapRawTrade).sort((a, b) => a.id - b.id);
        let reachedTarget = false;
        for (const t of mapped) {
          if (stopAtMaxId !== undefined && t.id > stopAtMaxId) {
            reachedTarget = true;
            break;
          }
          if (t.id >= cursorId) {
            collected.push(t);
            cursorId = t.id + 1;
            if (t.id > this.lastTradeId) {
              this.lastTradeId = t.id;
              this.lastTradeAt = Date.now();
            }
          }
        }

        if (reachedTarget || rawBatch.length < 1000) {
          break;
        }
        await sleepAbortable(140, signal);
      }

      if (
        collected.length > 0 &&
        session === this.sessionId &&
        !this.isDestroyed &&
        !signal.aborted
      ) {
        collected.sort((a, b) => a.id - b.id);
        this.lastTradeAt = Date.now();
        mergeIntoTradeMemoryCache(symbol, collected);
        mergeIntoNotableTradeMemoryCache(symbol, collected);
        const updatedIntervals = mergeCoverageIntervals(
          coverageMemoryCache.get(symbol) ?? [],
          [
            {
              fromId: collected[0].id,
              toId: collected[collected.length - 1].id,
              fromTime: collected[0].time,
              toTime: collected[collected.length - 1].time,
            },
          ],
        );
        coverageMemoryCache.set(symbol, updatedIntervals);

        const buckets = ingestTradesIntoVpMemory(symbol, collected, false);
        this.callbacks.onHistoricalTrades(collected);
        void persistToIdb({
          symbol,
          trades: collected,
          vpBuckets: buckets,
          intervals: updatedIntervals,
        });
      }
      return collected.length;
    } finally {
      this.isPatchingGap = false;
    }
  }

  private async runWindowedBackfill(
    symbol: PairSymbol,
    targetStartMs: number,
    session: number,
    signal: AbortSignal,
  ): Promise<void> {
    const WINDOW_MS = 20 * MINUTE_MS;
    let cursorEndMs = Date.now();
    let pendingTradesToPersist: AggTrade[] = [];
    let pendingBucketsToPersist: VpMinuteBucket[] = [];
    let windowsSinceFlush = 0;

    const flushPendingBackfill = () => {
      if (
        pendingTradesToPersist.length === 0 &&
        pendingBucketsToPersist.length === 0
      ) {
        return;
      }
      const tradesBatch = pendingTradesToPersist;
      const bucketsBatch = pendingBucketsToPersist;
      pendingTradesToPersist = [];
      pendingBucketsToPersist = [];
      windowsSinceFlush = 0;

      void persistToIdb({
        symbol,
        trades: tradesBatch,
        vpBuckets: bucketsBatch,
        intervals: coverageMemoryCache.get(symbol) ?? [],
      });
    };

    while (
      cursorEndMs > targetStartMs &&
      session === this.sessionId &&
      !this.isDestroyed &&
      !signal.aborted
    ) {
      while (
        (this.isPatchingGap || Date.now() < this.restBackoffUntil) &&
        session === this.sessionId &&
        !this.isDestroyed &&
        !signal.aborted
      ) {
        await sleepAbortable(800, signal);
      }

      const winStartMs = Math.max(targetStartMs, cursorEndMs - WINDOW_MS);
      const intervals = coverageMemoryCache.get(symbol) ?? [];

      const fullCover = intervals.find(
        (iv) => iv.fromTime <= winStartMs && iv.toTime >= cursorEndMs,
      );
      if (fullCover) {
        cursorEndMs = fullCover.fromTime - 1;
        continue;
      }

      const rightOverlap = intervals.find(
        (iv) => iv.fromTime < cursorEndMs && iv.toTime >= cursorEndMs,
      );
      if (rightOverlap) {
        cursorEndMs = rightOverlap.fromTime;
        continue;
      }

      await sleepAbortable(220, signal);
      if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
        break;
      }

      const firstPage = await this.fetchJson<RawAggTrade[]>(
        `${FAPI_BASE}/aggTrades?symbol=${symbol}&startTime=${winStartMs}&endTime=${cursorEndMs}&limit=1000`,
        signal,
        6500,
        false,
      );

      if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
        break;
      }

      if (!Array.isArray(firstPage)) {
        await sleepAbortable(1500, signal);
        continue;
      }

      if (firstPage.length === 0) {
        cursorEndMs = winStartMs - 1;
        continue;
      }

      const windowTradesMap = new Map<number, AggTrade>();
      for (const raw of firstPage) {
        const mapped = mapRawTrade(raw);
        windowTradesMap.set(mapped.id, mapped);
      }

      let lastFetchedId = firstPage[firstPage.length - 1].a;
      let lastFetchedTime = firstPage[firstPage.length - 1].T;
      let pageCount = firstPage.length;
      let pageIdx = 0;

      while (
        pageCount === 1000 &&
        lastFetchedTime < cursorEndMs &&
        pageIdx < 30 &&
        session === this.sessionId &&
        !this.isDestroyed &&
        !signal.aborted
      ) {
        pageIdx++;
        await sleepAbortable(220, signal);
        if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
          break;
        }

        const nextPage = await this.fetchJson<RawAggTrade[]>(
          `${FAPI_BASE}/aggTrades?symbol=${symbol}&fromId=${lastFetchedId + 1}&limit=1000`,
          signal,
          6500,
          false,
        );
        if (!Array.isArray(nextPage) || nextPage.length === 0) {
          break;
        }

        pageCount = nextPage.length;
        for (const raw of nextPage) {
          if (raw.T > cursorEndMs) {
            pageCount = 0;
            break;
          }
          const mapped = mapRawTrade(raw);
          windowTradesMap.set(mapped.id, mapped);
          lastFetchedId = raw.a;
          lastFetchedTime = raw.T;
        }
      }

      if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
        break;
      }

      const windowTrades = Array.from(windowTradesMap.values()).sort(
        (a, b) => a.id - b.id,
      );

      if (windowTrades.length > 0) {
        const updatedIntervals = mergeCoverageIntervals(
          coverageMemoryCache.get(symbol) ?? [],
          [
            {
              fromId: windowTrades[0].id,
              toId: windowTrades[windowTrades.length - 1].id,
              fromTime: Math.min(winStartMs, windowTrades[0].time),
              toTime: Math.max(
                cursorEndMs,
                windowTrades[windowTrades.length - 1].time,
              ),
            },
          ],
        );
        coverageMemoryCache.set(symbol, updatedIntervals);

        const updatedBuckets = rebuildVpBucketsFromExactWindowTrades(
          symbol,
          windowTrades,
          winStartMs,
          cursorEndMs,
        );

        const rawCutoffMs = Date.now() - RAW_TRADE_RETENTION_MS;
        const recentWindowTrades = windowTrades.filter(
          (t) => t.time >= rawCutoffMs,
        );
        if (recentWindowTrades.length > 0) {
          mergeIntoTradeMemoryCache(symbol, recentWindowTrades);
          this.callbacks.onHistoricalTrades(recentWindowTrades);
          pendingTradesToPersist.push(...recentWindowTrades);
        }

        // Simpan juga trade besar di luar window RAW_TRADE_RETENTION_MS agar
        // masuk ke STORE_NOTABLE_TRADES (persistToIdb memfilter STORE_TRADES
        // dengan RAW_TRADE_RETENTION_MS, tapi tetap menulis notable).
        const notableWindowTrades = windowTrades.filter(
          (t) => t.time < rawCutoffMs && t.quoteQty >= NOTABLE_TRADE_MIN_USD,
        );
        if (notableWindowTrades.length > 0) {
          pendingTradesToPersist.push(...notableWindowTrades);
        }

        mergeIntoNotableTradeMemoryCache(symbol, windowTrades);

        pendingBucketsToPersist.push(...updatedBuckets);
        windowsSinceFlush++;
        if (windowsSinceFlush >= 3) {
          flushPendingBackfill();
        }
      }

      cursorEndMs = winStartMs - 1;
    }

    flushPendingBackfill();
  }

  private openTradeSocket(
    symbol: PairSymbol,
    session: number,
    signal: AbortSignal,
  ): void {
    if (this.tradeReconnectTimer !== null) {
      clearTimeout(this.tradeReconnectTimer);
      this.tradeReconnectTimer = null;
    }
    if (this.tradeWs) {
      this.tradeWs.onclose = null;
      this.tradeWs.onerror = null;
      this.tradeWs.onmessage = null;
      this.tradeWs.close();
      this.tradeWs = null;
    }

    this.tradeWsHasReceivedFirstTrade = false;
    const sym = symbol.toLowerCase();
    const ws = new WebSocket(`${FSTREAM_WS_BASE}/${sym}@aggTrade`);
    this.tradeWs = ws;
    this.tradeWsStartedAt = Date.now();

    ws.onopen = () => {
      if (session !== this.sessionId || this.isDestroyed) {
        ws.close();
        return;
      }
      this.tradeReconnectAttempts = 0;
    };

    ws.onmessage = (event: MessageEvent<string>) => {
      if (session !== this.sessionId || this.isDestroyed) return;

      try {
        const parsed = JSON.parse(event.data) as {
          data?: Record<string, unknown>;
          e?: string;
          a?: number;
          p?: string;
          q?: string;
          T?: number;
          m?: boolean;
        };

        const payload = (parsed.data ?? parsed) as Record<string, unknown>;
        if (
          payload.a === undefined ||
          payload.p === undefined ||
          payload.q === undefined
        ) {
          return;
        }

        const id = Number(payload.a);
        const price = parseFloat(String(payload.p));
        const qty = parseFloat(String(payload.q));
        if (
          !Number.isFinite(id) ||
          !Number.isFinite(price) ||
          !Number.isFinite(qty)
        ) {
          return;
        }

        const tradeTime = Number(payload.T ?? Date.now());

        // Sample server clock offset dari timestamp trade Binance
        const localNow = Date.now();
        const sampleOffset = tradeTime - localNow;
        if (!this.hasClockSample) {
          this.serverClockOffsetMs = sampleOffset;
          this.hasClockSample = true;
        } else {
          // Smooth exponential average agar tidak terpengaruh spike jaringan
          this.serverClockOffsetMs =
            this.serverClockOffsetMs * 0.9 + sampleOffset * 0.1;
        }

        this.lastTradeAt = Date.now();

        if (!this.tradeWsHasReceivedFirstTrade) {
          this.tradeWsHasReceivedFirstTrade = true;
          if (!liveAnchorTimeMap.has(symbol)) {
            liveAnchorTimeMap.set(symbol, tradeTime);
          }
          if (this.lastTradeId > 0 && id > this.lastTradeId + 1) {
            const gapStart = this.lastTradeId + 1;
            void this.patchForwardGap(
              symbol,
              gapStart,
              session,
              signal,
              id - 1,
            ).then(() => {
              if (session === this.sessionId && !this.isDestroyed) {
                this.callbacks.onStatusChange("connected");
              }
            });
          } else {
            this.callbacks.onStatusChange("connected");
          }
        }

        if (id <= this.lastTradeId && this.lastTradeId > 0) return;

        this.lastTradeId = id;

        const tradeObj: AggTrade = {
          id,
          price,
          qty,
          quoteQty: price * qty,
          time: tradeTime,
          isBuyerMaker: Boolean(payload.m),
        };

        appendLiveTradeToMemoryCache(symbol, tradeObj);
        mergeIntoNotableTradeMemoryCache(symbol, [tradeObj]);
        ingestTradesIntoVpMemory(symbol, [tradeObj], false);
        this.liveTradeFlushBuffer.push(tradeObj);
        if (this.liveTradeFlushBuffer.length >= LIVE_FLUSH_BATCH_SIZE) {
          this.flushLiveTradesBuffer(symbol);
        }

        this.callbacks.onTrade(tradeObj);
      } catch {
        // Abaikan frame JSON corrupt
      }
    };

    ws.onerror = () => {};

    ws.onclose = () => {
      if (session !== this.sessionId || this.isDestroyed) return;
      this.callbacks.onStatusChange("disconnected");

      const delay = Math.min(1000 * 2 ** this.tradeReconnectAttempts, 6000);
      this.tradeReconnectAttempts++;
      this.tradeReconnectTimer = window.setTimeout(() => {
        if (session === this.sessionId && !this.isDestroyed) {
          this.openTradeSocket(symbol, session, signal);
        }
      }, delay);
    };
  }

  private openDepthSocket(symbol: PairSymbol, session: number): void {
    if (this.depthReconnectTimer !== null) {
      clearTimeout(this.depthReconnectTimer);
      this.depthReconnectTimer = null;
    }
    if (this.depthWs) {
      this.depthWs.onclose = null;
      this.depthWs.onerror = null;
      this.depthWs.onmessage = null;
      this.depthWs.close();
      this.depthWs = null;
    }

    const sym = symbol.toLowerCase();
    const ws = new WebSocket(`${FSTREAM_WS_BASE}/${sym}@depth20@100ms`);
    this.depthWs = ws;

    ws.onopen = () => {
      if (session !== this.sessionId || this.isDestroyed) {
        ws.close();
        return;
      }
      this.depthReconnectAttempts = 0;
    };

    ws.onmessage = (event: MessageEvent<string>) => {
      if (session !== this.sessionId || this.isDestroyed) return;

      try {
        const parsed = JSON.parse(event.data) as {
          data?: Record<string, unknown>;
          b?: [string, string][];
          a?: [string, string][];
          u?: number;
        };
        const payload = (parsed.data ?? parsed) as Record<string, unknown>;
        const rawBids = payload.b as [string, string][] | undefined;
        const rawAsks = payload.a as [string, string][] | undefined;
        if (!Array.isArray(rawBids) || !Array.isArray(rawAsks)) return;

        const mapLevels = (levels: [string, string][]): OrderBookLevel[] =>
          levels.map(([priceStr, qtyStr]) => ({
            price: parseFloat(priceStr),
            qty: parseFloat(qtyStr),
          }));

        this.callbacks.onDepth({
          lastUpdateId: Number(payload.u ?? 0),
          bids: mapLevels(rawBids),
          asks: mapLevels(rawAsks),
        });
      } catch {
        // Abaikan frame depth corrupt
      }
    };

    ws.onerror = () => {};

    ws.onclose = () => {
      if (session !== this.sessionId || this.isDestroyed) return;
      const delay = Math.min(1000 * 2 ** this.depthReconnectAttempts, 8000);
      this.depthReconnectAttempts++;
      this.depthReconnectTimer = window.setTimeout(() => {
        if (session === this.sessionId && !this.isDestroyed) {
          this.openDepthSocket(symbol, session);
        }
      }, delay);
    };
  }

  private startDeepDepthPoller(
    symbol: PairSymbol,
    session: number,
    signal: AbortSignal,
  ): void {
    if (this.deepDepthPollTimer !== null) {
      clearInterval(this.deepDepthPollTimer);
      this.deepDepthPollTimer = null;
    }

    const poll = async () => {
      if (session !== this.sessionId || this.isDestroyed) return;
      if (!this.callbacks.onDeepDepth) return;

      const data = await this.fetchJson<{
        lastUpdateId?: number;
        bids?: [string, string][];
        asks?: [string, string][];
      }>(
        `${FAPI_BASE}/depth?symbol=${encodeURIComponent(symbol)}&limit=1000`,
        signal,
        5000,
      );

      if (
        !data ||
        session !== this.sessionId ||
        this.isDestroyed ||
        !Array.isArray(data.bids) ||
        !Array.isArray(data.asks)
      ) {
        return;
      }

      this.callbacks.onDeepDepth?.({
        lastUpdateId: Number(data.lastUpdateId ?? 0),
        bids: data.bids.map(([priceStr, qtyStr]) => ({
          price: parseFloat(priceStr),
          qty: parseFloat(qtyStr),
        })),
        asks: data.asks.map(([priceStr, qtyStr]) => ({
          price: parseFloat(priceStr),
          qty: parseFloat(qtyStr),
        })),
      });
    };

    void poll();
    this.deepDepthPollTimer = window.setInterval(() => {
      void poll();
    }, 2000);
  }

  private openLiquidationSocket(symbol: PairSymbol, session: number): void {
    if (this.liqReconnectTimer !== null) {
      clearTimeout(this.liqReconnectTimer);
      this.liqReconnectTimer = null;
    }
    if (this.liqWs) {
      this.liqWs.onclose = null;
      this.liqWs.onerror = null;
      this.liqWs.onmessage = null;
      this.liqWs.close();
      this.liqWs = null;
    }

    const ws = new WebSocket(`${FSTREAM_WS_BASE}/!forceOrder@arr`);
    this.liqWs = ws;

    ws.onopen = () => {
      if (session !== this.sessionId || this.isDestroyed) {
        ws.close();
        return;
      }
      this.liqReconnectAttempts = 0;
    };

    ws.onmessage = (event: MessageEvent<string>) => {
      if (session !== this.sessionId || this.isDestroyed) return;

      try {
        const parsed = JSON.parse(event.data) as
          | { data?: unknown; o?: Record<string, unknown>; E?: number }
          | Array<{ o?: Record<string, unknown>; E?: number }>;

        const items = Array.isArray(parsed)
          ? parsed
          : Array.isArray((parsed as { data?: unknown }).data)
            ? ((parsed as { data: unknown[] }).data as Array<{
                o?: Record<string, unknown>;
                E?: number;
              }>)
            : [
                (
                  parsed as {
                    data?: { o?: Record<string, unknown>; E?: number };
                  }
                ).data ?? parsed,
              ];

        const tfSec = getTimeframeSeconds(this.activeTimeframe);

        for (const item of items) {
          const order = (item as { o?: Record<string, unknown> })?.o;
          if (!order) continue;

          const eventSymbol = String(order.s ?? "").toUpperCase();
          if (eventSymbol !== symbol) continue;

          const rawSide = String(order.S ?? "").toUpperCase();
          if (rawSide !== "BUY" && rawSide !== "SELL") continue;

          const avgPrice = parseFloat(String(order.ap ?? "0"));
          const orderPrice = parseFloat(String(order.p ?? "0"));
          const price = avgPrice > 0 ? avgPrice : orderPrice;

          const filledQty = parseFloat(String(order.z ?? "0"));
          const orderQty = parseFloat(String(order.q ?? "0"));
          const qty = filledQty > 0 ? filledQty : orderQty;

          if (
            !Number.isFinite(price) ||
            price <= 0 ||
            !Number.isFinite(qty) ||
            qty <= 0
          ) {
            continue;
          }

          const time = Number(
            order.T ?? (item as { E?: number }).E ?? Date.now(),
          );
          const candleTime = Math.floor(time / 1000 / tfSec) * tfSec;
          const side: LiquidationSide = rawSide;

          const liqEvent: LiquidationEvent = {
            id: `${symbol}-${time}-${side}-${++this.liqSeq}`,
            time,
            candleTime,
            side,
            price,
            qty,
            notionalUsd: price * qty,
          };

          let list = liquidationMemoryCache.get(symbol);
          if (!list) {
            list = [];
            liquidationMemoryCache.set(symbol, list);
          }
          list.push(liqEvent);
          if (list.length > MAX_MEM_LIQUIDATIONS_PER_SYMBOL) {
            list.splice(0, list.length - MAX_MEM_LIQUIDATIONS_PER_SYMBOL);
          }

          this.liveLiquidationFlushBuffer.push(liqEvent);
          this.callbacks.onLiquidation?.(liqEvent);
        }
      } catch {
        // Abaikan frame forceOrder corrupt
      }
    };

    ws.onerror = () => {};

    ws.onclose = () => {
      if (session !== this.sessionId || this.isDestroyed) return;
      const delay = Math.min(1000 * 2 ** this.liqReconnectAttempts, 8000);
      this.liqReconnectAttempts++;
      this.liqReconnectTimer = window.setTimeout(() => {
        if (session === this.sessionId && !this.isDestroyed) {
          this.openLiquidationSocket(symbol, session);
        }
      }, delay);
    };
  }

  private async loadOpenInterestPipeline(
    symbol: PairSymbol,
    timeframe: Timeframe,
    cacheKey: string,
    session: number,
    signal: AbortSignal,
  ): Promise<void> {
    const period = mapTimeframeToOiPeriod(timeframe);
    if (!period) return;

    const rawHist = await this.fetchJson<
      Array<{
        symbol: string;
        sumOpenInterest: string;
        sumOpenInterestValue: string;
        timestamp: number;
      }>
    >(
      `${FAPI_DATA_BASE}/openInterestHist?symbol=${symbol}&period=${period}&limit=500`,
      signal,
      6000,
      false,
    );

    if (
      session !== this.sessionId ||
      this.isDestroyed ||
      signal.aborted ||
      !Array.isArray(rawHist) ||
      rawHist.length === 0
    ) {
      return;
    }

    const sorted = [...rawHist].sort((a, b) => a.timestamp - b.timestamp);
    const tfSec = getTimeframeSeconds(timeframe);
    const points: OpenInterestPoint[] = [];

    for (let i = 0; i < sorted.length; i++) {
      const oi = parseFloat(sorted[i].sumOpenInterest);
      if (!Number.isFinite(oi)) continue;
      const prevOi = i > 0 ? parseFloat(sorted[i - 1].sumOpenInterest) : oi;
      const time = Math.floor(sorted[i].timestamp / 1000 / tfSec) * tfSec;
      points.push({
        time,
        openInterest: oi,
        oiDelta: Number.isFinite(prevOi) ? oi - prevOi : 0,
      });
    }

    if (points.length > 0) {
      oiMemoryCache.set(cacheKey, points);
      const latest = points[points.length - 1];
      this.lastKnownOi = latest.openInterest;
      if (this.activeOiCandleTime === 0) {
        this.activeOiCandleTime = latest.time;
        this.activeOiCandleBase = latest.openInterest - latest.oiDelta;
      }
      this.callbacks.onHistoricalOpenInterest?.(points);
    }
  }

  private startOpenInterestPoller(
    symbol: PairSymbol,
    timeframe: Timeframe,
    cacheKey: string,
    session: number,
    signal: AbortSignal,
  ): void {
    if (this.oiPollTimer !== null) {
      clearInterval(this.oiPollTimer);
    }

    const pollOnce = async () => {
      if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
        return;
      }

      const res = await this.fetchJson<{
        openInterest: string;
        symbol: string;
        time: number;
      }>(`${FAPI_BASE}/openInterest?symbol=${symbol}`, signal, 4500, false);

      if (
        session !== this.sessionId ||
        this.isDestroyed ||
        signal.aborted ||
        !res
      ) {
        return;
      }

      const currentOi = parseFloat(res.openInterest);
      if (!Number.isFinite(currentOi) || currentOi <= 0) return;

      const tfSec = getTimeframeSeconds(timeframe);
      const eventTimeSec = Math.floor((res.time || Date.now()) / 1000);
      const candleTime = Math.floor(eventTimeSec / tfSec) * tfSec;

      if (candleTime !== this.activeOiCandleTime) {
        this.activeOiCandleBase = this.lastKnownOi ?? currentOi;
        this.activeOiCandleTime = candleTime;
      } else if (this.activeOiCandleBase === null) {
        this.activeOiCandleBase = this.lastKnownOi ?? currentOi;
      }

      const oiDelta = currentOi - this.activeOiCandleBase;
      this.lastKnownOi = currentOi;

      const point: OpenInterestPoint = {
        time: candleTime,
        openInterest: currentOi,
        oiDelta,
      };

      const existing = oiMemoryCache.get(cacheKey) ?? [];
      if (
        existing.length > 0 &&
        existing[existing.length - 1].time === candleTime
      ) {
        existing[existing.length - 1] = point;
      } else {
        existing.push(point);
        if (existing.length > 1500) {
          existing.splice(0, existing.length - 1500);
        }
      }
      oiMemoryCache.set(cacheKey, existing);

      this.callbacks.onOpenInterest?.(point);
    };

    void pollOnce();
    this.oiPollTimer = window.setInterval(() => {
      void pollOnce();
    }, OI_POLL_INTERVAL_MS);
  }

  private startFallbackPoller(
    symbol: PairSymbol,
    session: number,
    signal: AbortSignal,
  ): void {
    if (this.fallbackPollTimer !== null) {
      clearInterval(this.fallbackPollTimer);
    }

    this.fallbackPollTimer = window.setInterval(async () => {
      if (session !== this.sessionId || this.isDestroyed) return;

      const now = Date.now();
      const staleDuration = now - this.lastTradeAt;

      if (
        this.tradeWs &&
        ((this.tradeWs.readyState === WebSocket.CONNECTING &&
          now - this.tradeWsStartedAt > 6000) ||
          (this.tradeWs.readyState === WebSocket.OPEN && staleDuration > 8000))
      ) {
        this.lastTradeAt = now;
        this.openTradeSocket(symbol, session, signal);
      }

      if (this.isPollingFallback || this.isPatchingGap) return;
      if (staleDuration < 2500) return;

      this.isPollingFallback = true;
      try {
        if (this.lastTradeId > 0) {
          const fetchedCount = await this.patchForwardGap(
            symbol,
            this.lastTradeId + 1,
            session,
            signal,
          );
          if (
            fetchedCount > 0 &&
            session === this.sessionId &&
            !this.isDestroyed
          ) {
            this.callbacks.onStatusChange("connected");
          }
          return;
        }

        const fresh = await this.fetchJson<RawAggTrade[]>(
          `${FAPI_BASE}/aggTrades?symbol=${symbol}&limit=200`,
          signal,
          4000,
          true,
        );
        if (
          session !== this.sessionId ||
          this.isDestroyed ||
          !Array.isArray(fresh) ||
          fresh.length === 0
        ) {
          return;
        }

        this.callbacks.onStatusChange("connected");
        for (const raw of fresh) {
          if (raw.a <= this.lastTradeId) continue;
          this.lastTradeId = raw.a;
          this.lastTradeAt = Date.now();
          const tradeObj = mapRawTrade(raw);
          appendLiveTradeToMemoryCache(symbol, tradeObj);
          mergeIntoNotableTradeMemoryCache(symbol, [tradeObj]);
          ingestTradesIntoVpMemory(symbol, [tradeObj], false);
          this.liveTradeFlushBuffer.push(tradeObj);
          this.callbacks.onTrade(tradeObj);
        }
      } finally {
        this.isPollingFallback = false;
      }
    }, 2000);
  }

  public disconnect(): void {
    if (
      this.activeSymbol &&
      (this.liveTradeFlushBuffer.length > 0 ||
        this.liveLiquidationFlushBuffer.length > 0)
    ) {
      this.flushLiveTradesBuffer(this.activeSymbol);
    }

    this.isDestroyed = true;
    this.sessionId++;
    this.lastTradeAt = 0;
    this.lastTradeId = 0;
    this.tradeWsHasReceivedFirstTrade = false;
    this.activeSymbol = null;

    this.isFetchingOlderKlines = false;
    this.hasMoreOlderKlines = true;

    this.lastKnownOi = null;
    this.activeOiCandleTime = 0;
    this.activeOiCandleBase = null;

    if (this.liqReconnectTimer !== null) {
      clearTimeout(this.liqReconnectTimer);
      this.liqReconnectTimer = null;
    }
    if (this.oiPollTimer !== null) {
      clearInterval(this.oiPollTimer);
      this.oiPollTimer = null;
    }
    if (this.liqWs) {
      this.liqWs.onclose = null;
      this.liqWs.onerror = null;
      this.liqWs.onmessage = null;
      this.liqWs.close();
      this.liqWs = null;
    }

    if (this.visibilityHandler) {
      document.removeEventListener("visibilitychange", this.visibilityHandler);
      this.visibilityHandler = null;
    }
    if (this.pageHideHandler) {
      window.removeEventListener("pagehide", this.pageHideHandler);
      window.removeEventListener("beforeunload", this.pageHideHandler);
      this.pageHideHandler = null;
    }
    if (this.restAbortController) {
      this.restAbortController.abort();
      this.restAbortController = null;
    }
    if (this.tradeReconnectTimer !== null) {
      clearTimeout(this.tradeReconnectTimer);
      this.tradeReconnectTimer = null;
    }
    if (this.depthReconnectTimer !== null) {
      clearTimeout(this.depthReconnectTimer);
      this.depthReconnectTimer = null;
    }
    if (this.fallbackPollTimer !== null) {
      clearInterval(this.fallbackPollTimer);
      this.fallbackPollTimer = null;
    }
    if (this.liveFlushTimer !== null) {
      clearInterval(this.liveFlushTimer);
      this.liveFlushTimer = null;
    }
    if (this.tradeWs) {
      this.tradeWs.onclose = null;
      this.tradeWs.onerror = null;
      this.tradeWs.onmessage = null;
      this.tradeWs.close();
      this.tradeWs = null;
    }
    if (this.depthWs) {
      this.depthWs.onclose = null;
      this.depthWs.onerror = null;
      this.depthWs.onmessage = null;
      this.depthWs.close();
      this.depthWs = null;
    }
  }
}
