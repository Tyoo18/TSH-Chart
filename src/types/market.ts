export type PairSymbol = string;

export type Timeframe =
  | "1m"
  | "3m"
  | "5m"
  | "15m"
  | "30m"
  | "1h"
  | "2h"
  | "4h"
  | "6h"
  | "8h"
  | "12h"
  | "1d"
  | "3d"
  | "1w"
  | "1M";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export type PriceLineLength = "full" | "current";

export type LineStyleType = "solid" | "dashed" | "dotted";

export type ThemeMode = "dark" | "light";

export type SnapshotMode = "chart_only" | "full_workspace";

export type SnapshotAction = "download" | "clipboard";

export type FootprintPosition = "right" | "overlay" | "left";

export type AlertTriggerMode = "once" | "repeat";

export type FootprintDisplayMode =
  | "split_bid_ask"
  | "bid_ask_profile"
  | "bid_ask_box"
  | "delta_profile"
  | "bid_ask"
  | "delta"
  | "volume"
  | "delta_pct";

export type FootprintBarStyle = "histogram" | "box";

export type FootprintSummaryPosition = "bottom" | "top";

export type FootprintSummaryBgMode = "delta" | "solid";

export type VolumeProfilePeriod = "daily" | "weekly" | "monthly";

export type VolumeProfileDisplayMode =
  | "volume"
  | "bid_ask"
  | "delta"
  | "volume_delta_side";

export type VolumeProfileAlign = "left" | "right";

export type VolumeProfileColorMode = "buy_sell" | "net_delta";

export type VwapPeriod = "daily" | "weekly" | "monthly";

export type VwapSource = "hlc3" | "close" | "ohlc4";

export type IndicatorId =
  | "footprint"
  | "footprint_table"
  | "big_trades"
  | "delta"
  | "volume_profile"
  | "vwap"
  | "absorption"
  | "delta_exhaustion"
  | "open_interest"
  | "liquidations"
  | "liquidity_heatmap";

export type IndicatorCategory = "orderflow" | "volumes";

export type BigTradesInputMode = "base" | "quote_usd";

export type BigTradesMarkerShape = "circle" | "square";

export type BigTradesDisplayRange =
  | "recent_candles"
  | "current_session"
  | "all";

export type DrawingToolId =
  | "cursor"
  | "trendline"
  | "hline"
  | "ray"
  | "rect"
  | "fib"
  | "long_position"
  | "short_position"
  | "frvp"
  | "avp"
  | "avwap";

export type DrawingType = Exclude<DrawingToolId, "cursor">;

export interface DrawingPoint {
  time: number; // Unix timestamp dalam DETIK
  price: number;
}

export interface DrawingObject {
  id: string;
  type: DrawingType;
  symbol: PairSymbol;
  points: DrawingPoint[];
  color: string;
  lineWidth: number;
  lineStyle: LineStyleType;
  fillOpacity: number; // 0 - 100
  visible: boolean;
  locked: boolean;
  // Line extensions & Rectangle
  extendLeft?: boolean;
  extendRight?: boolean;
  showMidline?: boolean;
  // Fib Retracement
  fibLevels?: number[];
  fibExtendRight?: boolean;
  fibShowPrices?: boolean;
  // Long / Short Position (points[0] = entry, points[1].time = endTime)
  stopPrice?: number;
  targetPrice?: number;
  accountSize?: number;
  riskPct?: number;
  profitColor?: string;
  stopColor?: string;
  // FRVP & AVP
  vpMode?: VolumeProfileDisplayMode;
  vpTicksPerRow?: number;
  valueAreaPct?: number;
  vpWidthPct?: number;
  showPoc?: boolean;
  pocColor?: string;
  pocLineWidth?: number;
  pocLineStyle?: LineStyleType;
  showValueArea?: boolean;
  vahColor?: string;
  vahLineWidth?: number;
  vahLineStyle?: LineStyleType;
  valColor?: string;
  valLineWidth?: number;
  valLineStyle?: LineStyleType;
  vaLineWidth?: number;
  vaLineStyle?: LineStyleType;
  vpExtendRight?: boolean;
  showVpLabels?: boolean;
  vpAsciiRender?: boolean;
  volumeColor?: string;
  vaVolumeColor?: string;
  buyColor?: string;
  sellColor?: string;
  splitUpDown?: boolean;
  upVolumeColor?: string;
  downVolumeColor?: string;
  upColor?: string;
  downColor?: string;
  vaUpColor?: string;
  vaDownColor?: string;
  // AVWAP
  vwapSource?: VwapSource;
  showStd1?: boolean;
  std1Color?: string;
  showStd2?: boolean;
  std2Color?: string;
}

export type DrawingStyleValues = Omit<
  DrawingObject,
  | "id"
  | "type"
  | "symbol"
  | "points"
  | "visible"
  | "locked"
  | "stopPrice"
  | "targetPrice"
>;

export interface DrawingStylePreset {
  id: string;
  name: string;
  drawingType: DrawingType;
  createdAt: number;
  style: DrawingStyleValues;
}

export interface PriceAlert {
  id: string;
  symbol: PairSymbol;
  price: number;
  note?: string;
  triggerMode?: AlertTriggerMode;
  triggered: boolean;
  createdAt: number;
  triggeredAt?: number;
}

export interface IndicatorPreset {
  id: string;
  name: string;
  builtIn?: boolean;
  createdAt: number;
  indicators: IndicatorInstance[];
}

export type AsciiDitherMode = "off" | "bayer4" | "bayer8";

export interface DeltaSettings {
  upColor: string;
  downColor: string;
  opacity: number;
  asciiRender?: boolean;
  asciiDither?: boolean;
  showHistogram?: boolean;
  showCvdLine?: boolean;
  cvdColor?: string;
  cvdSessionReset?: boolean;
}

export interface FootprintTableSettings {
  showVolume: boolean;
  showBuyVol: boolean;
  showSellVol: boolean;
  showDelta: boolean;
  showDeltaPct: boolean;
  showCvd: boolean;
  showTrades: boolean;
  buyColor: string;
  sellColor: string;
  extremeBuyColor: string;
  extremeSellColor: string;
  opacity: number;
}

export interface VolumeProfileSettings {
  period: VolumeProfilePeriod;
  displayMode: VolumeProfileDisplayMode;
  align: VolumeProfileAlign;
  tickSize: number;
  ticksPerRow?: number;
  widthPct: number;
  valueAreaPct: number;
  showPoc: boolean;
  pocColor: string;
  pocLineStyle: LineStyleType;
  pocLineWidth: number;
  extendNakedPoc: boolean;
  showValueArea: boolean;
  vahColor: string;
  vahLineStyle: LineStyleType;
  vahLineWidth: number;
  valColor: string;
  valLineStyle: LineStyleType;
  valLineWidth: number;
  splitUpDown: boolean;
  upVolumeColor: string;
  downVolumeColor: string;
  vaUpColor: string;
  vaDownColor: string;
  volumeColor: string;
  vaVolumeColor: string;
  buyColor: string;
  sellColor: string;
  opacity: number;
  showLabels: boolean;
  anchorActiveRight: boolean;
  outsideVaOpacity: number;
  colorMode: VolumeProfileColorMode;
  showVwap: boolean;
  vwapColor: string;
  vwapLineStyle: LineStyleType;
  vwapLineWidth: number;
  vwapHistogramOnly: boolean;
  asciiRender?: boolean;
  asciiDither?: boolean;
  extendNakedVwap: boolean;
  showHvn: boolean;
  showLvn: boolean;
  nodeSensitivity: number;
  hvnColor: string;
  lvnColor: string;
}

export interface VwapSettings {
  period: VwapPeriod;
  source: VwapSource;
  vwapColor: string;
  lineWidth: number;
  showStd1: boolean;
  std1Color: string;
  showStd2: boolean;
  std2Color: string;
  showBandsFill: boolean;
  fillOpacity: number;
}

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
  tradeCount?: number;
  isHistoricalSeed?: boolean;
  rawTrades: AggTrade[];
  levels: Map<number, FootprintCell>;
}

export interface FootprintSettings {
  tickSize: number;
  position: FootprintPosition;
  displayMode: FootprintDisplayMode;
  barStyle: FootprintBarStyle;
  showNumbers: boolean;
  showPoc: boolean;
  pocColor: string;
  showImbalance: boolean;
  imbalanceRatio: number;
  buyImbalanceColor: string;
  sellImbalanceColor: string;
  buyColor: string;
  sellColor: string;
  textColor: string;
  showSummary: boolean;
  summaryPosition: FootprintSummaryPosition;
  showSummaryTotal?: boolean;
  summaryBgMode?: FootprintSummaryBgMode;
  summaryBgColor?: string;
  summaryBuyBgColor?: string;
  summarySellBgColor?: string;
  summaryBorderColor?: string;
  summaryTextColor?: string;
  summaryOpacity?: number;
  showStackedZones?: boolean;
  stackedImbalanceCount?: number;
  stackedZoneBars?: number; // 0 = extend sampai tersentuh harga
  stackedZoneOpacity?: number;
}

export interface BigTradesSettings {
  // Data Settings
  inputMode: BigTradesInputMode;
  filterMin: number;
  filterMax: number; // 0 = none
  displayRange?: BigTradesDisplayRange;
  lookbackCandles?: number;

  // Plot Settings
  marker: BigTradesMarkerShape;
  hollowFill: boolean;
  showText: boolean;
  stdDev: number;
  minSize: number;
  maxSize: number;
  minOpacity: number;
  maxOpacity: number;
  askColor: string;
  bidColor: string;
  plotTextOnlyInside: boolean;
  textColor: string;
  showTooltip?: boolean;
  asciiRender?: boolean;
  asciiDither?: boolean;

  // Zones Settings
  enableZones: boolean;
  biggestOnly: boolean;
  zoneAskColor: string;
  zoneBidColor: string;
  zoneOpacity: number;
  zoneBars: number;
}

export type AbsorptionSide = "bullish" | "bearish";

export interface AbsorptionEvent {
  candleTime: number;
  side: AbsorptionSide;
  anchorPrice: number;
  lowPrice: number;
  highPrice: number;
  absorbedVol: number;
  absorbedVolume: number;
  aggressiveVol: number;
  passiveVol: number;
  delta: number;
  zoneDelta: number;
  strength: number;
}

export interface AbsorptionSettings {
  volumeMultiplier: number;
  minDeltaRatio: number;
  zoneHeightPct: number;
  lookbackCandles: number;
  labelStyle: AbsorptionLabelStyle;
  bullishColor: string;
  bearishColor: string;
  markerSize: number;
  showLabels: boolean;
  showScoreLabels: boolean;
  enableZones: boolean;
  zoneBars: number; // 0 = extend sampai tertembus harga
  zoneOpacity: number;
  showTooltip?: boolean;
  asciiRender?: boolean;
  asciiDither?: boolean;
}

export interface LiquidityHeatmapSettings {
  minWallUsd: number; // 0 = auto per simbol
  binMultiplier: number; // Kelipatan dari baseTick simbol
  maxTracks: number; // Batas jumlah strip wall agar chart tetap bersih
  minPersistBars: number; // Minimal durasi candle agar flicker terfilter
  showLabels: boolean; // Tag nominal USD di ujung kanan wall aktif
  showPulledMarkers: boolean; // Penanda 'x' jika wall ditarik sebelum tersentuh harga
  pulledFadeBars: number; // Berapa bar marker pulled tetap terlihat setelah ditarik
  bidColor: string;
  askColor: string;
  minOpacity: number;
  maxOpacity: number;
  asciiRender?: boolean;
  asciiDither?: boolean;
}

export interface LiquidityWallTrack {
  id: string;
  side: "bid" | "ask";
  priceLow: number;
  priceHigh: number;
  midPrice: number;
  startTime: number; // Open time candle (detik) saat wall muncul
  endTime: number; // Open time candle (detik) terakhir wall aktif
  peakUsd: number;
  currentUsd: number;
  isActive: boolean;
  isPulled: boolean;
  pulledTime?: number;
}

export type AbsorptionLabelStyle = "participant" | "direction";

export type DeltaExhaustionSide = "bullish" | "bearish";
export type DeltaExhaustionKind = "divergence" | "exhaustion" | "both";

export interface DeltaExhaustionEvent {
  candleTime: number;
  side: DeltaExhaustionSide;
  kind: DeltaExhaustionKind;
  anchorPrice: number;
  candleDelta: number;
  candleVolume: number;
  tipVolumeRatio: number; // Rasio volume agresif di ujung wick dibanding rata-rata bin candle (0..1)
  swingBars: number;
}

export interface DeltaExhaustionSettings {
  enableDivergence: boolean;
  enableExhaustion: boolean;
  swingLookback: number; // Jumlah bar untuk cek local high/low (mis. 5)
  minDeltaPct: number; // Minimal |delta| / totalVolume (%) untuk divergence (mis. 8)
  exhaustionZonePct: number; // Persentase tinggi wick/ekstrem candle yang dicek (mis. 25)
  maxTipVolumeRatio: number; // Batas maksimal rasio volume agresif ujung wick vs rata-rata bin (mis. 0.45)
  bullishColor: string;
  bearishColor: string;
  markerSize: number;
  showLabels: boolean;
  showTooltip?: boolean;
  asciiRender?: boolean;
  asciiDither?: boolean;
}

export type LiquidationSide = "BUY" | "SELL";

export interface LiquidationEvent {
  id: string;
  time: number;
  candleTime: number;
  side: LiquidationSide;
  price: number;
  qty: number;
  notionalUsd: number;
}

export interface OpenInterestPoint {
  time: number;
  openInterest: number;
  oiDelta: number;
}

export interface LiquidationsSettings {
  minNotionalUsd: number;
  longLiqColor: string;
  shortLiqColor: string;
  markerShape: "diamond" | "triangle" | "circle";
  showLabels: boolean;
  sizeByVolume: boolean;
}

export interface OpenInterestSettings {
  displayMode: "delta_histogram" | "oi_line" | "both";
  positiveColor: string;
  negativeColor: string;
  lineColor: string;
  unit: "contracts" | "usdt";
}

export interface IndicatorInstance {
  instanceId: string;
  id: IndicatorId;
  name: string;
  visible: boolean;
  footprint?: FootprintSettings;
  footprintTable?: FootprintTableSettings;
  bigTrades?: BigTradesSettings;
  delta?: DeltaSettings;
  volumeProfile?: VolumeProfileSettings;
  vwap?: VwapSettings;
  absorption?: AbsorptionSettings;
  deltaExhaustion?: DeltaExhaustionSettings;
  openInterest?: OpenInterestSettings;
  liquidations?: LiquidationsSettings;
  liquidityHeatmap?: LiquidityHeatmapSettings;
}

export interface ChartThemeSettings {
  uiMode: ThemeMode;

  // Symbol / Candles
  upColor: string;
  downColor: string;
  showBorders: boolean;
  borderUpColor: string;
  borderDownColor: string;
  showWicks: boolean;
  wickUpColor: string;
  wickDownColor: string;
  asciiCandles?: boolean;
  asciiDitherMode?: AsciiDitherMode;
  asciiDitherDensity?: number;

  // Scales & Lines
  noOverlappingLabels: boolean;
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

  // Overall UI Theme (Layered Contrast Tokens)
  uiSurface: string;
  uiElevated: string;
  uiSubtle: string;
  uiBorder: string;
  uiBorderStrong: string;
  uiTextPrimary: string;
  uiTextSecondary: string;
  uiTextMuted: string;
  uiAccent: string;
  uiAccentForeground: string;
  uiBidColor?: string;
  uiAskColor?: string;
}
