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

const FAPI_BASE = "https://fapi.binance.com/fapi/v1";
const FSTREAM_COMBINED_BASE = "wss://fstream.binance.com/stream";

async function fetchJsonWithTimeout<T>(
  url: string,
  parentSignal: AbortSignal,
  timeoutMs = 6000,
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

    // 1. Buka 1 Combined WebSocket untuk aggTrade + depth20
    this.openCombinedSocket(symbol, currentSession);

    // 2. Jalankan fallback poller: hanya aktif jika > 3 detik tidak ada trade dari WS
    this.startFallbackPoller(symbol, currentSession, abortController.signal);

    // 3. Tarik 250 candle historis + batch pertama 1000 aggTrades
    const [rawKlines, latestRawTrades] = await Promise.all([
      fetchJsonWithTimeout<unknown[][]>(
        `${FAPI_BASE}/klines?symbol=${symbol}&interval=${timeframe}&limit=250`,
        abortController.signal,
        6000,
      ),
      fetchJsonWithTimeout<RawAggTrade[]>(
        `${FAPI_BASE}/aggTrades?symbol=${symbol}&limit=1000`,
        abortController.signal,
        6000,
      ),
    ]);

    if (currentSession !== this.sessionId || this.isDestroyed) return;

    if (Array.isArray(rawKlines) && rawKlines.length > 0) {
      const klines: HistoricalKline[] = rawKlines.map((k) => {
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
      this.callbacks.onHistoricalKlines(klines);
    }

    if (Array.isArray(latestRawTrades) && latestRawTrades.length > 0) {
      const oldestId = latestRawTrades[0].a;
      const newestId = latestRawTrades[latestRawTrades.length - 1].a;
      if (newestId > this.lastTradeId) {
        this.lastTradeId = newestId;
      }

      // Tarik 4 halaman aggTrades mundur secara paralel (total hingga 5.000 transaksi)
      const olderPages = await Promise.all(
        [1, 2, 3, 4].map((step) => {
          const fromId = Math.max(0, oldestId - step * 1000);
          return fetchJsonWithTimeout<RawAggTrade[]>(
            `${FAPI_BASE}/aggTrades?symbol=${symbol}&fromId=${fromId}&limit=1000`,
            abortController.signal,
            6000,
          );
        }),
      );

      if (currentSession !== this.sessionId || this.isDestroyed) return;

      const dedup = new Map<number, AggTrade>();
      for (const page of olderPages) {
        if (!Array.isArray(page)) continue;
        for (const raw of page) {
          if (raw.a < oldestId) {
            dedup.set(raw.a, mapRawTrade(raw));
          }
        }
      }
      for (const raw of latestRawTrades) {
        dedup.set(raw.a, mapRawTrade(raw));
      }

      const mergedTrades = Array.from(dedup.values()).sort(
        (a, b) => a.id - b.id,
      );
      this.callbacks.onHistoricalTrades(mergedTrades);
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

        // Stream AggTrade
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

          this.callbacks.onTrade({
            id,
            price,
            qty,
            quoteQty: price * qty,
            time: Number(payload.T ?? Date.now()),
            isBuyerMaker: Boolean(payload.m),
          });
          return;
        }

        // Stream Order Book Depth20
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
      // Jika WS nyangkut di CONNECTING > 7 detik, paksa buka ulang
      if (
        this.ws &&
        this.ws.readyState === WebSocket.CONNECTING &&
        now - this.wsStartedAt > 7000
      ) {
        this.openCombinedSocket(symbol, session);
      }

      // Hanya polling REST jika > 3 detik tidak ada trade masuk lewat WS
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
          this.callbacks.onTrade(mapRawTrade(raw));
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
