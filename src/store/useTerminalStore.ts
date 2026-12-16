import { create } from "zustand";
import { getSymbolBaseTick } from "../core/BinanceStream";
import type {
  AbsorptionSettings,
  BigTradesSettings,
  ChartThemeSettings,
  ConnectionStatus,
  DeltaSettings,
  DeltaExhaustionSettings,
  DrawingObject,
  DrawingStylePreset,
  DrawingStyleValues,
  DrawingToolId,
  FootprintSettings,
  FootprintTableSettings,
  IndicatorCategory,
  IndicatorId,
  IndicatorInstance,
  IndicatorPreset,
  LiquidationsSettings,
  OpenInterestSettings,
  PairSymbol,
  PriceAlert,
  SnapshotAction,
  SnapshotMode,
  Timeframe,
  VolumeProfileSettings,
  VwapSettings,
  LiquidityHeatmapSettings,
} from "../types/market";

export interface SummaryBoxColorSettings {
  summaryBgMode?: "delta" | "solid";
  summaryBuyBgColor?: string;
  summarySellBgColor?: string;
  summaryBgColor?: string;
  summaryBorderColor?: string;
  summaryTextColor?: string;
  summaryOpacity?: number;
}

export type ExtendedFootprintSettings = FootprintSettings &
  SummaryBoxColorSettings;

export const DEFAULT_TICK_SIZE: Record<string, number> = {
  BTCUSDT: 25,
  ETHUSDT: 2,
  SOLUSDT: 0.2,
  XAUUSDT: 1,
  XAGUSDT: 0.05,
  PAXGUSDT: 1,
  BNBUSDT: 0.5,
  XRPUSDT: 0.002,
  DOGEUSDT: 0.0005,
  SUIUSDT: 0.005,
  AVAXUSDT: 0.05,
  LINKUSDT: 0.02,
  ADAUSDT: 0.001,
  NEARUSDT: 0.01,
  APTUSDT: 0.02,
  ARBUSDT: 0.002,
  OPUSDT: 0.005,
  WIFUSDT: 0.005,
  "1000PEPEUSDT": 0.00005,
};

export const DEFAULT_BIG_TRADE_MIN: Record<string, number> = {
  BTCUSDT: 0.4,
  ETHUSDT: 6,
  SOLUSDT: 100,
  XAUUSDT: 1.5,
  XAGUSDT: 150,
  PAXGUSDT: 1.5,
  BNBUSDT: 25,
  XRPUSDT: 10000,
  DOGEUSDT: 50000,
  SUIUSDT: 5000,
  AVAXUSDT: 400,
  LINKUSDT: 800,
  ADAUSDT: 20000,
};

export const DEFAULT_FIB_LEVELS: number[] = [
  0, 0.236, 0.382, 0.5, 0.618, 0.705, 0.786, 1,
];
export const EMPTY_DRAWINGS: DrawingObject[] = [];

export function getDefaultTickSize(
  symbol: string,
  referencePrice?: number,
): number {
  const upper = symbol.toUpperCase();
  if (DEFAULT_TICK_SIZE[upper] !== undefined) {
    return DEFAULT_TICK_SIZE[upper];
  }
  if (referencePrice && referencePrice > 0) {
    if (referencePrice >= 20000) return 25;
    if (referencePrice >= 2000) return 1;
    if (referencePrice >= 500) return 0.5;
    if (referencePrice >= 100) return 0.1;
    if (referencePrice >= 10) return 0.01;
    if (referencePrice >= 1) return 0.002;
    if (referencePrice >= 0.1) return 0.0005;
    if (referencePrice >= 0.01) return 0.00005;
    return 0.00001;
  }
  return 0.01;
}

export function getDefaultBigTradeMin(
  symbol: string,
  referencePrice?: number,
): number {
  const upper = symbol.toUpperCase();
  if (DEFAULT_BIG_TRADE_MIN[upper] !== undefined) {
    return DEFAULT_BIG_TRADE_MIN[upper];
  }
  if (referencePrice && referencePrice > 0) {
    const targetUsd = 15000;
    const rawQty = targetUsd / referencePrice;
    if (rawQty >= 1000) return Math.round(rawQty / 100) * 100;
    if (rawQty >= 10) return Math.round(rawQty);
    if (rawQty >= 1) return Number(rawQty.toFixed(1));
    return Number(rawQty.toFixed(2));
  }
  return 100;
}

export function getQuickTicks(
  symbol: string,
  currentTickSize?: number,
): number[] {
  const base = getDefaultTickSize(symbol);
  const candidates = [base * 0.25, base * 0.5, base, base * 2, base * 5];
  if (currentTickSize && currentTickSize > 0) {
    candidates.push(currentTickSize);
  }
  const unique = Array.from(
    new Set(
      candidates.map((n) =>
        n >= 1 ? Number(n.toFixed(2)) : Number(n.toPrecision(2)),
      ),
    ),
  );
  return unique.sort((a, b) => a - b).slice(0, 5);
}

export const DEFAULT_VP_TICKS_PER_ROW: Record<string, number> = {
  XAUUSDT: 50, // 50 * 0.01 = 0.50
  BTCUSDT: 100, // 100 * 0.1 = 10.0
  ETHUSDT: 50, // 50 * 0.01 = 0.50
  SOLUSDT: 20, // 20 * 0.01 = 0.20
};

export function getDefaultVpTicksPerRow(symbol: string): number {
  return DEFAULT_VP_TICKS_PER_ROW[symbol.toUpperCase()] ?? 50;
}

export function getQuickVpTicksPerRow(): number[] {
  return [10, 25, 50, 100, 200];
}

// ---------------------------------------------------------------
// Storage keys — theme bumped to v5 (new ChartThemeSettings shape),
// plus a dedicated key for the ASCII UI flag.
// ---------------------------------------------------------------
const THEME_STORAGE_KEY = "tsh-chart-settings-v5";
const ASCII_UI_STORAGE_KEY = "tsh-chart-ascii-ui-v1";
const FOOTPRINT_STORAGE_KEY = "tsh-chart-footprint-v7";
const TICK_MAP_STORAGE_KEY = "tsh-chart-tick-map-v1";
const BIG_TRADES_STORAGE_KEY = "tsh-chart-bigtrades-v4";
const INDICATORS_STORAGE_KEY = "tsh-chart-indicators-v9";
const INDICATOR_PRESETS_STORAGE_KEY = "tsh-chart-indicator-presets-v1";
const DRAWING_PRESETS_STORAGE_KEY = "tsh-chart-drawing-presets-v1";
const SAVED_COLORS_KEY = "tsh-chart-saved-colors-v1";
const FAV_TIMEFRAMES_KEY = "tsh-chart-fav-timeframes-v1";
const FAV_SYMBOLS_KEY = "tsh-chart-fav-symbols-v1";
const DRAWINGS_STORAGE_KEY = "tsh-chart-drawings-v1";
const LAYOUT_STORAGE_KEY = "tsh-chart-layout-v1";
const DOM_THRESHOLD_STORAGE_KEY = "tsh-chart-dom-threshold-v1";
const BIG_TRADES_MAP_STORAGE_KEY = "tsh-chart-bigtrades-map-v1";
const PRICE_ALERTS_STORAGE_KEY = "tsh-chart-alerts-v1";
const ACTIVE_SESSION_STORAGE_KEY = "tsh-chart-active-session-v1";
const MAX_DRAWING_HISTORY = 40;

interface DrawingHistoryStack {
  past: DrawingObject[][];
  future: DrawingObject[][];
}

function cloneDrawingList(list: DrawingObject[]): DrawingObject[] {
  return list.map((d) => ({
    ...d,
    points: d.points.map((p) => ({ ...p })),
    fibLevels: d.fibLevels ? [...d.fibLevels] : undefined,
  }));
}

function cloneIndicatorInstances(
  list: IndicatorInstance[],
): IndicatorInstance[] {
  return JSON.parse(JSON.stringify(list)) as IndicatorInstance[];
}

function extractDrawingStyle(drawing: DrawingObject): DrawingStyleValues {
  const clone = { ...drawing } as Partial<DrawingObject>;
  delete clone.id;
  delete clone.type;
  delete clone.symbol;
  delete clone.points;
  delete clone.visible;
  delete clone.locked;
  delete clone.stopPrice;
  delete clone.targetPrice;
  if (clone.fibLevels) {
    clone.fibLevels = [...clone.fibLevels];
  }
  return clone as DrawingStyleValues;
}

export interface SymbolBigTradesFilter {
  filterMin: number;
  filterMax: number;
  inputMode: "base" | "quote_usd";
}

interface PersistedLayoutState {
  showDomPanel: boolean;
  showTapePanel: boolean;
  tapeOnlyBigTrades: boolean;
  sidebarWidth: number;
  domHeightPct: number;
}

function getDefaultDomThreshold(symbol: string): number {
  const s = symbol.toUpperCase();
  if (s.startsWith("BTC")) return 100_000;
  if (s.startsWith("ETH")) return 50_000;
  if (s.startsWith("XAU")) return 25_000;
  return 15_000;
}

const DEFAULT_FAVORITE_TIMEFRAMES: Timeframe[] = [
  "1m",
  "5m",
  "15m",
  "1h",
  "4h",
  "1d",
];

const DEFAULT_FAVORITE_SYMBOLS: string[] = [
  "XAUUSDT",
  "BTCUSDT",
  "ETHUSDT",
  "SOLUSDT",
];

export const ALL_INDICATOR_CATALOG: Array<{
  id: IndicatorId;
  name: string;
  category: IndicatorCategory;
  description: string;
}> = [
  {
    id: "footprint",
    name: "Footprint Cluster",
    category: "orderflow",
    description:
      "Split Bid/Ask, Bid×Ask Histogram/Heatmap, Delta+VP & Stacked Imbalance Zones",
  },
  {
    id: "footprint_table",
    name: "Footprint Statistics Table",
    category: "orderflow",
    description:
      "Bottom-pane order flow data grid (Volume, Buy/Sell, Delta, Delta%, CVD, Trades)",
  },
  {
    id: "big_trades",
    name: "Big Trades",
    category: "orderflow",
    description:
      "Large aggressive order bubbles & liquidity zones (multi-threshold supported)",
  },
  {
    id: "absorption",
    name: "Absorption Detector",
    category: "orderflow",
    description:
      "High-volume passive limit absorption detector with rejection zones & strength score",
  },
  {
    id: "delta_exhaustion",
    name: "Delta Divergence & Exhaustion",
    category: "orderflow",
    description:
      "Detects delta-price swing divergence and aggressive volume exhaustion at candle extremes",
  },
  {
    id: "liquidations",
    name: "Liquidations",
    category: "orderflow",
    description:
      "Real-time forced liquidation markers & notional bubbles from Binance Futures",
  },
  {
    id: "liquidity_heatmap",
    name: "Liquidity Heatmap",
    category: "orderflow",
    description:
      "Minimalist wall-only orderbook liquidity tracks with active USD tags & pulled wall markers",
  },
  {
    id: "volume_profile",
    name: "Auto Volume Profile",
    category: "volumes",
    description:
      "Daily/Weekly/Monthly session profile with POC, VAH/VAL & Delta side-by-side",
  },
  {
    id: "open_interest",
    name: "Open Interest",
    category: "volumes",
    description:
      "Open Interest Delta histogram & total OI line per candle/session",
  },
  {
    id: "vwap",
    name: "Auto VWAP",
    category: "volumes",
    description:
      "Session-anchored VWAP (Daily/Weekly/Monthly) with ±1σ & ±2σ bands",
  },
  {
    id: "delta",
    name: "Volume Delta",
    category: "volumes",
    description: "Net buying vs selling pressure histogram at bottom pane",
  },
];

// ---------------------------------------------------------------
// Theme presets
// ---------------------------------------------------------------
export const OBSIDIAN_DARK_THEME: ChartThemeSettings = {
  uiMode: "dark",

  upColor: "#e4e4e7",
  downColor: "#52525b",
  showBorders: true,
  borderUpColor: "#f4f4f5",
  borderDownColor: "#71717a",
  showWicks: true,
  wickUpColor: "#a1a1aa",
  wickDownColor: "#71717a",
  asciiCandles: false,
  asciiDitherMode: "bayer8",
  asciiDitherDensity: 100,

  noOverlappingLabels: true,
  showLastPriceLine: true,
  priceLineColor: "#d4d4d8",
  priceLineLength: "full",
  priceLineStyle: "dotted",
  showBidAskLines: true,
  bidLineColor: "#a1a1aa",
  askLineColor: "#71717a",
  showCountdown: true,

  background: "#09090b",
  showVertGrid: false,
  showHorzGrid: false,
  gridColor: "#141417",
  crosshairColor: "#52525b",

  uiSurface: "#0c0c0e",
  uiElevated: "#141418",
  uiSubtle: "#1c1c21",
  uiBorder: "#242429",
  uiBorderStrong: "#383842",
  uiTextPrimary: "#f4f4f5",
  uiTextSecondary: "#a1a1aa",
  uiTextMuted: "#71717a",
  uiAccent: "#f4f4f5",
  uiAccentForeground: "#09090b",
};

export const PAPER_LIGHT_THEME: ChartThemeSettings = {
  uiMode: "light",

  upColor: "#ffffff",
  downColor: "#18181b",
  showBorders: true,
  borderUpColor: "#111113",
  borderDownColor: "#111113",
  showWicks: true,
  wickUpColor: "#3f3f46",
  wickDownColor: "#18181b",
  asciiCandles: false,
  asciiDitherMode: "bayer8",
  asciiDitherDensity: 100,

  noOverlappingLabels: true,
  showLastPriceLine: true,
  priceLineColor: "#111113",
  priceLineLength: "full",
  priceLineStyle: "dotted",
  showBidAskLines: true,
  bidLineColor: "#3f3f46",
  askLineColor: "#71717a",
  showCountdown: true,

  background: "#f5f5f3",
  showVertGrid: false,
  showHorzGrid: false,
  gridColor: "#e7e7e3",
  crosshairColor: "#8e8e93",

  uiSurface: "#efefec",
  uiElevated: "#ffffff",
  uiSubtle: "#e4e4df",
  uiBorder: "#d4d4ce",
  uiBorderStrong: "#a8a8a0",
  uiTextPrimary: "#111113",
  uiTextSecondary: "#52525b",
  uiTextMuted: "#71717a",
  uiAccent: "#111113",
  uiAccentForeground: "#f5f5f3",
  uiBidColor: "#15803d",
  uiAskColor: "#be123c",
};

export const DEFAULT_CHART_THEME: ChartThemeSettings = OBSIDIAN_DARK_THEME;

/**
 * Sync theme colours into CSS custom properties on :root so that
 * Tailwind/shadcn components (and any `var(--tsh-*)` usage) stay
 * in lockstep with the chart state. Also stamps `data-theme`.
 */
export function applyThemeCssVars(theme: ChartThemeSettings): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme.uiMode;
  root.style.setProperty("--tsh-canvas", theme.background);
  root.style.setProperty("--tsh-surface", theme.uiSurface);
  root.style.setProperty("--tsh-elevated", theme.uiElevated);
  root.style.setProperty("--tsh-subtle", theme.uiSubtle);
  root.style.setProperty("--tsh-border", theme.uiBorder);
  root.style.setProperty("--tsh-border-strong", theme.uiBorderStrong);
  root.style.setProperty("--tsh-text-primary", theme.uiTextPrimary);
  root.style.setProperty("--tsh-text-secondary", theme.uiTextSecondary);
  root.style.setProperty("--tsh-text-muted", theme.uiTextMuted);
  root.style.setProperty("--tsh-accent", theme.uiAccent);
  root.style.setProperty("--tsh-accent-fg", theme.uiAccentForeground);
}

export const DEFAULT_FOOTPRINT_SETTINGS: ExtendedFootprintSettings = {
  tickSize: DEFAULT_TICK_SIZE.XAUUSDT,
  position: "right",
  displayMode: "split_bid_ask",
  barStyle: "histogram",
  showNumbers: true,
  showPoc: true,
  pocColor: "#facc15",
  showImbalance: true,
  imbalanceRatio: 3,
  buyImbalanceColor: "#38bdf8",
  sellImbalanceColor: "#fb7185",
  buyColor: "#06b6d4",
  sellColor: "#f97316",
  textColor: "#f4f4f5",
  showSummary: true,
  summaryPosition: "bottom",
  showSummaryTotal: true,
  summaryBgMode: "delta",
  summaryBuyBgColor: "#06b6d4",
  summarySellBgColor: "#f97316",
  summaryBgColor: "#131722",
  summaryBorderColor: "#2a2e39",
  summaryTextColor: "#ffffff",
  summaryOpacity: 82,
  showStackedZones: true,
  stackedImbalanceCount: 3,
  stackedZoneBars: 0,
  stackedZoneOpacity: 22,
};

export const DEFAULT_FOOTPRINT_TABLE_SETTINGS: FootprintTableSettings = {
  showVolume: true,
  showBuyVol: true,
  showSellVol: true,
  showDelta: true,
  showDeltaPct: true,
  showCvd: true,
  showTrades: false,
  buyColor: "#06b6d4",
  sellColor: "#f97316",
  extremeBuyColor: "#38bdf8",
  extremeSellColor: "#e879f9",
  opacity: 78,
};

export const DEFAULT_BIG_TRADES_SETTINGS: BigTradesSettings = {
  inputMode: "base",
  filterMin: DEFAULT_BIG_TRADE_MIN.XAUUSDT,
  filterMax: 0,

  marker: "circle",
  hollowFill: false,
  showText: true,
  stdDev: 2.5,
  minSize: 6,
  maxSize: 32,
  minOpacity: 18,
  maxOpacity: 48,
  askColor: "#00e600",
  bidColor: "#7e22ce",
  plotTextOnlyInside: true,
  textColor: "#ffffff",
  showTooltip: true,
  asciiRender: false,
  asciiDither: true,

  enableZones: false,
  biggestOnly: true,
  zoneAskColor: "#00e600",
  zoneBidColor: "#7e22ce",
  zoneOpacity: 24,
  zoneBars: 10,
};

export const DEFAULT_ABSORPTION_SETTINGS: AbsorptionSettings = {
  volumeMultiplier: 1.8,
  minDeltaRatio: 0.15,
  zoneHeightPct: 35,
  lookbackCandles: 20,
  labelStyle: "participant",
  bullishColor: "#06b6d4",
  bearishColor: "#f97316",
  markerSize: 6,
  showLabels: true,
  showScoreLabels: true,
  enableZones: true,
  zoneBars: 0,
  zoneOpacity: 10,
  showTooltip: true,
  asciiRender: false,
  asciiDither: true,
};

export const DEFAULT_LIQUIDITY_HEATMAP_SETTINGS: LiquidityHeatmapSettings = {
  minWallUsd: 0, // 0 = auto per simbol
  binMultiplier: 0, // 0 = auto per simbol
  maxTracks: 40,
  minPersistBars: 2,
  showLabels: true,
  showPulledMarkers: true,
  pulledFadeBars: 6,
  bidColor: "#10b981",
  askColor: "#f43f5e",
  minOpacity: 20,
  maxOpacity: 85,
  asciiRender: false,
  asciiDither: true,
};

export const DEFAULT_DELTA_EXHAUSTION_SETTINGS: DeltaExhaustionSettings = {
  enableDivergence: true,
  enableExhaustion: true,
  swingLookback: 5,
  minDeltaPct: 8,
  exhaustionZonePct: 25,
  maxTipVolumeRatio: 0.45,
  bullishColor: "#10b981",
  bearishColor: "#f43f5e",
  markerSize: 5,
  showLabels: true,
  showTooltip: true,
  asciiRender: false,
  asciiDither: true,
};

export const DEFAULT_DELTA_SETTINGS: DeltaSettings = {
  upColor: "#00e600",
  downColor: "#7e22ce",
  opacity: 70,
  asciiRender: false,
  asciiDither: true,
  showHistogram: true,
  showCvdLine: true,
  cvdColor: "#f59e0b",
  cvdSessionReset: false,
};

export const DEFAULT_VOLUME_PROFILE_SETTINGS: VolumeProfileSettings = {
  period: "daily",
  displayMode: "volume_delta_side",
  align: "left",
  anchorActiveRight: false,
  tickSize: 0.5,
  ticksPerRow: 50,
  widthPct: 36,
  valueAreaPct: 70,
  showPoc: true,
  pocColor: "#facc15",
  pocLineStyle: "solid",
  pocLineWidth: 2,
  extendNakedPoc: false,
  showValueArea: true,
  vahColor: "#38bdf8",
  vahLineStyle: "dashed",
  vahLineWidth: 1,
  valColor: "#38bdf8",
  valLineStyle: "dashed",
  valLineWidth: 1,
  showVwap: true,
  vwapColor: "#a855f7",
  vwapLineStyle: "solid",
  vwapLineWidth: 2,
  vwapHistogramOnly: false,
  asciiRender: false,
  asciiDither: true,
  extendNakedVwap: false,
  showHvn: false,
  showLvn: false,
  nodeSensitivity: 50,
  hvnColor: "#22c55e",
  lvnColor: "#ef4444",
  splitUpDown: true,
  colorMode: "buy_sell",
  upVolumeColor: "#26a69a",
  downVolumeColor: "#ef5350",
  vaUpColor: "#00e676",
  vaDownColor: "#ff5252",
  volumeColor: "#3f3f46",
  vaVolumeColor: "#2962ff",
  buyColor: "#06b6d4",
  sellColor: "#f97316",
  opacity: 52,
  outsideVaOpacity: 24,
  showLabels: true,
};

export const DEFAULT_VWAP_SETTINGS: VwapSettings = {
  period: "daily",
  source: "hlc3",
  vwapColor: "#facc15",
  lineWidth: 2,
  showStd1: true,
  std1Color: "#38bdf8",
  showStd2: false,
  std2Color: "#a855f7",
  showBandsFill: true,
  fillOpacity: 10,
};

export const DEFAULT_OPEN_INTEREST_SETTINGS: OpenInterestSettings = {
  displayMode: "delta_histogram",
  positiveColor: "#00e600",
  negativeColor: "#7e22ce",
  lineColor: "#facc15",
  unit: "usdt",
};

export const DEFAULT_LIQUIDATIONS_SETTINGS: LiquidationsSettings = {
  minNotionalUsd: 5000,
  longLiqColor: "#f97316",
  shortLiqColor: "#06b6d4",
  markerShape: "diamond",
  showLabels: true,
  sizeByVolume: true,
};

export function formatIndicatorInstanceName(
  inst: Pick<
    IndicatorInstance,
    | "id"
    | "footprint"
    | "footprintTable"
    | "bigTrades"
    | "delta"
    | "volumeProfile"
    | "vwap"
    | "absorption"
    | "deltaExhaustion"
    | "openInterest"
    | "liquidations"
    | "liquidityHeatmap"
  >,
): string {
  if (inst.id === "footprint") {
    const fp = inst.footprint ?? DEFAULT_FOOTPRINT_SETTINGS;
    const modeLabel =
      fp.displayMode === "split_bid_ask" || fp.displayMode === "bid_ask"
        ? "Split Bid|Ask"
        : fp.displayMode === "bid_ask_profile"
          ? "Bid×Ask + Hist"
          : fp.displayMode === "bid_ask_box"
            ? "Bid×Ask Box"
            : fp.displayMode === "delta_profile"
              ? "Delta + VP"
              : fp.displayMode === "delta"
                ? "Delta"
                : fp.displayMode === "delta_pct"
                  ? "Delta%"
                  : "Vol";
    return `Footprint: ${modeLabel} (${fp.tickSize})`;
  }
  if (inst.id === "footprint_table") {
    return "Footprint Statistics Table";
  }
  if (inst.id === "big_trades") {
    const bt = inst.bigTrades ?? DEFAULT_BIG_TRADES_SETTINGS;
    const unit = bt.inputMode === "quote_usd" ? "$" : "";
    return `Big Trades (≥ ${unit}${bt.filterMin})`;
  }
  if (inst.id === "absorption") {
    const abs = inst.absorption ?? DEFAULT_ABSORPTION_SETTINGS;
    return `Absorption (${abs.volumeMultiplier.toFixed(1)}x)`;
  }
  if (inst.id === "delta_exhaustion") {
    const cfg = inst.deltaExhaustion ?? DEFAULT_DELTA_EXHAUSTION_SETTINGS;
    if (cfg.enableDivergence && cfg.enableExhaustion) return "Delta Div & Exh";
    if (cfg.enableDivergence) return "Delta Divergence";
    return "Volume Exhaustion";
  }
  if (inst.id === "volume_profile") {
    const vp = inst.volumeProfile ?? DEFAULT_VOLUME_PROFILE_SETTINGS;
    const periodLabel =
      vp.period === "daily" ? "D" : vp.period === "weekly" ? "W" : "M";
    const modeLabel =
      vp.displayMode === "volume_delta_side"
        ? "Vol+Δ"
        : vp.displayMode === "bid_ask"
          ? "Bid×Ask"
          : vp.displayMode === "delta"
            ? "Delta"
            : "Vol";
    return `Auto VP [${periodLabel}] · ${modeLabel}`;
  }
  if (inst.id === "vwap") {
    const vw = inst.vwap ?? DEFAULT_VWAP_SETTINGS;
    const periodLabel =
      vw.period === "daily" ? "D" : vw.period === "weekly" ? "W" : "M";
    return `Auto VWAP [${periodLabel}]`;
  }
  if (inst.id === "open_interest") {
    const oi = inst.openInterest ?? DEFAULT_OPEN_INTEREST_SETTINGS;
    const modeLabel =
      oi.displayMode === "delta_histogram"
        ? "Delta"
        : oi.displayMode === "oi_line"
          ? "Line"
          : "Delta + Line";
    return `Open Interest (${modeLabel})`;
  }
  if (inst.id === "liquidations") {
    const liq = inst.liquidations ?? DEFAULT_LIQUIDATIONS_SETTINGS;
    const minLabel =
      liq.minNotionalUsd >= 1000
        ? `$${(liq.minNotionalUsd / 1000).toFixed(
            liq.minNotionalUsd % 1000 === 0 ? 0 : 1,
          )}k`
        : `$${liq.minNotionalUsd}`;
    return `Liquidations (≥ ${minLabel})`;
  }
  if (inst.id === "liquidity_heatmap") {
    const lh = inst.liquidityHeatmap ?? DEFAULT_LIQUIDITY_HEATMAP_SETTINGS;
    if (lh.minWallUsd > 0) {
      const label =
        lh.minWallUsd >= 1_000_000
          ? `$${(lh.minWallUsd / 1_000_000).toFixed(1)}M`
          : lh.minWallUsd >= 1000
            ? `$${Math.round(lh.minWallUsd / 1000)}K`
            : `$${lh.minWallUsd}`;
      return `Liquidity Heatmap (≥ ${label})`;
    }
    return "Liquidity Heatmap (Auto)";
  }
  return "Volume Delta";
}

function createInstanceId(id: IndicatorId): string {
  return `${id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function createDefaultInstance(
  id: IndicatorId,
  symbol: string,
  referencePrice?: number,
): IndicatorInstance {
  if (id === "footprint") {
    const footprint: ExtendedFootprintSettings = {
      ...DEFAULT_FOOTPRINT_SETTINGS,
      tickSize: getDefaultTickSize(symbol, referencePrice),
    };
    return {
      instanceId: createInstanceId(id),
      id,
      name: formatIndicatorInstanceName({ id, footprint }),
      visible: true,
      footprint,
    };
  }
  if (id === "footprint_table") {
    const footprintTable: FootprintTableSettings = {
      ...DEFAULT_FOOTPRINT_TABLE_SETTINGS,
    };
    return {
      instanceId: createInstanceId(id),
      id,
      name: formatIndicatorInstanceName({ id, footprintTable }),
      visible: true,
      footprintTable,
    };
  }
  if (id === "big_trades") {
    const bigTrades: BigTradesSettings = {
      ...DEFAULT_BIG_TRADES_SETTINGS,
      filterMin: getDefaultBigTradeMin(symbol, referencePrice),
    };
    return {
      instanceId: createInstanceId(id),
      id,
      name: formatIndicatorInstanceName({ id, bigTrades }),
      visible: true,
      bigTrades,
    };
  }
  if (id === "absorption") {
    const absorption: AbsorptionSettings = {
      ...DEFAULT_ABSORPTION_SETTINGS,
    };
    return {
      instanceId: createInstanceId(id),
      id,
      name: formatIndicatorInstanceName({ id, absorption }),
      visible: true,
      absorption,
    };
  }
  if (id === "delta_exhaustion") {
    const deltaExhaustion: DeltaExhaustionSettings = {
      ...DEFAULT_DELTA_EXHAUSTION_SETTINGS,
    };
    return {
      instanceId: createInstanceId(id),
      id,
      name: formatIndicatorInstanceName({ id, deltaExhaustion }),
      visible: true,
      deltaExhaustion,
    };
  }
  if (id === "volume_profile") {
    const baseTick = getSymbolBaseTick(symbol);
    const ticksPerRow = getDefaultVpTicksPerRow(symbol);
    const volumeProfile: VolumeProfileSettings = {
      ...DEFAULT_VOLUME_PROFILE_SETTINGS,
      ticksPerRow,
      tickSize: Number((baseTick * ticksPerRow).toPrecision(6)),
    };
    return {
      instanceId: createInstanceId(id),
      id,
      name: formatIndicatorInstanceName({ id, volumeProfile }),
      visible: true,
      volumeProfile,
    };
  }
  if (id === "vwap") {
    const vwap: VwapSettings = { ...DEFAULT_VWAP_SETTINGS };
    return {
      instanceId: createInstanceId(id),
      id,
      name: formatIndicatorInstanceName({ id, vwap }),
      visible: true,
      vwap,
    };
  }
  if (id === "open_interest") {
    const openInterest: OpenInterestSettings = {
      ...DEFAULT_OPEN_INTEREST_SETTINGS,
    };
    return {
      instanceId: createInstanceId(id),
      id,
      name: formatIndicatorInstanceName({ id, openInterest }),
      visible: true,
      openInterest,
    };
  }
  if (id === "liquidations") {
    const liquidations: LiquidationsSettings = {
      ...DEFAULT_LIQUIDATIONS_SETTINGS,
    };
    return {
      instanceId: createInstanceId(id),
      id,
      name: formatIndicatorInstanceName({ id, liquidations }),
      visible: true,
      liquidations,
    };
  }
  if (id === "liquidity_heatmap") {
    const liquidityHeatmap: LiquidityHeatmapSettings = {
      ...DEFAULT_LIQUIDITY_HEATMAP_SETTINGS,
    };
    return {
      instanceId: createInstanceId(id),
      id,
      name: formatIndicatorInstanceName({ id, liquidityHeatmap }),
      visible: true,
      liquidityHeatmap,
    };
  }
  const delta: DeltaSettings = { ...DEFAULT_DELTA_SETTINGS };
  return {
    instanceId: createInstanceId(id),
    id,
    name: formatIndicatorInstanceName({ id, delta }),
    visible: true,
    delta,
  };
}

// Default kosong (Indicators 0) saat pertama kali buka chart bersih
const DEFAULT_ACTIVE_INDICATORS: IndicatorInstance[] = [];

const DEFAULT_SAVED_COLORS = [
  "#00e600",
  "#7e22ce",
  "#2962ff",
  "#06b6d4",
  "#f97316",
  "#facc15",
];

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback)) {
      return (Array.isArray(parsed) ? parsed : fallback) as T;
    }
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Abaikan jika storage penuh
  }
}

/** Safe boolean reader — tolerates missing / corrupt entries. */
function loadBoolean(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) === true;
  } catch {
    return fallback;
  }
}

function loadActiveSession(): { symbol: string; timeframe: Timeframe } {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
    if (!raw) return { symbol: "XAUUSDT", timeframe: "1m" };
    const parsed = JSON.parse(raw) as Partial<{
      symbol: unknown;
      timeframe: unknown;
    }>;
    const symbol =
      typeof parsed.symbol === "string" && parsed.symbol.trim().length > 0
        ? parsed.symbol.trim().toUpperCase()
        : "XAUUSDT";
    const timeframe =
      typeof parsed.timeframe === "string" && parsed.timeframe.trim().length > 0
        ? (parsed.timeframe.trim() as Timeframe)
        : "1m";
    return { symbol, timeframe };
  } catch {
    return { symbol: "XAUUSDT", timeframe: "1m" };
  }
}

function sanitizeTickForSymbol(
  symbol: string,
  candidateTick: number,
  referencePrice?: number,
): number {
  const defaultTick = getDefaultTickSize(symbol, referencePrice);
  if (
    !Number.isFinite(candidateTick) ||
    candidateTick <= 0 ||
    candidateTick > defaultTick * 10 ||
    candidateTick < defaultTick * 0.02
  ) {
    return defaultTick;
  }
  return candidateTick;
}

interface TerminalState {
  symbol: PairSymbol;
  timeframe: Timeframe;
  favoriteTimeframes: Timeframe[];
  favoriteSymbols: string[];
  connectionStatus: ConnectionStatus;
  isSidebarOpen: boolean;
  showDomPanel: boolean;
  showTapePanel: boolean;
  tapeOnlyBigTrades: boolean;
  isSettingsOpen: boolean;
  activeIndicatorModal: string | null; // instanceId
  sidebarWidth: number;
  domHeightPct: number;
  domVolumeThresholdBySymbol: Record<string, number>;
  bigTradesBySymbol: Record<string, SymbolBigTradesFilter>;

  indicators: IndicatorInstance[];
  theme: ChartThemeSettings;
  asciiUiEnabled: boolean;
  footprint: ExtendedFootprintSettings;
  tickSizeBySymbol: Record<string, number>;
  bigTrades: BigTradesSettings;
  savedColors: string[];

  // Phase 3: Left Drawing Toolbar & Canvas Drawings
  activeTool: DrawingToolId;
  magnetEnabled: boolean;
  stayInDrawingMode: boolean;
  hideAllDrawings: boolean;
  lockAllDrawings: boolean;
  selectedDrawingId: string | null;
  drawingsBySymbol: Record<string, DrawingObject[]>;
  drawingHistoryBySymbol: Record<string, DrawingHistoryStack>;

  // Phase 4B: Price Alerts
  isAlertMode: boolean;
  selectedAlertId: string | null;
  priceAlertsBySymbol: Record<string, PriceAlert[]>;

  // Phase 4C: Workspace Snapshot & Indicator Presets
  snapshotTrigger: number;
  snapshotMode: SnapshotMode;
  snapshotAction: SnapshotAction;
  indicatorPresets: IndicatorPreset[];
  drawingPresets: DrawingStylePreset[];

  setSymbol: (symbol: PairSymbol, referencePrice?: number) => void;
  setTimeframe: (timeframe: Timeframe) => void;
  toggleFavoriteTimeframe: (timeframe: Timeframe) => void;
  toggleFavoriteSymbol: (symbol: string) => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  toggleSidebar: () => void;
  toggleDomPanel: () => void;
  toggleTapePanel: () => void;
  toggleTapeOnlyBigTrades: () => void;
  toggleSettings: () => void;
  openIndicatorSettings: (instanceId: string | null) => void;
  setSidebarWidth: (width: number) => void;
  setDomHeightPct: (pct: number) => void;
  setDomVolumeThreshold: (symbol: string, thresholdUsd: number) => void;

  addIndicator: (id: IndicatorId) => string;
  removeIndicator: (instanceId: string) => void;
  toggleIndicatorVisibility: (instanceId: string) => void;
  updateIndicatorInstance: (
    instanceId: string,
    payload: {
      footprint?: Partial<ExtendedFootprintSettings>;
      footprintTable?: Partial<FootprintTableSettings>;
      bigTrades?: Partial<BigTradesSettings>;
      delta?: Partial<DeltaSettings>;
      volumeProfile?: Partial<VolumeProfileSettings>;
      vwap?: Partial<VwapSettings>;
      absorption?: Partial<AbsorptionSettings>;
      deltaExhaustion?: Partial<DeltaExhaustionSettings>;
      openInterest?: Partial<OpenInterestSettings>;
      liquidations?: Partial<LiquidationsSettings>;
      liquidityHeatmap?: Partial<LiquidityHeatmapSettings>;
    },
  ) => void;
  replaceIndicatorInstance: (
    instanceId: string,
    snapshot: IndicatorInstance,
  ) => void;
  resetIndicatorInstance: (instanceId: string) => void;

  updateTheme: (partial: Partial<ChartThemeSettings>) => void;
  replaceTheme: (next: ChartThemeSettings) => void;
  setAsciiUiEnabled: (enabled: boolean) => void;
  toggleAsciiUi: () => void;
  updateFootprint: (partial: Partial<ExtendedFootprintSettings>) => void;
  replaceFootprint: (next: ExtendedFootprintSettings) => void;
  updateBigTrades: (partial: Partial<BigTradesSettings>) => void;
  replaceBigTrades: (next: BigTradesSettings) => void;
  addSavedColor: (color: string) => void;
  resetAllSettings: () => void;

  // Phase 4C: Workspace Snapshot & Indicator Presets
  requestChartSnapshot: (mode?: SnapshotMode, action?: SnapshotAction) => void;
  saveIndicatorPreset: (name: string) => IndicatorPreset;
  applyIndicatorPreset: (presetId: string) => void;
  deleteIndicatorPreset: (presetId: string) => void;

  // Drawing Style Templates
  saveDrawingPreset: (
    drawingId: string,
    name: string,
  ) => DrawingStylePreset | null;
  applyDrawingPreset: (drawingId: string, presetId: string) => void;
  deleteDrawingPreset: (presetId: string) => void;

  // Drawing Actions
  setActiveTool: (tool: DrawingToolId) => void;
  toggleMagnet: () => void;
  toggleStayInDrawingMode: () => void;
  toggleHideAllDrawings: () => void;
  toggleLockAllDrawings: () => void;
  selectDrawing: (id: string | null) => void;
  pushDrawingSnapshot: (symbol: string) => void;
  addDrawing: (drawing: DrawingObject) => void;
  updateDrawing: (
    symbol: string,
    id: string,
    partial: Partial<DrawingObject>,
  ) => void;
  removeDrawing: (symbol: string, id: string) => void;
  clearDrawingsForSymbol: (symbol: string) => void;
  cloneDrawing: (symbol: string, id: string, priceOffset?: number) => void;
  undoDrawing: (symbol: string) => void;
  redoDrawing: (symbol: string) => void;

  // Price Alert Actions
  setAlertMode: (enabled: boolean) => void;
  toggleAlertMode: () => void;
  setSelectedAlertId: (id: string | null) => void;
  addPriceAlert: (symbol: string, price: number, note?: string) => PriceAlert;
  updatePriceAlertPrice: (symbol: string, id: string, price: number) => void;
  togglePriceAlertTriggerMode: (rawSym: string, id: string) => void;
  markPriceAlertTriggered: (symbol: string, id: string) => void;
  resetPriceAlert: (symbol: string, id: string) => void;
  removePriceAlert: (symbol: string, id: string) => void;
  clearPriceAlertsForSymbol: (symbol: string) => void;
}

const initialSession = loadActiveSession();
const INITIAL_SYMBOL = initialSession.symbol;
const INITIAL_TIMEFRAME = initialSession.timeframe;
const initialTickMap = loadJson<Record<string, number>>(
  TICK_MAP_STORAGE_KEY,
  {},
);
const rawInitialFootprint = loadJson<ExtendedFootprintSettings>(
  FOOTPRINT_STORAGE_KEY,
  DEFAULT_FOOTPRINT_SETTINGS,
);
const safeInitialTick = sanitizeTickForSymbol(
  INITIAL_SYMBOL,
  initialTickMap[INITIAL_SYMBOL] ?? rawInitialFootprint.tickSize,
);
const initialFootprint: ExtendedFootprintSettings = {
  ...rawInitialFootprint,
  tickSize: safeInitialTick,
};
saveJson(FOOTPRINT_STORAGE_KEY, initialFootprint);

// --- Theme bootstrap: load persisted theme and immediately sync CSS vars
// so the very first paint matches the stored palette.
const initialTheme: ChartThemeSettings = loadJson(
  THEME_STORAGE_KEY,
  DEFAULT_CHART_THEME,
);
applyThemeCssVars(initialTheme);

function loadInitialIndicators(): IndicatorInstance[] {
  const loaded = loadJson<IndicatorInstance[]>(
    INDICATORS_STORAGE_KEY,
    DEFAULT_ACTIVE_INDICATORS,
  );
  const validIds = new Set(ALL_INDICATOR_CATALOG.map((c) => c.id));
  const sanitized = loaded
    .filter((item) => item && validIds.has(item.id))
    .map((item, idx) => {
      const instanceId = item.instanceId || `${item.id}-migrated-${idx}`;
      if (item.id === "footprint") {
        const fp: ExtendedFootprintSettings = {
          ...DEFAULT_FOOTPRINT_SETTINGS,
          ...(item.footprint ?? initialFootprint),
          tickSize: sanitizeTickForSymbol(
            INITIAL_SYMBOL,
            item.footprint?.tickSize ?? safeInitialTick,
          ),
        };
        return {
          ...item,
          instanceId,
          footprint: fp,
          name: formatIndicatorInstanceName({ id: "footprint", footprint: fp }),
        };
      }
      if (item.id === "footprint_table") {
        const ft: FootprintTableSettings = {
          ...DEFAULT_FOOTPRINT_TABLE_SETTINGS,
          ...(item.footprintTable ?? {}),
        };
        return {
          ...item,
          instanceId,
          footprintTable: ft,
          name: "Footprint Statistics Table",
        };
      }
      if (item.id === "big_trades") {
        const bt: BigTradesSettings = {
          ...DEFAULT_BIG_TRADES_SETTINGS,
          ...(item.bigTrades ?? {}),
        };
        return {
          ...item,
          instanceId,
          bigTrades: bt,
          name: formatIndicatorInstanceName({
            id: "big_trades",
            bigTrades: bt,
          }),
        };
      }
      if (item.id === "absorption") {
        const abs: AbsorptionSettings = {
          ...DEFAULT_ABSORPTION_SETTINGS,
          ...(item.absorption ?? {}),
        };
        return {
          ...item,
          instanceId,
          absorption: abs,
          name: formatIndicatorInstanceName({
            id: "absorption",
            absorption: abs,
          }),
        };
      }
      if (item.id === "delta_exhaustion") {
        const deltaExhaustion: DeltaExhaustionSettings = {
          ...DEFAULT_DELTA_EXHAUSTION_SETTINGS,
          ...(item.deltaExhaustion ?? {}),
        };
        return {
          ...item,
          instanceId,
          deltaExhaustion,
          name: formatIndicatorInstanceName({
            id: "delta_exhaustion",
            deltaExhaustion,
          }),
        };
      }
      if (item.id === "volume_profile") {
        const baseTick = getSymbolBaseTick(INITIAL_SYMBOL);
        const fallbackRows = getDefaultVpTicksPerRow(INITIAL_SYMBOL);
        const rawRows =
          item.volumeProfile?.ticksPerRow ??
          (item.volumeProfile?.tickSize
            ? Math.max(1, Math.round(item.volumeProfile.tickSize / baseTick))
            : fallbackRows);
        const ticksPerRow = Math.max(1, Math.round(rawRows));
        const vp: VolumeProfileSettings = {
          ...DEFAULT_VOLUME_PROFILE_SETTINGS,
          ...(item.volumeProfile ?? {}),
          ticksPerRow,
          tickSize: Number((baseTick * ticksPerRow).toPrecision(6)),
        };
        return {
          ...item,
          instanceId,
          volumeProfile: vp,
          name: formatIndicatorInstanceName({
            id: "volume_profile",
            volumeProfile: vp,
          }),
        };
      }
      if (item.id === "vwap") {
        const vw: VwapSettings = {
          ...DEFAULT_VWAP_SETTINGS,
          ...(item.vwap ?? {}),
        };
        return {
          ...item,
          instanceId,
          vwap: vw,
          name: formatIndicatorInstanceName({ id: "vwap", vwap: vw }),
        };
      }
      if (item.id === "open_interest") {
        const oi: OpenInterestSettings = {
          ...DEFAULT_OPEN_INTEREST_SETTINGS,
          ...(item.openInterest ?? {}),
        };
        return {
          ...item,
          instanceId,
          openInterest: oi,
          name: formatIndicatorInstanceName({
            id: "open_interest",
            openInterest: oi,
          }),
        };
      }
      if (item.id === "liquidations") {
        const liq: LiquidationsSettings = {
          ...DEFAULT_LIQUIDATIONS_SETTINGS,
          ...(item.liquidations ?? {}),
        };
        return {
          ...item,
          instanceId,
          liquidations: liq,
          name: formatIndicatorInstanceName({
            id: "liquidations",
            liquidations: liq,
          }),
        };
      }
      if (item.id === "liquidity_heatmap") {
        const lh: LiquidityHeatmapSettings = {
          ...DEFAULT_LIQUIDITY_HEATMAP_SETTINGS,
          ...(item.liquidityHeatmap ?? {}),
        };
        return {
          ...item,
          instanceId,
          liquidityHeatmap: lh,
          name: formatIndicatorInstanceName({
            id: "liquidity_heatmap",
            liquidityHeatmap: lh,
          }),
        };
      }
      const dl: DeltaSettings = {
        ...DEFAULT_DELTA_SETTINGS,
        ...(item.delta ?? {}),
      };
      return {
        ...item,
        instanceId,
        delta: dl,
        name: "Volume Delta",
      };
    });

  return sanitized;
}

const initialIndicators = loadInitialIndicators();
saveJson(INDICATORS_STORAGE_KEY, initialIndicators);

const initialLayout = loadJson<PersistedLayoutState>(LAYOUT_STORAGE_KEY, {
  showDomPanel: true,
  showTapePanel: true,
  tapeOnlyBigTrades: false,
  sidebarWidth: 320,
  domHeightPct: 54,
});

const initialDomThresholdMap = loadJson<Record<string, number>>(
  DOM_THRESHOLD_STORAGE_KEY,
  {},
);

const initialBigTradesMap = loadJson<Record<string, SymbolBigTradesFilter>>(
  BIG_TRADES_MAP_STORAGE_KEY,
  {},
);

export const useTerminalStore = create<TerminalState>((set, get) => ({
  symbol: INITIAL_SYMBOL,
  timeframe: INITIAL_TIMEFRAME,
  favoriteTimeframes: loadJson(FAV_TIMEFRAMES_KEY, DEFAULT_FAVORITE_TIMEFRAMES),
  favoriteSymbols: loadJson(FAV_SYMBOLS_KEY, DEFAULT_FAVORITE_SYMBOLS),
  connectionStatus: "connecting",
  isSidebarOpen: initialLayout.showDomPanel || initialLayout.showTapePanel,
  showDomPanel: initialLayout.showDomPanel,
  showTapePanel: initialLayout.showTapePanel,
  tapeOnlyBigTrades: initialLayout.tapeOnlyBigTrades ?? false,
  isSettingsOpen: false,
  activeIndicatorModal: null,
  sidebarWidth: Math.max(240, Math.min(540, initialLayout.sidebarWidth)),
  domHeightPct: Math.max(25, Math.min(78, initialLayout.domHeightPct)),
  domVolumeThresholdBySymbol: {
    ...initialDomThresholdMap,
    [INITIAL_SYMBOL]:
      initialDomThresholdMap[INITIAL_SYMBOL] ??
      getDefaultDomThreshold(INITIAL_SYMBOL),
  },
  bigTradesBySymbol: initialBigTradesMap,

  indicators: initialIndicators,
  theme: initialTheme,
  asciiUiEnabled: loadBoolean(ASCII_UI_STORAGE_KEY, false),
  footprint:
    (initialIndicators.find((i) => i.id === "footprint")
      ?.footprint as ExtendedFootprintSettings) ?? initialFootprint,
  tickSizeBySymbol: {
    ...initialTickMap,
    [INITIAL_SYMBOL]: safeInitialTick,
  },
  bigTrades: (() => {
    const base =
      initialIndicators.find((i) => i.id === "big_trades")?.bigTrades ??
      loadJson(BIG_TRADES_STORAGE_KEY, DEFAULT_BIG_TRADES_SETTINGS);
    const saved = initialBigTradesMap[INITIAL_SYMBOL];
    return saved ? { ...base, ...saved } : base;
  })(),
  savedColors: loadJson(SAVED_COLORS_KEY, DEFAULT_SAVED_COLORS),

  activeTool: "cursor",
  magnetEnabled: false,
  stayInDrawingMode: false,
  hideAllDrawings: false,
  lockAllDrawings: false,
  selectedDrawingId: null,
  drawingsBySymbol: loadJson<Record<string, DrawingObject[]>>(
    DRAWINGS_STORAGE_KEY,
    {},
  ),
  drawingHistoryBySymbol: {},
  isAlertMode: false,
  selectedAlertId: null,
  priceAlertsBySymbol: loadJson<Record<string, PriceAlert[]>>(
    PRICE_ALERTS_STORAGE_KEY,
    {},
  ),

  // Phase 4C: Workspace Snapshot & Indicator Presets
  snapshotTrigger: 0,
  snapshotMode: "chart_only",
  snapshotAction: "download",
  indicatorPresets: loadJson<IndicatorPreset[]>(
    INDICATOR_PRESETS_STORAGE_KEY,
    [],
  ),
  drawingPresets: loadJson<DrawingStylePreset[]>(
    DRAWING_PRESETS_STORAGE_KEY,
    [],
  ),

  setSymbol: (rawSymbol, referencePrice) =>
    set((s) => {
      const symbol = rawSymbol.toUpperCase();
      const savedTick = s.tickSizeBySymbol[symbol];
      const nextTick =
        savedTick !== undefined
          ? sanitizeTickForSymbol(symbol, savedTick, referencePrice)
          : getDefaultTickSize(symbol, referencePrice);

      const savedBt = s.bigTradesBySymbol[symbol];
      const defaultBtMin = getDefaultBigTradeMin(symbol, referencePrice);
      const resolvedBtFilter: SymbolBigTradesFilter = savedBt ?? {
        filterMin:
          s.bigTrades.inputMode === "base"
            ? defaultBtMin
            : s.bigTrades.filterMin,
        filterMax: s.bigTrades.filterMax,
        inputMode: s.bigTrades.inputMode,
      };

      const nextBigTradesMap =
        savedBt !== undefined
          ? s.bigTradesBySymbol
          : {
              ...s.bigTradesBySymbol,
              [symbol]: resolvedBtFilter,
            };

      const nextDomThresholdMap =
        s.domVolumeThresholdBySymbol[symbol] !== undefined
          ? s.domVolumeThresholdBySymbol
          : {
              ...s.domVolumeThresholdBySymbol,
              [symbol]: getDefaultDomThreshold(symbol),
            };

      const nextIndicators = s.indicators.map((ind) => {
        if (ind.id === "footprint" && ind.footprint) {
          const updatedFp = { ...ind.footprint, tickSize: nextTick };
          return {
            ...ind,
            footprint: updatedFp,
            name: formatIndicatorInstanceName({
              id: "footprint",
              footprint: updatedFp,
            }),
          };
        }
        if (ind.id === "big_trades" && ind.bigTrades) {
          const updatedBt: BigTradesSettings = {
            ...ind.bigTrades,
            filterMin: resolvedBtFilter.filterMin,
            filterMax: resolvedBtFilter.filterMax,
            inputMode: resolvedBtFilter.inputMode,
          };
          return {
            ...ind,
            bigTrades: updatedBt,
            name: formatIndicatorInstanceName({
              id: "big_trades",
              bigTrades: updatedBt,
            }),
          };
        }
        if (ind.id === "volume_profile" && ind.volumeProfile) {
          const baseTick = getSymbolBaseTick(symbol);
          const ticksPerRow =
            ind.volumeProfile.ticksPerRow ?? getDefaultVpTicksPerRow(symbol);
          const updatedVp = {
            ...ind.volumeProfile,
            ticksPerRow,
            tickSize: Number((baseTick * ticksPerRow).toPrecision(6)),
          };
          return {
            ...ind,
            volumeProfile: updatedVp,
            name: formatIndicatorInstanceName({
              id: "volume_profile",
              volumeProfile: updatedVp,
            }),
          };
        }
        return ind;
      });

      const nextFp = {
        ...s.footprint,
        tickSize: nextTick,
      };
      const nextBt: BigTradesSettings = {
        ...s.bigTrades,
        filterMin: resolvedBtFilter.filterMin,
        filterMax: resolvedBtFilter.filterMax,
        inputMode: resolvedBtFilter.inputMode,
      };

      saveJson(ACTIVE_SESSION_STORAGE_KEY, {
        symbol,
        timeframe: s.timeframe,
      });
      saveJson(INDICATORS_STORAGE_KEY, nextIndicators);
      saveJson(FOOTPRINT_STORAGE_KEY, nextFp);
      saveJson(BIG_TRADES_STORAGE_KEY, nextBt);
      if (savedBt === undefined) {
        saveJson(BIG_TRADES_MAP_STORAGE_KEY, nextBigTradesMap);
      }
      return {
        symbol,
        indicators: nextIndicators,
        footprint: nextFp,
        bigTrades: nextBt,
        bigTradesBySymbol: nextBigTradesMap,
        domVolumeThresholdBySymbol: nextDomThresholdMap,
        selectedDrawingId: null,
        activeTool: "cursor",
        isAlertMode: false,
      };
    }),

  setTimeframe: (timeframe) =>
    set((s) => {
      saveJson(ACTIVE_SESSION_STORAGE_KEY, {
        symbol: s.symbol,
        timeframe,
      });
      return { timeframe };
    }),

  toggleFavoriteTimeframe: (tf) =>
    set((s) => {
      const exists = s.favoriteTimeframes.includes(tf);
      const next = exists
        ? s.favoriteTimeframes.filter((item) => item !== tf)
        : [...s.favoriteTimeframes, tf];
      saveJson(FAV_TIMEFRAMES_KEY, next);
      return { favoriteTimeframes: next };
    }),

  toggleFavoriteSymbol: (rawSym) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const exists = s.favoriteSymbols.includes(sym);
      const next = exists
        ? s.favoriteSymbols.filter((item) => item !== sym)
        : [...s.favoriteSymbols, sym];
      saveJson(FAV_SYMBOLS_KEY, next);
      return { favoriteSymbols: next };
    }),

  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  toggleSidebar: () =>
    set((s) => {
      const nextOpen = !(s.showDomPanel || s.showTapePanel);
      const nextLayout: PersistedLayoutState = {
        showDomPanel: nextOpen,
        showTapePanel: nextOpen,
        tapeOnlyBigTrades: s.tapeOnlyBigTrades,
        sidebarWidth: s.sidebarWidth,
        domHeightPct: s.domHeightPct,
      };
      saveJson(LAYOUT_STORAGE_KEY, nextLayout);
      return {
        isSidebarOpen: nextOpen,
        showDomPanel: nextOpen,
        showTapePanel: nextOpen,
      };
    }),
  toggleDomPanel: () =>
    set((s) => {
      const nextDom = !s.showDomPanel;
      const nextLayout: PersistedLayoutState = {
        showDomPanel: nextDom,
        showTapePanel: s.showTapePanel,
        tapeOnlyBigTrades: s.tapeOnlyBigTrades,
        sidebarWidth: s.sidebarWidth,
        domHeightPct: s.domHeightPct,
      };
      saveJson(LAYOUT_STORAGE_KEY, nextLayout);
      return {
        showDomPanel: nextDom,
        isSidebarOpen: nextDom || s.showTapePanel,
      };
    }),
  toggleTapePanel: () =>
    set((s) => {
      const nextTape = !s.showTapePanel;
      const nextLayout: PersistedLayoutState = {
        showDomPanel: s.showDomPanel,
        showTapePanel: nextTape,
        tapeOnlyBigTrades: s.tapeOnlyBigTrades,
        sidebarWidth: s.sidebarWidth,
        domHeightPct: s.domHeightPct,
      };
      saveJson(LAYOUT_STORAGE_KEY, nextLayout);
      return {
        showTapePanel: nextTape,
        isSidebarOpen: s.showDomPanel || nextTape,
      };
    }),
  toggleTapeOnlyBigTrades: () =>
    set((s) => {
      const nextOnlyBig = !s.tapeOnlyBigTrades;
      saveJson(LAYOUT_STORAGE_KEY, {
        showDomPanel: s.showDomPanel,
        showTapePanel: s.showTapePanel,
        tapeOnlyBigTrades: nextOnlyBig,
        sidebarWidth: s.sidebarWidth,
        domHeightPct: s.domHeightPct,
      });
      return { tapeOnlyBigTrades: nextOnlyBig };
    }),
  toggleSettings: () => set((s) => ({ isSettingsOpen: !s.isSettingsOpen })),
  openIndicatorSettings: (activeIndicatorModal) =>
    set({ activeIndicatorModal }),
  setSidebarWidth: (width) =>
    set((s) => {
      const nextWidth = Math.max(240, Math.min(540, width));
      saveJson(LAYOUT_STORAGE_KEY, {
        showDomPanel: s.showDomPanel,
        showTapePanel: s.showTapePanel,
        tapeOnlyBigTrades: s.tapeOnlyBigTrades,
        sidebarWidth: nextWidth,
        domHeightPct: s.domHeightPct,
      });
      return { sidebarWidth: nextWidth };
    }),
  setDomHeightPct: (pct) =>
    set((s) => {
      const nextPct = Math.max(25, Math.min(78, pct));
      saveJson(LAYOUT_STORAGE_KEY, {
        showDomPanel: s.showDomPanel,
        showTapePanel: s.showTapePanel,
        tapeOnlyBigTrades: s.tapeOnlyBigTrades,
        sidebarWidth: s.sidebarWidth,
        domHeightPct: nextPct,
      });
      return { domHeightPct: nextPct };
    }),
  setDomVolumeThreshold: (rawSymbol, thresholdUsd) =>
    set((s) => {
      const symbol = rawSymbol.toUpperCase();
      const safeThreshold = Math.max(
        0,
        Number.isFinite(thresholdUsd) ? thresholdUsd : 0,
      );
      const nextMap = {
        ...s.domVolumeThresholdBySymbol,
        [symbol]: safeThreshold,
      };
      saveJson(DOM_THRESHOLD_STORAGE_KEY, nextMap);
      return { domVolumeThresholdBySymbol: nextMap };
    }),

  addIndicator: (id) => {
    const newInst = createDefaultInstance(id, get().symbol);
    set((s) => {
      const next = [...s.indicators, newInst];
      saveJson(INDICATORS_STORAGE_KEY, next);
      return {
        indicators: next,
        footprint:
          (newInst.footprint as ExtendedFootprintSettings) ?? s.footprint,
        bigTrades: newInst.bigTrades ?? s.bigTrades,
      };
    });
    return newInst.instanceId;
  },

  removeIndicator: (instanceId) =>
    set((s) => {
      const next = s.indicators.filter((ind) => ind.instanceId !== instanceId);
      saveJson(INDICATORS_STORAGE_KEY, next);
      return {
        indicators: next,
        activeIndicatorModal:
          s.activeIndicatorModal === instanceId ? null : s.activeIndicatorModal,
      };
    }),

  toggleIndicatorVisibility: (instanceId) =>
    set((s) => {
      const next = s.indicators.map((ind) =>
        ind.instanceId === instanceId ? { ...ind, visible: !ind.visible } : ind,
      );
      saveJson(INDICATORS_STORAGE_KEY, next);
      return { indicators: next };
    }),

  updateIndicatorInstance: (instanceId, payload) =>
    set((s) => {
      let nextFp = s.footprint;
      let nextBt = s.bigTrades;
      let nextTickMap = s.tickSizeBySymbol;

      const nextIndicators = s.indicators.map((ind) => {
        if (ind.instanceId !== instanceId) return ind;

        if (ind.id === "footprint" && payload.footprint) {
          const updatedFp: ExtendedFootprintSettings = {
            ...(ind.footprint ?? s.footprint),
            ...payload.footprint,
          };
          nextFp = updatedFp;
          if (payload.footprint.tickSize !== undefined) {
            nextTickMap = {
              ...s.tickSizeBySymbol,
              [s.symbol]: payload.footprint.tickSize,
            };
          }
          return {
            ...ind,
            footprint: updatedFp,
            name: formatIndicatorInstanceName({
              id: "footprint",
              footprint: updatedFp,
            }),
          };
        }

        if (ind.id === "footprint_table" && payload.footprintTable) {
          const updatedFt: FootprintTableSettings = {
            ...(ind.footprintTable ?? DEFAULT_FOOTPRINT_TABLE_SETTINGS),
            ...payload.footprintTable,
          };
          return {
            ...ind,
            footprintTable: updatedFt,
          };
        }

        if (ind.id === "big_trades" && payload.bigTrades) {
          const updatedBt: BigTradesSettings = {
            ...(ind.bigTrades ?? s.bigTrades),
            ...payload.bigTrades,
          };
          nextBt = updatedBt;
          return {
            ...ind,
            bigTrades: updatedBt,
            name: formatIndicatorInstanceName({
              id: "big_trades",
              bigTrades: updatedBt,
            }),
          };
        }

        if (ind.id === "absorption" && payload.absorption) {
          const updatedAbs: AbsorptionSettings = {
            ...(ind.absorption ?? DEFAULT_ABSORPTION_SETTINGS),
            ...payload.absorption,
          };
          return {
            ...ind,
            absorption: updatedAbs,
            name: formatIndicatorInstanceName({
              id: "absorption",
              absorption: updatedAbs,
            }),
          };
        }

        if (ind.id === "delta_exhaustion" && payload.deltaExhaustion) {
          const updatedDe: DeltaExhaustionSettings = {
            ...(ind.deltaExhaustion ?? DEFAULT_DELTA_EXHAUSTION_SETTINGS),
            ...payload.deltaExhaustion,
          };
          return {
            ...ind,
            deltaExhaustion: updatedDe,
            name: formatIndicatorInstanceName({
              id: "delta_exhaustion",
              deltaExhaustion: updatedDe,
            }),
          };
        }

        if (ind.id === "volume_profile" && payload.volumeProfile) {
          const baseTick = getSymbolBaseTick(s.symbol);
          const prevVp = ind.volumeProfile ?? DEFAULT_VOLUME_PROFILE_SETTINGS;
          let nextTicksPerRow =
            payload.volumeProfile.ticksPerRow ??
            prevVp.ticksPerRow ??
            getDefaultVpTicksPerRow(s.symbol);
          if (
            payload.volumeProfile.ticksPerRow === undefined &&
            payload.volumeProfile.tickSize !== undefined
          ) {
            nextTicksPerRow = Math.max(
              1,
              Math.round(payload.volumeProfile.tickSize / baseTick),
            );
          }
          nextTicksPerRow = Math.max(1, Math.round(nextTicksPerRow));
          const nextTickSize = Number(
            (baseTick * nextTicksPerRow).toPrecision(6),
          );
          const updatedVp: VolumeProfileSettings = {
            ...prevVp,
            ...payload.volumeProfile,
            ticksPerRow: nextTicksPerRow,
            tickSize: nextTickSize,
          };
          return {
            ...ind,
            volumeProfile: updatedVp,
            name: formatIndicatorInstanceName({
              id: "volume_profile",
              volumeProfile: updatedVp,
            }),
          };
        }

        if (ind.id === "vwap" && payload.vwap) {
          const updatedVw: VwapSettings = {
            ...(ind.vwap ?? DEFAULT_VWAP_SETTINGS),
            ...payload.vwap,
          };
          return {
            ...ind,
            vwap: updatedVw,
            name: formatIndicatorInstanceName({
              id: "vwap",
              vwap: updatedVw,
            }),
          };
        }

        if (ind.id === "delta" && payload.delta) {
          const updatedDelta: DeltaSettings = {
            ...(ind.delta ?? DEFAULT_DELTA_SETTINGS),
            ...payload.delta,
          };
          return {
            ...ind,
            delta: updatedDelta,
          };
        }

        if (ind.id === "open_interest" && payload.openInterest) {
          const updatedOi: OpenInterestSettings = {
            ...(ind.openInterest ?? DEFAULT_OPEN_INTEREST_SETTINGS),
            ...payload.openInterest,
          };
          return {
            ...ind,
            openInterest: updatedOi,
            name: formatIndicatorInstanceName({
              id: "open_interest",
              openInterest: updatedOi,
            }),
          };
        }

        if (ind.id === "liquidations" && payload.liquidations) {
          const updatedLiq: LiquidationsSettings = {
            ...(ind.liquidations ?? DEFAULT_LIQUIDATIONS_SETTINGS),
            ...payload.liquidations,
          };
          return {
            ...ind,
            liquidations: updatedLiq,
            name: formatIndicatorInstanceName({
              id: "liquidations",
              liquidations: updatedLiq,
            }),
          };
        }

        if (ind.id === "liquidity_heatmap" && payload.liquidityHeatmap) {
          const updatedLh: LiquidityHeatmapSettings = {
            ...(ind.liquidityHeatmap ?? DEFAULT_LIQUIDITY_HEATMAP_SETTINGS),
            ...payload.liquidityHeatmap,
          };
          return {
            ...ind,
            liquidityHeatmap: updatedLh,
            name: formatIndicatorInstanceName({
              id: "liquidity_heatmap",
              liquidityHeatmap: updatedLh,
            }),
          };
        }

        return ind;
      });

      let nextBtMap = s.bigTradesBySymbol;
      if (nextBt !== s.bigTrades) {
        nextBtMap = {
          ...s.bigTradesBySymbol,
          [s.symbol]: {
            filterMin: nextBt.filterMin,
            filterMax: nextBt.filterMax,
            inputMode: nextBt.inputMode,
          },
        };
        saveJson(BIG_TRADES_MAP_STORAGE_KEY, nextBtMap);
      }

      saveJson(INDICATORS_STORAGE_KEY, nextIndicators);
      saveJson(FOOTPRINT_STORAGE_KEY, nextFp);
      saveJson(BIG_TRADES_STORAGE_KEY, nextBt);
      if (nextTickMap !== s.tickSizeBySymbol) {
        saveJson(TICK_MAP_STORAGE_KEY, nextTickMap);
      }

      return {
        indicators: nextIndicators,
        footprint: nextFp,
        bigTrades: nextBt,
        bigTradesBySymbol: nextBtMap,
        tickSizeBySymbol: nextTickMap,
      };
    }),

  replaceIndicatorInstance: (instanceId, snapshot) =>
    set((s) => {
      let nextFp = s.footprint;
      let nextBt = s.bigTrades;

      const nextIndicators = s.indicators.map((ind) => {
        if (ind.instanceId !== instanceId) return ind;
        if (snapshot.footprint)
          nextFp = snapshot.footprint as ExtendedFootprintSettings;
        if (snapshot.bigTrades) nextBt = snapshot.bigTrades;
        return snapshot;
      });

      saveJson(INDICATORS_STORAGE_KEY, nextIndicators);
      saveJson(FOOTPRINT_STORAGE_KEY, nextFp);
      saveJson(BIG_TRADES_STORAGE_KEY, nextBt);

      return {
        indicators: nextIndicators,
        footprint: nextFp,
        bigTrades: nextBt,
      };
    }),

  resetIndicatorInstance: (instanceId) =>
    set((s) => {
      let nextFp = s.footprint;
      let nextBt = s.bigTrades;

      const nextIndicators = s.indicators.map((ind) => {
        if (ind.instanceId !== instanceId) return ind;
        const fresh = createDefaultInstance(ind.id, s.symbol);
        if (fresh.footprint)
          nextFp = fresh.footprint as ExtendedFootprintSettings;
        if (fresh.bigTrades) nextBt = fresh.bigTrades;
        return {
          ...fresh,
          instanceId: ind.instanceId,
          visible: ind.visible,
        };
      });

      saveJson(INDICATORS_STORAGE_KEY, nextIndicators);
      saveJson(FOOTPRINT_STORAGE_KEY, nextFp);
      saveJson(BIG_TRADES_STORAGE_KEY, nextBt);

      return {
        indicators: nextIndicators,
        footprint: nextFp,
        bigTrades: nextBt,
      };
    }),

  // Phase 4C: Workspace Snapshot & Indicator Presets
  requestChartSnapshot: (mode = "chart_only", action = "download") =>
    set((s) => ({
      snapshotMode: mode,
      snapshotAction: action,
      snapshotTrigger: s.snapshotTrigger + 1,
    })),

  saveIndicatorPreset: (rawName) => {
    const trimmed = rawName.trim() || "Custom Preset";
    const s = get();
    const cloned = cloneIndicatorInstances(s.indicators);
    const existingIdx = s.indicatorPresets.findIndex(
      (p) => p.name.toLowerCase() === trimmed.toLowerCase(),
    );

    const preset: IndicatorPreset = {
      id:
        existingIdx >= 0
          ? s.indicatorPresets[existingIdx].id
          : `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      createdAt: Date.now(),
      indicators: cloned,
    };

    const nextPresets =
      existingIdx >= 0
        ? s.indicatorPresets.map((p, idx) => (idx === existingIdx ? preset : p))
        : [...s.indicatorPresets, preset];

    saveJson(INDICATOR_PRESETS_STORAGE_KEY, nextPresets);
    set({ indicatorPresets: nextPresets });
    return preset;
  },

  applyIndicatorPreset: (presetId) =>
    set((s) => {
      const target = s.indicatorPresets.find((p) => p.id === presetId);
      if (!target) return s;

      const pairTick = s.tickSizeBySymbol[s.symbol];
      let nextFp = s.footprint;
      let nextBt = s.bigTrades;

      const nextIndicators = cloneIndicatorInstances(target.indicators).map(
        (ind, idx) => {
          const freshId = `${ind.id}-${Date.now()}-${idx}`;
          if (ind.id === "footprint" && ind.footprint) {
            const preservedTick = pairTick ?? ind.footprint.tickSize;
            const updatedFp: ExtendedFootprintSettings = {
              ...(ind.footprint as ExtendedFootprintSettings),
              tickSize: preservedTick,
            };
            nextFp = updatedFp;
            return {
              ...ind,
              instanceId: freshId,
              footprint: updatedFp,
              name: formatIndicatorInstanceName({
                id: "footprint",
                footprint: updatedFp,
              }),
            };
          }
          if (ind.id === "big_trades" && ind.bigTrades) {
            nextBt = ind.bigTrades;
          }
          return {
            ...ind,
            instanceId: freshId,
          };
        },
      );

      const nextBtMap = {
        ...s.bigTradesBySymbol,
        [s.symbol]: {
          filterMin: nextBt.filterMin,
          filterMax: nextBt.filterMax,
          inputMode: nextBt.inputMode,
        },
      };

      saveJson(INDICATORS_STORAGE_KEY, nextIndicators);
      saveJson(FOOTPRINT_STORAGE_KEY, nextFp);
      saveJson(BIG_TRADES_STORAGE_KEY, nextBt);
      saveJson(BIG_TRADES_MAP_STORAGE_KEY, nextBtMap);

      return {
        indicators: nextIndicators,
        footprint: nextFp,
        bigTrades: nextBt,
        bigTradesBySymbol: nextBtMap,
        activeIndicatorModal: null,
      };
    }),

  deleteIndicatorPreset: (presetId) =>
    set((s) => {
      const nextPresets = s.indicatorPresets.filter((p) => p.id !== presetId);
      saveJson(INDICATOR_PRESETS_STORAGE_KEY, nextPresets);
      return { indicatorPresets: nextPresets };
    }),

  saveDrawingPreset: (drawingId, rawName) => {
    const s = get();
    const list = s.drawingsBySymbol[s.symbol] ?? [];
    const target = list.find((d) => d.id === drawingId);
    if (!target) return null;

    const trimmed = rawName.trim() || "Custom Template";
    const existingIdx = s.drawingPresets.findIndex(
      (p) =>
        p.drawingType === target.type &&
        p.name.toLowerCase() === trimmed.toLowerCase(),
    );

    const preset: DrawingStylePreset = {
      id:
        existingIdx >= 0
          ? s.drawingPresets[existingIdx].id
          : `dpreset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      drawingType: target.type,
      createdAt: Date.now(),
      style: extractDrawingStyle(target),
    };

    const nextPresets =
      existingIdx >= 0
        ? s.drawingPresets.map((p, idx) => (idx === existingIdx ? preset : p))
        : [...s.drawingPresets, preset];

    saveJson(DRAWING_PRESETS_STORAGE_KEY, nextPresets);
    set({ drawingPresets: nextPresets });
    return preset;
  },

  applyDrawingPreset: (drawingId, presetId) =>
    set((s) => {
      const sym = s.symbol.toUpperCase();
      const existing = s.drawingsBySymbol[sym] ?? [];
      const target = existing.find((d) => d.id === drawingId);
      if (!target || target.locked) return s;

      const preset = s.drawingPresets.find(
        (p) => p.id === presetId && p.drawingType === target.type,
      );
      if (!preset) return s;

      const prevHist = s.drawingHistoryBySymbol[sym] ?? {
        past: [],
        future: [],
      };
      const appliedStyle: DrawingStyleValues = {
        ...preset.style,
        ...(preset.style.fibLevels
          ? { fibLevels: [...preset.style.fibLevels] }
          : {}),
      };

      const nextList = existing.map((d) =>
        d.id === drawingId ? { ...d, ...appliedStyle } : d,
      );
      const nextBySym = {
        ...s.drawingsBySymbol,
        [sym]: nextList,
      };

      saveJson(DRAWINGS_STORAGE_KEY, nextBySym);
      return {
        drawingsBySymbol: nextBySym,
        drawingHistoryBySymbol: {
          ...s.drawingHistoryBySymbol,
          [sym]: {
            past: [
              ...prevHist.past.slice(-(MAX_DRAWING_HISTORY - 1)),
              cloneDrawingList(existing),
            ],
            future: [],
          },
        },
      };
    }),

  deleteDrawingPreset: (presetId) =>
    set((s) => {
      const nextPresets = s.drawingPresets.filter((p) => p.id !== presetId);
      saveJson(DRAWING_PRESETS_STORAGE_KEY, nextPresets);
      return { drawingPresets: nextPresets };
    }),

  // ---------------------------------------------------------------
  // Theme actions — every mutation persists AND re-syncs CSS vars
  // ---------------------------------------------------------------
  updateTheme: (partial) =>
    set((s) => {
      const next = { ...s.theme, ...partial };
      saveJson(THEME_STORAGE_KEY, next);
      applyThemeCssVars(next);
      return { theme: next };
    }),

  replaceTheme: (next) => {
    saveJson(THEME_STORAGE_KEY, next);
    applyThemeCssVars(next);
    set({ theme: next });
  },

  setAsciiUiEnabled: (enabled) => {
    saveJson(ASCII_UI_STORAGE_KEY, enabled);
    set({ asciiUiEnabled: enabled });
  },

  toggleAsciiUi: () =>
    set((s) => {
      const next = !s.asciiUiEnabled;
      saveJson(ASCII_UI_STORAGE_KEY, next);
      return { asciiUiEnabled: next };
    }),

  updateFootprint: (partial) =>
    set((s) => {
      const next = { ...s.footprint, ...partial };
      const nextTickMap =
        partial.tickSize !== undefined
          ? { ...s.tickSizeBySymbol, [s.symbol]: partial.tickSize }
          : s.tickSizeBySymbol;
      const nextIndicators = s.indicators.map((ind) =>
        ind.id === "footprint"
          ? {
              ...ind,
              footprint: next,
              name: formatIndicatorInstanceName({
                id: "footprint",
                footprint: next,
              }),
            }
          : ind,
      );
      saveJson(INDICATORS_STORAGE_KEY, nextIndicators);
      saveJson(FOOTPRINT_STORAGE_KEY, next);
      if (partial.tickSize !== undefined) {
        saveJson(TICK_MAP_STORAGE_KEY, nextTickMap);
      }
      return {
        indicators: nextIndicators,
        footprint: next,
        tickSizeBySymbol: nextTickMap,
      };
    }),
  replaceFootprint: (next) => {
    saveJson(FOOTPRINT_STORAGE_KEY, next);
    set({ footprint: next });
  },

  updateBigTrades: (partial) =>
    set((s) => {
      const next = { ...s.bigTrades, ...partial };
      const nextIndicators = s.indicators.map((ind) =>
        ind.id === "big_trades"
          ? {
              ...ind,
              bigTrades: next,
              name: formatIndicatorInstanceName({
                id: "big_trades",
                bigTrades: next,
              }),
            }
          : ind,
      );
      saveJson(INDICATORS_STORAGE_KEY, nextIndicators);
      saveJson(BIG_TRADES_STORAGE_KEY, next);
      return { indicators: nextIndicators, bigTrades: next };
    }),
  replaceBigTrades: (next) => {
    saveJson(BIG_TRADES_STORAGE_KEY, next);
    set({ bigTrades: next });
  },

  addSavedColor: (color) =>
    set((s) => {
      const normalized = color.toLowerCase();
      if (s.savedColors.includes(normalized)) return s;
      const next = [...s.savedColors, normalized].slice(-16);
      saveJson(SAVED_COLORS_KEY, next);
      return { savedColors: next };
    }),

  resetAllSettings: () => {
    saveJson(THEME_STORAGE_KEY, DEFAULT_CHART_THEME);
    saveJson(ASCII_UI_STORAGE_KEY, false);
    saveJson(FOOTPRINT_STORAGE_KEY, DEFAULT_FOOTPRINT_SETTINGS);
    saveJson(BIG_TRADES_STORAGE_KEY, DEFAULT_BIG_TRADES_SETTINGS);
    saveJson(INDICATORS_STORAGE_KEY, DEFAULT_ACTIVE_INDICATORS);
    applyThemeCssVars(DEFAULT_CHART_THEME);
    set({
      theme: DEFAULT_CHART_THEME,
      asciiUiEnabled: false,
      footprint: DEFAULT_FOOTPRINT_SETTINGS,
      bigTrades: DEFAULT_BIG_TRADES_SETTINGS,
      indicators: DEFAULT_ACTIVE_INDICATORS,
    });
  },

  setActiveTool: (activeTool) =>
    set({
      activeTool,
      isAlertMode: false,
      selectedDrawingId: activeTool === "cursor" ? undefined : null,
    }),
  toggleMagnet: () => set((s) => ({ magnetEnabled: !s.magnetEnabled })),
  toggleStayInDrawingMode: () =>
    set((s) => ({ stayInDrawingMode: !s.stayInDrawingMode })),
  toggleHideAllDrawings: () =>
    set((s) => ({ hideAllDrawings: !s.hideAllDrawings })),
  toggleLockAllDrawings: () =>
    set((s) => ({ lockAllDrawings: !s.lockAllDrawings })),
  selectDrawing: (selectedDrawingId) =>
    set((s) => ({
      selectedDrawingId,
      selectedAlertId: selectedDrawingId ? null : s.selectedAlertId,
    })),
  pushDrawingSnapshot: (rawSym) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const current = cloneDrawingList(s.drawingsBySymbol[sym] ?? []);
      const prevHist = s.drawingHistoryBySymbol[sym] ?? {
        past: [],
        future: [],
      };
      return {
        drawingHistoryBySymbol: {
          ...s.drawingHistoryBySymbol,
          [sym]: {
            past: [...prevHist.past.slice(-(MAX_DRAWING_HISTORY - 1)), current],
            future: [],
          },
        },
      };
    }),

  addDrawing: (drawing) =>
    set((s) => {
      const sym = drawing.symbol.toUpperCase();
      const existing = s.drawingsBySymbol[sym] ?? [];
      const prevHist = s.drawingHistoryBySymbol[sym] ?? {
        past: [],
        future: [],
      };
      const nextBySym = {
        ...s.drawingsBySymbol,
        [sym]: [...existing, drawing],
      };
      saveJson(DRAWINGS_STORAGE_KEY, nextBySym);
      return {
        drawingsBySymbol: nextBySym,
        drawingHistoryBySymbol: {
          ...s.drawingHistoryBySymbol,
          [sym]: {
            past: [
              ...prevHist.past.slice(-(MAX_DRAWING_HISTORY - 1)),
              cloneDrawingList(existing),
            ],
            future: [],
          },
        },
        selectedDrawingId: drawing.id,
        activeTool: s.stayInDrawingMode ? s.activeTool : "cursor",
      };
    }),

  updateDrawing: (rawSym, id, partial) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const existing = s.drawingsBySymbol[sym] ?? [];
      const nextList = existing.map((d) =>
        d.id === id ? { ...d, ...partial } : d,
      );
      const nextBySym = {
        ...s.drawingsBySymbol,
        [sym]: nextList,
      };
      saveJson(DRAWINGS_STORAGE_KEY, nextBySym);
      return { drawingsBySymbol: nextBySym };
    }),

  removeDrawing: (rawSym, id) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const existing = s.drawingsBySymbol[sym] ?? [];
      if (!existing.some((d) => d.id === id)) return s;
      const prevHist = s.drawingHistoryBySymbol[sym] ?? {
        past: [],
        future: [],
      };
      const nextList = existing.filter((d) => d.id !== id);
      const nextBySym = {
        ...s.drawingsBySymbol,
        [sym]: nextList,
      };
      saveJson(DRAWINGS_STORAGE_KEY, nextBySym);
      return {
        drawingsBySymbol: nextBySym,
        drawingHistoryBySymbol: {
          ...s.drawingHistoryBySymbol,
          [sym]: {
            past: [
              ...prevHist.past.slice(-(MAX_DRAWING_HISTORY - 1)),
              cloneDrawingList(existing),
            ],
            future: [],
          },
        },
        selectedDrawingId:
          s.selectedDrawingId === id ? null : s.selectedDrawingId,
      };
    }),

  clearDrawingsForSymbol: (rawSym) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const existing = s.drawingsBySymbol[sym] ?? [];
      if (existing.length === 0) return s;
      const prevHist = s.drawingHistoryBySymbol[sym] ?? {
        past: [],
        future: [],
      };
      const nextBySym = {
        ...s.drawingsBySymbol,
        [sym]: [],
      };
      saveJson(DRAWINGS_STORAGE_KEY, nextBySym);
      return {
        drawingsBySymbol: nextBySym,
        drawingHistoryBySymbol: {
          ...s.drawingHistoryBySymbol,
          [sym]: {
            past: [
              ...prevHist.past.slice(-(MAX_DRAWING_HISTORY - 1)),
              cloneDrawingList(existing),
            ],
            future: [],
          },
        },
        selectedDrawingId: null,
      };
    }),

  cloneDrawing: (rawSym, id, priceOffset = 0) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const existing = s.drawingsBySymbol[sym] ?? [];
      const source = existing.find((d) => d.id === id);
      if (!source) return s;

      const prevHist = s.drawingHistoryBySymbol[sym] ?? {
        past: [],
        future: [],
      };
      const cloned: DrawingObject = {
        ...source,
        id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        locked: false,
        points: source.points.map((p) => ({
          time: p.time,
          price: p.price + priceOffset,
        })),
        fibLevels: source.fibLevels ? [...source.fibLevels] : undefined,
        stopPrice:
          source.stopPrice !== undefined
            ? source.stopPrice + priceOffset
            : undefined,
        targetPrice:
          source.targetPrice !== undefined
            ? source.targetPrice + priceOffset
            : undefined,
      };

      const nextBySym = {
        ...s.drawingsBySymbol,
        [sym]: [...existing, cloned],
      };
      saveJson(DRAWINGS_STORAGE_KEY, nextBySym);
      return {
        drawingsBySymbol: nextBySym,
        drawingHistoryBySymbol: {
          ...s.drawingHistoryBySymbol,
          [sym]: {
            past: [
              ...prevHist.past.slice(-(MAX_DRAWING_HISTORY - 1)),
              cloneDrawingList(existing),
            ],
            future: [],
          },
        },
        selectedDrawingId: cloned.id,
      };
    }),

  undoDrawing: (rawSym) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const hist = s.drawingHistoryBySymbol[sym];
      if (!hist || hist.past.length === 0) return s;

      const current = cloneDrawingList(s.drawingsBySymbol[sym] ?? []);
      const previous = cloneDrawingList(hist.past[hist.past.length - 1]);
      const nextPast = hist.past.slice(0, -1);
      const nextFuture = [
        ...hist.future.slice(-(MAX_DRAWING_HISTORY - 1)),
        current,
      ];

      const nextBySym = {
        ...s.drawingsBySymbol,
        [sym]: previous,
      };
      saveJson(DRAWINGS_STORAGE_KEY, nextBySym);
      return {
        drawingsBySymbol: nextBySym,
        drawingHistoryBySymbol: {
          ...s.drawingHistoryBySymbol,
          [sym]: { past: nextPast, future: nextFuture },
        },
        selectedDrawingId: previous.some((d) => d.id === s.selectedDrawingId)
          ? s.selectedDrawingId
          : null,
      };
    }),

  redoDrawing: (rawSym) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const hist = s.drawingHistoryBySymbol[sym];
      if (!hist || hist.future.length === 0) return s;

      const current = cloneDrawingList(s.drawingsBySymbol[sym] ?? []);
      const nextState = cloneDrawingList(hist.future[hist.future.length - 1]);
      const nextFuture = hist.future.slice(0, -1);
      const nextPast = [
        ...hist.past.slice(-(MAX_DRAWING_HISTORY - 1)),
        current,
      ];

      const nextBySym = {
        ...s.drawingsBySymbol,
        [sym]: nextState,
      };
      saveJson(DRAWINGS_STORAGE_KEY, nextBySym);
      return {
        drawingsBySymbol: nextBySym,
        drawingHistoryBySymbol: {
          ...s.drawingHistoryBySymbol,
          [sym]: { past: nextPast, future: nextFuture },
        },
        selectedDrawingId: nextState.some((d) => d.id === s.selectedDrawingId)
          ? s.selectedDrawingId
          : null,
      };
    }),

  setAlertMode: (isAlertMode) =>
    set((s) => ({
      isAlertMode,
      activeTool: isAlertMode ? "cursor" : s.activeTool,
      selectedAlertId: isAlertMode ? null : s.selectedAlertId,
    })),

  toggleAlertMode: () =>
    set((s) => {
      const next = !s.isAlertMode;
      return {
        isAlertMode: next,
        activeTool: next ? "cursor" : s.activeTool,
        selectedAlertId: next ? null : s.selectedAlertId,
      };
    }),

  setSelectedAlertId: (id) =>
    set((s) => ({
      selectedAlertId: id,
      selectedDrawingId: id ? null : s.selectedDrawingId,
    })),

  addPriceAlert: (rawSym, price, note) => {
    const sym = rawSym.toUpperCase();
    const alert: PriceAlert = {
      id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      symbol: sym,
      price,
      note,
      triggerMode: "once",
      triggered: false,
      createdAt: Date.now(),
    };
    set((s) => {
      const existing = s.priceAlertsBySymbol[sym] ?? [];
      const nextBySym = {
        ...s.priceAlertsBySymbol,
        [sym]: [...existing, alert],
      };
      saveJson(PRICE_ALERTS_STORAGE_KEY, nextBySym);
      return {
        priceAlertsBySymbol: nextBySym,
        isAlertMode: false,
        selectedAlertId: alert.id,
        selectedDrawingId: null,
      };
    });
    return alert;
  },

  updatePriceAlertPrice: (rawSym, id, price) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const existing = s.priceAlertsBySymbol[sym] ?? [];
      const nextBySym = {
        ...s.priceAlertsBySymbol,
        [sym]: existing.map((a) =>
          a.id === id
            ? { ...a, price, triggered: false, triggeredAt: undefined }
            : a,
        ),
      };
      saveJson(PRICE_ALERTS_STORAGE_KEY, nextBySym);
      return { priceAlertsBySymbol: nextBySym };
    }),

  togglePriceAlertTriggerMode: (rawSym, id) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const existing = s.priceAlertsBySymbol[sym] ?? [];
      const nextBySym = {
        ...s.priceAlertsBySymbol,
        [sym]: existing.map((a) => {
          if (a.id !== id) return a;
          const nextMode: "once" | "repeat" =
            (a.triggerMode ?? "once") === "once" ? "repeat" : "once";
          return {
            ...a,
            triggerMode: nextMode,
            triggered: nextMode === "repeat" ? false : a.triggered,
          };
        }),
      };
      saveJson(PRICE_ALERTS_STORAGE_KEY, nextBySym);
      return { priceAlertsBySymbol: nextBySym };
    }),

  markPriceAlertTriggered: (rawSym, id) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const existing = s.priceAlertsBySymbol[sym] ?? [];
      const nextBySym = {
        ...s.priceAlertsBySymbol,
        [sym]: existing.map((a) => {
          if (a.id !== id) return a;
          const isRepeat = (a.triggerMode ?? "once") === "repeat";
          return {
            ...a,
            triggered: !isRepeat,
            triggeredAt: Date.now(),
          };
        }),
      };
      saveJson(PRICE_ALERTS_STORAGE_KEY, nextBySym);
      return { priceAlertsBySymbol: nextBySym };
    }),

  resetPriceAlert: (rawSym, id) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const existing = s.priceAlertsBySymbol[sym] ?? [];
      const nextBySym = {
        ...s.priceAlertsBySymbol,
        [sym]: existing.map((a) =>
          a.id === id ? { ...a, triggered: false, triggeredAt: undefined } : a,
        ),
      };
      saveJson(PRICE_ALERTS_STORAGE_KEY, nextBySym);
      return { priceAlertsBySymbol: nextBySym };
    }),

  removePriceAlert: (rawSym, id) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const existing = s.priceAlertsBySymbol[sym] ?? [];
      const nextBySym = {
        ...s.priceAlertsBySymbol,
        [sym]: existing.filter((a) => a.id !== id),
      };
      saveJson(PRICE_ALERTS_STORAGE_KEY, nextBySym);
      return {
        priceAlertsBySymbol: nextBySym,
        selectedAlertId: s.selectedAlertId === id ? null : s.selectedAlertId,
      };
    }),

  clearPriceAlertsForSymbol: (rawSym) =>
    set((s) => {
      const sym = rawSym.toUpperCase();
      const nextBySym = {
        ...s.priceAlertsBySymbol,
        [sym]: [],
      };
      saveJson(PRICE_ALERTS_STORAGE_KEY, nextBySym);
      return {
        priceAlertsBySymbol: nextBySym,
        selectedAlertId: null,
      };
    }),
}));
