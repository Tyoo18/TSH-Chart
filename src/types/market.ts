export type PairSymbol = "BTCUSDT" | "ETHUSDT" | "SOLUSDT";

export type Timeframe = "1m" | "5m" | "15m" | "1h";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export interface AggTrade {
  id: number;
  price: number;
  qty: number;
  quoteQty: number; // price * qty (nilai dalam USDT)
  time: number; // timestamp dalam milidetik
  isBuyerMaker: boolean; // false = Buy Aggressor, true = Sell Aggressor
}

export interface OrderBookLevel {
  price: number;
  qty: number;
}

export interface OrderBookSnapshot {
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  lastUpdateId: number;
}

export interface FootprintCell {
  price: number;
  buyVol: number;
  sellVol: number;
  delta: number;
  buyImbalance: boolean;
  sellImbalance: boolean;
}

export interface FootprintCandle {
  time: number; // Unix timestamp dalam DETIK (format wajib Lightweight Charts)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  buyVol: number;
  sellVol: number;
  delta: number;
  levels: Map<number, FootprintCell>; // Key = priceBin hasil pembulatan tickSize
}

export interface ChartThemeSettings {
  background: string;
  showGrid: boolean;
  gridColor: string;
  upColor: string;
  downColor: string;
  wickUpColor: string;
  wickDownColor: string;
  priceLineColor: string;
}
