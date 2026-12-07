import { create } from "zustand";
import type {
  ChartThemeSettings,
  ConnectionStatus,
  FootprintSettings,
  PairSymbol,
  Timeframe,
} from "../types/market";

const DEFAULT_TICK_SIZE: Record<PairSymbol, number> = {
  BTCUSDT: 25,
  ETHUSDT: 2,
  SOLUSDT: 0.2,
};

const THEME_STORAGE_KEY = "tsh-chart-settings-v3";
const FOOTPRINT_STORAGE_KEY = "tsh-chart-footprint-v1";
const SAVED_COLORS_KEY = "tsh-chart-saved-colors-v1";

export const DEFAULT_CHART_THEME: ChartThemeSettings = {
  // Symbol / Candles
  upColor: "#00e600",
  downColor: "#7e22ce",
  showBorders: false,
  borderUpColor: "#00e600",
  borderDownColor: "#7e22ce",
  showWicks: true,
  wickUpColor: "#71717a",
  wickDownColor: "#71717a",

  // Scales & Lines
  noOverlappingLabels: true,
  showLastPriceLine: true,
  priceLineColor: "#9333ea",
  priceLineLength: "full",
  priceLineStyle: "dotted",
  showBidAskLines: true,
  bidLineColor: "#00e600",
  askLineColor: "#7e22ce",
  showCountdown: true,

  // Canvas
  background: "#000000",
  showVertGrid: false,
  showHorzGrid: false,
  gridColor: "#12151c",
  crosshairColor: "#4b5563",

  // Overall UI Theme
  uiSurface: "#131722",
  uiElevated: "#1e222d",
  uiBorder: "#2a2e39",
  uiAccent: "#2962ff",
};

export const DEFAULT_FOOTPRINT_SETTINGS: FootprintSettings = {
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
  tickSize: number;
  bigTradeThreshold: number;
  showFootprint: boolean;
  showDeltaHistogram: boolean;
  connectionStatus: ConnectionStatus;
  isSidebarOpen: boolean;
  isSettingsOpen: boolean;
  sidebarWidth: number;
  domHeightPct: number;
  theme: ChartThemeSettings;
  footprint: FootprintSettings;
  savedColors: string[];

  setSymbol: (symbol: PairSymbol) => void;
  setTimeframe: (timeframe: Timeframe) => void;
  setTickSize: (tickSize: number) => void;
  setBigTradeThreshold: (amount: number) => void;
  toggleFootprint: () => void;
  toggleDeltaHistogram: () => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  toggleSidebar: () => void;
  toggleSettings: () => void;
  setSidebarWidth: (width: number) => void;
  setDomHeightPct: (pct: number) => void;
  updateTheme: (partial: Partial<ChartThemeSettings>) => void;
  replaceTheme: (next: ChartThemeSettings) => void;
  updateFootprint: (partial: Partial<FootprintSettings>) => void;
  replaceFootprint: (next: FootprintSettings) => void;
  addSavedColor: (color: string) => void;
  resetAllSettings: () => void;
}

export const useTerminalStore = create<TerminalState>((set) => ({
  symbol: "BTCUSDT",
  timeframe: "5m",
  tickSize: DEFAULT_TICK_SIZE.BTCUSDT,
  bigTradeThreshold: 50000,
  showFootprint: true,
  showDeltaHistogram: true,
  connectionStatus: "connecting",
  isSidebarOpen: true,
  isSettingsOpen: false,
  sidebarWidth: 320,
  domHeightPct: 54,
  theme: loadJson(THEME_STORAGE_KEY, DEFAULT_CHART_THEME),
  footprint: loadJson(FOOTPRINT_STORAGE_KEY, DEFAULT_FOOTPRINT_SETTINGS),
  savedColors: loadJson(SAVED_COLORS_KEY, DEFAULT_SAVED_COLORS),

  setSymbol: (symbol) =>
    set({
      symbol,
      tickSize: DEFAULT_TICK_SIZE[symbol],
    }),
  setTimeframe: (timeframe) => set({ timeframe }),
  setTickSize: (tickSize) => set({ tickSize }),
  setBigTradeThreshold: (bigTradeThreshold) => set({ bigTradeThreshold }),
  toggleFootprint: () => set((s) => ({ showFootprint: !s.showFootprint })),
  toggleDeltaHistogram: () =>
    set((s) => ({ showDeltaHistogram: !s.showDeltaHistogram })),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  toggleSidebar: () => set((s) => ({ isSidebarOpen: !s.isSidebarOpen })),
  toggleSettings: () => set((s) => ({ isSettingsOpen: !s.isSettingsOpen })),
  setSidebarWidth: (width) =>
    set({ sidebarWidth: Math.max(240, Math.min(540, width)) }),
  setDomHeightPct: (pct) =>
    set({ domHeightPct: Math.max(25, Math.min(78, pct)) }),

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
    set({
      theme: DEFAULT_CHART_THEME,
      footprint: DEFAULT_FOOTPRINT_SETTINGS,
    });
  },
}));
