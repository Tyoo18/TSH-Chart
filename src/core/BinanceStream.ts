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

const FAPI_BASE = "https://fapi.binance.com/fapi/v1";
const FSTREAM_WS_BASE = "wss://fstream.binance.com/ws";

async function fetchJsonWithTimeout<T>(
  url: string,
  parentSignal: AbortSignal,
  timeoutMs = 4500,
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

export class BinanceStream {
  private tradeWs: WebSocket | null = null;
  private depthWs: WebSocket | null = null;
  private tradeReconnectTimer: number | null = null;
  private depthReconnectTimer: number | null = null;
  private tradeWatchdogTimer: number | null = null;
  private restAbortController: AbortController | null = null;

  private lastTradeAt = 0;
  private tradeReconnectAttempts = 0;
  private depthReconnectAttempts = 0;
  private sessionId = 0;
  private isDestroyed = false;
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

    // 1. Buka 2 WebSocket live SEGERA tanpa menunggu REST agar chart langsung responsif
    this.openTradeSocket(symbol, currentSession);
    this.openDepthSocket(symbol, currentSession);

    // 2. Tarik data historis paralel dengan timeout ketat (anti-hang jika kena rate limit)
    const [rawKlines, rawTrades] = await Promise.all([
      fetchJsonWithTimeout<unknown[][]>(
        `${FAPI_BASE}/klines?symbol=${symbol}&interval=${timeframe}&limit=250`,
        abortController.signal,
        4500,
      ),
      fetchJsonWithTimeout<
        Array<{ a: number; p: string; q: string; T: number; m: boolean }>
      >(
        `${FAPI_BASE}/aggTrades?symbol=${symbol}&limit=100`,
        abortController.signal,
        4500,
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

    if (Array.isArray(rawTrades) && rawTrades.length > 0) {
      const trades: AggTrade[] = rawTrades.map((t) => {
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
      });
      this.callbacks.onHistoricalTrades(trades);
    }
  }

  private openTradeSocket(symbol: PairSymbol, session: number): void {
    const lower = symbol.toLowerCase();
    const ws = new WebSocket(`${FSTREAM_WS_BASE}/${lower}@aggTrade`);
    this.tradeWs = ws;
    this.lastTradeAt = Date.now();

    this.clearTradeWatchdog();
    this.tradeWatchdogTimer = window.setInterval(() => {
      if (session !== this.sessionId || this.isDestroyed) {
        this.clearTradeWatchdog();
        return;
      }
      if (
        ws.readyState === WebSocket.OPEN &&
        Date.now() - this.lastTradeAt > 4000
      ) {
        ws.close();
      }
    }, 1500);

    ws.onopen = () => {
      if (session !== this.sessionId || this.isDestroyed) {
        ws.close();
        return;
      }
      this.lastTradeAt = Date.now();
      this.tradeReconnectAttempts = 0;
      this.callbacks.onStatusChange("connected");
    };

    ws.onmessage = (event: MessageEvent<string>) => {
      if (session !== this.sessionId || this.isDestroyed) return;
      this.lastTradeAt = Date.now();

      try {
        const d = JSON.parse(event.data) as {
          a?: number;
          p?: string;
          q?: string;
          T?: number;
          m?: boolean;
        };
        if (d.p === undefined || d.q === undefined || d.T === undefined) return;

        const price = parseFloat(d.p);
        const qty = parseFloat(d.q);
        this.callbacks.onTrade({
          id: Number(d.a ?? Date.now()),
          price,
          qty,
          quoteQty: price * qty,
          time: Number(d.T),
          isBuyerMaker: Boolean(d.m),
        });
      } catch {
        // Abaikan frame JSON tidak valid
      }
    };

    ws.onerror = () => {
      if (session === this.sessionId && !this.isDestroyed) {
        this.callbacks.onStatusChange("disconnected");
      }
    };

    ws.onclose = () => {
      this.clearTradeWatchdog();
      if (session !== this.sessionId || this.isDestroyed) return;
      this.callbacks.onStatusChange("disconnected");

      const delay = Math.min(800 * 2 ** this.tradeReconnectAttempts, 8000);
      this.tradeReconnectAttempts++;
      this.tradeReconnectTimer = window.setTimeout(() => {
        if (session === this.sessionId && !this.isDestroyed) {
          this.callbacks.onStatusChange("connecting");
          this.openTradeSocket(symbol, session);
        }
      }, delay);
    };
  }

  private openDepthSocket(symbol: PairSymbol, session: number): void {
    const lower = symbol.toLowerCase();
    const ws = new WebSocket(`${FSTREAM_WS_BASE}/${lower}@depth20@100ms`);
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
        const d = JSON.parse(event.data) as {
          u?: number;
          b?: [string, string][];
          a?: [string, string][];
        };
        if (!d.b || !d.a) return;

        const mapLevels = (levels: [string, string][]): OrderBookLevel[] =>
          levels.map(([p, q]) => ({
            price: parseFloat(p),
            qty: parseFloat(q),
          }));

        this.callbacks.onDepth({
          lastUpdateId: d.u ?? 0,
          bids: mapLevels(d.b),
          asks: mapLevels(d.a),
        });
      } catch {
        // Abaikan frame JSON corrupt
      }
    };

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

  private clearTradeWatchdog(): void {
    if (this.tradeWatchdogTimer !== null) {
      clearInterval(this.tradeWatchdogTimer);
      this.tradeWatchdogTimer = null;
    }
  }

  public disconnect(): void {
    this.isDestroyed = true;
    this.sessionId++;
    this.clearTradeWatchdog();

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
