import { create } from "zustand";
import type {
  ChartThemeSettings,
  ConnectionStatus,
  PairSymbol,
  Timeframe,
} from "../types/market";

const DEFAULT_TICK_SIZE: Record<PairSymbol, number> = {
  BTCUSDT: 10,
  ETHUSDT: 1,
  SOLUSDT: 0.1,
};

const THEME_STORAGE_KEY = "tsh-chart-settings-v2";

export const DEFAULT_CHART_THEME: ChartThemeSettings = {
  // Symbol / Candles (Setup Hijau / Ungu)
  upColor: "#00e600",
  downColor: "#7e22ce",
  showBorders: false,
  borderUpColor: "#00e600",
  borderDownColor: "#7e22ce",
  showWicks: true,
  wickUpColor: "#71717a",
  wickDownColor: "#71717a",

  // Scales & Lines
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

function loadSavedTheme(): ChartThemeSettings {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_CHART_THEME;
    return { ...DEFAULT_CHART_THEME, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CHART_THEME;
  }
}

function persistTheme(theme: ChartThemeSettings): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
  } catch {
    // Abaikan jika storage penuh / diblokir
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
  resetTheme: () => void;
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
  theme: loadSavedTheme(),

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
      persistTheme(next);
      return { theme: next };
    }),
  replaceTheme: (next) => {
    persistTheme(next);
    set({ theme: next });
  },
  resetTheme: () => {
    persistTheme(DEFAULT_CHART_THEME);
    set({ theme: DEFAULT_CHART_THEME });
  },
}));
