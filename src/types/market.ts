export type PairSymbol = "BTCUSDT" | "ETHUSDT" | "SOLUSDT";

export type Timeframe = "1m" | "5m" | "15m" | "1h";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export type PriceLineLength = "full" | "current";

export type LineStyleType = "solid" | "dashed" | "dotted";

export interface AggTrade {
  id: number;
  price: number;
  qty: number;
  quoteQty: number;
  time: number;
  isBuyerMaker: boolean;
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
  time: number; // Unix timestamp dalam DETIK
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  buyVol: number;
  sellVol: number;
  delta: number;
  isHistoricalSeed?: boolean;
  levels: Map<number, FootprintCell>;
}

export interface ChartThemeSettings {
  // Symbol / Candles
  upColor: string;
  downColor: string;
  showBorders: boolean;
  borderUpColor: string;
  borderDownColor: string;
  showWicks: boolean;
  wickUpColor: string;
  wickDownColor: string;

  // Scales & Lines
  showLastPriceLine: boolean;
  priceLineColor: string;
  priceLineLength: PriceLineLength;
  priceLineStyle: LineStyleType;
  showBidAskLines: boolean;
  bidLineColor: string;
  askLineColor: string;
  showCountdown: boolean;

  // Canvas
  background: string;
  showVertGrid: boolean;
  showHorzGrid: boolean;
  gridColor: string;
  crosshairColor: string;

  // Overall UI Theme
  uiSurface: string;
  uiElevated: string;
  uiBorder: string;
  uiAccent: string;
}
