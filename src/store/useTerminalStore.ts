import { create } from "zustand";
import type {
  BigTradesSettings,
  ChartThemeSettings,
  ConnectionStatus,
  FootprintSettings,
  IndicatorId,
  IndicatorInstance,
  PairSymbol,
  Timeframe,
} from "../types/market";

export const DEFAULT_TICK_SIZE: Record<PairSymbol, number> = {
  BTCUSDT: 25,
  ETHUSDT: 2,
  SOLUSDT: 0.2,
};

export const DEFAULT_BIG_TRADE_MIN: Record<PairSymbol, number> = {
  BTCUSDT: 1.5,
  ETHUSDT: 20,
  SOLUSDT: 250,
};

const THEME_STORAGE_KEY = "tsh-chart-settings-v4";
const FOOTPRINT_STORAGE_KEY = "tsh-chart-footprint-v4";
const BIG_TRADES_STORAGE_KEY = "tsh-chart-bigtrades-v4";
const INDICATORS_STORAGE_KEY = "tsh-chart-indicators-v4";
const SAVED_COLORS_KEY = "tsh-chart-saved-colors-v1";

export const ALL_INDICATOR_CATALOG: Array<{
  id: IndicatorId;
  name: string;
  description: string;
}> = [
  {
    id: "footprint",
    name: "Footprint Cluster",
    description:
      "Bid × Ask volume profile, POC & diagonal imbalance inside candles",
  },
  {
    id: "big_trades",
    name: "Big Trades",
    description:
      "Large aggressive order bubbles & liquidity zones (DeepCharts style)",
  },
  {
    id: "delta",
    name: "Volume Delta",
    description: "Net buying vs selling pressure histogram at bottom pane",
  },
];

const DEFAULT_ACTIVE_INDICATORS: IndicatorInstance[] = [
  { id: "footprint", name: "Footprint Cluster", visible: true },
  { id: "big_trades", name: "Big Trades", visible: true },
  { id: "delta", name: "Volume Delta", visible: true },
];

export const DEFAULT_CHART_THEME: ChartThemeSettings = {
  upColor: "#00e600",
  downColor: "#7e22ce",
  showBorders: false,
  borderUpColor: "#00e600",
  borderDownColor: "#7e22ce",
  showWicks: true,
  wickUpColor: "#71717a",
  wickDownColor: "#71717a",

  noOverlappingLabels: true,
  showLastPriceLine: true,
  priceLineColor: "#9333ea",
  priceLineLength: "full",
  priceLineStyle: "dotted",
  showBidAskLines: true,
  bidLineColor: "#00e600",
  askLineColor: "#7e22ce",
  showCountdown: true,

  background: "#000000",
  showVertGrid: false,
  showHorzGrid: false,
  gridColor: "#12151c",
  crosshairColor: "#4b5563",

  uiSurface: "#131722",
  uiElevated: "#1e222d",
  uiBorder: "#2a2e39",
  uiAccent: "#2962ff",
};

export const DEFAULT_FOOTPRINT_SETTINGS: FootprintSettings = {
  tickSize: DEFAULT_TICK_SIZE.BTCUSDT,
  position: "overlay",
  displayMode: "bid_ask",
  barStyle: "histogram",
  showNumbers: true,
  showPoc: true,
  pocColor: "#facc15",
  showImbalance: true,
  imbalanceRatio: 3,
  buyImbalanceColor: "#4ade80",
  sellImbalanceColor: "#e879f9",
  buyColor: "#00e600",
  sellColor: "#7e22ce",
  textColor: "#f4f4f5",
  showSummary: true,
};

export const DEFAULT_BIG_TRADES_SETTINGS: BigTradesSettings = {
  inputMode: "base",
  filterMin: DEFAULT_BIG_TRADE_MIN.BTCUSDT,
  filterMax: 0,

  marker: "circle",
  hollowFill: false,
  showText: true,
  stdDev: 2.5,
  minSize: 7,
  maxSize: 34,
  minOpacity: 18,
  maxOpacity: 48,
  askColor: "#00e600",
  bidColor: "#7e22ce",
  plotTextOnlyInside: true,
  textColor: "#ffffff",

  enableZones: true,
  biggestOnly: false,
  zoneAskColor: "#00e600",
  zoneBidColor: "#7e22ce",
  zoneOpacity: 24,
  zoneBars: 10,
};

const DEFAULT_SAVED_COLORS = [
  "#00e600",
  "#7e22ce",
  "#2962ff",
  "#089981",
  "#f23645",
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

interface TerminalState {
  symbol: PairSymbol;
  timeframe: Timeframe;
  connectionStatus: ConnectionStatus;
  isSidebarOpen: boolean;
  isSettingsOpen: boolean;
  activeIndicatorModal: IndicatorId | null;
  sidebarWidth: number;
  domHeightPct: number;

  indicators: IndicatorInstance[];
  theme: ChartThemeSettings;
  footprint: FootprintSettings;
  bigTrades: BigTradesSettings;
  savedColors: string[];

  setSymbol: (symbol: PairSymbol) => void;
  setTimeframe: (timeframe: Timeframe) => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  toggleSidebar: () => void;
  toggleSettings: () => void;
  openIndicatorSettings: (id: IndicatorId | null) => void;
  setSidebarWidth: (width: number) => void;
  setDomHeightPct: (pct: number) => void;

  addIndicator: (id: IndicatorId) => void;
  removeIndicator: (id: IndicatorId) => void;
  toggleIndicatorVisibility: (id: IndicatorId) => void;

  updateTheme: (partial: Partial<ChartThemeSettings>) => void;
  replaceTheme: (next: ChartThemeSettings) => void;
  updateFootprint: (partial: Partial<FootprintSettings>) => void;
  replaceFootprint: (next: FootprintSettings) => void;
  updateBigTrades: (partial: Partial<BigTradesSettings>) => void;
  replaceBigTrades: (next: BigTradesSettings) => void;
  addSavedColor: (color: string) => void;
  resetAllSettings: () => void;
}

export const useTerminalStore = create<TerminalState>((set) => ({
  symbol: "BTCUSDT",
  timeframe: "5m",
  connectionStatus: "connecting",
  isSidebarOpen: true,
  isSettingsOpen: false,
  activeIndicatorModal: null,
  sidebarWidth: 320,
  domHeightPct: 54,

  indicators: loadJson(INDICATORS_STORAGE_KEY, DEFAULT_ACTIVE_INDICATORS),
  theme: loadJson(THEME_STORAGE_KEY, DEFAULT_CHART_THEME),
  footprint: loadJson(FOOTPRINT_STORAGE_KEY, DEFAULT_FOOTPRINT_SETTINGS),
  bigTrades: loadJson(BIG_TRADES_STORAGE_KEY, DEFAULT_BIG_TRADES_SETTINGS),
  savedColors: loadJson(SAVED_COLORS_KEY, DEFAULT_SAVED_COLORS),

  setSymbol: (symbol) =>
    set((s) => {
      const nextFp = { ...s.footprint, tickSize: DEFAULT_TICK_SIZE[symbol] };
      const nextBt =
        s.bigTrades.inputMode === "base"
          ? { ...s.bigTrades, filterMin: DEFAULT_BIG_TRADE_MIN[symbol] }
          : s.bigTrades;
      saveJson(FOOTPRINT_STORAGE_KEY, nextFp);
      saveJson(BIG_TRADES_STORAGE_KEY, nextBt);
      return { symbol, footprint: nextFp, bigTrades: nextBt };
    }),
  setTimeframe: (timeframe) => set({ timeframe }),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  toggleSidebar: () => set((s) => ({ isSidebarOpen: !s.isSidebarOpen })),
  toggleSettings: () => set((s) => ({ isSettingsOpen: !s.isSettingsOpen })),
  openIndicatorSettings: (activeIndicatorModal) =>
    set({ activeIndicatorModal }),
  setSidebarWidth: (width) =>
    set({ sidebarWidth: Math.max(240, Math.min(540, width)) }),
  setDomHeightPct: (pct) =>
    set({ domHeightPct: Math.max(25, Math.min(78, pct)) }),

  addIndicator: (id) =>
    set((s) => {
      if (s.indicators.some((ind) => ind.id === id)) return s;
      const meta = ALL_INDICATOR_CATALOG.find((c) => c.id === id);
      if (!meta) return s;
      const next = [...s.indicators, { id, name: meta.name, visible: true }];
      saveJson(INDICATORS_STORAGE_KEY, next);
      return { indicators: next };
    }),

  removeIndicator: (id) =>
    set((s) => {
      const next = s.indicators.filter((ind) => ind.id !== id);
      saveJson(INDICATORS_STORAGE_KEY, next);
      return {
        indicators: next,
        activeIndicatorModal:
          s.activeIndicatorModal === id ? null : s.activeIndicatorModal,
      };
    }),

  toggleIndicatorVisibility: (id) =>
    set((s) => {
      const next = s.indicators.map((ind) =>
        ind.id === id ? { ...ind, visible: !ind.visible } : ind,
      );
      saveJson(INDICATORS_STORAGE_KEY, next);
      return { indicators: next };
    }),

  updateTheme: (partial) =>
    set((s) => {
      const next = { ...s.theme, ...partial };
      saveJson(THEME_STORAGE_KEY, next);
      return { theme: next };
    }),
  replaceTheme: (next) => {
    saveJson(THEME_STORAGE_KEY, next);
    set({ theme: next });
  },

  updateFootprint: (partial) =>
    set((s) => {
      const next = { ...s.footprint, ...partial };
      saveJson(FOOTPRINT_STORAGE_KEY, next);
      return { footprint: next };
    }),
  replaceFootprint: (next) => {
    saveJson(FOOTPRINT_STORAGE_KEY, next);
    set({ footprint: next });
  },

  updateBigTrades: (partial) =>
    set((s) => {
      const next = { ...s.bigTrades, ...partial };
      saveJson(BIG_TRADES_STORAGE_KEY, next);
      return { bigTrades: next };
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
    saveJson(FOOTPRINT_STORAGE_KEY, DEFAULT_FOOTPRINT_SETTINGS);
    saveJson(BIG_TRADES_STORAGE_KEY, DEFAULT_BIG_TRADES_SETTINGS);
    saveJson(INDICATORS_STORAGE_KEY, DEFAULT_ACTIVE_INDICATORS);
    set({
      theme: DEFAULT_CHART_THEME,
      footprint: DEFAULT_FOOTPRINT_SETTINGS,
      bigTrades: DEFAULT_BIG_TRADES_SETTINGS,
      indicators: DEFAULT_ACTIVE_INDICATORS,
    });
  },
}));
