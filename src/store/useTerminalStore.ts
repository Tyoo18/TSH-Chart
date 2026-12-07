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

const THEME_STORAGE_KEY = "tsh-chart-theme-v1";

export const DEFAULT_CHART_THEME: ChartThemeSettings = {
  background: "#000000",
  showGrid: true,
  gridColor: "#12151c",
  upColor: "#00e600",
  downColor: "#7e22ce",
  wickUpColor: "#00e600",
  wickDownColor: "#7e22ce",
  priceLineColor: "#9333ea",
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
  updateTheme: (partial: Partial<ChartThemeSettings>) => void;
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
  updateTheme: (partial) =>
    set((s) => {
      const next = { ...s.theme, ...partial };
      persistTheme(next);
      return { theme: next };
    }),
  resetTheme: () => {
    persistTheme(DEFAULT_CHART_THEME);
    set({ theme: DEFAULT_CHART_THEME });
  },
}));
