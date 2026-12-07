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
const FSTREAM_BASE = "wss://fstream.binance.com/stream";

export class BinanceStream {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private watchdogTimer: number | null = null;
  private lastMessageAt = 0;
  private reconnectAttempts = 0;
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

    this.callbacks.onStatusChange("connecting");

    try {
      const [klinesRes, tradesRes] = await Promise.all([
        fetch(
          `${FAPI_BASE}/klines?symbol=${symbol}&interval=${timeframe}&limit=250`,
        ),
        fetch(`${FAPI_BASE}/aggTrades?symbol=${symbol}&limit=60`),
      ]);

      if (currentSession !== this.sessionId || this.isDestroyed) return;

      if (klinesRes.ok) {
        const rawKlines: unknown[][] = await klinesRes.json();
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

      if (tradesRes.ok) {
        const rawTrades: Array<{
          a: number;
          p: string;
          q: string;
          T: number;
          m: boolean;
        }> = await tradesRes.json();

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
    } catch (err) {
      console.warn("[BinanceStream] REST fetch gagal, lanjut ke live WS:", err);
    }

    if (currentSession !== this.sessionId || this.isDestroyed) return;
    this.openSocket(symbol, currentSession);
  }

  private openSocket(symbol: PairSymbol, session: number): void {
    const lower = symbol.toLowerCase();
    const url = `${FSTREAM_BASE}?streams=${lower}@aggTrade/${lower}@depth20@100ms`;

    const ws = new WebSocket(url);
    this.ws = ws;
    this.lastMessageAt = Date.now();

    // Watchdog: paksa reconnect jika tidak ada frame masuk selama > 6 detik
    this.clearWatchdog();
    this.watchdogTimer = window.setInterval(() => {
      if (session !== this.sessionId || this.isDestroyed) {
        this.clearWatchdog();
        return;
      }
      if (
        ws.readyState === WebSocket.OPEN &&
        Date.now() - this.lastMessageAt > 6000
      ) {
        console.warn("[BinanceStream] Stream bisu > 6s, memaksa reconnect...");
        ws.close();
      }
    }, 2000);

    ws.onopen = () => {
      if (session !== this.sessionId || this.isDestroyed) {
        ws.close();
        return;
      }
      this.lastMessageAt = Date.now();
      this.reconnectAttempts = 0;
      this.callbacks.onStatusChange("connected");
    };

    ws.onmessage = (event: MessageEvent<string>) => {
      if (session !== this.sessionId || this.isDestroyed) return;
      this.lastMessageAt = Date.now();

      try {
        const msg = JSON.parse(event.data) as {
          stream: string;
          data: Record<string, unknown>;
        };

        if (!msg.stream || !msg.data) return;

        if (msg.stream.endsWith("@aggTrade")) {
          const d = msg.data;
          const price = parseFloat(String(d.p));
          const qty = parseFloat(String(d.q));
          this.callbacks.onTrade({
            id: Number(d.a),
            price,
            qty,
            quoteQty: price * qty,
            time: Number(d.T),
            isBuyerMaker: Boolean(d.m),
          });
        } else if (msg.stream.includes("@depth20")) {
          const d = msg.data as {
            u: number;
            b: [string, string][];
            a: [string, string][];
          };
          const mapLevels = (levels: [string, string][]): OrderBookLevel[] =>
            levels.map(([p, q]) => ({
              price: parseFloat(p),
              qty: parseFloat(q),
            }));

          this.callbacks.onDepth({
            lastUpdateId: d.u,
            bids: mapLevels(d.b),
            asks: mapLevels(d.a),
          });
        }
      } catch {
        // Abaikan frame JSON corrupt
      }
    };

    ws.onerror = () => {
      if (session === this.sessionId && !this.isDestroyed) {
        this.callbacks.onStatusChange("disconnected");
      }
    };

    ws.onclose = () => {
      this.clearWatchdog();
      if (session !== this.sessionId || this.isDestroyed) return;
      this.callbacks.onStatusChange("disconnected");

      const delay = Math.min(1000 * 2 ** this.reconnectAttempts, 10000);
      this.reconnectAttempts++;
      this.reconnectTimer = window.setTimeout(() => {
        if (session === this.sessionId && !this.isDestroyed) {
          this.callbacks.onStatusChange("connecting");
          this.openSocket(symbol, session);
        }
      }, delay);
    };
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer !== null) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  public disconnect(): void {
    this.isDestroyed = true;
    this.sessionId++;
    this.clearWatchdog();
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
  }
}
