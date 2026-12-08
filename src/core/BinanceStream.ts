import type {
  AggTrade,
  ConnectionStatus,
  OrderBookLevel,
  OrderBookSnapshot,
  PairSymbol,
  Timeframe,
} from "../types/market";
import type { HistoricalKline } from "./CandleAggregator";

interface StreamCallbacks {
  onHistoricalKlines: (klines: HistoricalKline[]) => void;
  onHistoricalTrades: (trades: AggTrade[]) => void;
  onTrade: (trade: AggTrade) => void;
  onDepth: (depth: OrderBookSnapshot) => void;
  onStatusChange: (status: ConnectionStatus) => void;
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

const FAPI_BASE = "https://fapi.binance.com/fapi/v1";
const FSTREAM_COMBINED_BASE = "wss://fstream.binance.com/stream";

const IDB_NAME = "tsh_chart_trade_cache_v1";
const IDB_STORE = "trades";
const IDB_VERSION = 1;

const MAX_IDB_INITIAL_LOAD = 25000;
const MAX_MEM_TRADES_PER_SYMBOL = 150000;

// In-memory cache lintas timeframe agar pindah TF instan (0ms)
const klineMemoryCache = new Map<string, HistoricalKline[]>();
const tradeMemoryCache = new Map<string, AggTrade[]>();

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

function openTradeCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          const store = db.createObjectStore(IDB_STORE, {
            keyPath: ["symbol", "id"],
          });
          store.createIndex("by_symbol_time", ["symbol", "time"], {
            unique: false,
          });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function loadRecentCachedTrades(
  symbol: string,
  minTimeMs: number,
  maxRows = MAX_IDB_INITIAL_LOAD,
): Promise<AggTrade[]> {
  const db = await openTradeCacheDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const store = tx.objectStore(IDB_STORE);
      const index = store.index("by_symbol_time");
      const range = IDBKeyRange.bound(
        [symbol, minTimeMs],
        [symbol, Number.MAX_SAFE_INTEGER],
      );

      const rows: AggTrade[] = [];
      const req = index.openCursor(range, "prev");
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor && rows.length < maxRows) {
          const val = cursor.value as CachedTradeRecord;
          rows.push({
            id: val.id,
            price: val.price,
            qty: val.qty,
            quoteQty: val.quoteQty,
            time: val.time,
            isBuyerMaker: val.isBuyerMaker,
          });
          cursor.continue();
        } else {
          rows.sort((a, b) => a.id - b.id);
          resolve(rows);
        }
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function saveTradesToCache(
  symbol: string,
  trades: AggTrade[],
  pruneBeforeMs?: number,
): Promise<void> {
  if (trades.length === 0) return;
  const db = await openTradeCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);

      for (const t of trades) {
        store.put({
          symbol,
          id: t.id,
          price: t.price,
          qty: t.qty,
          quoteQty: t.quoteQty,
          time: t.time,
          isBuyerMaker: t.isBuyerMaker,
        });
      }

      if (pruneBeforeMs !== undefined) {
        const index = store.index("by_symbol_time");
        const staleRange = IDBKeyRange.bound(
          [symbol, 0],
          [symbol, pruneBeforeMs],
        );
        const cursorReq = index.openKeyCursor(staleRange);
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            store.delete(cursor.primaryKey);
            cursor.continue();
          }
        };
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

async function fetchJsonWithTimeout<T>(
  url: string,
  parentSignal: AbortSignal,
  timeoutMs = 5500,
): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const onParentAbort = () => controller.abort();
  parentSignal.addEventListener("abort", onParentAbort, { once: true });

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener("abort", onParentAbort);
  }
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
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private fallbackPollTimer: number | null = null;
  private restAbortController: AbortController | null = null;
  private visibilityHandler: (() => void) | null = null;

  private lastTradeAt = 0;
  private lastTradeId = 0;
  private wsStartedAt = 0;
  private reconnectAttempts = 0;
  private sessionId = 0;
  private isDestroyed = false;
  private isPollingFallback = false;
  private callbacks: StreamCallbacks;

  constructor(callbacks: StreamCallbacks) {
    this.callbacks = callbacks;
  }

  public async connect(
    symbol: PairSymbol,
    timeframe: Timeframe,
  ): Promise<void> {
    this.disconnect();
    this.isDestroyed = false;
    const currentSession = ++this.sessionId;
    const abortController = new AbortController();
    this.restAbortController = abortController;

    this.callbacks.onStatusChange("connecting");

    this.visibilityHandler = () => {
      if (
        document.visibilityState === "visible" &&
        !this.isDestroyed &&
        currentSession === this.sessionId
      ) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
          this.openCombinedSocket(symbol, currentSession);
        }
      }
    };
    document.addEventListener("visibilitychange", this.visibilityHandler);

    // 1. Buka Combined WebSocket + fallback poller langsung
    this.openCombinedSocket(symbol, currentSession);
    this.startFallbackPoller(symbol, currentSession, abortController.signal);

    // 2. INSTANT CACHE RENDER (0ms saat ganti timeframe atau reload cepat)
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

    const nowMs = Date.now();
    const todayUtcStartMs = Math.floor(nowMs / 86400000) * 86400000;
    const targetBackfillStartMs = todayUtcStartMs - 86400000;

    // 3. Jalankan Klines Pipeline & Trades Pipeline SECARA TERPISAH (tidak saling tunggu!)
    void this.loadKlinesPipeline(
      symbol,
      timeframe,
      cacheKey,
      currentSession,
      abortController.signal,
    );

    void this.loadTradesPipeline(
      symbol,
      targetBackfillStartMs,
      Boolean(memTrades && memTrades.length > 0),
      currentSession,
      abortController.signal,
    );
  }

  private async loadKlinesPipeline(
    symbol: PairSymbol,
    timeframe: Timeframe,
    cacheKey: string,
    session: number,
    signal: AbortSignal,
  ): Promise<void> {
    const klineLimit = getInitialKlineLimit(timeframe);
    const rawKlines = await fetchJsonWithTimeout<unknown[][]>(
      `${FAPI_BASE}/klines?symbol=${symbol}&interval=${timeframe}&limit=${klineLimit}`,
      signal,
      5500,
    );

    if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
      return;
    }

    if (!Array.isArray(rawKlines) || rawKlines.length === 0) {
      return;
    }

    const oldestKlineOpenMs = Number(rawKlines[0][0]);
    const initialKlines = parseRawKlines(rawKlines);
    klineMemoryCache.set(cacheKey, initialKlines);
    this.callbacks.onHistoricalKlines(initialKlines);

    // Khusus 1m, tarik tambahan 1500 klines mundur di background agar 2 sesi harian penuh tercover
    if (timeframe === "1m" && Number.isFinite(oldestKlineOpenMs)) {
      const olderRawKlines = await fetchJsonWithTimeout<unknown[][]>(
        `${FAPI_BASE}/klines?symbol=${symbol}&interval=1m&endTime=${oldestKlineOpenMs - 1}&limit=1500`,
        signal,
        5500,
      );
      if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
        return;
      }

      if (Array.isArray(olderRawKlines) && olderRawKlines.length > 0) {
        const mergedKlineMap = new Map<number, HistoricalKline>();
        for (const k of parseRawKlines(olderRawKlines)) {
          mergedKlineMap.set(k.time, k);
        }
        for (const k of initialKlines) {
          mergedKlineMap.set(k.time, k);
        }
        const fullKlines = Array.from(mergedKlineMap.values()).sort(
          (a, b) => a.time - b.time,
        );
        klineMemoryCache.set(cacheKey, fullKlines);
        this.callbacks.onHistoricalKlines(fullKlines);
      }
    }
  }

  private async loadTradesPipeline(
    symbol: PairSymbol,
    targetBackfillStartMs: number,
    hasMemoryTrades: boolean,
    session: number,
    signal: AbortSignal,
  ): Promise<void> {
    // Jika belum ada di RAM (pertama kali buka pair), baca max 25k trade terbaru dari IndexedDB
    let cachedTrades: AggTrade[] = tradeMemoryCache.get(symbol) ?? [];
    if (!hasMemoryTrades) {
      const idbRows = await loadRecentCachedTrades(
        symbol,
        targetBackfillStartMs,
        MAX_IDB_INITIAL_LOAD,
      );
      if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
        return;
      }
      if (idbRows.length > 0) {
        cachedTrades = mergeIntoTradeMemoryCache(symbol, idbRows);
        this.callbacks.onHistoricalTrades(idbRows);
      }
    }

    const latestRawTrades = await fetchJsonWithTimeout<RawAggTrade[]>(
      `${FAPI_BASE}/aggTrades?symbol=${symbol}&limit=1000`,
      signal,
      5500,
    );

    if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
      return;
    }

    if (Array.isArray(latestRawTrades) && latestRawTrades.length > 0) {
      const mappedLatest = latestRawTrades.map(mapRawTrade);
      const newestId = mappedLatest[mappedLatest.length - 1].id;
      if (newestId > this.lastTradeId) {
        this.lastTradeId = newestId;
      }

      cachedTrades = mergeIntoTradeMemoryCache(symbol, mappedLatest);
      this.callbacks.onHistoricalTrades(mappedLatest);
      void saveTradesToCache(
        symbol,
        mappedLatest,
        targetBackfillStartMs - 86400000,
      );

      // Background progressive backfill mundur untuk menutup sesi harian
      void this.runProgressiveBackfill(
        symbol,
        mappedLatest[0].id,
        mappedLatest[0].time,
        targetBackfillStartMs,
        cachedTrades,
        session,
        signal,
      );
    }
  }

  private async runProgressiveBackfill(
    symbol: PairSymbol,
    startOldestId: number,
    startOldestTimeMs: number,
    targetStartMs: number,
    cachedTrades: AggTrade[],
    session: number,
    signal: AbortSignal,
  ): Promise<void> {
    let cursorId = startOldestId;
    let oldestTimeMs = startOldestTimeMs;

    const cachedOldestId =
      cachedTrades.length > 0 ? cachedTrades[0].id : Infinity;
    const cachedNewestId =
      cachedTrades.length > 0 ? cachedTrades[cachedTrades.length - 1].id : -1;
    const cacheCoversTarget =
      cachedTrades.length > 0 && cachedTrades[0].time <= targetStartMs + 60000;

    const maxPages = 120; // Maks 120.000 aggTrades backfill di background
    let stagedEmit: AggTrade[] = [];

    for (let page = 0; page < maxPages; page++) {
      if (
        session !== this.sessionId ||
        this.isDestroyed ||
        signal.aborted ||
        cursorId <= 1 ||
        oldestTimeMs <= targetStartMs
      ) {
        break;
      }

      if (cacheCoversTarget && cursorId <= cachedNewestId + 1) {
        break;
      }

      if (
        cachedTrades.length > 0 &&
        cursorId <= cachedNewestId + 1 &&
        cursorId > cachedOldestId
      ) {
        cursorId = cachedOldestId;
        oldestTimeMs = cachedTrades[0].time;
        continue;
      }

      await sleepAbortable(320, signal);
      if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
        break;
      }

      const fromId = Math.max(1, cursorId - 1000);
      const rawBatch = await fetchJsonWithTimeout<RawAggTrade[]>(
        `${FAPI_BASE}/aggTrades?symbol=${symbol}&fromId=${fromId}&limit=1000`,
        signal,
        5500,
      );

      if (session !== this.sessionId || this.isDestroyed || signal.aborted) {
        break;
      }

      if (!Array.isArray(rawBatch) || rawBatch.length === 0) {
        await sleepAbortable(1000, signal);
        break;
      }

      const filtered: AggTrade[] = [];
      for (const raw of rawBatch) {
        if (raw.a < cursorId) {
          filtered.push(mapRawTrade(raw));
        }
      }

      if (filtered.length === 0) {
        break;
      }

      filtered.sort((a, b) => a.id - b.id);
      cursorId = filtered[0].id;
      oldestTimeMs = filtered[0].time;

      mergeIntoTradeMemoryCache(symbol, filtered);
      void saveTradesToCache(symbol, filtered);
      stagedEmit.push(...filtered);

      if (stagedEmit.length >= 3000) {
        const batch = stagedEmit;
        stagedEmit = [];
        this.callbacks.onHistoricalTrades(batch);
      }
    }

    if (
      stagedEmit.length > 0 &&
      session === this.sessionId &&
      !this.isDestroyed &&
      !signal.aborted
    ) {
      this.callbacks.onHistoricalTrades(stagedEmit);
    }
  }

  private openCombinedSocket(symbol: PairSymbol, session: number): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.onmessage = null;
      this.ws.close();
      this.ws = null;
    }

    const sym = symbol.toLowerCase();
    const ws = new WebSocket(
      `${FSTREAM_COMBINED_BASE}?streams=${sym}@aggTrade/${sym}@depth20@100ms`,
    );
    this.ws = ws;
    this.wsStartedAt = Date.now();

    ws.onopen = () => {
      if (session !== this.sessionId || this.isDestroyed) {
        ws.close();
        return;
      }
      this.reconnectAttempts = 0;
      this.callbacks.onStatusChange("connected");
    };

    ws.onmessage = (event: MessageEvent<string>) => {
      if (session !== this.sessionId || this.isDestroyed) return;

      try {
        const parsed = JSON.parse(event.data) as {
          stream?: string;
          data?: Record<string, unknown>;
          e?: string;
        };

        const streamName = parsed.stream ?? "";
        const payload = (parsed.data ?? parsed) as Record<string, unknown>;

        if (streamName.endsWith("@aggTrade") || payload.e === "aggTrade") {
          const p = payload.p as string | undefined;
          const q = payload.q as string | undefined;
          if (p === undefined || q === undefined) return;

          const price = parseFloat(p);
          const qty = parseFloat(q);
          if (!Number.isFinite(price) || !Number.isFinite(qty)) return;

          const id = Number(payload.a ?? Date.now());
          if (id <= this.lastTradeId && this.lastTradeId > 0) return;

          this.lastTradeId = id;
          this.lastTradeAt = Date.now();

          const tradeObj: AggTrade = {
            id,
            price,
            qty,
            quoteQty: price * qty,
            time: Number(payload.T ?? Date.now()),
            isBuyerMaker: Boolean(payload.m),
          };
          appendLiveTradeToMemoryCache(symbol, tradeObj);
          this.callbacks.onTrade(tradeObj);
          return;
        }

        if (
          streamName.includes("@depth20") ||
          (Array.isArray(payload.b) && Array.isArray(payload.a))
        ) {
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
        }
      } catch {
        // Abaikan frame JSON corrupt
      }
    };

    ws.onerror = () => {
      // Ditangani onclose
    };

    ws.onclose = () => {
      if (session !== this.sessionId || this.isDestroyed) return;
      this.callbacks.onStatusChange("disconnected");

      const delay = Math.min(1000 * 2 ** this.reconnectAttempts, 8000);
      this.reconnectAttempts++;
      this.reconnectTimer = window.setTimeout(() => {
        if (session === this.sessionId && !this.isDestroyed) {
          this.openCombinedSocket(symbol, session);
        }
      }, delay);
    };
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
      if (this.isPollingFallback) return;

      const now = Date.now();
      if (
        this.ws &&
        this.ws.readyState === WebSocket.CONNECTING &&
        now - this.wsStartedAt > 7000
      ) {
        this.openCombinedSocket(symbol, session);
      }

      if (now - this.lastTradeAt < 3000) return;

      this.isPollingFallback = true;
      try {
        const url =
          this.lastTradeId > 0
            ? `${FAPI_BASE}/aggTrades?symbol=${symbol}&fromId=${this.lastTradeId + 1}&limit=500`
            : `${FAPI_BASE}/aggTrades?symbol=${symbol}&limit=100`;

        const fresh = await fetchJsonWithTimeout<RawAggTrade[]>(
          url,
          signal,
          4000,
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
          this.callbacks.onTrade(tradeObj);
        }
      } finally {
        this.isPollingFallback = false;
      }
    }, 2500);
  }

  public disconnect(): void {
    this.isDestroyed = true;
    this.sessionId++;
    this.lastTradeAt = 0;
    this.lastTradeId = 0;

    if (this.visibilityHandler) {
      document.removeEventListener("visibilitychange", this.visibilityHandler);
      this.visibilityHandler = null;
    }
    if (this.restAbortController) {
      this.restAbortController.abort();
      this.restAbortController = null;
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.fallbackPollTimer !== null) {
      clearInterval(this.fallbackPollTimer);
      this.fallbackPollTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.onmessage = null;
      this.ws.close();
      this.ws = null;
    }
  }
}
